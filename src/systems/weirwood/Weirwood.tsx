// The Weirwood's screen: a question put to the raven, his answer in the
// record's own words, and beside it how he read the question and where each
// passage stands. A second leaf shows his trial: the questions he is tested
// on, and how he fared.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { realm } from '../../content';
import type { PlaceId } from '../../content';
import { debug } from '../../system/debug';
import { releaseShutter } from '../../system/shutter';
import type { SystemProps } from '../registry';
import { examine, type Row } from './examine';
import { QUESTIONS } from './questions';
import { LONGEST, type Answer, type Looked, type Source } from './raven';
import { theRaven } from './theRaven';
import { FIRST_TRY } from './unseen';
import { wordsOf } from './words';
import './weirwood.css';

const LEAVES = [
  { id: 'ask', name: 'Ask the raven', plain: 'a question about Hirak, answered from his record' },
  { id: 'trial', name: 'The raven’s trial', plain: 'the questions he is tested on, and how he fared' },
] as const;

const TO_ASK = [
  'What does he do now?',
  'Has he worked with Kafka?',
  'Is he a fit for a data engineering role?',
  'What did he do at Purdue?',
  'Does he know Python, Rust and Scala?',
  'How do I reach him?',
];

/** For stills: `?trouble=` one of these opens with the question already asked; `trial` opens the trial. */
const PRESETS: { [name: string]: string } = {
  kafka: 'Has he worked with Kafka?',
  rust: 'Does he know Python, Rust and Scala?',
  silent: 'What is his salary expectation?',
  role: 'Is he a fit for a data engineering role?',
  mend: 'does he know kubernets, or containers?',
  post: 'What did he do at CloudFinity?',
  skills: 'What are his skills?',
};

/** A question as it is shown back: a long one (a pasted posting) is cut short, with its length said. */
const shown = (question: string, keep: number) => (question.length <= keep ? question : `${question.slice(0, keep).trimEnd()}… (${wordsOf(question).length} words in all)`);

/** For stills, with `?trouble=type&later`: this is typed into the box a key at a time, and sent with Enter. */
const REHEARSAL = 'What does he do at Mercor?';

interface Turn {
  answer: Answer;
  /** How long the raven took over it, in milliseconds. */
  took: number;
}

const placeById = new Map(realm.map((place) => [place.id, place]));

const FATES: { [fate in Looked['fate']]: string } = {
  found: 'in the record',
  mended: 'mended, then found',
  kin: 'not in the record; looked for by its kin',
  missing: 'not in the record',
  passed: 'passed over',
};

const KINDS = { post: 'a post', work: 'a project', school: 'a school', role: 'a kind of role', place: 'a place on this map', link: 'a field of skills' } as const;

/** A passage with the words that were asked after marked in it. */
function Marked({ text, marks }: { text: string; marks: readonly string[] }) {
  const pieces: (string | { marked: string })[] = [];
  let done = 0;
  for (const word of wordsOf(text)) {
    if (word.stop || !marks.includes(word.term)) continue;
    if (word.start > done) pieces.push(text.slice(done, word.start));
    pieces.push({ marked: word.raw });
    done = word.end;
  }
  if (done < text.length) pieces.push(text.slice(done));
  return <>{pieces.map((piece, at) => (typeof piece === 'string' ? piece : <mark key={at}>{piece.marked}</mark>))}</>;
}

