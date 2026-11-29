// A small programmable logic controller. It reads a ladder program written as
// text (in the bracketed style Rockwell's tools export: `XIC(A) [XIC(B),
// XIC(C)] OTE(D);`), checks it against a table of tags, and then runs it the
// way a PLC does: take the inputs, solve every rung from the top, left to
// right, and only then let the outputs out. It keeps, for each instruction,
// whether power reached it and whether power left it, so a screen can draw
// the rungs live.
//
// The instruction set is the part of ladder logic that pump stations are
// actually written in:
//
//   XIC(bit)        examine if closed: passes power while the bit is on
//   XIO(bit)        examine if open: passes power while the bit is off
//   OTE(bit)        output energise: the bit follows the rung
//   OTL(bit)        output latch: sets the bit, and it stays set
//   OTU(bit)        output unlatch: clears it
//   ONS(bit)        one shot: passes power for one scan when the rung goes true
//   TON(timer, s)   timer on-delay: done once the rung has been true that long
//   GRT GEQ LES LEQ (a, b)   compare two numbers
//
// A timer's bits are read as `T.DN` (done), `T.TT` (timing) and `T.EN` (enabled).

export type TagType = 'BOOL' | 'REAL' | 'TIMER';
/** Where a tag's value comes from: the plant, the program, or the engineer who set it. */
export type TagRole = 'input' | 'output' | 'memory' | 'setpoint';

export interface TagDef {
  name: string;
  type: TagType;
  role: TagRole;
  /** What it is, in plain words. */
  about: string;
  initial?: number | boolean;
}

export const MNEMONICS = ['XIC', 'XIO', 'OTE', 'OTL', 'OTU', 'ONS', 'TON', 'GRT', 'GEQ', 'LES', 'LEQ'] as const;
export type Mnemonic = (typeof MNEMONICS)[number];

/** A tag (perhaps with a timer's member, as in `T1.DN`) or a number written into the program. */
export type Operand = { tag: string; member?: 'DN' | 'TT' | 'EN' } | { value: number };

export interface Instruction {
  kind: 'instruction';
  id: number;
  op: Mnemonic;
  operands: Operand[];
}

export interface Series {
  kind: 'series';
  id: number;
  items: Node[];
}

export interface Parallel {
  kind: 'parallel';
  id: number;
  branches: Series[];
}

export type Node = Instruction | Series | Parallel;

export interface Rung {
  /** Its place in the program, from 0. */
  number: number;
  /** Which routine it belongs to (an index into `Program.routines`). */
  routine: number;
  comment: string;
  /** The rung as it was written. */
  text: string;
  logic: Series;
}

export interface Routine {
  name: string;
  /** What the routine is for, in plain words. */
  plain: string;
}

export interface Program {
  tags: readonly TagDef[];
  routines: Routine[];
  rungs: Rung[];
  /** One more than the highest node id: the length a power trace needs. */
  nodes: number;
}

export class LadderError extends Error {
  constructor(
    message: string,
    /** The line of the source the fault is on, from 1. */
    readonly line: number,
  ) {
    super(`line ${line}: ${message}`);
    this.name = 'LadderError';
  }
}

const SHAPES: Record<Mnemonic, readonly ('bit' | 'timer' | 'number' | 'seconds')[]> = {
  XIC: ['bit'],
  XIO: ['bit'],
  OTE: ['bit'],
  OTL: ['bit'],
  OTU: ['bit'],
  ONS: ['bit'],
  TON: ['timer', 'seconds'],
  GRT: ['number', 'number'],
  GEQ: ['number', 'number'],
  LES: ['number', 'number'],
  LEQ: ['number', 'number'],
};

/** Whether an instruction acts on the rung's power (a coil, a latch, a timer) rather than deciding it. */
export function isOutput(op: Mnemonic): boolean {
  return op === 'OTE' || op === 'OTL' || op === 'OTU' || op === 'TON';
}

interface Token {
  text: string;
  line: number;
}

/**
 * Read a program. The source is a list of rungs, each ending in a semicolon.
 * A line `ROUTINE Name | what it is for` opens a routine, and `//` lines
 * before a rung are its comment.
 */
