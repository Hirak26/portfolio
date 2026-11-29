// What the guide says. The Three-Eyed Raven walks a visitor through the
// realm, and this is his script: one passage for the opening, one for each
// place in the order the tour visits them, and a word of farewell.
//
// It is the single source for both the voice and the captions. The voice is
// rendered from it offline (tools/voice/narrate.mjs), and the captions show
// the same lines at the moments the voice speaks them, or at the same pace in
// silence. Change a line here, run `npm run narrate`, and both follow.
//
// Like everything in src/content, the facts come from the résumé. The raven
// may dress them in the story's language; he may not add to them.
//
// (This file is also read directly by the voice tool, outside the bundler, so
// it imports nothing but types.)

import type { PlaceId } from './types';

export type PassageId = 'opening' | PlaceId | 'farewell';

export interface NarrationLine {
  /** The caption: the line as written. */
  text: string;
  /**
   * The line as the voice should be given it, where spelling and speech part
   * ways (acronyms, names from the story, product names).
   */
  say?: string;
  /**
   * For the opening, which is cut to picture: the moment on the world's
   * clock, in seconds, when this line should begin.
   */
  at?: number;
  /** For the opening: the place the camera is on while this is said. */
  shows?: PlaceId;
}

export interface Passage {
  id: PassageId;
  lines: NarrationLine[];
}

export const narrator = {
  name: 'The Three-Eyed Raven',
  /** How the choice is put to a visitor on arrival. */
  invitation: 'The Three-Eyed Raven will walk you through the realm of Hirak Modi.',
} as const;