/** The heart tree's face: bark, two carved eyes, a mouth, and the red sap they weep. */
function Face({ woke }: { woke: number }) {
  return (
    <svg className="wd-face" viewBox="0 0 140 150" aria-hidden="true" key={woke} data-woke={woke > 0 || undefined}>
      <defs>
        <linearGradient id="wd-bark" x1="0" x2="1">
          <stop offset="0" stopColor="#9d9076" />
          <stop offset="0.3" stopColor="#ece4d0" />
          <stop offset="0.62" stopColor="#e4dac3" />
          <stop offset="1" stopColor="#8f8268" />
        </linearGradient>
        <radialGradient id="wd-sap" cx="0.5" cy="0.4" r="0.7">
          <stop offset="0" stopColor="#e0452f" />
          <stop offset="1" stopColor="#5e1010" />
        </radialGradient>
      </defs>
      {/* The bole, flaring into roots, with two boughs leaving the picture. */}
      <path
        className="wd-trunk"
        d="M14 150 C30 138 36 120 35 96 C34 74 30 58 22 40 L8 22 L16 16 L32 32 C36 20 38 10 36 0 L104 0 C102 10 104 20 108 32 L124 16 L132 22 L118 40 C110 58 106 74 105 96 C104 120 110 138 126 150 Z"
        fill="url(#wd-bark)"
      />
      <g className="wd-grain">
        <path d="M44 150 C47 128 44 104 44 86" />
        <path d="M58 150 C57 140 59 134 58 126" />
        <path d="M84 150 C85 138 82 132 84 124" />
        <path d="M97 150 C94 126 97 104 96 84" />
        <path d="M58 26 C62 20 76 20 82 26" />
        <path d="M46 12 C50 8 56 6 62 6" />
        <path d="M30 150 C36 144 40 138 42 130" />
        <path d="M110 150 C104 144 100 138 98 130" />
      </g>
      <g className="wd-eyes">
        <path d="M42 62 C48 51 60 51 66 64 C59 71 49 71 42 62 Z" />
        <path d="M74 64 C80 51 92 51 98 62 C91 71 81 71 74 64 Z" />
      </g>
      <g className="wd-tears">
        <path d="M52 69 C51 82 54 90 52 106" />
        <path d="M58 69 C59 77 57 81 58 88" />
        <path d="M88 69 C89 84 86 94 88 114" />
        <path d="M82 69 C81 75 83 79 82 84" />
      </g>
      <path className="wd-mouth" d="M50 118 C56 111 62 115 70 112 C78 115 84 111 90 118 C84 129 78 124 70 128 C62 124 56 129 50 118 Z" />
      <path className="wd-tears" d="M70 127 C71 134 69 138 70 145" />
      <g className="wd-leaves">
        <path d="M2 14 l5 -9 l3 6 l8 -4 l-3 9 l8 2 l-8 5 l3 8 l-9 -3 l-4 8 l-2 -9 l-9 1 l6 -7 Z" />
        <path d="M118 2 l4 -7 l2 5 l7 -3 l-3 7 l7 2 l-7 4 l2 7 l-7 -3 l-3 6 l-2 -7 l-7 1 l5 -6 Z" transform="translate(4 8)" />
        <path d="M120 58 l3 -5 l2 4 l5 -2 l-2 5 l5 2 l-5 3 l1 5 l-5 -2 l-3 4 l-1 -5 l-5 0 l4 -4 Z" />
        <path d="M10 62 l3 -5 l2 4 l5 -2 l-2 5 l5 2 l-5 3 l1 5 l-5 -2 l-3 4 l-1 -5 l-5 0 l4 -4 Z" />
        <path d="M24 4 l3 -5 l2 4 l5 -2 l-2 5 l5 2 l-5 3 l1 5 l-5 -2 l-3 4 l-1 -5 l-5 0 l4 -4 Z" transform="translate(0 4)" />
      </g>
    </svg>
  );
}

