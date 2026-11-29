// The raven's own trial: questions with known answers put to him, and a count
// of how he fared. It is run by the tests, by `tools/weirwood/ask.mjs --trial`,
// and by any visitor who asks to see it.
//
// A question is answered rightly when the passages he quotes include the ones
// it wants, when he is silent exactly where the record is, and when he names
// what is missing.

import type { Answer, Manner, Raven } from './raven';

export interface Question {
  ask: string;
  /**
   * 'taught': written while the raven was being built, and used to tune him.
   * 'unseen': written after he was finished, and first put to him once.
   */
  set: 'taught' | 'unseen';
  /** Passages he must quote, each by its id, or by the id of what it belongs to ("post:mercor" is met by any passage of that post). */
  wants?: string[];
  /** Passages of which he must quote at least one. */
  any?: string[];
  /** The passage he must quote first. */
  first?: string;
  /** The record does not hold the answer: he must say so. With `wants` beside it, he must say so of a part and answer the rest. */
  silent?: boolean;
  /** What he must name as missing (a part of the word is enough). */
  lacks?: string[];
  /** The manner of the answer, where the rules above do not settle it. */
  manner?: Manner[];
}

export interface Row {
  question: Question;
  answer: Answer;
  right: boolean;
  /** Why it was marked wrong. */
  why: string;
}

export interface Tally {
  asked: number;
  right: number;
}

export interface Report {
  rows: Row[];
  sets: { taught: Tally; unseen: Tally };
  /** Of the questions the record can answer, and of those it cannot. */
  answerable: Tally;
  unanswerable: Tally;
  /** How long the whole trial took, in milliseconds. */
  took: number;
}

const meets = (id: string, want: string) => id === want || id.startsWith(`${want}:`);

export function mark(question: Question, answer: Answer): string {
  const ids = answer.sources.map((source) => source.passage.id);
  const manners = question.manner ?? (question.silent ? [question.wants || question.any ? 'partly' : 'silent'] : ['told']);
  if (!manners.includes(answer.manner)) return `was ${answer.manner}, should have been ${manners.join(' or ')}`;
  for (const want of question.wants ?? []) if (!ids.some((id) => meets(id, want))) return `did not quote ${want}`;
  if (question.any && !question.any.some((want) => ids.some((id) => meets(id, want)))) return `quoted none of ${question.any.join(', ')}`;
  if (question.first && !meets(ids[0] ?? '', question.first)) return `quoted ${ids[0] ?? 'nothing'} first, not ${question.first}`;
  for (const lack of question.lacks ?? []) {
    if (!answer.silentOn.some((on) => on.toLowerCase().includes(lack.toLowerCase()))) return `did not say the record lacks “${lack}”`;
  }
  return '';
}

export function examine(raven: Raven, questions: readonly Question[]): Report {
  const started = performance.now();
  const rows = questions.map((question) => {
    const answer = raven.answer(question.ask);
    const why = mark(question, answer);
    return { question, answer, right: why === '', why };
  });
  const tally = (some: Row[]): Tally => ({ asked: some.length, right: some.filter((row) => row.right).length });
  return {
    rows,
    sets: { taught: tally(rows.filter((row) => row.question.set === 'taught')), unseen: tally(rows.filter((row) => row.question.set === 'unseen')) },
    answerable: tally(rows.filter((row) => !row.question.silent || row.question.wants || row.question.any)),
    unanswerable: tally(rows.filter((row) => row.question.silent && !row.question.wants && !row.question.any)),
    took: performance.now() - started,
  };
}
