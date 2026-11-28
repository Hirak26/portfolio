// An Isolation Forest (Liu, Ting and Zhou, 2008), written out in full.
//
// The idea: an unusual point is easy to fence off. Pick a feature at random,
// pick a value at random, and cut the data in two; keep cutting whichever
// side a point is on until it stands alone. Ordinary points, deep in a crowd,
// take many cuts. Odd ones take few. Do this with many random trees and the
// average number of cuts is a measure of how ordinary a point is.
//
// One departure from the paper: a cut may fall a little outside the range of
// the data it divides. In the original, a reading beyond anything seen in
// training lands on the same side of every cut as the most extreme training
// point and so scores no higher than it. With the margin, such a reading is
// fenced off at once, which is what a watchman wants.

import type { Rng } from '../../world/math/rng';

interface Leaf {
  size: number;
}
interface Branch {
  feature: number;
  cut: number;
  below: Tree;
  above: Tree;
}
type Tree = Leaf | Branch;

export interface Forest {
  /** How anomalous a point is, between 0 and 1: about 0.5 or less is ordinary, toward 1 is isolated almost at once. */
  score(point: readonly number[]): number;
  readonly trees: number;
}

/** The average depth at which an unsuccessful search in a binary tree of `n` points ends: what a leaf holding `n` points stands for. */
export function averageDepth(n: number): number {
  if (n <= 1) return 0;
  if (n === 2) return 1;
  const harmonic = Math.log(n - 1) + 0.5772156649;
  return 2 * harmonic - (2 * (n - 1)) / n;
}

export function growForest(
  samples: readonly (readonly number[])[],
  options: { rng: Rng; trees?: number; sampleSize?: number; margin?: number },
): Forest {
  const { rng } = options;
  const count = options.trees ?? 100;
  const sampleSize = Math.min(options.sampleSize ?? 256, samples.length);
  const margin = options.margin ?? 0.3;
  const features = samples[0]?.length ?? 0;
  const limit = Math.ceil(Math.log2(Math.max(2, sampleSize)));

  const grow = (rows: number[], depth: number): Tree => {
    if (rows.length <= 1 || depth >= limit) return { size: rows.length };
    // A feature that does not vary among these rows cannot divide them; try a few before giving up.
    for (let attempt = 0; attempt < features * 2; attempt++) {
      const feature = Math.floor(rng() * features);
      let low = Infinity;
      let high = -Infinity;
      for (const row of rows) {
        const value = (samples[row] as readonly number[])[feature] as number;
        if (value < low) low = value;
        if (value > high) high = value;
      }
      if (high - low < 1e-9) continue;
      const spread = (high - low) * margin;
      const cut = low - spread + rng() * (high - low + 2 * spread);
      const below: number[] = [];
      const above: number[] = [];
      for (const row of rows) ((samples[row] as readonly number[])[feature]! < cut ? below : above).push(row);
      return { feature, cut, below: grow(below, depth + 1), above: grow(above, depth + 1) };
    }
    return { size: rows.length };
  };

  const forest: Tree[] = [];
  for (let i = 0; i < count; i++) {
    const rows: number[] = [];
    for (let j = 0; j < sampleSize; j++) rows.push(Math.floor(rng() * samples.length));
    forest.push(grow(rows, 0));
  }

  const norm = averageDepth(sampleSize);
  return {
    trees: count,
    score(point) {
      let total = 0;
      for (const root of forest) {
        let node = root;
        let depth = 0;
        while ('feature' in node) {
          node = (point[node.feature] as number) < node.cut ? node.below : node.above;
          depth++;
        }
        total += depth + averageDepth(node.size);
      }
      return 2 ** (-(total / forest.length) / norm);
    },
  };
}
