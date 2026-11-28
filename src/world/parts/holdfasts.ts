// The register of holdfasts: which model stands at which place. Every model
// is generated in code (see ./models), painted per vertex and fused into one
// mesh whose parts arrive on their own cues.

import type { PlaceId } from '../../content/types';
import { arrives, cone, drum } from '../kit/geometry';
import type { Materials } from '../kit/materials';
import type { Site } from '../map/geography';
import { mulberry32, seedFrom, type Rng } from '../math/rng';
import { castleBlack, kingsLanding, winterfell } from './models/heroes';
import { braavos, citadel, crossroads, dragonstone, ironThrone, riverrun, streetOfSteel, waterGardens, weirwood } from './models/places';
import { finish, lit, stone, type Holdfast, type Parts } from './models/kit';

export type { Holdfast } from './models/kit';

type Builder = (site: Site, materials: Materials, rng: Rng) => Holdfast;

/**
 * A waymark: a stepped plinth, a gilded needle, and a beacon. Stands in for
 * any place whose model has not been built.
 */
function waymark(site: Site, materials: Materials): Holdfast {
  const R = 0.3;
  const parts: Parts = [
    arrives(stone(drum(0, 0, R * 0.9, 0.03, 0x808080, { sides: 8 })), { at: 0.2, over: 0.3 }),
    arrives(stone(drum(0, 0, R * 0.62, 0.035, 0x808080, { base: 0.03, sides: 8 })), { at: 0.35, over: 0.3 }),
    arrives(stone(drum(0, 0, R * 0.36, 0.04, 0x808080, { base: 0.065, sides: 8 })), { at: 0.5, over: 0.3 }),
    arrives(drum(0, 0, R * 0.2, 0.36, 0xc9a24e, { base: 0.105, topRadius: R * 0.07, sides: 4 }), { at: 0.7, over: 0.5 }),
    arrives(lit(cone(0, 0, R * 0.12, 0.09, 0xffffff, { base: 0.465, sides: 4 })), { at: 1.1, over: 0.3 }),
  ];
  return finish(materials, site, R, parts);
}

const BUILDERS: Partial<Record<PlaceId, Builder>> = {
  winterfell,
  'kings-landing': kingsLanding,
  'the-wall': castleBlack,
  weirwood,
  riverlands: riverrun,
  crossroads,
  dragonstone,
  citadel,
  'water-gardens': waterGardens,
  braavos,
  'street-of-steel': streetOfSteel,
  'iron-throne': ironThrone,
};

export function buildHoldfast(id: PlaceId, site: Site, materials: Materials): Holdfast {
  const builder = BUILDERS[id];
  return builder ? builder(site, materials, mulberry32(seedFrom(id))) : waymark(site, materials);
}
