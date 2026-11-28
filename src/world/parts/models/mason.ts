// The mason: lays a part of a model face by face. The stock shapes (boxes,
// cylinders, cones) make toy castles; real ones are battered at the foot,
// corbelled out at the head, coped, gabled and crenellated, and those shapes
// are easier to say directly as faces than to assemble from primitives.
//
// A part built here carries, per vertex, its colour and what it is made of,
// so one part can be stone below and slate above and still arrive on one cue.

import * as THREE from 'three/webgpu';
import { SURFACE } from '../../kit/geometry';

export type V3 = readonly [number, number, number];

const scratch = new THREE.Color();

const faceNormal = (a: V3, b: V3, c: V3): V3 => {
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const uz = b[2] - a[2];
  const vx = c[0] - a[0];
  const vy = c[1] - a[1];
  const vz = c[2] - a[2];
  const x = uy * vz - uz * vy;
  const y = uz * vx - ux * vz;
  const z = ux * vy - uy * vx;
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
};

export class Mason {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly color: number[] = [];
  private readonly look: number[] = [];
  private r = 1;
  private g = 1;
  private b = 1;
  private surface: number = SURFACE.plain;

  /** The colour of the faces that follow. `tone` lightens (above 1) or darkens it. */
  paint(colour: THREE.ColorRepresentation, tone = 1): this {
    scratch.set(colour);
    this.r = scratch.r * tone;
    this.g = scratch.g * tone;
    this.b = scratch.b * tone;
    return this;
  }

  /** What the faces that follow are made of (see SURFACE). */
  of(surface: number): this {
    this.surface = surface;
    return this;
  }

  private put(p: V3, n: V3): void {
    this.position.push(p[0], p[1], p[2]);
    this.normal.push(n[0], n[1], n[2]);
    this.color.push(this.r, this.g, this.b);
    this.look.push(this.surface, 0);
  }

  /** A triangle; its corners run anticlockwise as seen from outside. */
  tri(a: V3, b: V3, c: V3): this {
    const n = faceNormal(a, b, c);
    this.put(a, n);
    this.put(b, n);
    this.put(c, n);
    return this;
  }

  /** A flat four-cornered face; its corners run anticlockwise as seen from outside. */
  quad(a: V3, b: V3, c: V3, d: V3): this {
    const n = faceNormal(a, b, c);
    this.put(a, n);
    this.put(b, n);
    this.put(c, n);
    this.put(a, n);
    this.put(c, n);
    this.put(d, n);
    return this;
  }