export function compile(source: string, tags: readonly TagDef[]): Program {
  const known = new Map<string, TagDef>();
  for (const tag of tags) {
    if (known.has(tag.name)) throw new LadderError(`tag ${tag.name} is declared twice`, 0);
    known.set(tag.name, tag);
  }

  const routines: Routine[] = [];
  const rungs: Rung[] = [];
  let nodes = 0;
  let comment: string[] = [];
  let pending: Token[] = [];
  let pendingText: string[] = [];

  const operand = (text: string, wants: 'bit' | 'timer' | 'number' | 'seconds', op: Mnemonic, line: number): Operand => {
    if (/^-?\d+(\.\d+)?$/.test(text)) {
      if (wants === 'bit' || wants === 'timer') throw new LadderError(`${op} needs a tag, not the number ${text}`, line);
      return { value: Number(text) };
    }
    if (wants === 'seconds') throw new LadderError(`${op} needs its time written as a number of seconds, not ${text}`, line);
    const [name = '', member, ...rest] = text.split('.');
    const tag = known.get(name);
    if (!tag) throw new LadderError(`there is no tag called ${name}`, line);
    if (rest.length > 0) throw new LadderError(`${text} is not a tag`, line);
    if (member !== undefined) {
      if (tag.type !== 'TIMER') throw new LadderError(`${name} is not a timer, so it has no .${member}`, line);
      if (member !== 'DN' && member !== 'TT' && member !== 'EN') throw new LadderError(`a timer has no .${member}`, line);
      if (wants !== 'bit') throw new LadderError(`${op} cannot take ${text} there`, line);
      return { tag: name, member };
    }
    const fits = wants === 'bit' ? tag.type === 'BOOL' : wants === 'timer' ? tag.type === 'TIMER' : tag.type === 'REAL';
    if (!fits) throw new LadderError(`${op} cannot take ${name}, which is a ${tag.type}`, line);
    if (tag.role === 'input' && (op === 'OTE' || op === 'OTL' || op === 'OTU')) {
      throw new LadderError(`${name} is an input from the plant; the program cannot write it`, line);
    }
    return { tag: name };
  };

  /** Turn one rung's tokens into its tree. */
  const rung = (tokens: Token[]): Series => {
    let at = 0;
    const last = tokens[tokens.length - 1] as Token;
    const peek = () => tokens[at];
    const take = () => tokens[at++] as Token;

    const series = (closers: readonly string[]): Series => {
      const items: Node[] = [];
      for (;;) {
        const token = peek();
        if (!token || closers.includes(token.text)) break;
        if (token.text === '[') {
          take();
          const branches: Series[] = [];
          for (;;) {
            const branch = series([',', ']']);
            if (branch.items.length === 0) throw new LadderError('a branch is empty', token.line);
            branches.push(branch);
            const next = take() as Token | undefined;
            if (!next) throw new LadderError('a branch opened with [ is never closed', token.line);
            if (next.text === ']') break;
          }
          if (branches.length < 2) throw new LadderError('a branch needs at least two paths, separated by a comma', token.line);
          items.push({ kind: 'parallel', id: nodes++, branches });
          continue;
        }
        if (token.text === ']' || token.text === ',') throw new LadderError(`unexpected ${token.text}`, token.line);
        take();
        const match = /^([A-Za-z]+)\(([^()]*)\)$/.exec(token.text);
        if (!match) throw new LadderError(`cannot read "${token.text}"`, token.line);
        const op = (match[1] as string).toUpperCase() as Mnemonic;
        const shape = SHAPES[op] as (typeof SHAPES)[Mnemonic] | undefined;
        if (!shape) throw new LadderError(`there is no instruction called ${match[1]}`, token.line);
        const written = (match[2] as string).split(',').map((part) => part.trim()).filter((part) => part !== '');
        if (written.length !== shape.length) {
          throw new LadderError(`${op} takes ${shape.length} operand${shape.length === 1 ? '' : 's'}, and was given ${written.length}`, token.line);
        }
        const operands = written.map((text, i) => operand(text, shape[i] as (typeof shape)[number], op, token.line));
        items.push({ kind: 'instruction', id: nodes++, op, operands });
      }
      return { kind: 'series', id: nodes++, items };
    };

    const logic = series([]);
    if (at < tokens.length) throw new LadderError(`unexpected ${(peek() as Token).text}`, (peek() as Token).line);
    if (logic.items.length === 0) throw new LadderError('a rung is empty', last.line);
    if (!writes(logic)) throw new LadderError('a rung does nothing: it has no output', last.line);
    return logic;
  };

  source.split('\n').forEach((raw, index) => {
    const line = index + 1;
    const text = raw.trim();
    if (text === '') return;
    if (text.startsWith('//')) {
      comment.push(text.slice(2).trim());
      return;
    }
    if (/^ROUTINE\b/.test(text)) {
      if (pending.length > 0) throw new LadderError('a rung is not finished: it needs a semicolon', line);
      const [name = '', plain = ''] = text.slice(7).split('|').map((part) => part.trim());
      if (name === '') throw new LadderError('a routine needs a name', line);
      routines.push({ name, plain });
      comment = [];
      return;
    }
    // Instructions (with their brackets), branch marks and the semicolon that ends a rung.
    const pieces: string[] = text.match(/[A-Za-z]+\s*\([^()]*\)|[[\],;]|[^\s[\],;]+/g) ?? [];
    const ends = pieces.indexOf(';');
    if (ends !== -1 && ends !== pieces.length - 1) throw new LadderError('only one rung may end on a line', line);
    for (const piece of pieces) if (piece !== ';') pending.push({ text: piece.replace(/\s+/g, ''), line });
    pendingText.push(text);
    if (ends === -1) return;
    if (pending.length === 0) throw new LadderError('a rung is empty', line);
    if (routines.length === 0) routines.push({ name: 'Main', plain: '' });
    rungs.push({ number: rungs.length, routine: routines.length - 1, comment: comment.join(' '), text: pendingText.join(' ').replace(/\s+/g, ' '), logic: rung(pending) });
    pending = [];
    pendingText = [];
    comment = [];
  });
  if (pending.length > 0) throw new LadderError('the last rung is not finished: it needs a semicolon', source.split('\n').length);

  return { tags, routines, rungs, nodes };
}

