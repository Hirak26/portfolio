// The lay of the land, as data. This is an original, stylised chart drawn for
// this table: it follows the shape fans know (a long continent, a wall across
// the north, a narrow neck, a great bay on the east coast, a desert peninsula
// in the south, a free city across the narrow sea) without tracing any
// published map.
//
// Coordinates are table units. x runs west (−) to east (+); z runs north (−)
// to south (+). Sea level is y = 0.

import type { PlaceId } from '../../content/types';

export type Point = readonly [x: number, z: number];

/** The playing surface inside the table's rim. */
export const BOUNDS = { minX: -6.4, maxX: 6.4, minZ: -12.15, maxZ: 12.15 } as const;

/** Where the Wall crosses the continent. */
export const WALL = { z: -9.2, westX: -3.55, eastX: 3.0 } as const;

/** The continent's coast, clockwise from the north-east. It runs off the table's northern edge. */
export const MAINLAND: Point[] = [
  [3.2, -12.6],
  [3.3, -10.5],
  [3.0, -9.2], // the Wall's eastern end
  [3.4, -8.2],
  [2.9, -7.0],
  [3.3, -6.0],
  [2.6, -5.0],
  [2.2, -4.2], // the Bite
  [1.2, -3.6],
  [1.0, -3.0], // the Neck, east side
  [1.9, -2.6],
  [3.3, -2.4], // the Fingers
  [3.6, -1.6],
  [3.2, -0.6],
  [2.4, -0.3], // Bay of Crabs
  [2.9, 0.4],
  [3.3, 1.0],
  [2.3, 1.9], // Blackwater Bay, north shore
  [1.9, 2.7],
  [2.6, 3.2],
  [3.4, 3.6],
  [3.6, 4.6],
  [3.0, 5.4], // Cape Wrath
  [2.2, 5.9], // Sea of Dorne
  [3.0, 6.6],
  [4.0, 7.6], // the Broken Arm
  [3.6, 8.6],
  [2.4, 9.3],
  [1.0, 9.6],
  [-0.4, 9.2],
  [-1.4, 8.6],
  [-2.2, 8.8],
  [-3.0, 8.2], // Whispering Sound
  [-3.5, 7.2],
  [-4.2, 6.2],
  [-4.4, 5.0],
  [-3.9, 3.9],
  [-4.5, 2.8], // the Westerlands
  [-4.6, 1.6],
  [-4.0, 0.6],
  [-3.2, 0.1], // Ironman's Bay
  [-3.6, -0.8],
  [-3.0, -1.6],
  [-4.0, -2.2], // Cape Kraken
  [-3.0, -2.8],
  [-1.6, -3.0], // the Neck, west side
  [-2.0, -3.8],
  [-3.4, -4.4],
  [-4.4, -5.2],
  [-4.6, -6.4],
  [-4.0, -7.4],
  [-4.6, -8.4], // Bay of Ice
  [-3.6, -9.2], // the Wall's western end
  [-4.2, -10.4],
  [-4.0, -12.6],
];

/** The western shore of the eastern continent, running off the table's east edge. */
export const ESSOS: Point[] = [
  [6.9, -6.4],
  [5.7, -5.4],
  [4.95, -4.3], // the lagoon city
  [5.45, -3.1],
  [5.95, -2.0],
  [5.35, -0.8],
  [5.85, 0.6],
  [5.5, 2.2],
  [6.0, 3.6],
  [5.6, 5.0],
  [6.9, 6.0],
];

/** Islands, as centre, radii and a turn of the ellipse. */
export const ISLANDS: { at: Point; rx: number; rz: number; turn: number }[] = [
  { at: [3.95, 1.5], rx: 0.42, rz: 0.34, turn: 0.4 }, // Dragonstone
  { at: [4.25, 4.35], rx: 0.26, rz: 0.4, turn: -0.2 }, // Tarth
  { at: [-3.95, 9.05], rx: 0.46, rz: 0.26, turn: 0.2 }, // the Arbor
  { at: [4.25, -7.1], rx: 0.3, rz: 0.48, turn: 0.3 }, // Skagos
  { at: [-5.15, -7.5], rx: 0.3, rz: 0.22, turn: 0 }, // Bear Island
  { at: [-5.0, -0.55], rx: 0.24, rz: 0.34, turn: 0.5 }, // Iron Islands
  { at: [-5.45, 0.25], rx: 0.2, rz: 0.26, turn: -0.4 },
  { at: [-4.75, 0.35], rx: 0.16, rz: 0.2, turn: 0.1 },
];

