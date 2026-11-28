// The mechanism every holdfast arrives on. A toothed brass collar sits on the
// ground around a shaft; a pinion beside it turns the collar; and as the
// collar winds, a platform climbs the shaft carrying the holdfast, which then
// unfolds stage by stage: walls first, towers after, spires last.

import * as THREE from 'three/webgpu';
import type { PlaceId } from '../../content/types';
import { INTRO, riseStart } from '../choreography';
import { gearGeometry, setGearAngle } from '../kit/geometry';
import type { Materials } from '../kit/materials';
import type { Site } from '../map/geography';
import { PLAIN } from '../map/heightfield';
import { easeOutBack, easeOutCubic, lerp, span } from '../math/ease';
import { centreDistance, drivenAngle, gearDims, type GearSpec } from '../math/gear';
import { seedFrom } from '../math/rng';
import { disposeGeometries, type Part } from './part';

/** What stands on a lift. */
export interface Holdfast {
  /** Meshes in the order they unfold: foundations, then towers, then the last flourishes. */
  stages: THREE.Mesh[];
}

export interface Lift extends Part {
  id: PlaceId;
  /** A point just above the holdfast's highest roof once it has risen, for its nameplate. */
  crown: THREE.Vector3;
}

const MODULE = 0.04;
const COLLAR_THICKNESS = 0.07;
const PINION: GearSpec = { teeth: 8, module: MODULE };
/** How many times the collar turns while it winds the platform up. */
const COLLAR_TURNS = 0.75;

export function createLift(id: PlaceId, site: Site, holdfast: Holdfast, materials: Materials): Lift {
  const group = new THREE.Group();
  group.name = `lift:${id}`;
  group.position.set(site.at[0], 0, site.at[1]);

  // The collar: a ring gear whose bore is the mouth of the shaft.
  const collarSpec: GearSpec = { teeth: Math.round((2 * (site.radius + 0.062)) / MODULE), module: MODULE };
  const collar = new THREE.Mesh(
    gearGeometry(collarSpec, { thickness: COLLAR_THICKNESS, inner: site.radius + 0.004 }),
    materials.brass,
  );
  collar.position.y = PLAIN + COLLAR_THICKNESS;
  group.add(collar);

  // The pinion that drives it, set at a bearing that differs from site to site.
  const bearing = ((seedFrom(id) % 360) * Math.PI) / 180;
  const reach = centreDistance(collarSpec, PINION);
  const pinion = new THREE.Mesh(gearGeometry(PINION, { thickness: COLLAR_THICKNESS * 0.85 }), materials.brass);
  pinion.position.set(Math.cos(bearing) * reach, PLAIN + COLLAR_THICKNESS * 0.85, Math.sin(bearing) * reach);
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.036, 0.05, 10), materials.bronze);
  axle.position.set(pinion.position.x, PLAIN + COLLAR_THICKNESS + 0.012, pinion.position.z);
  group.add(pinion, axle);

  // The carriage: platform and holdfast, travelling together.
  const carriage = new THREE.Group();
  const platform = new THREE.Mesh(new THREE.CylinderGeometry(site.radius, site.radius, 0.12, 40), materials.bronze);
  platform.position.y = -0.06;
  carriage.add(platform);

  let height = 0;
  for (const stage of holdfast.stages) {
    stage.castShadow = true;
    stage.receiveShadow = true;
    stage.geometry.computeBoundingBox();
    height = Math.max(height, stage.geometry.boundingBox?.max.y ?? 0);
    carriage.add(stage);
  }
  group.add(carriage);

  // Far enough down that the tallest roof starts below the lip of the shaft.
  const drop = height + 0.1;
  const start = riseStart(id);
  const duration = INTRO.rise.duration;

  return {
    id,
    object: group,
    crown: new THREE.Vector3(site.at[0], PLAIN + height + 0.14, site.at[1]),
    pose(time) {
      const lifted = easeOutBack(span(time, start, duration * 0.7), 0.05);
      carriage.position.y = PLAIN - drop * (1 - lifted);

      // The collar winds as the platform climbs, and stops the moment it seats.
      const wound = easeOutCubic(span(time, start, duration * 0.72));
      const collarAngle = (wound - 1) * COLLAR_TURNS * Math.PI * 2;
      setGearAngle(collar, collarAngle);
      setGearAngle(pinion, drivenAngle(collarSpec, collarAngle, PINION, bearing));

      holdfast.stages.forEach((stage, i) => {
        const unfolded = easeOutBack(span(time, start + duration * (0.42 + i * 0.13), duration * 0.42), 0.12);
        stage.scale.y = lerp(0.1, 1, unfolded);
      });
    },
    dispose() {
      disposeGeometries(group);
    },
  };
}

/** Radius a lift's machinery reaches from its centre, for anything that must keep clear of it. */
export function liftFootprint(site: Site): number {
  const collar: GearSpec = { teeth: Math.round((2 * (site.radius + 0.062)) / MODULE), module: MODULE };
  return centreDistance(collar, PINION) + gearDims(PINION).outerRadius;
}
