// Parts that castles are made of, each arriving on a cue. Sizes are in the
// model's own drawing units (see `finish`), and times are seconds from the
// moment the holdfast starts to unfold.
//
// The parts are drawn as a mason would build them rather than stacked from
// boxes and cylinders: towers are battered at the foot and corbelled out
// under their parapets, walls carry a coped parapet with thin merlons, halls
// are gabled, roofs overhang. A toy castle and a real one differ mostly in
// those few places.

import * as THREE from 'three/webgpu';
import { SURFACE, allArrive, arrives, block, drum, fuse, made, paint, type Cue } from '../../kit/geometry';
import type { Materials } from '../../kit/materials';
import type { Site } from '../../map/geography';
import { Mason, shadeCorners, type V3 } from './mason';

export type Parts = THREE.BufferGeometry[];

/** What stands on a lift: one mesh, and how long it takes to finish unfolding. */
export interface Holdfast {
  mesh: THREE.Mesh;
  /** Seconds from the start of its unfolding until its last part is in place. */
  span: number;
}

export const stone = <T extends THREE.BufferGeometry>(g: T) => made(g, SURFACE.masonry);
export const tiled = <T extends THREE.BufferGeometry>(g: T) => made(g, SURFACE.tiles);
export const planked = <T extends THREE.BufferGeometry>(g: T) => made(g, SURFACE.planks);
export const lit = <T extends THREE.BufferGeometry>(g: T) => made(g, SURFACE.lit);
export const rocky = <T extends THREE.BufferGeometry>(g: T) => made(g, SURFACE.rock);
export const leafy = <T extends THREE.BufferGeometry>(g: T) => made(g, SURFACE.foliage);

/** Warm light behind a window. */
export const FIRELIGHT = 0xffb055;
/** The dark of an unlit opening: a door, an arrow loop, the shadow behind a window's glass. */
const SHADOW = 0x15110e;

