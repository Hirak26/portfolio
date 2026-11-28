// The other nine places on the map. Each is drawn for a platform of 0.3
// radius and scaled to its site; each part arrives on its own cue.

import * as THREE from 'three/webgpu';
import { arrives, block, cone, drum, paint } from '../../kit/geometry';
import type { Materials } from '../../kit/materials';
import type { Site } from '../../map/geography';
import { between, type Rng } from '../../math/rng';
import {
  FIRELIGHT,
  banner,
  blade,
  broadleaf,
  crag,
  curtain,
  dome,
  finish,
  ground,
  hall,
  hipRoof,
  limb,
  lit,
  planked,
  spire,
  stone,
  tiled,
  type Holdfast,
  type Parts,
} from './kit';
import { Mason } from './mason';

const R = 0.3;
const WATER = 0x2a5a74;

/** The Weirwood: a great white tree with blood-red leaves and a carved face, in the snow beyond the Wall. */
export function weirwood(site: Site, materials: Materials, rng: Rng): Holdfast {
  const bark = 0xece7dc;
  const snow = 0xdfe8ee;
  const parts: Parts = [ground(0, 0, R * 0.97, snow, 0)];
  parts.push(arrives(drum(0, 0, 0.17, 0.03, snow, { topRadius: 0.1, sides: 12 }), { at: 0.15, over: 0.35 }));

  // A ring of standing stones.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.5;
    parts.push(arrives(stone(drum(Math.cos(a) * 0.235, Math.sin(a) * 0.235, 0.016, between(rng, 0.035, 0.06), 0x777b80, { sides: 5 })), { at: 0.3 + i * 0.05, over: 0.3 }));
  }

  // Roots gripping the mound, then the trunk.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.2;
    parts.push(arrives(limb([0, 0.05, 0], [Math.cos(a) * 0.14, 0.022, Math.sin(a) * 0.14], 0.018, 0.006, bark), { at: 0.35, over: 0.4, base: 0.02 }));
  }
  parts.push(arrives(limb([0, 0.03, 0], [0.008, 0.21, 0.004], 0.042, 0.026, bark, 9), { at: 0.45, over: 0.6 }));

  // The face, cut into the trunk and weeping red sap.
  for (const x of [-0.013, 0.013]) parts.push(arrives(lit(block(x, 0.034, 0.011, 0.009, 0.01, 0xa3161a, { base: 0.125 })), { at: 1.0, over: 0.3 }));
  parts.push(arrives(lit(block(0, 0.036, 0.024, 0.006, 0.008, 0x8c1216, { base: 0.098 })), { at: 1.05, over: 0.3 }));

  // Boughs, and the canopy: many small clumps of red leaves, no two the same red.
  const reds = [0x8f171c, 0xa51e23, 0xb7262b, 0x7c1318, 0xc2332f] as const;
  const clump = (x: number, y: number, z: number, at: number, tone: number) => {
    const leaves = new THREE.IcosahedronGeometry(between(rng, 0.027, 0.045), 0);
    leaves.rotateX(rng() * 3);
    leaves.rotateY(rng() * 3);
    leaves.scale(1, 0.7, 1);
    leaves.translate(x, y, z);
    parts.push(arrives(paint(leaves, reds[tone % reds.length] as number), { at, over: 0.35 }));
  };
  const boughs = 7;
  for (let i = 0; i < boughs; i++) {
    const a = (i / boughs) * Math.PI * 2 + 0.4;
    const reach = between(rng, 0.09, 0.15);
    const tip: [number, number, number] = [Math.cos(a) * reach, between(rng, 0.27, 0.34), Math.sin(a) * reach];
    parts.push(arrives(limb([0.006, 0.19, 0.003], tip, 0.016, 0.006, bark), { at: 0.95 + i * 0.06, over: 0.4 }));
    for (let j = 0; j < 6; j++) {
      clump(tip[0] + between(rng, -0.06, 0.06), tip[1] + between(rng, -0.014, 0.045), tip[2] + between(rng, -0.06, 0.06), 1.3 + i * 0.07 + j * 0.03, i + j);
    }
  }
  // The crown, closing the canopy over the trunk.
  for (let j = 0; j < 12; j++) {
    const a = j * 2.4;
    const out = 0.075 * Math.sqrt((j + 0.5) / 12);
    clump(0.005 + Math.cos(a) * out, 0.355 + between(rng, -0.012, 0.03) - out * 0.3, Math.sin(a) * out, 1.75 + j * 0.025, j);
  }

  // Ravens in the branches.
  for (const [x, y, z] of [
    [0.09, 0.3, 0.05],
    [-0.07, 0.32, -0.06],
    [0.02, 0.41, 0.03],
  ] as const) {
    parts.push(arrives(cone(x, z, 0.008, 0.02, 0x0c0c0e, { base: y, sides: 5 }), { at: 2.1, over: 0.25 }));
  }
  return finish(materials, site, R, parts);
}

