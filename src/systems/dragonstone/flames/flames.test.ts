import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../../world/math/rng';
import { calibrate, curve, measure, pack, unpack, type Answers } from './evaluate';
import { PROJECT, answer, fit, learn, usable, vocabulary, type Example } from './learn';
import { chanceOf, createModel, termsOf, wordsOf, type Weights } from './model';
import shipped from './weights.json';

describe('reading a statement', () => {
  it('cleans it as the project does, and remembers where each word came from', () => {
    const text = 'Says the U.S. DOESN’T spend <b>$4 billion</b> on third-trimester care, see https://example.com/x now!';
    const words = wordsOf(text);
    expect(words.map((word) => word.word)).toEqual(['says', 'the', 'doesnt', 'spend', 'billion', 'on', 'third', 'trimester', 'care', 'see', 'now']);
    for (const word of words) expect(text.slice(word.from, word.to).toLowerCase().replace(/[^a-z0-9]/g, '')).toBe(word.word);
  });

  it('makes terms of the words and of each pair of neighbours', () => {
    expect(termsOf(wordsOf('Winter is coming'))).toEqual(['winter', 'is', 'coming', 'winter is', 'is coming']);
    expect(termsOf([])).toEqual([]);
  });

  const tiny: Weights = { terms: ['dragons', 'dragons are', 'gone', 'the'], idf: [2, 3, 1.5, 1], weights: [-1, -2, 4, 0.5], bias: 0.25 };

  it('adds up what each known term pushes', () => {
    const reading = createModel(tiny).read('The dragons are gone.');
    // Counts times rarity, scaled to length one: the, dragons, gone, dragons are = 1, 2, 1.5, 3.
    const length = Math.hypot(1, 2, 1.5, 3);
    const pushes = { 'dragons are': (-2 * 3) / length, gone: (4 * 1.5) / length, dragons: (-1 * 2) / length, the: (0.5 * 1) / length };
    expect(reading.known).toBe(4);
    expect(reading.words).toBe(4);
    expect(reading.pushes.map((push) => push.term)).toEqual(['dragons are', 'gone', 'dragons', 'the']);
    for (const push of reading.pushes) expect(push.push).toBeCloseTo(pushes[push.term as keyof typeof pushes], 12);
    const sum = 0.25 + Object.values(pushes).reduce((a, b) => a + b, 0);
    expect(reading.sum).toBeCloseTo(sum, 12);
    expect(reading.chance).toBeCloseTo(chanceOf(sum), 12);
  });

  it('shares the pushes out among the words, and loses none', () => {
    const text = 'The dragons are gone.';
    const reading = createModel(tiny).read(text);
    expect(reading.pieces.map((piece) => piece.text).join('')).toBe(text);
    const shared = reading.pieces.reduce((sum, piece) => sum + (piece.push ?? 0), 0);
    expect(shared).toBeCloseTo(reading.sum - tiny.bias, 12);
    // "are" is not a term on its own, but it stands in a pair that is.
    const are = reading.pieces.find((piece) => piece.text === 'are');
    expect(are?.push).toBeCloseTo(reading.pushes[0]!.push / 2, 12);
    expect(reading.pieces.find((piece) => piece.text === ' ')?.push).toBeNull();
  });

  it('has only its bias to go on when it knows no word, or is given too few', () => {
    const model = createModel(tiny);
    const unknown = model.read('Winter is coming');
    expect(unknown).toMatchObject({ known: 0, words: 3, sum: 0.25 });
    expect(unknown.pieces.every((piece) => piece.push === null)).toBe(true);
    const short = model.read('dragons gone');
    expect(short).toMatchObject({ known: 0, words: 2, sum: 0.25 });
    expect(model.read('').pieces).toEqual([]);
  });

  it('counts a word said twice twice', () => {
    const reading = createModel(tiny).read('gone, gone, all gone');
    expect(reading.pushes).toHaveLength(1);
    expect(reading.pushes[0]).toMatchObject({ term: 'gone', count: 3 });
    // One term alone is the whole of a vector of length one, however often it is said.
    expect(reading.pushes[0]!.push).toBeCloseTo(4, 12);
  });
});

