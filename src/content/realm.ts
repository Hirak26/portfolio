import type { Place, Quote } from './types';

// The map: where each part of the career lives in the realm, in the order the
// guided tour visits it. Quotes are short lines from A Song of Ice and Fire and
// Game of Thrones, each credited, each tied to the engineering by its gloss.

export const realm: Place[] = [
  {
    id: 'winterfell',
    name: 'Winterfell',
    plain: 'Who he is',
    holds: 'The introduction, his portrait in the great hall, and the words of House Modi.',
    quote: {
      text: 'Winter is coming.',
      source: 'Words of House Stark',
      gloss: 'He builds for the failure that has not happened yet.',
    },
  },
  {
    id: 'kings-landing',
    name: "King's Landing",
    plain: 'Software engineering',
    holds: 'Backend services and APIs from CloudFinity and DataVizz, and the collaboration platform.',
    runs:
      'The White Book: one page that three scribes write on at the same moment, each on a copy of their own, kept consistent by a CRDT. ' +
      'Write on it yourself, send a scribe riding off with his copy, lose pages on the road, and watch the copies come to agree.',
    quote: {
      text: 'A Lannister always pays his debts.',
      source: 'Saying of House Lannister',
      gloss: 'So does he. Technical debt is paid down, not handed on.',
    },
  },
  {
    id: 'riverlands',
    name: 'The Riverlands',
    plain: 'Data engineering',
    holds: 'The Kafka, Spark, Hive and Snowflake pipelines built at CloudFinity.',
    runs:
      'The raven network: a live message stream with partitions, consumer lag and backpressure. ' +
      'Burn a rookery and watch the flock rebalance. “Chaos isn’t a pit. Chaos is a ladder.”',
    quote: {
      text: 'Dark wings, dark words.',
      source: 'Saying of the Seven Kingdoms',
      gloss: 'A message is only as good as the network that carries it.',
    },
  },
  {
    id: 'dragonstone',
    name: 'Dragonstone',
    plain: 'AI and machine learning',
    holds:
      'AI evaluation at Mercor, the prediction systems from CloudFinity, the fake-news detector, and the LLM toolkit.',
    runs:
      'Trial by combat: two answers to the same coding task, written in the manner of AI assistants. You name the better, then a test harness runs both in your browser and a rubric rules. ' +
      'And the red priestess’s flames: tell them a rumour, and a model running in your browser says how likely it is to be true, shows which words decided it, and how often it is wrong.',
    quote: {
      text: 'Dracarys.',
      source: 'Daenerys Targaryen',
      gloss: 'A model is a dragon: powerful, and useful only once it answers to you.',
    },
  },
  {
    id: 'the-wall',
    name: 'The Wall',
    plain: 'Security and intrusion detection',
    holds: 'Research at the Purdue University Water Institute on defending industrial control systems.',
    runs:
      'The Watch: live sensor streams from a simulated waterworks, with an anomaly detector standing guard. ' +
      'Launch an attack and count the horn blasts: one for a ranger returning, two for wildlings, three for white walkers.',
    quote: {
      text: 'I am the sword in the darkness. I am the watcher on the walls.',
      source: 'Oath of the Night’s Watch',
      gloss: 'An intrusion detector takes the same vow.',
    },
  },
  {
    id: 'water-gardens',
    name: 'The Water Gardens',
    plain: 'Industrial control and SCADA',
    holds: 'SCADA, HMI and PLC work at the Gary Sanitary District.',
    runs:
      'The waterworks: pumps, wet wells and a bar screen run by ladder logic you can read and step through, with an operator panel beside it.',
    quote: {
      text: 'Unbowed, Unbent, Unbroken.',
      source: 'Words of House Martell',
      gloss: 'A treatment plant cannot go down. Its controls are built to the same words.',
    },
  },
  {
    id: 'crossroads',
    name: 'The Crossroads',
    plain: 'Algorithms: risk-aware routing',
    holds: 'The risk-aware graph routing system.',
    runs:
      'The Kingsroad planner: choose two castles and the engine finds the road, weighing distance against danger as storms move across the map.',
    quote: {
      text: 'Different roads sometimes lead to the same castle.',
      source: 'Jon Snow',
      gloss: 'The engine’s work is choosing which road, when some of them are dangerous.',
    },
  },
  {
    id: 'citadel',
    name: 'The Citadel',
    plain: 'Education and skills',
    holds: 'Purdue University and Indus University, and the maester’s chain: one forged link for each discipline.',
    quote: {
      text: 'A mind needs books as a sword needs a whetstone.',
      source: 'Tyrion Lannister',
    },
  },
  {
    id: 'braavos',
    name: 'Braavos',
    plain: 'Web3',
    holds: 'The Iron Bank’s ledger: the fingerprints of his résumé and of this record, anchored in the Bitcoin blockchain.',
    runs:
      'The Iron Bank’s ledger: the fingerprint of his résumé, and of every line this site says about him, anchored in the Bitcoin blockchain. Check that the copy of the résumé you hold is the one he sealed, ' +
      'follow any line down to the block that holds it, and try to forge one. Sign as a witness, with a wallet or without, and take an iron coin. “Valar dohaeris.”',
    quote: {
      text: 'The Iron Bank will have its due.',
      source: 'Braavosi saying',
      gloss: 'A ledger nobody can quietly rewrite is the whole point of a blockchain.',
    },
  },
  {
    id: 'street-of-steel',
    name: 'The Street of Steel',
    plain: 'How this site is built',
    holds: 'Cloud and DevOps practice, shown on the site’s own build pipeline, tests and performance numbers.',
    quote: {
      text: 'The man who passes the sentence should swing the sword.',
      source: 'Eddard Stark',
      gloss: 'Whoever writes the code ships it and answers for it.',
    },
  },
  {
    id: 'weirwood',
    name: 'The Weirwood',
    plain: 'Ask the Three-Eyed Raven',
    holds: 'An assistant that answers questions about Hirak from his record alone, and shows which passages it drew on.',
    runs:
      'The Three-Eyed Raven: ask whether he has worked with a tool, what he did at a post, or whether he suits a role. A search engine written for this site finds the passages of his record that answer, ' +
      'quotes them word for word, and says so when the record is silent. No language model is involved, so it cannot make anything up.',
    quote: {
      text: 'The past is already written. The ink is dry.',
      source: 'The Three-Eyed Raven',
      gloss: 'It answers from what is written, and says so when the record is silent.',
    },
  },
  {
    id: 'iron-throne',
    name: 'The Iron Throne',
    plain: 'Contact',
    holds: 'Where to send a raven.',
    quote: {
      text: 'The lone wolf dies, but the pack survives.',
      source: 'Eddard Stark',
      gloss: 'He is looking for his next pack.',
    },
  },
];

/** Lines the interface speaks in passing. */
export const asides = {
  unknown: { text: 'You know nothing, Jon Snow.', source: 'Ygritte' },
  assistant: { text: 'That’s what I do: I drink and I know things.', source: 'Tyrion Lannister' },
  uptime: { text: 'There is only one thing we say to Death: ‘Not today.’', source: 'Syrio Forel' },
  demos: { text: 'Words are wind.', source: 'Saying of the Seven Kingdoms' },
  flames: { text: 'The night is dark and full of terrors.', source: 'Melisandre' },
  consensus: { text: 'Power resides where men believe it resides.', source: 'Varys' },
  verified: { text: 'It is known.', source: 'Dothraki saying' },
} satisfies Record<string, Quote>;

export const disclaimer =
  'A fan-made homage. Game of Thrones and A Song of Ice and Fire belong to HBO and George R. R. Martin; ' +
  'this site is not affiliated with or endorsed by them. Every model, shader, sound and line of code here was made for it.';
