// Trial by combat: an evaluation harness in miniature.
//
// A bout is a task with stated requirements, two answers to it (the
// champions), and a set of checks, each tied to one requirement. A check
// really runs a champion's code, here in the page, and reports what it found.
// The ruling is a rubric and nothing cleverer: a requirement is met when every
// check on it passes, and the champion who meets more requirements wins.
//
// It is the shape of the work Hirak does at Mercor, where tasks are designed
// for AI coding agents and their answers compared for correctness, quality
// and adherence to what was asked, made small enough to watch.

/** A champion's answer, as a function. What it takes and gives depends on the bout. */
export type Answer = (...given: never[]) => unknown;

export type Finding =
  /** The check passed. A note says anything worth adding (how long it took, say). */
  | { ok: true; note?: string }
  /** It failed, and why: what was given, what was wanted, what came back. */
  | { ok: false; why: string };

export interface Check {
  /** The requirement it tests, by its mark ("R2"). */
  requirement: string;
  /** In a few words, what it tries. */
  tries: string;
  run(answer: Answer): Finding;
}

export interface Requirement {
  mark: string;
  text: string;
}

export interface Champion {
  /** Who fights, and for whom, in the story the bout is named for. */
  name: string;
  title: string;
  /** The answer as it was written, for showing; and as a function, for running. They are the same file. */
  source: string;
  answer: Answer;
}

export interface Bout {
  id: string;
  /** The trial in the story, and where it was fought. */
  name: string;
  where: string;
  /** The task in plain words: its name, what is asked, and the signature to write. */
  task: string;
  asks: string;
  signature: string;
  requirements: Requirement[];
  champions: [Champion, Champion];
  checks: Check[];
  /** A judge's remark on each answer, written by hand: what a reader should have noticed. */
  remarks: [string, string];
}

/** One check, put to both champions. */
export interface Blow {
  check: Check;
  findings: [Finding, Finding];
}

export interface Ruling {
  blows: Blow[];
  /** For each requirement, whether each champion met it. */
  rubric: { requirement: Requirement; met: [boolean, boolean] }[];
  /** How many requirements each met. */
  score: [number, number];
  /** Which champion won, or null for a draw. */
  winner: 0 | 1 | null;
}

/** Put one check to one champion. An answer that throws has failed the check, and its last words are kept. */
export function attempt(check: Check, answer: Answer): Finding {
  try {
    return check.run(answer);
  } catch (error) {
    return { ok: false, why: `threw ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}` };
  }
}

export function strike(bout: Bout, check: Check): Blow {
  return { check, findings: [attempt(check, bout.champions[0].answer), attempt(check, bout.champions[1].answer)] };
}

/** Rule on the blows struck so far. With every check run, this is the verdict. */
export function rule(bout: Bout, blows: readonly Blow[]): Ruling {
  const rubric = bout.requirements.map((requirement) => {
    const on = blows.filter((blow) => blow.check.requirement === requirement.mark);
    const met = (side: 0 | 1) => on.length > 0 && on.every((blow) => blow.findings[side].ok);
    return { requirement, met: [met(0), met(1)] as [boolean, boolean] };
  });
  const score: [number, number] = [rubric.filter((row) => row.met[0]).length, rubric.filter((row) => row.met[1]).length];
  return { blows: blows.slice(), rubric, score, winner: score[0] === score[1] ? null : score[0] > score[1] ? 0 : 1 };
}

export function judge(bout: Bout): Ruling {
  return rule(
    bout,
    bout.checks.map((check) => strike(bout, check)),
  );
}

// What the checks are written with.

/** Whether two values are the same all the way down (arrays and plain values are all the bouts use). */
export function same(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((item, at) => same(item, b[at]));
  return Object.is(a, b);
}

/** A value written out for a reader, cut short if it runs on. */
export function show(value: unknown, most = 120): string {
  const text = value === undefined ? 'undefined' : typeof value === 'function' ? 'a function' : (JSON.stringify(value) ?? String(value));
  return text.length > most ? `${text.slice(0, most - 1)}…` : text;
}

/** A finding from what was wanted and what came back. */
export function compare(given: string, wanted: unknown, got: unknown): Finding {
  if (same(wanted, got)) return { ok: true };
  return { ok: false, why: `given ${given}: wanted ${show(wanted)}, got ${show(got)}` };
}

/** The first failure among several findings, or a pass. */
export function all(findings: Iterable<Finding>): Finding {
  for (const finding of findings) if (!finding.ok) return finding;
  return { ok: true };
}

/** How many times slower than a plain good answer an answer may be before it has failed, and a floor in milliseconds below which nothing is slow. */
export const SLOWEST = 5;
export const FLOOR = 10;

/**
 * Time an answer against a reference doing the same work on the same machine
 * at the same moment. A wall-clock limit would pass on a fast machine and fail
 * on a phone; "several times slower than a plain good answer" means the same
 * everywhere. The reference is run three times and its best time kept. The
 * answer is run once, and again only if it was a little over the bar, in case
 * that was the machine and not the answer; one far over is not asked twice,
 * since the page waits while it runs.
 */
export function race(work: () => void, reference: () => void): Finding {
  const time = (run: () => void) => {
    const started = performance.now();
    run();
    return performance.now() - started;
  };
  const par = Math.min(time(reference), time(reference), time(reference));
  const bar = Math.max(FLOOR, SLOWEST * par);
  let took = time(work);
  if (took > bar && took < 2.5 * bar) took = Math.min(took, time(work));
  const ms = (value: number) => (value < 10 ? value.toFixed(1) : `${Math.round(value)}`);
  const told = `${ms(took)} ms, against ${ms(par)} ms for a plain good answer`;
  return took > bar ? { ok: false, why: `took ${told}` } : { ok: true, note: told };
}
