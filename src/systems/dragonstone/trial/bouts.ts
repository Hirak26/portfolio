// The three bouts: each a task, its requirements, two answers, and the checks
// that try them. The tasks and answers were written for this page. In every
// bout one answer reads better than it is; which one is not always the one a
// reader expects, and that is the point of running them.
//
// A check is tied to one requirement and is written so that it can fail only
// for that requirement's reason: the check that lists may arrive unsorted, for
// instance, uses no intervals that merely touch.

import { mulberry32 } from '../../../world/math/rng';
import { all, compare, race, same, show, type Answer, type Bout, type Finding } from './harness';
import bronn from './champions/cache-bronn.champion.js';
import bronnSource from './champions/cache-bronn.champion.js?raw';
import vardis from './champions/cache-vardis.champion.js';
import vardisSource from './champions/cache-vardis.champion.js?raw';
import mountain from './champions/merge-mountain.champion.js';
import mountainSource from './champions/merge-mountain.champion.js?raw';
import viper from './champions/merge-viper.champion.js';
import viperSource from './champions/merge-viper.champion.js?raw';
import beric from './champions/words-beric.champion.js';
import bericSource from './champions/words-beric.champion.js?raw';
import hound from './champions/words-hound.champion.js';
import houndSource from './champions/words-hound.champion.js?raw';

// The first bout: merging intervals.

type Interval = [number, number];
type Merge = (intervals: Interval[]) => Interval[];

const copied = (intervals: readonly Interval[]) => intervals.map(([start, end]) => [start, end] as Interval);

/** A plain good answer, to check the champions against. */
function merged(intervals: readonly Interval[]): Interval[] {
  const out: Interval[] = [];
  for (const [start, end] of copied(intervals).sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1];
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else out.push([start, end]);
  }
  return out;
}

/** Intervals in order of their starts, none of which merely touches another: starts are even and ends odd. */
function intervals(rng: () => number, count: number, span: number): Interval[] {
  return Array.from({ length: count }, () => {
    const start = 2 * Math.floor((rng() * span) / 2);
    return [start, start + 1 + 2 * Math.floor(rng() * 4)] as Interval;
  }).sort((a, b) => a[0] - b[0]);
}

function shuffled<T>(items: readonly T[], rng: () => number): T[] {
  const out = items.slice();
  for (let at = out.length - 1; at > 0; at -= 1) {
    const other = Math.floor(rng() * (at + 1));
    [out[at], out[other]] = [out[other] as T, out[at] as T];
  }
  return out;
}

const merges = (answer: Answer, given: readonly Interval[]): Finding => compare(show(given), merged(given), (answer as Merge)(copied(given)));

