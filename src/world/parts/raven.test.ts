import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { realm } from '../../content';
import type { PlaceId } from '../../content';
import { INTRO } from '../choreography';
import type { Materials } from '../kit/materials';
import { SITES, WALL } from '../map/geography';
import { PLAIN } from '../map/heightfield';
import { createRaven } from './raven';
import { HEIGHT as WALL_HEIGHT } from './wall';

// The raven only needs a material to hang its geometry on; no GPU is involved in posing it.
const materials = { plumage: new THREE.MeshBasicMaterial() } as unknown as Materials;
const places = realm.map((place) => place.id);

/** Where the raven is at a moment. */
const at = (raven: ReturnType<typeof createRaven>, time: number) => {
  raven.pose?.(time);
  return raven.object.position.clone();
};

/** Distance over the table, ignoring height. */
const across = (a: THREE.Vector3, x: number, z: number) => Math.hypot(a.x - x, a.z - z);

describe('the raven', () => {
  it('waits on the rim of the table until the opening sends it off', () => {
    const raven = createRaven(materials);
    const first = at(raven, 0);
    expect(at(raven, 1).distanceTo(first)).toBe(0);
    expect(first.y).toBeGreaterThan(0.2);
  });

  it('leads the opening: it is at each featured place while the camera is on it, and home by the end', () => {
    const raven = createRaven(materials);
    const home = at(raven, 0);
    for (const [place, time] of [
      ['kings-landing', 4.5],
      ['winterfell', 9],
      ['the-wall', 12.5],
    ] as const) {
      const site = SITES[place];
      expect(across(at(raven, time), site.at[0], site.at[1]), place).toBeLessThan(site.radius + 0.2);
    }
    expect(at(raven, INTRO.end).distanceTo(home)).toBeLessThan(1e-6);
  });

  it('perches on the collar of whichever place it is sent to', () => {
    for (const place of places) {
      const raven = createRaven(materials);
      raven.fly(place, 100);
      const settled = at(raven, 110);
      const site = SITES[place];
      const out = across(settled, site.at[0], site.at[1]);
      expect(out, place).toBeGreaterThan(site.radius);
      expect(out, place).toBeLessThan(site.radius + 0.12);
      expect(settled.y, place).toBeGreaterThan(PLAIN);
      expect(settled.y, place).toBeLessThan(PLAIN + 0.15);
    }
  });

  it('flies in one unbroken movement: no jump at take-off, in the air, or on landing', () => {
    const raven = createRaven(materials);
    raven.fly('riverlands', 100);
    let previous = at(raven, 100);
    for (let time = 100.02; time < 104; time += 0.02) {
      const now = at(raven, time);
      expect(now.distanceTo(previous), `at ${time.toFixed(2)}`).toBeLessThan(0.3);
      previous = now;
    }
  });

  it('can be turned back in mid-air, and leaves from where it then is', () => {
    const raven = createRaven(materials);
    raven.fly('water-gardens', 100);
    const turning = at(raven, 101);
    raven.fly('winterfell', 101);
    expect(at(raven, 101.02).distanceTo(turning)).toBeLessThan(0.3);
    const site = SITES.winterfell;
    expect(across(at(raven, 110), site.at[0], site.at[1])).toBeLessThan(site.radius + 0.12);
  });

  it('goes over the Wall, never through it', () => {
    const journeys: [PlaceId | null, PlaceId | null][] = [
      ['street-of-steel', 'weirwood'],
      ['weirwood', 'iron-throne'],
      ['weirwood', 'the-wall'],
      ['water-gardens', 'weirwood'],
      [null, 'weirwood'],
      ['weirwood', null],
    ];
    for (const [from, to] of journeys) {
      const raven = createRaven(materials);
      raven.fly(from, 100);
      raven.fly(to, 110);
      let crossed = false;
      for (let time = 110; time < 114; time += 0.004) {
        const now = at(raven, time);
        if (Math.abs(now.z - WALL.z) < 0.14) {
          crossed = true;
          expect(now.y, `${from} → ${to}`).toBeGreaterThan(PLAIN + WALL_HEIGHT + 0.12);
        }
      }
      expect(crossed, `${from} → ${to}`).toBe(true);
    }
  });

  it('is aloft only while it is flying', () => {
    const raven = createRaven(materials);
    raven.fly('braavos', 100);
    expect(raven.aloft(99)).toBe(false);
    expect(raven.aloft(101)).toBe(true);
    expect(raven.aloft(110)).toBe(false);
  });
});
