// The mechanism every holdfast arrives on. A toothed brass collar sits on the
// ground around a shaft; a pinion beside it turns the collar; and as the
// collar winds, a platform climbs the shaft carrying the holdfast, which then
// assembles itself part by part (see kit/materials.ts for how).

import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PlaceId } from '../../content/types';
import { gearGeometry, setGearAngle } from '../kit/geometry';
import type { Materials } from '../kit/materials';
import type { Site } from '../map/geography';
import { PLAIN } from '../map/heightfield';
import { easeOutBack, easeOutCubic, span } from '../math/ease';
import { centreDistance, drivenAngle, type GearSpec } from '../math/gear';
import { seedFrom } from '../math/rng';
import type { Holdfast } from './models/kit';
import { disposeGeometries } from './part';

export interface Lift {
  id: PlaceId;
  object: THREE.Object3D;
  site: Site;
  /** A point just above the holdfast's highest roof once it has risen, for its nameplate. */
  crown: THREE.Vector3;
  /** Height of the holdfast above the ground, for framing it. */
  height: number;
  /** Seconds from the start of its rise until the last part is in place. */
  span: number;
  /**
   * Pose the mechanism `since` seconds after it began to rise (negative
   * before it has). `flourish` is 0 to 1 through a salute: the collar takes a
   * turn and the upper works drop and re-seat.
   */
  pose(since: number, flourish: number): void;
  dispose(): void;
}

const MODULE = 0.04;
const COLLAR_THICKNESS = 0.07;
const PINION: GearSpec = { teeth: 8, module: MODULE };
/** How many times the collar turns while it winds the platform up. */
const COLLAR_TURNS = 0.75;
/** Seconds the platform takes to climb its shaft. */
export const CLIMB = 0.9;
/** The holdfast starts assembling a little before the platform seats. */
const UNFOLD_LEAD = 0.45;

export function createLift(id: PlaceId, site: Site, holdfast: Holdfast, materials: Materials): Lift {
  const group = new THREE.Group();
  group.name = `lift:${id}`;
  group.position.set(site.at[0], 0, site.at[1]);

  // The collar: a ring gear whose bore is the mouth of the shaft.
  const collarSpec: GearSpec = { teeth: Math.round((2 * (site.radius + 0.062)) / MODULE), module: MODULE };
  const collar = new THREE.Mesh(gearGeometry(collarSpec, { thickness: COLLAR_THICKNESS, inner: site.radius + 0.004 }), materials.brass);
  collar.position.y = PLAIN + COLLAR_THICKNESS;
  group.add(collar);

  // The pinion that drives it, set at a bearing that differs from site to site.
  const bearing = ((seedFrom(id) % 360) * Math.PI) / 180;
  const reach = centreDistance(collarSpec, PINION);
  // Its hub is fused onto it: one object to draw instead of two.
  // (A gear is cut from a flat shape and has no index; the hub must match it to be fused.)
  const hub = new THREE.CylinderGeometry(0.03, 0.036, 0.05, 10).toNonIndexed();
  hub.translate(0, 0.02, 0);
  const pinionShape = mergeGeometries([gearGeometry(PINION, { thickness: COLLAR_THICKNESS * 0.85 }), hub], false);
  const pinion = new THREE.Mesh(pinionShape ?? hub, materials.brass);
  pinion.position.set(Math.cos(bearing) * reach, PLAIN + COLLAR_THICKNESS * 0.85, Math.sin(bearing) * reach);
  group.add(pinion);

  // The carriage: the holdfast on its platform (which is part of its mesh).
  const carriage = new THREE.Group();
  carriage.add(holdfast.mesh);
  group.add(carriage);

  holdfast.mesh.geometry.computeBoundingBox();
  const height = holdfast.mesh.geometry.boundingBox?.max.y ?? 0.3;
  // Far enough down that nothing shows above the lip of the shaft before the climb.
  const drop = 0.35;

  return {
    id,
    object: group,
    site,
    height,
    span: CLIMB - UNFOLD_LEAD + holdfast.span,
    crown: new THREE.Vector3(site.at[0], PLAIN + height + 0.12, site.at[1]),
    pose(since, flourish) {
      const lifted = easeOutBack(span(since, 0, CLIMB), 0.04);
      carriage.position.y = PLAIN - drop * (1 - lifted);
      carriage.visible = since > -0.2;

      // The collar winds as the platform climbs and stops the moment it seats;
      // a salute sends it round once more.
      const wound = easeOutCubic(span(since, 0, CLIMB));
      const salute = flourish > 0 ? easeOutCubic(flourish) : 0;
      const collarAngle = ((wound - 1) * COLLAR_TURNS + salute) * Math.PI * 2;
      setGearAngle(collar, collarAngle);
      setGearAngle(pinion, drivenAngle(collarSpec, collarAngle, PINION, bearing));

      // The holdfast's own clock. In a salute it is wound back partway and
      // run forward again, so the towers drop and re-seat.
      let unfold = since - (CLIMB - UNFOLD_LEAD);
      if (flourish > 0 && flourish < 1) {
        const rewound = holdfast.span * 0.3;
        unfold = Math.min(unfold, rewound + (holdfast.span - rewound) * flourish * 1.02);
      }
      holdfast.mesh.userData.unfold = unfold;
    },
    dispose() {
      disposeGeometries(group);
    },
  };
}