/** Riverrun: a three-sided castle where two rivers meet, water on every side. */
export function riverrun(site: Site, materials: Materials, rng: Rng): Holdfast {
  const sandstone = 0xc9b48e;
  const redRoof = 0x8f2f2a;
  const parts: Parts = [ground(0, 0, R * 0.97, WATER, 0)];
  // The castle's rock: three-cornered, like the castle.
  parts.push(arrives(stone(drum(0, 0, 0.215, 0.03, 0xa39672, { sides: 3 })), { at: 0.15, over: 0.4 }));

  const corners = [0, 1, 2].map((i) => {
    const a = (i / 3) * Math.PI * 2;
    return [Math.sin(a) * 0.185, Math.cos(a) * 0.185] as const;
  });
  // Walls between the corners.
  corners.forEach(([ax, az], i) => {
    const [bx, bz] = corners[(i + 1) % 3] as readonly [number, number];
    const length = Math.hypot(bx - ax, bz - az);
    const turn = -Math.atan2(bz - az, bx - ax);
    parts.push(arrives(stone(block((ax + bx) / 2, (az + bz) / 2, length, 0.085, 0.03, sandstone, { base: 0.03, turn })), { at: 0.4 + i * 0.12, over: 0.4 }));
    for (let m = 0; m < 6; m++) {
      const f = (m + 0.5) / 6;
      parts.push(arrives(block(ax + (bx - ax) * f, az + (bz - az) * f, 0.018, 0.02, 0.03, sandstone, { base: 0.115, turn }), { at: 0.6 + i * 0.12 + m * 0.02, over: 0.2 }));
    }
  });
  corners.forEach(([x, z], i) => parts.push(...spire(x, z, 0.04, between(rng, 0.2, 0.24), sandstone, { roof: redRoof }, { at: 0.75 + i * 0.12, tiers: 2, base: 0.03, windows: true })));

  parts.push(...hall(0, -0.01, 0.12, 0.12, 0.09, sandstone, redRoof, { at: 1.15, base: 0.03, windows: 2 }));
  parts.push(...spire(0.02, 0.03, 0.03, 0.27, sandstone, { roof: redRoof, pitch: 2.8 }, { at: 1.35, tiers: 3, base: 0.03, windows: true }));
  parts.push(...banner(0, -0.01, 0.2, 0.1, 0x2f55a4, 1.9));

  // The water gate's wheel, and a drawbridge to the bank.
  const wheel = new THREE.CylinderGeometry(0.05, 0.05, 0.014, 12);
  wheel.rotateZ(Math.PI / 2);
  wheel.translate(-0.2, 0.05, 0.02);
  parts.push(arrives(planked(paint(wheel, 0x5a4130)), { at: 1.5, over: 0.4 }));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    parts.push(arrives(block(-0.2, 0.02 + Math.cos(a) * 0.05, 0.03, 0.012, 0.008, 0x49341f, { base: 0.044 + Math.sin(a) * 0.05 }), { at: 1.6, over: 0.3 }));
  }
  parts.push(arrives(planked(block(0.0, 0.24, 0.035, 0.008, 0.1, 0x5a4130, { base: 0.03 })), { at: 1.7, over: 0.3 }));
  // Boats on the river.
  parts.push(arrives(planked(block(0.17, -0.16, 0.05, 0.012, 0.018, 0x6a4a2c, { base: 0.012, turn: 0.6 })), { at: 1.9, over: 0.3 }));
  parts.push(arrives(planked(block(-0.12, -0.2, 0.04, 0.012, 0.016, 0x6a4a2c, { base: 0.012, turn: -0.3 })), { at: 1.95, over: 0.3 }));
  return finish(materials, site, R, parts);
}