function writes(node: Node): boolean {
  if (node.kind === 'instruction') return isOutput(node.op);
  return (node.kind === 'series' ? node.items : node.branches).some(writes);
}

export interface TimerState {
  /** Seconds the rung has been true, up to the preset. */
  acc: number;
  /** The preset it was last run with, seconds. */
  pre: number;
  en: boolean;
  tt: boolean;
  dn: boolean;
}

export interface Controller {
  readonly program: Program;
  /** Scans completed. */
  readonly scans: number;
  /**
   * One scan: take these inputs, solve every rung, and return. `seconds` is
   * the time since the last scan, which is what the timers count.
   */
  scan(inputs: Readonly<Record<string, boolean | number>>, seconds: number): void;
  bit(name: string): boolean;
  real(name: string): number;
  timer(name: string): Readonly<TimerState>;
  /** Change a setpoint or a memory value from outside, as an engineer's laptop would. */
  write(name: string, value: boolean | number): void;
  /** From the last scan, by node id: whether power reached each node, and whether it left. */
  readonly powerIn: Uint8Array;
  readonly powerOut: Uint8Array;
  /**
   * From the last scan, by instruction id: whether the instruction itself was
   * true at the moment it was solved, whatever power reached it (a contact's
   * bit as it then was, a comparison's answer, a coil's bit once written).
   */
  readonly held: Uint8Array;
  /** The value of every BOOL, in tag-table order, as a string of 0s and 1s: for noticing change. */
  bits(): string;
}

