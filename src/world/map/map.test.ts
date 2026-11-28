import { describe, expect, it } from 'vitest';
import type { PlaceId } from '../../content/types';
import { realm } from '../../content';
import { BOUNDS, KINGSROAD, RIVERS, SITES, WALL, distanceToPath, smoothClosed, type Point } from './geography';
import { PLAIN, SEA_FLOOR, SHAFT_FLOOR, buildGround } from './heightfield';
import { buildLandMask } from './landMask';

const mask = buildLandMask();
const ground = buildGround();
const siteEntries = Object.entries(SITES) as [PlaceId, (typeof SITES)[PlaceId]][];

describe('geography', () => {
  it('gives every stop in the realm a site on the table, and nothing else', () => {
    expect(Object.keys(SITES).sort()).toEqual(realm.map((place) => place.id).sort());
    for (const [, site] of siteEntries) {
      expect(site.at[0]).toBeGreaterThan(BOUNDS.minX + site.radius);
      expect(site.at[0]).toBeLessThan(BOUNDS.maxX - site.radius);
      expect(site.at[1]).toBeGreaterThan(BOUNDS.minZ + site.radius);
      expect(site.at[1]).toBeLessThan(BOUNDS.maxZ - site.radius);
    }
  });

  it('keeps sites far enough apart that their mechanisms cannot collide', () => {
    for (const [a, sa] of siteEntries) {
      for (const [b, sb] of siteEntries) {
        if (a >= b) continue;
        const gap = Math.hypot(sa.at[0] - sb.at[0], sa.at[1] - sb.at[1]) - sa.radius - sb.radius;
        expect(gap, `${a} and ${b}`).toBeGreaterThan(0.25);
      }
    }
  });

  it('measures distance to a path, and smooths a polygon without moving it far', () => {
    const path: Point[] = [
      [0, 0],
      [4, 0],
    ];
    expect(distanceToPath(2, 3, path)).toBeCloseTo(3);
    expect(distanceToPath(-3, 4, path)).toBeCloseTo(5);
    const square: Point[] = [
      [0, 0],
      [2, 0],
      [2, 2],
      [0, 2],
    ];
    const rounded = smoothClosed(square, 3);
    expect(rounded.length).toBe(32);
    for (const [x, z] of rounded) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(2);
      expect(z).toBeGreaterThanOrEqual(0);
      expect(z).toBeLessThanOrEqual(2);
    }
  });
});

describe('land mask', () => {
  it('puts every site on land', () => {
    for (const [id, site] of siteEntries) {
      expect(mask.sample(site.at[0], site.at[1]), id).toBeGreaterThan(0.6);
    }
  });

  it('knows sea from land', () => {
    const sea: Point[] = [
      [-5.9, 4], // the Sunset Sea
      [4.6, -1], // the Narrow Sea
      [0, 11.4], // the Summer Sea
      [2.6, 2.3], // Blackwater Bay
    ];
    const land: Point[] = [
      [-1, -6], // the North
      [0, 0], // the Riverlands
      [-2, 6], // the Reach
      [0, -11.5], // beyond the Wall
      [6.1, 0], // the eastern continent
    ];
    for (const [x, z] of sea) expect(mask.sample(x, z), `sea at ${x},${z}`).toBeLessThan(0.2);
    for (const [x, z] of land) expect(mask.sample(x, z), `land at ${x},${z}`).toBeGreaterThan(0.8);
  });

  it('narrows at the Neck', () => {
    const widthAt = (z: number) => {
      let cells = 0;
      for (let x = -5; x <= 4.4; x += 0.05) if (mask.sample(x, z) > 0.5) cells++;
      return cells * 0.05;
    };
    expect(widthAt(-3.0)).toBeLessThan(widthAt(-6.0) * 0.6);
    expect(widthAt(-3.0)).toBeLessThan(widthAt(1.0) * 0.6);
  });
});

describe('ground', () => {
  it('opens a shaft at each site and levels a pad around it', () => {
    for (const [id, site] of siteEntries) {
      const [x, z] = site.at;
      expect(ground.height(x, z), id).toBe(SHAFT_FLOOR);
      // Just outside the platform, all the way round, the ground is level.
      for (let a = 0; a < 6.28; a += 0.4) {
        const r = site.radius + 0.1;
        expect(ground.height(x + Math.cos(a) * r, z + Math.sin(a) * r), id).toBeCloseTo(PLAIN, 2);
      }
    }
  });

  it('lies on the sea bed out at sea and above the waterline inland', () => {
    expect(ground.height(-5.9, 4)).toBeCloseTo(SEA_FLOOR, 1);
    expect(ground.height(-2, 6)).toBeGreaterThan(0);
    expect(ground.landness(-5.9, 4)).toBe(0);
    expect(ground.landness(-2, 6)).toBe(1);
  });

  it('runs every river over dry land, from its source to the reach before its mouth', () => {
    RIVERS.forEach((river, r) => {
      river.slice(0, -1).forEach(([x, z], i) => {
        expect(mask.sample(x, z), `river ${r}, point ${i}`).toBeGreaterThan(0.6);
      });
    });
  });

  it('raises mountains well above the plain', () => {
    let highest = -Infinity;
    for (let x = 1.6; x <= 3; x += 0.05) {
      for (let z = -2.3; z <= -0.9; z += 0.05) highest = Math.max(highest, ground.height(x, z));
    }
    expect(highest).toBeGreaterThan(PLAIN + 0.3);
  });

  it('levels the ground under the Wall wherever the Wall stands on land', () => {
    for (let x = WALL.westX + 0.4; x < WALL.eastX - 0.4; x += 0.3) {
      if (Math.abs(x - SITES['the-wall'].at[0]) < 1) continue;
      expect(ground.height(x, WALL.z)).toBeCloseTo(PLAIN, 1);
    }
  });

  it('marks the Kingsroad, which runs on dry land from the Wall to the capital', () => {
    for (let i = 0; i < KINGSROAD.length - 1; i++) {
      const [ax, az] = KINGSROAD[i] as Point;
      const [bx, bz] = KINGSROAD[i + 1] as Point;
      const x = (ax + bx) / 2;
      const z = (az + bz) / 2;
      expect(ground.road(x, z)).toBe(1);
      expect(ground.road(x + 0.5, z)).toBe(0);
      expect(mask.sample(x, z), `road at ${x.toFixed(1)},${z.toFixed(1)}`).toBeGreaterThan(0.6);
    }
  });
});
