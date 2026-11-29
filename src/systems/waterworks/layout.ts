// Where a rung's parts go when it is drawn as a ladder: instructions in rows
// between two rails, branches stacked below the row they leave, outputs
// against the right-hand rail. Pure arithmetic, in the drawing's own units;
// the screen turns it into a picture.

import { isOutput, type Instruction, type Mnemonic, type Node, type Program, type Rung } from './ladder';

/** Drawing units: the width of a contact, the height of a row, the margin the rails stand in. */
export const CELL = 104;
export const ROW = 56;
export const RAIL = 14;
/** The room a branch's uprights take on each side. */
const UPRIGHT = 14;

const WIDTHS: Record<Mnemonic, number> = { XIC: 1, XIO: 1, OTE: 1, OTL: 1, OTU: 1, ONS: 0.8, TON: 1.45, GRT: 1.5, GEQ: 1.5, LES: 1.5, LEQ: 1.5 };

/** Whose power a wire carries: what reached a node, or what left it. */
export interface Source {
  id: number;
  side: 'in' | 'out';
}

export interface Wire {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Null for the left-hand rail's own stubs, which are always live. */
  source: Source | null;
}

export interface Placed {
  instruction: Instruction;
  /** Left edge, centre line, and width. */
  x: number;
  y: number;
  width: number;
}

export interface RungLayout {
  width: number;
  height: number;
  placed: Placed[];
  wires: Wire[];
  /** Every node id in the rung, for noticing when its picture must change. */
  ids: number[];
}

function measure(node: Node): { width: number; rows: number } {
  if (node.kind === 'instruction') return { width: WIDTHS[node.op] * CELL, rows: 1 };
  if (node.kind === 'series') {
    let width = 0;
    let rows = 1;
    for (const item of node.items) {
      const size = measure(item);
      width += size.width;
      rows = Math.max(rows, size.rows);
    }
    return { width, rows };
  }
  let width = 0;
  let rows = 0;
  for (const branch of node.branches) {
    const size = measure(branch);
    width = Math.max(width, size.width);
    rows += size.rows;
  }
  return { width: width + UPRIGHT * 2, rows };
}

/** Whether a node only acts on power (a coil, or a stack of coils): the kind that is drawn against the right rail. */
function acts(node: Node): boolean {
  if (node.kind === 'instruction') return isOutput(node.op);
  return (node.kind === 'series' ? node.items : node.branches).every(acts);
}

/** The width the widest rung of a program needs, so that every rung can be drawn to the same rails. */
export function programWidth(program: Program): number {
  return Math.max(...program.rungs.map((rung) => measure(rung.logic).width)) + RAIL * 2 + 12;
}

export function layoutRung(rung: Rung, width: number): RungLayout {
  const placed: Placed[] = [];
  const wires: Wire[] = [];
  const ids: number[] = [];
  const line = (row: number) => row * ROW + ROW / 2;

  /** Lay a node out from `x` on row `row`, within `allotted` width; anything left over is wire. */
  const place = (node: Node, x: number, row: number, allotted: number): void => {
    ids.push(node.id);
    if (node.kind === 'instruction') {
      const own = WIDTHS[node.op] * CELL;
      placed.push({ instruction: node, x, y: line(row), width: own });
      if (allotted > own + 0.5) wires.push({ x1: x + own, y1: line(row), x2: x + allotted, y2: line(row), source: { id: node.id, side: 'out' } });
      return;
    }
    if (node.kind === 'series') {
      let at = x;
      for (const item of node.items) {
        const size = measure(item).width;
        place(item, at, row, size);
        at += size;
      }
      if (x + allotted > at + 0.5) wires.push({ x1: at, y1: line(row), x2: x + allotted, y2: line(row), source: { id: node.id, side: 'out' } });
      return;
    }
    // Branches: an upright on each side, the paths between them one under another.
    const left = x + UPRIGHT;
    const right = x + allotted - UPRIGHT;
    let at = row;
    const rows: number[] = [];
    for (const branch of node.branches) {
      rows.push(at);
      place(branch, left, at, right - left);
      at += measure(branch).rows;
    }
    const top = line(row);
    wires.push({ x1: x, y1: top, x2: left, y2: top, source: { id: node.id, side: 'in' } });
    wires.push({ x1: left, y1: top, x2: left, y2: line(rows[rows.length - 1] as number), source: { id: node.id, side: 'in' } });
    // Each lower path climbs the right-hand upright with its own power; drawn longest first, so a live one shows over a dead one.
    for (let i = node.branches.length - 1; i > 0; i--) {
      wires.push({ x1: right, y1: line(rows[i] as number), x2: right, y2: top, source: { id: (node.branches[i] as Node).id, side: 'out' } });
    }
    wires.push({ x1: right, y1: top, x2: x + allotted, y2: top, source: { id: node.id, side: 'out' } });
  };

  ids.push(rung.logic.id);
  const items = rung.logic.items;
  // The run of outputs the rung ends in stands against the right rail; what comes before starts from the left.
  let split = items.length;
  while (split > 0 && acts(items[split - 1] as Node)) split--;
  // (A timer in the middle of a rung, with contacts after it, stays where it was written.)

  let at = RAIL;
  wires.push({ x1: 0, y1: line(0), x2: RAIL, y2: line(0), source: null });
  for (const item of items.slice(0, split)) {
    const size = measure(item).width;
    place(item, at, 0, size);
    at += size;
  }
  const outputs = items.slice(split);
  const outputsWidth = outputs.reduce((sum, item) => sum + measure(item).width, 0);
  const start = width - RAIL - outputsWidth;
  const first = outputs[0];
  if (first) wires.push({ x1: at, y1: line(0), x2: start, y2: line(0), source: { id: first.id, side: 'in' } });
  let out = start;
  for (const item of outputs) {
    const size = measure(item).width;
    place(item, out, 0, size);
    out += size;
  }
  const last = items[items.length - 1] as Node;
  wires.push({ x1: width - RAIL, y1: line(0), x2: width, y2: line(0), source: { id: last.id, side: 'out' } });

  return { width, height: measure(rung.logic).rows * ROW, placed, wires, ids };
}
