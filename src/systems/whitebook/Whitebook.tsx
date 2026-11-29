// The White Book's screen: three desks, each with a copy of the page that can
// be written on, the road and the tower beneath them, and beside them the
// verdict (do the copies agree?) and the ways to make that hard.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, CSSProperties } from 'react';
import { flushSync } from 'react-dom';
import { debug } from '../../system/debug';
import { releaseShutter } from '../../system/shutter';
import type { SystemProps } from '../registry';
import type { Copy } from './crdt';
import { handiwork } from './hand';
import { CAP, TOWER, createScriptorium, follow, type Courier, type Happening, type Rule, type Scriptorium, type Verdict } from './scriptorium';
import './whitebook.css';

/** Each scribe's ink, by site: the page as it was found, then Selmy's wheat, Lannister crimson and the blue of Tarth. */
const INKS = ['#3a2f25', '#7d5100', '#9b1c1c', '#1d4f91'] as const;

const RULES: { rule: Rule; name: string; plain: string; says: string }[] = [
  {
    rule: 'book',
    name: 'The book’s rule',
    plain: 'a CRDT',
    says: 'Every letter has a name of its own and hangs from the letter it was written beside, so a change can arrive late, twice or out of order and still find its place.',
  },
  {
    rule: 'plain',
    name: 'The plain rule',
    plain: 'places only',
    says: 'A change says only “put this letter at place 41”. By the time it arrives, place 41 is somewhere else. Set two scribes writing at once and see.',
  },
];

/** A run of letters in one ink. */
interface Run {
  site: number;
  gone: boolean;
  text: string;
}

function runsOf(copy: Copy, ghosts: boolean): Run[] {
  const runs: Run[] = [];
  let last: Run | undefined;
  const add = (site: number, gone: boolean, value: string) => {
    if (last && last.site === site && last.gone === gone) last.text += value;
    else runs.push((last = { site, gone, text: value }));
  };
  if (ghosts) {
    // (A scraped line-break is shown as a mark, so that it does not break the line it no longer breaks.)
    for (const letter of copy.remembered()) add(letter.site, letter.gone, letter.gone && letter.value === '\n' ? '¶' : letter.value);
  } else {
    const text = copy.text();
    const authors = copy.authors();
    for (let at = 0; at < text.length; at += 1) add(authors[at] ?? 0, false, text[at] as string);
  }
  return runs;
}

const changes = (count: number) => (count === 1 ? '1 change' : `${count} changes`);

function sentence(room: Scriptorium, verdict: Verdict): { state: 'agree' | 'behind' | 'apart' | 'split'; head: string; detail: string } {
  const rest = verdict.owed > 0 ? `${changes(verdict.owed)} still on the road among the rest.` : 'The rest read the same.';
  if (verdict.split) {
    return {
      state: 'split',
      head: 'The copies disagree',
      detail: 'Every change has been delivered to every desk, and they read differently. Under this rule nothing will mend them.',
    };
  }
  if (verdict.away.length > 0) {
    const names = verdict.away.map((entry) => room.scribes[entry.site - 1]?.short ?? '');
    const own = verdict.away.reduce((sum, entry) => sum + entry.own, 0);
    const missed = verdict.away.reduce((sum, entry) => sum + entry.missed, 0);
    return {
      state: 'apart',
      head: `${names.join(' and ')} ${names.length === 1 ? 'is' : 'are'} away`,
      detail: `${changes(own)} to hand in on coming home, ${changes(missed)} to take up. ${rest}`,
    };
  }
  if (verdict.owed > 0) return { state: 'behind', head: 'Catching up', detail: `${changes(verdict.owed)} on the road or waiting to be sent.` };
  return { state: 'agree', head: 'The copies agree', detail: 'All three desks and the tower read the same, letter for letter.' };
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** The road between the desks and the tower, and the pages on it. */
function drawRoad(canvas: HTMLCanvasElement, room: Scriptorium, centres: readonly number[]) {
  const context = canvas.getContext('2d');
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!context || width === 0 || centres.length < 3) return;
  const scale = canvas.width / width;
  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.clearRect(0, 0, width, height);

  const spread = Math.min(64, width * 0.08);
  const ends = centres.map((x, index) => ({ x0: x, y0: 2, x1: width / 2 + (index - 1) * spread, y1: height - 2 }));

  room.scribes.forEach((scribe, index) => {
    const end = ends[index];
    if (!end) return;
    context.beginPath();
    context.moveTo(end.x0, end.y0);
    context.lineTo(end.x1, end.y1);
    context.lineWidth = scribe.away ? 1 : 1.5;
    context.strokeStyle = scribe.away ? 'rgb(140 28 28 / 0.75)' : 'rgb(184 146 90 / 0.55)';
    context.setLineDash(scribe.away ? [3, 6] : []);
    context.stroke();
    context.setLineDash([]);
    if (scribe.away) {
      // A shut gate across the road.
      const x = end.x0 + (end.x1 - end.x0) * 0.3;
      const y = end.y0 + (end.y1 - end.y0) * 0.3;
      context.fillStyle = '#b3402f';
      context.fillRect(x - 11, y - 1.5, 22, 3);
      context.fillRect(x - 11, y - 6, 2, 12);
      context.fillRect(x + 9, y - 6, 2, 12);
    }
  });

  context.font = '600 9px "JetBrains Mono Variable", ui-monospace, monospace';
  context.textBaseline = 'middle';
  for (const courier of room.couriers) {
    const down = courier.to === TOWER;
    const end = ends[(down ? courier.from : courier.to) - 1];
    if (!end) continue;
    const span = courier.arrives - courier.sent;
    let along = courier.fell !== undefined ? (courier.lostAt ?? 1) : (room.time - courier.sent) / span;
    along = Math.max(0, Math.min(1, along));
    const u = down ? along : 1 - along;
    // Pages bound for the tower keep to the left of the road, pages from it to the right.
    const x = end.x0 + (end.x1 - end.x0) * u + (down ? -7 : 7);
    const y = end.y0 + (end.y1 - end.y0) * u;
    const fade = courier.fell !== undefined ? Math.max(0, 1 - (room.time - courier.fell) / 0.7) : 1;
    context.globalAlpha = fade;
    page(context, courier, x, y);
    context.globalAlpha = 1;
  }
}