/** Rivers, source to mouth. They are carved below sea level, so the sea fills them. */
export const RIVERS: Point[][] = [
  // The Trident's three forks, meeting above the Bay of Crabs.
  [
    [-2.1, 0.5],
    [-1.2, 0.15],
    [-0.2, -0.3],
    [0.35, -0.55],
    [1.5, -0.45],
    [2.5, -0.3],
  ],
  [
    [-1.3, -1.7],
    [-0.5, -1.2],
    [0.35, -0.55],
  ],
  [
    [0.2, -2.9],
    [0.5, -1.8],
    [0.35, -0.55],
  ],
  // The White Knife, down to the Bite.
  [
    [-0.1, -7.4],
    [0.6, -5.8],
    [1.0, -4.6],
    [1.5, -3.8],
  ],
  // The Blackwater Rush.
  [
    [-2.0, 1.5],
    [-0.6, 2.1],
    [0.8, 2.5],
    [2.0, 2.6],
  ],
  // The Mander.
  [
    [0.1, 4.3],
    [-1.4, 4.9],
    [-2.8, 5.3],
    [-4.4, 5.6],
  ],
  // The Greenblood.
  [
    [1.3, 8.0],
    [2.4, 8.7],
    [3.3, 9.0],
  ],
];

/** Mountain ranges: a spine, how far the range spreads either side of it, and its height. */
export const RANGES: { spine: Point[]; spread: number; height: number }[] = [
  { spine: [[-3.3, -11.9], [-2.6, -10.6], [-2.3, -9.9]], spread: 0.9, height: 0.75 }, // the Frostfangs
  { spine: [[-2.9, -8.5], [-2.3, -7.6], [-2.2, -6.9]], spread: 0.7, height: 0.5 }, // northern mountains
  { spine: [[1.7, -2.1], [2.4, -1.5], [2.9, -1.0]], spread: 0.6, height: 0.62 }, // Mountains of the Moon
  { spine: [[-3.7, 0.9], [-3.4, 1.9], [-3.6, 2.7]], spread: 0.55, height: 0.36 }, // the Westerlands
  { spine: [[-0.7, 6.3], [0.6, 6.7], [1.9, 7.1]], spread: 0.6, height: 0.55 }, // the Red Mountains
  { spine: [[2.6, 4.2], [3.0, 4.8]], spread: 0.4, height: 0.26 }, // Stormlands hills
];

/** The Kingsroad, from the Wall to the capital. */
export const KINGSROAD: Point[] = [
  [0.3, -9.0],
  [-0.2, -7.6],
  [-0.9, -6.3],
  [-0.7, -4.8],
  [-0.25, -3.2],
  [0.3, -1.9],
  [0.9, -0.9],
  [1.2, 0.6],
  [1.5, 2.3],
];

export interface Site {
  at: Point;
  /** Radius of the round platform the holdfast stands on. */
  radius: number;
}

/** Where each stop stands, and how much ground it takes. */
export const SITES: Record<PlaceId, Site> = {
  weirwood: { at: [-0.8, -10.9], radius: 0.5 },
  'the-wall': { at: [0.3, -8.38], radius: 0.55 },
  winterfell: { at: [-0.9, -6.3], radius: 0.9 },
  riverlands: { at: [-1.65, -0.55], radius: 0.55 },
  crossroads: { at: [0.9, -1.05], radius: 0.48 },
  'kings-landing': { at: [1.5, 2.3], radius: 1.0 },
  'street-of-steel': { at: [-0.5, 3.55], radius: 0.5 },
  'iron-throne': { at: [1.25, 4.75], radius: 0.5 },
  dragonstone: { at: [3.95, 1.5], radius: 0.52 },
  citadel: { at: [-2.85, 7.45], radius: 0.55 },
  'water-gardens': { at: [2.9, 8.2], radius: 0.58 },
  braavos: { at: [5.3, -3.75], radius: 0.55 },
};

/** Shortest distance from a point to a polyline. */
export function distanceToPath(x: number, z: number, path: readonly Point[]): number {
  let best = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, az] = path[i] as Point;
    const [bx, bz] = path[i + 1] as Point;
    const dx = bx - ax;
    const dz = bz - az;
    const lengthSq = dx * dx + dz * dz;
    const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lengthSq));
    const px = ax + dx * t - x;
    const pz = az + dz * t - z;
    const d = px * px + pz * pz;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

/**
 * Round a polygon's corners by repeatedly cutting them (Chaikin's scheme), so
 * a coast sketched with a few dozen points becomes a smooth curve.
 */
export function smoothClosed(points: readonly Point[], rounds = 2): Point[] {
  let current = points.slice();
  for (let r = 0; r < rounds; r++) {
    const next: Point[] = [];
    for (let i = 0; i < current.length; i++) {
      const [ax, az] = current[i] as Point;
      const [bx, bz] = current[(i + 1) % current.length] as Point;
      next.push([ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25], [ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75]);
    }
    current = next;
  }
  return current;
}

/** An island's outline as a polygon. */
export function ellipse(at: Point, rx: number, rz: number, turn: number, steps = 20): Point[] {
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  return Array.from({ length: steps }, (_, i) => {
    const angle = (i / steps) * Math.PI * 2;
    const ex = Math.cos(angle) * rx;
    const ez = Math.sin(angle) * rz;
    return [at[0] + ex * cos - ez * sin, at[1] + ex * sin + ez * cos] as const;
  });
}