const mergeBout: Bout = {
  id: 'merge',
  name: 'The Mountain and the Viper',
  where: 'King’s Landing, for the life of Tyrion Lannister',
  task: 'Merge overlapping intervals',
  asks:
    'Given a list of intervals, each a [start, end] pair with start no greater than end, return the fewest intervals that cover the same numbers, in order of their starts.',
  signature: 'mergeIntervals(intervals) → intervals',
  requirements: [
    { mark: 'R1', text: 'Intervals that overlap are merged into one.' },
    { mark: 'R2', text: 'Intervals that only touch, such as [1, 2] and [2, 3], are merged too.' },
    { mark: 'R3', text: 'The list may arrive in any order.' },
    { mark: 'R4', text: 'The caller’s list is left exactly as it was given.' },
    { mark: 'R5', text: 'An empty list gives an empty list.' },
    { mark: 'R6', text: 'Twenty thousand intervals are no trouble.' },
  ],
  champions: [
    { name: 'The Red Viper', title: 'Oberyn Martell, for the accused', source: viperSource, answer: viper },
    { name: 'The Mountain', title: 'Ser Gregor Clegane, for the crown', source: mountainSource, answer: mountain },
  ],
  checks: [
    {
      requirement: 'R1',
      tries: 'Two that overlap, one inside another, and a chain of three',
      run: (answer) =>
        all([
          merges(answer, [[1, 4], [2, 6]]),
          merges(answer, [[1, 10], [2, 3]]),
          merges(answer, [[1, 3], [2, 5], [4, 8], [10, 12]]),
        ]),
    },
    {
      requirement: 'R1',
      tries: 'A hundred lists made at random, each already in order',
      run(answer) {
        const rng = mulberry32(61);
        return all(Array.from({ length: 100 }, () => merges(answer, intervals(rng, 2 + Math.floor(rng() * 5), 30))));
      },
    },
    {
      requirement: 'R2',
      tries: 'Two that touch, three that touch in a row, and two that do not',
      run: (answer) =>
        all([
          merges(answer, [[1, 2], [2, 3]]),
          merges(answer, [[1, 2], [2, 3], [3, 4]]),
          merges(answer, [[1, 2], [3, 4]]),
        ]),
    },
    {
      requirement: 'R3',
      tries: 'A list out of order, and a hundred random lists shuffled',
      run(answer) {
        const rng = mulberry32(62);
        return all([
          merges(answer, [[8, 11], [1, 4], [2, 7], [15, 18]]),
          ...Array.from({ length: 100 }, () => merges(answer, shuffled(intervals(rng, 2 + Math.floor(rng() * 5), 30), rng))),
        ]);
      },
    },
    {
      requirement: 'R4',
      tries: 'The list handed over, looked at again afterwards',
      run(answer) {
        const given: Interval[] = [[5, 6], [1, 2], [1, 9]];
        const before = copied(given);
        (answer as Merge)(given);
        return same(given, before) ? { ok: true } : { ok: false, why: `handed ${show(before)}, which was ${show(given)} afterwards` };
      },
    },
    {
      requirement: 'R5',
      tries: 'An empty list, and a list of one',
      run: (answer) => all([merges(answer, []), merges(answer, [[3, 4]])]),
    },
    {
      requirement: 'R6',
      tries: 'Twenty thousand intervals, timed against a plain good answer',
      run(answer) {
        const many = shuffled(intervals(mulberry32(63), 20000, 60000), mulberry32(64));
        return race(
          () => (answer as Merge)(copied(many)),
          () => merged(many),
        );
      },
    },
  ],
  remarks: [
    'The shorter answer, and wrong twice. `.sort()` sorts the caller’s own list in place, and `start < last[1]` treats intervals that touch as apart. Neither shows unless it is run on the right input.',
    'Long-winded and old-fashioned, and it does everything that was asked: it copies the list before sorting it, and compares with `<=`.',
  ],
};

// The second: a cache that forgets what was used least recently.

interface Cache {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
}
type MakeCache = (capacity: number) => Cache;
type Step = ['set', string, number] | ['get', string];

const reference: MakeCache = (capacity) => {
  const entries = new Map<string, unknown>();
  return {
    get(key) {
      if (!entries.has(key)) return undefined;
      const value = entries.get(key);
      entries.delete(key);
      entries.set(key, value);
      return value;
    },
    set(key, value) {
      entries.delete(key);
      if (entries.size >= capacity) entries.delete(entries.keys().next().value as string);
      entries.set(key, value);
    },
  };
};

const told = (step: Step) => (step[0] === 'set' ? `set ${step[1]}=${step[2]}` : `get ${step[1]}`);

/** Do the same things to a champion's cache and to a plain good one, and compare everything got. */
function follows(answer: Answer, capacity: number, steps: readonly Step[]): Finding {
  const theirs = (answer as MakeCache)(capacity);
  const ours = reference(capacity);
  for (let at = 0; at < steps.length; at += 1) {
    const step = steps[at] as Step;
    if (step[0] === 'set') {
      theirs.set(step[1], step[2]);
      ours.set(step[1], step[2]);
      continue;
    }
    const wanted = ours.get(step[1]);
    const got = theirs.get(step[1]);
    if (same(wanted, got)) continue;
    const before = steps.length <= 8 ? `after ${steps.slice(0, at).map(told).join(', ')}` : `after ${at} sets and gets`;
    return { ok: false, why: `a cache of ${capacity}, ${before}: ${told(step)} should give ${show(wanted)}, gave ${show(got)}` };
  }
  return { ok: true };
}

/** Sets and gets at random. With `again`, a key already in the cache is sometimes set a second time. */
function errands(rng: () => number, count: number, keys: number, again: boolean): Step[] {
  const steps: Step[] = [];
  let made = 0;
  for (let at = 0; at < count; at += 1) {
    const old = `k${Math.max(0, made - 1 - Math.floor(rng() * keys))}`;
    if (made > 0 && rng() < 0.5) steps.push(['get', old]);
    else if (again && made > 0 && rng() < 0.4) steps.push(['set', old, at]);
    else steps.push(['set', `k${made++}`, at]);
  }
  return steps;
}

