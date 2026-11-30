// The working systems: one per place, each a small real program a visitor
// can run. A place's page offers its system; the workshop loads it only when
// it is opened, so nobody downloads a simulator they never look at.

import type { ComponentType } from 'react';
import type { PlaceId } from '../content/types';

export interface SystemProps {
  /** Whether the visitor chose to have sound. A system with sound of its own starts muted otherwise. */
  sound: boolean;
  /** Leave the system and go to another place: a flight on the map, or that place's entry on the scroll. */
  go?(place: PlaceId): void;
  /** What the workshop stands over. On the scroll nothing flies, so a system must not say that it does. */
  over?: 'realm' | 'scroll';
}

export interface System {
  /** What it is called in the realm, and what it is in plain words. */
  name: string;
  plain: string;
  /** The words on the button that opens it. */
  invitation: string;
  load(): Promise<{ default: ComponentType<SystemProps> }>;
}

export const systems: Partial<Record<PlaceId, System>> = {
  'kings-landing': {
    name: 'The White Book',
    plain: 'Three writers on one page, kept consistent by a CRDT',
    invitation: 'Open the White Book',
    load: () => import('./whitebook/Whitebook'),
  },
  riverlands: {
    name: 'The Raven Network',
    plain: 'A partitioned message stream you can break',
    invitation: 'Fly the ravens',
    load: () => import('./ravens/RavenNetwork'),
  },
  dragonstone: {
    name: 'The Trial and the Flames',
    plain: 'A test harness for code, and a text classifier that shows its working',
    invitation: 'Call for a trial',
    load: () => import('./dragonstone/Dragonstone'),
  },
  braavos: {
    name: 'The Iron Bank’s Ledger',
    plain: 'A ledger anchored in Bitcoin: check its proofs, or try to forge it',
    invitation: 'Open the ledger',
    load: () => import('./braavos/Braavos'),
  },
  crossroads: {
    name: 'The Kingsroad Planner',
    plain: 'A routing engine that weighs distance against danger',
    invitation: 'Plan a journey',
    load: () => import('./kingsroad/Planner'),
  },
  'water-gardens': {
    name: 'The Waterworks',
    plain: 'A pump station run by ladder logic you can step through',
    invitation: 'Open the sluices',
    load: () => import('./waterworks/Waterworks'),
  },
  weirwood: {
    name: 'The Three-Eyed Raven',
    plain: 'Ask about Hirak; every answer is quoted from his record',
    invitation: 'Ask the raven',
    load: () => import('./weirwood/Weirwood'),
  },
  'the-wall': {
    name: 'The Watch',
    plain: 'Live intrusion detection on a simulated pump station',
    invitation: 'Man the Wall',
    load: () => import('./watch/WatchRoom'),
  },
};
