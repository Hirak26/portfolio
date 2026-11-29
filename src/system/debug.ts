// Switches for building and checking the site, read from the address bar.
// None of them is needed by a visitor.
//
//   ?t=4.2       hold the realm's clock at 4.2 seconds
//   ?at=<place>  open with the camera already at a place (e.g. winterfell)
//   ?tier=…      scroll | candle | torch | wildfire, overriding detection
//   ?webgl       use the WebGL 2 backend even where WebGPU is available
//   ?mode=…      scroll | realm, overriding the remembered choice
//   ?hold=<id>   let the page tell a headless screenshot when it is ready
//   ?guide=…     voice | silent | off: go straight in that way, without being asked at the door;
//                gate: show the door even in a still
//   ?caption=<passage>:<line>   show one line of the narration, for stills of the caption plate
//   ?haste=8     in silence, run the narration eight times faster, to walk a whole tour quickly
//   ?open        with ?at=<place>: open that place's working system (with ?mode=scroll, over the scroll)
//   ?trouble=…   storm | forced-off | replay: open the Watch with that already let in, a while ago
//                (at the Riverlands: burn | war | snow; at the Water Gardens: storm | trip | dark | rags,
//                or step, which stops the controller on its next change, or text, which shows the program as written)
//                (at the Crossroads: war | reavers | winter | gale)
//                (at King's Landing: write | away | hard | plain | ghosts, or type, which types at a desk; use it with ?later)
//                (at Dragonstone: viper | bronn | hound open a trial already fought, and fight, used with ?later, names a
//                champion and lets the fight run; flames | leak | lore open the flames)
//                (at the Weirwood: kafka | rust | silent | role | mend | post | skills open with a question already asked,
//                trial opens the raven's trial, and type, used with ?later, types a question into the box and sends it)
//                (at Braavos: bytes | steps open an entry's proof with that part unfolded, and &rung=<n> picks the entry;
//                backdate | renumber show the ledger with its first entry rewritten, one step or two;
//                forge | rust | line open the forging bench, with a forgery made or without; coin | clipped open the mint
//                with a coin struck; and, each used with ?later: wallet signs with a stand-in wallet, present saves a coin and
//                hands it back to be tested, ask asks the calendars, explorers asks the block explorers, and copy hands the
//                file at &file=<address> to the file box)
//   ?ask=…       with the Weirwood open: any question, already asked
//   ?file=…      with Braavos open and ?trouble=copy: the address of a file to check against the ledger
//   ?later       with ?hold: the realm does not say when the page is ready; the working system that is open will
//   ?press=…     press the named controls one after another, then photograph the page (see rehearse.ts; use with
//                ?hold and ?later). Only on a page served from this machine.
//   ?rung=12     with the waterworks open: show its ladder from rung 12 (with Braavos open: show that entry of the ledger)
//   ?trace       log what the guide does, and photograph the page when the tour has ended;
//                ?trace=<passage> photographs it a few seconds into that passage instead

import type { PlaceId } from '../content/types';
import type { Tier } from './capabilities';

const params = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);

const tiers: readonly Tier[] = ['scroll', 'candle', 'torch', 'wildfire'];
const tier = params.get('tier');
const mode = params.get('mode');
const freezeAt = params.has('t') ? Number(params.get('t')) : Number.NaN;
const guides = ['voice', 'silent', 'off', 'gate'] as const;
const guide = params.get('guide') as (typeof guides)[number] | null;
const [captionPassage, captionLine] = (params.get('caption') ?? '').split(':');

export const debug = {
  freezeAt: Number.isFinite(freezeAt) ? freezeAt : undefined,
  attend: (params.get('at') ?? undefined) as PlaceId | undefined,
  tier: tiers.includes(tier as Tier) ? (tier as Tier) : undefined,
  forceWebGL: params.has('webgl'),
  mode: mode === 'scroll' || mode === 'realm' ? mode : undefined,
  guide: guide && guides.includes(guide) ? guide : undefined,
  caption: captionPassage ? { passage: captionPassage, line: Number(captionLine) || 0 } : undefined,
  haste: Math.max(1, Number(params.get('haste')) || 1),
  trace: params.has('trace') ? params.get('trace') || 'farewell' : undefined,
  open: params.has('open'),
  trouble: params.get('trouble') ?? undefined,
  rung: params.has('rung') ? Number(params.get('rung')) : undefined,
  later: params.has('later'),
  ask: params.get('ask') ?? undefined,
  file: params.get('file') ?? undefined,
} as const;