const cacheBout: Bout = {
  id: 'cache',
  name: 'Bronn and Ser Vardis Egen',
  where: 'The Eyrie, for the life of Tyrion Lannister',
  task: 'A least-recently-used cache',
  asks:
    'Write createCache(capacity): a cache that holds at most that many entries, with get(key), which gives the value or undefined, and set(key, value). When it is full, setting a new key throws out the entry used least recently.',
  signature: 'createCache(capacity) → { get(key), set(key, value) }',
  requirements: [
    { mark: 'R1', text: 'What is set can be got; a key never set gives undefined.' },
    { mark: 'R2', text: 'When full, a new key pushes out the entry used least recently.' },
    { mark: 'R3', text: 'Getting a key counts as using it.' },
    { mark: 'R4', text: 'Setting a key again replaces its value and counts as using it.' },
    { mark: 'R5', text: 'A cache of one holds one.' },
    { mark: 'R6', text: 'Sixty thousand sets and gets are no trouble.' },
  ],
  champions: [
    { name: 'Bronn', title: 'a sellsword, for the accused', source: bronnSource, answer: bronn },
    { name: 'Ser Vardis Egen', title: 'captain of the Eyrie’s guard, for Lady Arryn', source: vardisSource, answer: vardis },
  ],
  checks: [
    {
      requirement: 'R1',
      tries: 'Two keys set and got, and one never set',
      run: (answer) => follows(answer, 3, [['set', 'a', 1], ['set', 'b', 2], ['get', 'a'], ['get', 'b'], ['get', 'z']]),
    },
    {
      requirement: 'R2',
      tries: 'A third key into a cache of two',
      run: (answer) => follows(answer, 2, [['set', 'a', 1], ['set', 'b', 2], ['set', 'c', 3], ['get', 'a'], ['get', 'b'], ['get', 'c']]),
    },
    {
      requirement: 'R3',
      tries: 'A key got, then a new one set: the other should go',
      run: (answer) => follows(answer, 2, [['set', 'a', 1], ['set', 'b', 2], ['get', 'a'], ['set', 'c', 3], ['get', 'b'], ['get', 'a']]),
    },
    {
      requirement: 'R3',
      tries: 'Three hundred sets and gets at random, no key set twice',
      run: (answer) => follows(answer, 4, errands(mulberry32(71), 300, 7, false)),
    },
    {
      requirement: 'R4',
      tries: 'A key set again, then a new one set: the other should go',
      run: (answer) => follows(answer, 2, [['set', 'a', 1], ['set', 'b', 2], ['set', 'a', 9], ['set', 'c', 3], ['get', 'b'], ['get', 'a'], ['get', 'c']]),
    },
    {
      requirement: 'R4',
      tries: 'Three hundred at random, keys set again along the way',
      run: (answer) => follows(answer, 4, errands(mulberry32(72), 300, 7, true)),
    },
    {
      requirement: 'R5',
      tries: 'A cache of one, given three keys in turn',
      run: (answer) => follows(answer, 1, [['set', 'a', 1], ['set', 'b', 2], ['get', 'a'], ['get', 'b'], ['set', 'c', 3], ['get', 'b'], ['get', 'c']]),
    },
    {
      requirement: 'R6',
      tries: 'Sixty thousand sets and gets, timed against a plain good answer',
      run(answer) {
        const steps = errands(mulberry32(73), 60000, 3000, true);
        const work = (make: MakeCache) => () => {
          const cache = make(1000);
          for (const step of steps) {
            if (step[0] === 'set') cache.set(step[1], step[2]);
            else cache.get(step[1]);
          }
        };
        return race(work(answer as MakeCache), work(reference));
      },
    },
  ],
  remarks: [
    'A dozen lines that lean on one fact: a Map hands back its keys in the order they went in. Deleting a key before setting it moves it to the back, and that is all the bookkeeping there is. It is right.',
    'The answer from the textbook, a hash map with a linked list, and well commented. But setting a key that is already there changes its value and returns before moving it to the front, so a key just written can be the next one thrown out.',
  ],
};

// The third: the commonest words in a text.

type Counted = [string, number];
type TopWords = (text: string, k: number) => Counted[];