describe('measuring a classifier', () => {
  // Six statements: the chance of true given to each, and whether it was.
  const six: Answers = { chances: [0.1, 0.3, 0.4, 0.6, 0.8, 0.9], truths: [false, false, true, false, true, true] };

  it('counts the four outcomes at a bar', () => {
    expect(measure(six, 0.5)).toMatchObject({ caught: 2, accused: 1, missed: 1, cleared: 2, total: 6 });
    const m = measure(six, 0.5);
    expect(m.accuracy).toBeCloseTo(4 / 6);
    expect(m.precision).toBeCloseTo(2 / 3);
    expect(m.recall).toBeCloseTo(2 / 3);
    expect(m.f1).toBeCloseTo(2 / 3);
    expect(m.idle).toBe(0.5);
  });

  it('catches more and accuses more as the bar is lowered', () => {
    expect(measure(six, 0.05)).toMatchObject({ caught: 3, accused: 3, missed: 0, cleared: 0 });
    expect(measure(six, 0.75)).toMatchObject({ caught: 1, accused: 0, missed: 2, cleared: 3 });
    const never = measure(six, 0.95);
    expect(never).toMatchObject({ caught: 0, accused: 0, precision: null, recall: 0, f1: null });
  });

  it('draws the curve of every such trade, and its area', () => {
    const { points, area } = curve(six);
    expect(points[0]).toEqual({ accused: 0, caught: 0 });
    expect(points.at(-1)).toEqual({ accused: 1, caught: 1 });
    // Of the nine pairs of one false and one true statement, eight are ranked the right way round.
    expect(area).toBeCloseTo(8 / 9, 12);
    expect(curve({ chances: [0.5, 0.5, 0.5, 0.5], truths: [true, false, true, false] }).area).toBeCloseTo(0.5, 12);
    expect(curve({ chances: [0.9, 0.8, 0.2, 0.1], truths: [true, true, false, false] }).area).toBe(1);
    expect(curve({ chances: [0.9, 0.8, 0.2, 0.1], truths: [false, false, true, true] }).area).toBe(0);
  });

  it('agrees with the definition of the area on answers at random', () => {
    const rng = mulberry32(8);
    const answers: Answers = { chances: [], truths: [] };
    for (let at = 0; at < 300; at += 1) {
      const isTrue = rng() < 0.55;
      (answers.truths as boolean[]).push(isTrue);
      (answers.chances as number[]).push(Math.round((isTrue ? 0.2 : 0) * 10 + rng() * 8) / 10);
    }
    let right = 0;
    let pairs = 0;
    answers.chances.forEach((a, i) => {
      answers.chances.forEach((b, j) => {
        if (answers.truths[i] || !answers.truths[j]) return;
        pairs += 1;
        right += a < b ? 1 : a === b ? 0.5 : 0;
      });
    });
    expect(curve(answers).area).toBeCloseTo(right / pairs, 10);
  });

  it('checks whether its chances mean what they say', () => {
    const { bins, brier } = calibrate(six, 2);
    expect(bins).toHaveLength(2);
    expect(bins[0]).toMatchObject({ count: 3 });
    expect(bins[0]!.said).toBeCloseTo((0.1 + 0.3 + 0.4) / 3);
    expect(bins[0]!.were).toBeCloseTo(1 / 3);
    expect(bins[1]!.were).toBeCloseTo(2 / 3);
    expect(brier).toBeCloseTo((0.01 + 0.09 + 0.36 + 0.36 + 0.04 + 0.01) / 6);
    expect(calibrate({ chances: [1, 0], truths: [true, false] }).brier).toBe(0);
  });

  it('survives being packed up and unpacked', () => {
    expect(unpack(pack(six))).toEqual(six);
  });
});

