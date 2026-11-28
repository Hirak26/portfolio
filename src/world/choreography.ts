// The opening, as a schedule. Every part reads its cues from here and poses
// itself for whatever moment it is asked about; nothing is sequenced by
// callbacks. All times are seconds on the world's clock.

import type { PlaceId } from '../content/types';

/** The order the holdfasts rise in: down the continent from the far north, then across the sea. */
export const RISE_ORDER: PlaceId[] = [
  'weirwood',
  'the-wall',
  'winterfell',
  'riverlands',
  'crossroads',
  'braavos',
  'dragonstone',
  'kings-landing',
  'street-of-steel',
  'iron-throne',
  'citadel',
  'water-gardens',
];

export const INTRO = {
  /** The astrolabe lamp catches and brightens. */
  lamp: { start: 0, duration: 1.4 },
  /** The great wheels under the sea spin up, then coast down to their idle turn. */
  wheels: { start: 0.2, duration: 4.2 },
  /** The land rises out of the water. */
  land: { start: 0.8, duration: 2.2 },
  /** The Wall goes up block by block, west to east. */
  wall: { start: 2.3, stagger: 0.04, duration: 0.75 },
  /** Holdfasts climb their shafts one after another. */
  rise: { start: 2.9, stagger: 0.3, duration: 1.15 },
  /** Candles around the rim are lit in turn. */
  candles: { start: 5.4, stagger: 0.16, duration: 0.5 },
  /** The camera reaches its resting view. */
  cameraSettles: 7.2,
  /** The title is revealed. */
  title: 5.9,
  /** Place names appear. */
  labels: 6.9,
  /** Everything has finished moving into place. */
  end: 7.6,
} as const;

/** When a given holdfast starts to rise. */
export function riseStart(id: PlaceId): number {
  const slot = RISE_ORDER.indexOf(id);
  return INTRO.rise.start + Math.max(0, slot) * INTRO.rise.stagger;
}
