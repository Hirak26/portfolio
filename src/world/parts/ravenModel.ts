// The raven's body, feather by feather. Nothing here is a box or a ball: the
// body, head and beak are skins drawn over a row of cross-sections, and over
// them lie some six hundred separate feathers, each a small ridged plate of
// blued steel laid on the surface beneath it and lapping the one behind, as
// real plumage does. The wings exist twice: folded, as a shield of flight
// feathers lying along the flank, and spread, as an arm and a hand that the
// raven's pose can bend at the wrist.
//
// Drawn one unit long, facing +z, standing on y = 0. Each part is returned
// about its own joint (see JOINTS), ready to be hung on the skeleton.

import * as THREE from 'three/webgpu';
import { SURFACE, fuse, made, paint } from '../kit/geometry';
import { lerp, smoothstep } from '../math/ease';
import { mulberry32 } from '../math/rng';

/** Where the parts hinge, in the model's own space. `wrist` is measured from the shoulder; x is given for the +x side. */
export const JOINTS = {
  hip: new THREE.Vector3(0, 0.19, -0.045),
  neck: new THREE.Vector3(0, 0.47, 0.265),
  rump: new THREE.Vector3(0, 0.27, -0.275),
  key: new THREE.Vector3(0, 0.437, 0.06),
  shoulder: new THREE.Vector3(0.132, 0.405, 0.13),
  wrist: new THREE.Vector3(0.36, 0, 0.045),
  /** How much larger than drawn the spread wing is hung: the wrist stands this many times further out. */
  span: 1.14,
  /** The bend of the folded wing: the point it is furled toward as the wings open. */
  bend: new THREE.Vector3(0.15, 0.36, 0.18),
} as const;

export interface RavenModel {
  body: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  legs: THREE.BufferGeometry;
  key: THREE.BufferGeometry;
  wings: { side: 1 | -1; folded: THREE.BufferGeometry; arm: THREE.BufferGeometry; hand: THREE.BufferGeometry }[];
}

// ---- Colours ----------------------------------------------------------------

const hue = (hex: number) => new THREE.Color(hex);
/** Blued steel, as it is on the open face of a feather, and the darker metal of the body beneath them. */
const STEEL = hue(0x364362);
const UNDER = hue(0x1c2231);
/** The violet that blued steel (and a raven) shows where the light glances off it. */
const VIOLET = hue(0x4c4380);
const BRASS = hue(0xdcb469);
const BRASS_DEEP = hue(0x9c7838);
const HORN = hue(0x2a2f3f);
const EMBER = 0xff5a26;

// ---- Surfaces ---------------------------------------------------------------

/** A point on a surface, and the way out of it there. */
interface Spot {
  p: THREE.Vector3;
  n: THREE.Vector3;
}
type Surface = (u: number, v: number) => Spot;

/** One upright cross-section of a body: where it is along the bird, its top and bottom, and half its width. */
interface Slice {
  z: number;
  top: number;
  bottom: number;
  half: number;
}

const BODY: Slice[] = [
  { z: -0.345, top: 0.268, bottom: 0.236, half: 0.028 },
  { z: -0.28, top: 0.305, bottom: 0.198, half: 0.078 },
  { z: -0.18, top: 0.368, bottom: 0.152, half: 0.128 },
  { z: -0.06, top: 0.412, bottom: 0.124, half: 0.16 },
  { z: 0.05, top: 0.436, bottom: 0.122, half: 0.168 },
  { z: 0.14, top: 0.452, bottom: 0.15, half: 0.154 },
  { z: 0.21, top: 0.474, bottom: 0.218, half: 0.124 },
  { z: 0.265, top: 0.502, bottom: 0.302, half: 0.097 },
  { z: 0.305, top: 0.518, bottom: 0.365, half: 0.078 },
];

const HEAD: Slice[] = [
  { z: 0.222, top: 0.505, bottom: 0.445, half: 0.035 },
  { z: 0.25, top: 0.556, bottom: 0.402, half: 0.08 },
  { z: 0.3, top: 0.592, bottom: 0.386, half: 0.098 },
  { z: 0.35, top: 0.602, bottom: 0.39, half: 0.1 },
  { z: 0.4, top: 0.588, bottom: 0.404, half: 0.089 },
  { z: 0.44, top: 0.56, bottom: 0.424, half: 0.068 },
  { z: 0.472, top: 0.532, bottom: 0.44, half: 0.047 },
];

/** A smooth curve through evenly spaced values (Catmull and Rom's), read `t` of the way along. */
function through(values: readonly number[], t: number): number {
  const last = values.length - 1;
  const at = Math.min(last, Math.max(0, t * last));
  const i = Math.min(last - 1, Math.floor(at));
  const f = at - i;
  const p0 = values[Math.max(0, i - 1)] as number;
  const p1 = values[i] as number;
  const p2 = values[i + 1] as number;
  const p3 = values[Math.min(last, i + 2)] as number;
  return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f);
}

