import { describe, expect, it } from 'vitest';
import { LadderError, compile, createController, type TagDef } from './ladder';

const bool = (name: string, role: TagDef['role'] = 'memory', initial = false): TagDef => ({ name, type: 'BOOL', role, about: name, initial });
const real = (name: string, initial = 0): TagDef => ({ name, type: 'REAL', role: 'input', about: name, initial });
const timer = (name: string): TagDef => ({ name, type: 'TIMER', role: 'memory', about: name });

const tags: TagDef[] = [
  bool('START', 'input'),
  bool('STOP', 'input'),
  bool('A', 'input'),
  bool('B', 'input'),
  bool('MOTOR', 'output'),
  bool('LAMP', 'output'),
  bool('M'),
  bool('PULSE'),
  bool('STORE'),
  bool('FLIP'),
  real('LEVEL'),
  real('LIMIT', 2),
  timer('T1'),
];

/** A controller for one small program. */
const run = (source: string) => createController(compile(source, tags));

describe('reading a program', () => {
  it('reads series, branches, comments and routines', () => {
    const program = compile(
      `
      ROUTINE Motor | Starting and stopping
      // Start and stop,
      // with a seal-in.
      [XIC(START), XIC(MOTOR)] XIO(STOP) OTE(MOTOR);
      ROUTINE Lamp | Showing it
      XIC(MOTOR)
        OTE(LAMP);
      `,
      tags,
    );
    expect(program.routines).toEqual([
      { name: 'Motor', plain: 'Starting and stopping' },
      { name: 'Lamp', plain: 'Showing it' },
    ]);
    expect(program.rungs).toHaveLength(2);
    const [first, second] = program.rungs;
    expect(first?.comment).toBe('Start and stop, with a seal-in.');
    expect(first?.text).toBe('[XIC(START), XIC(MOTOR)] XIO(STOP) OTE(MOTOR);');
    expect(first?.logic.items.map((item) => item.kind)).toEqual(['parallel', 'instruction', 'instruction']);
    expect(second?.routine).toBe(1);
    expect(second?.text).toBe('XIC(MOTOR) OTE(LAMP);');
  });

  it('gives every node its own id', () => {
    const program = compile('[XIC(A), XIC(B) XIO(STOP)] [OTE(MOTOR), OTE(LAMP)];', tags);
    const ids: number[] = [];
    const walk = (node: (typeof program.rungs)[number]['logic'] | (typeof program.rungs)[number]['logic']['items'][number]): void => {
      ids.push(node.id);
      if (node.kind === 'series') node.items.forEach(walk);
      else if (node.kind === 'parallel') node.branches.forEach(walk);
    };
    program.rungs.forEach((rung) => walk(rung.logic));
    expect(new Set(ids).size).toBe(ids.length);
    expect(Math.max(...ids)).toBe(program.nodes - 1);
  });

  it.each([
    ['XIC(NOPE) OTE(MOTOR);', /no tag called NOPE/],
    ['XIC(LEVEL) OTE(MOTOR);', /cannot take LEVEL, which is a REAL/],
    ['GRT(A, 2) OTE(MOTOR);', /cannot take A, which is a BOOL/],
    ['XIC(A) OTE(START);', /input from the plant/],
    ['XIC(A) JMP(MOTOR);', /no instruction called JMP/],
    ['XIC(A, B) OTE(MOTOR);', /takes 1 operand, and was given 2/],
    ['XIC(A) TON(T1, LIMIT);', /number of seconds/],
    ['XIC(M.DN) OTE(MOTOR);', /not a timer/],
    ['XIC(T1.XX) OTE(MOTOR);', /no \.XX/],
    ['[XIC(A), XIC(B) OTE(MOTOR);', /never closed/],
    ['XIC(A)] OTE(MOTOR);', /unexpected \]/],
    ['[XIC(A)] OTE(MOTOR);', /at least two paths/],
    ['[XIC(A), ] OTE(MOTOR);', /branch is empty/],
    ['XIC(A) XIC(B);', /no output/],
    ['XIC(A) OTE(MOTOR)', /needs a semicolon/],
    ['XIC(A) OTE(MOTOR); XIC(B) OTE(LAMP);', /one rung may end on a line/],
    ['XIC(A) %% OTE(MOTOR);', /cannot read/],
  ])('refuses %s', (source, message) => {
    expect(() => compile(source, tags)).toThrow(LadderError);
    expect(() => compile(source, tags)).toThrow(message);
  });

  it('says which line the fault is on', () => {
    try {
      compile('XIC(A) OTE(MOTOR);\n\n// second\nXIC(NOPE) OTE(LAMP);', tags);
      expect.unreachable();
    } catch (error) {
      expect((error as LadderError).line).toBe(4);
    }
  });

  it('refuses a tag declared twice', () => {
    expect(() => compile('XIC(A) OTE(MOTOR);', [...tags, bool('A')])).toThrow(/declared twice/);
  });
});

