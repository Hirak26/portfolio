// The hall the table stands in: a flagged floor inlaid with a brass compass,
// two rows of columns carrying braziers, a north wall with three tall windows
// that let the moon in, and the great wheels that drive the table, turning in
// the floor on either side of it.
//
// None of this is lit by the scene's lamps. Its light is worked out once,
// here, vertex by vertex, and painted on: a pool of gold under the astrolabe
// that the table itself shadows, a glow round every brazier, cold blue at the
// north end. A painted backdrop costs almost nothing to draw, which matters
// because it fills every pixel the map does not.

import * as THREE from 'three/webgpu';
import { attribute, uniform } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { INTRO } from '../choreography';
import { gearGeometry, setGearAngle } from '../kit/geometry';
import type { Materials } from '../kit/materials';
import { BOUNDS } from '../map/geography';
import { easeOutCubic, smoothstep, span } from '../math/ease';
import { centreDistance, drivenAngle, gearDims, type GearSpec } from '../math/gear';
import { between, mulberry32 } from '../math/rng';
import { LAMP_POSITION } from '../stage/lighting';
import type { Part } from './part';
import { RIM_TOP, RIM_WIDTH, TABLE_DEPTH } from './table';

type Vec = readonly [number, number, number];
type Rgb = readonly [number, number, number];

const TABLE_HALF_W = BOUNDS.maxX + RIM_WIDTH;
const TABLE_HALF_L = BOUNDS.maxZ + RIM_WIDTH;
/** The underside of the table's body. */
const TABLE_FOOT = RIM_TOP - TABLE_DEPTH;
/** The hall's floor. The table stands on a dais two steps above it. */
export const HALL_FLOOR = TABLE_FOOT - 0.5;
/** How far the dais reaches beyond the table, at its upper and lower step. */
const DAIS = [0.9, 1.6] as const;

/** Columns stand this far either side of the hall's centre line… */
const AISLE = 20;
/** …at these stations along it. None stands on the compass's east and west points. */
const STATIONS = [-20, -12, -4, 4, 12, 20, 28] as const;
const SIDE_WALL = 24.6;
const NORTH_WALL = -28;
const SOUTH_END = 38;
const WALL_TOP = 15;
/** Windows in the north wall, by where their centres stand. */
const WINDOWS = [-9, 0.4, 9.8] as const;

const UP: Vec = [0, 1, 0];

interface Source {
  at: Vec;
  colour: Rgb;
  /** Distance at which its light has fallen to half. */
  reach: number;
  /** Distance beyond which it gives none. */
  range: number;
  /** Moonlight is kept apart from firelight, so that each can be faded on its own. */
  cold?: boolean;
  /** Whether the table stands in its way. */
  overTable?: boolean;
  /** Light that comes in through a wall cannot fall on that wall: faces turned this way get none of it. */
  spares?: Vec;
}

/** Where each brazier's fire burns. */
function brazierFires(): Vec[] {
  const fires: Vec[] = [];
  for (const side of [-1, 1]) for (const z of STATIONS) fires.push([side * (AISLE - 1.42), HALL_FLOOR + 4.25, z]);
  return fires;
}

function sources(): Source[] {
  return [
    { at: [LAMP_POSITION.x, LAMP_POSITION.y + 0.4, LAMP_POSITION.z], colour: [1.25, 0.74, 0.34], reach: 7.5, range: 38, overTable: true },
    ...brazierFires().map((at): Source => ({ at: [at[0], at[1] + 0.35, at[2]], colour: [2.1, 0.86, 0.24], reach: 2.6, range: 15 })),
    ...WINDOWS.map((x): Source => ({ at: [x, 3.2, NORTH_WALL + 3.4], colour: [0.3, 0.52, 1.0], reach: 5.5, range: 28, cold: true, spares: [0, 0, 1] })),
    // What the night sky gives the whole hall through its windows: almost nothing, from above.
    { at: [0, 60, -30], colour: [0.035, 0.055, 0.1], reach: 40, range: 200, cold: true },
  ];
}

/** The hall's fixed stonework, as plain arrays: position, and its colour under firelight and under moonlight. */
export interface HallShell {
  position: Float32Array;
  warm: Float32Array;
  cold: Float32Array;
}

