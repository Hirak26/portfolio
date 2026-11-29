// The realm's materials, made once and shared. Surfaces are described as
// shader node graphs (three.js TSL), which compile to WGSL on WebGPU and GLSL
// on the WebGL 2 fallback from the same source.

import * as THREE from 'three/webgpu';
import type { Node } from 'three/webgpu';
import { attribute, float, max, mix, normalLocal, normalView, positionLocal, positionView, sin, smoothstep, step, time, uniform, vec2, vec3 } from 'three/tsl';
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
   * Blued steel and brass, coloured vertex by vertex: the raven's feathers, beak and key.
   * Metal throughout, seen from both sides (a feather is a single sheet), and
   * anything marked `SURFACE.lit` on it glows.
   */
  plumage: THREE.MeshStandardNodeMaterial;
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

  const plumage = reflects(new THREE.MeshStandardNodeMaterial({ vertexColors: true, metalness: hall ? 0.9 : 0.5, side: THREE.DoubleSide }), 1.1);
  plumage.roughnessNode = brushed(0.43, 0.06, 23);
  const glows = max(float(0), float(1).sub(attribute('look', 'vec2').x.sub(4).abs()));
  plumage.emissiveNode = attribute('color', 'vec3')
    .mul(glows)
    .mul(sin(time.mul(5.1)).mul(0.1).add(1))
    .mul(4.5);

  return {
    brass,
    bronze,
    oak,
    painted,
    plumage,
    noise,
    reflects,
    dispose() {
      grain.dispose();
      noise.dispose();
      for (const material of [brass, bronze, oak, painted, plumage]) material.dispose();
    },
  };
}

/**
 * Table units: the height of one course of stone, and the other pattern sizes
 * that follow from it. A tower on the table is forty-odd courses high, as a
 * real one is; coarser than this and stonework reads as toy bricks.
 */
