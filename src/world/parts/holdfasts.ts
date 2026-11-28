// The holdfasts, modelled in code. Each is assembled from primitives, painted
// per vertex and fused, so a whole castle is three meshes: one for each stage
// of its unfolding. Sizes are in table units; a site's platform is well under
// a unit across, so a tower is a few centimetres wide.
//
// Three places are fully built for the opening: Winterfell, King's Landing and
// Castle Black. The rest stand as waymarks until their own models are made.

import * as THREE from 'three/webgpu';
import type { PlaceId } from '../../content/types';
import { block, cone, drum, fuse, merlons, paint, ringWall, tower } from '../kit/geometry';
import type { Materials } from '../kit/materials';
import type { Site } from '../map/geography';
import { between, mulberry32, seedFrom, type Rng } from '../math/rng';
import type { Holdfast } from './lift';

type Parts = THREE.BufferGeometry[];

/**
 * Turn each stage's loose parts into one painted mesh. Models are drawn for a
 * platform of `drawnFor` radius and scaled to whatever the site really gives
 * them, so a castle can be made larger on the map without redrawing it.
 */
function build(materials: Materials, site: Site, drawnFor: number, ...stages: Parts[]): Holdfast {
  const k = site.radius / drawnFor;
  return {
    stages: stages.map((parts) => {
      const geometry = fuse(parts);
      geometry.scale(k, k, k);
      return new THREE.Mesh(geometry, materials.painted);
    }),
  };
}

/** A four-sided roof over a rectangular building. */
function hipRoof(x: number, z: number, width: number, depth: number, height: number, base: number, colour: number, turn = 0): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(Math.SQRT1_2, height, 4);
  g.rotateY(Math.PI / 4);
  g.scale(width, 1, depth);
  if (turn) g.rotateY(turn);
  g.translate(x, base + height / 2, z);
  return paint(g, colour);
}

/** A pole with a pennant flying from it. */
function banner(x: number, z: number, base: number, height: number, cloth: number): Parts {
  return [
    drum(x, z, 0.006, height, 0x2a211a, { base, sides: 5 }),
    block(x + 0.035, z, 0.07, 0.04, 0.004, cloth, { base: base + height - 0.045 }),
  ];
}

// ---------------------------------------------------------------------------

/** Winterfell: two rings of granite wall, a keep, and a godswood with its heart tree. */
function winterfell(site: Site, materials: Materials, rng: Rng): Holdfast {
  const granite = 0x7d8184;
  const darkGranite = 0x62666a;
  const slate = 0x3b4651;
  const snow = 0xdde6ec;
  const r = 0.56;

  const walls: Parts = [
    drum(0, 0, r * 0.96, 0.012, 0xb4bcc0), // the yard, under snow
    ringWall(0, 0, r * 0.84, 0.085, 0.036, granite),
    ...merlons(0, 0, r * 0.84, 0.085, 30, 0.022, granite),
    ringWall(0, 0, r * 0.54, 0.115, 0.032, darkGranite),
    ...merlons(0, 0, r * 0.54, 0.115, 20, 0.02, darkGranite),
    // The gatehouse, facing south down the Kingsroad.
    block(0, r * 0.84, 0.11, 0.12, 0.07, darkGranite),
  ];

  const towers: Parts = [];
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2 + 0.2;
    towers.push(...tower(Math.cos(angle) * r * 0.84, Math.sin(angle) * r * 0.84, 0.042, between(rng, 0.15, 0.19), granite, { crenels: true }));
  }
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + 0.9;
    towers.push(...tower(Math.cos(angle) * r * 0.54, Math.sin(angle) * r * 0.54, 0.046, between(rng, 0.22, 0.27), darkGranite, { roof: slate }));
  }
  // The Great Keep and the old First Keep beside it.
  towers.push(block(-0.03, -0.03, 0.2, 0.17, 0.14, granite, { turn: 0.3 }));
  towers.push(hipRoof(-0.03, -0.03, 0.22, 0.16, 0.09, 0.17, slate, 0.3));
  towers.push(...tower(0.13, 0.07, 0.062, 0.2, darkGranite, { crenels: true }));

  const crown: Parts = [
    // The bell tower, tallest thing in the castle.
    ...tower(-0.12, 0.1, 0.034, 0.34, granite, { roof: slate, pitch: 3.2 }),
    ...banner(-0.03, -0.03, 0.25, 0.13, 0xe9edf0),
    // Snow lying on the keep's roof ridge.
    block(-0.03, -0.03, 0.12, 0.012, 0.05, snow, { base: 0.245, turn: 0.3 }),
    // The godswood: sentinel pines, and the white heart tree with its red leaves.
    ...[
      [0.16, -0.14],
      [0.21, -0.07],
      [0.1, -0.19],
    ].flatMap(([x, z]) => [
      drum(x as number, z as number, 0.008, 0.03, 0x33251a, { sides: 5 }),
      cone(x as number, z as number, 0.032, 0.1, 0x24382a, { base: 0.025, sides: 7 }),
    ]),
    drum(0.17, -0.13, 0.012, 0.07, 0xe9e5dc, { sides: 6 }),
    (() => {
      const leaves = new THREE.IcosahedronGeometry(0.05, 1);
      leaves.scale(1, 0.7, 1);
      leaves.translate(0.17, 0.095, -0.13);
      return paint(leaves, 0x9d1b1f);
    })(),
  ];

  return build(materials, site, r, walls, towers, crown);
}

