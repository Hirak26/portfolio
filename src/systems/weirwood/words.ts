// Words, as the raven's memory keeps them.
//
// A question and a passage of the record can only be matched if "pipelines"
// and "pipeline", "evaluated" and "evaluating", "Node.js" and "nodejs" come
// out as the same word. So text is cut into tokens, each token is given one
// spelling, and that spelling is reduced to its stem by Porter's algorithm
// (M. F. Porter, 1980), written out below with one rule taken from his later
// revision.
//
// Every word keeps the place it was cut from, so that a passage can be shown
// with the words that matched marked in it.

export interface Word {
  /** The word as written. */
  raw: string;
  /** The form it is remembered and matched by. */
  term: string;
  /** Where it stands in the text it was cut from. */
  start: number;
  end: number;
  /** Too common to carry meaning: "the", "of", "does". Kept so that phrases can still be matched in order. */
  stop: boolean;
}

/** Words that say nothing by themselves. */
const STOP = new Set(
  (
    'a an the and or but if then than so of in on at by for from to with without into onto over under about as ' +
    'is are was were be been being am do does did done doing have has had having will would can could should may might must shall ' +
    'i me my we us our you your he him his himself she her it its they them their this that these those there here ' +
    'what which who whom whose when where why how not no nor only just also too very more most much many some any each every all both ' +
    'either neither such own same other another s t re ve ll d m hirak modi mr up out off again once ' +
    'between during since until till while within across among via per versus vs after'
  ).split(' '),
);

/** Spellings that mean the same thing as another, set to that one before anything else is done. */
const SAME: Record<string, string> = {
  'c++': 'cpp',
  'c#': 'csharp',
  '.net': 'dotnet',
  'a*': 'astar',
  'ci/cd': 'cicd',
  k8s: 'kubernetes',
  postgres: 'postgresql',
  psql: 'postgresql',
  node: 'nodejs',
  js: 'javascript',
  ts: 'typescript',
  sklearn: 'scikit',
  mongo: 'mongodb',
  dynamo: 'dynamodb',
  tf: 'tensorflow',
  db: 'database',
  dbs: 'database',
  apis: 'api',
  llms: 'llm',
  plcs: 'plc',
  hmis: 'hmi',
  rtus: 'rtu',
  websocket: 'websockets',
  cv: 'resume',
  uni: 'university',
  masters: 'master',
  bachelors: 'bachelor',
  genai: 'llm',
};

/**
 * Words the stemmer must leave alone, or would get wrong. Names of things
 * ("AWS" is not the plural of "aw"), and a few pairs it would wrongly make one
 * ("engine" and "engineer" share Porter's stem).
 */
const WHOLE: Record<string, string> = {
  aws: 'aws',
  ids: 'ids',
  ics: 'ics',
  sqs: 'sqs',
  rds: 'rds',
  redis: 'redis',
  kubernetes: 'kubernetes',
  pandas: 'pandas',
  postgresql: 'postgresql',
  nodejs: 'nodejs',
  express: 'express',
  analysis: 'analysis',
  engine: 'engine',
  engines: 'engine',
  engineer: 'engineer',
  engineers: 'engineer',
  engineering: 'engineer',
  engineered: 'engineer',
  university: 'university',
  universities: 'university',
  built: 'build',
  wrote: 'write',
  written: 'write',
  ran: 'run',
  taught: 'teach',
  led: 'lead',
  made: 'make',
  won: 'win',
  studied: 'studi',
  news: 'news',
  series: 'series',
  mercor: 'mercor',
  gary: 'gary',
  indus: 'indus',
  ios: 'ios',
};

const TOKEN = /c\+\+|c#|\.net\b|node[ .]?js\b|[a-z]+\.(?:js|io)\b|a\*|ci\/cd|\d+(?:\.\d+)?[\p{L}]*|[\p{L}][\p{L}\p{N}]*/giu;

/** One spelling for a token: lower case, without accents, and through the table of same things. */
export function spell(raw: string): string {
  const lower = raw
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
  if (/^node[ .]?js$/.test(lower)) return 'nodejs';
  if (/^[a-z]+\.(js|io)$/.test(lower)) return lower.replace('.', '');
  return SAME[lower] ?? lower;
}

/** The stem a spelling is remembered by. */
export function termOf(spelling: string): string {
  // (Nothing with a number in it, and nothing ending in "js", is a plural.)
  return WHOLE[spelling] ?? (/\d|js$/.test(spelling) ? spelling : stem(spelling));
}

/**
 * Cut a text into its words. Single letters are dropped, except a capital C
 * or R standing alone, which in this record are languages.
 */
export function wordsOf(text: string): Word[] {
  const words: Word[] = [];
  for (const match of text.matchAll(TOKEN)) {
    const raw = match[0];
    if (raw.length === 1 && raw !== 'C' && raw !== 'R') continue;
    // (Go, the language, is written with a capital in the middle of a sentence; "go" the verb is not.)
    const spelling = raw === 'Go' && match.index > 0 ? 'golang' : spell(raw);
    words.push({ raw, term: termOf(spelling), start: match.index, end: match.index + raw.length, stop: STOP.has(spelling) && raw !== 'C' && raw !== 'R' });
  }
  return words;
}

/** The words of a text that carry meaning, as terms. */
export function termsOf(text: string): string[] {
  return wordsOf(text)
    .filter((word) => !word.stop)
    .map((word) => word.term);
}

// Porter's stemmer.

const vowels = 'aeiou';

/** Whether the letter at a place is a consonant (y is one after a vowel or at the start). */
function consonant(word: string, at: number): boolean {
  const letter = word[at] as string;
  if (vowels.includes(letter)) return false;
  if (letter === 'y') return at === 0 || !consonant(word, at - 1);
  return true;
}

