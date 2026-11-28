// Building blocks for modelling in code. Every solid in the realm is made
// here from primitives, painted per vertex, and merged so that a whole castle
// costs the GPU one draw call.

import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { gearDims, gearOutline, type GearSpec } from '../math/gear';

export type Paint = THREE.ColorRepresentation;

const scratch = new THREE.Color();

/** Give every vertex of a geometry one colour. Returns the same geometry. */
export function paint<T extends THREE.BufferGeometry>(geometry: T, colour: Paint): T {
  scratch.set(colour);
  const count = geometry.getAttribute('position').count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colours[i * 3] = scratch.r;
    colours[i * 3 + 1] = scratch.g;
    colours[i * 3 + 2] = scratch.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return geometry;
}

/** What a painted surface is made of. The material draws a matching pattern on it, close up. */
export const SURFACE = {
  plain: 0,
  /** Coursed stone: horizontal beds and staggered joints. */
  masonry: 1,
  /** Overlapping roof tiles or slates. */
  tiles: 2,
  /** Upright timber planks. */
  planks: 3,
  /** Something that gives off light: a window with a fire behind it, a flame, a beacon. */
  lit: 4,
  /** Living rock: a crag, a cliff, a boulder. */
  rock: 5,
  /** Leaves and needles. */
  foliage: 6,
} as const;

/** Mark what a part is made of, and (for cloth) how far it sways. Returns the same geometry. */
export function made<T extends THREE.BufferGeometry>(geometry: T, surface: number, sway = 0): T {
  const count = geometry.getAttribute('position').count;
  const look = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    look[i * 2] = surface;
    look[i * 2 + 1] = sway;
  }
  geometry.setAttribute('look', new THREE.BufferAttribute(look, 2));
  return geometry;
}

/**
 * How one part of a model arrives. A model does not appear whole: each wall
 * segment, tower tier and roof has its own cue, and the material's vertex
 * shader moves it into place on that cue. So a castle can assemble itself
 * piece by piece while remaining a single mesh.
 */
export interface Cue {
  /** Seconds after its holdfast starts to unfold. */
  at: number;
  /** How long the move takes. */
  over?: number;
  /**
   * `growing` stretches the part up from its own base (walls, houses, trees).
   * `lifting` raises it whole from below (a tower's upper tier out of its
   * lower one, a roof out of its walls).
   */
  by?: 'growing' | 'lifting';
  /** For `lifting`: how far below its place it starts. Defaults to its own height. */
  travel?: number;
  /**
   * For `growing`: the height it grows from. Defaults to its own lowest point.
   * Give a wall's base to something set into the wall (a window, an arrow
   * slit), so that it stretches with the wall instead of on its own.
   */
  base?: number;
}

/** Give a part its cue. Returns the same geometry. */
export function arrives<T extends THREE.BufferGeometry>(geometry: T, cue: Cue): T {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox as THREE.Box3;
  const lifting = cue.by === 'lifting';
  const reference = lifting ? (cue.travel ?? box.max.y - box.min.y) : (cue.base ?? box.min.y);
  const count = geometry.getAttribute('position').count;
  const data = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    data[i * 4] = cue.at;
    data[i * 4 + 1] = cue.over ?? 0.45;
    data[i * 4 + 2] = reference;
    data[i * 4 + 3] = lifting ? 1 : 0;
  }
  geometry.setAttribute('cue', new THREE.BufferAttribute(data, 4));
  return geometry;
}

/** Give several parts the same cue. */
export function allArrive(parts: THREE.BufferGeometry[], cue: Cue): THREE.BufferGeometry[] {
  for (const part of parts) arrives(part, cue);
  return parts;
}

const KEPT = new Set(['position', 'normal', 'color', 'look', 'cue']);

/**
 * Fuse painted parts into one geometry. Parts are flattened to plain triangle
 * lists carrying position, normal, colour, surface and cue, so anything can be
 * merged with anything; a part without a cue is simply there from the start.
 * The parts themselves are disposed.
 */
