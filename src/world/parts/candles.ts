// Candles on the table's frame, lit one after another once the map has risen.
// They are the warm end of the hall's light, and their flames are never still.

import * as THREE from 'three/webgpu';
import type { Quality } from '../../system/capabilities';
import { INTRO } from '../choreography';
import { paint } from '../kit/geometry';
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
  const dishShape = new THREE.CylinderGeometry(0.17, 0.13, 0.035, 20);

  // Three down each long side of the table, standing on the frame.
  const spots: [number, number][] = [];
  for (const side of [-1, 1]) {
    for (const z of [-7.6, 0.4, 8.2]) spots.push([side * (BOUNDS.maxX + RIM_WIDTH / 2), z + side * 0.5]);
  }

  // A real light costs every pixel it reaches. On most hardware the flames
  // and their bloom carry the effect alone; only strong cards get the lights.
  const lightBudget = quality.tier === 'wildfire' ? 6 : 0;

  const candles = spots.map(([x, z], i) => {
    const height = between(rng, 0.42, 0.85);
    const holder = new THREE.Group();
    holder.position.set(x, RIM_TOP, z);

    const dish = new THREE.Mesh(dishShape, materials.brass);
    dish.position.y = 0.018;

    const stick = new THREE.Mesh(paint(new THREE.CylinderGeometry(0.058, 0.064, height, 14), 0xe8dcc0), materials.painted);
    stick.position.y = 0.035 + height / 2;

    const flame = new THREE.Mesh(flameShape, flameMaterial);
    flame.position.y = 0.035 + height;

    holder.add(dish, stick, flame);

    let light: THREE.PointLight | null = null;
    if (i < lightBudget) {
      light = new THREE.PointLight(0xff9a4d, 0, 7.5, 2);
      light.position.y = 0.12 + height;
      holder.add(light);
    }
    group.add(holder);
    return { flame, light, phase: rng() * 100, lit: INTRO.candles.start + i * INTRO.candles.stagger };
  });

  return {
    object: group,
    pose(time) {
      for (const candle of candles) {
        const caught = easeOutBack(span(time, candle.lit, INTRO.candles.duration), 0.3);
        // Three sines that never line up: a flame's restless wobble.
        const t = time + candle.phase;
        const waver = 1 + Math.sin(t * 11.3) * 0.07 + Math.sin(t * 27.1) * 0.05 + Math.sin(t * 5.2) * 0.06;
        candle.flame.scale.set(caught, caught * waver, caught);
        candle.flame.position.x = Math.sin(t * 6.7) * 0.004;
        if (candle.light) candle.light.intensity = 2.6 * caught * waver;
      }
      // All the flames share one material; its brightness wavers for them together.
      const shared = 1 + Math.sin(time * 13.1) * 0.05 + Math.sin(time * 31.7) * 0.04;
      flameMaterial.color.setRGB(1.0, 0.56, 0.18).multiplyScalar(5.5 * shared);
    },
    dispose() {
      flameShape.dispose();
      dishShape.dispose();
      flameMaterial.dispose();
      group.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (mesh.geometry && mesh.geometry !== flameShape && mesh.geometry !== dishShape) mesh.geometry.dispose();
      });
    },
  };
}