const commonest: TopWords = (text, k) => {
  const counts = new Map<string, number>();
  for (const word of text.toLowerCase().match(/[a-z]+/g) ?? []) counts.set(word, (counts.get(word) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, k);
};

const counts = (answer: Answer, text: string, k: number): Finding =>
  compare(`${show(text, 60)} and ${k}`, commonest(text, k), (answer as TopWords)(text, k));

const LEXICON = ['raven', 'wall', 'king', 'crow', 'sword', 'winter', 'dragon', 'gold'];

/** A text of words drawn from a list, in mixed case, with marks and numbers between them. */
function prose(rng: () => number, length: number, lexicon: readonly string[]): string {
  const between = [' ', ' ', ' ', ', ', '. ', '! ', ' 7 ', '-'];
  let text = '';
  for (let at = 0; at < length; at += 1) {
    const word = lexicon[Math.floor(rng() * rng() * lexicon.length)] as string;
    text += (rng() < 0.3 ? word.toUpperCase() : rng() < 0.3 ? `${word[0]?.toUpperCase()}${word.slice(1)}` : word) + between[Math.floor(rng() * between.length)];
  }
  return text;
}

const wordsBout: Bout = {
  id: 'words',
  name: 'The Hound and Lord Beric',
  where: 'The hollow hill, before the Brotherhood Without Banners',
  task: 'The commonest words in a text',
  asks:
    'Return the k commonest words in a text as [word, count] pairs, the commonest first. A word is a run of the letters a to z; anything else separates words. Words are given in lower case.',
  signature: 'topWords(text, k) → [word, count] pairs',
  requirements: [
    { mark: 'R1', text: 'Words are counted without regard to capitals.' },
    { mark: 'R2', text: 'Punctuation and numbers are not words, and separate them.' },
    { mark: 'R3', text: 'Words with equal counts come in alphabetical order.' },
    { mark: 'R4', text: 'Asking for more words than there are gives them all.' },
    { mark: 'R5', text: 'A text with no words gives an empty list.' },
    { mark: 'R6', text: 'A text of forty thousand words is no trouble.' },
  ],
  champions: [
    { name: 'Lord Beric', title: 'Beric Dondarrion, with a burning sword', source: bericSource, answer: beric },
    { name: 'The Hound', title: 'Sandor Clegane, the accused, for himself', source: houndSource, answer: hound },
  ],
  checks: [
    {
      requirement: 'R1',
      tries: 'One word in three sorts of capitals',
      run: (answer) => all([counts(answer, 'The the THE Wall', 1), counts(answer, 'Hodor hodor HODOR', 5)]),
    },
    {
      requirement: 'R2',
      tries: 'Words run together with marks and digits',
      run: (answer) => all([counts(answer, 'ravens! ravens? 3 ravens; raven-less', 3), counts(answer, 'a1a2a b,b', 2)]),
    },
    {
      requirement: 'R3',
      tries: 'Three words twice each, out of order',
      run: (answer) => all([counts(answer, 'b a c b a c', 3), counts(answer, 'zeta alpha zeta alpha beta', 2)]),
    },
    {
      requirement: 'R3',
      tries: 'Two hundred short texts made at random',
      run(answer) {
        const rng = mulberry32(81);
        return all(Array.from({ length: 200 }, () => counts(answer, prose(rng, 4 + Math.floor(rng() * 14), LEXICON), 1 + Math.floor(rng() * 5))));
      },
    },
    {
      requirement: 'R4',
      tries: 'Ten asked of a text with two, and none asked',
      run: (answer) => all([counts(answer, 'one two', 10), counts(answer, 'one two two', 0)]),
    },
    {
      requirement: 'R5',
      tries: 'An empty text, and one of marks and numbers only',
      run: (answer) => all([counts(answer, '', 3), counts(answer, '... 123 !!!', 3)]),
    },
    {
      requirement: 'R6',
      tries: 'Forty thousand words, four thousand of them different, timed against a plain good answer',
      run(answer) {
        const letters = 'abcdefghijklmnopqrstuvwxyz';
        const rng = mulberry32(82);
        const lexicon = Array.from({ length: 4000 }, () => Array.from({ length: 6 }, () => letters[Math.floor(rng() * 26)]).join(''));
        const text = Array.from({ length: 40000 }, () => lexicon[Math.floor(rng() * lexicon.length)]).join(' ');
        return race(
          () => (answer as TopWords)(text, 10),
          () => commonest(text, 10),
        );
      },
    },
  ],
  remarks: [
    'Seven lines: a Map for the counts, one sort with the tie-break written into it, one slice. It is right, and it does the work once.',
    'Careful with every case of the wording, and correct on all of them. But it looks each word up by walking a list of all the words so far, so the work grows with the number of different words times the length of the text.',
  ],
};

export const BOUTS: readonly Bout[] = [mergeBout, cacheBout, wordsBout];