/** Porter's measure: how many vowel-consonant sequences a stem holds. */
function measure(word: string): number {
  let count = 0;
  let at = 0;
  while (at < word.length && consonant(word, at)) at++;
  while (at < word.length) {
    while (at < word.length && !consonant(word, at)) at++;
    if (at >= word.length) break;
    count++;
    while (at < word.length && consonant(word, at)) at++;
  }
  return count;
}

function hasVowel(word: string): boolean {
  for (let at = 0; at < word.length; at++) if (!consonant(word, at)) return true;
  return false;
}

const doubled = (word: string) => word.length >= 2 && word.at(-1) === word.at(-2) && consonant(word, word.length - 1);

/** Ends consonant-vowel-consonant, the last not w, x or y: "hop", "fil". */
function shortEnd(word: string): boolean {
  const end = word.length - 1;
  if (end < 2) return false;
  return consonant(word, end) && !consonant(word, end - 1) && consonant(word, end - 2) && !'wxy'.includes(word[end] as string);
}

const STEP2: [string, string][] = [
  ['ational', 'ate'],
  ['tional', 'tion'],
  ['enci', 'ence'],
  ['anci', 'ance'],
  ['izer', 'ize'],
  ['abli', 'able'],
  ['alli', 'al'],
  ['entli', 'ent'],
  ['eli', 'e'],
  ['ousli', 'ous'],
  ['ization', 'ize'],
  ['ation', 'ate'],
  ['ator', 'ate'],
  ['alism', 'al'],
  ['iveness', 'ive'],
  ['fulness', 'ful'],
  ['ousness', 'ous'],
  ['aliti', 'al'],
  ['iviti', 'ive'],
  ['biliti', 'ble'],
];

const STEP3: [string, string][] = [
  ['icate', 'ic'],
  ['ative', ''],
  ['alize', 'al'],
  ['iciti', 'ic'],
  ['ical', 'ic'],
  ['ful', ''],
  ['ness', ''],
];

const STEP4 = ['al', 'ance', 'ence', 'er', 'ic', 'able', 'ible', 'ant', 'ement', 'ment', 'ent', 'ion', 'ou', 'ism', 'ate', 'iti', 'ous', 'ive', 'ize'];

/** Of the endings in a table, the longest the word has. */
function longest<T extends string | [string, string]>(word: string, table: readonly T[]): T | undefined {
  let found: T | undefined;
  let length = 0;
  for (const entry of table) {
    const ending = typeof entry === 'string' ? entry : entry[0];
    if (ending.length > length && word.endsWith(ending)) {
      found = entry;
      length = ending.length;
    }
  }
  return found;
}

export function stem(word: string): string {
  if (word.length < 3) return word;
  let w = word;

  // 1a: plurals.
  if (w.endsWith('sses')) w = w.slice(0, -2);
  else if (w.endsWith('ies')) w = w.slice(0, -2);
  else if (!w.endsWith('ss') && w.endsWith('s')) w = w.slice(0, -1);

  // 1b: -eed, -ed, -ing.
  if (w.endsWith('eed')) {
    if (measure(w.slice(0, -3)) > 0) w = w.slice(0, -1);
  } else {
    const ending = w.endsWith('ed') ? 2 : w.endsWith('ing') ? 3 : 0;
    if (ending && hasVowel(w.slice(0, -ending))) {
      w = w.slice(0, -ending);
      if (w.endsWith('at') || w.endsWith('bl') || w.endsWith('iz')) w += 'e';
      else if (doubled(w) && !'lsz'.includes(w.at(-1) as string)) w = w.slice(0, -1);
      else if (measure(w) === 1 && shortEnd(w)) w += 'e';
    }
  }

  // 1c: a final y after a consonant becomes i. (This is the rule of Porter's later revision. His first turned any
  // final y after a vowel anywhere, and so parted "employed" from "employer", and "deployed" from "deployment".)
  if (w.length > 2 && w.endsWith('y') && consonant(w, w.length - 2)) w = `${w.slice(0, -1)}i`;

  // 2 and 3: double endings to single ones, where something of a stem is left.
  for (const table of [STEP2, STEP3]) {
    const found = longest(w, table);
    if (found && measure(w.slice(0, -found[0].length)) > 0) w = w.slice(0, -found[0].length) + found[1];
  }

  // 4: the remaining endings, where a good deal of a stem is left.
  const last = longest(w, STEP4);
  if (last) {
    const left = w.slice(0, -last.length);
    if (measure(left) > 1 && (last !== 'ion' || left.endsWith('s') || left.endsWith('t'))) w = left;
  }

  // 5: a final e, and a doubled l.
  if (w.endsWith('e')) {
    const left = w.slice(0, -1);
    const m = measure(left);
    if (m > 1 || (m === 1 && !shortEnd(left))) w = left;
  }
  if (measure(w) > 1 && doubled(w) && w.endsWith('l')) w = w.slice(0, -1);

  return w;
}

/**
 * How far apart two spellings are: the fewest letters to add, drop, change or
 * swap with a neighbour to turn one into the other (the optimal string
 * alignment distance). Gives up, with a number over the limit, once the
 * limit is passed.
 */
export function apart(a: string, b: string, limit = 2): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let before: number[] = [];
  let row = Array.from({ length: b.length + 1 }, (_, at) => at);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min((row[j] as number) + 1, (next[j - 1] as number) + 1, (row[j - 1] as number) + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) value = Math.min(value, (before[j - 2] as number) + 1);
      next.push(value);
      if (value < least) least = value;
    }
    if (least > limit) return limit + 1;
    before = row;
    row = next;
  }
  return row[b.length] as number;
}
