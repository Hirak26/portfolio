// The land: a carved relief, painted by a shader.
//
// The shape comes from the heightfield (map/heightfield.ts). The colour is
// computed per pixel on the GPU from height, slope and latitude: snow beyond
// the Wall and on northern peaks, green through the middle of the continent,
// sand and red rock in the south. The cartographer's ink (roads, names) is
// laid over that from a canvas texture.

import * as THREE from 'three/webgpu';
import {
  Fn,
  color,
  float,
  max,
  mix,
  normalLocal,
  positionLocal,
  smoothstep,
  texture,
  uv,
  vec2,
} from 'three/tsl';
import type { Materials } from '../kit/materials';
import { inkTexture } from '../kit/textures';
import { BOUNDS, WALL } from '../map/geography';
import { SEA_FLOOR, type Ground } from '../map/heightfield';
import type { Part } from './part';

/** The terrain's heights on its grid, for anything else that needs to know the lie of the land. */
export interface Relief {
  cols: number;
  rows: number;
  /** Row-major, north row first, west to east within a row. */
  heights: Float32Array;
}

export function createTerrain(ground: Ground, cell: number, materials: Materials): Part & { relief: Relief } {
  const cols = Math.round((BOUNDS.maxX - BOUNDS.minX) / cell) + 1;
  const rows = Math.round((BOUNDS.maxZ - BOUNDS.minZ) / cell) + 1;
  const stepX = (BOUNDS.maxX - BOUNDS.minX) / (cols - 1);
  const stepZ = (BOUNDS.maxZ - BOUNDS.minZ) / (rows - 1);

  const positions = new Float32Array(cols * rows * 3);
  const heights = new Float32Array(cols * rows);
  const uvs = new Float32Array(cols * rows * 2);
  for (let row = 0; row < rows; row++) {
    const z = BOUNDS.minZ + row * stepZ;
    for (let col = 0; col < cols; col++) {
      const x = BOUNDS.minX + col * stepX;
      const i = row * cols + col;
      positions[i * 3] = x;
      heights[i] = ground.height(x, z);
      positions[i * 3 + 1] = heights[i] as number;
      positions[i * 3 + 2] = z;
      uvs[i * 2] = col / (cols - 1);
      // The ink canvas has north at its top edge, and a texture's v runs upward.
      uvs[i * 2 + 1] = 1 - row / (rows - 1);
    }
  }

  // Out in open water there is no sea bed: the carving stops a little way
  // offshore, leaving the well and its machinery visible through the water.
  const offshore = SEA_FLOOR + 0.02;
  const indices = new Uint32Array((cols - 1) * (rows - 1) * 6);
  let k = 0;
  for (let row = 0; row < rows - 1; row++) {
    for (let col = 0; col < cols - 1; col++) {
      const a = row * cols + col;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      if (
        (heights[a] as number) < offshore &&
        (heights[b] as number) < offshore &&
        (heights[c] as number) < offshore &&
        (heights[d] as number) < offshore
      ) {
        continue;
      }
      indices[k++] = a;
      indices[k++] = c;
      indices[k++] = b;
      indices[k++] = b;
      indices[k++] = c;
      indices[k++] = d;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices.slice(0, k), 1));
  geometry.computeVertexNormals();

  const ink = inkTexture();

  const paintLand = Fn(() => {
    const p = positionLocal;
    const height = p.y;
    const latitude = p.z;

    // Noise at three scales, each remapped to −1..1. Different channels of the
    // noise texture are independent, so the layers do not line up.
    const map = vec2(p.x, p.z);
    const broad = materials.noise.fields(map, 0.7).r.mul(2).sub(1);
    const fine = materials.noise.fields(map, 7.0).g.mul(2).sub(1);
    const grainOfWood = materials.noise.streaks(map, 46.0, 2.2).b.mul(2).sub(1);

    // 0 in the far north, 1 in the deep south, with a wandering boundary.
    const warmth = latitude.add(broad.mul(1.6)).add(9.5).div(17.5).clamp(0, 1);

    const tundra = color(0x667263);
    const meadow = color(0x46683a);
    const farmland = color(0x6a8440);
    const desert = color(0xb89a62);
    const land = mix(tundra, meadow, smoothstep(0.18, 0.45, warmth)).toVar();
    land.assign(mix(land, farmland, smoothstep(0.5, 0.72, warmth.add(fine.mul(0.06)))));
    land.assign(mix(land, desert, smoothstep(0.925, 0.99, warmth)));
    land.mulAssign(fine.mul(0.1).add(1.0));

    // Woodland: dark, irregular patches through the temperate middle of the
    // continent, thinning out toward the snow and toward the sand.
    const canopy = materials.noise.fields(map.add(vec2(3.7, 1.9)), 1.35).a.mul(2).sub(1).add(fine.mul(0.25));
    const temperate = smoothstep(0.1, 0.3, warmth).mul(smoothstep(0.82, 0.93, warmth).oneMinus());
    const woods = smoothstep(0.12, 0.34, canopy).mul(temperate);
    land.assign(mix(land, color(0x2c4a2b), woods.mul(0.78)));
    // …stippled, the way a mapmaker dabs in trees.
    const stipple = materials.noise.fields(map.add(vec2(0.37, 0.11)), 34.0).r.mul(2).sub(1);
    land.mulAssign(float(1.0).sub(woods.mul(smoothstep(0.1, 0.5, stipple)).mul(0.22)));

    // Pale sand where the land meets the water.
    land.assign(mix(color(0xcbb98e), land, smoothstep(0.015, 0.06, height)));

    // Bare rock on steep ground and high up: grey in the north, red in the south.
    const steepness = float(1.0).sub(normalLocal.y);
    const rock = mix(color(0x5c5a58), color(0x7b5a4a), smoothstep(0.9, 0.98, warmth));
    land.assign(mix(land, rock, smoothstep(0.1, 0.26, steepness.add(height.mul(0.22)))));

    // Snow: all of it beyond the Wall, and on peaks above a line that climbs as you go south.
    const snowLine = mix(float(0.16), float(0.9), smoothstep(-9.5, -1.5, latitude));
    const onPeaks = smoothstep(snowLine, snowLine.add(0.09), height.add(fine.mul(0.035)));
    // (A smoothstep whose edges run high-to-low is undefined on some GPUs, so
    // falling ramps are written as one minus a rising one.)
    const beyondTheWall = smoothstep(WALL.z - 0.2, WALL.z + 0.25, latitude.add(broad.mul(0.12))).oneMinus();
    const frostedNorth = smoothstep(-9.0, -5.5, latitude.add(fine.mul(0.5))).oneMinus().mul(0.3);
    const snow = max(max(onPeaks, beyondTheWall), frostedNorth).mul(smoothstep(-0.01, 0.03, height));
    land.assign(mix(land, color(0xdfe8ee), snow));

    // The grain of the wood shows faintly through the paint.
    land.mulAssign(grainOfWood.mul(0.045).add(1.0));

    // Below the waterline the carving is left dark.
    land.assign(mix(color(0x16201f), land, smoothstep(-0.14, 0.012, height)));

    // The cartographer's ink over everything above water.
    const inked = texture(ink, uv());
    land.assign(mix(land, inked.rgb, inked.a.mul(smoothstep(0.0, 0.03, height))));

    return land;
  });

  const material = materials.reflects(new THREE.MeshStandardNodeMaterial({ roughness: 0.74, metalness: 0 }), 0.1);
  material.colorNode = paintLand();
  // Snow is glossier than paint; let the far north catch the cold light.
  material.roughnessNode = mix(float(0.5), float(0.78), smoothstep(WALL.z - 0.4, WALL.z + 0.6, positionLocal.z));

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'terrain';
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  return {
    object: mesh,
    relief: { cols, rows, heights },
    dispose() {
      geometry.dispose();
      material.dispose();
      ink.dispose();
    },
  };
}
