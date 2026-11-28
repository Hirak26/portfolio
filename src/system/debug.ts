// Switches for building and checking the site, read from the address bar.
// None of them is needed by a visitor.
//
//   ?t=4.2       hold the realm's clock at 4.2 seconds
//   ?at=<place>  open with the camera already at a place (e.g. winterfell)
//   ?tier=…      scroll | candle | torch | wildfire, overriding detection
//   ?webgl       use the WebGL 2 backend even where WebGPU is available
//   ?mode=…      scroll | realm, overriding the remembered choice
//   ?hold=<id>   let the page tell a headless screenshot when it is ready

import type { PlaceId } from '../content/types';
import type { Tier } from './capabilities';

const params = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);

const tiers: readonly Tier[] = ['scroll', 'candle', 'torch', 'wildfire'];
const tier = params.get('tier');
const mode = params.get('mode');
const freezeAt = params.has('t') ? Number(params.get('t')) : Number.NaN;

export const debug = {
  freezeAt: Number.isFinite(freezeAt) ? freezeAt : undefined,
  attend: (params.get('at') ?? undefined) as PlaceId | undefined,
  tier: tiers.includes(tier as Tier) ? (tier as Tier) : undefined,
  forceWebGL: params.has('webgl'),
  mode: mode === 'scroll' || mode === 'realm' ? mode : undefined,
} as const;