/** The Crossroads: an inn where the Kingsroad meets the river road, with its signpost, stable and well. */
export function crossroads(site: Site, materials: Materials, rng: Rng): Holdfast {
  const parts: Parts = [ground(0, 0, R * 0.97, 0x6d7d46, 0)];
  for (const turn of [0.25, 0.25 + Math.PI / 2]) {
    parts.push(arrives(block(0, 0, R * 1.9, 0.004, 0.05, 0xb9a274, { base: 0.012, turn }), { at: 0.15, over: 0.3 }));
  }

  // The inn: two storeys under a red-tiled roof, every window lit.
  parts.push(...hall(-0.1, -0.1, 0.16, 0.085, 0.1, 0xd9cba9, 0x8a3d2a, { at: 0.4, turn: 0.25, windows: 4, pitch: 0.7 }));
  parts.push(...hall(-0.03, -0.17, 0.08, 0.06, 0.07, 0xcbbd9a, 0x8a3d2a, { at: 0.6, turn: 0.25, windows: 2, pitch: 0.7 }));
  parts.push(arrives(stone(drum(-0.17, -0.07, 0.017, 0.17, 0x7b746a, { sides: 6 })), { at: 0.75, over: 0.45 }));
  parts.push(arrives(lit(cone(-0.17, -0.07, 0.011, 0.025, 0xff7a22, { base: 0.17, sides: 5 })), { at: 1.2, over: 0.3 }));

  // The stable, thatched.
  parts.push(...hall(0.12, -0.13, 0.11, 0.05, 0.07, 0x5a4130, 0x8b7a45, { at: 0.8, turn: -0.3, timber: true, pitch: 0.9 }));

  // The signpost at the crossing.
  parts.push(arrives(drum(0.05, 0.05, 0.006, 0.13, 0x3a2a1c, { sides: 5 }), { at: 1.0, over: 0.35 }));
  [0.25, 1.9, -1.2].forEach((turn, i) => {
    const arm = block(0.05 + Math.cos(turn) * 0.03, 0.05 - Math.sin(turn) * 0.03, 0.06, 0.014, 0.004, 0xcdbb95, { base: 0.085 + i * 0.016, turn });
    parts.push(arrives(planked(arm), { at: 1.25 + i * 0.08, over: 0.25 }));
  });
  parts.push(arrives(lit(block(0.05, 0.05, 0.012, 0.014, 0.012, FIRELIGHT, { base: 0.13 })), { at: 1.5, over: 0.25 }));

  // A well, a wagon, and a few trees.
  parts.push(arrives(stone(drum(0.12, 0.1, 0.024, 0.022, 0x8a8479, { sides: 8 })), { at: 1.1, over: 0.3 }));
  parts.push(arrives(tiled(cone(0.12, 0.1, 0.03, 0.025, 0x6a3a2a, { base: 0.055, sides: 6 })), { at: 1.3, over: 0.3 }));
  for (const dx of [-0.018, 0.018]) parts.push(arrives(drum(0.12 + dx, 0.1, 0.003, 0.04, 0x3a2a1c, { base: 0.02, sides: 4 }), { at: 1.2, over: 0.3 }));
  parts.push(arrives(planked(block(-0.1, 0.12, 0.055, 0.018, 0.03, 0x6a4a2c, { base: 0.022, turn: 0.5 })), { at: 1.35, over: 0.3 }));
  for (const [dx, dz] of [
    [-0.02, -0.02],
    [0.02, 0.02],
  ] as const) {
    const wheel = new THREE.CylinderGeometry(0.012, 0.012, 0.005, 8);
    wheel.rotateX(Math.PI / 2);
    wheel.rotateY(0.5);
    wheel.translate(-0.1 + dx, 0.024, 0.12 + dz);
    parts.push(arrives(paint(wheel, 0x2e2118), { at: 1.4, over: 0.25 }));
  }
  const grove: [number, number][] = [
    [0.19, -0.03],
    [-0.2, 0.1],
    [0.02, 0.21],
    [0.2, 0.15],
  ];
  grove.forEach(([x, z], i) => parts.push(...broadleaf(x, z, between(rng, 0.07, 0.1), 1.5 + i * 0.07)));
  return finish(materials, site, R, parts);
}

/** Dragonstone: a black fortress on a volcanic rock, its towers shaped like dragons, the mountain behind it smouldering. */
export function dragonstone(site: Site, materials: Materials, rng: Rng): Holdfast {
  const black = 0x2f3036;
  const ember = 0xff4a12;
  const parts: Parts = [ground(0, 0, R * 0.97, 0x1c1d21, 0)];
  parts.push(arrives(drum(0, 0, 0.25, 0.06, 0x27282d, { topRadius: 0.2, sides: 9 }), { at: 0.15, over: 0.45 }));

  // The Dragonmont, with fire in its crater and running down its flank.
  parts.push(arrives(drum(-0.07, -0.12, 0.13, 0.2, 0x242428, { base: 0.05, topRadius: 0.035, sides: 8 }), { at: 0.35, over: 0.6 }));
  parts.push(arrives(lit(drum(-0.07, -0.12, 0.03, 0.01, ember, { base: 0.25, sides: 8 })), { at: 1.0, over: 0.3 }));
  parts.push(arrives(lit(limb([-0.06, 0.25, -0.1], [-0.02, 0.1, -0.02], 0.006, 0.003, ember, 4)), { at: 1.15, over: 0.5, by: 'lifting', travel: 0.001 }));

  // The castle: a ring of black wall and three dragon towers.
  parts.push(...curtain(0.06, 0.07, 0.105, 0.06, 0.022, black, { lengths: 12, at: 0.6, base: 0.06, merlon: 0.014 }));
  const towers: [number, number, number][] = [
    [0.06, 0.07, 0.34],
    [0.14, 0.02, 0.25],
    [-0.02, 0.13, 0.23],
  ];
  towers.forEach(([x, z, h], i) => {
    parts.push(...spire(x, z, 0.033, h, black, { roof: 0x1b1c20, pitch: 3 }, { at: 0.95 + i * 0.14, tiers: 3, base: 0.06, windows: true }));
    // Wings swept back from each tower, and a horned head thrust forward.
    const top = 0.06 + h * 0.86;
    for (const side of [-1, 1]) {
      parts.push(arrives(limb([x, top, z], [x + side * 0.075, top + 0.05, z - 0.03], 0.012, 0.002, black, 4), { at: 1.75 + i * 0.1, over: 0.4, base: top }));
    }
    parts.push(arrives(limb([x, top + 0.02, z], [x + 0.01, top + 0.045, z + 0.06], 0.014, 0.004, black, 5), { at: 1.85 + i * 0.1, over: 0.35, base: top }));
  });
  // The Stone Drum, and a gate like a dragon's mouth with the forge-light behind it.
  parts.push(...spire(-0.03, 0.02, 0.05, 0.13, black, { crenels: true }, { at: 1.1, tiers: 1, base: 0.06, slits: true }));
  parts.push(arrives(stone(block(0.07, 0.18, 0.07, 0.07, 0.03, black, { base: 0.06 })), { at: 1.3, over: 0.35 }));
  parts.push(arrives(lit(block(0.07, 0.196, 0.03, 0.035, 0.006, ember, { base: 0.06 })), { at: 1.5, over: 0.3 }));
  for (const x of [0.05, 0.09]) parts.push(arrives(lit(block(x, 0.196, 0.008, 0.008, 0.006, 0xffb000, { base: 0.108 })), { at: 1.6, over: 0.3 }));
  void rng;
  return finish(materials, site, R, parts);
}