export function buildHallShell(): HallShell {
  const lights = sources();
  const position: number[] = [];
  const warm: number[] = [];
  const cold: number[] = [];
  const rng = mulberry32(1207);

  /** How much of the lamp's light reaches a point, given that the table stands under the lamp. */
  const pastTheTable = (p: Vec, lamp: Vec): number => {
    if (p[1] >= RIM_TOP) return 1;
    // Where the straight line from here to the lamp passes the level of the table's top.
    const t = (RIM_TOP - p[1]) / (lamp[1] - p[1]);
    const x = p[0] + (lamp[0] - p[0]) * t;
    const z = p[2] + (lamp[2] - p[2]) * t;
    const outside = Math.max(Math.abs(x) - TABLE_HALF_W, Math.abs(z) - TABLE_HALF_L);
    return 0.1 + 0.9 * smoothstep(-0.7, 1.1, outside);
  };

  const put = (p: Vec, normal: Vec, albedo: Rgb) => {
    let wr = 0.012;
    let wg = 0.009;
    let wb = 0.007;
    let cr = 0;
    let cg = 0;
    let cb = 0;
    for (const light of lights) {
      const dx = light.at[0] - p[0];
      const dy = light.at[1] - p[1];
      const dz = light.at[2] - p[2];
      const d = Math.hypot(dx, dy, dz) || 1e-6;
      if (d >= light.range) continue;
      if (light.spares && normal[0] * light.spares[0] + normal[1] * light.spares[1] + normal[2] * light.spares[2] > 0.9) continue;
      // Wrapped a little past the terminator: nothing in a firelit hall is ever wholly unlit.
      const facing = Math.max(0, (normal[0] * dx + normal[1] * dy + normal[2] * dz) / d) * 0.82 + 0.18;
      let power = (facing / (1 + (d / light.reach) ** 2)) * (1 - smoothstep(light.range * 0.35, light.range, d));
      if (light.overTable) power *= pastTheTable(p, light.at);
      if (light.cold) {
        cr += light.colour[0] * power;
        cg += light.colour[1] * power;
        cb += light.colour[2] * power;
      } else {
        wr += light.colour[0] * power;
        wg += light.colour[1] * power;
        wb += light.colour[2] * power;
      }
    }
    // Smoke has been rising in this hall for centuries: the stone darkens with height.
    const soot = 1 - 0.8 * smoothstep(1.5, 11, p[1]);
    position.push(p[0], p[1], p[2]);
    warm.push(albedo[0] * wr * soot, albedo[1] * wg * soot, albedo[2] * wb * soot);
    cold.push(albedo[0] * cr * soot, albedo[1] * cg * soot, albedo[2] * cb * soot);
  };

  /** A surface that gives off cold light of its own (window glass). */
  const glowing = (p: Vec, colour: Rgb) => {
    position.push(p[0], p[1], p[2]);
    warm.push(0, 0, 0);
    cold.push(colour[0], colour[1], colour[2]);
  };

  /** A four-cornered face. One normal for all of it, or one for each corner. */
  const face = (a: Vec, b: Vec, c: Vec, d: Vec, normal: Vec | readonly [Vec, Vec, Vec, Vec], albedo: Rgb) => {
    const each = typeof normal[0] === 'number' ? null : (normal as readonly [Vec, Vec, Vec, Vec]);
    const flat = normal as Vec;
    const [na, nb, nc, nd] = each ?? [flat, flat, flat, flat];
    put(a, na, albedo);
    put(b, nb, albedo);
    put(c, nc, albedo);
    put(a, na, albedo);
    put(c, nc, albedo);
    put(d, nd, albedo);
  };

  const toned = (albedo: Rgb, spread: number): Rgb => {
    const tone = between(rng, 1 - spread, 1 + spread);
    // A little warmer or cooler from stone to stone as well as lighter or darker.
    const cast = between(rng, -0.04, 0.04);
    return [albedo[0] * tone * (1 + cast), albedo[1] * tone, albedo[2] * tone * (1 - cast)];
  };

  /** A box, without its underside. Tall boxes are cut into storeys so that light can fade up them. */
  const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, albedo: Rgb, storey = 100) => {
    const storeys = Math.max(1, Math.ceil((y1 - y0) / storey));
    for (let s = 0; s < storeys; s++) {
      const a = y0 + ((y1 - y0) * s) / storeys;
      const b = y0 + ((y1 - y0) * (s + 1)) / storeys;
      face([x0, a, z1], [x1, a, z1], [x1, b, z1], [x0, b, z1], [0, 0, 1], albedo);
      face([x1, a, z0], [x0, a, z0], [x0, b, z0], [x1, b, z0], [0, 0, -1], albedo);
      face([x1, a, z1], [x1, a, z0], [x1, b, z0], [x1, b, z1], [1, 0, 0], albedo);
      face([x0, a, z0], [x0, a, z1], [x0, b, z1], [x0, b, z0], [-1, 0, 0], albedo);
    }
    face([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], UP, albedo);
  };

  /** A many-sided upright prism (or, with two radii, a tapering one), without its ends unless `capped`. */
  const prism = (
    x: number,
    z: number,
    heights: readonly number[],
    radii: number | readonly number[],
    sides: number,
    albedo: Rgb,
    capped = false,
  ) => {
    const radiusAt = (level: number) => (typeof radii === 'number' ? radii : (radii[level] as number));
    for (let level = 0; level < heights.length - 1; level++) {
      const y0 = heights[level] as number;
      const y1 = heights[level + 1] as number;
      const r0 = radiusAt(level);
      const r1 = radiusAt(level + 1);
      for (let side = 0; side < sides; side++) {
        const a0 = (side / sides) * Math.PI * 2;
        const a1 = ((side + 1) / sides) * Math.PI * 2;
        const n0: Vec = [Math.cos(a0), 0, Math.sin(a0)];
        const n1: Vec = [Math.cos(a1), 0, Math.sin(a1)];
        face(
          [x + n0[0] * r0, y0, z + n0[2] * r0],
          [x + n1[0] * r0, y0, z + n1[2] * r0],
          [x + n1[0] * r1, y1, z + n1[2] * r1],
          [x + n0[0] * r1, y1, z + n0[2] * r1],
          [n0, n1, n1, n0],
          albedo,
        );
      }
    }
    if (capped) {
      const top = heights[heights.length - 1] as number;
      const r = radiusAt(heights.length - 1);
      for (let side = 0; side < sides; side++) {
        const a0 = (side / sides) * Math.PI * 2;
        const a1 = ((side + 1) / sides) * Math.PI * 2;
        put([x, top, z], UP, albedo);
        put([x + Math.cos(a0) * r, top, z + Math.sin(a0) * r], UP, albedo);
        put([x + Math.cos(a1) * r, top, z + Math.sin(a1) * r], UP, albedo);
      }
    }
  };

  // ---- The floor ------------------------------------------------------------

  const FLAG: Rgb = [0.21, 0.185, 0.165];
  const JOINT = 0.04;
  const FLAG_W = 1.62;
  const FLAG_D = 1.08;
  const underDais = (x: number, z: number) =>
    Math.abs(x) < TABLE_HALF_W + DAIS[1] - 0.05 && Math.abs(z) < TABLE_HALF_L + DAIS[1] - 0.05;

  // A dark bed under everything: what shows in the joints between flags.
  // It is laid in squares so that the light can fall away across it as it does across the flags.
  const bed = HALL_FLOOR - 0.02;
  const MORTAR: Rgb = [FLAG[0] * 0.42, FLAG[1] * 0.42, FLAG[2] * 0.42];
  const BED = 3.2;
  for (let z = NORTH_WALL; z < SOUTH_END; z += BED) {
    for (let x = -SIDE_WALL; x < SIDE_WALL; x += BED) {
      const x1 = Math.min(SIDE_WALL, x + BED);
      const z1 = Math.min(SOUTH_END, z + BED);
      face([x, bed, z1], [x1, bed, z1], [x1, bed, z], [x, bed, z], UP, MORTAR);
    }
  }

  const rows = Math.ceil((SOUTH_END - NORTH_WALL) / FLAG_D);
  const perRow = Math.ceil((SIDE_WALL * 2) / FLAG_W) + 1;
  for (let row = 0; row < rows; row++) {
    const z0 = NORTH_WALL + row * FLAG_D;
    // Laid like brickwork: every other row starts half a flag along.
    const start = -SIDE_WALL - (row % 2 === 0 ? 0 : FLAG_W / 2);
    for (let i = 0; i < perRow; i++) {
      const x0 = Math.max(-SIDE_WALL, start + i * FLAG_W);
      const x1 = Math.min(SIDE_WALL, start + (i + 1) * FLAG_W);
      if (x1 - x0 < 0.2) continue;
      // Nothing needs laying where the dais stands.
      if (underDais(x0, z0) && underDais(x1, z0 + FLAG_D)) continue;
      const tone = toned(FLAG, 0.13);
      face(
        [x0 + JOINT / 2, HALL_FLOOR, z0 + FLAG_D - JOINT / 2],
        [x1 - JOINT / 2, HALL_FLOOR, z0 + FLAG_D - JOINT / 2],
        [x1 - JOINT / 2, HALL_FLOOR, z0 + JOINT / 2],
        [x0 + JOINT / 2, HALL_FLOOR, z0 + JOINT / 2],
        UP,
        tone,
      );
    }
  }

  // ---- The compass let into it, in brass, with the table at its centre -------

  const BRASS: Rgb = [1.15, 0.7, 0.2];
  const inlay = HALL_FLOOR + 0.006;
  const ring = (inner: number, outer: number, steps: number, albedo: Rgb) => {
    for (let i = 0; i < steps; i++) {
      const a0 = (i / steps) * Math.PI * 2;
      const a1 = ((i + 1) / steps) * Math.PI * 2;
      face(
        [Math.cos(a0) * inner, inlay, Math.sin(a0) * inner],
        [Math.cos(a1) * inner, inlay, Math.sin(a1) * inner],
        [Math.cos(a1) * outer, inlay, Math.sin(a1) * outer],
        [Math.cos(a0) * outer, inlay, Math.sin(a0) * outer],
        UP,
        albedo,
      );
    }
  };
  ring(16.7, 16.95, 120, BRASS);
  ring(18.42, 18.54, 120, BRASS);
  // Graduations between the two rings: one every five degrees, a longer one every fifteen.
  for (let degrees = 0; degrees < 360; degrees += 5) {
    const a = (degrees * Math.PI) / 180;
    const long = degrees % 15 === 0;
    const half = long ? 0.045 : 0.03;
    const from = 17.12;
    const to = long ? 18.25 : 17.6;
    const along: Vec = [Math.cos(a), 0, Math.sin(a)];
    const across: Vec = [-Math.sin(a), 0, Math.cos(a)];
    face(
      [along[0] * from - across[0] * half, inlay, along[2] * from - across[2] * half],
      [along[0] * from + across[0] * half, inlay, along[2] * from + across[2] * half],
      [along[0] * to + across[0] * half, inlay, along[2] * to + across[2] * half],
      [along[0] * to - across[0] * half, inlay, along[2] * to - across[2] * half],
      UP,
      BRASS,
    );
  }
  // The four points. North, the long one, lies toward the Wall.
  for (const [degrees, length] of [
    [270, 4.4],
    [0, 2.5],
    [90, 2.9],
    [180, 2.5],
  ] as const) {
    const a = (degrees * Math.PI) / 180;
    const along: Vec = [Math.cos(a), 0, Math.sin(a)];
    const across: Vec = [-Math.sin(a), 0, Math.cos(a)];
    const root = 18.72;
    const waist = root + length * 0.3;
    const at = (r: number, s: number): Vec => [along[0] * r + across[0] * s, inlay, along[2] * r + across[2] * s];
    // Two halves, one brighter than the other, the way a compass point is always drawn.
    put(at(root, 0), UP, BRASS);
    put(at(waist, 0.55), UP, BRASS);
    put(at(root + length, 0), UP, BRASS);
    const shade: Rgb = [BRASS[0] * 0.5, BRASS[1] * 0.5, BRASS[2] * 0.5];
    put(at(root, 0), UP, shade);
    put(at(root + length, 0), UP, shade);
    put(at(waist, -0.55), UP, shade);
  }

  // ---- The dais ---------------------------------------------------------------

  const DAIS_STONE: Rgb = [0.27, 0.235, 0.2];
  const step = (reach: number, top: number) => {
    const hw = TABLE_HALF_W + reach;
    const hl = TABLE_HALF_L + reach;
    // Its top, laid as slabs so that the light can fall away along it.
    const inner = reach - 0.72;
    const slabs = (from: number, to: number, place: (s0: number, s1: number) => readonly [Vec, Vec, Vec, Vec]) => {
      const count = Math.max(1, Math.round((to - from) / 1.9));
      for (let i = 0; i < count; i++) {
        const s0 = from + ((to - from) * i) / count;
        const s1 = from + ((to - from) * (i + 1)) / count;
        const gap = 0.02;
        const [a, b, c, d] = place(s0 + gap, s1 - gap);
        face(a, b, c, d, UP, toned(DAIS_STONE, 0.1));
      }
    };
    const hwIn = TABLE_HALF_W + inner;
    const hlIn = TABLE_HALF_L + inner;
    for (const side of [-1, 1]) {
      // Along the long sides…
      slabs(-hl, hl, (s0, s1) => [
        [side * hwIn, top, s1],
        [side * hw, top, s1],
        [side * hw, top, s0],
        [side * hwIn, top, s0],
      ]);
      // …and across the ends, between them.
      slabs(-hwIn, hwIn, (s0, s1) => [
        [s0, top, side * hl],
        [s1, top, side * hl],
        [s1, top, side * hlIn],
        [s0, top, side * hlIn],
      ]);
    }
    // Its riser, in the same lengths.
    const foot = HALL_FLOOR - 0.02;
    const risers = (from: number, to: number, place: (s: number) => Vec, normal: Vec) => {
      const count = Math.max(1, Math.round((to - from) / 1.9));
      for (let i = 0; i < count; i++) {
        const a = place(from + ((to - from) * i) / count);
        const b = place(from + ((to - from) * (i + 1)) / count);
        face([a[0], foot, a[2]], [b[0], foot, b[2]], [b[0], top, b[2]], [a[0], top, a[2]], normal, DAIS_STONE);
      }
    };
    for (const side of [-1, 1]) {
      risers(-hl, hl, (s) => [side * hw, 0, s], [side, 0, 0]);
      risers(-hw, hw, (s) => [s, 0, side * hl], [0, 0, side]);
    }
  };
  step(DAIS[0], TABLE_FOOT);
  step(DAIS[1], (TABLE_FOOT + HALL_FLOOR) / 2);

  // ---- The walls: big ashlar, every block its own tone --------------------------

  const ASHLAR: Rgb = [0.19, 0.175, 0.165];
  const BLOCK_L = 2.7;
  const BLOCK_H = 1.35;
  /** `place(s, y)` maps a distance along the wall and a height to a point; `open` says where there is a window instead. */
  const ashlar = (length: number, place: (s: number, y: number) => Vec, normal: Vec, open?: (s0: number, s1: number, y0: number, y1: number) => boolean) => {
    const courses = Math.ceil((WALL_TOP - HALL_FLOOR) / BLOCK_H);
    const blocks = Math.ceil(length / BLOCK_L) + 1;
    for (let course = 0; course < courses; course++) {
      const y0 = HALL_FLOOR + course * BLOCK_H;
      const y1 = Math.min(WALL_TOP, y0 + BLOCK_H);
      for (let i = 0; i < blocks; i++) {
        const s0 = Math.max(0, (i - (course % 2 === 0 ? 0 : 0.5)) * BLOCK_L);
        const s1 = Math.min(length, (i + (course % 2 === 0 ? 1 : 0.5)) * BLOCK_L);
        if (s1 - s0 < 0.1) continue;
        if (open?.(s0, s1, y0, y1)) continue;
        // The whole block first, in the colour of its mortar; then its face, set in a little.
        const gap = 0.022;
        const [a, b, c, d] = [place(s0, y0), place(s1, y0), place(s1, y1), place(s0, y1)];
        face(a, b, c, d, normal, [ASHLAR[0] * 0.5, ASHLAR[1] * 0.5, ASHLAR[2] * 0.5]);
        const proud = (p: Vec): Vec => [p[0] + normal[0] * 0.012, p[1], p[2] + normal[2] * 0.012];
        face(
          proud(place(s0 + gap, y0 + gap)),
          proud(place(s1 - gap, y0 + gap)),
          proud(place(s1 - gap, y1 - gap)),
          proud(place(s0 + gap, y1 - gap)),
          normal,
          toned(ASHLAR, 0.07),
        );
      }
    }
  };
  const hallLength = SOUTH_END - NORTH_WALL;
  ashlar(hallLength, (s, y) => [-SIDE_WALL, y, NORTH_WALL + s], [1, 0, 0]);
  ashlar(hallLength, (s, y) => [SIDE_WALL, y, NORTH_WALL + s], [-1, 0, 0]);

  // The north wall, with its windows: a tall light under a pointed arch.
  const WINDOW_HALF = 1.45;
  const SILL = HALL_FLOOR + 2.7;
  const SPRING = 8.4;
  const APEX = SPRING + WINDOW_HALF * 2 * Math.sin(Math.PI / 3);
  const inWindow = (s0: number, s1: number, y0: number, y1: number) =>
    WINDOWS.some((x) => s1 - SIDE_WALL > x - WINDOW_HALF - 0.25 && s0 - SIDE_WALL < x + WINDOW_HALF + 0.25 && y1 > SILL - 0.2 && y0 < APEX + 0.2);
  ashlar(SIDE_WALL * 2, (s, y) => [-SIDE_WALL + s, y, NORTH_WALL], [0, 0, 1], inWindow);

  const SOUTHWARD: Vec = [0, 0, 1];
  const REVEAL: Rgb = [0.1, 0.095, 0.09];
  for (const x of WINDOWS) {
    const deep = NORTH_WALL - 0.45;
    // The stone the window is cut through, behind everything else.
    const block = Math.ceil((APEX + 0.2 - (SILL - 0.2)) / BLOCK_H) * BLOCK_H;
    face(
      [x - WINDOW_HALF - BLOCK_L, SILL - BLOCK_H, deep - 0.05],
      [x + WINDOW_HALF + BLOCK_L, SILL - BLOCK_H, deep - 0.05],
      [x + WINDOW_HALF + BLOCK_L, SILL + block + BLOCK_H, deep - 0.05],
      [x - WINDOW_HALF - BLOCK_L, SILL + block + BLOCK_H, deep - 0.05],
      SOUTHWARD,
      REVEAL,
    );

    // The glass: brightest high up, where the moon stands.
    const glass = (y: number): Rgb => {
      const high = smoothstep(SILL, APEX, y);
      return [0.05 + 0.13 * high, 0.11 + 0.26 * high, 0.24 + 0.5 * high];
    };
    const pane = (a: Vec, b: Vec, c: Vec) => {
      glowing(a, glass(a[1]));
      glowing(b, glass(b[1]));
      glowing(c, glass(c[1]));
    };
    const LIGHTS = 5;
    for (let i = 0; i < LIGHTS; i++) {
      const y0 = SILL + ((SPRING - SILL) * i) / LIGHTS;
      const y1 = SILL + ((SPRING - SILL) * (i + 1)) / LIGHTS;
      pane([x - WINDOW_HALF, y0, deep], [x + WINDOW_HALF, y0, deep], [x + WINDOW_HALF, y1, deep]);
      pane([x - WINDOW_HALF, y0, deep], [x + WINDOW_HALF, y1, deep], [x - WINDOW_HALF, y1, deep]);
    }
    // The arch: two arcs, each struck from the foot of the other.
    const ARC = 7;
    const arcPoint = (side: number, i: number): Vec => {
      const angle = (i / ARC) * (Math.PI / 3);
      return [x + side * (WINDOW_HALF - WINDOW_HALF * 2 * (1 - Math.cos(angle))), SPRING + WINDOW_HALF * 2 * Math.sin(angle), deep];
    };
    for (const side of [-1, 1]) {
      for (let i = 0; i < ARC; i++) pane([x, SPRING, deep], arcPoint(side, i), arcPoint(side, i + 1));
    }

    // Stone bars across the light: one mullion, and transoms up its height.
    const BAR: Rgb = [0.05, 0.048, 0.046];
    const front = deep + 0.12;
    face([x - 0.09, SILL, front], [x + 0.09, SILL, front], [x + 0.09, APEX - 0.05, front], [x - 0.09, APEX - 0.05, front], SOUTHWARD, BAR);
    for (let y = SILL + 1.55; y < SPRING + 0.2; y += 1.55) {
      face([x - WINDOW_HALF, y - 0.06, front], [x + WINDOW_HALF, y - 0.06, front], [x + WINDOW_HALF, y + 0.06, front], [x - WINDOW_HALF, y + 0.06, front], SOUTHWARD, BAR);
    }
    // A sill, catching the light that falls through.
    box(x - WINDOW_HALF - 0.35, x + WINDOW_HALF + 0.35, SILL - 0.3, SILL, NORTH_WALL - 0.45, NORTH_WALL + 0.3, [0.34, 0.33, 0.33]);
  }

  // ---- Columns, each carrying a brazier on the side toward the table ------------

  const SHAFT: Rgb = [0.26, 0.235, 0.215];
  const IRON: Rgb = [0.08, 0.07, 0.065];
  const shaftLevels = [1.25, 2.0, 2.8, 3.8, 5.0, 6.6, 8.6, 11.2, WALL_TOP - HALL_FLOOR].map((y) => HALL_FLOOR + y);
  for (const side of [-1, 1]) {
    for (const z of STATIONS) {
      const x = side * AISLE;
      box(x - 1.12, x + 1.12, HALL_FLOOR, HALL_FLOOR + 0.8, z - 1.12, z + 1.12, toned(SHAFT, 0.06));
      box(x - 0.96, x + 0.96, HALL_FLOOR + 0.8, HALL_FLOOR + 1.1, z - 0.96, z + 0.96, toned(SHAFT, 0.06));
      prism(x, z, [HALL_FLOOR + 1.1, HALL_FLOOR + 1.25], 0.92, 12, [BRASS[0] * 0.8, BRASS[1] * 0.8, BRASS[2] * 0.8], true);
      prism(x, z, shaftLevels, 0.82, 12, toned(SHAFT, 0.05));

      // The brazier: an iron arm out from the shaft, a basket on the end of it, coals in the basket.
      const inward = -side;
      const bx = x + inward * 1.42;
      const by = HALL_FLOOR + 3.6;
      box(Math.min(x + inward * 0.78, bx), Math.max(x + inward * 0.78, bx), by - 0.06, by + 0.02, z - 0.05, z + 0.05, IRON);
      prism(bx, z, [by, by + 0.36], [0.17, 0.4], 8, IRON);
      prism(bx, z, [by + 0.3, by + 0.33], [0.36, 0.36], 8, [1.6, 0.5, 0.12], true);
    }
  }

  return { position: new Float32Array(position), warm: new Float32Array(warm), cold: new Float32Array(cold) };
}

