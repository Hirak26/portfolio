// The waterworks, as a visitor meets it: the controller's ladder program on
// the left, drawn live with the power running through it and able to be
// stopped and stepped a scan at a time; the operator's panel on the right,
// with the station in section, the pump selectors, and four ways of making
// trouble.

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { debug } from '../../system/debug';
import type { SystemProps } from '../registry';
import type { Controller, Operand, Rung } from './ladder';
import { layoutRung, programWidth, type RungLayout, type Source } from './layout';
import { advance, drawMimic, still, type MimicState } from './mimic';
import { LOGGED, PROGRAM, SOURCE, TAGS } from './program';
import type { Trouble } from './station';
import { SCAN, createWaterworks, type Change, type Selector, type Waterworks } from './waterworks';
import './waterworks.css';

const PACES = [1, 10, 30] as const;
const PUMPS = [
  { lore: 'The Sun', plain: 'Pump 1', run: 'P101_RUN', fault: 'P101_FLT' },
  { lore: 'The Spear', plain: 'Pump 2', run: 'P102_RUN', fault: 'P102_FLT' },
] as const;
const SELECTORS: Selector[] = ['hand', 'off', 'auto'];

const TROUBLES: { trouble: Trouble; lore: string; plain: string }[] = [
  { trouble: 'storm', lore: 'A storm off the Summer Sea', plain: 'Rain triples the inflow. One pump cannot keep up.' },
  { trouble: 'trip', lore: 'The Sun fails', plain: 'Pump 1’s starter will not hold in. It is told to run and does not.' },
  { trouble: 'dark', lore: 'The Myrish eye goes blind', plain: 'The level transmitter’s signal is lost. It reads zero.' },
  { trouble: 'rags', lore: 'Rags at the gate', plain: 'A slug of rags reaches the bar screen.' },
];

const ALARMS: [tag: string, words: string][] = [
  ['ALM_HI', 'High level'],
  ['P101_FLT', 'Pump 1 failed to start'],
  ['P102_FLT', 'Pump 2 failed to start'],
  ['LT_FLT', 'Level transmitter fault'],
];

const about = new Map(TAGS.map((tag) => [tag.name, tag.about]));
const SIGNS = { GRT: '>', GEQ: '≥', LES: '<', LEQ: '≤' } as const;

const WIDTH = programWidth(PROGRAM);
const LAYOUTS = PROGRAM.rungs.map((rung) => layoutRung(rung, WIDTH));

/** What each rung reads besides bits: the timers and numbers whose values are written on it. */
const SHOWN = LAYOUTS.map((layout) => {
  const timers: string[] = [];
  const reals: string[] = [];
  for (const { instruction } of layout.placed) {
    if (instruction.op === 'TON') timers.push(nameOf(instruction.operands[0]));
    else if (instruction.op in SIGNS) for (const operand of instruction.operands) if ('tag' in operand) reals.push(operand.tag);
  }
  return { timers, reals };
});

/** For each tag, the rungs that write it, or failing that the rungs that read it: where to look when it changes. */
const TOUCHES = (() => {
  const writers = new Map<string, number[]>();
  const readers = new Map<string, number[]>();
  LAYOUTS.forEach((layout, number) => {
    for (const { instruction } of layout.placed) {
      const writes = instruction.op === 'OTE' || instruction.op === 'OTL' || instruction.op === 'OTU';
      const into = writes ? writers : readers;
      const tag = nameOf(instruction.operands[0]);
      if (!into.get(tag)?.includes(number)) into.set(tag, [...(into.get(tag) ?? []), number]);
    }
  });
  return (tag: string) => writers.get(tag) ?? readers.get(tag) ?? [];
})();

function nameOf(operand: Operand | undefined): string {
  if (!operand || !('tag' in operand)) return '';
  return operand.member ? `${operand.tag}.${operand.member}` : operand.tag;
}

/** Everything a rung's picture depends on, as one string: when it is unchanged, the rung is not redrawn. */
function signature(number: number, plc: Controller): string {
  const layout = LAYOUTS[number] as RungLayout;
  const shown = SHOWN[number] as (typeof SHOWN)[number];
  let text = '';
  for (const id of layout.ids) text += (plc.powerIn[id] as number) + (plc.powerOut[id] as number) * 2 + (plc.held[id] as number) * 4;
  for (const timer of shown.timers) text += `|${plc.timer(timer).acc.toFixed(1)}`;
  for (const real of shown.reals) text += `|${plc.real(real).toFixed(2)}`;
  return text;
}

