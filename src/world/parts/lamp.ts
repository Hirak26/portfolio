// The lamp over the table: an armillary sphere, brass rings turning about a
// burning core. It is the sigil of House Modi (an astrolabe set in a gear)
// built in the round, and the source of the hall's light.

import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { INTRO } from '../choreography';
import { gearGeometry, setGearAngle } from '../kit/geometry';
import type { Materials } from '../kit/materials';
import { easeOutCubic, span, spinDown } from '../math/ease';
import type { GearSpec } from '../math/gear';
import { LAMP_POSITION } from '../stage/lighting';
import { disposeGeometries, type Part } from './part';

const HORIZON: GearSpec = { teeth: 40, module: 0.052 };

export function createLamp(materials: Materials): Part {
  const group = new THREE.Group();
  group.name = 'lamp';
  group.position.copy(LAMP_POSITION);

  // The flame at the centre. Drawn far brighter than white, so it blooms.
  const fire = new THREE.MeshBasicNodeMaterial({ color: 0xffffff });
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 16), fire);
  group.add(core);

  // Three rings on three axes: a meridian, an ecliptic and an equator.
  const band = (radius: number) => {
    return new THREE.Mesh(new THREE.TorusGeometry(radius, 0.03, 6, 72), materials.brass);
  };
  const meridian = band(0.46);
  const ecliptic = band(0.62);
  const equator = band(0.78);
  // Each ring rides in a cradle tilted its own way, and turns within it.
  const tilts: [number, number][] = [
    [0, 0],
    [0.41, 0.9],
    [1.2, -0.5],
  ];
  [meridian, ecliptic, equator].forEach((ring, i) => {
    const cradle = new THREE.Group();
    const [tiltX, tiltZ] = tilts[i] as [number, number];
    cradle.rotation.set(tiltX, 0, tiltZ);
    cradle.add(ring);
    group.add(cradle);
  });

  // The horizon ring: a gear lying level around the whole, as on the sigil.
  const horizon = new THREE.Mesh(gearGeometry(HORIZON, { thickness: 0.05, inner: 0.86 }), materials.brass);
  horizon.position.y = 0.025;
  group.add(horizon);

  // A fixed outer meridian the whole instrument hangs in, and four spokes
  // carrying the horizon ring from it.
  // None of it moves, so it is fused into one mesh.
  const still: THREE.BufferGeometry[] = [new THREE.TorusGeometry(0.95, 0.036, 6, 80)];
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2;
    const spoke = new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6);
    spoke.rotateZ(Math.PI / 2);
    spoke.rotateY(-angle);
    spoke.translate(Math.cos(angle) * 0.86, 0, Math.sin(angle) * 0.86);
    still.push(spoke);
  }
  // The chain, going up out of the light.
  const chain = new THREE.CylinderGeometry(0.02, 0.02, 9, 6);
  chain.translate(0, 0.95 + 4.5, 0);
  still.push(chain);
  const frame = mergeGeometries(still, false);
  if (frame) group.add(new THREE.Mesh(frame, materials.bronze));
  for (const part of still) part.dispose();

  group.scale.setScalar(1.25);

  return {
    object: group,
    pose(time) {
      const lit = easeOutCubic(span(time, INTRO.lamp.start, INTRO.lamp.duration));
      const flicker = 1 + Math.sin(time * 9.1) * 0.03 + Math.sin(time * 23.7 + 2) * 0.02;
      fire.color.setRGB(1.0, 0.62, 0.26).multiplyScalar(0.05 + 7.5 * lit * flicker);
      core.scale.setScalar(0.55 + 0.45 * lit);

      // The rings are flung into motion as the lamp catches, then settle to a slow turn.
      meridian.rotation.y = spinDown(time, 0.1, 5.5, 2.5, 0.16);
      ecliptic.rotation.y = -spinDown(time, 0.1, 6, 2, 0.11);
      equator.rotation.y = spinDown(time, 0.1, 6.5, 1.5, 0.07);
      setGearAngle(horizon, spinDown(time, 0.1, 6, 0.75, -0.035));
    },
    dispose() {
      disposeGeometries(group);
      fire.dispose();
    },
  };
}
