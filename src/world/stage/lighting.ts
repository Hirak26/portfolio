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
  dispose(): void;
}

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
  key.position.set(-12, 10.5, 5);
  key.target.position.set(0.6, 0, 0);
  if (quality.shadows) {
    key.castShadow = true;
    const size = quality.tier === 'wildfire' ? 4096 : 2048;
    key.shadow.mapSize.set(size, size);
    const frustum = key.shadow.camera;
    frustum.left = -14;
    frustum.right = 14;
    frustum.top = 10;
    frustum.bottom = -10;
    frustum.near = 1;
    frustum.far = 44;
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.03;
    key.shadow.radius = 2.5;
  }
  group.add(key, key.target);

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

      // Shadows are redrawn every frame only while things are still rising.
      // Once the opening is over nothing that casts one moves, so the shadow
      // map is drawn a last time and kept: a whole render pass saved per frame.
      if (key.castShadow) {
        const moving = time < INTRO.end + 0.2;
        if (moving) {
          key.shadow.autoUpdate = true;
        } else if (key.shadow.autoUpdate) {
          key.shadow.autoUpdate = false;
          key.shadow.needsUpdate = true;
        }
      }
    },
    dispose() {
      key.shadow.dispose?.();
    },
  };
}