function clock(seconds: number): string {
  const whole = Math.floor(seconds);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(Math.floor(whole / 3600))}:${pad(Math.floor(whole / 60) % 60)}:${pad(whole % 60)}`;
}

function InstructionMark({ at, plc }: { at: RungLayout['placed'][number]; plc: Controller }) {
  const { instruction, x, y, width } = at;
  const id = instruction.id;
  const fed = plc.powerIn[id] === 1;
  const passes = plc.powerOut[id] === 1;
  const on = plc.held[id] === 1;
  const cx = x + width / 2;
  const first = instruction.operands[0];
  const name = nameOf(first);
  const title = `${instruction.op}: ${about.get(first && 'tag' in first ? first.tag : '') ?? ''}`;
  const wire = (x1: number, x2: number, live: boolean) => <line x1={x1} y1={y} x2={x2} y2={y} className={live ? 'ww-live' : 'ww-dead'} />;

  if (instruction.op === 'XIC' || instruction.op === 'XIO') {
    return (
      <g className="ww-ins" data-on={on || undefined}>
        <title>{title}</title>
        {wire(x, cx - 7, fed)}
        {wire(cx + 7, x + width, passes)}
        {on && <rect x={cx - 7} y={y - 11} width={14} height={22} className="ww-glow" />}
        <line x1={cx - 7} y1={y - 12} x2={cx - 7} y2={y + 12} className="ww-mark" />
        <line x1={cx + 7} y1={y - 12} x2={cx + 7} y2={y + 12} className="ww-mark" />
        {instruction.op === 'XIO' && <line x1={cx - 5} y1={y + 10} x2={cx + 5} y2={y - 10} className="ww-mark" />}
        <text x={cx} y={y - 17} className="ww-tag">
          {name}
        </text>
      </g>
    );
  }

  if (instruction.op === 'OTE' || instruction.op === 'OTL' || instruction.op === 'OTU') {
    return (
      <g className="ww-ins" data-on={on || undefined}>
        <title>{title}</title>
        {wire(x, cx - 10, fed)}
        {wire(cx + 10, x + width, passes)}
        {on && <ellipse cx={cx} cy={y} rx={9} ry={11} className="ww-glow" />}
        <path d={`M ${cx - 5} ${y - 12} Q ${cx - 15} ${y} ${cx - 5} ${y + 12}`} className="ww-mark" />
        <path d={`M ${cx + 5} ${y - 12} Q ${cx + 15} ${y} ${cx + 5} ${y + 12}`} className="ww-mark" />
        {instruction.op !== 'OTE' && (
          <text x={cx} y={y + 3.6} className="ww-letter">
            {instruction.op === 'OTL' ? 'L' : 'U'}
          </text>
        )}
        <text x={cx} y={y - 17} className="ww-tag">
          {name}
        </text>
      </g>
    );
  }

  if (instruction.op === 'ONS') {
    return (
      <g className="ww-ins" data-on={on || undefined}>
        <title>{title}</title>
        {wire(x, cx - 17, fed)}
        {wire(cx + 17, x + width, passes)}
        <rect x={cx - 17} y={y - 10} width={34} height={20} className="ww-box" />
        <text x={cx} y={y + 3.6} className="ww-letter">
          ONS
        </text>
        <text x={cx} y={y - 17} className="ww-tag">
          {name}
        </text>
      </g>
    );
  }

  // The boxed instructions: a timer, or a comparison, with its live values written inside.
  const left = x + 5;
  const inner = width - 10;
  let top: string;
  let bottom: string;
  let progress: number | null = null;
  if (instruction.op === 'TON') {
    const timer = plc.timer(name);
    top = `TON ${name}`;
    bottom = `${timer.acc.toFixed(1)} / ${timer.pre.toFixed(0)} s`;
    progress = timer.pre > 0 ? timer.acc / timer.pre : 0;
  } else {
    const sign = SIGNS[instruction.op as keyof typeof SIGNS];
    const [a, b] = instruction.operands as [Operand, Operand];
    const value = (operand: Operand) => ('tag' in operand ? plc.real(operand.tag) : operand.value).toFixed(2);
    top = `${'tag' in a ? a.tag : a.value} ${sign} ${'tag' in b ? b.tag : b.value}`;
    bottom = `${value(a)} ${sign} ${value(b)}`;
  }
  return (
    <g className="ww-ins" data-on={on || undefined}>
      <title>{title}</title>
      {wire(x, left, fed)}
      {wire(left + inner, x + width, passes)}
      <rect x={left} y={y - 20} width={inner} height={40} className="ww-box" />
      {progress !== null && progress > 0 && <rect x={left + 1} y={y + 16} width={(inner - 2) * progress} height={3} className="ww-progress" />}
      <text x={cx} y={y - 5} className="ww-tag">
        {top}
      </text>
      <text x={cx} y={y + 10} className="ww-value">
        {bottom}
      </text>
    </g>
  );
}

const RungView = memo(
  function RungView({ rung, plc, fresh }: { rung: Rung; plc: Controller; signature: string; fresh: boolean }) {
    const layout = LAYOUTS[rung.number] as RungLayout;
    const live = (source: Source | null) => source === null || (source.side === 'in' ? plc.powerIn[source.id] : plc.powerOut[source.id]) === 1;
    // Dead wire first, so that live wire is drawn over it where two share an upright.
    const wires = layout.wires.map((wire, i) => ({ wire, i, live: live(wire.source) })).sort((a, b) => Number(a.live) - Number(b.live));
    return (
      <li className="ww-rung" id={`ww-rung-${rung.number}`} data-fresh={fresh || undefined}>
        <p className="ww-rung-head">
          <b>{String(rung.number).padStart(2, '0')}</b>
          {rung.comment}
        </p>
        <svg viewBox={`0 0 ${layout.width} ${layout.height}`} role="img" aria-label={`Rung ${rung.number}: ${rung.text}`}>
          <line x1={0.75} y1={0} x2={0.75} y2={layout.height} className="ww-live" />
          <line x1={layout.width - 0.75} y1={0} x2={layout.width - 0.75} y2={layout.height} className="ww-rail" />
          {wires.map(({ wire, i, live: flowing }) => (
            <line key={i} x1={wire.x1} y1={wire.y1} x2={wire.x2} y2={wire.y2} className={flowing ? 'ww-live' : 'ww-dead'} />
          ))}
          {layout.placed.map((at) => (
            <InstructionMark key={at.instruction.id} at={at} plc={plc} />
          ))}
        </svg>
      </li>
    );
  },
  (before, after) => before.signature === after.signature && before.fresh === after.fresh,
);

interface Now {
  time: number;
  scans: number;
  level: number;
  reported: number;
  inflow: number;
  out: number;
  spilled: number;
  spilling: boolean;
  selectors: [Selector, Selector];
  running: [boolean, boolean];
  faults: [boolean, boolean];
  lead: number;
  alarms: string[];
  unack: boolean;
  callout: boolean;
  troubles: Trouble[];
}

function read(works: Waterworks): Now {
  const plc = works.controller;
  const truth = works.station.truth;
  return {
    time: works.time,
    scans: plc.scans,
    level: truth.level,
    reported: plc.real('LT101'),
    inflow: truth.inflow,
    out: truth.out,
    spilled: truth.spilled,
    spilling: truth.spilling,
    selectors: [works.selector(0), works.selector(1)],
    running: [plc.bit('P101_RUN'), plc.bit('P102_RUN')],
    faults: [plc.bit('P101_FLT'), plc.bit('P102_FLT')],
    lead: plc.bit('P2_LEAD') ? 1 : 0,
    alarms: ALARMS.filter(([tag]) => plc.bit(tag)).map(([, words]) => words),
    unack: plc.bit('UNACK'),
    callout: plc.bit('CALLOUT'),
    troubles: TROUBLES.map((entry) => entry.trouble).filter((trouble) => works.station.has(trouble)),
  };
}

export default function WaterworksPanel(_: SystemProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const works = useMemo(() => createWaterworks(2026), []);
  const [running, setRunning] = useState(true);
  const [pace, setPace] = useState<(typeof PACES)[number]>(30);
  const [asText, setAsText] = useState(debug.trouble === 'text');
  const live = useRef({ running, pace });
  live.current = { running, pace };
  const [now, setNow] = useState<Now>(() => read(works));
  const [log, setLog] = useState<Change[]>([]);
  /** What the last step changed, while stopped: the tags, and the rungs to look at. */
  const [stepped, setStepped] = useState<{ changes: Change[]; rungs: number[] } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (works.time === 0) {
      // A few minutes of an ordinary day before the visitor arrives, so that a pump is already at work.
      for (let i = 0; i < 170 / SCAN; i++) works.step();
      // (For stills: trouble already made, a while ago; or the controller stopped on a change.)
      const preset = TROUBLES.find((entry) => entry.trouble === debug.trouble)?.trouble;
      if (preset) {
        works.setTrouble(preset, true);
        const waits: Record<Trouble, number> = { storm: 660, trip: 840, dark: 1540, rags: 140 };
        for (let i = 0; i < waits[preset] / SCAN; i++) works.step();
      }
      setLog(works.drain().reverse().slice(0, 7));
      if (debug.trouble === 'step') {
        setRunning(false);
        live.current.running = false;
        const changes = works.stepToChange();
        setStepped({ changes, rungs: [...new Set(changes.flatMap((change) => TOUCHES(change.tag)))] });
      }
    }
    setNow(read(works));
    if (debug.rung !== undefined) document.getElementById(`ww-rung-${debug.rung}`)?.scrollIntoView({ block: 'start' });

    const motion = still();
    let frame = 0;
    let last = performance.now();
    let owed = 0;
    let told = 0;
    const tick = (time: number) => {
      const passed = Math.min(0.25, (time - last) / 1000);
      last = time;
      if (live.current.running) {
        owed += passed * live.current.pace;
        while (owed >= SCAN) {
          owed -= SCAN;
          works.step();
        }
      } else {
        owed = 0;
      }
      const plc = works.controller;
      const truth = works.station.truth;
      const state: MimicState = {
        level: truth.level,
        reported: plc.real('LT101'),
        inflow: truth.inflow,
        speeds: truth.speeds,
        faults: [plc.bit('P101_FLT'), plc.bit('P102_FLT')],
        blind: truth.blind,
        raking: truth.raking,
        float: plc.bit('LSHH101'),
        spilling: truth.spilling,
      };
      // The picture moves only while the plant does.
      if (live.current.running) advance(motion, state, passed);
      drawMimic(canvas, state, motion);
      if (time - told > 130) {
        told = time;
        setNow(read(works));
        const news = works.drain();
        if (news.length > 0) setLog((old) => [...news.reverse(), ...old].slice(0, 7));
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [works]);

  const plc = works.controller;

  const step = (toChange: boolean) => {
    // Stopped at once, not at the next render: the scan about to be described must be the last one run.
    live.current.running = false;
    setRunning(false);
    const changes = toChange ? works.stepToChange() : works.step();
    const rungs = [...new Set(changes.flatMap((change) => TOUCHES(change.tag)))];
    setStepped({ changes, rungs });
    setNow(read(works));
    const first = rungs[0];
    if (first !== undefined && !asText) {
      // After the picture has caught up, bring the first rung that changed into view.
      requestAnimationFrame(() => document.getElementById(`ww-rung-${first}`)?.scrollIntoView({ block: 'nearest' }));
    }
  };

  const resume = () => {
    setStepped(null);
    setRunning(true);
  };

  const jump = (routine: number) => document.getElementById(`ww-routine-${routine}`)?.scrollIntoView({ block: 'start' });

  const turn = (pump: 0 | 1, to: Selector) => {
    works.setSelector(pump, to);
    setNow(read(works));
  };

  const trouble = (which: Trouble) => {
    works.setTrouble(which, !works.station.has(which));
    setNow(read(works));
  };

  const state = now.spilling ? 'spilling' : now.unack ? 'new' : now.alarms.length > 0 ? 'active' : 'clear';
  const blind = works.station.has('dark');

  return (
    <div className="ww">
      <div className="ww-program">
        <div className="ww-bar">
          <div className="ww-run" role="group" aria-label="The controller">
            <button type="button" onClick={() => (running ? setRunning(false) : resume())} aria-pressed={!running}>
              {running ? 'Pause' : 'Run'}
            </button>
            <button type="button" onClick={() => step(false)}>
              Step one scan
            </button>
            <button type="button" onClick={() => step(true)}>
              Run to next change
            </button>
          </div>
          <div className="ww-pace" role="group" aria-label="Pace">
            {PACES.map((option) => (
              <button type="button" key={option} aria-pressed={pace === option} onClick={() => setPace(option)}>
                {option}×
              </button>
            ))}
          </div>
          <p className="ww-scan" title="Scans completed, and the plant’s clock">
            scan {now.scans.toLocaleString()} · {clock(now.time)}
          </p>
        </div>

        <div className="ww-routines">
          {PROGRAM.routines.map((routine, i) => (
            <button type="button" key={routine.name} onClick={() => jump(i)} disabled={asText}>
              {routine.name}
            </button>
          ))}
          <button type="button" className="ww-as" aria-pressed={asText} onClick={() => setAsText(!asText)}>
            {asText ? 'Show as ladder' : 'Show as text'}
          </button>
        </div>

        <p className="ww-stepped" data-shown={stepped ? '' : undefined} aria-live="polite">
          {stepped &&
            (stepped.changes.length === 0
              ? `Scan ${now.scans.toLocaleString()}: nothing changed.`
              : `Scan ${now.scans.toLocaleString()} changed ${stepped.changes.map((change) => `${change.tag} ${change.on ? 'on' : 'off'}`).join(', ')}.`)}
        </p>

        <div className="ww-ladder" tabIndex={0} role="region" aria-label="The ladder program">
          {asText ? (
            <pre className="ww-source">{SOURCE.trim()}</pre>
          ) : (
            PROGRAM.routines.map((routine, i) => (
              <section key={routine.name} id={`ww-routine-${i}`}>
                <h3>
                  {routine.name}
                  <span>{routine.plain}</span>
                </h3>
                <ol>
                  {PROGRAM.rungs
                    .filter((rung) => rung.routine === i)
                    .map((rung) => (
                      <RungView key={rung.number} rung={rung} plc={plc} signature={signature(rung.number, plc)} fresh={stepped?.rungs.includes(rung.number) ?? false} />
                    ))}
                </ol>
              </section>
            ))
          )}
        </div>

        <p className="ww-honest">
          The station is simulated. The controller is real: a ladder-logic interpreter written for this site, running this program in your browser a
          scan at a time, a quarter second of plant time to a scan. The program is a standard two-pump lift-station design, not the Gary Sanitary
          District’s logic, where Hirak programs and supports FactoryTalk SCADA and ControlLogix and CompactLogix PLCs.
        </p>
      </div>

      <div className="ww-side">
        <section className="ww-alarms" data-state={state} aria-live="polite">
          {now.alarms.length === 0 && !now.spilling ? (
            <p>
              <b>No alarms</b>The well is held between its marks.
            </p>
          ) : (
            <p>
              <b>{[...now.alarms, ...(now.spilling ? ['The well is spilling'] : [])].join(' · ')}</b>
              {now.callout
                ? 'Nobody answered for ninety seconds. The telemetry unit is calling the operator on duty.'
                : now.unack
                  ? 'The horn is sounding. Acknowledge to silence it.'
                  : 'Acknowledged. The alarm stands until its cause is gone.'}
            </p>
          )}
        </section>

        <canvas
          ref={canvasRef}
          className="ww-mimic"
          role="img"
          aria-label="The station in section: the inlet channel and bar screen, the wet well and its level, two pumps and the rising main."
        />

        <p className="ww-readout">
          In {(now.inflow * 1000).toFixed(0)} L/s · Out {(now.out * 1000).toFixed(0)} L/s · Level {now.level.toFixed(2)} m
          {blind && <strong>The controller is told {now.reported.toFixed(2)} m. You can see the well; it cannot.</strong>}
          {now.spilled > 0 && <strong>Spilled so far: {now.spilled.toFixed(1)} m³.</strong>}
        </p>

        <section className="ww-panel" aria-label="Operator’s panel">
          {PUMPS.map((pump, i) => (
            <div className="ww-pump" key={pump.plain} data-fault={now.faults[i] || undefined}>
              <p>
                <b>{pump.lore}</b>
                {pump.plain} · {now.faults[i] ? 'fault' : now.running[i] ? 'running' : 'stopped'}
                {now.lead === i ? ' · leads' : ''}
              </p>
              <div role="group" aria-label={`${pump.plain} selector`}>
                {SELECTORS.map((option) => (
                  <button type="button" key={option} aria-pressed={now.selectors[i] === option} onClick={() => turn(i as 0 | 1, option)}>
                    {option}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div className="ww-orders">
            <button type="button" onClick={() => works.press('ack')} disabled={!now.unack}>
              Acknowledge
            </button>
            <button type="button" onClick={() => works.press('reset')} disabled={!now.faults[0] && !now.faults[1] && !now.alarms.includes('Level transmitter fault')}>
              Reset faults
            </button>
          </div>
        </section>

        <section className="ww-troubles" aria-label="Make trouble">
          <h3>
            Try to break it <q>Unbowed, Unbent, Unbroken.</q>
          </h3>
          {TROUBLES.map((entry) => (
            <button type="button" key={entry.trouble} aria-pressed={now.troubles.includes(entry.trouble)} onClick={() => trouble(entry.trouble)}>
              <b>{entry.lore}</b>
              <span>{entry.plain}</span>
            </button>
          ))}
        </section>

        <ol className="ww-log" aria-label="Sequence of events">
          {log.map((event) => (
            <li key={`${event.scan}-${event.tag}`} data-alarm={/FLT|ALM|CALLOUT|HORN/.test(event.tag) && event.on ? '' : undefined}>
              <time>{clock(event.time)}</time>
              {(LOGGED[event.tag] as [string, string])[event.on ? 0 : 1]}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