export const narration: Passage[] = [
  {
    id: 'opening',
    lines: [
      { text: 'I am the Three-Eyed Raven.', at: 0.4 },
      { text: 'King’s Landing, where he builds.', at: 3.2, shows: 'kings-landing' },
      { text: 'Winterfell, where his story begins.', at: 7.9, shows: 'winterfell' },
      { text: 'The Wall, where he keeps the watch.', at: 11.4, shows: 'the-wall' },
      { text: 'This is the realm of Hirak Modi. Come. I will show you all of it.', at: 14.4 },
    ],
  },
  {
    id: 'winterfell',
    lines: [
      { text: 'Winterfell. Every story in this realm begins here.' },
      { text: 'Hirak Modi holds a master’s degree in computer science from Purdue University.' },
      {
        text: 'He builds data pipelines, AI systems, and the controls of a working treatment plant.',
        say: 'He builds data pipelines, A.I. systems, and the controls of a working treatment plant.',
      },
      { text: '“Winter is coming,” say the Starks. He builds for the failure that has not happened yet.' },
    ],
  },
  {
    id: 'kings-landing',
    lines: [
      { text: 'King’s Landing, the seat of his software engineering.' },
      {
        text: 'At CloudFinity he built cloud microservices and APIs in Python and Node.js, on AWS and Kubernetes.',
        say: 'At Cloud Finity he built cloud microservices and A.P.I.s in Python and Node J.S., on A.W.S. and Kubernetes.',
      },
      { text: 'They served thousands of requests a day, with forty percent more throughput.' },
      { text: '“A Lannister always pays his debts.” So does he. Technical debt is paid down, not handed on.' },
    ],
  },
  {
    id: 'riverlands',
    lines: [
      { text: 'The Riverlands, where the data flows.' },
      { text: 'His pipelines ran on Kafka, Spark, Hive and Snowflake.' },
      { text: 'They cut processing latency by sixty to seventy-five percent, and made near real-time analytics possible.' },
      { text: '“Dark wings, dark words.” A message is only as good as the network that carries it.' },
    ],
  },
  {
    id: 'dragonstone',
    lines: [
      { text: 'Dragonstone, where dragons are tamed. Here, the dragons are models.' },
      {
        text: 'At Mercor he designs the tasks that train and test AI coding agents, and judges the code they write.',
        say: 'At Mercor he designs the tasks that train and test A.I. coding agents, and judges the code they write.',
      },
      {
        text: 'Before that, his PyTorch and scikit-learn systems raised model accuracy by fifteen to twenty-five percent.',
        say: 'Before that, his Pie Torch and sigh-kit learn systems raised model accuracy by fifteen to twenty-five percent.',
      },
      {
        text: '“Dracarys.” A dragon is useful only once it answers to you.',
        say: 'Drakaris. A dragon is useful only once it answers to you.',
      },
    ],
  },
  {
    id: 'the-wall',
    lines: [
      { text: 'The Wall. Beyond it, the things that must not get in.' },
      { text: 'At the Purdue University Water Institute he built intrusion detection for industrial control systems.' },
      { text: 'It learns what a plant’s sensors look like in peace, and sounds the horn when they do not.' },
      { text: '“I am the watcher on the walls.” A detector takes the same vow.' },
    ],
  },
  {
    id: 'water-gardens',
    lines: [
      { text: 'The Water Gardens of Dorne, where water is made to obey.' },
      {
        text: 'At the Gary Sanitary District he programs the SCADA screens and PLCs of a working treatment plant.',
        say: 'At the Gary Sanitary District he programs the skayda screens and P.L.C.s of a working treatment plant.',
      },
      { text: 'Pumps, wet wells, lift stations. When one of them faults, he finds out why.' },
      { text: '“Unbowed, Unbent, Unbroken.” A plant that cannot go down is built to the same words.' },
    ],
  },
  {
    id: 'crossroads',
    lines: [
      { text: 'The Crossroads, where a road must be chosen.' },
      { text: 'He built a routing engine that weighs every road’s distance against its danger.' },
      {
        text: 'It is Dijkstra’s search and A-star, with the risk counted into the cost.',
        say: 'It is Dike-stra’s search and A star, with the risk counted into the cost.',
      },
      { text: '“Different roads sometimes lead to the same castle.” His engine chooses which.' },
    ],
  },
  {
    id: 'citadel',
    lines: [
      {
        text: 'The Citadel, where every maester forges his chain: one link for each art he has mastered.',
        say: 'The Citadel, where every mayster forges his chain: one link for each art he has mastered.',
      },
      { text: 'His began at Indus University and was finished at Purdue. It has ten links.' },
      { text: '“A mind needs books as a sword needs a whetstone.”' },
    ],
  },
  {
    id: 'braavos',
    lines: [
      { text: 'Braavos, and the Iron Bank, whose ledger no one may quietly rewrite.' },
      { text: 'Here his record is sealed on a chain that anyone can check. Change one word of it, and the seal breaks.' },
      { text: '“The Iron Bank will have its due.”' },
    ],
  },
  {
    id: 'street-of-steel',
    lines: [
      { text: 'The Street of Steel, where things are made. This realm was forged here.' },
      { text: 'Every castle you have seen was built in code. No model was bought, and no template borrowed.' },
      { text: '“The man who passes the sentence should swing the sword.” Who writes the code ships it, and answers for it.' },
    ],
  },
  {
    id: 'weirwood',
    lines: [
      {
        text: 'The Weirwood. My own tree.',
        say: 'The Weerwood. My own tree.',
      },
      { text: 'Ask me of him here. I answer from his record alone, and where it is silent, so am I.' },
      { text: '“The past is already written. The ink is dry.”' },
    ],
  },
  {
    id: 'iron-throne',
    lines: [
      { text: 'And last, the Iron Throne, where every road in the Seven Kingdoms ends.' },
      { text: '“The lone wolf dies, but the pack survives.” He is looking for his next pack.' },
      { text: 'Send a raven. He will answer.' },
    ],
  },
  {
    id: 'farewell',
    lines: [{ text: 'The realm is yours. Choose any place on the map, and I will tell you what I know of it.' }],
  },
];

/**
 * A fingerprint of a passage as the voice was given it. The rendered audio
 * records the fingerprint it was made from, so a test can tell when the
 * script has moved on and the voice has not.
 */
export function fingerprint(passage: Passage): string {
  const said = passage.lines.map((line) => `${line.say ?? line.text}@${line.at ?? ''}`).join('|');
  // FNV-1a, 32 bits: small, dependency-free, and the same in Node and the browser.
  let hash = 0x811c9dc5;
  for (let i = 0; i < said.length; i++) {
    hash ^= said.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