/** A skin over a row of slices: where it is `u` of the way along and `theta` round from the top. */
function barrel(slices: Slice[]) {
  const column = (pick: (slice: Slice) => number) => slices.map(pick);
  const zs = column((slice) => slice.z);
  const tops = column((slice) => slice.top);
  const bottoms = column((slice) => slice.bottom);
  const halves = column((slice) => slice.half);

  const sliceAt = (u: number): Slice => ({ z: through(zs, u), top: through(tops, u), bottom: through(bottoms, u), half: Math.max(0.0005, through(halves, u)) });
  const onSlice = (slice: Slice, theta: number, out = new THREE.Vector3()) => {
    const middle = (slice.top + slice.bottom) / 2;
    const reach = (slice.top - slice.bottom) / 2;
    return out.set(slice.half * Math.sin(theta), middle + reach * Math.cos(theta), slice.z);
  };
  const point = (u: number, theta: number, out?: THREE.Vector3) => onSlice(sliceAt(u), theta, out);

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const surface: Surface = (u, theta) => {
    const p = point(u, theta);
    // (At either end the slope is taken from just inside it, where there still is one.)
    const inside = Math.min(0.994, Math.max(0.006, u));
    const alongU = point(inside + 0.004, theta, a).sub(point(inside - 0.004, theta, b)).clone();
    const round = point(inside, theta + 0.02, a).sub(point(inside, theta - 0.02, b));
    return { p, n: alongU.cross(round).normalize() };
  };

  /** How far along the slice at a given z lies (z only ever grows along the bird). */
  const uOf = (z: number) => {
    let low = 0;
    let high = 1;
    for (let i = 0; i < 26; i++) {
      const mid = (low + high) / 2;
      if (through(zs, mid) < z) low = mid;
      else high = mid;
    }
    return (low + high) / 2;
  };

  /** The skin itself, closed at both ends, smooth all the way round. */
  const skin = (rings: number, sides: number, colour: (u: number, theta: number) => THREE.Color): THREE.BufferGeometry => {
    const positions: number[] = [];
    const colours: number[] = [];
    const indices: number[] = [];
    for (let ring = 0; ring <= rings; ring++) {
      const u = ring / rings;
      for (let side = 0; side < sides; side++) {
        const theta = (side / sides) * Math.PI * 2;
        const p = point(u, theta);
        positions.push(p.x, p.y, p.z);
        const c = colour(u, theta);
        colours.push(c.r, c.g, c.b);
      }
    }
    for (let ring = 0; ring < rings; ring++) {
      for (let side = 0; side < sides; side++) {
        const next = (side + 1) % sides;
        const i = ring * sides + side;
        const j = ring * sides + next;
        indices.push(i, j, i + sides, j, j + sides, i + sides);
      }
    }
    // A point closing each end.
    for (const end of [0, rings]) {
      const slice = sliceAt(end / rings);
      const centre = positions.length / 3;
      positions.push(0, (slice.top + slice.bottom) / 2, slice.z + (end === 0 ? -0.004 : 0.004));
      const c = colour(end / rings, 0);
      colours.push(c.r, c.g, c.b);
      for (let side = 0; side < sides; side++) {
        const i = end * sides + side;
        const j = end * sides + ((side + 1) % sides);
        if (end === 0) indices.push(centre, j, i);
        else indices.push(centre, i, j);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  };

  return { sliceAt, point, surface, uOf, skin };
}

// ---- Feathers ---------------------------------------------------------------

/** A heap of triangles, each corner with its own colour and its own normal. */
class Plates {
  private readonly positions: number[] = [];
  private readonly colours: number[] = [];
  private readonly normals: number[] = [];

  triangle(corners: readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3], colours: readonly [THREE.Color, THREE.Color, THREE.Color], normals: readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3]): void {
    for (let i = 0; i < 3; i++) {
      const p = corners[i] as THREE.Vector3;
      const c = colours[i] as THREE.Color;
      const n = normals[i] as THREE.Vector3;
      this.positions.push(p.x, p.y, p.z);
      this.colours.push(c.r, c.g, c.b);
      this.normals.push(n.x, n.y, n.z);
    }
  }

  get count(): number {
    return this.positions.length / 9;
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colours, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    return geometry;
  }
}

type Cut = 'scale' | 'point' | 'blade' | 'finger';

/** How wide a feather is `t` of the way from root to tip, as a share of its widest. */
function outline(cut: Cut, t: number): number {
  const round = (from: number) => (t < from ? 1 : Math.sqrt(Math.max(0, 1 - ((t - from) / (1 - from)) ** 2)));
  switch (cut) {
    case 'scale':
      return Math.min(0.5 + 1.3 * t, 1) * round(0.5);
    case 'point':
      return Math.min(0.4 + 1.6 * t, 1) * (1 - Math.max(0, (t - 0.4) / 0.6) ** 1.6);
    case 'blade':
      return Math.min(0.4 + 2.4 * t, 1) * round(0.8);
    case 'finger':
      return Math.min(0.4 + 2.4 * t, 1) * lerp(1, 0.58, smoothstep(0.38, 0.66, t)) * round(0.88);
  }
}

interface Feather {
  /** Root and tip, in the parameters of the surface it lies on. */
  from: [number, number];
  to: [number, number];
  /** Half its width at the widest. */
  width: number;
  /** How far it stands off the surface at the root and at the tip. */
  lift: [number, number];
  cut: Cut;
  /** How many lengths it is drawn in: more for a long feather on a curved surface. */
  steps?: number;
  colour: THREE.Color;
}

const scratch = { along: new THREE.Vector3(), across: new THREE.Vector3() };
/** How steeply a feather's two vanes fall away from its shaft. */
const RIDGE = 0.16;

