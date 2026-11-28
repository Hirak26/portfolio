import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { realm } from '../../../content';
import type { PlaceId } from '../../../content';
import { ALL_STILL, FEATURED, INTRO, THE_REST, riseStart } from '../../choreography';
import { SURFACE, arrives, block, fuse, made } from '../../kit/geometry';
import type { Materials } from '../../kit/materials';
import { SITES } from '../../map/geography';
import { buildHoldfast } from '../holdfasts';

// Models only need a material to hang their geometry on; no GPU is involved in building them.
const materials = { painted: new THREE.MeshBasicMaterial() } as unknown as Materials;
const places = realm.map((place) => place.id);

describe('cues', () => {
  it('grow a part from its own base, or lift it by its own height, unless told otherwise', () => {
    const wall = arrives(block(0, 0, 1, 2, 1, 0xffffff, { base: 0.5 }), { at: 1.5, over: 0.4 });
    const cue = wall.getAttribute('cue');
    expect([cue.getX(0), cue.getY(0), cue.getZ(0), cue.getW(0)]).toEqual([1.5, expect.closeTo(0.4), 0.5, 0]);

    const tier = arrives(block(0, 0, 1, 2, 1, 0xffffff, { base: 0.5 }), { at: 2, by: 'lifting' });
    expect(tier.getAttribute('cue').getZ(0)).toBeCloseTo(2);
    expect(tier.getAttribute('cue').getW(0)).toBe(1);

    const window = arrives(block(0, 0, 0.1, 0.2, 0.1, 0xffffff, { base: 1.2 }), { at: 1.5, base: 0.5 });
    expect(window.getAttribute('cue').getZ(0)).toBe(0.5);
  });

  it('survive fusing, and a part without one is simply there from the start', () => {
    const cued = made(arrives(block(0, 0, 1, 1, 1, 0xff0000), { at: 3 }), SURFACE.masonry);
    const plain = block(2, 0, 1, 1, 1, 0x00ff00);
    const fused = fuse([cued, plain]);
    const cue = fused.getAttribute('cue');
    const look = fused.getAttribute('look');
    const half = cue.count / 2;
    expect(cue.getX(0)).toBe(3);
    expect(look.getX(0)).toBe(SURFACE.masonry);
    // The second part's cue is long past, so the shader always finds it finished.
    expect(cue.getX(half)).toBeLessThan(-10);
    expect(look.getX(half)).toBe(SURFACE.plain);
    for (const name of ['position', 'normal', 'color', 'look', 'cue']) expect(fused.getAttribute(name).count).toBe(cue.count);
  });
});

describe('holdfasts', () => {
  const built = new Map(places.map((id) => [id, buildHoldfast(id, SITES[id], materials)]));

  it('gives every place on the map a model that fits its platform', () => {
    for (const id of places) {
      const { mesh } = built.get(id) as ReturnType<typeof buildHoldfast>;
      mesh.geometry.computeBoundingBox();
      const box = mesh.geometry.boundingBox as THREE.Box3;
      const reach = Math.max(Math.abs(box.min.x), Math.abs(box.max.x), Math.abs(box.min.z), Math.abs(box.max.z));
      // Nothing may overhang the collar by more than a pennant's width.
      expect(reach, id).toBeLessThan(SITES[id].radius * 1.12);
      expect(box.max.y, id).toBeGreaterThan(0.15);
      // The Hightower is meant to out-top the Wall; nothing should come near the lamp.
      expect(box.max.y, id).toBeLessThan(1.6);
    }
  });

  it('assembles each one in a few seconds, with nothing cued before its platform arrives', () => {
    for (const id of places) {
      const { mesh, span } = built.get(id) as ReturnType<typeof buildHoldfast>;
      expect(span, id).toBeGreaterThan(0.8);
      expect(span, id).toBeLessThan(3.6);
      const cue = mesh.geometry.getAttribute('cue');
      for (let i = 0; i < cue.count; i += 97) {
        const at = cue.getX(i);
        // Either cued during the unfolding, or (the platform) there from the start.
        expect(at >= 0 || at < -10, `${id} cue at ${at}`).toBe(true);
        expect(cue.getY(i), id).toBeGreaterThan(0);
      }
    }
  });

  it('keeps every model within its triangle budget', () => {
    let total = 0;
    for (const id of places) {
      const triangles = (built.get(id) as ReturnType<typeof buildHoldfast>).mesh.geometry.getAttribute('position').count / 3;
      expect(triangles, id).toBeLessThan(26_000);
      total += triangles;
    }
    expect(total).toBeLessThan(160_000);
  });

  it('builds the same model every time', () => {
    for (const id of ['kings-landing', 'weirwood', 'iron-throne'] as PlaceId[]) {
      const again = buildHoldfast(id, SITES[id], materials).mesh.geometry.getAttribute('position');
      const first = (built.get(id) as ReturnType<typeof buildHoldfast>).mesh.geometry.getAttribute('position');
      expect(again.count).toBe(first.count);
      expect(Array.from(again.array.slice(0, 300))).toEqual(Array.from(first.array.slice(0, 300)));
    }
  });
});

describe('the opening', () => {
  it('raises the three featured places first, in the order the camera visits them', () => {
    const rises = FEATURED.map((place) => riseStart(place.id));
    expect(rises).toEqual([...rises].sort((a, b) => a - b));
    for (const id of THE_REST) expect(riseStart(id)).toBeGreaterThan(Math.max(...rises));
  });

  it('has a cue for every place, and none left over', () => {
    const scheduled = [...FEATURED.map((place) => place.id), ...THE_REST].sort();
    expect(scheduled).toEqual([...places].sort());
  });

  it('raises the Wall before Castle Black rises at its foot', () => {
    expect(INTRO.wall.start).toBeLessThan(riseStart('the-wall'));
  });

  it('is over, with everything still, a few seconds after the last place starts to rise', () => {
    const last = Math.max(...places.map(riseStart));
    expect(INTRO.end).toBeGreaterThan(INTRO.cameraSettles);
    // Time for the slowest model to climb its shaft and finish assembling.
    expect(ALL_STILL).toBeGreaterThan(last + 0.9 + 3.6);
  });
});
