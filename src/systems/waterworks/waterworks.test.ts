import { describe, expect, it } from 'vitest';
import { PROGRAM, TAGS } from './program';
import { STATION } from './station';
import { SCAN, createWaterworks, type Change, type Waterworks } from './waterworks';

/** Run for a length of plant time, collecting everything that changed and the range the well moved through. */
function run(works: Waterworks, seconds: number) {
  const changes: Change[] = [];
  let low = Infinity;
  let high = -Infinity;
  for (let i = 0; i < seconds / SCAN; i++) {
    changes.push(...works.step());
    const { level } = works.station.truth;
    low = Math.min(low, level);
    high = Math.max(high, level);
  }
  const went = (tag: string, on: boolean) => changes.filter((change) => change.tag === tag && change.on === on);
  return { changes, low, high, went };
}

const seeds = [1, 7, 2026];

describe('the program', () => {
  it('compiles, in five routines', () => {
    expect(PROGRAM.routines.map((routine) => routine.name)).toEqual(['Level', 'Duty', 'Pumps', 'Screen', 'Alarms']);
    expect(PROGRAM.rungs).toHaveLength(25);
  });

  it('uses every tag it declares', () => {
    const used = new Set<string>();
    for (const rung of PROGRAM.rungs) for (const match of rung.text.matchAll(/[A-Z][A-Z0-9_]+/g)) used.add(match[0]);
    expect(TAGS.map((tag) => tag.name).filter((name) => !used.has(name))).toEqual([]);
  });
});

describe.each(seeds)('an ordinary day (seed %i)', (seed) => {
  it('keeps the well between its stop and lead-start levels with one pump at a time', () => {
    const works = createWaterworks(seed);
    const day = run(works, 3600);
    expect(day.low).toBeGreaterThan(STATION.stop - 0.06);
    expect(day.high).toBeLessThan(STATION.lead + 0.06);
    expect(day.went('LAG_CALL', true)).toHaveLength(0);
    expect(day.went('HORN', true)).toHaveLength(0);
    expect(works.station.truth.spilled).toBe(0);
    // Several pump-downs in the hour.
    expect(day.went('LEAD_CALL', true).length).toBeGreaterThanOrEqual(5);
  });

  it('takes the pumps in turn', () => {
    const works = createWaterworks(seed);
    const day = run(works, 3600);
    const starts = day.changes.filter((change) => change.on && (change.tag === 'P101_RUN' || change.tag === 'P102_RUN')).map((change) => change.tag);
    expect(starts.length).toBeGreaterThanOrEqual(5);
    starts.forEach((tag, i) => {
      if (i > 0) expect(tag).not.toBe(starts[i - 1]);
    });
    // Pump 1 goes first.
    expect(starts[0]).toBe('P101_RUN');
  });

  it('rakes the screen on the clock when nothing blinds it', () => {
    const works = createWaterworks(seed);
    const day = run(works, 3600);
    const rakes = day.went('M201_RUN', true);
    expect(rakes.length).toBeGreaterThanOrEqual(5);
    expect(rakes.length).toBeLessThanOrEqual(6);
    // Each rake lasts its forty seconds.
    const stops = day.went('M201_RUN', false);
    expect((stops[0] as Change).time - (rakes[0] as Change).time).toBeCloseTo(40.5, 0);
  });
});