/** King's Landing: a walled city of small roofs, with the Red Keep on its hill and the Great Sept on another. */
function kingsLanding(site: Site, materials: Materials, rng: Rng): Holdfast {
  const redStone = 0xa5614c;
  const paleRed = 0xbd8468;
  const redRoof = 0x6a2c24;
  const sandstone = 0xb9a281;
  const r = 0.6;

  // Aegon's High Hill, toward the bay (east and a little south).
  const keep = { x: r * 0.42, z: r * 0.18 };
  const hillTop = 0.1;
  // Visenya's Hill, across the city.
  const sept = { x: -r * 0.42, z: r * 0.22 };

  const city: Parts = [
    drum(0, 0, r * 0.97, 0.012, 0x8d7a60), // streets
    ringWall(0, 0, r * 0.92, 0.055, 0.03, sandstone),
    ...merlons(0, 0, r * 0.92, 0.055, 40, 0.02, sandstone),
    drum(keep.x, keep.z, 0.2, hillTop, 0x7c6952, { topRadius: 0.15, sides: 14 }),
    drum(sept.x, sept.z, 0.13, 0.05, 0x847158, { topRadius: 0.1, sides: 12 }),
  ];
  // Houses: packed between the hills and the wall.
  for (let i = 0; i < 90; i++) {
    const angle = rng() * Math.PI * 2;
    const distance = Math.sqrt(rng()) * r * 0.84;
    const x = Math.cos(angle) * distance;
    const z = Math.sin(angle) * distance;
    if (Math.hypot(x - keep.x, z - keep.z) < 0.22 || Math.hypot(x - sept.x, z - sept.z) < 0.15) continue;
    const w = between(rng, 0.026, 0.05);
    const d = between(rng, 0.026, 0.05);
    const h = between(rng, 0.02, 0.045);
    const turn = rng() * Math.PI;
    city.push(block(x, z, w, h, d, rng() > 0.5 ? 0xcdb897 : 0xbfa582, { base: 0.012, turn }));
    city.push(hipRoof(x, z, w * 1.15, d * 1.15, h * 0.7, 0.012 + h, rng() > 0.4 ? 0xa2522f : 0x8c4329, turn));
  }

  // The Red Keep: a curtain wall with seven drum towers, and Maegor's Holdfast within.
  const redKeep: Parts = [
    ringWall(keep.x, keep.z, 0.13, 0.08, 0.026, redStone, hillTop, 14),
    block(keep.x, keep.z, 0.1, 0.17, 0.09, paleRed, { base: hillTop, turn: 0.5 }),
    hipRoof(keep.x, keep.z, 0.115, 0.105, 0.07, hillTop + 0.17, redRoof, 0.5),
  ];
  for (let i = 0; i < 7; i++) {
    const angle = (i / 7) * Math.PI * 2 + 0.3;
    redKeep.push(
      ...tower(keep.x + Math.cos(angle) * 0.13, keep.z + Math.sin(angle) * 0.13, 0.03, between(rng, 0.16, 0.26), i % 2 ? redStone : paleRed, { roof: redRoof, pitch: 2.6 }, hillTop),
    );
  }
  // The Great Sept: a white drum under a dome.
  redKeep.push(drum(sept.x, sept.z, 0.07, 0.07, 0xe4ddce, { base: 0.05, sides: 14 }));
  const dome = new THREE.SphereGeometry(0.068, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  dome.translate(sept.x, 0.12, sept.z);
  redKeep.push(paint(dome, 0xd9d2c0));

  const crown: Parts = [
    // The Sept's seven crystal towers.
    ...Array.from({ length: 7 }, (_, i) => {
      const angle = (i / 7) * Math.PI * 2;
      return drum(sept.x + Math.cos(angle) * 0.085, sept.z + Math.sin(angle) * 0.085, 0.009, 0.15, 0xcfe7f0, { base: 0.05, topRadius: 0.003, sides: 6 });
    }),
    // The keep's tallest tower, and the king's banner over it.
    ...tower(keep.x - 0.02, keep.z - 0.03, 0.026, 0.36, paleRed, { roof: redRoof, pitch: 3.4 }, hillTop),
    ...banner(keep.x, keep.z, hillTop + 0.23, 0.12, 0xc9a23a),
  ];

  return build(materials, site, r, city, redKeep, crown);
}

/** Castle Black: timber halls and dark towers in the snow at the foot of the Wall. */
function castleBlack(site: Site, materials: Materials, rng: Rng): Holdfast {
  const blackStone = 0x3a3d42;
  const timber = 0x3d2e22;
  const snow = 0xdfe8ee;
  const r = 0.36;

  const yard: Parts = [drum(0, 0, r * 0.96, 0.012, 0xcdd6dc)];
  // Low timber halls with snow on their roofs.
  for (const [x, z, w, d, turn] of [
    [-0.12, 0.1, 0.16, 0.07, 0.2],
    [0.14, 0.12, 0.12, 0.06, -0.4],
    [0.02, -0.02, 0.1, 0.08, 0.9],
    [-0.16, -0.08, 0.09, 0.06, 1.3],
  ] as const) {
    yard.push(block(x, z, w, 0.05, d, timber, { base: 0.012, turn }));
    yard.push(hipRoof(x, z, w * 1.1, d * 1.2, 0.04, 0.062, snow, turn));
  }

  const towers: Parts = [
    ...tower(0.12, -0.12, 0.05, 0.2, blackStone, { crenels: true }), // the Lord Commander's Tower
    ...tower(-0.04, -0.17, 0.042, 0.26, blackStone, { roof: 0x2b2d31, pitch: 1.8 }), // the King's Tower
    ...tower(-0.18, 0.02, 0.04, 0.17, 0x47494d, { crenels: true }), // Hardin's Tower
    ...tower(0.2, 0.0, 0.036, 0.15, blackStone, { crenels: true }),
  ];

  const crown: Parts = [
    ...banner(0.12, -0.12, 0.24, 0.1, 0x0e0e10),
    // A brazier burning in the yard.
    drum(0.0, 0.14, 0.014, 0.03, 0x2a2a2c, { sides: 6 }),
    cone(0.0, 0.14, 0.012, 0.03, 0xff8a2a, { base: 0.03, sides: 6 }),
  ];
  void rng;
  return build(materials, site, r, yard, towers, crown);
}

// ---------------------------------------------------------------------------

/** The stone each waymark's plinth is cut from, and the colour its beacon burns. */
const WAYMARKS: Partial<Record<PlaceId, { stone: number; beacon: number }>> = {
  weirwood: { stone: 0xd8dde0, beacon: 0xd0202a },
  riverlands: { stone: 0x7f8a76, beacon: 0x4aa3dc },
  crossroads: { stone: 0x8a7a5c, beacon: 0xe9a52e },
  dragonstone: { stone: 0x2c2a2b, beacon: 0xff5418 },
  citadel: { stone: 0xb9b3a2, beacon: 0xf5e7a8 },
  'water-gardens': { stone: 0xc9a66f, beacon: 0x2fd0bd },
  braavos: { stone: 0x76808c, beacon: 0x9a92f0 },
  'street-of-steel': { stone: 0x4a4038, beacon: 0xff8424 },
  'iron-throne': { stone: 0x55585e, beacon: 0xc8d6e6 },
};

/**
 * A waymark: a stepped plinth, a brass needle, and a beacon in the place's
 * colour. Stands in for a holdfast whose model has not been built yet.
 */
function waymark(id: PlaceId, site: Site, materials: Materials, beaconMaterial: THREE.Material): Holdfast {
  const look = WAYMARKS[id] ?? { stone: 0x808080, beacon: 0xffffff };
  const r = site.radius;

  const plinth = new THREE.Mesh(
    fuse([
      drum(0, 0, r * 0.9, 0.03, look.stone, { sides: 8 }),
      drum(0, 0, r * 0.62, 0.035, look.stone, { base: 0.03, sides: 8 }),
      drum(0, 0, r * 0.36, 0.04, look.stone, { base: 0.065, sides: 8 }),
    ]),
    materials.painted,
  );

  const needle = new THREE.Mesh(
    fuse([
      drum(0, 0, r * 0.2, 0.36, 0xffffff, { base: 0.105, topRadius: r * 0.07, sides: 4 }),
      cone(0, 0, r * 0.07, 0.06, 0xffffff, { base: 0.465, sides: 4 }),
    ]),
    materials.brass,
  );

  const gem = new THREE.OctahedronGeometry(r * 0.17, 0);
  gem.scale(1, 1.5, 1);
  gem.translate(0, 0.61, 0);
  // Beacons are drawn brighter than white so they glow rather than merely show their colour.
  const colour = new THREE.Color(look.beacon).multiplyScalar(2.6);
  const beacon = new THREE.Mesh(paint(gem, colour), beaconMaterial);

  return { stages: [plinth, needle, beacon] };
}

export interface HoldfastYard {
  build(id: PlaceId, site: Site): Holdfast;
  dispose(): void;
}

export function createHoldfastYard(materials: Materials): HoldfastYard {
  // One unlit, vertex-coloured material shared by every beacon.
  const beaconMaterial = new THREE.MeshBasicNodeMaterial({ vertexColors: true });

  return {
    build(id, site) {
      const rng = mulberry32(seedFrom(id));
      switch (id) {
        case 'winterfell':
          return winterfell(site, materials, rng);
        case 'kings-landing':
          return kingsLanding(site, materials, rng);
        case 'the-wall':
          return castleBlack(site, materials, rng);
        default:
          return waymark(id, site, materials, beaconMaterial);
      }
    },
    dispose() {
      beaconMaterial.dispose();
    },
  };
}