/**
 * Lay one feather on a surface: two vanes meeting at a raised shaft, darker
 * at the root where its neighbour laps it. Each vane is shaded as one smooth
 * sheet, so a feather reads as a feather and not as the triangles it is made of.
 */
function feather(into: Plates, surface: Surface, spec: Feather): void {
  const steps = spec.steps ?? 3;
  const centres: THREE.Vector3[] = [];
  const outs: THREE.Vector3[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const { p, n } = surface(lerp(spec.from[0], spec.to[0], t), lerp(spec.from[1], spec.to[1], t));
    centres.push(p.addScaledVector(n, lerp(spec.lift[0], spec.lift[1], t)));
    outs.push(n);
  }
  const shaftColour = spec.colour.clone().multiplyScalar(1.3);
  const rows: { left: THREE.Vector3; right: THREE.Vector3; shaft: THREE.Vector3; leftward: THREE.Vector3; rightward: THREE.Vector3; edge: THREE.Color; spine: THREE.Color }[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const centre = centres[i] as THREE.Vector3;
    const n = outs[i] as THREE.Vector3;
    scratch.along.subVectors(centres[Math.min(steps, i + 1)] as THREE.Vector3, centres[Math.max(0, i - 1)] as THREE.Vector3).normalize();
    scratch.across.crossVectors(n, scratch.along).normalize();
    const half = spec.width * outline(spec.cut, t);
    // Dark where the feather before it lies over the root; a bright rim toward the tip.
    const shade = lerp(0.4, 1, smoothstep(0, 0.45, t));
    rows.push({
      left: centre.clone().addScaledVector(scratch.across, -half),
      right: centre.clone().addScaledVector(scratch.across, half),
      shaft: centre.clone().addScaledVector(n, half * RIDGE),
      leftward: n.clone().addScaledVector(scratch.across, -RIDGE).normalize(),
      rightward: n.clone().addScaledVector(scratch.across, RIDGE).normalize(),
      edge: spec.colour.clone().multiplyScalar(shade * (0.8 + 0.45 * t * t)),
      spine: shaftColour.clone().multiplyScalar(shade),
    });
  }
  for (let i = 0; i < steps; i++) {
    const a = rows[i] as (typeof rows)[number];
    const b = rows[i + 1] as (typeof rows)[number];
    into.triangle([a.shaft, a.left, b.left], [a.spine, a.edge, b.edge], [a.leftward, a.leftward, b.leftward]);
    into.triangle([a.shaft, b.right, a.right], [a.spine, b.edge, a.edge], [a.rightward, b.rightward, a.rightward]);
    if (i + 1 < steps) {
      // (At the tip the vanes close to a point, and these two faces would have no area.)
      into.triangle([a.shaft, b.left, b.shaft], [a.spine, b.edge, b.spine], [a.leftward, b.leftward, b.leftward]);
      into.triangle([a.shaft, b.shaft, b.right], [a.spine, b.spine, b.edge], [a.rightward, b.rightward, b.rightward]);
    }
  }
}

/** A tone for one feather: steel, a little lighter or darker than its neighbours, now and then turned toward violet. */
function tone(rng: () => number, bright = 1): THREE.Color {
  const colour = STEEL.clone().lerp(VIOLET, rng() < 0.2 ? 0.25 + rng() * 0.4 : rng() * 0.1);
  return colour.multiplyScalar((0.86 + rng() * 0.28) * bright);
}

// ---- Turned and drawn parts -------------------------------------------------

