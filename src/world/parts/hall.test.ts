import { describe, expect, it } from 'vitest';
import { BOUNDS } from '../map/geography';
import { centreDistance } from '../math/gear';
import { GREAT_WHEELS, HALL_FLOOR, buildHallShell } from './hall';
import { RIM_WIDTH } from './table';

describe('the hall', () => {
  const shell = buildHallShell();
  const vertices = shell.position.length / 3;

  it('is one painted mesh of modest size', () => {
    expect(vertices % 3).toBe(0);
    expect(vertices / 3).toBeGreaterThan(5_000);
    expect(vertices / 3).toBeLessThan(45_000);
    expect(shell.warm.length).toBe(shell.position.length);
    expect(shell.cold.length).toBe(shell.position.length);
  });

  it('has a place and a colour for every vertex, and no light that is less than none', () => {
    for (const values of [shell.position, shell.warm, shell.cold]) {
      for (let i = 0; i < values.length; i++) {
        if (!Number.isFinite(values[i])) throw new Error(`value ${i} is ${values[i]}`);
      }
    }
    for (const colours of [shell.warm, shell.cold]) {
      for (let i = 0; i < colours.length; i++) {
        if ((colours[i] as number) < 0) throw new Error(`colour ${i} is negative`);
      }
    }
  });

  it('lies wholly below the table’s top wherever the table stands', () => {
    // Nothing of the hall may come up through the map.
    const halfWidth = BOUNDS.maxX + RIM_WIDTH;
    const halfLength = BOUNDS.maxZ + RIM_WIDTH;
    for (let i = 0; i < vertices; i++) {
      const x = shell.position[i * 3] as number;
      const y = shell.position[i * 3 + 1] as number;
      const z = shell.position[i * 3 + 2] as number;
      if (Math.abs(x) < halfWidth && Math.abs(z) < halfLength) expect(y).toBeLessThan(HALL_FLOOR + 0.6);
    }
  });

  it('is lit: firelight reaches the floor beside the table, and fades toward the far end', () => {
    let near = 0;
    let far = 0;
    for (let i = 0; i < vertices; i++) {
      const x = shell.position[i * 3] as number;
      const y = shell.position[i * 3 + 1] as number;
      const z = shell.position[i * 3 + 2] as number;
      if (Math.abs(y - HALL_FLOOR) > 0.001) continue;
      const brightness = shell.warm[i * 3] as number;
      if (Math.abs(x) > 11 && Math.abs(x) < 13 && Math.abs(z) < 2) near = Math.max(near, brightness);
      if (Math.abs(x) < 3 && z > 34) far = Math.max(far, brightness);
    }
    expect(near).toBeGreaterThan(0.03);
    expect(far).toBeLessThan(near / 3);
  });

  it('meshes its great wheels: each driven wheel sits at the right distance from its driver', () => {
    for (const wheel of GREAT_WHEELS) {
      if (!wheel.drivenBy) continue;
      const driver = GREAT_WHEELS[wheel.drivenBy.wheel];
      if (!driver) throw new Error('a wheel is driven by one that does not exist');
      const apart = Math.hypot(wheel.at[0] - driver.at[0], wheel.at[1] - driver.at[1]);
      expect(apart).toBeCloseTo(centreDistance(driver.spec, wheel.spec), 6);
    }
  });
});