// ---- The great wheels ----------------------------------------------------------

/** Tooth size of the floor train: far coarser than anything on the table. */
const TRAIN = 0.36;

interface GreatWheel {
  spec: GearSpec;
  at: readonly [number, number];
  spokes: number;
  /** Turns a second, for a wheel that drives. */
  speed?: number;
  drivenBy?: { wheel: number; bearing: number };
}

function driven(driverIndex: number, driver: GreatWheel, teeth: number, bearingDegrees: number, spokes: number): GreatWheel {
  const spec: GearSpec = { teeth, module: TRAIN };
  const bearing = (bearingDegrees * Math.PI) / 180;
  const reach = centreDistance(driver.spec, spec);
  return {
    spec,
    at: [driver.at[0] + Math.cos(bearing) * reach, driver.at[1] + Math.sin(bearing) * reach],
    spokes,
    drivenBy: { wheel: driverIndex, bearing },
  };
}

const westWheel: GreatWheel = { spec: { teeth: 22, module: TRAIN }, at: [-13.75, -7.4], spokes: 6, speed: 0.012 };
const westSecond = driven(0, westWheel, 13, 84, 5);
const eastWheel: GreatWheel = { spec: { teeth: 19, module: TRAIN }, at: [13.1, 5.6], spokes: 6, speed: -0.015 };
export const GREAT_WHEELS: readonly GreatWheel[] = [
  westWheel,
  westSecond,
  driven(1, westSecond, 9, 62, 4),
  eastWheel,
  driven(3, eastWheel, 12, -97, 5),
];