/** A round rod drawn through a row of points, of a given radius at each; closed into a ring if asked. */
function rod(points: THREE.Vector3[], radii: number[], sides: number, colour: THREE.Color | ((i: number) => THREE.Color), closed = false): THREE.BufferGeometry {
  const positions: number[] = [];
  const colours: number[] = [];
  const indices: number[] = [];
  const count = points.length;
  const tangent = new THREE.Vector3();
  const side = new THREE.Vector3();
  const up = new THREE.Vector3();
  const previous = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const before = points[closed ? (i - 1 + count) % count : Math.max(0, i - 1)] as THREE.Vector3;
    const after = points[closed ? (i + 1) % count : Math.min(count - 1, i + 1)] as THREE.Vector3;
    tangent.subVectors(after, before).normalize();
    // Carry the frame along the rod, so that it does not twist from one ring to the next.
    if (i === 0) {
      side.set(1, 0, 0).cross(tangent);
      if (side.lengthSq() < 0.01) side.set(0, 0, 1).cross(tangent);
    } else {
      side.copy(previous).addScaledVector(tangent, -previous.dot(tangent));
    }
    side.normalize();
    previous.copy(side);
    up.crossVectors(tangent, side);
    const centre = points[i] as THREE.Vector3;
    const radius = radii[Math.min(radii.length - 1, i)] as number;
    const c = typeof colour === 'function' ? colour(i) : colour;
    for (let k = 0; k < sides; k++) {
      const angle = (k / sides) * Math.PI * 2;
      positions.push(
        centre.x + (side.x * Math.cos(angle) + up.x * Math.sin(angle)) * radius,
        centre.y + (side.y * Math.cos(angle) + up.y * Math.sin(angle)) * radius,
        centre.z + (side.z * Math.cos(angle) + up.z * Math.sin(angle)) * radius,
      );
      colours.push(c.r, c.g, c.b);
    }
  }
  const spans = closed ? count : count - 1;
  for (let i = 0; i < spans; i++) {
    const next = (i + 1) % count;
    for (let k = 0; k < sides; k++) {
      const l = (k + 1) % sides;
      indices.push(i * sides + k, next * sides + k, i * sides + l, i * sides + l, next * sides + k, next * sides + l);
    }
  }
  if (!closed) {
    for (const end of [0, count - 1]) {
      const centre = points[end] as THREE.Vector3;
      const at = positions.length / 3;
      positions.push(centre.x, centre.y, centre.z);
      const c = typeof colour === 'function' ? colour(end) : colour;
      colours.push(c.r, c.g, c.b);
      for (let k = 0; k < sides; k++) {
        const l = (k + 1) % sides;
        if (end === 0) indices.push(at, end * sides + l, end * sides + k);
        else indices.push(at, end * sides + k, end * sides + l);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Turn a geometry made about +z so that it faces along `normal`, and set it at `at`. */
function seated<T extends THREE.BufferGeometry>(geometry: T, at: THREE.Vector3, normal: THREE.Vector3): T {
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal));
  geometry.translate(at.x, at.y, at.z);
  return geometry;
}

const colourOf = (colour: THREE.Color) => `#${colour.getHexString()}`;

// ---- The parts --------------------------------------------------------------

const body = barrel(BODY);
const head = barrel(HEAD);
const BODY_LENGTH = (BODY[BODY.length - 1] as Slice).z - (BODY[0] as Slice).z;
const HEAD_LENGTH = (HEAD[HEAD.length - 1] as Slice).z - (HEAD[0] as Slice).z;

function bodyGeometry(): THREE.BufferGeometry {
  const rng = mulberry32(11);
  const parts: THREE.BufferGeometry[] = [body.skin(26, 20, () => UNDER)];
  const plates = new Plates();

  // Contour feathers, row behind row from the neck to the rump, each row set half a feather off the last.
  let row = 0;
  for (let u = 0.985; u > 0.05; ) {
    const slice = body.sliceAt(u);
    const neck = smoothstep(0.7, 0.9, u);
    const rump = 1 - smoothstep(0.08, 0.3, u);
    const width = lerp(0.034, 0.019, neck) * lerp(1, 0.85, rump);
    const length = lerp(0.098, 0.056, neck) + rump * 0.03;
    const girth = Math.PI * (slice.half + (slice.top - slice.bottom) / 2);
    const count = Math.max(6, Math.round(girth / (width * 1.5)));
    for (let k = 0; k < count; k++) {
      const theta = ((k + (row % 2) * 0.5) / count) * Math.PI * 2;
      // The throat's hackles: longer, pointed, and standing out from the neck.
      const throat = neck * Math.max(0, -Math.cos(theta)) ** 2;
      feather(plates, body.surface, {
        from: [u, theta],
        to: [Math.max(0.004, u - (length * (1 + throat * 0.5)) / BODY_LENGTH), theta + (rng() - 0.5) * 0.05],
        width: width * (1 - throat * 0.25),
        lift: [0.002, 0.0075 + throat * 0.014 + rng() * 0.002],
        cut: throat > 0.25 ? 'point' : 'scale',
        steps: 3,
        colour: tone(rng, lerp(1, 0.84, Math.max(0, -Math.cos(theta)))),
      });
    }
    u -= (length * 0.52) / BODY_LENGTH;
    row++;
  }
  parts.push(plates.build());

  // A brass gorget where the neck leaves the breast, fitted to the body it sits on.
  const ring: THREE.Vector3[] = [];
  for (let k = 0; k < 28; k++) {
    const theta = (k / 28) * Math.PI * 2;
    let low = 0.5;
    let high = 0.99;
    for (let i = 0; i < 22; i++) {
      const mid = (low + high) / 2;
      const p = body.point(mid, theta);
      if (p.z + 0.46 * (p.y - 0.385) < 0.236) low = mid;
      else high = mid;
    }
    const { p, n } = body.surface((low + high) / 2, theta);
    ring.push(p.addScaledVector(n, 0.012));
  }
  parts.push(rod(ring, [0.0105], 7, BRASS, true));

  const geometry = fuse(parts);
  geometry.translate(-JOINTS.hip.x, -JOINTS.hip.y, -JOINTS.hip.z);
  return geometry;
}

/** The beak's upper half: `t` from base to tip, `phi` across the ridge from one side to the other. */
const BEAK = { z: 0.456, length: 0.25 };
const gape = (t: number) => 0.481 - 0.012 * t;
function upperBeak(t: number, phi: number): THREE.Vector3 {
  // (Behind the base, where the bristles are rooted, it simply carries on as it began.)
  const s = Math.min(1, Math.max(0, t));
  const hook = 0.017 * smoothstep(0.7, 1, s);
  const half = 0.05 * Math.max(0, 1 - s ** 1.7) ** 0.85;
  const height = 0.06 * (1 - s ** 2.3) + hook * (1 - s);
  return new THREE.Vector3(half * Math.sin(phi), gape(s) - hook + height * Math.cos(phi), BEAK.z + BEAK.length * t);
}
function lowerBeak(t: number, phi: number): THREE.Vector3 {
  const s = Math.min(1, Math.max(0, t));
  const half = 0.045 * Math.max(0, 1 - s ** 1.5) ** 0.9;
  const depth = 0.038 * (1 - s ** 1.5);
  return new THREE.Vector3(half * Math.sin(phi), gape(s * 0.86) - 0.0045 - depth * Math.cos(phi), BEAK.z + BEAK.length * 0.86 * t);
}

/** Skin one half of the beak, and close its flat inner face. */
function mandible(at: (t: number, phi: number) => THREE.Vector3, flip: boolean): THREE.BufferGeometry {
  const rings = 14;
  const across = 8;
  const positions: number[] = [];
  const colours: number[] = [];
  const indices: number[] = [];
  for (let ring = 0; ring <= rings; ring++) {
    const t = ring / rings;
    const colour = BRASS.clone().lerp(BRASS_DEEP, 0.55 * (1 - smoothstep(0, 0.25, t)) + 0.5 * smoothstep(0.75, 1, t));
    for (let k = 0; k <= across; k++) {
      const p = at(t, (k / across - 0.5) * Math.PI);
      positions.push(p.x, p.y, p.z);
      colours.push(colour.r, colour.g, colour.b);
    }
  }
  const wide = across + 1;
  for (let ring = 0; ring < rings; ring++) {
    for (let k = 0; k < across; k++) {
      const i = ring * wide + k;
      const quad = flip ? [i, i + wide, i + 1, i + 1, i + wide, i + wide + 1] : [i, i + 1, i + wide, i + 1, i + wide + 1, i + wide];
      indices.push(...quad);
    }
    // The inner face, from one edge straight across to the other.
    const a = ring * wide;
    const b = ring * wide + across;
    const inner = flip ? [a, b, a + wide, b, b + wide, a + wide] : [a, a + wide, b, b, a + wide, b + wide];
    indices.push(...inner);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  // At the very tip the skin closes to a point, and a corner there may belong
  // to no face with any area: give it the normal of the corner beside it.
  const normals = geometry.getAttribute('normal');
  for (let i = 1; i < normals.count; i++) {
    if (Math.hypot(normals.getX(i), normals.getY(i), normals.getZ(i)) < 0.5) normals.setXYZ(i, normals.getX(i - 1), normals.getY(i - 1), normals.getZ(i - 1));
  }
  return geometry;
}

/** Where the three eyes are set: one either side, and the third on the brow between them. */
const EYES: [u: number, theta: number][] = [
  [0.62, 1.07],
  [0.62, -1.07],
  [0.79, 0],
];

function headGeometry(): THREE.BufferGeometry {
  const rng = mulberry32(23);
  const parts: THREE.BufferGeometry[] = [head.skin(16, 18, () => UNDER)];
  const plates = new Plates();
  const eyes = EYES.map(([u, theta]) => head.surface(u, theta));

  // Small close feathers over the skull, parted round the eyes.
  let row = 0;
  for (let u = 0.97; u > 0.03; u -= 0.082) {
    const slice = head.sliceAt(u);
    const width = 0.016;
    const girth = Math.PI * (slice.half + (slice.top - slice.bottom) / 2);
    const count = Math.max(5, Math.round(girth / (width * 1.5)));
    const reach = Math.min(u - 0.004, 0.04 / HEAD_LENGTH);
    for (let k = 0; k < count; k++) {
      const theta = ((k + (row % 2) * 0.5) / count) * Math.PI * 2;
      const root = head.point(u, theta);
      const tip = head.point(u - reach, theta);
      if (eyes.some((eye) => eye.p.distanceTo(root) < 0.027 || eye.p.distanceTo(tip) < 0.024)) continue;
      feather(plates, head.surface, {
        from: [u, theta],
        to: [u - reach, theta],
        width,
        lift: [0.0015, 0.006],
        cut: 'scale',
        steps: 2,
        colour: tone(rng, lerp(1.05, 0.86, Math.max(0, -Math.cos(theta)))),
      });
    }
    row++;
  }

  // The nape: longer feathers that hang back from the skull over the neck, and hide where the head turns on it.
  for (let k = 0; k < 16; k++) {
    const theta = ((k + 0.5) / 16) * Math.PI * 2;
    const out = new THREE.Vector3(Math.sin(theta), Math.cos(theta), 0);
    const root = head.point(0.27, theta);
    const tip = root.clone().add(new THREE.Vector3(0, -0.024, -0.1)).addScaledVector(out, -0.004);
    const hanging: Surface = (t) => ({
      p: root.clone().lerp(tip, t).addScaledVector(out, 0.012 * Math.sin(Math.PI * t)),
      n: out.clone().setZ(-0.25).normalize(),
    });
    feather(plates, hanging, { from: [0, 0], to: [1, 0], width: 0.021, lift: [0.004, 0.004], cut: 'point', steps: 3, colour: tone(rng, lerp(1, 0.84, Math.max(0, -Math.cos(theta)))) });
  }

  // The bristles that lie forward over the base of a raven's beak.
  const culmen: Surface = (t, phi) => {
    const p = upperBeak(t, phi);
    const forward = upperBeak(t + 0.02, phi).sub(upperBeak(t - 0.02, phi));
    return { p, n: forward.cross(upperBeak(t, phi + 0.05).sub(upperBeak(t, phi - 0.05))).normalize() };
  };
  for (const phi of [-1.15, -0.72, -0.34, 0, 0.34, 0.72, 1.15]) {
    feather(plates, culmen, {
      from: [-0.04, phi],
      to: [0.4 - Math.abs(phi) * 0.1, phi * 0.82],
      width: 0.0125,
      lift: [0.004, 0.0055],
      cut: 'point',
      steps: 3,
      colour: tone(rng, 0.95),
    });
  }
  parts.push(plates.build());

  parts.push(mandible(upperBeak, false), mandible(lowerBeak, true));

  // Each eye a bead of ember glass in a brass bezel.
  for (const eye of eyes) {
    parts.push(paint(seated(new THREE.TorusGeometry(0.0205, 0.0068, 6, 16), eye.p.clone().addScaledVector(eye.n, 0.003), eye.n), colourOf(BRASS)));
    const bead = new THREE.SphereGeometry(0.0172, 12, 8);
    bead.scale(1, 1, 0.62);
    parts.push(made(paint(seated(bead, eye.p.clone().addScaledVector(eye.n, 0.004), eye.n), EMBER), SURFACE.lit));
  }

  const geometry = fuse(parts);
  geometry.translate(-JOINTS.neck.x, -JOINTS.neck.y, -JOINTS.neck.z);
  return geometry;
}

function tailGeometry(): THREE.BufferGeometry {
  const rng = mulberry32(37);
  const plates = new Plates();
  // Twelve feathers in a wedge: the middle pair longest and uppermost, each pair outward a little shorter and lower.
  for (let k = 0; k < 12; k++) {
    const out = (k - 5.5) / 5.5;
    const angle = out * 0.3;
    const length = lerp(0.47, 0.37, Math.abs(out) ** 1.4);
    const layer = (1 - Math.abs(out)) * 0.012;
    const fan: Surface = (t) => ({
      p: new THREE.Vector3(Math.sin(angle) * (0.02 + length * t), layer - 0.05 * t * t - Math.abs(out) * 0.012 * t, -Math.cos(angle) * length * t),
      n: new THREE.Vector3(Math.sin(angle) * 0.12, 1, 0.1 * t).normalize(),
    });
    feather(plates, fan, { from: [0, 0], to: [1, 0], width: 0.044, lift: [0, 0], cut: 'blade', steps: 5, colour: tone(rng, 0.95) });
  }
  return fuse([plates.build()]);
}

function legsGeometry(): THREE.BufferGeometry {
  const rng = mulberry32(41);
  const parts: THREE.BufferGeometry[] = [];
  const plates = new Plates();
  for (const side of [1, -1] as const) {
    const x = side * 0.064;
    const knee = new THREE.Vector3(x, 0.135, -0.062);
    const ankle = new THREE.Vector3(x + side * 0.003, 0.02, -0.012);

    // The shank, ringed like the scutes of a bird's leg.
    const shank: THREE.Vector3[] = [];
    const girths: number[] = [];
    for (let i = 0; i <= 10; i++) {
      shank.push(knee.clone().lerp(ankle, i / 10));
      girths.push(lerp(0.0165, 0.0125, i / 10) * (i % 2 === 0 ? 1 : 0.86));
    }
    parts.push(rod(shank, girths, 8, BRASS));

    // Three toes forward and one back, each arched over its knuckle and ending in a claw.
    for (const [bearing, reach] of [
      [side * 0.5, 0.092],
      [side * 0.03, 0.108],
      [side * -0.42, 0.09],
      [Math.PI + side * 0.12, 0.066],
    ] as const) {
      const toward = new THREE.Vector3(Math.sin(bearing), 0, Math.cos(bearing));
      const along = (far: number, height: number) => ankle.clone().addScaledVector(toward, reach * far).setY(height);
      parts.push(rod([along(0, 0.02), along(0.3, 0.023), along(0.62, 0.016), along(0.82, 0.0105)], [0.0125, 0.0115, 0.0098, 0.008], 7, (i) => (i === 3 ? BRASS_DEEP : BRASS)));
      parts.push(rod([along(0.8, 0.0115), along(0.93, 0.0105), along(1.04, 0.0035)], [0.0072, 0.0052, 0.0006], 6, HORN));
    }

    // The thigh's feathers, hanging over the top of the shank like breeches.
    const top = new THREE.Vector3(x - side * 0.004, 0.225, -0.05);
    const thigh: Surface = (t, angle) => {
      const centre = top.clone().lerp(knee, t).setY(lerp(top.y, knee.y - 0.012, t));
      const radius = lerp(0.052, 0.021, t ** 0.8);
      const n = new THREE.Vector3(Math.sin(angle), 0.25, Math.cos(angle)).normalize();
      return { p: centre.addScaledVector(n, radius), n };
    };
    for (let k = 0; k < 9; k++) {
      const angle = (k / 9) * Math.PI * 2;
      feather(plates, thigh, { from: [0.18, angle], to: [1, angle + 0.1], width: 0.021, lift: [0, 0.003], cut: 'point', steps: 3, colour: tone(rng, 0.85) });
    }
  }
  parts.push(plates.build());
  const geometry = fuse(parts);
  geometry.translate(-JOINTS.hip.x, -JOINTS.hip.y, -JOINTS.hip.z);
  return geometry;
}

/** The winding key, standing on +y from its own foot: a collar, a stem, and a bow of two loops. */
function keyGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const lathe = (profile: [number, number][]) => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 14);
  parts.push(
    paint(
      lathe([
        [0.0001, -0.02],
        [0.03, -0.02],
        [0.03, 0.004],
        [0.022, 0.012],
        [0.0125, 0.016],
        [0.0115, 0.1],
        [0.017, 0.106],
        [0.017, 0.116],
        [0.0001, 0.12],
      ]),
      colourOf(BRASS),
    ),
  );
  for (const side of [1, -1]) {
    const loop = new THREE.TorusGeometry(0.035, 0.0098, 7, 20);
    loop.scale(1, 1.12, 1);
    loop.translate(side * 0.041, 0.156, 0);
    parts.push(paint(loop, colourOf(BRASS)));
  }
  return fuse(parts);
}