export function createController(program: Program): Controller {
  const bools = new Map<string, boolean>();
  const reals = new Map<string, number>();
  const timers = new Map<string, TimerState>();
  const inputs = new Set<string>();
  for (const tag of program.tags) {
    if (tag.type === 'BOOL') bools.set(tag.name, tag.initial === true);
    else if (tag.type === 'REAL') reals.set(tag.name, typeof tag.initial === 'number' ? tag.initial : 0);
    else timers.set(tag.name, { acc: 0, pre: 0, en: false, tt: false, dn: false });
    if (tag.role === 'input') inputs.add(tag.name);
  }
  const boolNames = program.tags.filter((tag) => tag.type === 'BOOL').map((tag) => tag.name);

  const powerIn = new Uint8Array(program.nodes);
  const powerOut = new Uint8Array(program.nodes);
  const held = new Uint8Array(program.nodes);
  let scans = 0;
  let elapsed = 0;

  const bitOf = (operand: Operand): boolean => {
    if (!('tag' in operand)) return false;
    if (operand.member) {
      const timer = timers.get(operand.tag) as TimerState;
      return operand.member === 'DN' ? timer.dn : operand.member === 'TT' ? timer.tt : timer.en;
    }
    return bools.get(operand.tag) as boolean;
  };
  const numberOf = (operand: Operand): number => ('tag' in operand ? (reals.get(operand.tag) as number) : operand.value);
  const nameOf = (operand: Operand | undefined): string => (operand && 'tag' in operand ? operand.tag : '');

  const solve = (node: Node, power: boolean): boolean => {
    powerIn[node.id] = power ? 1 : 0;
    let out = power;
    if (node.kind === 'series') {
      for (const item of node.items) out = solve(item, out);
    } else if (node.kind === 'parallel') {
      // Every branch is solved, whether or not an earlier one already passed power: a branch may hold an output.
      out = false;
      for (const branch of node.branches) out = solve(branch, power) || out;
    } else {
      const [first, second] = node.operands as [Operand, Operand | undefined];
      let own: boolean;
      switch (node.op) {
        case 'XIC':
          own = bitOf(first);
          out = power && own;
          break;
        case 'XIO':
          own = !bitOf(first);
          out = power && own;
          break;
        case 'OTE':
          bools.set(nameOf(first), power);
          own = power;
          break;
        case 'OTL':
          if (power) bools.set(nameOf(first), true);
          own = bitOf(first);
          break;
        case 'OTU':
          if (power) bools.set(nameOf(first), false);
          own = bitOf(first);
          break;
        case 'ONS': {
          // The storage bit remembers the rung as it was on the last scan.
          const before = bitOf(first);
          bools.set(nameOf(first), power);
          own = power && !before;
          out = own;
          break;
        }
        case 'TON': {
          const timer = timers.get(nameOf(first)) as TimerState;
          timer.pre = second ? numberOf(second) : 0;
          if (!power) {
            timer.acc = 0;
            timer.en = false;
            timer.tt = false;
            timer.dn = false;
          } else {
            // Time is counted from the scan after the one that enabled it.
            if (timer.en) timer.acc = Math.min(timer.pre, timer.acc + elapsed);
            timer.en = true;
            timer.dn = timer.acc >= timer.pre;
            timer.tt = !timer.dn;
          }
          own = timer.dn;
          break;
        }
        case 'GRT':
          own = numberOf(first) > numberOf(second as Operand);
          out = power && own;
          break;
        case 'GEQ':
          own = numberOf(first) >= numberOf(second as Operand);
          out = power && own;
          break;
        case 'LES':
          own = numberOf(first) < numberOf(second as Operand);
          out = power && own;
          break;
        case 'LEQ':
          own = numberOf(first) <= numberOf(second as Operand);
          out = power && own;
          break;
      }
      held[node.id] = own ? 1 : 0;
    }
    powerOut[node.id] = out ? 1 : 0;
    return out;
  };

  return {
    program,
    get scans() {
      return scans;
    },
    powerIn,
    powerOut,
    held,
    scan(given, seconds) {
      // The input image: what the plant's wiring says at the top of the scan. Nothing else may be set this way.
      for (const name in given) {
        if (!inputs.has(name)) throw new Error(`${name} is not an input`);
        const value = given[name] as boolean | number;
        if (typeof value === 'boolean') bools.set(name, value);
        else reals.set(name, value);
      }
      elapsed = seconds;
      for (const rung of program.rungs) solve(rung.logic, true);
      scans++;
    },
    bit(name) {
      const value = bools.get(name);
      if (value === undefined) throw new Error(`no BOOL called ${name}`);
      return value;
    },
    real(name) {
      const value = reals.get(name);
      if (value === undefined) throw new Error(`no REAL called ${name}`);
      return value;
    },
    timer(name) {
      const value = timers.get(name);
      if (value === undefined) throw new Error(`no TIMER called ${name}`);
      return value;
    },
    write(name, value) {
      if (typeof value === 'boolean' && bools.has(name)) bools.set(name, value);
      else if (typeof value === 'number' && reals.has(name)) reals.set(name, value);
      else throw new Error(`cannot write ${String(value)} to ${name}`);
    },
    bits() {
      let text = '';
      for (const name of boolNames) text += bools.get(name) ? '1' : '0';
      return text;
    },
  };
}
