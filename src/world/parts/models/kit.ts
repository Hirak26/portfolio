// Parts that castles are made of, each arriving on a cue. Sizes are in the
// model's own drawing units (see `finish`), and times are seconds from the
// moment the holdfast starts to unfold.

import * as THREE from 'three/webgpu';
import { SURFACE, allArrive, arrives, block, cone, drum, fuse, made, paint, type Cue } from '../../kit/geometry';
import type { Materials } from '../../kit/materials';
import type { Site } from '../../map/geography';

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

/** Warm light behind a window. */
export const FIRELIGHT = 0xffb055;

/**
 * Fuse a model's parts into its one mesh. Models are drawn for a platform of
 * `drawnFor` radius and scaled to whatever the site gives them, cues and all.
 */
export function finish(materials: Materials, site: Site, drawnFor: number, parts: Parts): Holdfast {
  const k = site.radius / drawnFor;
  // The platform the model stands on is part of the model, so the two are drawn as one.
  parts.push(drum(0, 0, drawnFor, 0.12 / k, 0x5d4022, { base: -0.12 / k, sides: 48 }));
  const geometry = fuse(parts);
  geometry.scale(k, k, k);
  // A cue's third number is a height (a base to grow from, or a distance to travel), so it scales too.
  const cue = geometry.getAttribute('cue') as THREE.BufferAttribute;
  let span = 0;
  for (let i = 0; i < cue.count; i++) {
    cue.setZ(i, cue.getZ(i) * k);
    span = Math.max(span, cue.getX(i) + cue.getY(i));
  }
  const mesh = new THREE.Mesh(geometry, materials.painted);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return { mesh, span: Math.max(0, span) };
}

/**
 * A wall around a circle, built in straight lengths so that it can rise in a
 * wave: the length facing `from` goes up first and the ring closes behind.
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
  const width = 2 * radius * Math.tan(Math.PI / lengths) * 1.04;
  const parts: Parts = [];
  for (let i = 0; i < lengths; i++) {
    const angle = from + (i / lengths) * Math.PI * 2;
    if (options.gap) {
      const turn = (((angle - options.gap[0]) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      if (turn < options.gap[1] - options.gap[0]) continue;
    }
    const x = cx + Math.cos(angle) * radius;
    const z = cz + Math.sin(angle) * radius;
    // The wave runs both ways round from the front and meets at the back.
    const when = at + Math.min(i, lengths - i) * wave;
    parts.push(arrives(stone(block(x, z, width, height, thickness, colour, { base, turn: -(angle + Math.PI / 2) })), { at: when, over: 0.4 }));
    if (options.merlon) {
      const m = options.merlon;
      for (const side of [-0.27, 0.27]) {
        const mx = x + -Math.sin(angle) * width * side;
        const mz = z + Math.cos(angle) * width * side;
        parts.push(arrives(block(mx, mz, m, m * 1.15, thickness, colour, { base: base + height, turn: -(angle + Math.PI / 2) }), { at: when + 0.16, over: 0.25 }));
      }
    }
  }
  return parts;
}

export type TowerTop = { roof: number; pitch?: number } | { crenels: true };

/**
 * A round tower that telescopes: the lowest tier grows from the ground, and
 * each narrower tier above is then lifted out of the one below.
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
  const sides = options.sides ?? 12;
  const parts: Parts = [];
  // Lower tiers are taller; each tier is a little slimmer than the one beneath.
  const shares = tiers === 1 ? [1] : tiers === 2 ? [0.58, 0.42] : [0.44, 0.32, 0.24];
  let floor = base;
  let r = radius;
  let when = options.at;
  shares.forEach((share, tier) => {
    const h = height * share;
    const body = stone(drum(x, z, r, h, colour, { base: floor, sides }));
    const cue: Cue = tier === 0 ? { at: when, over: 0.4 } : { at: when, over: 0.38, by: 'lifting', travel: h * 0.96 };
    const together: Parts = [body];

    // A band where the tier meets the one above: the lip the next tier slides through.
    together.push(drum(x, z, r * 1.07, h * 0.07, colour, { base: floor + h * 0.93, sides }));

    if (options.slits) {
      for (let s = 0; s < 3; s++) {
        const a = (s / 3) * Math.PI * 2 + tier * 0.9 + 0.4;
        together.push(block(x + Math.cos(a) * r * 0.99, z + Math.sin(a) * r * 0.99, r * 0.16, h * 0.34, r * 0.12, 0x14110f, { base: floor + h * 0.4, turn: -(a + Math.PI / 2) }));
      }
    }
    if (options.windows && tier === tiers - 1) {
      for (let s = 0; s < 2; s++) {
        const a = s * Math.PI + 0.7 + x * 7;
        together.push(lit(block(x + Math.cos(a) * r * 0.99, z + Math.sin(a) * r * 0.99, r * 0.3, h * 0.22, r * 0.1, FIRELIGHT, { base: floor + h * 0.5, turn: -(a + Math.PI / 2) })));
      }
    }
    // Everything on a tier moves as one: grown from the tier's foot, or lifted the same distance.
    parts.push(...allArrive(together, tier === 0 ? { ...cue, base: floor } : cue));

    floor += h;
    r *= 0.84;
    when += 0.24;
  });

  // The top comes last.
  const topRadius = r / 0.84;
  if ('roof' in top) {
    parts.push(arrives(tiled(cone(x, z, topRadius * 1.25, topRadius * (top.pitch ?? 2.2), top.roof, { base: floor, sides })), { at: when, over: 0.35 }));
  } else {
    parts.push(arrives(stone(drum(x, z, topRadius * 1.16, topRadius * 0.34, colour, { base: floor, sides })), { at: when, over: 0.25 }));
    const count = 7;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      parts.push(
        arrives(block(x + Math.cos(a) * topRadius * 1.04, z + Math.sin(a) * topRadius * 1.04, topRadius * 0.4, topRadius * 0.42, topRadius * 0.3, colour, { base: floor + topRadius * 0.34, turn: -(a + Math.PI / 2) }), {
          at: when + 0.12 + i * 0.015,
          over: 0.22,
        }),
      );
    }
  }
  return parts;
}

/** A four-sided roof over a rectangular building. */
export function hipRoof(x: number, z: number, width: number, depth: number, height: number, base: number, colour: number, turn = 0): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(Math.SQRT1_2, height, 4);
  g.rotateY(Math.PI / 4);
  g.scale(width, 1, depth);
  if (turn) g.rotateY(turn);
  g.translate(x, base + height / 2, z);
  return paint(g, colour);
}