  /** A triangle turned whichever way faces `toward`: for when working out the winding is more trouble than saying where outside is. */
  triFacing(a: V3, b: V3, c: V3, toward: V3): this {
    const n = faceNormal(a, b, c);
    return n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] < 0 ? this.tri(a, c, b) : this.tri(a, b, c);
  }

  /** A four-cornered face turned whichever way faces `toward`. */
  quadFacing(a: V3, b: V3, c: V3, d: V3, toward: V3): this {
    const n = faceNormal(a, b, c);
    return n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] < 0 ? this.quad(a, d, c, b) : this.quad(a, b, c, d);
  }

  /**
   * A box standing at height `base`, centred on (x, z) and turned about the
   * vertical the way kit/geometry's `block` is. It has no underside, and no
   * top either if `open`.
   */
  box(x: number, z: number, width: number, height: number, depth: number, base: number, turn = 0, open = false): this {
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    const at = (lx: number, y: number, lz: number): V3 => [x + lx * c + lz * s, y, z - lx * s + lz * c];
    const hw = width / 2;
    const hd = depth / 2;
    const y1 = base + height;
    const A0 = at(-hw, base, -hd);
    const B0 = at(hw, base, -hd);
    const C0 = at(hw, base, hd);
    const D0 = at(-hw, base, hd);
    const A1 = at(-hw, y1, -hd);
    const B1 = at(hw, y1, -hd);
    const C1 = at(hw, y1, hd);
    const D1 = at(-hw, y1, hd);
    this.quad(B0, A0, A1, B1).quad(D0, C0, C1, D1).quad(A0, D0, D1, A1).quad(C0, B0, B1, C1);
    if (!open) this.quad(A1, D1, C1, B1);
    return this;
  }

  /**
   * One band of a surface of revolution about the vertical through (x, z):
   * from radius r0 at height y0 to r1 at y1. Shaded smoothly round the axis
   * and sharply against the bands above and below, as turned stone is.
   * `inward` faces it toward the axis (the inside of a parapet).
   */
  band(x: number, z: number, r0: number, y0: number, r1: number, y1: number, sides: number, inward = false): this {
    const dr = r1 - r0;
    const dy = y1 - y0;
    const length = Math.hypot(dr, dy) || 1;
    const flip = inward ? -1 : 1;
    // The outward normal in the plane of the profile, to be swung round the axis.
    const nr = (dy / length) * flip;
    const ny = (-dr / length) * flip;
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2;
      const a1 = ((i + 1) / sides) * Math.PI * 2;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);
      const p00: V3 = [x + c0 * r0, y0, z + s0 * r0];
      const p01: V3 = [x + c0 * r1, y1, z + s0 * r1];
      const p11: V3 = [x + c1 * r1, y1, z + s1 * r1];
      const p10: V3 = [x + c1 * r0, y0, z + s1 * r0];
      const n0: V3 = [c0 * nr, ny, s0 * nr];
      const n1: V3 = [c1 * nr, ny, s1 * nr];
      if (inward) {
        this.put(p00, n0);
        this.put(p11, n1);
        this.put(p01, n0);
        this.put(p00, n0);
        this.put(p10, n1);
        this.put(p11, n1);
      } else {
        this.put(p00, n0);
        this.put(p01, n0);
        this.put(p11, n1);
        this.put(p00, n0);
        this.put(p11, n1);
        this.put(p10, n1);
      }
    }
    return this;
  }

  /**
   * A flat ring (or, with no inner radius, a disc) facing up, cut into
   * `rings` concentric bands so that shading baked into its vertices can
   * vary across it.
   */
  disc(x: number, z: number, radius: number, y: number, sides: number, inner = 0, rings = 1): this {
    const up: V3 = [0, 1, 0];
    for (let ring = 0; ring < rings; ring++) {
      const r0 = inner + ((radius - inner) * ring) / rings;
      const r1 = inner + ((radius - inner) * (ring + 1)) / rings;
      for (let i = 0; i < sides; i++) {
        const a0 = (i / sides) * Math.PI * 2;
        const a1 = ((i + 1) / sides) * Math.PI * 2;
        const p00: V3 = [x + Math.cos(a0) * r0, y, z + Math.sin(a0) * r0];
        const p01: V3 = [x + Math.cos(a0) * r1, y, z + Math.sin(a0) * r1];
        const p11: V3 = [x + Math.cos(a1) * r1, y, z + Math.sin(a1) * r1];
        const p10: V3 = [x + Math.cos(a1) * r0, y, z + Math.sin(a1) * r0];
        this.put(p00, up);
        this.put(p11, up);
        this.put(p01, up);
        if (r0 > 1e-6) {
          this.put(p00, up);
          this.put(p10, up);
          this.put(p11, up);
        }
      }
    }
    return this;
  }

  /** How many triangles have been laid. */
  get triangles(): number {
    return this.position.length / 9;
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.position), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.normal), 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.color), 3));
    geometry.setAttribute('look', new THREE.BufferAttribute(new Float32Array(this.look), 2));
    return geometry;
  }
}

/**
 * Darken the corners of a finished model: where two walls meet, where a wall
 * meets the ground, under eaves and behind parapets. Light that arrives from
 * all round the sky reaches such places less, and nothing makes a model look
 * more like a toy than their absence.
 *
 * The model is first marked into a coarse grid of cells (occupied or not).
 * Then every vertex looks out along a handful of directions spread about its
 * normal and counts how many are blocked nearby. Lit surfaces are left alone.
 */
