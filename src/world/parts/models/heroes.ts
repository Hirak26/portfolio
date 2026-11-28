// The three places the opening lingers on: Winterfell, King's Landing and
// Castle Black. Each is drawn as a schedule as much as a shape: the order its
// walls, towers and roofs arrive in is part of the model.

import * as THREE from 'three/webgpu';
import { arrives, block, cone, drum, paint } from '../../kit/geometry';
import type { Materials } from '../../kit/materials';
import type { Site } from '../../map/geography';
import { between, type Rng } from '../../math/rng';
import { banner, crag, curtain, finish, ground, hall, house, leafy, lit, pine, planked, spire, stone, type Holdfast, type Parts } from './kit';

/** Winterfell: two rings of granite wall, a keep, and a godswood with its heart tree. */
export function winterfell(site: Site, materials: Materials, rng: Rng): Holdfast {
  const granite = 0xa9adaf;
  const dark = 0x8b8f93;
  const slate = 0x46515c;
  const R = 0.56;
  const south = Math.PI / 2;
  const parts: Parts = [ground(0, 0, R * 0.97, 0xc3cbcf, 0)];

  // The outer curtain rises in a wave from the south gate and closes at the back.
  parts.push(
    ...curtain(0, 0, R * 0.84, 0.095, 0.04, granite, {
      lengths: 28,
      at: 0.25,
      wave: 0.035,
      merlon: 0.024,
      gap: [south - 0.17, south + 0.17],
    }),
  );
  // The gatehouse: twin drums, a lintel between them, and the gate itself.
  parts.push(...spire(-0.078, R * 0.84, 0.042, 0.17, dark, { crenels: true }, { at: 0.3, tiers: 1, slits: true }));
  parts.push(...spire(0.078, R * 0.84, 0.042, 0.17, dark, { crenels: true }, { at: 0.36, tiers: 1, slits: true }));
  parts.push(arrives(stone(block(0, R * 0.84, 0.12, 0.04, 0.05, dark, { base: 0.09 })), { at: 0.62, over: 0.3 }));
  parts.push(arrives(planked(block(0, R * 0.84 + 0.004, 0.105, 0.09, 0.014, 0x3b2a1c)), { at: 0.72, over: 0.3 }));

  // Towers along the outer wall.
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2 + 0.39 + south;
    parts.push(
      ...spire(Math.cos(angle) * R * 0.84, Math.sin(angle) * R * 0.84, 0.044, between(rng, 0.17, 0.21), granite, { crenels: true }, { at: 0.75 + i * 0.07, tiers: 2, slits: true }),
    );
  }

  // The inner ward: a taller ring, with roofed towers.
  parts.push(...curtain(0, 0, R * 0.5, 0.13, 0.036, dark, { lengths: 20, at: 0.95, wave: 0.04, merlon: 0.02 }));
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + 0.9;
    parts.push(
      ...spire(Math.cos(angle) * R * 0.5, Math.sin(angle) * R * 0.5, 0.048, between(rng, 0.27, 0.33), dark, { roof: slate }, { at: 1.3 + i * 0.1, tiers: 3, windows: true }),
    );
  }

  // The Great Keep, the old First Keep beside it, and the bell tower over both.
  parts.push(...hall(-0.03, -0.03, 0.2, 0.17, 0.14, granite, slate, { at: 1.55, turn: 0.3, windows: 3 }));
  parts.push(...spire(0.135, 0.07, 0.062, 0.21, dark, { crenels: true }, { at: 1.65, tiers: 2, slits: true }));
  parts.push(...spire(-0.135, 0.1, 0.034, 0.42, granite, { roof: slate, pitch: 3.2 }, { at: 1.85, tiers: 3, windows: true }));

  // Stables, kennels and the smithy, built of timber against the inside of the outer wall.
  for (const [angle, w, d] of [
    [2.5, 0.1, 0.045],
    [3.3, 0.085, 0.04],
    [4.15, 0.075, 0.045],
    [5.6, 0.09, 0.04],
    [0.35, 0.08, 0.045],
  ] as const) {
    const out = R * 0.69;
    parts.push(house(Math.cos(angle) * out, Math.sin(angle) * out, w, d, 0.04, -(angle + Math.PI / 2), 0x5a4431, 0x39424b, 1.9 + angle * 0.05, { base: 0.012, timber: true }));
  }

  // The glass gardens, warmed by the hot springs: a low house glowing green.
  parts.push(arrives(lit(block(0.02, -0.2, 0.1, 0.035, 0.05, 0x5fbf8d)), { at: 2.05, over: 0.3 }));

  // The godswood: sentinel pines, and the white heart tree with its red leaves.
  const grove: [number, number][] = [
    [0.17, -0.15],
    [0.225, -0.07],
    [0.11, -0.205],
    [0.25, -0.14],
  ];
  grove.forEach(([x, z], i) => parts.push(...pine(x, z, 0.13, 2.05 + i * 0.07)));
  parts.push(arrives(drum(0.185, -0.12, 0.013, 0.08, 0xebe7de, { sides: 6 }), { at: 2.3, over: 0.3 }));
  for (let i = 0; i < 7; i++) {
    const leaves = new THREE.IcosahedronGeometry(between(rng, 0.02, 0.03), 0);
    leaves.rotateX(rng() * 3);
    leaves.rotateY(rng() * 3);
    leaves.translate(0.185 + between(rng, -0.032, 0.032), 0.092 + between(rng, 0, 0.03), -0.12 + between(rng, -0.032, 0.032));
    parts.push(arrives(leafy(paint(leaves, i % 2 ? 0xa01d21 : 0x8a161b)), { at: 2.4 + i * 0.03, over: 0.35 }));
  }

  parts.push(...banner(-0.03, -0.03, 0.26, 0.14, 0xe9edf0, 2.5));
  return finish(materials, site, R, parts);
}