/** A number between 0 and 1 that depends only on what it is given: for variety that must come out the same every time. */
const chance = (a: number, b: number, c = 0) => {
  const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * Fuse a model's parts into its one mesh. Models are drawn for a platform of
 * `drawnFor` radius and scaled to whatever the site gives them, cues and all.
 * Once whole, its corners are shaded (see shadeCorners).
 */
export function finish(materials: Materials, site: Site, drawnFor: number, parts: Parts): Holdfast {
  const k = site.radius / drawnFor;
  // The platform the model stands on is part of the model, so the two are drawn as one.
  parts.push(
    new Mason()
      .paint(0x5d4022)
      .band(0, 0, drawnFor, -0.12 / k, drawnFor, 0, 48)
      .disc(0, 0, drawnFor, 0, 48, 0, 5)
      .build(),
  );
  const geometry = fuse(parts);
  geometry.scale(k, k, k);
  // A cue's third number is a height (a base to grow from, or a distance to travel), so it scales too.
  const cue = geometry.getAttribute('cue') as THREE.BufferAttribute;
  let span = 0;
  for (let i = 0; i < cue.count; i++) {
    cue.setZ(i, cue.getZ(i) * k);
    span = Math.max(span, cue.getX(i) + cue.getY(i));
  }
  shadeCorners(geometry);
  const mesh = new THREE.Mesh(geometry, materials.painted);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return { mesh, span: Math.max(0, span) };
}

/**
 * A wall around a circle, built in straight lengths so that it can rise in a
 * wave: the length facing `from` goes up first and the ring closes behind.
 * Each length stands on a plinth and, if it is to be defended, carries a
 * parapet on its outer edge with merlons along it and a walk behind.
 */
export function curtain(
  cx: number,
  cz: number,
  radius: number,
  height: number,
  thickness: number,
  colour: number,
  options: { lengths: number; at: number; wave?: number; from?: number; base?: number; merlon?: number; gap?: [from: number, to: number] },
): Parts {
  const { lengths, at } = options;
  const wave = options.wave ?? 0.03;
  const from = options.from ?? Math.PI / 2;
  const base = options.base ?? 0;
  const width = 2 * radius * Math.tan(Math.PI / lengths) * 1.03;
  const parts: Parts = [];
  for (let i = 0; i < lengths; i++) {
    const angle = from + (i / lengths) * Math.PI * 2;
    if (options.gap) {
      const turn = (((angle - options.gap[0]) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      if (turn < options.gap[1] - options.gap[0]) continue;
    }
    const x = cx + Math.cos(angle) * radius;
    const z = cz + Math.sin(angle) * radius;
    const turn = -(angle + Math.PI / 2);
    // The wave runs both ways round from the front and meets at the back.
    const when = at + Math.min(i, lengths - i) * wave;

    const m = new Mason().of(SURFACE.masonry);
    // A plinth, wider than the wall, then the wall itself, a shade apart so the foot reads.
    m.paint(colour, 0.86).box(x, z, width, height * 0.14, thickness * 1.42, base, turn);
    m.paint(colour).box(x, z, width, height * 0.86, thickness, base + height * 0.14, turn);
    if (options.merlon) {
      const size = options.merlon;
      // The parapet stands on the outer edge, which for a length turned this way is toward the ring's outside.
      const lip = thickness * 0.3;
      const out = thickness / 2 - lip / 2 + thickness * 0.06;
      const px = x + Math.cos(angle) * out;
      const pz = z + Math.sin(angle) * out;
      m.paint(colour, 1.04).box(px, pz, width, size * 0.42, lip, base + height, turn);
      const count = Math.max(2, Math.round(width / (size * 1.25)));
      for (let j = 0; j < count; j++) {
        const along = ((j + 0.5) / count - 0.5) * width;
        m.box(px - Math.sin(angle) * along, pz + Math.cos(angle) * along, (width / count) * 0.56, size * 0.62, lip, base + height + size * 0.42, turn);
      }
    } else {
      // An undefended wall is simply coped.
      m.paint(colour, 0.9).box(x, z, width, height * 0.05, thickness * 1.2, base + height, turn);
    }
    parts.push(arrives(m.build(), { at: when, over: 0.4, base }));
  }
  return parts;
}

export type TowerTop = { roof: number; pitch?: number } | { crenels: true };

/**
 * A round tower that telescopes: the lowest tier grows from the ground, and
 * each narrower tier above is then lifted out of the one below.
 *
 * The lowest tier is battered (it spreads toward its foot, as a tower built
 * to stand does); every tier tapers a little and ends in a string course;
 * and the head is either a corbelled parapet with merlons or a roof whose
 * eaves overhang, drawn up to a finial.
 */
export function spire(
  x: number,
  z: number,
  radius: number,
  height: number,
  colour: number,
  top: TowerTop,
  options: { at: number; tiers?: number; base?: number; slits?: boolean; windows?: boolean; sides?: number },
): Parts {
  const tiers = options.tiers ?? 2;
  const base = options.base ?? 0;
  const sides = options.sides ?? (radius >= 0.04 ? 20 : 16);
  const parts: Parts = [];
  // Lower tiers are taller; each tier is a little slimmer than the one beneath.
  const shares = tiers === 1 ? [1] : tiers === 2 ? [0.58, 0.42] : [0.44, 0.32, 0.24];
  let floor = base;
  let r = radius;
  let when = options.at;
  let headRadius = radius;
  shares.forEach((share, tier) => {
    const h = height * share;
    const head = r * 0.95;
    const band = Math.min(h * 0.06, r * 0.16);
    const m = new Mason().of(SURFACE.masonry).paint(colour);
    if (tier === 0) {
      // The batter: a spreading foot.
      m.paint(colour, 0.9).band(x, z, r * 1.2, floor, r, floor + h * 0.2, sides);
      m.paint(colour).band(x, z, r, floor + h * 0.2, head, floor + h - band, sides);
    } else {
      m.band(x, z, r, floor, head, floor + h - band, sides);
    }
    // The string course: a narrow ring standing proud where this tier ends.
    m.paint(colour, 1.08)
      .band(x, z, head, floor + h - band * 1.5, head * 1.07, floor + h - band, sides)
      .band(x, z, head * 1.07, floor + h - band, head * 1.07, floor + h, sides)
      .disc(x, z, head * 1.07, floor + h, sides, head * 0.7);

    if (options.slits) {
      // Arrow loops: tall and very narrow, a hand's breadth of darkness.
      m.of(SURFACE.plain).paint(SHADOW);
      for (let s = 0; s < 3; s++) {
        const a = (s / 3) * Math.PI * 2 + tier * 0.9 + 0.4;
        const out = (r + head) / 2;
        m.box(x + Math.cos(a) * out, z + Math.sin(a) * out, r * 0.09, h * 0.26, r * 0.08, floor + h * 0.42, -(a + Math.PI / 2));
      }
    }
    const together: Parts = [m.build()];
    if (options.windows && tier === tiers - 1) {
      // Windows near the head: a dark surround, and firelight in the opening.
      const frames = new Mason().paint(colour, 0.6);
      for (let s = 0; s < 3; s++) {
        const a = (s / 3) * Math.PI * 2 + 0.7 + x * 7;
        const out = head * 1.0;
        const wx = x + Math.cos(a) * out;
        const wz = z + Math.sin(a) * out;
        frames.box(wx, wz, r * 0.34, h * 0.3, r * 0.06, floor + h * 0.42, -(a + Math.PI / 2));
        together.push(lit(block(x + Math.cos(a) * out * 1.02, z + Math.sin(a) * out * 1.02, r * 0.2, h * 0.22, r * 0.07, FIRELIGHT, { base: floor + h * 0.46, turn: -(a + Math.PI / 2) })));
      }
      together.push(frames.build());
    }
    const cue: Cue = tier === 0 ? { at: when, over: 0.4, base: floor } : { at: when, over: 0.38, by: 'lifting', travel: h * 0.96 };
    // Everything on a tier moves as one: grown from the tier's foot, or lifted the same distance.
    parts.push(...allArrive(together, cue));

    floor += h;
    headRadius = head;
    r *= 0.84;
    when += 0.24;
  });

  // The head comes last.
  const rt = headRadius;
  if ('roof' in top) {
    // Eaves carried out on a corbel ring, then the roof: flared at the eaves, steep above, ending in a finial.
    const rise = (rt / 0.95) * (top.pitch ?? 2.2) * 1.12;
    const eaves = rt * 1.34;
    const m = new Mason().of(SURFACE.masonry).paint(colour, 1.06).band(x, z, rt, floor - rt * 0.02, rt * 1.16, floor + rt * 0.16, sides);
    m.of(SURFACE.tiles)
      .paint(top.roof)
      .band(x, z, eaves, floor + rt * 0.1, rt * 0.7, floor + rise * 0.4, sides)
      .band(x, z, rt * 0.7, floor + rise * 0.4, rt * 0.06, floor + rise, sides);
    m.of(SURFACE.plain)
      .paint(0x8a6d2f)
      .band(x, z, rt * 0.06, floor + rise * 0.98, rt * 0.012, floor + rise * 1.2, 6);
    parts.push(arrives(m.build(), { at: when, over: 0.35, base: floor }));
  } else {
    // A fighting top: corbelled out past the wall, a parapet round a walk, and merlons on the parapet.
    const out = rt * 1.2;
    const corbel = rt * 0.24;
    const parapet = rt * 0.3;
    const lip = rt * 0.15;
    const m = new Mason().of(SURFACE.masonry).paint(colour, 0.92).band(x, z, rt, floor - rt * 0.02, out, floor + corbel, sides);
    m.paint(colour, 1.04)
      .band(x, z, out, floor + corbel, out, floor + corbel + parapet, sides)
      .disc(x, z, out, floor + corbel + parapet, sides, out - lip)
      .band(x, z, out - lip, floor + corbel + parapet * 0.25, out - lip, floor + corbel + parapet, sides, true);
    // The walk itself, a little below the parapet's top.
    m.paint(colour, 0.78).disc(x, z, out - lip, floor + corbel + parapet * 0.25, sides, 0, 2);
    m.paint(colour, 1.04);
    const count = sides >= 20 ? 10 : sides >= 12 ? 8 : 6;
    const breadth = ((2 * Math.PI * out) / count) * 0.54;
    for (let i = 0; i < count; i++) {
      const a = ((i + 0.5) / count) * Math.PI * 2;
      const at = out - lip / 2;
      m.box(x + Math.cos(a) * at, z + Math.sin(a) * at, breadth, parapet * 0.95, lip, floor + corbel + parapet, -(a + Math.PI / 2));
    }
    parts.push(arrives(m.build(), { at: when, over: 0.3, base: floor }));
  }
  return parts;
}

/**
 * Lay a pitched roof: eaves at height `base` around a `width` by `depth`
 * plan, rising `rise` to a ridge along the longer side. A gabled roof ends
 * in upright triangles of wall (laid in `gable`'s colour and surface); a
 * hipped one slopes on all four sides.
 */
function roofOn(
  m: Mason,
  x: number,
  z: number,
  width: number,
  depth: number,
  rise: number,
  base: number,
  turn: number,
  roof: number,
  gable: { colour: number; surface: number } | null,
  overhang = 0.1,
  /** What the roof is covered with: slates, unless (say) it lies under snow. */
  covering: number = SURFACE.tiles,
): void {
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  const alongX = width >= depth;
  const hl = (alongX ? width : depth) / 2;
  const hs = (alongX ? depth : width) / 2;
  // `l` runs along the ridge and `t` across it.
  const at = (l: number, y: number, t: number): V3 => {
    const lx = alongX ? l : t;
    const lz = alongX ? t : l;
    return [x + lx * c + lz * s, y, z - lx * s + lz * c];
  };
  const UP: V3 = [0, 1, 0];
  const o = Math.min(hs, hl) * overhang * 2;
  // Eaves that overhang also hang a little lower: the slope carries on past the wall.
  const drop = (rise * o) / hs;
  const ridge = base + rise;
  const eave = base - drop;
  m.of(covering).paint(roof);
  if (gable) {
    const L = hl + o * 0.6;
    for (const side of [-1, 1]) {
      m.quadFacing(at(-L, eave, side * (hs + o)), at(L, eave, side * (hs + o)), at(L, ridge, 0), at(-L, ridge, 0), UP);
    }
    m.of(gable.surface).paint(gable.colour);
    for (const end of [-1, 1]) {
      const toward = at(end, 0, 0);
      m.triFacing(at(end * hl, base, -hs), at(end * hl, base, hs), at(end * hl, ridge - drop * 0.4, 0), [toward[0] - x, 0, toward[2] - z]);
    }
  } else {
    // The ridge of a hipped roof is shorter than the building by about its width; a square plan comes to a point.
    const half = Math.max(0, hl - hs) * 0.92;
    const L = hl + o;
    const S = hs + o;
    for (const side of [-1, 1]) {
      m.quadFacing(at(-L, eave, side * S), at(L, eave, side * S), at(half, ridge, 0), at(-half, ridge, 0), UP);
      m.triFacing(at(side * L, eave, -S), at(side * L, eave, S), at(side * half, ridge, 0), UP);
    }
  }
}

/** A four-sided (hipped) roof over a rectangular building. */
export function hipRoof(x: number, z: number, width: number, depth: number, height: number, base: number, colour: number, turn = 0): THREE.BufferGeometry {
  const m = new Mason();
  // (The plan given already includes the eaves, as it always has for this roof.)
  roofOn(m, x, z, width, depth, height, base, turn, colour, null, 0);
  return m.build();
}

/**
 * A house: four walls and a gabled roof, as one part on one cue. Cheap
 * enough to build a city of.
 */
export function house(
  x: number,
  z: number,
  width: number,
  depth: number,
  height: number,
  turn: number,
  walls: number,
  roof: number,
  at: number,
  options: { base?: number; timber?: boolean; hipped?: boolean; pitch?: number } = {},
): THREE.BufferGeometry {
  const base = options.base ?? 0;
  const surface = options.timber ? SURFACE.planks : SURFACE.masonry;
  const m = new Mason().of(surface).paint(walls).box(x, z, width, height, depth, base, turn, true);
  roofOn(m, x, z, width, depth, Math.min(width, depth) * (options.pitch ?? 0.62), base + height, turn, roof, options.hipped ? null : { colour: walls, surface }, 0.12);
  return arrives(m.build(), { at, over: 0.3, base });
}

/**
 * A rectangular building of some consequence: walls on a plinth with framed
 * windows and a door, a chimney, and a gabled roof that arrives after them.
 */
export function hall(
  x: number,
  z: number,
  width: number,
  height: number,
  depth: number,
  walls: number,
  roof: number,
  options: { at: number; base?: number; turn?: number; pitch?: number; timber?: boolean; windows?: number; snowed?: boolean },
): Parts {
  const base = options.base ?? 0;
  const turn = options.turn ?? 0;
  const surface = options.timber ? SURFACE.planks : SURFACE.masonry;
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  const place = (lx: number, lz: number): [number, number] => [x + lx * c + lz * s, z - lx * s + lz * c];

  const m = new Mason().of(surface);
  m.paint(walls, 0.84).box(x, z, width * 1.04, height * 0.13, depth * 1.06, base, turn);
  m.paint(walls).box(x, z, width, height * 0.87, depth, base + height * 0.13, turn, true);

  const parts: Parts = [];
  // Windows along both long sides: a dark surround in the wall, and firelight in the opening.
  const count = options.windows ?? 0;
  m.of(SURFACE.plain).paint(walls, 0.55);
  for (let i = 0; i < count; i++) {
    const along = ((i + 0.5) / count - 0.5) * width * 0.8;
    for (const face of [-1, 1]) {
      const [fx, fz] = place(along, (depth / 2) * face);
      m.box(fx, fz, width * 0.1, height * 0.36, depth * 0.03, base + height * 0.4, turn);
      const [wx, wz] = place(along, (depth / 2) * 1.01 * face);
      parts.push(arrives(lit(block(wx, wz, width * 0.06, height * 0.28, depth * 0.03, FIRELIGHT, { base: base + height * 0.44, turn })), { at: options.at, over: 0.35, base }));
    }
  }
  // A door in one end.
  const [dx, dz] = place((width / 2) * 1.005, 0);
  m.paint(SHADOW).box(dx, dz, width * 0.02, height * 0.5, depth * 0.24, base, turn);
  // A chimney on anything big enough to want a fire.
  const rise = height * (options.pitch ?? 0.6);
  if (Math.min(width, depth) > 0.05) {
    const [chx, chz] = place(-width * 0.3, depth * 0.16);
    const stack = Math.min(width, depth) * 0.16;
    m.of(SURFACE.masonry).paint(walls, 0.8).box(chx, chz, stack, height + rise * 1.05, stack, base, turn);
  }
  parts.unshift(arrives(m.build(), { at: options.at, over: 0.35, base }));

  const top = new Mason();
  roofOn(top, x, z, width, depth, rise, base + height, turn, roof, { colour: walls, surface }, 0.1, options.snowed ? SURFACE.plain : SURFACE.tiles);
  parts.push(arrives(top.build(), { at: options.at + 0.2, over: 0.3, base: base + height }));
  return parts;
}

/**
 * Living rock: a crag with an irregular outline and a level top to build on.
 * Its faces are left flat, each catching the light its own way.
 */
export function crag(
  x: number,
  z: number,
  radius: number,
  height: number,
  colour: number,
  at: number,
  options: { base?: number; plateau?: number; seed?: number; sides?: number } = {},
): THREE.BufferGeometry {
  const base = options.base ?? 0;
  const sides = options.sides ?? 13;
  const seed = options.seed ?? 1;
  const plateau = options.plateau ?? 0.7;
  // Each level up is narrower; each bearing has its own bulge, shared by all levels, plus a smaller one per level.
  const levels = [
    { up: 0, out: 1 },
    { up: 0.34, out: 0.93 },
    { up: 0.7, out: (plateau + 0.93) / 2 + 0.03 },
    { up: 1, out: plateau },
  ];
  const ring = (level: number, i: number): V3 => {
    const a = ((i % sides) / sides) * Math.PI * 2;
    const spec = levels[level] as (typeof levels)[number];
    const last = level === levels.length - 1;
    const bulge = last ? 0.04 : 0.13;
    const r = radius * spec.out * (1 + (chance(seed, i % sides) - 0.5) * 2 * bulge + (chance(seed + 7.3, i % sides, level) - 0.5) * 0.09 * (last ? 0 : 1));
    return [x + Math.cos(a) * r, base + height * spec.up, z + Math.sin(a) * r];
  };
  const m = new Mason().of(SURFACE.rock);
  for (let level = 0; level < levels.length - 1; level++) {
    for (let i = 0; i < sides; i++) {
      const a = ((i + 0.5) / sides) * Math.PI * 2;
      // No two faces quite the same tone.
      m.paint(colour, 0.86 + chance(seed + 3.1, i, level) * 0.28);
      m.quadFacing(ring(level, i), ring(level, i + 1), ring(level + 1, i + 1), ring(level + 1, i), [Math.cos(a), 0.3, Math.sin(a)]);
    }
  }
  m.paint(colour, 1.05);
  const top = levels.length - 1;
  for (let i = 0; i < sides; i++) m.triFacing([x, base + height, z], ring(top, i), ring(top, i + 1), [0, 1, 0]);
  return arrives(m.build(), { at, over: 0.4, base });
}

/** A pole with a pennant flying from it; the cloth ripples. */
export function banner(x: number, z: number, base: number, height: number, cloth: number, at: number): Parts {
  const pole = arrives(drum(x, z, 0.006, height, 0x2a211a, { base, sides: 5 }), { at, over: 0.3 });
  const flag = block(x + 0.042, z, 0.08, 0.045, 0.003, cloth, { base: base + height - 0.05 });
  // Sway grows along the cloth, away from the pole, so the hoist stays put.
  const position = flag.getAttribute('position');
  const look = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) look[i * 2 + 1] = Math.max(0, position.getX(i) - x) * 0.09;
  flag.setAttribute('look', new THREE.BufferAttribute(look, 2));
  return [pole, arrives(flag, { at: at + 0.25, over: 0.3 })];
}

/** A conifer: a trunk, and three skirts of needles, each smaller and lighter than the one below. */
export function pine(x: number, z: number, height: number, at: number, colour = 0x24382a, base = 0): Parts {
  const lean = (chance(x, z) - 0.5) * height * 0.06;
  const trunk = new Mason().of(SURFACE.planks).paint(0x33251a).band(x, z, height * 0.055, base, height * 0.03, base + height * 0.5, 5);
  const needles = new Mason().of(SURFACE.foliage);
  const skirts = [
    { from: 0.2, to: 0.56, out: 0.3, tone: 0.82 },
    { from: 0.42, to: 0.8, out: 0.23, tone: 1 },
    { from: 0.66, to: 1, out: 0.15, tone: 1.2 },
  ];
  for (const skirt of skirts) {
    const cx = x + lean * skirt.from;
    needles.paint(colour, skirt.tone).band(cx, z, height * skirt.out, base + height * skirt.from, height * 0.012, base + height * skirt.to, 7);
  }
  return [arrives(trunk.build(), { at, over: 0.25, base }), arrives(needles.build(), { at: at + 0.1, over: 0.3, base: base + height * 0.2 })];
}

/**
 * A flat disc of ground: a yard, a street, a pool. Cut fine enough that the
 * shade where buildings stand on it can be painted in (see shadeCorners).
 */
export function ground(x: number, z: number, radius: number, colour: number, at: number, thickness = 0.012, base = 0): THREE.BufferGeometry {
  const rings = Math.max(2, Math.round(radius / 0.055));
  const m = new Mason()
    .paint(colour)
    .band(x, z, radius, base, radius, base + thickness, 44)
    .disc(x, z, radius, base + thickness, 44, 0, rings);
  return arrives(m.build(), { at, over: 0.3, base });
}

/** A tapered bar between two points: a branch, an arm, a beam. */
export function limb(
  from: readonly [number, number, number],
  to: readonly [number, number, number],
  thick: number,
  thin: number,
  colour: number,
  sides = 6,
): THREE.BufferGeometry {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const length = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(thin, thick, length, sides);
  g.translate(0, length / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
  g.translate(a.x, a.y, a.z);
  return paint(g, colour);
}

/** A dome: the upper half of a sphere, optionally flattened or drawn up. */
export function dome(x: number, z: number, radius: number, base: number, colour: number, rise = 1): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(radius, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  g.scale(1, rise, 1);
  g.translate(x, base, z);
  return paint(g, colour);
}

/** A sword blade standing on its point's opposite end: `lean` tips it sideways, `turn` swings it round. */
export function blade(x: number, z: number, base: number, length: number, width: number, colour: number, lean = 0, turn = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(width, length, width * 0.35);
  g.translate(0, length / 2, 0);
  g.rotateZ(lean);
  g.rotateY(turn);
  g.translate(x, base, z);
  return paint(g, colour);
}

/** A round-headed tree: a trunk, and a crown of several clumps of leaves in different greens. */
export function broadleaf(x: number, z: number, height: number, at: number, colour = 0x3c6b34, base = 0): Parts {
  const parts: Parts = [arrives(new Mason().of(SURFACE.planks).paint(0x4a3524).band(x, z, height * 0.06, base, height * 0.035, base + height * 0.55, 5).build(), { at, over: 0.25, base })];
  const clumps = 5;
  for (let i = 0; i < clumps; i++) {
    const a = (i / (clumps - 1)) * Math.PI * 2 + chance(x, z) * 6;
    const out = i === 0 ? 0 : height * 0.17;
    const clump = new THREE.IcosahedronGeometry(height * (i === 0 ? 0.26 : 0.19 + chance(x, z, i) * 0.05), 0);
    clump.rotateY(chance(z, x, i) * 6);
    clump.rotateX(chance(x, i, z) * 3);
    clump.scale(1, 0.82, 1);
    clump.translate(x + Math.cos(a) * out, base + height * (i === 0 ? 0.8 : 0.66 + chance(i, x, z) * 0.1), z + Math.sin(a) * out);
    const tone = 0.8 + chance(x + i, z) * 0.45;
    const tint = new THREE.Color(colour).multiplyScalar(tone);
    parts.push(arrives(leafy(paint(clump, tint)), { at: at + 0.1 + i * 0.03, over: 0.3 }));
  }
  return parts;
}