describe.each(seeds)('trouble (seed %i)', (seed) => {
  it('calls the second pump in a storm, and still holds the well', () => {
    const works = createWaterworks(seed);
    run(works, 300);
    works.setTrouble('storm', true);
    const storm = run(works, 1800);
    expect(storm.went('LAG_CALL', true).length).toBeGreaterThanOrEqual(1);
    expect(storm.high).toBeLessThan(STATION.float);
    expect(storm.went('ALM_HI', true)).toHaveLength(0);
    expect(works.station.truth.spilled).toBe(0);
  });

  it('notices a pump that does not answer, latches the fault, and hands its work to the other', () => {
    const works = createWaterworks(seed);
    works.setTrouble('trip', true);
    const first = run(works, 1200);
    const told = first.went('P101_RUN', true)[0] as Change;
    const fault = first.went('P101_FLT', true)[0] as Change;
    // Five seconds' grace, and the scans either side of it.
    expect(fault.time - told.time).toBeGreaterThanOrEqual(5);
    expect(fault.time - told.time).toBeLessThanOrEqual(5.75);
    const other = first.went('P102_RUN', true)[0] as Change;
    expect(other.time - fault.time).toBeLessThanOrEqual(2 * SCAN);
    expect(works.controller.bit('P101_FLT')).toBe(true);
    // The horn sounds at once; and with nobody answering, the callout goes out ninety seconds on.
    const horn = first.went('HORN', true)[0] as Change;
    expect(horn.time - fault.time).toBeLessThanOrEqual(SCAN);
    const call = first.went('CALLOUT', true)[0] as Change;
    expect(call.time - horn.time).toBeGreaterThanOrEqual(90);
    expect(call.time - horn.time).toBeLessThanOrEqual(91);

    // From then on pump 2 does every pump-down, and the well is held.
    const after = run(works, 2400);
    expect(after.went('P101_RUN', true)).toHaveLength(0);
    expect(after.went('P102_RUN', true).length).toBeGreaterThanOrEqual(3);
    expect(after.high).toBeLessThan(STATION.lead + 0.06);
  });

  it('silences the horn on acknowledge, but clears the fault only on reset, and only if the pump is mended', () => {
    const works = createWaterworks(seed);
    works.setTrouble('trip', true);
    run(works, 900);
    expect(works.controller.bit('HORN')).toBe(true);
    works.press('ack');
    run(works, 2);
    expect(works.controller.bit('HORN')).toBe(false);
    expect(works.controller.bit('CALLOUT')).toBe(false);
    expect(works.controller.bit('P101_FLT')).toBe(true);

    // Reset with the pump still broken: the fault clears, and comes back.
    works.press('reset');
    const again = run(works, 1500);
    expect(again.went('P101_FLT', false)).toHaveLength(1);
    expect(again.went('P101_FLT', true)).toHaveLength(1);
    expect(works.controller.bit('HORN')).toBe(true);

    // Mended, then reset: it stays clear and pump 1 takes its turns again.
    works.setTrouble('trip', false);
    works.press('ack');
    works.press('reset');
    const mended = run(works, 2400);
    expect(works.controller.bit('P101_FLT')).toBe(false);
    expect(mended.went('P101_FLT', true)).toHaveLength(0);
    expect(mended.went('P101_RUN', true).length).toBeGreaterThanOrEqual(1);
  });

  it('pumps on the float alone when the transmitter fails, and says the transmitter is at fault', () => {
    const works = createWaterworks(seed);
    run(works, 200);
    works.setTrouble('dark', true);
    const dark = run(works, 3600);
    expect(dark.went('BKUP_RUN', true).length).toBeGreaterThanOrEqual(2);
    expect(works.controller.bit('LT_FLT')).toBe(true);
    expect(dark.went('ALM_HI', true).length).toBeGreaterThanOrEqual(2);
    // Both pumps answer the float, and the well never spills.
    expect(dark.went('P101_RUN', true).length).toBeGreaterThanOrEqual(2);
    expect(dark.went('P102_RUN', true).length).toBeGreaterThanOrEqual(2);
    expect(dark.high).toBeLessThan(STATION.overflow);
    expect(works.station.truth.spilled).toBe(0);
    // Nor is it pumped dry: the backup stops on its timer.
    expect(dark.low).toBeGreaterThan(STATION.cutout);
  });

  it('rakes on the differential when rags arrive', () => {
    const works = createWaterworks(seed);
    run(works, 100);
    works.setTrouble('rags', true);
    const rags = run(works, 600);
    // Far more often than the ten-minute clock would.
    expect(rags.went('M201_RUN', true).length).toBeGreaterThanOrEqual(6);
    expect(rags.changes.some((change) => change.tag === 'LDSH201' && change.on)).toBe(true);
  });

  it('spills only when two things fail at once', () => {
    const works = createWaterworks(seed);
    works.setTrouble('storm', true);
    works.setTrouble('trip', true);
    const both = run(works, 3600);
    expect(both.went('ALM_HI', true).length).toBeGreaterThanOrEqual(1);
    expect(works.station.truth.spilled).toBeGreaterThan(0);
    // A true high level is not a transmitter fault.
    expect(works.controller.bit('LT_FLT')).toBe(false);
  });
});

describe('the operator’s panel', () => {
  it('runs a pump in Hand whatever the level, down to the cutout and no lower', () => {
    const works = createWaterworks(3);
    works.setSelector(0, 'hand');
    works.setSelector(1, 'off');
    const hand = run(works, 1800);
    expect(hand.went('P101_RUN', true).length).toBeGreaterThanOrEqual(1);
    expect(hand.went('LO_CUT', true).length).toBeGreaterThanOrEqual(1);
    expect(hand.low).toBeGreaterThan(STATION.cutout - 0.06);
    // Having cut out, it waits for the well to refill to the stop level before running again.
    const cut = hand.went('LO_CUT', true)[0] as Change;
    const back = hand.went('P101_RUN', true).find((change) => change.time > cut.time) as Change;
    expect(back.time - cut.time).toBeGreaterThan(30);
    expect(works.controller.bit('P102_RUN')).toBe(false);
  });

  it('lets one pump do everything when the other is switched off', () => {
    const works = createWaterworks(4);
    works.setSelector(0, 'off');
    const day = run(works, 3600);
    expect(day.went('P101_RUN', true)).toHaveLength(0);
    expect(day.went('P102_RUN', true).length).toBeGreaterThanOrEqual(5);
    expect(day.high).toBeLessThan(STATION.lead + 0.06);
    expect(day.went('HORN', true)).toHaveLength(0);
  });

  it('with both pumps off, raises the high-level alarm and pumps nothing', () => {
    const works = createWaterworks(5);
    works.setSelector(0, 'off');
    works.setSelector(1, 'off');
    const day = run(works, 1800);
    expect(day.went('ALM_HI', true)).toHaveLength(1);
    expect(works.station.truth.pumped).toBe(0);
  });
});

describe('stepping', () => {
  it('stops at the next scan in which something changes', () => {
    const works = createWaterworks(1);
    const first = works.stepToChange();
    expect(first.length).toBeGreaterThan(0);
    const scan = works.controller.scans;
    expect(first.every((change) => change.scan === scan)).toBe(true);
    const second = works.stepToChange();
    expect(works.controller.scans).toBeGreaterThan(scan);
    expect(second.length).toBeGreaterThan(0);
  });

  it('logs the events worth an operator’s attention, once each', () => {
    const works = createWaterworks(1);
    run(works, 900);
    const events = works.drain();
    expect(events.some((event) => event.tag === 'P101_RUN' && event.on)).toBe(true);
    expect(events.every((event) => event.tag !== 'ALT_PLS' && event.tag !== 'LEAD_CALL')).toBe(true);
    expect(works.drain()).toEqual([]);
  });

  it('is the same every time for the same seed', () => {
    const a = createWaterworks(9);
    const b = createWaterworks(9);
    a.setTrouble('storm', true);
    b.setTrouble('storm', true);
    expect(run(a, 900).changes).toEqual(run(b, 900).changes);
  });
});