// The folded wing lies on a skin of its own: the body's, let out a little, and
// drawn on past the rump to a point over the tail.
const WING = { front: 0.2, back: -0.61, free: -0.24 };
const wingSlice = (z: number): Slice => {
  const fitted = (at: number): Slice => {
    const slice = body.sliceAt(body.uOf(at));
    return { z: at, top: slice.top + 0.014, bottom: slice.bottom - 0.014, half: slice.half + 0.016 };
  };
  if (z >= WING.free) return fitted(z);
  const from = fitted(WING.free);
  const k = ((WING.free - z) / (WING.free - WING.back)) ** 0.85;
  return { z, top: lerp(from.top, 0.312, k), bottom: lerp(from.bottom, 0.276, k), half: lerp(from.half, 0.016, k) };
};
/** The folded wing's surface: `a` from its bend to its tip, `b` from its upper edge to its lower. */
function foldedSurface(side: 1 | -1): Surface {
  const at = (a: number, b: number) => {
    const slice = wingSlice(lerp(WING.front, WING.back, a));
    // How far round the body the wing's middle lies, and how far either side of that it reaches.
    const middle = through([1.66, 1.56, 1.47, 1.36, 1.2], a);
    const spread = through([0.0, 0.62, 0.74, 0.62, 0.4, 0.12], a);
    const theta = middle + spread * (2 * b - 1);
    const centre = (slice.top + slice.bottom) / 2;
    const reach = (slice.top - slice.bottom) / 2;
    return new THREE.Vector3(side * slice.half * Math.sin(theta), centre + reach * Math.cos(theta), slice.z);
  };
  return (a, b) => {
    const p = at(a, b);
    const n = at(a, b + 0.02)
      .sub(at(a, b - 0.02))
      .cross(at(a + 0.01, b).sub(at(a - 0.01, b)))
      .multiplyScalar(side)
      .normalize();
    return { p, n };
  };
}

