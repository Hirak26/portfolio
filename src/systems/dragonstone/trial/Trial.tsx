// Trial by combat, on screen: the task and its requirements, the two answers
// side by side, a champion to name, and then the fight, check by check.

import { useEffect, useMemo, useRef, useState } from 'react';
import { releaseShutter } from '../../../system/shutter';
import { BOUTS } from './bouts';
import { rule, strike, type Blow, type Bout, type Finding } from './harness';

/** A bout once a champion has been named: who, and the blows struck so far. */
interface Round {
  named: 0 | 1;
  blows: Blow[];
}

type Kind = 'note' | 'text' | 'word' | 'number' | null;

const TOKEN =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`)|\b(const|let|var|function|return|if|else|for|while|of|new|class|constructor|this|export|default|continue|null|undefined)\b|\b(\d+)\b/g;

/** A champion's source cut into comments, strings, keywords, numbers and the rest, for a little colour. */
export function tint(source: string): { text: string; kind: Kind }[] {
  const pieces: { text: string; kind: Kind }[] = [];
  let done = 0;
  for (const match of source.matchAll(TOKEN)) {
    if (match.index > done) pieces.push({ text: source.slice(done, match.index), kind: null });
    pieces.push({ text: match[0], kind: match[1] ? 'note' : match[2] ? 'text' : match[3] ? 'word' : 'number' });
    done = match.index + match[0].length;
  }
  if (done < source.length) pieces.push({ text: source.slice(done), kind: null });
  return pieces;
}

const NUMERALS = ['I', 'II', 'III'];
const NUMBERS = ['none', 'one', 'two', 'three', 'four', 'five', 'six'];
/** "all six requirements", "four of the six requirements". */
const met = (count: number, of: number) => (count === of ? `all ${NUMBERS[of]} requirements` : `${NUMBERS[count]} of the ${NUMBERS[of]}`);
/** A name as it reads in the middle of a sentence: "the Hound", not "The Hound". */
const mid = (name: string) => name.replace(/^The /, 'the ');

function Mark({ finding }: { finding: Finding | undefined }) {
  if (!finding) return <span className="tr-mark" data-is="waiting" role="img" aria-label="not yet tried" />;
  return (
    <span className="tr-mark" data-is={finding.ok ? 'met' : 'failed'}>
      {finding.ok ? '✓' : '✗'}
      <span className="tr-sr">{finding.ok ? 'passed' : 'failed'}</span>
    </span>
  );
}

/** For stills: which bout to open on, with which champion already named and the fight already fought. */
const PRESETS: Record<string, { bout: string; named: 0 | 1 }> = {
  viper: { bout: 'merge', named: 0 },
  bronn: { bout: 'cache', named: 1 },
  hound: { bout: 'words', named: 0 },
};

export function Trial({ preset }: { preset: string | undefined }) {
  const opened = preset ? PRESETS[preset] : undefined;
  const [at, setAt] = useState(() => Math.max(0, BOUTS.findIndex((entry) => entry.id === opened?.bout)));
  const [rounds, setRounds] = useState<Record<string, Round>>(() => {
    const bout = BOUTS.find((entry) => entry.id === opened?.bout);
    return bout && opened ? { [bout.id]: { named: opened.named, blows: bout.checks.map((check) => strike(bout, check)) } } : {};
  });
  const bout = BOUTS[at] as Bout;
  const round = rounds[bout.id];
  const fighting = round !== undefined && round.blows.length < bout.checks.length;
  const ruling = useMemo(() => (round ? rule(bout, round.blows) : null), [bout, round]);
  const over = round !== undefined && !fighting;

  // The fight: one check at a time, with a breath between, so each blow can be seen to land.
  useEffect(() => {
    if (!round || !fighting) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(
      () => {
        const check = bout.checks[round.blows.length];
        if (!check) return;
        const blow = strike(bout, check);
        setRounds((old) => {
          const now = old[bout.id];
          // (Unless the bout was started over, or left, in the meantime.)
          if (!now || now.blows.length !== round.blows.length) return old;
          return { ...old, [bout.id]: { ...now, blows: [...now.blows, blow] } };
        });
      },
      calm ? 0 : round.blows.length === 0 ? 300 : 430,
    );
    return () => window.clearTimeout(timer);
  }, [bout, round, fighting]);

  // For stills, with `?trouble=fight&later`: the second champion's button is pressed as a visitor would press it, the
  // fight is left to run check by check, and the page is photographed once the trial has ruled.
  const yard = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (preset !== 'fight') return;
    if (!round) yard.current?.querySelectorAll<HTMLButtonElement>('.tr-champion header button')[1]?.click();
    else if (over) releaseShutter();
  }, [preset, round, over]);

  const settled = BOUTS.filter((entry) => (rounds[entry.id]?.blows.length ?? 0) === entry.checks.length);
  const calledRight = settled.filter((entry) => {
    const fought = rounds[entry.id] as Round;
    return rule(entry, fought.blows).winner === fought.named;
  }).length;

  /** How a champion stands on a requirement so far. */
  const standing = (mark: string, side: 0 | 1): Finding | undefined => {
    const on = bout.checks.filter((check) => check.requirement === mark);
    const struck = (round?.blows ?? []).filter((blow) => blow.check.requirement === mark);
    const failed = struck.find((blow) => !blow.findings[side].ok);
    if (failed) return failed.findings[side];
    return struck.length === on.length ? { ok: true } : undefined;
  };

  const name = (side: 0 | 1) => bout.champions[side].name;

  return (
    <div className="tr">
      <div className="tr-bouts" role="group" aria-label="The three trials">
        {BOUTS.map((entry, index) => {
          const fought = rounds[entry.id];
          const done = fought && fought.blows.length === entry.checks.length;
          return (
            <button type="button" key={entry.id} aria-pressed={index === at} onClick={() => setAt(index)}>
              <b>
                {NUMERALS[index]} · {entry.name}
              </b>
              <i>
                {entry.task}
                {done ? ' · fought' : ''}
              </i>
            </button>
          );
        })}
      </div>

      <div className="tr-brief">
        <section className="tr-task">
          <h3>
            The task <span>{bout.where}</span>
          </h3>
          <p>{bout.asks}</p>
          <code>{bout.signature}</code>
          <table>
            <thead>
              <tr>
                <th scope="col">It must</th>
                <th scope="col" title={name(0)}>
                  {name(0).replace(/^(The|Ser|Lord) /, '')}
                </th>
                <th scope="col" title={name(1)}>
                  {name(1).replace(/^(The|Ser|Lord) /, '')}
                </th>
              </tr>
            </thead>
            <tbody>
              {bout.requirements.map((requirement) => (
                <tr key={requirement.mark}>
                  <th scope="row">
                    <b>{requirement.mark}</b> {requirement.text}
                  </th>
                  <td>
                    <Mark finding={standing(requirement.mark, 0)} />
                  </td>
                  <td>
                    <Mark finding={standing(requirement.mark, 1)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      <div className="tr-yard" data-stage={round ? 'fought' : 'reading'} ref={yard}>
        <div className="tr-champions">
          {bout.champions.map((champion, index) => {
            const side = index as 0 | 1;
            return (
              <article key={champion.name} className="tr-champion" data-named={round?.named === side || undefined} data-won={(over && ruling?.winner === side) || undefined}>
                <header>
                  <div>
                    <h3>{champion.name}</h3>
                    <p>{champion.title}</p>
                  </div>
                  {round ? (
                    <p className="tr-tag">
                      {round.named === side ? 'your champion' : ''}
                      {over && ruling?.winner === side ? (round.named === side ? ' · the victor' : 'the victor') : ''}
                    </p>
                  ) : (
                    <button type="button" onClick={() => setRounds((old) => ({ ...old, [bout.id]: { named: side, blows: [] } }))}>
                      Name {champion.name}
                    </button>
                  )}
                </header>
                <pre tabIndex={0} role="region" aria-label={`${champion.name}’s answer`}>
                  <code>
                    {tint(champion.source.trimEnd()).map((piece, key) =>
                      piece.kind ? (
                        <span key={key} data-kind={piece.kind}>
                          {piece.text}
                        </span>
                      ) : (
                        piece.text
                      ),
                    )}
                  </code>
                </pre>
                {over && (
                  <p className="tr-remark">
                    {/* (What stands between backticks in a remark is code.) */}
                    {bout.remarks[side].split('`').map((part, key) => (key % 2 === 1 ? <code key={key}>{part}</code> : part))}
                  </p>
                )}
              </article>
            );
          })}
        </div>

        <section className="tr-verdict" data-over={over || undefined} role="status">
          {!round && (
            <p>
              Read both answers and name your champion. Then the trial runs them: every check is the answer’s own code, run here in your browser.
            </p>
          )}
          {round && fighting && (
            <p>
              <b>The fight is on.</b> Check {round.blows.length + 1} of {bout.checks.length}…
            </p>
          )}
          {round && over && ruling && (
            <>
              <p className="tr-finds">
                {ruling.winner === null
                  ? 'The trial is a draw'
                  : `The trial finds for ${mid(name(ruling.winner))}`}
              </p>
              <p>
                {name(0)} met {met(ruling.score[0], bout.requirements.length)}, {mid(name(1))} {met(ruling.score[1], bout.requirements.length)}. You
                named {mid(name(round.named))}
                {ruling.winner === round.named ? ', and the trial agreed.' : ruling.winner === null ? '.' : '; the trial did not.'}
              </p>
              <p className="tr-called">
                Called as the trial ruled: {calledRight} of {settled.length} so far.{' '}
                <button
                  type="button"
                  onClick={() =>
                    setRounds((old) => {
                      const { [bout.id]: _, ...rest } = old;
                      return rest;
                    })
                  }
                >
                  Fight this one again
                </button>
              </p>
            </>
          )}
        </section>

        <section className="tr-blows" aria-label="The checks, as they are run">
          {round && (
            <ol>
              {round.blows.map((blow, index) => (
                <li key={index}>
                  <p className="tr-tries">
                    <b>{blow.check.requirement}</b> {blow.check.tries}
                  </p>
                  {blow.findings.map((finding, side) => (
                    <p key={side} className="tr-finding" data-is={finding.ok ? 'met' : 'failed'}>
                      <Mark finding={finding} />
                      <span>{finding.ok ? (finding.note ?? '') : finding.why}</span>
                    </p>
                  ))}
                </li>
              ))}
            </ol>
          )}
        </section>

        <p className="tr-honest">
          The three tasks and both answers to each were written for this page, in the manner of AI coding assistants, to show the work: at Mercor
          Hirak designs tasks for AI coding agents and compares their answers for correctness, code quality and adherence to what was asked. These
          are not Mercor’s tasks, and not the output of any named model. The checks are real: each answer’s code is run in your browser.
        </p>
      </div>
    </div>
  );
}
