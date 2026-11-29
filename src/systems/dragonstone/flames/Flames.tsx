// The flames, on screen: a rumour told to them, what they make of it and
// which words decided it; and beside that, how far they are to be trusted.

import { useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { calibrate, curve, measure, unpack } from './evaluate';
import { FEWEST, createModel, type Push, type Weights } from './model';
import shipped from './weights.json';

const weights = shipped as unknown as Weights;

/** Rumours to try, written for this page: two of the sort the flames were taught on, two from the realm, which they were not. */
const RUMOURS = [
  { label: 'A claim with numbers', text: 'Says unemployment has fallen by more than 20 percent since 2010, while average wages are still lower than in most countries.' },
  { label: 'A warning', text: 'This is a government scheme to take your guns, and nothing has ever been done about it.' },
  { label: 'Of the Wall', text: 'The Wall is seven hundred feet high and has stood for eight thousand years.' },
  { label: 'Of dragons', text: 'Dragons hatched again on Dragonstone.' },
];

const SETS = [
  { id: 'unseen', name: 'Never seen before', plain: 'the honest test' },
  { id: 'seen', name: 'Seen in teaching', plain: 'a leaked test' },
] as const;

const hundred = (share: number | null) => (share === null ? '–' : `${Math.round(share * 100)}`);

/** A push drawn as a bar: how long, out of the longest on show. */
function Pushes({ title, pushes, longest, way }: { title: string; pushes: Push[]; longest: number; way: 'true' | 'false' }) {
  return (
    <div className="fl-side" data-way={way}>
      <h4>{title}</h4>
      {pushes.length === 0 && <p className="fl-none">Nothing.</p>}
      <ul>
        {pushes.map((push) => (
          <li key={push.term}>
            <span>{push.term}</span>
            <i style={{ width: `${Math.max(4, (Math.abs(push.push) / longest) * 100)}%` }} />
            <b>{Math.abs(push.push).toFixed(2)}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Flames({ preset }: { preset: string | undefined }) {
  const model = useMemo(() => createModel(weights), []);
  const sets = useMemo(() => ({ unseen: unpack(shipped.unseen), seen: unpack(shipped.seen) }), []);
  const [text, setText] = useState((preset === 'lore' ? RUMOURS[2] : RUMOURS[0])?.text ?? '');
  const [set, setSet] = useState<'unseen' | 'seen'>(preset === 'leak' ? 'seen' : 'unseen');
  /** How sure the flames must be that a statement is false before they cry false, in hundredths. */
  const [bar, setBar] = useState(50);

  const reading = useMemo(() => model.read(text), [model, text]);
  const blind = reading.words < FEWEST || reading.known === 0;
  const chance = reading.chance;
  const lean = Math.abs(chance - 0.5);
  const towardsFalse = reading.pushes.filter((push) => push.push < 0).slice(0, 5);
  const towardsTrue = reading.pushes.filter((push) => push.push > 0).slice(0, 5);
  const longest = Math.max(0.0001, ...reading.pushes.map((push) => Math.abs(push.push)));

  const answers = sets[set];
  const measures = useMemo(() => measure(answers, bar / 100), [answers, bar]);
  const roc = useMemo(() => curve(answers), [answers]);
  const honest = useMemo(() => measure(sets.unseen), [sets]);
  const calibration = useMemo(() => calibrate(answers, 5), [answers]);
  const sure = calibration.bins.filter((bin) => bin.count >= 20).at(-1);
  const path = roc.points.map((point, at) => `${at === 0 ? 'M' : 'L'}${(point.accused * 100).toFixed(1)} ${(100 - point.caught * 100).toFixed(1)}`).join(' ');
  const falses = measures.caught + measures.missed;
  const trues = measures.accused + measures.cleared;

  return (
    <div className="fl">
      <div className="fl-ask">
        <label className="fl-rumour">
          <span>
            Tell the flames a rumour <q>The night is dark and full of terrors.</q> <cite>Melisandre</cite>
          </span>
          <textarea value={text} onChange={(event) => setText(event.currentTarget.value.slice(0, 600))} rows={2} spellCheck={false} />
        </label>
        <p className="fl-try">
          Or try:
          {RUMOURS.map((rumour) => (
            <button type="button" key={rumour.label} aria-pressed={rumour.text === text} onClick={() => setText(rumour.text)}>
              {rumour.label}
            </button>
          ))}
        </p>

        <section className="fl-answer" data-lean={blind ? 'blind' : chance < 0.5 ? 'false' : 'true'} role="status">
          <p className="fl-says">
            {reading.words < FEWEST
              ? 'The flames need more to go on'
              : reading.known === 0
                ? 'The flames see nothing in this'
                : `The flames ${lean < 0.05 ? 'barely lean' : lean < 0.15 ? 'lean' : 'lean hard'} towards ${chance < 0.5 ? 'false' : 'true'}`}
          </p>
          <p>
            {reading.words < FEWEST
              ? 'Three words at least. The model was taught on whole statements.'
              : reading.known === 0
                ? 'Not one word or pair of words here is among the five thousand they know.'
                : `They give it ${hundred(chance)} chances in 100 of being true, from ${reading.known} of its words and pairs of words. The rest they do not know.`}
          </p>
          <div className="fl-gauge" aria-hidden="true">
            <span>false</span>
            <div>
              <i style={{ left: `${(blind ? 0.5 : chance) * 100}%` }} />
            </div>
            <span>true</span>
          </div>
        </section>

        <section className="fl-why">
          <h3>Which words decided it</h3>
          <p className="fl-read">
            {reading.pieces.map((piece, at) =>
              piece.push === null ? (
                <span key={at}>{piece.text}</span>
              ) : (
                <mark key={at} data-way={piece.push < 0 ? 'false' : 'true'} style={{ '--weight': Math.min(1, Math.abs(piece.push) / longest).toFixed(2) } as CSSProperties}>
                  {piece.text}
                </mark>
              ),
            )}
          </p>
          <div className="fl-sides">
            <Pushes title="Pushing towards false" pushes={towardsFalse} longest={longest} way="false" />
            <Pushes title="Pushing towards true" pushes={towardsTrue} longest={longest} way="true" />
          </div>
        </section>
      </div>

      <div className="fl-trust">
        <section>
          <h3>How far to trust them</h3>
          <div className="fl-sets" role="group" aria-label="Which statements to test them on">
            {SETS.map((entry) => (
              <button type="button" key={entry.id} aria-pressed={entry.id === set} onClick={() => setSet(entry.id)}>
                <b>{entry.name}</b>
                <i>{entry.plain}</i>
              </button>
            ))}
          </div>
          <p className="fl-score">
            <b>{hundred(measures.accuracy)}</b> in 100 right
            <span>
              on {measures.total.toLocaleString('en-US')} statements checked by PolitiFact. Always answering “true” would be right {hundred(measures.idle)} in
              100.
            </span>
          </p>
          {set === 'seen' && (
            <p className="fl-leak">
              This is what a leak looks like. Tested on the statements they learnt from, the same flames seem {Math.round((measures.accuracy - honest.accuracy) * 100)}{' '}
              points better than they are. A score means nothing until you know what the test had already shown the model.
            </p>
          )}
        </section>

        <section>
          <label className="fl-bar">
            <span>
              Cry “false” when they are at least <b>{bar}%</b> sure of it
            </span>
            <input type="range" min={20} max={80} step={1} value={bar} onChange={(event) => setBar(Number(event.currentTarget.value))} />
          </label>
          <table className="fl-table">
            <thead>
              <tr>
                <td />
                <th scope="col">cried false</th>
                <th scope="col">let pass</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">{falses} false</th>
                <td data-is="good">
                  <b>{measures.caught}</b> caught
                </td>
                <td data-is="bad">
                  <b>{measures.missed}</b> missed
                </td>
              </tr>
              <tr>
                <th scope="row">{trues} true</th>
                <td data-is="bad">
                  <b>{measures.accused}</b> accused
                </td>
                <td data-is="good">
                  <b>{measures.cleared}</b> cleared
                </td>
              </tr>
            </tbody>
          </table>
          <dl className="fl-measures">
            <div>
              <dt>
                Precision <i>of those they cry false at, how many are</i>
              </dt>
              <dd>{hundred(measures.precision)}%</dd>
            </div>
            <div>
              <dt>
                Recall <i>of the false ones, how many they catch</i>
              </dt>
              <dd>{hundred(measures.recall)}%</dd>
            </div>
            <div>
              <dt>
                F1 <i>the two in one number</i>
              </dt>
              <dd>{hundred(measures.f1)}%</dd>
            </div>
          </dl>
        </section>

        <section className="fl-curve">
          <svg viewBox="-2 -2 104 104" role="img" aria-label={`The ROC curve: area ${roc.area.toFixed(2)}`}>
            <rect x="0" y="0" width="100" height="100" />
            <line x1="0" y1="100" x2="100" y2="0" />
            <path d={path} />
            <circle cx={trues > 0 ? (measures.accused / trues) * 100 : 0} cy={100 - (measures.recall ?? 0) * 100} r="3.2" />
          </svg>
          <p>
            <b>Every bar at once.</b> Across, true statements accused; up, false ones caught. The dot is the bar above, the dashed line a coin. Area
            under the curve <b>{roc.area.toFixed(2)}</b> (a coin: 0.50).
            {sure && (
              <>
                {' '}
                When they say {Math.round(sure.said * 10)} in 10 true, {Math.round(sure.were * 10)} in 10 are.
              </>
            )}
          </p>
        </section>

      </div>

      <p className="fl-honest">
        A real model, run in your browser: TF-IDF over words and pairs of words into a logistic regression, the baseline of Hirak’s Fake News
        Detection project, written again and taught for this page on the LIAR dataset (W. Y. Wang, 2017), {shipped.about.taught.toLocaleString('en-US')}{' '}
        statements from American politics with PolitiFact’s rulings. It judges how a statement is worded, not whether it is true, and it has
        learnt the bias of its data: some names and subjects count against a statement whatever is said of them. It is not that project’s code
        or its trained models, and nobody should settle a question with it.
      </p>
    </div>
  );
}
