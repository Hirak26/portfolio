import { describe, expect, it } from 'vitest';
import { isOutput } from './ladder';
import { RAIL, ROW, layoutRung, programWidth } from './layout';
import { PROGRAM } from './program';

const width = programWidth(PROGRAM);
const layouts = PROGRAM.rungs.map((rung) => layoutRung(rung, width));

/** How many instructions a rung's text holds. */
const count = (text: string) => (text.match(/[A-Z]+\(/g) ?? []).length;

describe('drawing the program as a ladder', () => {
  it('places every instruction of every rung, once', () => {
    layouts.forEach((layout, i) => {
      const rung = PROGRAM.rungs[i];
      expect(layout.placed).toHaveLength(count(rung?.text ?? ''));
      expect(new Set(layout.placed.map((at) => at.instruction.id)).size).toBe(layout.placed.length);
    });
  });

  it('keeps everything between the rails and on a row', () => {
    for (const layout of layouts) {
      for (const at of layout.placed) {
        expect(at.x).toBeGreaterThanOrEqual(RAIL - 0.01);
        expect(at.x + at.width).toBeLessThanOrEqual(width - RAIL + 0.01);
        expect((at.y - ROW / 2) % ROW).toBeCloseTo(0);
        expect(at.y).toBeLessThan(layout.height);
      }
      for (const wire of layout.wires) {
        expect(Math.min(wire.x1, wire.x2)).toBeGreaterThanOrEqual(0);
        expect(Math.max(wire.x1, wire.x2)).toBeLessThanOrEqual(width);
        // Wires run level or plumb, never aslant.
        expect(wire.x1 === wire.x2 || wire.y1 === wire.y2).toBe(true);
      }
    }
  });

  it('never lays one instruction over another', () => {
    for (const layout of layouts) {
      const sorted = [...layout.placed].sort((a, b) => a.y - b.y || a.x - b.x);
      sorted.forEach((at, i) => {
        const before = sorted[i - 1];
        if (before && before.y === at.y) expect(at.x).toBeGreaterThanOrEqual(before.x + before.width - 0.01);
      });
    }
  });

  it('stands each rung’s closing outputs against the right-hand rail', () => {
    layouts.forEach((layout, i) => {
      const last = PROGRAM.rungs[i]?.logic.items.at(-1);
      const rightmost = Math.max(...layout.placed.map((at) => at.x + at.width));
      // (A stack of coils stands a branch's upright in from the rail.)
      expect(width - RAIL - rightmost).toBeLessThanOrEqual(last?.kind === 'parallel' ? 14.01 : 0.01);
      const onTheRail = layout.placed.filter((at) => at.x + at.width > width - RAIL - 15);
      expect(onTheRail.every((at) => isOutput(at.instruction.op))).toBe(true);
    });
  });

  it('gives a branch a row for each of its paths', () => {
    // Rung 11 has four paths; rung 17 stacks three coils.
    expect(layouts[11]?.height).toBe(4 * ROW);
    expect(layouts[17]?.height).toBe(3 * ROW);
    expect(layouts[3]?.height).toBe(ROW);
  });

  it('wires every node it lists to a power reading that exists', () => {
    for (const layout of layouts) {
      const ids = new Set(layout.ids);
      for (const wire of layout.wires) if (wire.source) expect(ids.has(wire.source.id)).toBe(true);
      for (const id of layout.ids) expect(id).toBeLessThan(PROGRAM.nodes);
    }
  });
});