describe('teaching', () => {
  it('chooses the commonest terms that are neither too rare nor everywhere', () => {
    const statements = ['the wall stands', 'the wall falls', 'the king stands', 'the night is long'];
    const known = vocabulary(statements, { most: 4, fewest: 2, commonest: 0.95, c: 1 });
    // "the" is in every statement and so is dropped; four of the rest appear twice.
    expect(known.terms).toEqual(['stands', 'the wall', 'wall']);
    expect(known.idf[0]).toBeCloseTo(Math.log(5 / 3) + 1, 12);
    expect(vocabulary(statements, { most: 2, fewest: 2, commonest: 0.95, c: 1 }).terms).toEqual(['stands', 'the wall']);
  });

  it('fits a regression to its minimum', () => {
    // One feature, four examples: the slope of the loss at the answer must be nothing.
    const rows = [[{ at: 0, value: 1 }], [{ at: 0, value: 1 }], [{ at: 0, value: -1 }], [{ at: 0, value: 0.5 }]];
    const truths = [true, true, false, false];
    const { weights, bias } = fit(rows, truths, 1, 1);
    const w = weights[0] as number;
    let slopeW = w;
    let slopeB = bias;
    rows.forEach((row, at) => {
      const x = row[0]!.value;
      const off = chanceOf(w * x + bias) - (truths[at] ? 1 : 0);
      slopeW += off * x;
      slopeB += off;
    });
    expect(Math.abs(slopeW)).toBeLessThan(1e-5);
    expect(Math.abs(slopeB)).toBeLessThan(1e-5);
    expect(w).toBeGreaterThan(0);
  });

  it('learns which words go with which answer, and says how sure it is', () => {
    const rng = mulberry32(2);
    const pick = (words: string[]) => words[Math.floor(rng() * words.length)] as string;
    const honest = ['harvest', 'ledger', 'council', 'treaty'];
    const wild = ['dragon', 'sorcery', 'plot', 'poison'];
    const filler = ['the', 'lord', 'said', 'of', 'and', 'north', 'south'];
    const make = (count: number): Example[] =>
      Array.from({ length: count }, () => {
        const isTrue = rng() < 0.5;
        // Nine times in ten a statement uses the words of its kind.
        const mine = (rng() < 0.9) === isTrue ? honest : wild;
        return { isTrue, text: [pick(filler), pick(mine), pick(filler), pick(mine), pick(filler)].join(' ') };
      });
    const { weights, taught } = learn(make(600), { ...PROJECT, most: 200 });
    expect(taught).toBe(600);
    const model = createModel(weights);
    for (const word of honest) expect(weights.weights[weights.terms.indexOf(word)]).toBeGreaterThan(0.5);
    for (const word of wild) expect(weights.weights[weights.terms.indexOf(word)]).toBeLessThan(-0.5);
    expect(model.read('the council said the treaty').chance).toBeGreaterThan(0.7);
    expect(model.read('the dragon said the poison').chance).toBeLessThan(0.3);

    const unseen = answer(weights, make(400));
    expect(measure(unseen).accuracy).toBeGreaterThan(0.84);
    expect(measure(unseen).accuracy).toBeLessThan(0.95);
    expect(curve(unseen).area).toBeGreaterThan(0.9);
  });

  it('sets aside statements too short to judge', () => {
    expect(usable([{ text: 'Too short', isTrue: true }, { text: 'Long enough to judge', isTrue: false }])).toHaveLength(1);
  });
});

describe('the flames as sent to the browser', () => {
  const weights = shipped as unknown as Weights;
  const unseen = unpack(shipped.unseen);
  const seen = unpack(shipped.seen);

  it('are the project’s recipe: five thousand terms, words and pairs', () => {
    expect(weights.terms).toHaveLength(5000);
    expect(weights.idf).toHaveLength(5000);
    expect(weights.weights).toHaveLength(5000);
    expect(weights.terms.some((term) => term.includes(' '))).toBe(true);
    expect(weights.terms.slice().sort()).toEqual(weights.terms);
    expect(shipped.about.settings).toEqual(PROJECT);
  });

  it('carry no statement, only answers', () => {
    expect(Object.keys(shipped).sort()).toEqual(['about', 'bias', 'idf', 'seen', 'terms', 'unseen', 'weights']);
    expect(Math.max(...weights.terms.map((term) => term.split(' ').length))).toBe(2);
    expect(unseen.chances).toHaveLength(unseen.truths.length);
    expect(seen.chances).toHaveLength(unseen.chances.length);
  });

  it('do a little better than always answering true on statements never seen, and no more', () => {
    const m = measure(unseen);
    expect(m.total).toBeGreaterThan(1200);
    expect(m.accuracy).toBeGreaterThan(m.idle + 0.03);
    expect(m.accuracy).toBeLessThan(0.7);
    expect(curve(unseen).area).toBeGreaterThan(0.62);
    expect(curve(unseen).area).toBeLessThan(0.75);
  });

  it('look better than they are when tested on what they were taught', () => {
    expect(measure(seen).accuracy).toBeGreaterThan(measure(unseen).accuracy + 0.05);
    expect(curve(seen).area).toBeGreaterThan(curve(unseen).area + 0.08);
  });

  it('read a statement in well under a millisecond', () => {
    const model = createModel(weights);
    const text = 'Says the state budget has doubled in the last ten years while school funding has been cut by a third.';
    const started = performance.now();
    for (let turn = 0; turn < 200; turn += 1) model.read(text);
    expect((performance.now() - started) / 200).toBeLessThan(1);
    expect(model.read(text).known).toBeGreaterThan(8);
  });
});
