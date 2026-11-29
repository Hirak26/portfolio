// How the flames are taught. This runs once, on a desk, not in the browser
// (`tools/flames/train.mjs` calls it and writes the result to `weights.json`).
//
// The recipe is the one in Hirak's project: TF-IDF over single words and pairs,
// keeping the five thousand commonest that appear in at least two statements
// and in no more than 95 in 100 of them, then a logistic regression with an L2
// penalty (C = 1). The regression is fitted here by L-BFGS, written out in
// full, since nothing but this file and `model.ts` is needed to follow it.

import { FEWEST, createModel, termsOf, wordsOf, type Weights } from './model';
import type { Answers } from './evaluate';

export interface Example {
  text: string;
  isTrue: boolean;
}

export interface Settings {
  /** The most terms to keep. */
  most: number;
  /** A term must appear in at least this many statements... */
  fewest: number;
  /** ...and in no more than this share of them. */
  commonest: number;
  /** How much the fit to the examples counts against keeping the weights small. */
  c: number;
}

export const PROJECT: Settings = { most: 5000, fewest: 2, commonest: 0.95, c: 1 };

/** The examples long enough to judge: the project sets aside anything under three words. */
export const usable = (examples: readonly Example[]) => examples.filter((example) => wordsOf(example.text).length >= FEWEST);

/** Choose the terms to know, and work out how rare each is. */
export function vocabulary(statements: readonly string[], settings: Settings): Pick<Weights, 'terms' | 'idf'> {
  const inHowMany = new Map<string, number>();
  const howOften = new Map<string, number>();
  for (const statement of statements) {
    const terms = termsOf(wordsOf(statement));
    for (const term of terms) howOften.set(term, (howOften.get(term) ?? 0) + 1);
    for (const term of new Set(terms)) inHowMany.set(term, (inHowMany.get(term) ?? 0) + 1);
  }
  const count = statements.length;
  const kept = [...inHowMany.keys()]
    .filter((term) => {
      const spread = inHowMany.get(term) as number;
      return spread >= settings.fewest && spread <= settings.commonest * count;
    })
    // The commonest first; between equals, by the alphabet, so that the choice is the same every time.
    .sort((a, b) => (howOften.get(b) as number) - (howOften.get(a) as number) || (a < b ? -1 : 1))
    .slice(0, settings.most)
    .sort();
  return {
    terms: kept,
    // (Smoothed, as scikit-learn smooths it: as if one more statement held every term.)
    idf: kept.map((term) => Math.log((1 + count) / (1 + (inHowMany.get(term) as number))) + 1),
  };
}

export type Row = readonly { at: number; value: number }[];

/** log(1 + e^z), without overflowing for large z. */
const softplus = (z: number) => (z > 0 ? z + Math.log1p(Math.exp(-z)) : Math.log1p(Math.exp(z)));

/**
 * Fit a logistic regression: the weights and bias that make the examples most
 * likely, less a penalty of half the sum of their squares. The last entry of
 * the returned vector is the bias (penalised with the rest, as liblinear does).
 */