export function shadeCorners(geometry: THREE.BufferGeometry, strength = 0.6): void {
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const normal = geometry.getAttribute('normal') as THREE.BufferAttribute;
  const color = geometry.getAttribute('color') as THREE.BufferAttribute;
  const look = geometry.getAttribute('look') as THREE.BufferAttribute;
  geometry.computeBoundingBox();
  const box = geometry.boundingBox as THREE.Box3;

  const size = Math.max(box.max.x - box.min.x, box.max.z - box.min.z, (box.max.y - box.min.y) * 1.5);
  const cell = size / 84;
  const pad = 2;
  const nx = Math.ceil((box.max.x - box.min.x) / cell) + pad * 2 + 1;
  const ny = Math.ceil((box.max.y - box.min.y) / cell) + pad * 2 + 1;
  const nz = Math.ceil((box.max.z - box.min.z) / cell) + pad * 2 + 1;
  const ox = box.min.x - pad * cell;
  const oy = box.min.y - pad * cell;
  const oz = box.min.z - pad * cell;
  const filled = new Uint8Array(nx * ny * nz);
  const mark = (x: number, y: number, z: number) => {
    const i = Math.floor((x - ox) / cell);
    const j = Math.floor((y - oy) / cell);
    const k = Math.floor((z - oz) / cell);
    if (i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz) filled[(j * nz + k) * nx + i] = 1;
  };
  const blocked = (x: number, y: number, z: number) => {
    const i = Math.floor((x - ox) / cell);
    const j = Math.floor((y - oy) / cell);
    const k = Math.floor((z - oz) / cell);
    return i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz && filled[(j * nz + k) * nx + i] === 1;
  };

  // Mark every triangle into the grid by sampling it at about half a cell's spacing.
  const p = position.array as Float32Array;
  for (let t = 0; t < position.count; t += 3) {
    const ax = p[t * 3] as number;
    const ay = p[t * 3 + 1] as number;
    const az = p[t * 3 + 2] as number;
    const bx = p[t * 3 + 3] as number;
    const by = p[t * 3 + 4] as number;
    const bz = p[t * 3 + 5] as number;
    const cx = p[t * 3 + 6] as number;
    const cy = p[t * 3 + 7] as number;
    const cz = p[t * 3 + 8] as number;
    const longest = Math.max(Math.hypot(bx - ax, by - ay, bz - az), Math.hypot(cx - ax, cy - ay, cz - az), Math.hypot(cx - bx, cy - by, cz - bz));
    const steps = Math.min(48, Math.max(1, Math.ceil(longest / (cell * 0.5))));
    for (let i = 0; i <= steps; i++) {
      for (let j = 0; j <= steps - i; j++) {
        const u = i / steps;
        const v = j / steps;
        const w = 1 - u - v;
        mark(ax * w + bx * u + cx * v, ay * w + by * u + cy * v, az * w + bz * u + cz * v);
      }
    }
  }

  // Directions to look in, about a normal pointing along +y: one straight out, the rest fanned round it.
  const fan: V3[] = [[0, 1, 0]];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    fan.push([Math.cos(a) * 0.62, 0.78, Math.sin(a) * 0.62]);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.6;
    fan.push([Math.cos(a) * 0.93, 0.36, Math.sin(a) * 0.93]);
  }
  const REACH = 5;

  const n = normal.array as Float32Array;
  const c = color.array as Float32Array;
  for (let v = 0; v < position.count; v++) {
    if (look.getX(v) === SURFACE.lit) continue;
    const nxv = n[v * 3] as number;
    const nyv = n[v * 3 + 1] as number;
    const nzv = n[v * 3 + 2] as number;
    // Two directions square to the normal, to fan the others about it.
    const hx = Math.abs(nyv) < 0.9 ? 0 : 1;
    const hy = Math.abs(nyv) < 0.9 ? 1 : 0;
    let tx = hy * nzv;
    let ty = -hx * nzv;
    let tz = hx * nyv - hy * nxv;
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl;
    ty /= tl;
    tz /= tl;
    const bx = nyv * tz - nzv * ty;
    const by = nzv * tx - nxv * tz;
    const bz = nxv * ty - nyv * tx;

    // Start just clear of the surface the vertex belongs to.
    const sx = (p[v * 3] as number) + nxv * cell * 1.3;
    const sy = (p[v * 3 + 1] as number) + nyv * cell * 1.3;
    const sz = (p[v * 3 + 2] as number) + nzv * cell * 1.3;
    let shut = 0;
    let asked = 0;
    for (const [fx, fy, fz] of fan) {
      const dx = tx * fx + nxv * fy + bx * fz;
      const dy = ty * fx + nyv * fy + by * fz;
      const dz = tz * fx + nzv * fy + bz * fz;
      // What is below the horizon matters less: little light comes up from the ground.
      const weight = 0.45 + 0.55 * Math.max(0, dy * 0.5 + 0.5);
      asked += weight;
      for (let step = 1; step <= REACH; step++) {
        if (blocked(sx + dx * cell * step, sy + dy * cell * step, sz + dz * cell * step)) {
          // The nearer the obstruction, the darker the corner.
          shut += weight * (1 - (step - 1) / (REACH + 1));
          break;
        }
      }
    }
    // Any wall is a little shut in by the ground it stands on; only what is shut in beyond that counts as a corner.
    const open = 1 - strength * Math.max(0, shut / asked - 0.16) / 0.84;
    c[v * 3] = (c[v * 3] as number) * open;
    c[v * 3 + 1] = (c[v * 3 + 1] as number) * open;
    c[v * 3 + 2] = (c[v * 3 + 2] as number) * open;
  }
  color.needsUpdate = true;
}
