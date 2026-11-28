// The shape of the ground: one function from a table position to a height.
// Coast from the land mask, hills and ranges from noise, and a levelled pad
// with a round shaft at every site where a holdfast will rise. (Rivers are
// painted on, not cut: a channel a few centimetres wide cannot be carved
// cleanly into a relief this coarse.)

import type { PlaceId } from '../../content/types';
import { smoothstep } from '../math/ease';
import { createNoise } from '../math/noise';
import { KINGSROAD, RANGES, SITES, WALL, distanceToPath } from './geography';
import { buildLandMask } from './landMask';

/** Depth of the sea bed below the surface. */
export const SEA_FLOOR = -0.32;
/** Height of open country, and of every levelled building pad. */
export const PLAIN = 0.085;
/** Bottom of the shafts the holdfasts rise out of. */
export const SHAFT_FLOOR = -0.75;
/** How far past its platform a site's levelled ground extends. */
export const PAD_MARGIN = 0.3;

export interface Ground {
  /** Height of the terrain surface at a table position. */
  height(x: number, z: number): number;
  /** 1 on dry land, 0 at sea, soft across the shore. */
  landness(x: number, z: number): number;
  /** 1 on the Kingsroad's centre line, fading to 0 at its verges. */
  road(x: number, z: number): number;
}

export function buildGround(seed = 1): Ground {
  const mask = buildLandMask();
  const noise = createNoise(seed);
  const sites = Object.entries(SITES) as [PlaceId, (typeof SITES)[PlaceId]][];

  // Coastlines sketched with a few dozen points are too smooth to read as
  // coast. Nudging where the mask is read by a noise field frays them.
  const coast = (x: number, z: number) => {
    const wx = noise.fbm(x * 0.9 + 11.3, z * 0.9 - 4.1, 3) * 0.22;
    const wz = noise.fbm(x * 0.9 - 7.7, z * 0.9 + 9.2, 3) * 0.22;
    return mask.sample(x + wx, z + wz);
  };

  const landness = (x: number, z: number) => smoothstep(0.46, 0.62, coast(x, z));

  const road = (x: number, z: number) => 1 - smoothstep(0.02, 0.06, distanceToPath(x, z, KINGSROAD));

  const height = (x: number, z: number) => {
    const m = coast(x, z);
    const land = smoothstep(0.5, 0.78, m);

    let h = SEA_FLOOR + (PLAIN - SEA_FLOOR) * smoothstep(0.3, 0.62, m);
    h += noise.fbm(x * 1.1, z * 1.1, 4) * 0.05 * land;

    for (const range of RANGES) {
      const reach = 1 - smoothstep(0, range.spread, distanceToPath(x, z, range.spine));
      if (reach > 0) {
        const crest = noise.ridged(x * 1.7 + 3.3, z * 1.7 - 1.9, 4);
        h += reach * reach * (0.35 + 0.65 * crest) * range.height * land;
      }
    }

    // Level the ground the Wall stands on.
    if (x > WALL.westX - 0.3 && x < WALL.eastX + 0.3) {
      const strip = (1 - smoothstep(0.16, 0.5, Math.abs(z - WALL.z))) * land;
      h += (PLAIN - h) * strip;
    }

    // Level a pad at every site, with the shaft its holdfast rises through at the centre.
    for (const [, site] of sites) {
      const d = Math.hypot(x - site.at[0], z - site.at[1]);
      if (d < site.radius + 0.02) return SHAFT_FLOOR;
      const padEdge = site.radius + PAD_MARGIN;
      if (d < padEdge + 0.4) h += (PLAIN - h) * (1 - smoothstep(padEdge, padEdge + 0.4, d));
    }

    return h;
  };

  return { height, landness, road };
}
