// 2D gradient noise, written out rather than imported: the terrain is carved
// from it, and it has to give the same land on every machine.

import { mulberry32 } from './rng';

export interface Noise2D {
  /** Smooth noise in roughly [-1, 1]. */
  at(x: number, y: number): number;
  /** Fractal sum of `octaves` layers, in roughly [-1, 1]. Rolling hills. */
  fbm(x: number, y: number, octaves?: number): number;
  /** Ridged fractal in [0, 1]: sharp crests, the shape of mountain ranges. */
  ridged(x: number, y: number, octaves?: number): number;
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

export function createNoise(seed: number): Noise2D {
  // A shuffled table of 256 unit gradients.
  const rng = mulberry32(seed);
  const perm = new Uint8Array(512);
  const order = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = order[i] as number;
    order[i] = order[j] as number;
    order[j] = tmp;
  }
  for (let i = 0; i < 512; i++) perm[i] = order[i & 255] as number;

  const gx = new Float32Array(256);
  const gy = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const angle = rng() * Math.PI * 2;
    gx[i] = Math.cos(angle);
    gy[i] = Math.sin(angle);
  }

  const corner = (ix: number, iy: number, dx: number, dy: number) => {
    const g = perm[(perm[ix & 255] as number) + (iy & 255)] as number;
    return (gx[g] as number) * dx + (gy[g] as number) * dy;
  };

  const at = (x: number, y: number) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const dx = x - x0;
    const dy = y - y0;
    const u = fade(dx);
    const v = fade(dy);
    const top = corner(x0, y0, dx, dy) * (1 - u) + corner(x0 + 1, y0, dx - 1, dy) * u;
    const bottom = corner(x0, y0 + 1, dx, dy - 1) * (1 - u) + corner(x0 + 1, y0 + 1, dx - 1, dy - 1) * u;
    // Gradient noise peaks near ±0.707; scale to fill [-1, 1].
    return (top * (1 - v) + bottom * v) * 1.414;
  };

  const fbm = (x: number, y: number, octaves = 4) => {
    let sum = 0;
    let amplitude = 0.5;
    let frequency = 1;
    let total = 0;
    for (let i = 0; i < octaves; i++) {
      sum += at(x * frequency, y * frequency) * amplitude;
      total += amplitude;
      amplitude *= 0.5;
      frequency *= 2.03;
    }
    return sum / total;
  };

  const ridged = (x: number, y: number, octaves = 4) => {
    let sum = 0;
    let amplitude = 0.5;
    let frequency = 1;
    let total = 0;
    let weight = 1;
    for (let i = 0; i < octaves; i++) {
      // Fold the noise so its zero crossings become sharp crests.
      let crest = 1 - Math.abs(at(x * frequency, y * frequency));
      crest *= crest * weight;
      weight = Math.min(1, Math.max(0, crest * 2));
      sum += crest * amplitude;
      total += amplitude;
      amplitude *= 0.5;
      frequency *= 2.1;
    }
    return sum / total;
  };

  return { at, fbm, ridged };
}