/** A rectangular building: walls that grow, then a roof that grows on top of them. */
export function hall(
  x: number,
  z: number,
  width: number,
  height: number,
  depth: number,
  walls: number,
  roof: number,
  options: { at: number; base?: number; turn?: number; pitch?: number; timber?: boolean; windows?: number },
): Parts {
  const base = options.base ?? 0;
  const turn = options.turn ?? 0;
  const body = block(x, z, width, height, depth, walls, { base, turn });
  const parts: Parts = [arrives(options.timber ? planked(body) : stone(body), { at: options.at, over: 0.35 })];
  // Windows along the long side facing +z (before turning), lit from within.
  const count = options.windows ?? 0;
  for (let i = 0; i < count; i++) {
    const along = ((i + 0.5) / count - 0.5) * width * 0.8;
    for (const face of [-1, 1]) {
      const lx = along;
      const lz = (depth / 2) * 0.99 * face;
      const wx = x + lx * Math.cos(turn) + lz * Math.sin(turn);
      const wz = z - lx * Math.sin(turn) + lz * Math.cos(turn);
      parts.push(arrives(lit(block(wx, wz, width * 0.07, height * 0.3, depth * 0.04, FIRELIGHT, { base: base + height * 0.42, turn })), { at: options.at, over: 0.35, base }));
    }
  }
  parts.push(arrives(tiled(hipRoof(x, z, width * 1.12, depth * 1.16, height * (options.pitch ?? 0.55), base + height, roof, turn)), { at: options.at + 0.2, over: 0.3 }));
  return parts;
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

/** A conifer. */
export function pine(x: number, z: number, height: number, at: number, colour = 0x24382a, base = 0): Parts {
  return [
    arrives(drum(x, z, height * 0.07, height * 0.3, 0x33251a, { base, sides: 5 }), { at, over: 0.25 }),
    arrives(cone(x, z, height * 0.3, height * 0.55, colour, { base: base + height * 0.22, sides: 7 }), { at: at + 0.08, over: 0.3 }),
    arrives(cone(x, z, height * 0.22, height * 0.45, colour, { base: base + height * 0.55, sides: 7 }), { at: at + 0.16, over: 0.3 }),
  ];
}

/** A flat disc of ground: a yard, a street, a pool. */
export function ground(x: number, z: number, radius: number, colour: number, at: number, thickness = 0.012, base = 0): THREE.BufferGeometry {
  return arrives(drum(x, z, radius, thickness, colour, { base, sides: 40 }), { at, over: 0.3 });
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

/** A round-headed tree: a trunk and a ball of leaves. */
export function broadleaf(x: number, z: number, height: number, at: number, colour = 0x3c6b34, base = 0): Parts {
  const crown = new THREE.IcosahedronGeometry(height * 0.34, 1);
  crown.scale(1, 0.85, 1);
  crown.translate(x, base + height * 0.72, z);
  return [
    arrives(drum(x, z, height * 0.06, height * 0.5, 0x4a3524, { base, sides: 5 }), { at, over: 0.25 }),
    arrives(paint(crown, colour), { at: at + 0.1, over: 0.3 }),
  ];
}