const COURSE = 0.015;
/** How deep the joints between stones and the laps between slates are cut, as the light sees them. */
const RELIEF = 0.0007;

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
  // (Every vertex of a face is of one kind, so this is exactly 0 or 1.)
  const is = (surface: number) => max(float(0), float(1).sub(kind.sub(surface).abs()));
  const stonework = is(1);
  const roofing = is(2);
  const timber = is(3);
  const crag = is(5);
  const leaves = is(6);

  // A coordinate that runs along a wall whichever way the wall faces: the
  // position measured along the level direction that lies in the surface.
  // (On a round tower it follows the curve, so joints stand upright all the
  // way round instead of spiralling.)
  const level = vec2(normalLocal.z.negate(), normalLocal.x);
  const along = p.x.mul(level.x).add(p.z.mul(level.y)).div(level.length().max(0.0001));
  // 1 in a joint, 0 on the face of the stone or slate either side of it; the same from both sides, so nothing jumps.
  const joint = (t: Node<'float'>, width: number) => smoothstep(1 - width, 1.0, t.fract().sub(0.5).abs().mul(2));
  const perCell = (n: Node<'float'>) => n.mul(12.9898).sin().mul(43758.5453).fract();

  // Coursed ashlar: every course its own height's worth of stones, of its own lengths, set off from the course below.
  const course = p.y.div(COURSE);
  const courseId = course.floor();
  // A pattern finer than the pixels it is drawn with turns to shimmer, so it
  // fades as a course shrinks toward a pixel's height, from however far or
  // near, on whatever screen.
  const close = smoothstep(0.16, 0.5, course.fwidth()).oneMinus();
  const run = along.div(COURSE * 2.6).add(perCell(courseId).mul(5.0));
  const mortar = max(joint(course, 0.22), joint(run, 0.1));

  // Slates in overlapping courses, each a little shadowed where the one above laps it.
  const lapRow = p.y.div(COURSE * 0.6);
  const lapRun = along.div(COURSE * 0.8).add(lapRow.floor().mul(0.5));
  const lapClose = smoothstep(0.16, 0.5, lapRow.fwidth()).oneMinus();
  const lap = max(joint(lapRow, 0.34), joint(lapRun, 0.12)).mul(lapClose);

  // Boards, upright.
  const board = along.div(COURSE * 1.5);
  const seam = joint(board, 0.12);

  // One reading of the noise gives every stone, slate or board its own tone
  // (and, read finely across leaves instead of cell by cell, mottles those).
  // Each reading costs every pixel of every building, so they are shared.
  const cell = vec2(
    stonework.mul(run.floor()).add(roofing.mul(lapRun.floor())).add(timber.mul(board.floor())).add(leaves.mul(p.x.add(p.y)).mul(8)),
    stonework.mul(courseId).add(roofing.mul(lapRow.floor())).add(leaves.mul(p.z.sub(p.y)).mul(8)),
  );
  const own = noise.fields(cell, 5.7).r;

  // Weather. Broad patches where damp has got in, and streaks where rain has run down.
  const patches = noise.fields(vec2(p.x.add(p.y.mul(0.31)), p.z.add(p.y.mul(0.47))), 8.0);
  // Where rain has run down a wall; or, in rock, the beds that run level through it. One reading serves both.
  const grainAt = mix(vec2(along.mul(64.0), p.y.mul(7.0)), vec2(p.x.add(p.z).mul(5.0), p.y.mul(58.0)), crag);
  const grain = noise.fields(grainAt, 1.0).g;
  const streaks = grain;
  const beds = grain;

  const ashlar = mortar.mul(0.2).oneMinus().mul(own.mul(0.2).add(0.9));
  const slates = lap.mul(0.26).oneMinus().mul(own.mul(0.26).add(0.87));
  const boards = seam.mul(0.34).oneMinus().mul(own.mul(0.26).add(0.87)).mul(streaks.mul(0.2).add(0.9));
  const bedded = beds.mul(0.34).add(0.8).mul(patches.b.mul(0.3).add(0.85));
  const mottled = patches.g.mul(0.25).add(own.mul(0.35)).add(0.7);

  const pattern = float(1).sub(
    stonework
      .mul(ashlar.oneMinus())
      .add(timber.mul(boards.oneMinus()))
      .mul(close)
      .add(roofing.mul(slates.oneMinus()).mul(lapClose))
      .add(crag.mul(bedded.oneMinus()))
      .add(leaves.mul(mottled.oneMinus())),
  );

  // Stone and slate weather; paint, cloth and leaves are left as they are.
  const weathers = stonework.add(roofing).add(crag.mul(0.6));
  const stain = patches.r.mul(0.34).add(0.8).mul(float(1).sub(streaks.mul(0.16).mul(close)));
  const grime = mix(float(1), stain, weathers.min(1));
  // Moss and damp gather at the foot of stonework and in the lee of its patches.
  const foot = smoothstep(0.0, 0.06, p.y).oneMinus();
  const moss = stonework.add(crag).mul(smoothstep(0.62, 0.9, patches.g.mul(0.5).add(foot.mul(0.55)))).mul(0.55);

  const weathered = tint.mul(pattern).mul(grime);
  material.colorNode = mix(weathered, weathered.mul(vec3(0.6, 0.8, 0.46)), moss);

  // Slate has a sheen that stone and timber lack.
  material.roughnessNode = float(0.9).sub(roofing.mul(0.26)).sub(is(4).mul(0.4));

  // The joints are cut into the surface, not painted on it: tilt the normal
  // by the slope of the pattern, so that mortar beds and slate laps catch the
  // light along one edge and lose it along the other.
  const relief = stonework.mul(mortar).add(timber.mul(seam).mul(0.6)).mul(close).add(roofing.mul(lap)).mul(-RELIEF);
  const acrossX = positionView.dFdx();
  const acrossY = positionView.dFdy();
  const r1 = acrossY.cross(normalView);
  const r2 = normalView.cross(acrossX);
  const det = acrossX.dot(r1);
  const slope = det.sign().mul(relief.dFdx().mul(r1).add(relief.dFdy().mul(r2)));
  material.normalNode = det.abs().mul(normalView).sub(slope).normalize();

  // Lit windows and flames give off their own light, and never quite hold still.
  const flicker = sin(time.mul(7.3).add(p.x.mul(90)).add(p.z.mul(70))).mul(0.14).add(1);
  material.emissiveNode = tint.mul(is(4)).mul(flicker).mul(2.4);
}
