import { describe, expect, it } from 'vitest';
import { clamp01, easeInOutCubic, easeOutBack, easeOutCubic, span, spinDown } from './ease';
import { centreDistance, drivenAngle, gearDims, gearOutline, type GearSpec } from './gear';
import { createNoise } from './noise';
import { between, mulberry32, seedFrom } from './rng';

describe('seeded randomness', () => {
  it('replays the same sequence for the same seed', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    expect(Array.from({ length: 5 }, a)).toEqual(Array.from({ length: 5 }, b));
  });

  it('gives different sequences for different seeds, all within [0, 1)', () => {
    const a = Array.from({ length: 200 }, mulberry32(1));
    const b = Array.from({ length: 200 }, mulberry32(2));
    expect(a).not.toEqual(b);
    expect(Math.min(...a)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...a)).toBeLessThan(1);
  });

  it('keeps `between` inside its bounds and seeds names stably', () => {
    const rng = mulberry32(7);
    for (let i = 0; i < 100; i++) {
      const v = between(rng, -3, 5);
      expect(v).toBeGreaterThanOrEqual(-3);
      expect(v).toBeLessThan(5);
    }
    expect(seedFrom('winterfell')).toBe(seedFrom('winterfell'));
    expect(seedFrom('winterfell')).not.toBe(seedFrom('the-wall'));
  });
});

describe('noise', () => {
  const noise = createNoise(3);

  it('is deterministic and stays in range', () => {
    const again = createNoise(3);
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < 2000; i++) {
      const x = i * 0.137;
      const y = i * 0.071 - 20;
      const v = noise.at(x, y);
      expect(v).toBe(again.at(x, y));
      min = Math.min(min, v);
      max = Math.max(max, v);
      expect(noise.ridged(x, y)).toBeGreaterThanOrEqual(0);
      expect(noise.ridged(x, y)).toBeLessThanOrEqual(1);
    }
    expect(min).toBeGreaterThanOrEqual(-1.001);
    expect(max).toBeLessThanOrEqual(1.001);
    // It should actually use its range, not hover around zero.
    expect(max - min).toBeGreaterThan(1);
  });

  it('is continuous: nearby points have nearby values', () => {
    for (let i = 0; i < 200; i++) {
      const x = i * 0.31;
      expect(Math.abs(noise.fbm(x, 1.5) - noise.fbm(x + 0.001, 1.5))).toBeLessThan(0.02);
    }
  });
});

describe('easing', () => {
  it('starts at 0 and ends at 1', () => {
    for (const ease of [easeOutCubic, easeInOutCubic, (t: number) => easeOutBack(t)]) {
      expect(ease(0)).toBeCloseTo(0, 6);
      expect(ease(1)).toBeCloseTo(1, 6);
    }
  });

  it('overshoots by exactly the amount asked for, then settles', () => {
    for (const overshoot of [0.05, 0.1, 0.2]) {
      let peak = 0;
      for (let t = 0; t <= 1; t += 0.001) peak = Math.max(peak, easeOutBack(t, overshoot));
      expect(peak - 1).toBeCloseTo(overshoot, 3);
    }
  });

  it('measures progress through a time window', () => {
    expect(span(1, 2, 4)).toBe(0);
    expect(span(4, 2, 4)).toBe(0.5);
    expect(span(9, 2, 4)).toBe(1);
    expect(clamp01(-2)).toBe(0);
  });

  it('spins a wheel down into its idle speed without a jolt', () => {
    const idle = 0.3;
    const angle = (t: number) => spinDown(t, 1, 2, 3, idle);
    const speed = (t: number) => (angle(t + 1e-4) - angle(t - 1e-4)) / 2e-4;
    // Fast during the flourish, exactly idle afterwards, and no step where one becomes the other.
    expect(speed(1.2)).toBeGreaterThan(idle * 10);
    expect(speed(3.5)).toBeCloseTo(idle, 4);
    expect(speed(2.999)).toBeCloseTo(speed(3.001), 2);
    // Never runs backwards.
    for (let t = 0; t < 5; t += 0.05) expect(angle(t + 0.05)).toBeGreaterThanOrEqual(angle(t));
  });
});

describe('gears', () => {
  const driver: GearSpec = { teeth: 12, module: 0.1 };
  const driven: GearSpec = { teeth: 30, module: 0.1 };

  it('sizes a gear from its tooth count and module', () => {
    const dims = gearDims(driver);
    expect(dims.pitchRadius).toBeCloseTo(0.6);
    expect(dims.outerRadius).toBeGreaterThan(dims.pitchRadius);
    expect(dims.rootRadius).toBeLessThan(dims.pitchRadius);
    expect(centreDistance(driver, driven)).toBeCloseTo(0.6 + 1.5);
  });

  it('draws four outline points per tooth, between root and tip', () => {
    const outline = gearOutline(driver);
    const { outerRadius, rootRadius } = gearDims(driver);
    expect(outline).toHaveLength(48);
    for (const [x, y] of outline) {
      const r = Math.hypot(x, y);
      expect(r).toBeGreaterThanOrEqual(rootRadius - 1e-9);
      expect(r).toBeLessThanOrEqual(outerRadius + 1e-9);
    }
  });

  it('keeps a driver tooth facing a driven gap at the point of contact', () => {
    // Nearest distance, in units of one tooth pitch, from `angle` to a tooth centre.
    const toothPhase = (spec: GearSpec, rotation: number, angle: number) => {
      const pitch = (Math.PI * 2) / spec.teeth;
      const turns = (angle - rotation) / pitch;
      return Math.abs(turns - Math.round(turns));
    };
    for (const bearing of [0, 0.7, 2.2, -1.3]) {
      for (let driverAngle = 0; driverAngle < 3; driverAngle += 0.173) {
        const angle = drivenAngle(driver, driverAngle, driven, bearing);
        // Where the driver is in its tooth cycle at the contact point…
        const driverPhase = toothPhase(driver, driverAngle, bearing);
        // …the driven gear must be the opposite: tooth centre ↔ gap centre.
        const drivenPhase = toothPhase(driven, angle, bearing + Math.PI);
        expect(driverPhase + drivenPhase).toBeCloseTo(0.5, 6);
      }
    }
  });

  it('turns the driven gear the other way, slower by the tooth ratio', () => {
    const a0 = drivenAngle(driver, 0, driven, 0);
    const a1 = drivenAngle(driver, 1, driven, 0);
    expect(a1 - a0).toBeCloseTo(-12 / 30);
  });
});
