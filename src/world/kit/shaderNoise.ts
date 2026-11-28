// Noise for shaders, from a texture rather than from arithmetic.
//
// Computing gradient noise inside a shader means compiling a long function
// into every material that wants it, and evaluating it for every pixel. On
// integrated graphics both are expensive: start-up was spending most of its
// time compiling noise. One small tiling texture, generated here from a seed
// and read with a single lookup, replaces all of it.

import * as THREE from 'three/webgpu';
import type { Node } from 'three/webgpu';
import { texture, vec2 } from 'three/tsl';
import { mulberry32 } from '../math/rng';

/** Lattice cells across one tile, for the texture's coarsest layer. */
const CELLS = 32;
const SIZE = 256;

export interface ShaderNoise {
  texture: THREE.DataTexture;
  /**
   * Four independent smooth fields at a 2D position, each in 0..1, as a
   * vec4. `frequency` is features per unit of `position`.
   */
  fields(position: Node<'vec2'>, frequency: number): Node<'vec4'>;
  /** As `fields`, but stretched: different frequencies along each axis. */
  streaks(position: Node<'vec2'>, frequencyX: number, frequencyY: number): Node<'vec4'>;
  dispose(): void;
}

/** A tiling field of smooth random values, `cells` lattice points across. */
function lattice(cells: number, seed: number): (u: number, v: number) => number {
  const rng = mulberry32(seed);
  const values = Float32Array.from({ length: cells * cells }, () => rng());
  const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  return (u, v) => {
    const x = u * cells;
    const y = v * cells;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = smooth(x - x0);
    const fy = smooth(y - y0);
    // Wrapping the lattice indices is what makes the texture tile seamlessly.
    const at = (ix: number, iy: number) => values[(((iy % cells) + cells) % cells) * cells + (((ix % cells) + cells) % cells)] as number;
    const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
    const bottom = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
    return top * (1 - fy) + bottom * fy;
  };
}

export function createShaderNoise(seed = 5): ShaderNoise {
  const pixels = new Uint8Array(SIZE * SIZE * 4);
  for (let channel = 0; channel < 4; channel++) {
    // Two layers per channel: broad shapes, with finer detail riding on them.
    const broad = lattice(CELLS, seed + channel * 101);
    const detail = lattice(CELLS * 2, seed + channel * 101 + 53);
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const u = (x + 0.5) / SIZE;
        const v = (y + 0.5) / SIZE;
        pixels[(y * SIZE + x) * 4 + channel] = Math.round((broad(u, v) * 0.68 + detail(u, v) * 0.32) * 255);
      }
    }
  }

  const map = new THREE.DataTexture(pixels, SIZE, SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;

  return {
    texture: map,
    fields: (position, frequency) => texture(map, position.mul(frequency / CELLS)),
    streaks: (position, frequencyX, frequencyY) =>
      texture(map, position.mul(vec2(frequencyX / CELLS, frequencyY / CELLS))),
    dispose: () => map.dispose(),
  };
}
