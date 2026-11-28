// The realm's materials, made once and shared. Surfaces are described as
// shader node graphs (three.js TSL), which compile to WGSL on WebGPU and GLSL
// on the WebGL 2 fallback from the same source.

import * as THREE from 'three/webgpu';
import { attribute, float, max, min, mix, positionLocal, positionView, sin, smoothstep, step, time, uniform, vec2, vec3 } from 'three/tsl';
import { createShaderNoise, type ShaderNoise } from './shaderNoise';
import { oakTexture } from './textures';

export interface Materials {
  /** Polished brass: gears, collars, anything engraved. */
  brass: THREE.MeshStandardNodeMaterial;
  /** Darker bronze for the heavy machinery under the sea and the lift platforms. */
  bronze: THREE.MeshStandardNodeMaterial;
  /** The table's oak. */
  oak: THREE.MeshStandardNodeMaterial;
  /**
   * Paint over carved wood: what every model is made of. Colour comes from
   * each vertex; the material adds the detail seen close up (stone courses,
   * roof tiles, planking, lit windows) and moves each part into place on its
   * cue. Geometry for it must come from `fuse`, which supplies what it reads.
   */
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

  const painted = reflects(new THREE.MeshStandardNodeMaterial({ roughness: 0.82, metalness: 0 }), 0.1);
  paintedModel(painted, noise);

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

/** Table units: the height of one course of stone, and the other pattern sizes that follow from it. */
const COURSE = 0.024;

function paintedModel(material: THREE.MeshStandardNodeMaterial, noise: ShaderNoise): void {
  const cue = attribute('cue', 'vec4'); // start, duration, base height or travel, 0 growing / 1 lifting
  const look = attribute('look', 'vec2'); // surface kind, sway
  const tint = attribute('color', 'vec3');

  // ---- Assembly: each part moves into place on its own cue -----------------

  // Seconds since this object's holdfast began to unfold. An object that
  // reports nothing is not a holdfast, and is simply whole.
  const unfold = uniform(1000).onObjectUpdate(({ object }) => {
    const seconds = (object as THREE.Object3D | null)?.userData.unfold as number | undefined;
    return seconds ?? 1000;
  });

  const progress = unfold.sub(cue.x).div(cue.y).clamp(0, 1);
  // Ease out with a slight overshoot: each part is driven home and settles.
  const back = progress.sub(1);
  const eased = back.mul(back).mul(back).mul(2.4).add(back.mul(back).mul(1.4)).add(1);

  const height = positionLocal.y;
  const grown = cue.z.add(height.sub(cue.z).mul(eased));
  const lifted = height.sub(cue.z.mul(eased.oneMinus()));

  // Cloth: a travelling ripple, stronger the more a vertex is allowed to sway.
  const ripple = sin(time.mul(4.6).add(positionLocal.x.mul(41)).add(positionLocal.z.mul(33))).mul(look.y);

  // Until its cue a part is kept out of sight, deep in the shaft below the
  // platform. Otherwise a roof would hang in the air where its tower will be.
  const started = step(0.0001, progress);
  const placed = mix(float(-3.0), mix(grown, lifted, cue.w), started);

  material.positionNode = vec3(positionLocal.x.add(ripple.mul(0.35)), placed, positionLocal.z.add(ripple));

  // ---- Detail: what the surface is made of, drawn in when seen close --------

  const p = positionLocal;
  const kind = look.x;
  const is = (surface: number) => max(float(0), float(1).sub(kind.sub(surface).abs()));

  // Coursed stone: a mortar bed under every course, and joints staggered from one course to the next.
  const row = p.y.div(COURSE);
  const along = p.x.add(p.z).div(COURSE * 2.1).add(row.floor().mul(0.5));
  const mortar = min(smoothstep(0.0, 0.16, row.fract()), smoothstep(0.0, 0.1, along.fract()));
  // Every stone a slightly different tone, read from the noise texture at its own row and column.
  const stoneTone = noise.fields(vec2(along.floor(), row.floor()), 5.7).r.mul(0.24).add(0.88);
  const masonry = mortar.mul(0.36).add(0.64).mul(stoneTone);

  // Roof tiles: each row shadowed where the row above overlaps it.
  const tileRow = p.y.div(COURSE * 0.62);
  const tileAlong = p.x.sub(p.z).div(COURSE * 0.8).add(tileRow.floor().mul(0.5));
  const tiles = smoothstep(0.0, 0.55, tileRow.fract()).mul(0.3).add(0.7).mul(smoothstep(0.0, 0.14, tileAlong.fract()).mul(0.14).add(0.86));

  // Planking: dark seams between upright boards.
  const planks = smoothstep(0.0, 0.14, p.x.add(p.z).div(COURSE * 1.15).fract()).mul(0.32).add(0.68);

  // Patterns this fine turn to shimmer from across the table, so they fade with distance.
  const distance = positionView.z.negate();
  const close = smoothstep(4.5, 12.0, distance).oneMinus();
  const pattern = float(1).sub(
    is(1).mul(masonry.oneMinus()).add(is(2).mul(tiles.oneMinus())).add(is(3).mul(planks.oneMinus())).mul(close),
  );

  // Where a wall meets the ground it stands on, a little shadow gathers.
  const grounded = mix(float(0.66), float(1.0), smoothstep(0.0, 0.07, p.y));

  material.colorNode = tint.mul(pattern).mul(grounded);

  // Lit windows and flames give off their own light, and never quite hold still.
  const flicker = sin(time.mul(7.3).add(p.x.mul(90)).add(p.z.mul(70))).mul(0.14).add(1);
  material.emissiveNode = tint.mul(is(4)).mul(flicker).mul(2.4);
}
