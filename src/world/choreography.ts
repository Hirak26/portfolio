// The opening, as a schedule. Every part reads its cues from here and poses
// itself for whatever moment it is asked about; nothing is sequenced by
// callbacks. All times are seconds on the world's clock.
//
// The opening is cut like a title sequence: the lamp catches, then the camera
// visits King's Landing, Winterfell and the Wall in turn, arriving at each as
// it assembles itself, before pulling back to show the whole table while the
// remaining holdfasts come up around it.

import type { PlaceId } from '../content/types';

/** The three places the camera visits, in order, and when each begins to rise. */
export const FEATURED: readonly { id: PlaceId; rise: number }[] = [
  { id: 'kings-landing', rise: 2.3 },
  { id: 'winterfell', rise: 6.5 },
  { id: 'the-wall', rise: 11.3 },
];

/** Everything else rises during the pull-back, in a wave down the continent and then across the sea. */
export const THE_REST: readonly PlaceId[] = [
  'weirwood',
  'riverlands',
  'crossroads',
  'braavos',
  'dragonstone',
  'street-of-steel',
  'iron-throne',
  'citadel',
  'water-gardens',
];

export const INTRO = {
  /** The astrolabe lamp catches and brightens. */
  lamp: { start: 0, duration: 1.4 },
  /** The great wheels under the sea spin up, then coast down to their idle turn. */
  wheels: { start: 0.2, duration: 5.5 },
  /** The land rises out of the water. */
  land: { start: 0.4, duration: 2.0 },
  /** The Wall goes up block by block, west to east. */
  wall: { start: 10.3, stagger: 0.045, duration: 0.8 },
  /** The remaining holdfasts climb their shafts one after another. */
  rest: { start: 13.5, stagger: 0.24 },
  /** Candles around the rim are lit in turn. */
  candles: { start: 14.6, stagger: 0.16, duration: 0.5 },
  /** Place names appear. */
  labels: 16.2,
  /** The camera reaches its resting view. */
  cameraSettles: 16.6,
  /** From here on the opening is over, whatever is still settling. */
  end: 16.8,
} as const;

/** When a given holdfast starts to rise. */
export function riseStart(id: PlaceId): number {
  const featured = FEATURED.find((place) => place.id === id);
  if (featured) return featured.rise;
  return INTRO.rest.start + Math.max(0, THE_REST.indexOf(id)) * INTRO.rest.stagger;
}

/**
 * A moment by which everything has finished moving, however long the last
 * holdfast takes to assemble. Used to stop redrawing shadows.
 */
export const ALL_STILL = INTRO.rest.start + THE_REST.length * INTRO.rest.stagger + 5;