/** King's Landing: a walled city of small roofs, with the Red Keep on its hill and the Great Sept on another. */
export function kingsLanding(site: Site, materials: Materials, rng: Rng): Holdfast {
  const redStone = 0xb06a53;
  const paleRed = 0xc9927a;
  const redRoof = 0x6e2d27;
  const sandstone = 0xc9b594;
  const R = 0.6;
  const parts: Parts = [ground(0, 0, R * 0.97, 0x9a8769, 0)];

  // Aegon's High Hill, toward the bay; Visenya's across the city; Rhaenys's to the north.
  const keep = { x: R * 0.42, z: R * 0.2 };
  const sept = { x: -R * 0.44, z: R * 0.24 };
  const pit = { x: -R * 0.05, z: -R * 0.56 };
  const hill = 0.1;

  parts.push(...curtain(0, 0, R * 0.92, 0.062, 0.032, sandstone, { lengths: 36, at: 0.2, wave: 0.026, merlon: 0.02 }));
  // The gates: a pair of square towers at each.
  for (const angle of [Math.PI / 2, Math.PI * 1.18, -0.35]) {
    for (const side of [-0.075, 0.075]) {
      const a = angle + side / (R * 0.92);
      parts.push(...spire(Math.cos(a) * R * 0.92, Math.sin(a) * R * 0.92, 0.03, 0.12, sandstone, { crenels: true }, { at: 0.45, tiers: 1, slits: true, sides: 6 }));
    }
  }

  parts.push(crag(keep.x, keep.z, 0.215, hill, 0x8a7861, 0.35, { plateau: 0.78, seed: 3, sides: 15 }));
  parts.push(crag(sept.x, sept.z, 0.14, 0.05, 0x8f7d65, 0.4, { plateau: 0.8, seed: 8 }));
  parts.push(crag(pit.x, pit.z, 0.125, 0.04, 0x86745d, 0.45, { plateau: 0.8, seed: 12 }));

  // The city: houses in rings of streets about the centre, gable to gable,
  // with lanes between the rings and the hills left clear. They come up in a
  // wave spreading outward.
  const plaster = [0xd9c8a8, 0xcdb791, 0xc4aa86, 0xe0d2b6, 0xb99f7c];
  const clay = [0xa8552f, 0x91452a, 0xb7673a, 0x80402a, 0x9c5e3c];
  const clear = (x: number, z: number) =>
    Math.hypot(x - keep.x, z - keep.z) > 0.235 && Math.hypot(x - sept.x, z - sept.z) > 0.16 && Math.hypot(x - pit.x, z - pit.z) > 0.145;
  for (let street = 0; street < 9; street++) {
    const out = R * (0.1 + street * 0.089);
    const count = Math.max(4, Math.floor((2 * Math.PI * out) / 0.062));
    const offset = rng() * 6;
    for (let i = 0; i < count; i++) {
      // Now and then a gap: a square, a lane running out to a gate.
      if (rng() < 0.1) continue;
      const angle = offset + (i / count) * Math.PI * 2;
      const x = Math.cos(angle) * out + between(rng, -0.006, 0.006);
      const z = Math.sin(angle) * out + between(rng, -0.006, 0.006);
      if (!clear(x, z)) continue;
      const w = between(rng, 0.036, 0.056);
      const d = between(rng, 0.026, 0.036);
      const h = between(rng, 0.022, 0.046);
      const when = 0.55 + (out / R) * 0.9 + rng() * 0.2;
      const walls = plaster[Math.floor(rng() * plaster.length)] as number;
      const roof = clay[Math.floor(rng() * clay.length)] as number;
      // Long side to the street, with a little waywardness.
      parts.push(house(x, z, w, d, h, -(angle + Math.PI / 2) + between(rng, -0.12, 0.12), walls, roof, when, { base: 0.012, hipped: rng() < 0.18 }));
      // Here and there a lamp in a window.
      if (i % 7 === 0) parts.push(arrives(lit(block(x, z, 0.008, h * 0.3, 0.008, 0xffb055, { base: 0.012 + h * 0.4 })), { at: when + 0.1, over: 0.3 }));
    }
  }

  // The Red Keep: a curtain wall with seven drum towers, and Maegor's Holdfast within.
  parts.push(...curtain(keep.x, keep.z, 0.135, 0.085, 0.028, redStone, { lengths: 14, at: 1.35, wave: 0.045, base: hill, merlon: 0.016 }));
  for (let i = 0; i < 7; i++) {
    const angle = (i / 7) * Math.PI * 2 + 0.3;
    parts.push(
      ...spire(keep.x + Math.cos(angle) * 0.135, keep.z + Math.sin(angle) * 0.135, 0.031, between(rng, 0.18, 0.28), i % 2 ? redStone : paleRed, { roof: redRoof, pitch: 2.6 }, { at: 1.6 + i * 0.08, tiers: 3, base: hill, windows: true }),
    );
  }
  parts.push(...hall(keep.x, keep.z, 0.1, 0.17, 0.09, paleRed, redRoof, { at: 1.8, base: hill, turn: 0.5, windows: 2 }));
  parts.push(...spire(keep.x - 0.022, keep.z - 0.036, 0.027, 0.4, paleRed, { roof: redRoof, pitch: 3.4 }, { at: 2.25, tiers: 3, base: hill, windows: true }));
  parts.push(...banner(keep.x, keep.z, hill + 0.24, 0.13, 0xcfa53a, 2.85));

  // The Great Sept: a white drum, a dome over it, and seven crystal towers around.
  parts.push(arrives(stone(drum(sept.x, sept.z, 0.072, 0.075, 0xe6dfd0, { base: 0.05, sides: 14 })), { at: 1.5, over: 0.4 }));
  const dome = new THREE.SphereGeometry(0.07, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  dome.translate(sept.x, 0.125, sept.z);
  parts.push(arrives(paint(dome, 0xdcd5c2), { at: 1.8, over: 0.4 }));
  for (let i = 0; i < 7; i++) {
    const angle = (i / 7) * Math.PI * 2;
    parts.push(
      arrives(lit(drum(sept.x + Math.cos(angle) * 0.088, sept.z + Math.sin(angle) * 0.088, 0.009, 0.16, 0x86aebd, { base: 0.05, topRadius: 0.003, sides: 6 })), { at: 2.0 + i * 0.06, over: 0.35 }),
    );
  }

  // The Dragonpit: a ruined dome, open to the sky, its ring of piers still standing.
  parts.push(...curtain(pit.x, pit.z, 0.085, 0.05, 0.022, 0x5b5148, { lengths: 12, at: 1.55, wave: 0.05, base: 0.04, gap: [0.4, 1.5] }));
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * Math.PI * 2;
    parts.push(arrives(stone(drum(pit.x + Math.cos(angle) * 0.085, pit.z + Math.sin(angle) * 0.085, 0.011, between(rng, 0.07, 0.12), 0x554b43, { base: 0.04, sides: 6 })), { at: 1.75 + i * 0.05, over: 0.3 }));
  }

  return finish(materials, site, R, parts);
}