function page(context: CanvasRenderingContext2D, courier: Courier, x: number, y: number) {
  if (courier.ops.length === 0) {
    // A roll-call, or an answer with nothing to mend: a question, not a page.
    context.beginPath();
    context.arc(x, y, 2.4, 0, Math.PI * 2);
    context.strokeStyle = 'rgb(220 192 137 / 0.6)';
    context.lineWidth = 1;
    context.stroke();
    return;
  }
  const ink = INKS[courier.ops[0]?.site ?? 0] ?? INKS[0];
  if (courier.again) {
    context.fillStyle = '#b9a67c';
    context.fillRect(x - 2, y - 3, 8, 10);
  }
  context.fillStyle = '#ebdfc3';
  context.fillRect(x - 4, y - 5, 8, 10);
  context.fillStyle = ink;
  context.fillRect(x - 4, y - 5, 8, 3.5);
  if (courier.fell !== undefined) {
    context.strokeStyle = '#d2452f';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(x - 6, y - 7);
    context.lineTo(x + 6, y + 7);
    context.moveTo(x + 6, y - 7);
    context.lineTo(x - 6, y + 7);
    context.stroke();
  } else if (courier.ops.length > 1) {
    context.fillStyle = 'rgb(223 207 171 / 0.85)';
    context.textAlign = courier.to === TOWER ? 'right' : 'left';
    context.fillText(`${courier.ops.length}`, x + (courier.to === TOWER ? -7 : 7), y + 0.5);
  }
}

/**
 * For stills, with `?trouble=type&later`: keys struck at a desk as a visitor's would be, through the text box itself,
 * so that the path from a keystroke to a change is tried in a real browser. A new line at the foot of the page, a
 * pair of brackets, the cursor moved back between them, and a sentence typed there, while the others' letters keep
 * arriving above. The sentence comes out whole and inside its brackets only if the cursor is kept in its place.
 */
const REHEARSAL = [...'\n[]', 'back', ...'So wrote a visitor.'];

