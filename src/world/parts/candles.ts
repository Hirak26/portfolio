// Candles on the table's frame, lit one after another once the map has risen.
// They are the warm end of the hall's light, and their flames are never still.

import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Quality } from '../../system/capabilities';
import { INTRO } from '../choreography';
import { fuse, paint } from '../kit/geometry';
import type { Materials } from '../kit/materials';
import { BOUNDS } from '../map/geography';
import { easeOutBack, span } from '../math/ease';
import { between, mulberry32 } from '../math/rng';
import { RIM_TOP, RIM_WIDTH } from './table';
import type { Part } from './part';

export function createCandles(materials: Materials, quality: Quality): Part {
  const group = new THREE.Group();
  group.name = 'candles';
  const rng = mulberry32(31);

  const flameMaterial = new THREE.MeshBasicNodeMaterial({ color: 0xffffff });
  const flameShape = new THREE.SphereGeometry(0.042, 10, 8);
  // A teardrop: stretched upward, with its widest part low.
  flameShape.scale(1, 2.4, 1);
  flameShape.translate(0, 0.075, 0);

  // Three down each long side of the table, standing on the frame.
  const spots: [number, number][] = [];
  for (const side of [-1, 1]) {
    for (const z of [-7.6, 0.4, 8.2]) spots.push([side * (BOUNDS.maxX + RIM_WIDTH / 2), z + side * 0.5]);
  }

  // A real light costs every pixel it reaches. On most hardware the flames
  // and their bloom carry the effect alone; only strong cards get the lights.
  const lightBudget = quality.tier === 'wildfire' ? 6 : 0;

  // All the dishes are one mesh and all the sticks another: the candles do
  // not move, so there is no reason to draw them one at a time.
  const dishes: THREE.BufferGeometry[] = [];
  const sticks: THREE.BufferGeometry[] = [];

  const candles = spots.map(([x, z], i) => {
    const height = between(rng, 0.42, 0.85);

    const dish = new THREE.CylinderGeometry(0.17, 0.13, 0.035, 20);
    dish.translate(x, RIM_TOP + 0.018, z);
    dishes.push(dish);

    const wax = new THREE.CylinderGeometry(0.058, 0.064, height, 14);
    wax.translate(x, RIM_TOP + 0.035 + height / 2, z);
    sticks.push(paint(wax, 0xe8dcc0));

    const flame = new THREE.Mesh(flameShape, flameMaterial);
    flame.position.set(x, RIM_TOP + 0.035 + height, z);
    group.add(flame);

    let light: THREE.PointLight | null = null;
    if (i < lightBudget) {
      light = new THREE.PointLight(0xff9a4d, 0, 7.5, 2);
      light.position.set(x, RIM_TOP + 0.12 + height, z);
      group.add(light);
    }
    return { flame, light, x, phase: rng() * 100, lit: INTRO.candles.start + i * INTRO.candles.stagger };
  });

  const dishMesh = new THREE.Mesh(mergeGeometries(dishes, false) ?? dishes[0], materials.brass);
  const stickMesh = new THREE.Mesh(fuse(sticks), materials.painted);
  group.add(dishMesh, stickMesh);
  for (const dish of dishes) dish.dispose();

  return {
    object: group,
    pose(time) {
      for (const candle of candles) {
        const caught = easeOutBack(span(time, candle.lit, INTRO.candles.duration), 0.3);
        // Three sines that never line up: a flame's restless wobble.
        const t = time + candle.phase;
        const waver = 1 + Math.sin(t * 11.3) * 0.07 + Math.sin(t * 27.1) * 0.05 + Math.sin(t * 5.2) * 0.06;
        candle.flame.scale.set(caught, caught * waver, caught);
        candle.flame.position.x = candle.x + Math.sin(t * 6.7) * 0.004;
        if (candle.light) candle.light.intensity = 2.6 * caught * waver;
      }
      // All the flames share one material; its brightness wavers for them together.
      const shared = 1 + Math.sin(time * 13.1) * 0.05 + Math.sin(time * 31.7) * 0.04;
      flameMaterial.color.setRGB(1.0, 0.56, 0.18).multiplyScalar(5.5 * shared);
    },
    dispose() {
      flameShape.dispose();
      flameMaterial.dispose();
      dishMesh.geometry.dispose();
      stickMesh.geometry.dispose();
    },
  };
}