function foldedGeometry(side: 1 | -1): THREE.BufferGeometry {
  const rng = mulberry32(53);
  const plates = new Plates();
  const surface = foldedSurface(side);
  const step = 0.0008;
  let layer = 0;
  const lay = (from: [number, number], to: [number, number], width: number, cut: Cut, bright: number, steps = 5) => {
    feather(plates, surface, { from, to, width, lift: [layer * step, layer * step + 0.004], cut, steps, colour: tone(rng, bright) });
    layer++;
  };
  // The primaries: the longest flight feathers, their tips stepped back one behind another to the wing's point.
  for (let i = 0; i < 6; i++) lay([0.5 - i * 0.02, 0.86 - i * 0.07], [1 - i * 0.052, 0.72 - i * 0.07], 0.028, 'blade', 0.92, 6);
  // The secondaries and tertials, lying over them, the uppermost longest.
  for (let j = 0; j < 7; j++) lay([0.2 + j * 0.008, 0.92 - j * 0.13], [0.6 + j * 0.022, 0.95 - j * 0.135], 0.03, 'blade', 1, 6);
  // Three rows of coverts, each shorter than the last, closing over the roots.
  for (let k = 0; k < 9; k++) lay([0.1, 0.06 + k * 0.11], [0.33, 0.08 + k * 0.105], 0.024, 'scale', 1.05, 4);
  for (let k = 0; k < 8; k++) lay([0.045, 0.1 + k * 0.115], [0.2, 0.11 + k * 0.11], 0.02, 'scale', 1.1, 3);
  for (let k = 0; k < 7; k++) lay([0.012, 0.14 + k * 0.12], [0.115, 0.15 + k * 0.115], 0.017, 'scale', 1.15, 3);

  const parts: THREE.BufferGeometry[] = [plates.build()];
  // A brass boss on the bend of the wing: the pivot it opens about.
  const bend = surface(0.035, 0.5);
  const boss = new THREE.SphereGeometry(0.024, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  boss.rotateX(Math.PI / 2);
  boss.scale(1, 1, 0.55);
  parts.push(paint(seated(boss, bend.p.clone().addScaledVector(bend.n, layer * step), bend.n), colourOf(BRASS)));

  const geometry = fuse(parts);
  geometry.translate(-side * JOINTS.bend.x, -JOINTS.bend.y, -JOINTS.bend.z);
  return geometry;
}

/** The spread wing's surface, about its own hinge: `x` out along the wing, `z` fore and aft, arched a little like any wing. */
const spreadSurface =
  (side: 1 | -1): Surface =>
  (x, z) => ({
    p: new THREE.Vector3(side * x, -0.3 * Math.min(0, z - 0.05) ** 2, z),
    n: new THREE.Vector3(0, 1, 0),
  });

function armGeometry(side: 1 | -1): THREE.BufferGeometry {
  const rng = mulberry32(61);
  const plates = new Plates();
  const surface = spreadSurface(side);
  const reach = JOINTS.wrist.x;
  // Secondaries, straight back from the arm, leaning a little outward toward the wrist.
  for (let i = 0; i < 9; i++) {
    const x = 0.02 + (i / 8) * (reach - 0.03);
    const length = lerp(0.3, 0.27, i / 8);
    feather(plates, surface, { from: [x, 0.0], to: [x + (i / 8) * 0.045, -length], width: 0.032, lift: [i * 0.0011, i * 0.0011], cut: 'blade', steps: 4, colour: tone(rng, 0.95) });
  }
  // Coverts in three rows over their roots.
  for (const [count, root, tip, width, lift, bright] of [
    [9, 0.02, -0.135, 0.027, 0.011, 1.02],
    [10, 0.035, -0.07, 0.022, 0.015, 1.1],
    [11, 0.045, -0.018, 0.018, 0.019, 1.16],
  ] as const) {
    for (let i = 0; i < count; i++) {
      const x = 0.012 + (i / (count - 1)) * (reach - 0.02);
      feather(plates, surface, { from: [x, root], to: [x + 0.012, tip], width, lift: [lift, lift + 0.003], cut: 'scale', steps: 2, colour: tone(rng, bright) });
    }
  }
  const parts: THREE.BufferGeometry[] = [plates.build()];
  // The spar the wing is built on, and the brass knuckle at its wrist.
  const wrist = new THREE.Vector3(side * reach, 0.01, JOINTS.wrist.z);
  parts.push(rod([new THREE.Vector3(0, 0.01, 0.035), new THREE.Vector3(side * reach * 0.5, 0.012, 0.052), wrist], [0.019, 0.016, 0.014], 8, BRASS));
  const knuckle = new THREE.SphereGeometry(0.021, 10, 8);
  knuckle.scale(1, 0.8, 1);
  knuckle.translate(wrist.x, wrist.y + 0.004, wrist.z);
  parts.push(paint(knuckle, colourOf(BRASS)));
  const geometry = fuse(parts);
  geometry.scale(JOINTS.span, JOINTS.span, JOINTS.span);
  return geometry;
}

function handGeometry(side: 1 | -1): THREE.BufferGeometry {
  const rng = mulberry32(67);
  const plates = new Plates();
  const surface = spreadSurface(side);
  // The hand's own spar, from the wrist toward the wing's tip.
  const tip = new THREE.Vector3(0.31, 0, -0.07);
  const lengths = [0.3, 0.31, 0.325, 0.345, 0.365, 0.385, 0.405, 0.41, 0.39, 0.345];
  // Ten primaries, fanned: the innermost lie back like the secondaries, the outermost reach for the tip, parted like fingers.
  lengths.forEach((length, i) => {
    const far = i / 9;
    const angle = lerp(0.2, 1.3, far ** 1.25);
    const root: [number, number] = [tip.x * far * 0.92 + 0.012, tip.z * far - 0.012];
    feather(plates, surface, {
      from: root,
      to: [root[0] + Math.sin(angle) * length, root[1] - Math.cos(angle) * length],
      width: i >= 5 ? 0.029 : 0.032,
      lift: [i * 0.0011, i * 0.0011],
      cut: i >= 5 ? 'finger' : 'blade',
      steps: 5,
      colour: tone(rng, 0.92),
    });
  });
  // Their coverts, and the three small feathers of the alula at the wrist.
  for (let i = 0; i < 8; i++) {
    const far = i / 7;
    const angle = lerp(0.2, 1.15, far);
    const root: [number, number] = [tip.x * far * 0.9 + 0.008, tip.z * far + 0.012];
    feather(plates, surface, { from: root, to: [root[0] + Math.sin(angle) * 0.13, root[1] - Math.cos(angle) * 0.13], width: 0.022, lift: [0.011, 0.014], cut: 'scale', steps: 2, colour: tone(rng, 1.08) });
  }
  for (let i = 0; i < 3; i++) {
    feather(plates, surface, { from: [0.01, 0.03 + i * 0.004], to: [0.07 + i * 0.035, 0.02 - i * 0.02], width: 0.014, lift: [0.017, 0.019], cut: 'point', steps: 2, colour: tone(rng, 1.15) });
  }
  const parts: THREE.BufferGeometry[] = [plates.build()];
  parts.push(rod([new THREE.Vector3(0, 0.01, 0), new THREE.Vector3(side * tip.x, 0.008, tip.z)], [0.0135, 0.006], 7, BRASS));
  const geometry = fuse(parts);
  geometry.scale(JOINTS.span, JOINTS.span, JOINTS.span);
  return geometry;
}

export function buildRaven(): RavenModel {
  return {
    body: bodyGeometry(),
    head: headGeometry(),
    tail: tailGeometry(),
    legs: legsGeometry(),
    key: keyGeometry(),
    wings: ([1, -1] as const).map((side) => ({ side, folded: foldedGeometry(side), arm: armGeometry(side), hand: handGeometry(side) })),
  };
}
