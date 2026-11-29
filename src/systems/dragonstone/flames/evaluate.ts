// How far to trust a classifier: the sums that turn a pile of its answers,
// each beside the truth, into the numbers people quote.
//
// Throughout, a statement's score is the chance the model gave that it is
// TRUE, and the thing being hunted is a FALSE one: the model "cries false"
// when its chance of false reaches a bar that the reader sets.

/** A set of answers: for each statement, the chance of true the model gave, and whether it was. */
export interface Answers {
  chances: readonly number[];
  truths: readonly boolean[];
}

export interface Tally {
  /** False statements the model cried false at (caught), and true ones it cried false at (wrongly accused). */
  caught: number;
  accused: number;
  /** False statements it let pass, and true ones it let pass. */
  missed: number;
  cleared: number;
}

export interface Measures extends Tally {
  total: number;
  /** The share of all answers that were right. */
  accuracy: number;
  /** Of those it cried false at, the share that were false. (Null if it cried false at none.) */
  precision: number | null;
  /** Of the false ones, the share it caught. */
  recall: number | null;
  /** The harmonic mean of the two. */
  f1: number | null;
  /** What always giving the commoner answer would score: the mark to beat. */
  idle: number;
}

/** Count the four outcomes when the model cries false at every statement whose chance of being false is at least `bar`. */
export function measure(answers: Answers, bar = 0.5): Measures {
  let caught = 0;
  let accused = 0;
  let missed = 0;
  let cleared = 0;
  answers.chances.forEach((chance, at) => {
    const cried = 1 - chance >= bar;
    const isTrue = answers.truths[at] as boolean;
    if (cried && !isTrue) caught += 1;
    else if (cried) accused += 1;
    else if (!isTrue) missed += 1;
    else cleared += 1;
  });
  const total = caught + accused + missed + cleared;
  const falses = caught + missed;
  const precision = caught + accused > 0 ? caught / (caught + accused) : null;
  const recall = falses > 0 ? caught / falses : null;
  return {
    caught,
    accused,
    missed,
    cleared,
    total,
    accuracy: total > 0 ? (caught + cleared) / total : 0,
    precision,
    recall,
    f1: precision !== null && recall !== null && precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : null,
    idle: total > 0 ? Math.max(falses, total - falses) / total : 0,
  };
}

export interface Curve {
  /** The curve from (0, 0) to (1, 1): at each bar, the share of true statements wrongly accused, and the share of false ones caught. */
  points: { accused: number; caught: number }[];
  /** The area under it: the chance that a false statement picked at random is given a higher chance of false than a true one picked at random. A half is a coin. */
  area: number;
}

/** The ROC curve: every trade between catching the false and accusing the true that moving the bar can buy. */
export function curve(answers: Answers): Curve {
  const order = answers.chances.map((_, at) => at).sort((a, b) => (answers.chances[a] as number) - (answers.chances[b] as number));
  const falses = answers.truths.filter((truth) => !truth).length;
  const trues = answers.truths.length - falses;
  const points = [{ accused: 0, caught: 0 }];
  let caught = 0;
  let accused = 0;
  let area = 0;
  for (let at = 0; at < order.length; ) {
    // Statements given the same chance cross the bar together.
    const chance = answers.chances[order[at] as number] as number;
    const before = { caught, accused };
    while (at < order.length && answers.chances[order[at] as number] === chance) {
      if (answers.truths[order[at] as number]) accused += 1;
      else caught += 1;
      at += 1;
    }
    if (falses > 0 && trues > 0) area += ((accused - before.accused) / trues) * ((caught + before.caught) / 2 / falses);
    points.push({ accused: trues > 0 ? accused / trues : 0, caught: falses > 0 ? caught / falses : 0 });
  }
  return { points, area: falses > 0 && trues > 0 ? area : 0.5 };
}

export interface Calibration {
  /** The answers sorted into bins by the chance of true the model gave: how many fell in each, the chance it gave on average, and the share that were true. */
  bins: { from: number; to: number; count: number; said: number; were: number }[];
  /** The mean squared gap between the chance given and what happened (0 is perfect; always saying a half scores 0.25). */
  brier: number;
}

/** Does "seven in ten" from the model mean seven in ten? */
export function calibrate(answers: Answers, bins = 10): Calibration {
  const sorted = Array.from({ length: bins }, (_, at) => ({ from: at / bins, to: (at + 1) / bins, count: 0, said: 0, were: 0 }));
  let brier = 0;
  answers.chances.forEach((chance, at) => {
    const isTrue = answers.truths[at] ? 1 : 0;
    brier += (chance - isTrue) ** 2;
    const bin = sorted[Math.min(bins - 1, Math.floor(chance * bins))];
    if (!bin) return;
    bin.count += 1;
    bin.said += chance;
    bin.were += isTrue;
  });
  for (const bin of sorted) {
    if (bin.count === 0) continue;
    bin.said /= bin.count;
    bin.were /= bin.count;
  }
  return { bins: sorted, brier: answers.chances.length > 0 ? brier / answers.chances.length : 0 };
}

/** Answers as they are stored with the model: chances in thousandths, truths as a string of 1s and 0s. */
export interface Stored {
  chances: number[];
  truths: string;
}

export const unpack = (stored: Stored): Answers => ({
  chances: stored.chances.map((chance) => chance / 1000),
  truths: [...stored.truths].map((truth) => truth === '1'),
});

export const pack = (answers: Answers): Stored => ({
  chances: answers.chances.map((chance) => Math.round(chance * 1000)),
  truths: answers.truths.map((truth) => (truth ? '1' : '0')).join(''),
});