export function fuse(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = parts.map((part) => {
    const plain = part.index ? part.toNonIndexed() : part;
    for (const name of Object.keys(plain.attributes)) {
      if (!KEPT.has(name)) plain.deleteAttribute(name);
    }
    // toNonIndexed carries custom attributes across, so anything set on the part is still here.
    if (!plain.getAttribute('color')) paint(plain, 0xffffff);
    if (!plain.getAttribute('look')) made(plain, SURFACE.plain);
    if (!plain.getAttribute('cue')) {
      const count = plain.getAttribute('position').count;
      const data = new Float32Array(count * 4);
      // A cue long past: the part is in place at any time the shader is asked about.
      for (let i = 0; i < count; i++) {
        data[i * 4] = -100;
        data[i * 4 + 1] = 1;
      }
      plain.setAttribute('cue', new THREE.BufferAttribute(data, 4));
    }
    if (plain !== part) part.dispose();
    return plain;
  });
  const merged = mergeGeometries(flat, false);
  for (const part of flat) part.dispose();
  if (!merged) throw new Error('fuse: parts could not be merged');
  merged.computeBoundingSphere();
  return merged;
}

/** A box standing on the ground at (x, z), optionally turned about the vertical. */
export function block(
  x: number,
  z: number,
  width: number,
  height: number,
  depth: number,
  colour: Paint,
  options: { base?: number; turn?: number } = {},
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(width, height, depth);
  if (options.turn) g.rotateY(options.turn);
  g.translate(x, (options.base ?? 0) + height / 2, z);
  return paint(g, colour);
}

/** An upright cylinder (or, with differing radii, a tapered drum) standing at (x, z). */
export function drum(
  x: number,
  z: number,
  radius: number,
  height: number,
  colour: Paint,
  options: { base?: number; topRadius?: number; sides?: number; open?: boolean } = {},
): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(options.topRadius ?? radius, radius, height, options.sides ?? (radius > 0.045 ? 24 : 14), 1, options.open ?? false);
  g.translate(x, (options.base ?? 0) + height / 2, z);
  return paint(g, colour);
}

/** A conical roof whose eaves sit at height `base`. */
export function cone(
  x: number,
  z: number,
  radius: number,
  height: number,
  colour: Paint,
  options: { base?: number; sides?: number } = {},
): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(radius, height, options.sides ?? (radius > 0.045 ? 24 : 14));
  g.translate(x, (options.base ?? 0) + height / 2, z);
  return paint(g, colour);
}

/** A ring of merlons: the teeth along the top of a round tower or curtain wall. */
export function merlons(
  x: number,
  z: number,
  radius: number,
  base: number,
  count: number,
  size: number,
  colour: Paint,
): THREE.BufferGeometry[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2;
    return block(x + Math.cos(angle) * radius, z + Math.sin(angle) * radius, size, size * 1.1, size, colour, {
      base,
      turn: -angle,
    });
  });
}

/**
 * A round tower: a drum with either a conical roof or a crenellated top.
 * Returned as loose parts so the caller can fuse a whole castle at once.
 */
export function tower(
  x: number,
  z: number,
  radius: number,
  height: number,
  stone: Paint,
  top: { roof: Paint; pitch?: number } | { crenels: true },
  base = 0,
): THREE.BufferGeometry[] {
  const parts = [drum(x, z, radius, height, stone, { base, sides: 10 })];
  if ('roof' in top) {
    parts.push(cone(x, z, radius * 1.22, radius * (top.pitch ?? 2.1), top.roof, { base: base + height, sides: 10 }));
  } else {
    // A slightly wider parapet, then its teeth.
    parts.push(drum(x, z, radius * 1.14, radius * 0.4, stone, { base: base + height, sides: 10 }));
    parts.push(...merlons(x, z, radius * 1.02, base + height + radius * 0.4, 6, radius * 0.42, stone));
  }
  return parts;
}

/** A circular curtain wall: an open ring of masonry with a walkway's thickness. */
export function ringWall(
  x: number,
  z: number,
  radius: number,
  height: number,
  thickness: number,
  colour: Paint,
  base = 0,
  sides = 32,
): THREE.BufferGeometry {
  // Lathe a rectangle around the vertical axis.
  const profile = [
    new THREE.Vector2(radius - thickness / 2, 0),
    new THREE.Vector2(radius + thickness / 2, 0),
    new THREE.Vector2(radius + thickness / 2, height),
    new THREE.Vector2(radius - thickness / 2, height),
    new THREE.Vector2(radius - thickness / 2, 0),
  ];
  const g = new THREE.LatheGeometry(profile, sides);
  g.translate(x, base, z);
  // A lathe of a closed profile has faces whose normals depend on point order; recompute to be safe.
  g.computeVertexNormals();
  return paint(g, colour);
}