/** The Citadel: the Hightower on its island, taller than anything else on the map, and the maesters' domes on the bank. */
export function citadel(site: Site, materials: Materials, rng: Rng): Holdfast {
  const white = 0xdcd6c6;
  const parts: Parts = [ground(0, 0, R * 0.97, WATER, 0)];
  const isle = { x: 0.09, z: 0.04 };
  parts.push(arrives(stone(drum(isle.x, isle.z, 0.115, 0.03, 0x8f8a7a, { sides: 10 })), { at: 0.15, over: 0.35 }));
  parts.push(arrives(drum(-0.13, -0.05, 0.14, 0.025, 0xa89d82, { sides: 12 }), { at: 0.2, over: 0.35 }));

  // The Hightower: a black fortress at its foot, then white stone in tiers, each lifted out of the last.
  parts.push(arrives(stone(drum(isle.x, isle.z, 0.078, 0.085, 0x3a3b40, { base: 0.03, sides: 12 })), { at: 0.4, over: 0.4 }));
  let floor = 0.115;
  let radius = 0.056;
  let when = 0.7;
  for (const h of [0.15, 0.15, 0.14, 0.12]) {
    const travel = h * 0.97;
    parts.push(arrives(stone(drum(isle.x, isle.z, radius, h, white, { base: floor, sides: 12 })), { at: when, over: 0.4, by: 'lifting', travel }));
    parts.push(arrives(drum(isle.x, isle.z, radius * 1.1, 0.012, white, { base: floor + h - 0.012, sides: 12 }), { at: when, over: 0.4, by: 'lifting', travel }));
    for (let w = 0; w < 3; w++) {
      const a = (w / 3) * Math.PI * 2 + floor * 9;
      parts.push(
        arrives(lit(block(isle.x + Math.cos(a) * radius, isle.z + Math.sin(a) * radius, 0.009, 0.022, 0.006, FIRELIGHT, { base: floor + h * 0.5, turn: -(a + Math.PI / 2) })), { at: when, over: 0.4, by: 'lifting', travel }),
      );
    }
    floor += h;
    radius *= 0.8;
    when += 0.24;
  }
  // The beacon that guides ships up the Whispering Sound.
  parts.push(arrives(stone(drum(isle.x, isle.z, radius * 1.5, 0.02, white, { base: floor, sides: 10 })), { at: when, over: 0.3 }));
  parts.push(arrives(lit(cone(isle.x, isle.z, radius * 1.1, 0.07, 0xffa233, { base: floor + 0.02, sides: 8 })), { at: when + 0.2, over: 0.4 }));

  // The Citadel proper: domed halls, and a bridge to the island.
  const halls: [number, number, number][] = [
    [-0.15, -0.1, 0.045],
    [-0.08, -0.02, 0.04],
    [-0.2, 0.0, 0.036],
    [-0.11, -0.16, 0.03],
  ];
  halls.forEach(([x, z, r], i) => {
    parts.push(arrives(stone(drum(x, z, r, 0.055, 0xcfc7b4, { base: 0.025, sides: 12 })), { at: 0.6 + i * 0.12, over: 0.35 }));
    parts.push(arrives(dome(x, z, r * 1.03, 0.08, 0x7f9a8e), { at: 0.9 + i * 0.12, over: 0.35 }));
    parts.push(arrives(lit(block(x, z + r, r * 0.4, 0.02, 0.006, FIRELIGHT, { base: 0.04 })), { at: 0.8 + i * 0.12, over: 0.3 }));
  });
  parts.push(arrives(stone(block(-0.005, 0.0, 0.1, 0.012, 0.024, 0xb7ae98, { base: 0.03, turn: -0.3 })), { at: 1.3, over: 0.3 }));
  // The green sphinxes at the gate.
  for (const z of [0.07, 0.11]) parts.push(arrives(block(-0.2, z, 0.022, 0.026, 0.014, 0x4d6b5a, { base: 0.025 }), { at: 1.5, over: 0.3 }));
  parts.push(...broadleaf(-0.05, -0.2, 0.08, 1.6), ...broadleaf(-0.22, -0.11, 0.07, 1.7));
  void rng;
  return finish(materials, site, R, parts);
}