function Sources({ sources, go, flies }: { sources: readonly Source[]; go: ((place: PlaceId) => void) | undefined; flies: boolean }) {
  const best = Math.max(0, ...sources.map((source) => source.score ?? 0));
  // Passages that stand under one heading (the deeds of one post) are listed once, with all their numbers.
  const groups: { heading: string; numbers: number[]; score: number | null; place: PlaceId | undefined }[] = [];
  sources.forEach((source, at) => {
    const group = groups.find((entry) => entry.heading === source.passage.heading);
    if (group) {
      group.numbers.push(at + 1);
      if (source.score !== null) group.score = Math.max(group.score ?? 0, source.score);
    } else {
      groups.push({ heading: source.passage.heading, numbers: [at + 1], score: source.score, place: source.passage.place });
    }
  });
  return (
    <ol className="wd-sources">
      {groups.map((group, at) => {
        // (One way to each place is enough, on the first heading told there.)
        const place = group.place && groups.findIndex((other) => other.place === group.place) === at ? placeById.get(group.place) : undefined;
        return (
          <li key={group.heading}>
            <span className="wd-numbers">
              {group.numbers.map((number) => (
                <b key={number} id={`wd-source-${number}`}>
                  {number}
                </b>
              ))}
            </span>
            <div>
              <p className="wd-heading">{group.heading}</p>
              {group.score !== null && best > 0 && (
                <p className="wd-score" title="How well the passage matched the words looked for (BM25)">
                  <i style={{ width: `${Math.max(6, (group.score / best) * 100)}%` }} />
                  <span>match {group.score.toFixed(1)}</span>
                </p>
              )}
              {place && place.id !== 'weirwood' && go && (
                <button type="button" onClick={() => go(place.id)}>
                  {flies ? 'Fly to' : 'Go to'} {place.name} <i>{place.plain}</i>
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** How many of a question's words are set out one by one beside the answer. A posting pasted whole has hundreds. */
const MOST_WORDS = 26;

function Told({ turn, go, flies }: { turn: Turn; go: ((place: PlaceId) => void) | undefined; flies: boolean }) {
  const { answer } = turn;
  // Of a long reading, what is shown is what a reader most wants: the words not found, then the rarest of those that were.
  const read = answer.working.words.filter((word) => word.fate !== 'passed');
  const weight = (word: Looked) => (word.fate === 'missing' ? 3 : word.fate === 'found' ? (word.rarity ?? 0) : 2);
  const told = answer.working.words.length <= MOST_WORDS ? answer.working.words : [...read].sort((a, b) => weight(b) - weight(a)).slice(0, MOST_WORDS);
  return (
    <div className="wd-told" data-manner={answer.manner}>
      <section className="wd-answer" role="status" aria-live="polite">
        <p className="wd-asked">
          <span>You asked</span> {shown(answer.asked, 280) || '(nothing)'}
        </p>
        {answer.heard.map((mend) => (
          <p className="wd-mend" key={mend.said}>
            I have read “{mend.said}” as “{mend.as}”.
          </p>
        ))}
        {answer.lines.map((line, at) => {
          const source = line.from === undefined ? undefined : answer.sources[line.from];
          if (!line.quoted || !source) {
            return (
              <p className="wd-says" key={at}>
                {line.text}
              </p>
            );
          }
          return (
            <blockquote key={at}>
              {line.lead && <span className="wd-lead">{line.lead}</span>}
              <p>
                “<Marked text={line.text} marks={source.marks} />”{' '}
                <a href={`#wd-source-${(line.from as number) + 1}`} aria-label={`Source ${(line.from as number) + 1}: ${source.passage.heading}`}>
                  {(line.from as number) + 1}
                </a>
              </p>
              {source.passage.links && (
                <p className="wd-links">
                  {source.passage.links.map((link) => (
                    <a href={link.href} key={link.href} rel="noopener">
                      {link.label}
                    </a>
                  ))}
                </p>
              )}
            </blockquote>
          );
        })}
      </section>

      <aside className="wd-working" aria-label="How the raven read the question">
        <h3>How he read it</h3>
        <p className="wd-read">As {answer.read}.</p>
        {(answer.working.names.length > 0 || answer.working.marking.length > 0 || answer.working.words.length > 0) && (
          <ul className="wd-words">
            {answer.working.names.map((name) => (
              <li key={`name-${name.name}`} data-fate="named">
                <b>{name.name}</b>
                <span>{KINDS[name.kind]}</span>
              </li>
            ))}
            {answer.working.marking.map((word) => (
              <li key={`mark-${word}`} data-fate="kind">
                <b>{word}</b>
                <span>says what kind of question</span>
              </li>
            ))}
            {told.map((word, at) => (
              <li key={`word-${at}`} data-fate={word.fate}>
                <b>{word.word}</b>
                <span>
                  {word.fate === 'mended' ? `read as ${word.as}` : word.fate === 'kin' ? `not in the record; looked for as ${word.as}` : FATES[word.fate]}
                  {word.fate !== 'missing' && word.fate !== 'passed' && word.rarity !== undefined && (
                    <i className="wd-rare" title="How rare the word is in the record: a rare word counts for more">
                      <i style={{ width: `${Math.round(word.rarity * 100)}%` }} />
                    </i>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
        {told.length < answer.working.words.length && (
          <p className="wd-took">
            These are {told.length} of the {answer.working.words.length} words read: those the record lacks, and the rarest of those it has.
          </p>
        )}
        {answer.sources.length > 0 && (
          <>
            <h3>Where it stands in the record</h3>
            <Sources sources={answer.sources} go={go} flies={flies} />
          </>
        )}
        <p className="wd-took">
          {answer.working.passages} passages searched in {turn.took < 1 ? 'under a millisecond' : `${turn.took.toFixed(0)} ms`}, in your browser. No language model.
        </p>
      </aside>
    </div>
  );
}

const SHOWS = [
  { id: 'all', name: 'All' },
  { id: 'unseen', name: 'Held back' },
  { id: 'missed', name: 'Missed at first' },
  { id: 'silent', name: 'Record is silent' },
] as const;

function wanted(row: Row): string {
  const { question } = row;
  const quotes = [...(question.wants ?? []), ...(question.any ?? [])];
  if (question.silent && quotes.length === 0) return 'should say the record is silent';
  if (question.manner?.includes('greeting')) return 'should speak for himself';
  if (quotes.length === 0 && question.first) return 'should quote the right passage first';
  return `${question.silent ? 'should say what is missing, and quote' : 'should quote'} ${quotes.length} passage${quotes.length === 1 ? '' : 's'}${question.any ? ' (any one)' : ''}${question.first ? ', the right one first' : ''}`;
}

function Trial({ onAsk }: { onAsk(question: string): void }) {
  const [run, setRun] = useState(0);
  const report = useMemo(() => examine(theRaven(), QUESTIONS), [run]);
  const [show, setShow] = useState<(typeof SHOWS)[number]['id']>('all');
  const missed = new Set(FIRST_TRY.wrong);
  const rows = report.rows.filter((row) =>
    show === 'all' ? true : show === 'unseen' ? row.question.set === 'unseen' : show === 'missed' ? missed.has(row.question.ask) : row.question.silent === true,
  );

  return (
    <div className="wd-trial">
      <div className="wd-counts">
        <p data-is="honest">
          <b>
            {FIRST_TRY.right} <i>of {FIRST_TRY.asked}</i>
          </b>
          <span>
            <strong>Held back, first try.</strong> Fifty questions written after he was finished, put to him once. This is the number that says how he meets a stranger.
          </span>
        </p>
        <p>
          <b>
            {report.sets.unseen.right} <i>of {report.sets.unseen.asked}</i>
          </b>
          <span>
            <strong>The same fifty, now.</strong> What the first try found has been mended, so these are no longer held back, and this number proves less.
          </span>
        </p>
        <p>
          <b>
            {report.sets.taught.right} <i>of {report.sets.taught.asked}</i>
          </b>
          <span>
            <strong>Tuned on.</strong> Written while he was being built. He passes them by construction; they guard against a change breaking what worked.
          </span>
        </p>
      </div>
      <p className="wd-trial-note">
        Run just now in your browser: {report.rows.length} questions in {report.took.toFixed(0)} ms. Of the {report.unanswerable.asked} the record cannot answer he kept silent on{' '}
        {report.unanswerable.right}; of the {report.answerable.asked} it can, he quoted the right passages for {report.answerable.right}. None of the {FIRST_TRY.wrong.length} first-try
        misses was a false statement about Hirak: nine were silences he had no need to keep.{' '}
        <button type="button" onClick={() => setRun(run + 1)}>
          Run it again
        </button>
      </p>
      <div className="wd-shows" role="group" aria-label="Which questions to show">
        {SHOWS.map((entry) => (
          <button type="button" key={entry.id} aria-pressed={entry.id === show} onClick={() => setShow(entry.id)}>
            {entry.name}
          </button>
        ))}
      </div>
      <ol className="wd-rows">
        {rows.map((row) => (
          <li key={`${row.question.set}-${row.question.ask}`} data-right={row.right}>
            <span className="wd-mark">{row.right ? '✓' : '✗'}</span>
            <button type="button" onClick={() => onAsk(row.question.ask)} title="Put this question to him">
              {row.question.ask || '(nothing asked)'}
            </button>
            <span className="wd-wanted">
              {row.right ? wanted(row) : row.why}
              {missed.has(row.question.ask) ? ' · missed at first try' : ''}
            </span>
            <span className="wd-set">{row.question.set === 'unseen' ? 'held back' : 'tuned on'}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function Weirwood({ go, over }: SystemProps) {
  const raven = useMemo(() => theRaven(), []);
  const ask = (question: string): Turn => {
    const started = performance.now();
    const answer = raven.answer(question);
    return { answer, took: performance.now() - started };
  };
  const preset = debug.ask ?? (debug.trouble ? PRESETS[debug.trouble] : undefined);
  const [leaf, setLeaf] = useState<(typeof LEAVES)[number]['id']>(debug.trouble === 'trial' ? 'trial' : 'ask');
  const [text, setText] = useState('');
  const [turns, setTurns] = useState<Turn[]>(() => (preset ? [ask(preset)] : []));
  const turn = turns.at(-1);
  const box = useRef<HTMLInputElement>(null);

  const put = (question: string) => {
    if (question.trim() === '') return;
    setTurns((old) => [...old, ask(question)]);
    setText('');
    setLeaf('ask');
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    put(text);
  };

  // For stills, with `?trouble=type&later`: a question typed into the real box a key at a time and sent with the
  // form, as a visitor would send it; the page is photographed once the answer is on it.
  useEffect(() => {
    if (debug.trouble !== 'type') return;
    const input = box.current;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (!input || !setValue) return;
    const keys = [...REHEARSAL];
    input.focus();
    const timer = window.setInterval(() => {
      const key = keys.shift();
      if (key === undefined) {
        window.clearInterval(timer);
        input.form?.requestSubmit();
        return;
      }
      setValue.call(input, input.value + key);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, 30);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (debug.trouble === 'type' && turn) releaseShutter();
  }, [turn]);

  const before = [...new Set(turns.slice(0, -1).map((old) => old.answer.asked))].slice(-5);

  return (
    <div className="wd">
      <div className="wd-leaves-row" role="tablist" aria-label="The Weirwood’s two leaves">
        {LEAVES.map((entry) => (
          <button type="button" role="tab" key={entry.id} id={`wd-tab-${entry.id}`} aria-selected={entry.id === leaf} aria-controls="wd-leaf" onClick={() => setLeaf(entry.id)}>
            <b>{entry.name}</b>
            <i>{entry.plain}</i>
          </button>
        ))}
      </div>

      <div className="wd-leaf" id="wd-leaf" role="tabpanel" aria-labelledby={`wd-tab-${leaf}`} data-leaf={leaf}>
        {leaf === 'trial' ? (
          <Trial onAsk={put} />
        ) : (
          <>
            <form className="wd-ask" onSubmit={submit}>
              <Face woke={turns.length} />
              <div>
                <label htmlFor="wd-question">
                  Ask the Three-Eyed Raven <q>The past is already written. The ink is dry.</q>
                </label>
                <div className="wd-box">
                  <input
                    id="wd-question"
                    ref={box}
                    type="text"
                    value={text}
                    maxLength={LONGEST}
                    placeholder="Has he worked with Kafka? Is he a fit for a controls role? Or paste a job posting."
                    autoComplete="off"
                    spellCheck={false}
                    onChange={(event) => setText(event.currentTarget.value)}
                    onPaste={(event) => {
                      // A posting comes in many lines, and a one-line box drops the breaks between them, in some
                      // browsers running the words on either side together. So the breaks are made spaces here.
                      const pasted = event.clipboardData.getData('text');
                      if (!/[\r\n]/.test(pasted)) return;
                      event.preventDefault();
                      const input = event.currentTarget;
                      const from = input.selectionStart ?? input.value.length;
                      const to = input.selectionEnd ?? input.value.length;
                      setText(`${input.value.slice(0, from)}${pasted.replace(/\s+/g, ' ').trim()}${input.value.slice(to)}`.slice(0, LONGEST));
                    }}
                  />
                  <button type="submit" disabled={text.trim() === ''}>
                    Ask
                  </button>
                </div>
                <p className="wd-try">
                  <span>Or ask:</span>
                  {TO_ASK.map((question) => (
                    <button type="button" key={question} onClick={() => put(question)}>
                      {question}
                    </button>
                  ))}
                </p>
                {before.length > 0 && (
                  <p className="wd-try wd-before">
                    <span>Asked before:</span>
                    {before.map((question) => (
                      <button type="button" key={question} onClick={() => put(question)}>
                        {shown(question, 60)}
                      </button>
                    ))}
                  </p>
                )}
              </div>
            </form>

            {turn ? (
              <Told turn={turn} go={go} flies={over !== 'scroll'} key={turns.length} />
            ) : (
              <div className="wd-told" data-manner="waiting">
                <section className="wd-answer">
                  <p className="wd-says">
                    He answers only from what is written: Hirak’s record, cut into {raven.passages.length} passages. Every line of an answer is one of them, word for word, with a
                    number that shows where it stands.
                  </p>
                  <p className="wd-says">Ask for something the record does not hold, and he will say that it does not. Try him with a language Hirak has never claimed.</p>
                </section>
                <aside className="wd-working">
                  <h3>How he works</h3>
                  <ul className="wd-how">
                    <li>
                      <b>Words.</b> The question is cut into words, each reduced to its stem, so that “evaluated” finds “evaluating”.
                    </li>
                    <li>
                      <b>Names.</b> Employers, projects, kinds of role and places on this map are recognised by name.
                    </li>
                    <li>
                      <b>Search.</b> Every passage is scored against the words that are left. A rare word counts for more than a common one.
                    </li>
                    <li>
                      <b>Answer.</b> The best passages are quoted. A word the record lacks is named as missing, not guessed at.
                    </li>
                  </ul>
                </aside>
              </div>
            )}
          </>
        )}
      </div>

      <p className="wd-honest">
        A search engine, not a language model. Hirak’s record is cut into {raven.passages.length} passages; a question is stemmed (Porter), names are recognised, misspellings mended,
        and the passages ranked with BM25, all written for this page and run in your browser. Every fact he gives is a passage quoted whole, so he cannot say what is not written; he can
        misread a question, or fail to find what is there. He takes each question on its own, and does not remember the last.
      </p>
    </div>
  );
}