describe('solving rungs', () => {
  it('holds a motor in with a seal-in circuit until stopped', () => {
    const plc = run('[XIC(START), XIC(MOTOR)] XIO(STOP) OTE(MOTOR);');
    plc.scan({ START: false, STOP: false }, 0.1);
    expect(plc.bit('MOTOR')).toBe(false);
    plc.scan({ START: true }, 0.1);
    expect(plc.bit('MOTOR')).toBe(true);
    plc.scan({ START: false }, 0.1);
    expect(plc.bit('MOTOR')).toBe(true);
    plc.scan({ STOP: true }, 0.1);
    expect(plc.bit('MOTOR')).toBe(false);
    plc.scan({ STOP: false }, 0.1);
    expect(plc.bit('MOTOR')).toBe(false);
  });

  it('latches and unlatches', () => {
    const plc = run('XIC(A) OTL(M);\nXIC(B) OTU(M);');
    plc.scan({ A: true, B: false }, 0.1);
    plc.scan({ A: false }, 0.1);
    expect(plc.bit('M')).toBe(true);
    plc.scan({ B: true }, 0.1);
    expect(plc.bit('M')).toBe(false);
  });

  it('gives a one-shot for exactly one scan', () => {
    const plc = run('XIC(A) ONS(STORE) OTE(PULSE);');
    const seen: boolean[] = [];
    for (const a of [false, true, true, true, false, true]) {
      plc.scan({ A: a }, 0.1);
      seen.push(plc.bit('PULSE'));
    }
    expect(seen).toEqual([false, true, false, false, false, true]);
  });

  it('flips a bit on each pulse', () => {
    const plc = run('XIC(A) ONS(STORE) OTE(PULSE);\n[XIC(PULSE) XIO(FLIP), XIO(PULSE) XIC(FLIP)] OTE(FLIP);');
    const seen: boolean[] = [];
    for (const a of [true, true, false, true, false, false, true]) {
      plc.scan({ A: a }, 0.1);
      seen.push(plc.bit('FLIP'));
    }
    expect(seen).toEqual([true, true, true, false, false, false, true]);
  });

  it('times an on-delay, and forgets it when the rung drops', () => {
    const plc = run('XIC(A) TON(T1, 1) XIC(T1.DN) OTE(LAMP);');
    plc.scan({ A: true }, 0.25);
    // The scan that enables the timer counts nothing.
    expect(plc.timer('T1')).toMatchObject({ acc: 0, en: true, tt: true, dn: false });
    plc.scan({}, 0.25);
    plc.scan({}, 0.25);
    plc.scan({}, 0.25);
    expect(plc.timer('T1').acc).toBeCloseTo(0.75);
    expect(plc.bit('LAMP')).toBe(false);
    plc.scan({}, 0.25);
    expect(plc.timer('T1')).toMatchObject({ acc: 1, tt: false, dn: true });
    // The contact after the timer sees it done on the same scan.
    expect(plc.bit('LAMP')).toBe(true);
    plc.scan({ A: false }, 0.25);
    expect(plc.timer('T1')).toMatchObject({ acc: 0, en: false, dn: false });
    expect(plc.bit('LAMP')).toBe(false);
  });

  it('compares numbers', () => {
    const plc = run('GRT(LEVEL, LIMIT) OTE(MOTOR);\nLEQ(LEVEL, 0.5) OTE(LAMP);');
    plc.scan({ LEVEL: 2 }, 0.1);
    expect([plc.bit('MOTOR'), plc.bit('LAMP')]).toEqual([false, false]);
    plc.scan({ LEVEL: 2.01 }, 0.1);
    expect(plc.bit('MOTOR')).toBe(true);
    plc.scan({ LEVEL: 0.5 }, 0.1);
    expect([plc.bit('MOTOR'), plc.bit('LAMP')]).toEqual([false, true]);
  });

  it('solves every branch, even after one has passed power', () => {
    const plc = run('XIC(A) [OTE(MOTOR), OTE(LAMP)];');
    plc.scan({ A: true }, 0.1);
    expect([plc.bit('MOTOR'), plc.bit('LAMP')]).toEqual([true, true]);
  });

  it('solves rungs in order, so a later rung sees what an earlier one wrote on the same scan', () => {
    const plc = run('XIC(A) OTE(M);\nXIC(M) OTE(MOTOR);\nXIC(LAMP) OTE(PULSE);\nXIC(A) OTE(LAMP);');
    plc.scan({ A: true }, 0.1);
    expect(plc.bit('MOTOR')).toBe(true);
    // PULSE is solved before LAMP is written: it is a scan behind.
    expect(plc.bit('PULSE')).toBe(false);
    plc.scan({}, 0.1);
    expect(plc.bit('PULSE')).toBe(true);
  });

  it('takes inputs only at the top of a scan, and only inputs', () => {
    const plc = run('XIC(A) OTE(MOTOR);');
    expect(() => plc.scan({ MOTOR: true }, 0.1)).toThrow(/not an input/);
  });

  it('records where power reached and where it stopped', () => {
    const program = compile('XIC(A) XIC(B) OTE(MOTOR);', tags);
    const plc = createController(program);
    plc.scan({ A: true, B: false }, 0.1);
    const [a, b, coil] = (program.rungs[0]?.logic.items ?? []).map((item) => item.id) as [number, number, number];
    expect([plc.powerIn[a], plc.powerOut[a]]).toEqual([1, 1]);
    expect([plc.powerIn[b], plc.powerOut[b]]).toEqual([1, 0]);
    expect([plc.powerIn[coil], plc.powerOut[coil]]).toEqual([0, 0]);
    // What each instruction was in itself, whatever reached it.
    expect([plc.held[a], plc.held[b], plc.held[coil]]).toEqual([1, 0, 0]);
  });
});