/** A rectangle with rounded corners, centred on the origin, as a 2D outline. */
export function roundedRect(halfWidth: number, halfLength: number, radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  roundedRectPath(shape, halfWidth, halfLength, radius);
  return shape;
}

export function roundedRectPath(path: THREE.Path, halfWidth: number, halfLength: number, radius: number): void {
  const w = halfWidth;
  const l = halfLength;
  const r = Math.min(radius, w, l);
  path.moveTo(-w + r, -l);
  path.lineTo(w - r, -l);
  path.absarc(w - r, -l + r, r, -Math.PI / 2, 0, false);
  path.lineTo(w, l - r);
  path.absarc(w - r, l - r, r, 0, Math.PI / 2, false);
  path.lineTo(-w + r, l);
  path.absarc(-w + r, l - r, r, Math.PI / 2, Math.PI, false);
  path.lineTo(-w, -l + r);
  path.absarc(-w + r, -l + r, r, Math.PI, Math.PI * 1.5, false);
}

/**
 * Lay a shape drawn in (x, y) flat on the table as a slab in (x, z), with its
 * top face at height `top` and the given thickness below that.
 */
export function slab(shape: THREE.Shape, top: number, thickness: number, bevel = 0): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(1e-4, thickness - bevel * 2),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: bevel > 0 ? 2 : 0,
    curveSegments: 10,
  });
  // The shape's y becomes the table's z; the extrusion, which ran along +z, now runs downward.
  g.rotateX(Math.PI / 2);
  g.translate(0, top - bevel, 0);
  return g;
}

export interface GearLook {
  /** Thickness of the wheel. */
  thickness: number;
  /** Number of spokes; 0 leaves a solid disc. */
  spokes?: number;
  /** Radius of the hub the spokes meet at. Defaults to a quarter of the root radius. */
  hub?: number;
  /** For a ring gear: radius of the open centre. Overrides spokes and hub. */
  inner?: number;
}

/**
 * A gear lying flat, top face at y = 0, with a tooth centred on the +x axis.
 * Turn it with `setGearAngle`, which uses the same sense of rotation as the
 * meshing maths in `math/gear.ts`.
 */
export function gearGeometry(spec: GearSpec, look: GearLook): THREE.BufferGeometry {
  const outline = gearOutline(spec);
  const { rootRadius } = gearDims(spec);
  const shape = new THREE.Shape();
  outline.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)));
  shape.closePath();

  if (look.inner !== undefined) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, look.inner, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  } else {
    const bore = spec.bore ?? rootRadius * 0.08;
    const hole = new THREE.Path();
    hole.absarc(0, 0, bore, 0, Math.PI * 2, true);
    shape.holes.push(hole);

    const spokes = look.spokes ?? 0;
    if (spokes > 0) {
      const hub = look.hub ?? rootRadius * 0.26;
      const rim = rootRadius * 0.82;
      const pitch = (Math.PI * 2) / spokes;
      // Leave a spoke of constant width by narrowing each window more near the hub.
      const spokeWidth = rootRadius * 0.11;
      for (let i = 0; i < spokes; i++) {
        const centre = (i + 0.5) * pitch;
        const innerHalf = pitch / 2 - Math.asin(Math.min(0.99, spokeWidth / hub));
        const outerHalf = pitch / 2 - Math.asin(Math.min(0.99, spokeWidth / rim));
        if (innerHalf <= 0.02 || outerHalf <= 0.02) continue;
        const window = new THREE.Path();
        window.absarc(0, 0, rim, centre - outerHalf, centre + outerHalf, false);
        window.absarc(0, 0, hub, centre + innerHalf, centre - innerHalf, true);
        window.closePath();
        shape.holes.push(window);
      }
    }
  }

  return slab(shape, 0, look.thickness, Math.min(look.thickness * 0.18, spec.module * 0.12));
}

/** Set a flat gear's rotation, measured from +x toward +z (the map's east toward south). */
export function setGearAngle(object: THREE.Object3D, angle: number): void {
  object.rotation.y = -angle;
}
