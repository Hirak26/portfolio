// The war table: an oak frame around the map, inlaid with a brass line and
// marked off along its inner edge like the limb of an astrolabe.

import * as THREE from 'three/webgpu';
import { roundedRect, roundedRectPath, slab } from '../kit/geometry';
import type { Materials } from '../kit/materials';
import { BOUNDS } from '../map/geography';
import { disposeGeometries, type Part } from './part';

/** Width of the frame around the map. */
export const RIM_WIDTH = 0.6;
/** Height of the frame's top above sea level. */
export const RIM_TOP = 0.22;
/** How far below sea level the table's body reaches. */
export const TABLE_DEPTH = 1.5;
/** Floor of the well the sea's machinery turns in. */
export const WELL_FLOOR = -0.82;

const HALF_W = BOUNDS.maxX;
const HALF_L = BOUNDS.maxZ;

export function createTable(materials: Materials): Part {
  const group = new THREE.Group();
  group.name = 'table';

  // The frame: an outer rounded rectangle with the map's opening cut out of it.
  const frameShape = roundedRect(HALF_W + RIM_WIDTH, HALF_L + RIM_WIDTH, 1.0);
  const opening = new THREE.Path();
  roundedRectPath(opening, HALF_W, HALF_L, 0.35);
  frameShape.holes.push(opening);
  const frame = new THREE.Mesh(slab(frameShape, RIM_TOP, RIM_TOP + TABLE_DEPTH, 0.03), materials.oak);
  frame.receiveShadow = true;
  group.add(frame);

  // The floor of the well, far below the water.
  const floor = new THREE.Mesh(
    slab(roundedRect(HALF_W + 0.05, HALF_L + 0.05, 0.4), WELL_FLOOR, 0.2),
    // Far below the water and never lit: plain black, which costs nothing to draw.
    new THREE.MeshBasicNodeMaterial({ color: 0x050403 }),
  );
  group.add(floor);

  // A brass line let into the frame's top face.
  const inlayShape = roundedRect(HALF_W + RIM_WIDTH - 0.17, HALF_L + RIM_WIDTH - 0.17, 0.86);
  const inlayHole = new THREE.Path();
  roundedRectPath(inlayHole, HALF_W + RIM_WIDTH - 0.215, HALF_L + RIM_WIDTH - 0.215, 0.815);
  inlayShape.holes.push(inlayHole);
  const inlay = new THREE.Mesh(slab(inlayShape, RIM_TOP + 0.004, 0.02), materials.brass);
  group.add(inlay);

  // Graduations along the inner edge: a short tick every step, a long one every fifth.
  const STEP = 0.27;
  const marks: { x: number; z: number; alongX: boolean; long: boolean }[] = [];
  const edge = (from: number, to: number, place: (s: number) => { x: number; z: number }, alongX: boolean) => {
    const count = Math.floor((to - from) / STEP);
    const start = (from + to) / 2 - (count * STEP) / 2;
    for (let i = 0; i <= count; i++) marks.push({ ...place(start + i * STEP), alongX, long: (i - Math.round(count / 2)) % 5 === 0 });
  };
  const inset = 0.13;
  edge(-HALF_W + 0.5, HALF_W - 0.5, (s) => ({ x: s, z: -HALF_L - inset }), true);
  edge(-HALF_W + 0.5, HALF_W - 0.5, (s) => ({ x: s, z: HALF_L + inset }), true);
  edge(-HALF_L + 0.5, HALF_L - 0.5, (s) => ({ x: -HALF_W - inset, z: s }), false);
  edge(-HALF_L + 0.5, HALF_L - 0.5, (s) => ({ x: HALF_W + inset, z: s }), false);

  const ticks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), materials.brass, marks.length);
  const matrix = new THREE.Matrix4();
  const scale = new THREE.Vector3();
  const position = new THREE.Vector3();
  const upright = new THREE.Quaternion();
  marks.forEach((mark, i) => {
    const length = mark.long ? 0.17 : 0.09;
    // A tick points across the frame: along z on the short edges, along x on the long ones.
    scale.set(mark.alongX ? 0.014 : length, 0.012, mark.alongX ? length : 0.014);
    // Long ticks grow outward from the same inner starting line as short ones.
    const outward = (length - 0.09) / 2;
    position.set(
      mark.x + (mark.alongX ? 0 : Math.sign(mark.x) * outward),
      RIM_TOP + 0.006,
      mark.z + (mark.alongX ? Math.sign(mark.z) * outward : 0),
    );
    ticks.setMatrixAt(i, matrix.compose(position, upright, scale));
  });
  ticks.instanceMatrix.needsUpdate = true;
  group.add(ticks);

  return {
    object: group,
    dispose() {
      disposeGeometries(group);
      (floor.material as THREE.Material).dispose();
    },
  };
}
