// Light. The hall is dark; the table is lit warm from the lamp above it and
// cold from the north, so the map runs from ice at one end to fire at the
// other without a single colour being painted that way.

import * as THREE from 'three/webgpu';
import type { Quality } from '../../system/capabilities';
import { INTRO } from '../choreography';
import { easeOutCubic, span } from '../math/ease';

/** Where the astrolabe lamp hangs. Shared with the lamp's model. */
export const LAMP_POSITION = new THREE.Vector3(0.4, 4.55, -2.6);

export interface Lighting {
  group: THREE.Group;
  pose(time: number): void;
  /**
   * Fit the shadows to what the camera is looking at: a square of the table
   * `reach` across each way from `centre`. A close-up gets the whole shadow
   * map to itself, and with it shadows several times sharper. `redraw` says
   * whether anything that casts a shadow has moved since the last frame.
   */
  frame(centre: THREE.Vector3, reach: number, redraw: boolean): void;
  dispose(): void;
}

/** Direction the key light comes from, as an offset from whatever it is aimed at. */
const KEY_FROM = new THREE.Vector3(-12.6, 10.5, 5);

export function createLighting(quality: Quality): Lighting {
  const group = new THREE.Group();
  group.name = 'lighting';

  // What is left when every flame is out: a little cool from above, a little warm bounced off the wood.
  const ambient = new THREE.HemisphereLight(0x2a3a4d, 0x1c1008, 1);
  group.add(ambient);

  // The light that casts the shadows: one warm sun standing in for the lamp
  // and the bank of candles down the west side. It comes from the viewer's
  // left, so the faces turned toward the camera are lit and every shadow
  // falls across the view rather than out of sight behind its castle.
  const key = new THREE.DirectionalLight(0xffe6c9, 1);
  key.position.copy(KEY_FROM);
  key.target.position.set(0, 0, 0);
  if (quality.shadows) {
    key.castShadow = true;
    const size = quality.tier === 'wildfire' ? 4096 : 2048;
    key.shadow.mapSize.set(size, size);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 44;
    key.shadow.radius = 2;
    // Redrawn only when frame() says something has changed.
    key.shadow.autoUpdate = false;
  }
  group.add(key, key.target);

  const framed = { x: Number.NaN, z: Number.NaN, reach: Number.NaN };

  // The lamp's own glow, close and falling off fast: a pool of gold under it.
  const glow = new THREE.PointLight(0xffb469, 1, 26, 2);
  glow.position.copy(LAMP_POSITION);
  group.add(glow);

  // Moonlight through a high window at the north end of the hall: a cold
  // edge along the far side of everything.
  const moon = new THREE.DirectionalLight(0x86b4dc, 1);
  moon.position.set(7, 6, -18);
  moon.target.position.set(0, 0, -4);
  group.add(moon, moon.target);

  // Candlelight from the viewer's side, filling the faces the key leaves in shade.
  const fill = new THREE.DirectionalLight(0xffa868, 1);
  fill.position.set(9, 5, 16);
  fill.target.position.set(0, 0, 0);
  group.add(fill, fill.target);

  // The cold that comes off the Wall itself.
  const frost = new THREE.PointLight(0x9fd4ee, 1, 9, 2);
  frost.position.set(0, 1.5, -9.9);
  group.add(frost);

  return {
    group,
    pose(time) {
      // Everything waits on the lamp: the hall is black until it catches.
      const lit = easeOutCubic(span(time, INTRO.lamp.start, INTRO.lamp.duration));
      // A slow, slight breathing so the light is never perfectly still.
      const breath = 1 + Math.sin(time * 1.7) * 0.015 + Math.sin(time * 4.3 + 1) * 0.008;
      // The key leads, so that what it shadows stays shadowed; the lamp's own
      // glow and the candles only warm what it has already lit.
      ambient.intensity = 0.1 + 0.6 * lit;
      key.intensity = 3.0 * lit * breath;
      glow.intensity = 15 * lit * breath;
      moon.intensity = 0.2 + 0.75 * lit;
      // The fill is the candles' doing, so it arrives when they are lit.
      fill.intensity = 0.5 * easeOutCubic(span(time, INTRO.candles.start, 1.6));
      frost.intensity = 9 * easeOutCubic(span(time, INTRO.wall.start, 2.2));
    },
    frame(centre, reach, redraw) {
      if (!key.castShadow) return;
      // Move the shadow's field of view only when the view has moved on
      // noticeably: shifting it every frame makes shadow edges crawl.
      const shifted =
        !(Math.abs(centre.x - framed.x) < reach * 0.12) ||
        !(Math.abs(centre.z - framed.z) < reach * 0.12) ||
        !(Math.abs(reach - framed.reach) < reach * 0.12);
      if (shifted) {
        framed.x = centre.x;
        framed.z = centre.z;
        framed.reach = reach;
        key.target.position.set(centre.x, 0, centre.z);
        key.position.set(centre.x, 0, centre.z).add(KEY_FROM);
        const frustum = key.shadow.camera;
        frustum.left = -reach;
        frustum.right = reach;
        frustum.top = reach;
        frustum.bottom = -reach;
        frustum.updateProjectionMatrix();
        // Bias in proportion to the size of a shadow texel, so a wide view
        // does not speckle and a close one does not detach shadows from feet.
        key.shadow.bias = -0.00004 * reach;
        key.shadow.normalBias = 0.0022 * reach;
      }
      // The shadow map is a whole extra render of the scene. Once nothing
      // that casts a shadow is moving it is drawn a last time and kept.
      if (shifted || redraw) key.shadow.needsUpdate = true;
    },
    dispose() {
      key.shadow.dispose?.();
    },
  };
}