/** The Water Gardens: a Dornish palace of pink marble, pools and fountains under the palms. */
export function waterGardens(site: Site, materials: Materials, rng: Rng): Holdfast {
  const marble = 0xe3ad8e;
  const terracotta = 0xc9683a;
  const parts: Parts = [ground(0, 0, R * 0.97, 0xdcc097, 0)];
  parts.push(arrives(stone(drum(0, 0, 0.25, 0.02, 0xe9cdab, { sides: 8 })), { at: 0.15, over: 0.35 }));

  // Pools, each with a fountain playing.
  const pools: [number, number, number][] = [
    [0.0, 0.13, 0.07],
    [-0.14, 0.03, 0.05],
    [0.14, 0.03, 0.05],
  ];
  pools.forEach(([x, z, r], i) => {
    parts.push(arrives(drum(x, z, r * 1.12, 0.01, 0xf1e2c8, { base: 0.02, sides: 20 }), { at: 0.35 + i * 0.08, over: 0.3 }));
    parts.push(arrives(lit(drum(x, z, r, 0.011, 0x1f6f80, { base: 0.02, sides: 20 })), { at: 0.45 + i * 0.08, over: 0.3 }));
    parts.push(arrives(lit(cone(x, z, 0.007, 0.07, 0x8fd8e4, { base: 0.03, sides: 6 })), { at: 1.5 + i * 0.1, over: 0.4 }));
  });

  // The palace: a domed pavilion flanked by two smaller ones, behind a colonnade.
  const pavilions: [number, number, number][] = [
    [0, -0.1, 0.065],
    [-0.12, -0.11, 0.042],
    [0.12, -0.11, 0.042],
  ];
  pavilions.forEach(([x, z, r], i) => {
    parts.push(arrives(stone(drum(x, z, r, 0.075, marble, { base: 0.02, sides: 12 })), { at: 0.6 + i * 0.1, over: 0.4 }));
    parts.push(arrives(tiled(dome(x, z, r * 1.04, 0.095, terracotta, 1.15)), { at: 0.95 + i * 0.1, over: 0.4 }));
    parts.push(arrives(lit(cone(x, z, 0.006, 0.035, 0xffd27a, { base: 0.095 + r * 1.18, sides: 5 })), { at: 1.3 + i * 0.1, over: 0.3 }));
    // Arched doorways, lamplit.
    for (const a of [Math.PI / 2, Math.PI / 2 + 0.8, Math.PI / 2 - 0.8]) {
      parts.push(arrives(lit(block(x + Math.cos(a) * r, z + Math.sin(a) * r, r * 0.3, 0.04, 0.006, FIRELIGHT, { base: 0.02, turn: -(a + Math.PI / 2) })), { at: 0.6 + i * 0.1, over: 0.4 }));
    }
  });
  for (let i = 0; i < 9; i++) {
    const x = -0.16 + i * 0.04;
    parts.push(arrives(drum(x, -0.02, 0.006, 0.06, 0xf1ddc6, { base: 0.02, sides: 6 }), { at: 1.0 + i * 0.04, over: 0.3 }));
  }
  parts.push(arrives(block(0, -0.02, 0.34, 0.012, 0.022, marble, { base: 0.08 }), { at: 1.4, over: 0.3 }));

  // Palms, and orange trees along the terrace.
  const palms: [number, number][] = [
    [-0.2, 0.13],
    [0.2, 0.13],
    [-0.09, 0.21],
    [0.09, 0.21],
    [0.21, -0.04],
  ];
  palms.forEach(([x, z], i) => {
    const h = between(rng, 0.1, 0.14);
    parts.push(arrives(limb([x, 0.02, z], [x + 0.012, 0.02 + h, z], 0.007, 0.004, 0x7a5f3c, 5), { at: 1.5 + i * 0.07, over: 0.4 }));
    for (let f = 0; f < 6; f++) {
      const a = (f / 6) * Math.PI * 2;
      parts.push(
        arrives(limb([x + 0.012, 0.02 + h, z], [x + 0.012 + Math.cos(a) * 0.045, 0.005 + h, z + Math.sin(a) * 0.045], 0.007, 0.001, 0x3f7a3a, 4), { at: 1.8 + i * 0.07, over: 0.3, base: h }),
      );
    }
  });
  for (const x of [-0.06, 0.06]) parts.push(...broadleaf(x, 0.04, 0.05, 1.9, 0x4c7a2e, 0.02));
  return finish(materials, site, R, parts);
}

