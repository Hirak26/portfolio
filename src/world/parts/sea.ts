// The sea: a sheet of dark glass, and under it the great wheels that turn the
// world. The wheels are real gear trains: where two of them meet, tooth counts
// set the ratio and their teeth stay engaged.

import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { color, float, mix, positionLocal, smoothstep, texture, time as shaderTime, uv, vec2 } from 'three/tsl';
import { INTRO } from '../choreography';
import { gearGeometry, setGearAngle } from '../kit/geometry';
import type { Materials } from '../kit/materials';
import { BOUNDS } from '../map/geography';
import { clamp01, spinDown } from '../math/ease';
import { centreDistance, drivenAngle, type GearSpec } from '../math/gear';
import { disposeGeometries, type Part } from './part';
import type { Relief } from './terrain';

/** Height of the wheels' top faces: well under the water. */
const WHEEL_DEPTH = -0.38;
const MODULE = 0.16;

interface Wheel {
  spec: GearSpec;
  at: readonly [x: number, z: number];
  spokes: number;
  /** Index of the wheel that drives this one, and the compass bearing from it. Absent for a driver. */
  drivenBy?: { wheel: number; bearing: number };
  /** For drivers: idle speed in radians per second, and how many extra turns the opening flourish adds. */
  idle?: number;
  flourish?: number;
}

function meshed(driverIndex: number, driver: Wheel, teeth: number, bearingDegrees: number, spokes: number): Wheel {
  const spec: GearSpec = { teeth, module: MODULE };
  const bearing = (bearingDegrees * Math.PI) / 180;
  const reach = centreDistance(driver.spec, spec);
  return {
    spec,
    spokes,
    at: [driver.at[0] + Math.cos(bearing) * reach, driver.at[1] + Math.sin(bearing) * reach],
    drivenBy: { wheel: driverIndex, bearing },
  };
}

// The Summer Sea's great wheel and its pinion; then more around the coasts.
// A driven wheel must come after its driver in this list.
const southern: Wheel = { spec: { teeth: 36, module: MODULE }, at: [0.3, 9.6], spokes: 6, idle: 0.05, flourish: 1.25 };
const western: Wheel = { spec: { teeth: 22, module: MODULE }, at: [-5.1, 4.4], spokes: 5, idle: -0.07, flourish: -1.5 };
const WHEELS: Wheel[] = [
  southern,
  meshed(0, southern, 14, -15, 4),
  western,
  meshed(2, western, 13, -78, 4),
  { spec: { teeth: 18, module: MODULE }, at: [4.6, -0.6], spokes: 5, idle: 0.09, flourish: 2 },
  { spec: { teeth: 20, module: MODULE }, at: [5.0, -8.4], spokes: 5, idle: -0.08, flourish: -1.75 },
  { spec: { teeth: 16, module: MODULE }, at: [-5.3, -3.2], spokes: 4, idle: 0.1, flourish: 2.25 },
];

// The range of terrain heights the water needs to tell apart, packed into a byte.
const LOWEST = -0.8;
const HIGHEST = 0.2;

/** The lie of the land as a texture, so the water can know how deep it is at every point. */
function soundings(relief: Relief): THREE.DataTexture {
  const bytes = new Uint8Array(relief.cols * relief.rows);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Math.round(clamp01(((relief.heights[i] as number) - LOWEST) / (HIGHEST - LOWEST)) * 255);
  }
  const chart = new THREE.DataTexture(bytes, relief.cols, relief.rows, THREE.RedFormat, THREE.UnsignedByteType);
  chart.minFilter = chart.magFilter = THREE.LinearFilter;
  chart.needsUpdate = true;
  return chart;
}

export function createSea(materials: Materials, relief: Relief): Part {
  const group = new THREE.Group();
  group.name = 'sea';

  const wheels = WHEELS.map((wheel) => {
    const mesh = new THREE.Mesh(gearGeometry(wheel.spec, { thickness: 0.14, spokes: wheel.spokes }), materials.bronze);
    mesh.position.set(wheel.at[0], WHEEL_DEPTH, wheel.at[1]);
    group.add(mesh);
    return mesh;
  });
  // Brass caps over the axles: they do not turn, so they are drawn as one.
  const caps = WHEELS.map((wheel) => {
    const cap = new THREE.CylinderGeometry(0.16, 0.2, 0.1, 16);
    cap.translate(wheel.at[0], WHEEL_DEPTH + 0.05, wheel.at[1]);
    return cap;
  });
  const merged = mergeGeometries(caps, false);
  if (merged) group.add(new THREE.Mesh(merged, materials.brass));
  for (const cap of caps) cap.dispose();

  // The water. The plane is laid flat with its top edge to the north, while
  // the chart's first row is the northernmost, hence the flipped v.
  const chart = soundings(relief);
  const bed = texture(chart, vec2(uv().x, float(1).sub(uv().y))).r.mul(HIGHEST - LOWEST).add(LOWEST);
  const depth = bed.negate();
  // 0 in the shallows, 1 in open water.
  const deep = smoothstep(0.02, 0.3, depth);
  // 1 over the shafts the holdfasts rise through, where there must be no water at all.
  const overShaft = smoothstep(0.5, 0.62, depth);

  const water = materials.reflects(new THREE.MeshStandardNodeMaterial({ metalness: 0, transparent: true }), 1.0);
  water.colorNode = mix(color(0x1c5b58), color(0x05151c), deep);
  // Clear enough near shore to see the carved shelf, darker over the deep,
  // though never so dark that the wheels cannot be made out turning below.
  water.opacityNode = mix(float(0.42), float(0.6), deep).mul(float(1).sub(overShaft));
  // A slow shimmer in the gloss, so reflections on the water are never still.
  // Two layers of noise drifting in different directions never repeat a pattern.
  const here = vec2(positionLocal.x, positionLocal.y);
  const drift = shaderTime.mul(0.045);
  const shimmer = materials.noise
    .fields(here.add(vec2(drift, drift.mul(0.6))), 1.4)
    .r.add(materials.noise.fields(here.sub(vec2(drift.mul(0.7), drift)), 2.3).g)
    .mul(0.5);
  water.roughnessNode = mix(float(0.17), float(0.34), shimmer);

  const surface = new THREE.Mesh(new THREE.PlaneGeometry(BOUNDS.maxX - BOUNDS.minX, BOUNDS.maxZ - BOUNDS.minZ), water);
  surface.rotation.x = -Math.PI / 2;
  surface.receiveShadow = true;
  // Draw after the land, so the shallows show through it.
  surface.renderOrder = 1;
  group.add(surface);

  const angles = new Float64Array(WHEELS.length);

  return {
    object: group,
    pose(time) {
      WHEELS.forEach((wheel, i) => {
        if (wheel.drivenBy) {
          const driver = WHEELS[wheel.drivenBy.wheel] as Wheel;
          angles[i] = drivenAngle(driver.spec, angles[wheel.drivenBy.wheel] as number, wheel.spec, wheel.drivenBy.bearing);
        } else {
          angles[i] = spinDown(time, INTRO.wheels.start, INTRO.wheels.duration, wheel.flourish ?? 0, wheel.idle ?? 0);
        }
        setGearAngle(wheels[i] as THREE.Mesh, angles[i] as number);
      });
    },
    dispose() {
      disposeGeometries(group);
      water.dispose();
      chart.dispose();
    },
  };
}
