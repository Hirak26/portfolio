// The raven's memory: every passage of the record, indexed by its words, and
// ranked against a question with BM25 (Robertson and Walker's Okapi weighting,
// the long-standing baseline of text search).
//
// A passage scores for each of the question's terms it holds: more for a rare
// term than a common one, more for holding it twice than once (but less than
// twice as much), and a little less if the passage is long. Words around a
// passage, such as the employer a deed was done for, count for half.

import type { Passage } from './record';
import { apart, spell, termOf, wordsOf } from './words';

/** A term of a question, and how much it should count: 1 as asked, less for a relation supplied by the raven. */
export interface Wanted {
  term: string;
  weight: number;
}

export interface Hit {
  passage: Passage;
  score: number;
  /** The wanted terms this passage holds. */
  matched: string[];
}

export interface Memory {
  /** How many passages it holds. */
  size: number;
  knows(term: string): boolean;
  /** How rare a term is in the record: the BM25 inverse document frequency. A term the record lacks is rarest of all. */
  rarity(term: string): number;
  /** A term as the record most often writes it: "Kafka" for "kafka". */
  written(term: string): string;
  /** The word of the record a misspelt word was most likely meant for, if one is close enough and is a word that may be mended into. */
  repair(raw: string, may: (term: string) => boolean): { term: string; written: string } | undefined;
  /** Passages for a question, best first. */
  search(wanted: readonly Wanted[], options?: { among?(passage: Passage): boolean; weigh?(passage: Passage): number }): Hit[];
}

/** BM25's two settings: how quickly repeats of a term stop adding, and how much a long passage is marked down. */
const K = 1.4;
const B = 0.5;
/** What a word around a passage counts for, against a word in it. */
const AROUND = 0.5;

export function createMemory(passages: readonly Passage[]): Memory {
  const counts: Map<string, number>[] = [];
  const lengths: number[] = [];
  const holders = new Map<string, number[]>();
  /** Each term's spellings in the record, with how often each is used. */
  const spellings = new Map<string, Map<string, number>>();
  /** Each lower-case spelling in the record, and the term it stands for. */
  const forms = new Map<string, { term: string; count: number; raw: string }>();

  passages.forEach((passage, at) => {
    const count = new Map<string, number>();
    const take = (text: string, worth: number, shown: boolean) => {
      for (const word of wordsOf(text)) {
        if (word.stop) continue;
        count.set(word.term, (count.get(word.term) ?? 0) + worth);
        if (!shown) continue;
        const ways = spellings.get(word.term) ?? new Map<string, number>();
        ways.set(word.raw, (ways.get(word.raw) ?? 0) + 1);
        spellings.set(word.term, ways);
        const form = spell(word.raw);
        const known = forms.get(form);
        if (known) known.count++;
        else forms.set(form, { term: word.term, count: 1, raw: word.raw });
      }
    };
    take(passage.text, 1, true);
    take(passage.around, AROUND, false);
    counts.push(count);
    lengths.push([...count.values()].reduce((sum, value) => sum + value, 0));
    for (const term of count.keys()) {
      const list = holders.get(term);
      if (list) list.push(at);
      else holders.set(term, [at]);
    }
  });

  const size = passages.length;
  const mean = lengths.reduce((sum, value) => sum + value, 0) / Math.max(1, size);
  const rarity = (term: string) => {
    const held = holders.get(term)?.length ?? 0;
    return Math.log(1 + (size - held + 0.5) / (held + 0.5));
  };

  return {
    size,
    knows: (term) => holders.has(term),
    rarity,
    written(term) {
      const ways = spellings.get(term);
      if (!ways) return term;
      let best = term;
      let most = 0;
      for (const [raw, count] of ways) {
        // (Of two spellings used as often, the one with capitals is the name.)
        if (count > most || (count === most && raw !== raw.toLowerCase() && best === best.toLowerCase())) {
          best = raw;
          most = count;
        }
      }
      return best;
    },
    repair(raw, may) {
      const word = spell(raw);
      // Short words are too easily one letter from another word to be mended safely.
      if (word.length < 5 || /\d/.test(word)) return undefined;
      const limit = word.length >= 8 ? 2 : 1;
      let best: { term: string; raw: string; count: number; far: number } | undefined;
      for (const [form, known] of forms) {
        if (form.length < 4 || form[0] !== word[0] || !may(known.term)) continue;
        const far = apart(word, form, limit);
        if (far > limit) continue;
        if (!best || far < best.far || (far === best.far && known.count > best.count)) best = { ...known, far };
      }
      return best && { term: best.term, written: best.raw };
    },
    search(wanted, options = {}) {
      const scores = new Map<number, { score: number; matched: string[] }>();
      // (A term asked for twice is still one term.)
      const once = new Map<string, number>();
      for (const want of wanted) once.set(want.term, Math.max(once.get(want.term) ?? 0, want.weight));
      for (const [term, weight] of once) {
        const worth = rarity(term) * weight;
        for (const at of holders.get(term) ?? []) {
          const passage = passages[at] as Passage;
          if (options.among && !options.among(passage)) continue;
          const held = (counts[at] as Map<string, number>).get(term) as number;
          const part = (held * (K + 1)) / (held + K * (1 - B + (B * (lengths[at] as number)) / mean));
          const entry = scores.get(at) ?? { score: 0, matched: [] };
          entry.score += worth * part;
          entry.matched.push(term);
          scores.set(at, entry);
        }
      }
      return [...scores]
        .map(([at, entry]) => {
          const passage = passages[at] as Passage;
          return { passage, score: entry.score * (options.weigh?.(passage) ?? 1), matched: entry.matched };
        })
        .sort((a, b) => b.score - a.score || passages.indexOf(a.passage) - passages.indexOf(b.passage));
    },
  };
}

/** The term a question word stands for, as the memory would keep it. */
export const termFor = (raw: string) => termOf(spell(raw));