/** Castle Black: timber halls and dark towers in the snow at the foot of the Wall. */
export function castleBlack(site: Site, materials: Materials, rng: Rng): Holdfast {
  const blackStone = 0x45484d;
  const timber = 0x4a3728;
  const snow = 0xdfe8ee;
  const R = 0.36;
  const parts: Parts = [ground(0, 0, R * 0.97, 0xd0d9df, 0)];

  // Low timber halls with snow on their roofs, lamplight in their windows.
  const halls: [x: number, z: number, w: number, d: number, turn: number][] = [
    [-0.12, 0.1, 0.17, 0.075, 0.2],
    [0.14, 0.13, 0.13, 0.065, -0.4],
    [0.02, -0.01, 0.11, 0.085, 0.9],
    [-0.17, -0.07, 0.1, 0.065, 1.3],
  ];
  halls.forEach(([x, z, w, d, turn], i) => parts.push(...hall(x, z, w, 0.055, d, timber, snow, { at: 0.3 + i * 0.12, turn, timber: true, windows: 2, pitch: 0.75, snowed: true })));

  // The towers: the Lord Commander's, the King's, Hardin's, and the rookery.
  parts.push(...spire(0.13, -0.12, 0.052, 0.22, blackStone, { crenels: true }, { at: 0.8, tiers: 2, slits: true }));
  parts.push(...spire(-0.04, -0.18, 0.044, 0.3, blackStone, { roof: 0x2e3035, pitch: 1.9 }, { at: 0.95, tiers: 3, windows: true }));
  parts.push(...spire(-0.2, 0.02, 0.042, 0.18, 0x505358, { crenels: true }, { at: 1.1, tiers: 2, slits: true }));
  parts.push(...spire(0.22, 0.01, 0.036, 0.16, blackStone, { roof: snow, pitch: 1.5 }, { at: 1.2, tiers: 2, windows: true }));

  // A brazier burning in the yard, and the Watch's black banner.
  parts.push(arrives(drum(0.0, 0.16, 0.016, 0.032, 0x2a2a2c, { sides: 6 }), { at: 1.5, over: 0.25 }));
  parts.push(arrives(lit(cone(0.0, 0.16, 0.014, 0.04, 0xff7a22, { base: 0.032, sides: 6 })), { at: 1.65, over: 0.3 }));
  parts.push(...banner(0.13, -0.12, 0.25, 0.11, 0x101012, 1.7));
  void rng;
  return finish(materials, site, R, parts);
}