function rehearsal(area: () => HTMLTextAreaElement | null | undefined) {
  const keys = debug.trouble === 'type' ? REHEARSAL.slice() : [];
  const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
  let beat = 0;
  /** Call once a frame. */
  return () => {
    const box = area();
    beat += 1;
    if (keys.length === 0 || !box || !setValue || beat % 3 !== 0) return;
    if (document.activeElement !== box) {
      box.focus();
      box.setSelectionRange(box.value.length, box.value.length);
    }
    const key = keys.shift() as string;
    const at = box.selectionStart;
    if (key === 'back') {
      box.setSelectionRange(at - 1, at - 1);
    } else {
      setValue.call(box, box.value.slice(0, at) + key + box.value.slice(at));
      box.setSelectionRange(at + 1, at + 1);
      box.dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (keys.length === 0) setTimeout(releaseShutter, 1600);
  };
}

/** For stills: what to have happened already when the book is opened. */
const PRESETS: Record<string, { rule?: Rule; ghosts?: boolean; held?: boolean; set(room: Scriptorium): void }> = {
  write: {
    held: true,
    set(room) {
      for (const scribe of room.scribes) room.setWriting(scribe.site, true);
      room.run(6.4);
    },
  },
  away: {
    set(room) {
      room.setAway(2, true);
      for (const scribe of room.scribes) room.setWriting(scribe.site, true);
      room.run(26);
    },
  },
  hard: {
    held: true,
    set(room) {
      room.setHard(true);
      for (const scribe of room.scribes) room.setWriting(scribe.site, true);
      room.run(9.2);
    },
  },
  plain: {
    rule: 'plain',
    set(room) {
      for (const scribe of room.scribes) room.setWriting(scribe.site, true);
      room.run(40);
    },
  },
  // A hand typing at Ser Brienne's desk while the other two write: see `rehearsal` below.
  type: {
    set(room) {
      room.setWriting(1, true);
      room.setWriting(2, true);
      room.run(2);
    },
  },
  ghosts: {
    ghosts: true,
    set(room) {
      for (const scribe of room.scribes) room.setWriting(scribe.site, true);
      room.run(14);
      room.edit(2, 0, 5, 'HIRAK');
      room.run(26);
    },
  },
};

export default function WhiteBook(_: SystemProps) {
  const preset = debug.trouble ? PRESETS[debug.trouble] : undefined;
  const [rule, setRule] = useState<Rule>(preset?.rule ?? 'book');
  /** Which page of the book is open: a fresh one starts the scribes over. */
  const [leaf, setLeaf] = useState(0);
  const room = useMemo(() => createScriptorium(1502 + leaf * 7, rule), [rule, leaf]);
  const [, setDrawn] = useState(0);
  const redraw = () => setDrawn((count) => count + 1);
  const [running, setRunning] = useState(!preset?.held);
  const [ghosts, setGhosts] = useState(preset?.ghosts ?? false);
  const [log, setLog] = useState<Happening[]>([]);
  const live = useRef({ running });
  live.current.running = running;

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const desksRef = useRef<HTMLDivElement>(null);
  const areas = useRef<(HTMLTextAreaElement | null)[]>([]);
  const inks = useRef<(HTMLDivElement | null)[]>([]);
  /** How each page read when it was last drawn, to tell what a hand then did to it. */
  const drawn = useRef<string[]>([]);
  /** Where each desk's cursor should be put once its page is redrawn. */
  const cursors = useRef<([number, number] | null)[]>([null, null, null]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const desks = desksRef.current;
    if (!canvas || !desks) return;
    if (room.time === 0) {
      if (preset) preset.set(room);
      else if (leaf === 0) {
        // Two of the three are already at work when the book is opened; the third is the visitor's to set going.
        room.setWriting(1, true);
        room.setWriting(3, true);
      }
    }
    // (Only if there is something to say: in development this runs twice, and the second time has nothing new.)
    const first = room.happenings();
    if (first.length > 0) setLog(first.reverse().slice(0, 4));

    let centres: number[] = [];
    const measure = () => {
      const box = canvas.getBoundingClientRect();
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(box.width * ratio);
      canvas.height = Math.round(box.height * ratio);
      centres = [...desks.children].map((desk) => {
        const at = desk.getBoundingClientRect();
        return at.left + at.width / 2 - box.left;
      });
    };
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(desks);

    const rehearse = rehearsal(() => areas.current[2]);
    let frame = 0;
    let last = performance.now();
    let seen = -1;
    let toldAt = 0;
    const tick = (now: number) => {
      const passed = Math.min(0.25, (now - last) / 1000);
      last = now;
      if (live.current.running) room.step(passed);

      // Others have written on these pages: move each desk's cursor along with the letters around it.
      room.scribes.forEach((scribe, index) => {
        const effects = room.effects(scribe.site);
        const area = areas.current[index];
        if (effects.length === 0 || !area || document.activeElement !== area) return;
        let [start, end] = cursors.current[index] ?? [area.selectionStart, area.selectionEnd];
        for (const effect of effects) {
          start = follow(start, effect);
          end = follow(end, effect);
        }
        cursors.current[index] = [start, end];
      });

      const news = room.happenings();
      if (room.revision !== seen || news.length > 0 || now - toldAt > 300) {
        seen = room.revision;
        toldAt = now;
        // At once, not when React next has a moment: a key struck before the page was redrawn would be read against the old page.
        flushSync(() => {
          if (news.length > 0) setLog((old) => [...news.reverse(), ...old].slice(0, 4));
          redraw();
        });
      }
      drawRoad(canvas, room, centres);
      rehearse();
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      watcher.disconnect();
    };
  }, [room, leaf, preset]);

  // After every redraw: note how each page now reads, and put back any cursor the redraw displaced.
  useLayoutEffect(() => {
    room.scribes.forEach((scribe, index) => {
      drawn.current[index] = scribe.copy.text();
      const area = areas.current[index];
      const cursor = cursors.current[index];
      cursors.current[index] = null;
      if (!area || !cursor || document.activeElement !== area) return;
      area.setSelectionRange(cursor[0], cursor[1]);
    });
  });

  const write = (index: number, event: ChangeEvent<HTMLTextAreaElement>) => {
    const scribe = room.scribes[index];
    if (!scribe) return;
    const area = event.currentTarget;
    const { at, removed, written } = handiwork(drawn.current[index] ?? '', area.value, area.selectionStart);
    const took = room.edit(scribe.site, at, removed, written);
    // (If the page was full and took less than was typed, the cursor goes where the writing stopped.)
    if (took !== written.length) cursors.current[index] = [at + took, at + took];
    redraw();
  };

  const turnLeaf = (next: Rule) => {
    setRule(next);
    setLeaf((count) => count + 1);
    setLog([]);
    setGhosts(false);
  };

  const verdict = room.verdict();
  const tally = room.tally();
  const said = sentence(room, verdict);
  const towerMark = verdict.marks[3] ?? '';
  const idle = room.scribes.filter((scribe) => !scribe.writing && !scribe.spent);
  const ruling = RULES.find((entry) => entry.rule === rule) ?? RULES[0];
  const style = Object.fromEntries(INKS.map((ink, site) => [`--wb-ink-${site}`, ink])) as CSSProperties;

  return (
    <div className="wb" style={style} data-state={said.state}>
      <div className="wb-main">
        <p className="wb-lead">
          Three copies of one page. Write on any of them, or set the scribes writing, and watch each change cross to the others.
        </p>

        <div className="wb-desks" ref={desksRef}>
          {room.scribes.map((scribe, index) => {
            const text = scribe.copy.text();
            const reads = verdict.marks[index] ?? '';
            return (
              <article className="wb-desk" key={scribe.site} data-away={scribe.away || undefined} data-odd={(verdict.split && reads !== towerMark) || undefined}>
                <header>
                  <h3>
                    <i style={{ background: INKS[scribe.site] }} aria-hidden="true" />
                    {scribe.name}
                  </h3>
                  <p>
                    <span>
                      Scribe {scribe.site} · {scribe.away ? 'offline' : room.worn ? 'page worn through' : text.length >= CAP ? 'page full' : 'its own copy'}
                    </span>
                    <span title="A short mark worked out from the text. Equal marks, equal pages.">
                      reads as <b data-same={reads === towerMark || undefined}>{reads}</b>
                    </span>
                  </p>
                </header>
                <div className="wb-page" data-ghosts={ghosts || undefined}>
                  <div
                    className="wb-ink"
                    ref={(element) => {
                      inks.current[index] = element;
                    }}
                    aria-hidden={!ghosts}
                  >
                    {runsOf(scribe.copy, ghosts).map((run, at) => (
                      <span key={at} data-gone={run.gone || undefined} style={{ color: INKS[run.site] }}>
                        {run.text}
                      </span>
                    ))}{' '}
                  </div>
                  {!ghosts && (
                    <textarea
                      ref={(element) => {
                        areas.current[index] = element;
                      }}
                      value={text}
                      onChange={(event) => write(index, event)}
                      onScroll={(event) => {
                        const ink = inks.current[index];
                        if (ink) ink.scrollTop = event.currentTarget.scrollTop;
                      }}
                      spellCheck={false}
                      autoCapitalize="off"
                      autoCorrect="off"
                      readOnly={room.worn}
                      aria-label={`${scribe.name}’s copy of the page. Write on it.`}
                    />
                  )}
                </div>
                <footer>
                  <button
                    type="button"
                    aria-pressed={scribe.writing}
                    disabled={scribe.spent}
                    onClick={() => {
                      room.setWriting(scribe.site, !scribe.writing);
                      redraw();
                    }}
                  >
                    <b>{scribe.spent ? 'Quill down' : scribe.writing ? 'Writing' : 'Write alone'}</b>
                    <i>{scribe.spent ? 'no more to add' : scribe.writing ? 'click to stop' : 'types by itself'}</i>
                  </button>
                  <button
                    type="button"
                    aria-pressed={scribe.away}
                    onClick={() => {
                      room.setAway(scribe.site, !scribe.away);
                      redraw();
                    }}
                  >
                    <b>{scribe.away ? 'Ride home' : 'Ride out'}</b>
                    <i>{scribe.away ? 'come back online' : 'go offline'}</i>
                  </button>
                </footer>
              </article>
            );
          })}
        </div>

        <canvas className="wb-road" ref={canvasRef} aria-hidden="true" />

        <div className="wb-tower">
          <p>
            <b>The White Sword Tower</b> · the server
          </p>
          <p>
            keeps every change ({room.tower.kept}) and passes each one on · reads as <b>{towerMark}</b>
          </p>
          <p className="wb-count" aria-label="The count so far">
            {tally.made} changes written · {tally.sent} pages sent, {tally.lost} lost · {tally.twice} arrived twice · {tally.held} held back
            {tally.reach === null ? '' : ` · reaches another desk in ${tally.reach.toFixed(1)} s`}
          </p>
        </div>

        <p className="wb-honest">
          Written for this page: a sequence CRDT (a Fugue tree) and a small sync protocol, in TypeScript. The desks and the tower are separate
          replicas that exchange nothing but changes; the road between them is simulated in your browser, and nothing crosses the internet. Hirak’s
          Distributed Real-Time Collaboration Platform did this with Node.js, WebSockets, Redis pub/sub and PostgreSQL; this is the idea built
          again, not that code.
        </p>
      </div>

      <div className="wb-side">
        <section className="wb-verdict">
          <h3>Do the copies agree?</h3>
          {/* (Only the answer is announced as it changes. The count beside it changes with every letter.) */}
          <p className="wb-verdict-head" role="status">
            {said.head}
          </p>
          <p>{said.detail}</p>
        </section>

        <section className="wb-rule">
          <h3>
            How changes are written down{' '}
            <span>
              <q>There’s still time.</q> <cite>Jaime Lannister, of his unfinished page</cite>
            </span>
          </h3>
          <div className="wb-pair" role="group" aria-label="The rule the copies keep">
            {RULES.map((entry) => (
              <button type="button" key={entry.rule} aria-pressed={entry.rule === rule} onClick={() => entry.rule !== rule && turnLeaf(entry.rule)}>
                <b>{entry.name}</b>
                <i>{entry.plain}</i>
              </button>
            ))}
          </div>
          <p>{ruling?.says}</p>
        </section>

        <section className="wb-make">
          <h3>Make it hard</h3>
          <div className="wb-pair">
            <button
              type="button"
              disabled={idle.length === 0}
              onClick={() => {
                for (const scribe of room.scribes) room.setWriting(scribe.site, true);
                redraw();
              }}
            >
              <b>All write at once</b>
              <i>three hands, one page</i>
            </button>
            <button
              type="button"
              aria-pressed={room.road.hard}
              onClick={() => {
                room.setHard(!room.road.hard);
                redraw();
              }}
            >
              <b>A hard road</b>
              <i>pages go astray</i>
            </button>
          </div>
          <label className="wb-delay">
            <span>
              The road’s length: a page takes <b>{room.road.delay.toFixed(1)} s</b> each way
            </span>
            <input
              type="range"
              min={0.1}
              max={3}
              step={0.1}
              value={room.road.delay}
              onChange={(event) => {
                room.setDelay(Number(event.currentTarget.value));
                redraw();
              }}
            />
          </label>
          <div className="wb-trio">
            <button type="button" aria-pressed={ghosts} onClick={() => setGhosts(!ghosts)} disabled={rule === 'plain'}>
              {ghosts ? 'Hide erased letters' : 'Show erased letters'}
            </button>
            <button type="button" aria-pressed={!running} onClick={() => setRunning(!running)}>
              {running ? 'Pause' : 'Resume'}
            </button>
            <button type="button" onClick={() => turnLeaf(rule)}>
              Fresh page
            </button>
          </div>
          {ghosts && (
            <p className="wb-aside">
              Struck through: letters scraped away. The book keeps them as ghosts, so that a change made beside one elsewhere still finds its
              place. The pages cannot be written on while they are shown.
            </p>
          )}
        </section>

        <section className="wb-log">
          <h3>What has happened</h3>
          <ol aria-live="off">
            {log.map((entry) => (
              <li key={`${entry.time}${entry.text}`}>
                <time>{clock(entry.time)}</time> {entry.text}
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