/** Braavos: the Titan astride the harbour mouth, and the Iron Bank behind him. */
export function braavos(site: Site, materials: Materials, rng: Rng): Holdfast {
  const granite = 0x5d6165;
  const bronze = 0x4f7566;
  const bank = 0x8e9299;
  const parts: Parts = [ground(0, 0, R * 0.97, 0x245169, 0)];

  // The two rocks he stands astride, and the quay behind.
  for (const x of [-0.115, 0.115]) parts.push(crag(x, 0.13, 0.082, 0.045, 0x50545a, 0.2, { plateau: 0.58, seed: x > 0 ? 4 : 9, sides: 9 }));
  parts.push(arrives(stone(block(0, -0.11, 0.42, 0.02, 0.2, 0x7b7f86)), { at: 0.25, over: 0.35 }));

  // The Titan. Legs of the living rock, shin and thigh; above them a bronze
  // war-skirt, a cuirass, a crested helm with fires for eyes, and one arm
  // raised with a broken sword.
  const tz = 0.13;
  const patina = 0x3d5c50;
  for (const side of [-1, 1]) {
    parts.push(arrives(stone(limb([side * 0.113, 0.04, tz], [side * 0.072, 0.14, tz], 0.031, 0.026, granite, 10)), { at: 0.55, over: 0.5, base: 0.04 }));
    parts.push(arrives(stone(limb([side * 0.072, 0.134, tz], [side * 0.032, 0.232, tz], 0.029, 0.035, granite, 10)), { at: 0.8, over: 0.45, base: 0.13 }));
  }
  const cuirass = new Mason()
    .paint(bronze, 0.82)
    .band(0, 0, 0.07, 0.2, 0.046, 0.264, 18)
    .paint(bronze)
    .band(0, 0, 0.045, 0.258, 0.041, 0.288, 18)
    .band(0, 0, 0.041, 0.288, 0.059, 0.336, 18)
    .band(0, 0, 0.059, 0.336, 0.051, 0.36, 18)
    .band(0, 0, 0.051, 0.36, 0.02, 0.373, 18)
    .band(0, 0, 0.017, 0.37, 0.016, 0.392, 10)
    .paint(patina)
    .band(0, 0, 0.047, 0.256, 0.047, 0.268, 18)
    .build();
  // A chest is broader than it is deep.
  cuirass.scale(1, 1, 0.7);
  cuirass.translate(0, 0, tz);
  parts.push(arrives(cuirass, { at: 1.05, over: 0.5, base: 0.2 }));
  for (const side of [-1, 1]) {
    const pauldron = new THREE.SphereGeometry(0.021, 10, 7);
    pauldron.translate(side * 0.057, 0.352, tz);
    parts.push(arrives(paint(pauldron, patina), { at: 1.4, over: 0.3 }));
  }
  const head = new THREE.SphereGeometry(0.025, 12, 9);
  head.scale(0.9, 1.12, 0.95);
  head.translate(0, 0.414, tz + 0.002);
  parts.push(arrives(paint(head, bronze), { at: 1.5, over: 0.3 }));
  parts.push(arrives(dome(0, tz, 0.0275, 0.414, patina, 1.05), { at: 1.62, over: 0.3 }));
  parts.push(arrives(new Mason().paint(0x8c2f24).box(0, tz - 0.004, 0.006, 0.026, 0.05, 0.436).build(), { at: 1.72, over: 0.3 }));
  for (const x of [-0.0095, 0.0095]) parts.push(arrives(lit(block(x, tz + 0.0235, 0.007, 0.005, 0.005, 0xfff0a0, { base: 0.41 })), { at: 2.0, over: 0.3 }));
  // The sword arm, raised; and the other, fist on hip.
  parts.push(arrives(limb([0.056, 0.35, tz], [0.1, 0.39, tz + 0.008], 0.017, 0.014, bronze, 8), { at: 1.55, over: 0.35, base: 0.34 }));
  parts.push(arrives(limb([0.1, 0.388, tz + 0.008], [0.108, 0.456, tz + 0.016], 0.014, 0.011, bronze, 8), { at: 1.7, over: 0.35, base: 0.38 }));
  parts.push(arrives(new Mason().paint(0x6b6f76).box(0.109, tz + 0.016, 0.034, 0.007, 0.008, 0.456).build(), { at: 1.85, over: 0.3 }));
  parts.push(arrives(limb([0.109, 0.46, tz + 0.016], [0.118, 0.565, tz + 0.02], 0.0065, 0.0045, 0xaab0b6, 4), { at: 1.9, over: 0.4, base: 0.46 }));
  parts.push(arrives(limb([-0.056, 0.35, tz], [-0.088, 0.292, tz + 0.016], 0.017, 0.014, bronze, 8), { at: 1.55, over: 0.35, base: 0.29 }));
  parts.push(arrives(limb([-0.088, 0.294, tz + 0.016], [-0.05, 0.25, tz + 0.03], 0.014, 0.011, bronze, 8), { at: 1.7, over: 0.35, base: 0.25 }));

  // The Iron Bank: a colonnade, a windowless hall, and one lit door.
  parts.push(arrives(stone(block(0, -0.13, 0.19, 0.08, 0.09, bank, { base: 0.02 })), { at: 0.6, over: 0.4 }));
  for (let i = 0; i < 7; i++) parts.push(arrives(drum(-0.084 + i * 0.028, -0.07, 0.008, 0.08, 0xa3a7ad, { base: 0.02, sides: 6 }), { at: 0.85 + i * 0.04, over: 0.3 }));
  parts.push(arrives(tiled(hipRoof(0, -0.115, 0.23, 0.16, 0.04, 0.1, 0x70747b)), { at: 1.25, over: 0.35 }));
  parts.push(arrives(lit(block(0, -0.084, 0.022, 0.045, 0.006, FIRELIGHT, { base: 0.02 })), { at: 1.4, over: 0.3 }));

  // Houses crowding the quay, some domed, and a few masts.
  for (let i = 0; i < 6; i++) {
    const x = (i < 3 ? -0.2 : 0.14) + (i % 3) * 0.03;
    const z = -0.02 + (i % 3) * -0.07 + between(rng, -0.01, 0.01);
    const h = between(rng, 0.04, 0.075);
    parts.push(arrives(stone(block(x, z, 0.035, h, 0.04, i % 2 ? 0xa59a8c : 0x9aa1a6, { base: 0.02 })), { at: 1.0 + i * 0.06, over: 0.3 }));
    if (i % 2) parts.push(arrives(dome(x, z, 0.018, 0.02 + h, 0x6d8a92), { at: 1.2 + i * 0.06, over: 0.3 }));
    else parts.push(arrives(tiled(hipRoof(x, z, 0.04, 0.046, 0.025, 0.02 + h, 0x7a4a3a)), { at: 1.2 + i * 0.06, over: 0.3 }));
  }
  for (const [x, z] of [
    [-0.03, 0.02],
    [0.05, 0.0],
  ] as const) {
    parts.push(arrives(planked(block(x, z, 0.05, 0.012, 0.018, 0x5a4130, { base: 0.012 })), { at: 1.7, over: 0.3 }));
    parts.push(arrives(drum(x, z, 0.003, 0.07, 0x3a2a1c, { base: 0.024, sides: 4 }), { at: 1.8, over: 0.3 }));
  }
  return finish(materials, site, R, parts);
}

