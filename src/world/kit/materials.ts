// The realm's materials, made once and shared. Surfaces are described as
// shader node graphs (three.js TSL), which compile to WGSL on WebGPU and GLSL
// on the WebGL 2 fallback from the same source.

import * as THREE from 'three/webgpu';
import { float, positionLocal, vec2 } from 'three/tsl';
import { createShaderNoise, type ShaderNoise } from './shaderNoise';
import { oakTexture } from './textures';

export interface Materials {
  /** Polished brass: gears, collars, anything engraved. */
  brass: THREE.MeshStandardNodeMaterial;
  /** Darker bronze for the heavy machinery under the sea and the lift platforms. */
  bronze: THREE.MeshStandardNodeMaterial;
  /** The table's oak. */
  oak: THREE.MeshStandardNodeMaterial;
  /** Matte paint over carved wood; takes its colour from each vertex. Castles and candles are made of this. */
  painted: THREE.MeshStandardNodeMaterial;
  /** Noise for any shader that needs it. */
  noise: ShaderNoise;
  /**
   * Let a material reflect the hall, at a given strength. The reflection map
   * lights a surface evenly from every side, with no shadows, so only what
   * should gleam is given much of it: metal and water in full, paint and wood
   * a trace. Everything else is lit by the lamps alone.
   */
  reflects<M extends THREE.MeshStandardNodeMaterial>(material: M, strength: number): M;
  dispose(): void;
}

export function createMaterials(hall: THREE.Texture | null): Materials {
  const reflects = <M extends THREE.MeshStandardNodeMaterial>(material: M, strength: number): M => {
    if (hall) {
      material.envMap = hall;
      material.envMapIntensity = strength;
    }
    return material;
  };

  const noise = createShaderNoise();

  // Hand-finished metal is never evenly smooth. A fine noise in the roughness
  // breaks up reflections the way brushing and handling do. The noise is 2D,
  // so height is folded into both axes to keep vertical faces from streaking.
  const surface = vec2(positionLocal.x.add(positionLocal.y.mul(0.37)), positionLocal.z.add(positionLocal.y.mul(0.71)));
  const brushed = (base: number, variation: number, scale: number) =>
    float(base).add(noise.fields(surface, scale).r.sub(0.5).mul(variation * 2));

  // Pure metal shows nothing but reflections. Without a reflection map to
  // show (the lean configuration), metals are made part-painted instead, so
  // they keep their colour under the lamps rather than going black.
  const metalness = hall ? 1 : 0.55;

  const brass = reflects(new THREE.MeshStandardNodeMaterial({ color: 0xdcb469, metalness }), 1.3);
  brass.roughnessNode = brushed(0.34, 0.05, 9);

  const bronze = reflects(new THREE.MeshStandardNodeMaterial({ color: 0x7a5630, metalness }), 1.1);
  bronze.roughnessNode = brushed(0.46, 0.07, 7);

  const grain = oakTexture();
  grain.repeat.set(0.22, 0.22);
  const oak = reflects(new THREE.MeshStandardNodeMaterial({ map: grain, roughness: 0.62, metalness: 0 }), 0.3);

  const painted = reflects(
    new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 }),
    0.1,
  );
  // A whisper of variation so large flat walls do not look like plastic.
  painted.roughnessNode = brushed(0.8, 0.1, 40);

  return {
    brass,
    bronze,
    oak,
    painted,
    noise,
    reflects,
    dispose() {
      grain.dispose();
      noise.dispose();
      for (const material of [brass, bronze, oak, painted]) material.dispose();
    },
  };
}
