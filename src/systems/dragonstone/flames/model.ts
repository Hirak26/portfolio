// The flames: a classifier that reads a statement and says how likely it is
// to be true.
//
// It is the baseline of Hirak's Fake News Detection project, written again:
// the text is cleaned, cut into words and pairs of neighbouring words, each
// counted and weighed by how rare it is (TF-IDF), and a logistic regression
// adds up what each one argues. Nothing else. The model is a list of five
// thousand terms with two numbers apiece, small enough to send to a browser
// and simple enough to show its working: what each word pushed, and which way.
//
// Which is also its limit, and the page says so. It has never seen the world,
// only how true and false statements tend to be worded.

export interface Weights {
  /** The terms the model knows: single words, and pairs of words with a space between them. */
  terms: string[];
  /** For each term, how rare it was among the statements learnt from (its inverse document frequency). */
  idf: number[];
  /** For each term, which way it argues and how hard: above zero towards true, below towards false. */
  weights: number[];
  /** What the model believes before reading a word. */
  bias: number;
}

/** One word of a statement as it was given, and the letters of the given text it came from. */
export interface Word {
  word: string;
  from: number;
  to: number;
}

const URL = /http\S+|www\S+|https\S+/g;
const TAG = /<.*?>/g;
const KEPT = /[\p{L}\p{N}_\s.,!?-]/u;
const WORD = /[\p{L}\p{N}_]{2,}/gu;

/**
 * The words of a statement, cleaned as the project cleans them: addresses and
 * tags taken out, every mark but . , ! ? - dropped (so "don't" is read as
 * "dont"), all in lower case. A word is two or more letters or digits.
 */
export function wordsOf(text: string): Word[] {
  // Mark what is to be taken out whole.
  const out = new Uint8Array(text.length);
  for (const pattern of [URL, TAG]) {
    for (const match of text.matchAll(pattern)) out.fill(1, match.index, match.index + match[0].length);
  }
  // The cleaned text, and for each of its letters where in the given text it came from.
  let cleaned = '';
  const origin: number[] = [];
  for (let at = 0; at < text.length; at += 1) {
    const letter = text[at] as string;
    if (out[at] || !KEPT.test(letter)) continue;
    for (const lowered of letter.toLowerCase()) {
      cleaned += lowered;
      for (let unit = 0; unit < lowered.length; unit += 1) origin.push(at);
    }
  }
  const words: Word[] = [];
  for (const match of cleaned.matchAll(WORD)) {
    const end = match.index + match[0].length - 1;
    words.push({ word: match[0], from: origin[match.index] as number, to: (origin[end] as number) + 1 });
  }
  return words;
}

/** The terms of a statement: its words, then each pair of neighbours. */
export function termsOf(words: readonly Word[]): string[] {
  const terms = words.map((word) => word.word);
  for (let at = 0; at + 1 < words.length; at += 1) terms.push(`${(words[at] as Word).word} ${(words[at + 1] as Word).word}`);
  return terms;
}

/** Too short to judge: the project sets aside anything under three words. */
export const FEWEST = 3;

export interface Push {
  term: string;
  /** What it added to the sum: above zero towards true. */
  push: number;
  /** How often it appears in the statement. */
  count: number;
}

export interface Reading {
  /** The chance the model gives that the statement is true, from 0 to 1. With no term it knows, that is only its bias. */
  chance: number;
  /** The sum behind it: the bias and every push added together. */
  sum: number;
  /** How many words the statement has, and how many of its terms the model knows. */
  words: number;
  known: number;
  /** Every known term in the statement and what it pushed, the hardest pushes first. */
  pushes: Push[];
  /** The given text in order, cut into words and what lies between them. A word carries its share of the pushes it took part in; anything else, and a word the model does not know, carries null. */
  pieces: { text: string; push: number | null }[];
}

export interface Model {
  readonly size: number;
  knows(term: string): boolean;
  /** The sparse vector of a statement: for each known term in it, its place in the list and its weight there. Rows are of length one. */
  vector(text: string): { at: number; value: number }[];
  read(text: string): Reading;
}

export const chanceOf = (sum: number) => 1 / (1 + Math.exp(-sum));

/** The weighted counts of a statement's known terms, scaled to length one, as a TF-IDF vectoriser gives them. */
function weigh(terms: readonly string[], places: ReadonlyMap<string, number>, idf: readonly number[]) {
  const counts = new Map<number, number>();
  for (const term of terms) {
    const at = places.get(term);
    if (at !== undefined) counts.set(at, (counts.get(at) ?? 0) + 1);
  }
  let square = 0;
  const row: { at: number; value: number; count: number }[] = [];
  for (const [at, count] of counts) {
    const value = count * (idf[at] as number);
    square += value * value;
    row.push({ at, value, count });
  }
  const length = Math.sqrt(square);
  if (length > 0) for (const entry of row) entry.value /= length;
  return row.sort((a, b) => a.at - b.at);
}

export function createModel(weights: Weights): Model {
  const places = new Map(weights.terms.map((term, at) => [term, at]));

  return {
    size: weights.terms.length,
    knows: (term) => places.has(term),
    vector: (text) => weigh(termsOf(wordsOf(text)), places, weights.idf).map(({ at, value }) => ({ at, value })),

    read(text) {
      const words = wordsOf(text);
      const row = words.length < FEWEST ? [] : weigh(termsOf(words), places, weights.idf);
      const pushes: Push[] = row.map((entry) => ({
        term: weights.terms[entry.at] as string,
        push: entry.value * (weights.weights[entry.at] as number),
        count: entry.count,
      }));
      const byTerm = new Map(pushes.map((push) => [push.term, push]));
      const sum = pushes.reduce((total, push) => total + push.push, weights.bias);

      // Share each push among the words that made it: a word's own, and half of each pair it stands in.
      const share: (number | null)[] = words.map(() => null);
      const give = (at: number, amount: number) => {
        share[at] = (share[at] ?? 0) + amount;
      };
      words.forEach((word, at) => {
        const own = byTerm.get(word.word);
        if (own) give(at, own.push / own.count);
        const next = words[at + 1];
        const pair = next && byTerm.get(`${word.word} ${next.word}`);
        if (pair) {
          give(at, pair.push / pair.count / 2);
          give(at + 1, pair.push / pair.count / 2);
        }
      });

      const pieces: Reading['pieces'] = [];
      let done = 0;
      words.forEach((word, at) => {
        if (word.from > done) pieces.push({ text: text.slice(done, word.from), push: null });
        pieces.push({ text: text.slice(word.from, word.to), push: share[at] ?? null });
        done = word.to;
      });
      if (done < text.length) pieces.push({ text: text.slice(done), push: null });

      return {
        chance: chanceOf(sum),
        sum,
        words: words.length,
        known: pushes.length,
        pushes: pushes.sort((a, b) => Math.abs(b.push) - Math.abs(a.push)),
        pieces,
      };
    },
  };
}
