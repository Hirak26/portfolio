import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../world/math/rng';
import { averageDepth, growForest } from './forest';
import { PLANT, createPlant, type Attack } from './plant';
import { createWatch, type Blasts } from './watch';

describe('the lift station', () => {
  it('fills and pumps down between its two levels, and never spills, left alone', () => {
    const plant = createPlant(3);
    let starts = 0;
    let was = 0;
    for (let i = 0; i < 6 * 3600; i++) {
      const reading = plant.step();
      if (reading.run === 1 && was === 0) starts++;
      was = reading.run;
      expect(plant.truth.spilling).toBe(false);
      expect(plant.truth.level).toBeGreaterThan(PLANT.low - 0.15);
      expect(plant.truth.level).toBeLessThan(PLANT.high + 0.15);
    }
    // A cycle takes several minutes: a few dozen in six hours.
    expect(starts).toBeGreaterThan(30);
    expect(starts).toBeLessThan(90);
  });

  it('is the same plant every time for the same seed', () => {
    const a = createPlant(11);
    const b = createPlant(11);
    for (let i = 0; i < 500; i++) expect(a.step()).toEqual(b.step());
  });

  it('spills if its pump is held off, whatever the control room is shown', () => {
    for (const attack of ['forced-off', 'replay'] as Attack[]) {
      const plant = createPlant(5);
      for (let i = 0; i < 1800; i++) plant.step();
      plant.setAttack(attack);
      for (let i = 0; i < 1800; i++) plant.step();
      expect(plant.truth.spilling, attack).toBe(true);
    }
  });

  it('shows the control room a healthy well during a replay, joined on without a jump', () => {
    const plant = createPlant(5);
    let last = 0;
    for (let i = 0; i < 2400; i++) last = plant.step().level;
    plant.setAttack('replay');
    for (let i = 0; i < 1500; i++) {
      const { level } = plant.step();
      expect(Math.abs(level - last)).toBeLessThan(0.04);
      expect(level).toBeLessThan(PLANT.high + 0.1);
      last = level;
    }
  });
});

describe('the isolation forest', () => {
  const rng = mulberry32(4);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
  const crowd = Array.from({ length: 2000 }, () => [gauss(), gauss() * 0.5 + 3]);
  const forest = growForest(crowd, { rng, trees: 100 });

  it('scores a point in the crowd as ordinary and a point far from it as isolated', () => {
    expect(forest.score([0, 3])).toBeLessThan(0.5);
    expect(forest.score([6, 3])).toBeGreaterThan(0.6);
    expect(forest.score([0, 9])).toBeGreaterThan(0.6);
  });

  it('scores further out as more isolated', () => {
    expect(forest.score([4, 3])).toBeGreaterThan(forest.score([2, 3]));
    expect(forest.score([2, 3])).toBeGreaterThan(forest.score([0.2, 3]));
  });

  it('uses the textbook depth correction for leaves', () => {
    expect(averageDepth(1)).toBe(0);
    expect(averageDepth(2)).toBe(1);
    expect(averageDepth(256)).toBeCloseTo(10.24, 1);
  });
});

describe('the Watch', () => {
  /** Run a watch for a while, optionally letting something in part-way; report the loudest the horn got, and when it first sounded. */
  const run = (seed: number, attack: Attack | null, seconds: number) => {
    const watch = createWatch(seed);
    for (let i = 0; i < 600; i++) expect(watch.step().blasts, 'before anything happens').toBe(0);
    watch.setAttack(attack);
    let loudest: Blasts = 0;
    let first = -1;
    for (let i = 0; i < seconds; i++) {
      const { blasts } = watch.step();
      if (blasts > 0 && first < 0) first = i;
      if (blasts > loudest) loudest = blasts;
    }
    return { loudest, first, watch };
  };

  it('keeps silent through hours of ordinary operation', () => {
    for (const seed of [2026, 9, 77]) expect(run(seed, null, 5 * 3600).loudest, `seed ${seed}`).toBe(0);
  });

  it('sounds once for a storm: unusual, but everything agrees', () => {
    for (const seed of [2026, 9, 77]) {
      const { loudest, first } = run(seed, 'storm', 1800);
      expect(loudest, `seed ${seed}`).toBe(1);
      expect(first, `seed ${seed}`).toBeLessThan(600);
    }
  });

  it('sounds twice when the pump is held off: the plant has gone where it never goes', () => {
    for (const seed of [2026, 9, 77]) {
      const { loudest, first } = run(seed, 'forced-off', 1500);
      expect(loudest, `seed ${seed}`).toBe(2);
      expect(first, `seed ${seed}`).toBeLessThan(600);
    }
  });

  it('sounds three times for a replay: the well looks healthy, but the readings cannot all be true', () => {
    for (const seed of [2026, 9, 77]) {
      const { loudest, first } = run(seed, 'replay', 1800);
      expect(loudest, `seed ${seed}`).toBe(3);
      expect(first, `seed ${seed}`).toBeLessThan(900);
    }
  });

  it('falls silent again once the plant is put right', () => {
    const { watch } = run(2026, 'forced-off', 900);
    watch.setAttack(null);
    let blasts: Blasts = 0;
    for (let i = 0; i < 1800; i++) blasts = watch.step().blasts;
    expect(blasts).toBe(0);
    expect(watch.plant.truth.spilling).toBe(false);
  });

  it('does not take an alarm back by itself: a replay looks innocent for minutes at a time', () => {
    const { watch } = run(2026, 'replay', 1200);
    for (let i = 0; i < 1200; i++) expect(watch.step().blasts).toBe(3);
  });
});