/** The Street of Steel: a smithy with its forge alight, anvil, trip-hammer and a rack of new blades. */
export function streetOfSteel(site: Site, materials: Materials, rng: Rng): Holdfast {
  const steel = 0xb9bec4;
  const parts: Parts = [ground(0, 0, R * 0.97, 0x5f5a52, 0)];

  // The smithy, its forge mouth open to the street and burning.
  parts.push(...hall(-0.04, -0.1, 0.19, 0.085, 0.12, 0x6e655c, 0x3b332c, { at: 0.3, pitch: 0.6 }));
  parts.push(arrives(lit(block(-0.04, -0.038, 0.08, 0.05, 0.008, 0xff6a1c, { base: 0.012 })), { at: 0.6, over: 0.35 }));
  parts.push(arrives(stone(drum(-0.11, -0.14, 0.024, 0.23, 0x58524b, { sides: 8 })), { at: 0.5, over: 0.6 }));
  parts.push(arrives(lit(cone(-0.11, -0.14, 0.016, 0.035, 0xff7a22, { base: 0.23, sides: 6 })), { at: 1.15, over: 0.3 }));

  // The anvil on its stump, and the trip-hammer poised over it.
  parts.push(arrives(planked(drum(0.07, 0.06, 0.018, 0.022, 0x4a3526, { sides: 8 })), { at: 0.9, over: 0.3 }));
  parts.push(arrives(block(0.07, 0.06, 0.05, 0.016, 0.02, 0x2e3035, { base: 0.022 }), { at: 1.05, over: 0.3 }));
  parts.push(arrives(block(0.07, 0.06, 0.03, 0.01, 0.016, 0x2e3035, { base: 0.012 }), { at: 1.0, over: 0.3 }));
  parts.push(arrives(drum(0.14, 0.06, 0.007, 0.11, 0x3a2a1c, { sides: 5 }), { at: 1.1, over: 0.35 }));
  parts.push(arrives(limb([0.14, 0.1, 0.06], [0.075, 0.085, 0.06], 0.006, 0.006, 0x3a2a1c, 5), { at: 1.35, over: 0.3, base: 0.085 }));
  parts.push(arrives(block(0.075, 0.06, 0.022, 0.03, 0.022, 0x3c3f45, { base: 0.055 }), { at: 1.5, over: 0.3 }));

  // New blades in the rack, catching the forge-light.
  parts.push(arrives(planked(block(-0.02, 0.13, 0.13, 0.012, 0.02, 0x4a3526)), { at: 1.2, over: 0.3 }));
  for (let i = 0; i < 7; i++) {
    parts.push(arrives(blade(-0.07 + i * 0.017, 0.13, 0.012, between(rng, 0.07, 0.1), 0.008, steel, between(rng, -0.08, 0.08)), { at: 1.4 + i * 0.05, over: 0.3 }));
  }

  // A quenching trough, a grindstone, and two shopfronts across the way.
  parts.push(arrives(planked(block(-0.14, 0.05, 0.06, 0.02, 0.03, 0x3d2c1f, { base: 0.012 })), { at: 1.3, over: 0.3 }));
  parts.push(arrives(lit(block(-0.14, 0.05, 0.05, 0.004, 0.022, 0x1f5f70, { base: 0.03 })), { at: 1.45, over: 0.3 }));
  const grindstone = new THREE.CylinderGeometry(0.022, 0.022, 0.008, 12);
  grindstone.rotateZ(Math.PI / 2);
  grindstone.translate(0.16, 0.034, -0.06);
  parts.push(arrives(paint(grindstone, 0x8d8a84), { at: 1.5, over: 0.3 }));
  parts.push(...hall(0.14, -0.15, 0.07, 0.07, 0.06, 0x5a4130, 0x4a2f25, { at: 0.9, timber: true, windows: 1, turn: 0.2 }));
  parts.push(...hall(0.2, -0.06, 0.06, 0.06, 0.055, 0x6a4a34, 0x4a2f25, { at: 1.0, timber: true, windows: 1, turn: 1.2 }));
  return finish(materials, site, R, parts);
}