export function fit(rows: readonly Row[], truths: readonly boolean[], size: number, c = 1, rounds = 400) {
  const n = size + 1;
  const dot = (a: Float64Array, b: Float64Array) => {
    let sum = 0;
    for (let at = 0; at < n; at += 1) sum += (a[at] as number) * (b[at] as number);
    return sum;
  };

  /** The loss at a point, and its slope written into `slope`. */
  const loss = (point: Float64Array, slope: Float64Array) => {
    let total = 0;
    for (let at = 0; at < n; at += 1) {
      const value = point[at] as number;
      total += 0.5 * value * value;
      slope[at] = value;
    }
    rows.forEach((row, example) => {
      let z = point[size] as number;
      for (const entry of row) z += (point[entry.at] as number) * entry.value;
      const truth = truths[example] ? 1 : 0;
      total += c * (softplus(z) - truth * z);
      const off = c * (1 / (1 + Math.exp(-z)) - truth);
      for (const entry of row) slope[entry.at] = (slope[entry.at] as number) + off * entry.value;
      slope[size] = (slope[size] as number) + off;
    });
    return total;
  };

  let point = new Float64Array(n);
  let slope = new Float64Array(n);
  let value = loss(point, slope);
  const first = Math.sqrt(dot(slope, slope));
  /** The last few steps taken and how the slope changed over each: L-BFGS's memory of the curvature. */
  const memory: { step: Float64Array; change: Float64Array; rho: number }[] = [];
  let done = 0;

  for (; done < rounds; done += 1) {
    if (Math.sqrt(dot(slope, slope)) <= 1e-6 * Math.max(1, first)) break;

    // The direction to go: the slope, corrected by what the memory says of the curvature (the two-loop recursion).
    const way = slope.slice();
    const alphas: number[] = [];
    for (let at = memory.length - 1; at >= 0; at -= 1) {
      const past = memory[at] as (typeof memory)[number];
      const alpha = past.rho * dot(past.step, way);
      alphas[at] = alpha;
      for (let i = 0; i < n; i += 1) way[i] = (way[i] as number) - alpha * (past.change[i] as number);
    }
    const latest = memory[memory.length - 1];
    const scale = latest ? dot(latest.step, latest.change) / dot(latest.change, latest.change) : 1 / Math.max(1, first);
    for (let i = 0; i < n; i += 1) way[i] = (way[i] as number) * scale;
    memory.forEach((past, at) => {
      const beta = past.rho * dot(past.change, way);
      for (let i = 0; i < n; i += 1) way[i] = (way[i] as number) + ((alphas[at] as number) - beta) * (past.step[i] as number);
    });
    for (let i = 0; i < n; i += 1) way[i] = -(way[i] as number);

    // Go that way, halving the stride until the loss has fallen as much as the slope promised.
    const downhill = dot(slope, way);
    let stride = 1;
    let next = point;
    let nextSlope = slope;
    let nextValue = value;
    for (let tries = 0; tries < 40; tries += 1, stride /= 2) {
      next = new Float64Array(n);
      for (let i = 0; i < n; i += 1) next[i] = (point[i] as number) + stride * (way[i] as number);
      nextSlope = new Float64Array(n);
      nextValue = loss(next, nextSlope);
      if (nextValue <= value + 1e-4 * stride * downhill) break;
    }
    if (nextValue >= value) break;

    const step = new Float64Array(n);
    const change = new Float64Array(n);
    for (let i = 0; i < n; i += 1) {
      step[i] = (next[i] as number) - (point[i] as number);
      change[i] = (nextSlope[i] as number) - (slope[i] as number);
    }
    const curvature = dot(step, change);
    if (curvature > 1e-12) {
      memory.push({ step, change, rho: 1 / curvature });
      if (memory.length > 10) memory.shift();
    }
    point = next;
    slope = nextSlope;
    value = nextValue;
  }

  return { weights: point.subarray(0, size), bias: point[size] as number, loss: value, rounds: done };
}

const round = (value: number, places: number) => Number(value.toFixed(places));

/** Teach a model from examples. What comes back is exactly what is sent to the browser: the numbers already rounded. */
export function learn(examples: readonly Example[], settings: Settings = PROJECT) {
  const taught = usable(examples);
  const known = vocabulary(
    taught.map((example) => example.text),
    settings,
  );
  // (Rounded before the fit, so that the model is fitted to the very numbers it will be sent with.)
  const idf = known.idf.map((value) => round(value, 4));
  const blank = createModel({ terms: known.terms, idf, weights: [], bias: 0 });
  const rows = taught.map((example) => blank.vector(example.text));
  const fitted = fit(
    rows,
    taught.map((example) => example.isTrue),
    known.terms.length,
    settings.c,
  );
  const weights: Weights = {
    terms: known.terms,
    idf,
    weights: Array.from(fitted.weights, (value) => round(value, 4)),
    bias: round(fitted.bias, 4),
  };
  return { weights, taught: taught.length, rounds: fitted.rounds, loss: fitted.loss };
}

/** Put examples to a model, and keep its answers beside the truth. */
export function answer(weights: Weights, examples: readonly Example[]): Answers {
  const model = createModel(weights);
  const asked = usable(examples);
  return { chances: asked.map((example) => model.read(example.text).chance), truths: asked.map((example) => example.isTrue) };
}
