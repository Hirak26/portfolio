import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { JOINTS, buildRaven } from './ravenModel';

const model = buildRaven();
const named: [string, THREE.BufferGeometry][] = [
  ['body', model.body],
  ['head', model.head],
  ['tail', model.tail],
  ['legs', model.legs],
  ['key', model.key],
  ...model.wings.flatMap((wing): [string, THREE.BufferGeometry][] => [
    [`folded ${wing.side}`, wing.folded],
    [`arm ${wing.side}`, wing.arm],
    [`hand ${wing.side}`, wing.hand],
  ]),
];
const triangles = (geometry: THREE.BufferGeometry) => geometry.getAttribute('position').count / 3;
const box = (geometry: THREE.BufferGeometry) => new THREE.Box3().setFromBufferAttribute(geometry.getAttribute('position') as THREE.BufferAttribute);

describe('the raven’s model', () => {
  it('is drawn in few enough triangles to cost nothing next to a castle', () => {
    const total = named.reduce((sum, [, geometry]) => sum + triangles(geometry), 0);
    expect(total).toBeGreaterThan(6000);
    expect(total).toBeLessThan(16000);
  });

  it('has no vertex out of place, and every normal is a unit long', () => {
    for (const [name, geometry] of named) {
      const positions = geometry.getAttribute('position').array as Float32Array;
      const normals = geometry.getAttribute('normal').array as Float32Array;
      expect(positions.every((value) => Number.isFinite(value) && Math.abs(value) < 2), name).toBe(true);
      let worst = 0;
      for (let i = 0; i < normals.length; i += 3) {
        worst = Math.max(worst, Math.abs(Math.hypot(normals[i] as number, normals[i + 1] as number, normals[i + 2] as number) - 1));
      }
      expect(worst, name).toBeLessThan(0.02);
    }
  });

  it('carries what the material reads: a colour and a surface at every vertex', () => {
    for (const [name, geometry] of named) {
      const count = geometry.getAttribute('position').count;
      expect(geometry.getAttribute('color')?.count, name).toBe(count);
      expect(geometry.getAttribute('look')?.count, name).toBe(count);
    }
  });

  it('stands with its feet on the ground and its head above its back', () => {
    // The legs are hung from the hip: their lowest point is the ground under it.
    const feet = box(model.legs);
    expect(feet.min.y + JOINTS.hip.y).toBeGreaterThan(-0.004);
    expect(feet.min.y + JOINTS.hip.y).toBeLessThan(0.012);
    const body = box(model.body);
    const head = box(model.head);
    expect(head.max.y + JOINTS.neck.y).toBeGreaterThan(body.max.y + JOINTS.hip.y);
    // Beak forward, tail behind.
    expect(head.max.z + JOINTS.neck.z).toBeGreaterThan(0.65);
    expect(box(model.tail).min.z + JOINTS.rump.z).toBeLessThan(-0.65);
  });

  it('has three eyes that glow', () => {
    const look = model.head.getAttribute('look').array as Float32Array;
    let lit = 0;
    for (let i = 0; i < look.length; i += 2) if (look[i] === 4) lit++;
    // Three beads of the same make.
    expect(lit).toBeGreaterThan(0);
    expect(lit % 3).toBe(0);
  });

  it('has two wings, each the mirror of the other', () => {
    const [left, right] = model.wings;
    expect(left?.side).toBe(1);
    expect(right?.side).toBe(-1);
    for (const part of ['folded', 'arm', 'hand'] as const) {
      const a = box(left?.[part] as THREE.BufferGeometry);
      const b = box(right?.[part] as THREE.BufferGeometry);
      expect(triangles(left?.[part] as THREE.BufferGeometry)).toBe(triangles(right?.[part] as THREE.BufferGeometry));
      expect(a.max.x).toBeCloseTo(-b.min.x, 5);
      expect(a.min.x).toBeCloseTo(-b.max.x, 5);
      expect(a.max.z).toBeCloseTo(b.max.z, 5);
    }
    // Spread, a wing reaches most of the bird's own length out from the shoulder.
    const reach = box(left?.hand as THREE.BufferGeometry).max.x + JOINTS.wrist.x * JOINTS.span;
    expect(reach).toBeGreaterThan(0.95);
  });
});