/** The Iron Throne: a seat forged from a thousand swords, on its dais among the pillars of the throne room. */
export function ironThrone(site: Site, materials: Materials, rng: Rng): Holdfast {
  const iron = 0x7d8289;
  const parts: Parts = [ground(0, 0, R * 0.97, 0x4b4e55, 0)];
  parts.push(arrives(block(0, 0.1, 0.07, 0.003, 0.3, 0x7a1a1a, { base: 0.012 }), { at: 0.2, over: 0.3 }));

  // The dais.
  const back = -0.06;
  [0.155, 0.12, 0.09].forEach((r, i) => parts.push(arrives(stone(drum(0, back, r, 0.02, 0x6a6d74, { base: i * 0.02, sides: 8 })), { at: 0.25 + i * 0.12, over: 0.3 })));

  // The throne room's pillars; some have lost their tops.
  for (let i = 0; i < 9; i++) {
    const a = Math.PI * 0.75 + (i / 8) * Math.PI * 1.5;
    const x = Math.cos(a) * 0.245;
    const z = Math.sin(a) * 0.245;
    const h = i % 4 === 1 ? between(rng, 0.1, 0.15) : 0.25;
    parts.push(arrives(stone(drum(x, z, 0.014, h, 0x8a8d93, { sides: 8 })), { at: 0.5 + i * 0.05, over: 0.45 }));
    if (h > 0.2) parts.push(arrives(block(x, z, 0.04, 0.012, 0.04, 0x8a8d93, { base: h }), { at: 0.9 + i * 0.05, over: 0.25 }));
  }

  // The seat, and then the swords: a fan of them behind it, more bristling from its arms.
  parts.push(arrives(block(0, back, 0.065, 0.05, 0.06, 0x54575e, { base: 0.06 }), { at: 0.9, over: 0.35 }));
  parts.push(arrives(block(0, back - 0.03, 0.075, 0.17, 0.014, 0x4b4e55, { base: 0.06 }), { at: 1.05, over: 0.4 }));
  const fan = 25;
  for (let i = 0; i < fan; i++) {
    const spread = (i - (fan - 1) / 2) / ((fan - 1) / 2);
    const length = 0.27 - Math.abs(spread) * 0.12 + between(rng, -0.02, 0.02);
    parts.push(
      arrives(blade(spread * 0.03, back - 0.04 - Math.abs(spread) * 0.004, 0.07, length, 0.009, i % 3 ? iron : 0x9aa0a7, -spread * 0.75), {
        at: 1.3 + Math.abs(spread) * 0.5 + (i % 2) * 0.04,
        over: 0.4,
      }),
    );
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      parts.push(arrives(blade(side * 0.04, back - 0.02 + i * 0.016, 0.085, 0.07 + i * 0.008, 0.007, iron, -side * (0.5 + i * 0.12), 0.2 * side), { at: 1.75 + i * 0.05, over: 0.3 }));
    }
  }

  // Braziers either side of the steps.
  for (const x of [-0.1, 0.1]) {
    parts.push(arrives(drum(x, 0.06, 0.008, 0.05, 0x2a2a2c, { sides: 5 }), { at: 1.6, over: 0.3 }));
    parts.push(arrives(drum(x, 0.06, 0.02, 0.012, 0x2a2a2c, { base: 0.05, topRadius: 0.026, sides: 8 }), { at: 1.7, over: 0.25 }));
    parts.push(arrives(lit(cone(x, 0.06, 0.017, 0.045, 0xff7a22, { base: 0.062, sides: 6 })), { at: 1.9, over: 0.35 }));
  }
  return finish(materials, site, R, parts);
}