export function createHall(materials: Materials): Part {
  const group = new THREE.Group();
  group.name = 'hall';

  const shell = buildHallShell();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(shell.position, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(shell.warm, 3));
  geometry.setAttribute('moonlit', new THREE.BufferAttribute(shell.cold, 3));

  // Firelight and moonlight are each a painted layer; the picture is their sum.
  const firelight = uniform(0);
  const moonlight = uniform(0.4);
  const stone = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  stone.colorNode = attribute('color', 'vec3').mul(firelight).add(attribute('moonlit', 'vec3').mul(moonlight));
  const stonework = new THREE.Mesh(geometry, stone);
  stonework.name = 'stonework';
  group.add(stonework);

  // The braziers' flames: one mesh, flickering together.
  // Each fire is three tongues, white-hot at the root and deep orange at the
  // tip. (A flame of one bright colour tone-maps to a pale blob; the eye
  // reads fire from the run of colour up it.)
  const blaze = uniform(0);
  const flameMaterial = new THREE.MeshBasicNodeMaterial();
  flameMaterial.colorNode = attribute('color', 'vec3').mul(blaze);
  const tongue = (x: number, y: number, z: number, radius: number, height: number, leanX: number, leanZ: number) => {
    const shape = new THREE.SphereGeometry(radius, 8, 7);
    const at = shape.getAttribute('position');
    const colours = new Float32Array(at.count * 3);
    for (let i = 0; i < at.count; i++) {
      // 0 at the root, 1 at the tip.
      const up = Math.min(1, Math.max(0, (at.getY(i) / radius + 1) / 2));
      const taper = 1 - 0.88 * up ** 1.6;
      const rise = up * height;
      at.setXYZ(i, x + at.getX(i) * taper + leanX * rise * up, y + rise, z + at.getZ(i) * taper + leanZ * rise * up);
      const hot = 1 - smoothstep(0.05, 0.6, up);
      colours[i * 3] = 1.25 + 2.4 * hot;
      colours[i * 3 + 1] = 0.3 + 1.5 * hot;
      colours[i * 3 + 2] = 0.03 + 0.42 * hot;
    }
    shape.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    return shape;
  };
  const flameShapes = brazierFires().flatMap(([x, y, z], i) => {
    const turn = i * 2.4;
    return [
      tongue(x, y - 0.02, z, 0.2, 0.62 + (i % 3) * 0.07, 0, 0),
      tongue(x + Math.cos(turn) * 0.13, y - 0.02, z + Math.sin(turn) * 0.13, 0.13, 0.4, Math.cos(turn) * 0.22, Math.sin(turn) * 0.22),
      tongue(x - Math.cos(turn) * 0.12, y - 0.02, z - Math.sin(turn) * 0.12, 0.12, 0.34, -Math.cos(turn) * 0.2, -Math.sin(turn) * 0.2),
    ];
  });
  const flames = new THREE.Mesh(mergeGeometries(flameShapes, false) ?? flameShapes[0], flameMaterial);
  flames.name = 'brazier flames';
  for (const shape of flameShapes) shape.dispose();
  group.add(flames);

  // The train that drives the table: bronze wheels lying in the floor.
  // They are old iron-dark bronze, well out of the lamp's pool: the same metal as the wheels under the sea, unpolished.
  const iron = materials.bronze.clone();
  iron.color.set(0x35230f);
  iron.envMapIntensity = 0.55;
  const THICKNESS = 0.3;
  const wheels = GREAT_WHEELS.map((wheel) => {
    const { rootRadius } = gearDims(wheel.spec);
    const hub = new THREE.CylinderGeometry(rootRadius * 0.2, rootRadius * 0.24, 0.26, 16).toNonIndexed();
    hub.translate(0, 0.1, 0);
    const shape = mergeGeometries([gearGeometry(wheel.spec, { thickness: THICKNESS, spokes: wheel.spokes }), hub], false);
    hub.dispose();
    const mesh = new THREE.Mesh(shape ?? hub, iron);
    mesh.position.set(wheel.at[0], HALL_FLOOR + THICKNESS + 0.07, wheel.at[1]);
    group.add(mesh);
    return mesh;
  });
  const angles = new Float64Array(GREAT_WHEELS.length);

  return {
    object: group,
    pose(time) {
      // The hall waits on the lamp like everything else; only the moon is there before it.
      const lit = easeOutCubic(span(time, INTRO.lamp.start, INTRO.lamp.duration));
      const breath = 1 + Math.sin(time * 1.7) * 0.02 + Math.sin(time * 4.3 + 1) * 0.012;
      firelight.value = lit * breath;
      moonlight.value = 0.4 + 0.6 * lit;

      const waver = 1 + Math.sin(time * 12.1) * 0.06 + Math.sin(time * 29.3) * 0.045 + Math.sin(time * 5.9) * 0.05;
      flames.visible = lit > 0.02;
      blaze.value = lit * waver;

      // The wheels never stop: whatever else is still, the realm is being driven.
      GREAT_WHEELS.forEach((wheel, i) => {
        if (wheel.drivenBy) {
          const driver = GREAT_WHEELS[wheel.drivenBy.wheel] as GreatWheel;
          angles[i] = drivenAngle(driver.spec, angles[wheel.drivenBy.wheel] as number, wheel.spec, wheel.drivenBy.bearing);
        } else {
          angles[i] = time * (wheel.speed ?? 0) * Math.PI * 2;
        }
        setGearAngle(wheels[i] as THREE.Mesh, angles[i] as number);
      });
    },
    dispose() {
      geometry.dispose();
      stone.dispose();
      flames.geometry.dispose();
      flameMaterial.dispose();
      iron.dispose();
      for (const wheel of wheels) wheel.geometry.dispose();
    },
  };
}
