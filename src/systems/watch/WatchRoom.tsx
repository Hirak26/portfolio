// The Watch, as a visitor meets it: the lift station's instruments running
// across a chart at twenty times life speed, the three detectors under them,
// the horn's verdict beside, and three ways of letting trouble in.

import { useEffect, useRef, useState } from 'react';
import { debug } from '../../system/debug';
import type { SystemProps } from '../registry';
import { soundHorn } from './horn';
import { PLANT, type Attack } from './plant';
import { createWatch, type Blasts, type Scores, type Watch } from './watch';
import './watch.css';

/** Simulated seconds to each real one. A pump cycle takes about seven minutes; at this speed, twenty seconds. */
const SPEED = 20;
/** Seconds of the plant's time across the chart: a real minute. */
const SPAN = 60 * SPEED;

interface Sample {
  level: number;
  truth: number;
  flow: number;
  current: number;
  scores: Scores;
  blasts: Blasts;
}

const VERDICTS: Record<Blasts, { horn: string; lore: string; plain: string }> = {
  0: { horn: 'The Wall holds', lore: 'No horn sounds.', plain: 'Every reading is where it usually is, and they all agree.' },
  1: { horn: 'One blast', lore: 'Rangers returning.', plain: 'Something is unusual, but every reading agrees with every other. Worth a look; probably the weather.' },
  2: { horn: 'Two blasts', lore: 'Wildlings.', plain: 'The plant has been driven somewhere it never goes on its own. Someone is working it.' },
  3: { horn: 'Three blasts', lore: 'White walkers.', plain: 'The readings contradict one another: by their account, water is vanishing. At least one instrument is lying.' },
};

const TROUBLES: { attack: Attack; lore: string; plain: string }[] = [
  { attack: 'storm', lore: 'A storm from the south', plain: 'Rain doubles the inflow. Nothing hostile.' },
  { attack: 'forced-off', lore: 'Wildlings at the gate', plain: 'An intruder forces the pump off. The instruments stay honest.' },
  { attack: 'replay', lore: 'The white walkers', plain: 'The pump is forced off and the level signal is replaced with a recording of a healthy hour.' },
];

const DETECTORS: { key: keyof Scores; name: string; what: string }[] = [
  { key: 'drift', name: 'Drift', what: 'A statistical baseline: how fast the well usually fills and empties, and how far.' },
  { key: 'forest', name: 'Forest', what: 'An Isolation Forest of 150 trees over the plant’s state: level against pump effort.' },
  { key: 'residual', name: 'Residual', what: 'Arithmetic: the inflow the readings imply must be one the sewer could deliver.' },
];

const INK = { vellum: '#f4ecd8', faint: 'rgba(199,178,135,0.5)', rule: 'rgba(184,146,90,0.22)', brass: '#dcc089', frost: '#9ccde3', ember: '#e0672c', band: 'rgba(184,146,90,0.1)' };

/** Draw the last minute: three instruments, then the three detectors. */
function draw(canvas: HTMLCanvasElement, history: readonly Sample[]): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const ratio = window.devicePixelRatio || 1;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.font = '10.5px "JetBrains Mono Variable", ui-monospace, monospace';
  ctx.textBaseline = 'middle';

  const left = 78;
  const right = width - 10;
  const x = (i: number) => left + ((right - left) * (i + SPAN - history.length)) / (SPAN - 1);

  /** One lane of the chart: its frame and label, and a way to plot into it. */
  const lane = (top: number, bottom: number, label: string, unit: string, low: number, high: number) => {
    const y = (value: number) => bottom - ((Math.min(high, Math.max(low, value)) - low) / (high - low)) * (bottom - top);
    ctx.strokeStyle = INK.rule;
    ctx.lineWidth = 1;
    ctx.strokeRect(left + 0.5, top + 0.5, right - left - 1, bottom - top - 1);
    ctx.fillStyle = INK.brass;
    ctx.textAlign = 'left';
    ctx.fillText(label, 4, top + 9);
    ctx.fillStyle = INK.faint;
    ctx.fillText(unit, 4, top + 23);
    const plot = (pick: (sample: Sample) => number | null, colour: string, dashed = false) => {
      ctx.beginPath();
      let drawing = false;
      history.forEach((sample, i) => {
        const value = pick(sample);
        if (value === null) {
          drawing = false;
          return;
        }
        if (drawing) ctx.lineTo(x(i), y(value));
        else ctx.moveTo(x(i), y(value));
        drawing = true;
      });
      ctx.strokeStyle = colour;
      ctx.lineWidth = dashed ? 1.6 : 1.4;
      ctx.setLineDash(dashed ? [5, 4] : []);
      ctx.stroke();
      ctx.setLineDash([]);
    };
    const mark = (value: number, text: string, colour: string) => {
      ctx.strokeStyle = colour;
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      ctx.moveTo(left, y(value));
      ctx.lineTo(right, y(value));
      ctx.stroke();
      ctx.setLineDash([]);
      // Named inside the lane, at its right-hand end, clear of the lane's own title.
      ctx.fillStyle = colour;
      ctx.textAlign = 'right';
      ctx.fillText(text, right - 6, y(value) - 8);
    };
    return { y, plot, mark };
  };

  const gap = 8;
  const levelBottom = height * 0.42;
  const flowBottom = levelBottom + (height - levelBottom) * 0.26;
  const currentBottom = flowBottom + (height - levelBottom) * 0.26;

  // The level, with the band it is meant to keep to and the height at which the well spills.
  const level = lane(0, levelBottom - gap, 'Level', 'metres', 0.7, 3.4);
  ctx.fillStyle = INK.band;
  ctx.fillRect(left, level.y(PLANT.high), right - left, level.y(PLANT.low) - level.y(PLANT.high));
  level.mark(PLANT.high, 'start', INK.faint);
  level.mark(PLANT.low, 'stop', INK.faint);
  level.mark(PLANT.overflow, 'spills', INK.ember);
  // The well itself, drawn only where the control room is being shown something else.
  level.plot((sample) => (Math.abs(sample.truth - sample.level) > 0.05 ? sample.truth : null), INK.ember, true);
  level.plot((sample) => sample.level, INK.vellum);

  lane(levelBottom, flowBottom - gap, 'Discharge', 'litres/s', 0, 90).plot((sample) => sample.flow * 1000, INK.frost);
  lane(flowBottom, currentBottom - gap, 'Motor', 'amperes', 0, 46).plot((sample) => sample.current, INK.brass);

  // The detectors: each a strip that fills toward its threshold and burns once over it.
  const rows = DETECTORS.length;
  const stripHeight = (height - currentBottom - 4) / rows;
  DETECTORS.forEach((detector, row) => {
    const top = currentBottom + row * stripHeight;
    const bottom = top + stripHeight - 5;
    const y = (score: number) => bottom - (Math.min(2, score) / 2) * (bottom - top);
    ctx.fillStyle = INK.brass;
    ctx.textAlign = 'left';
    ctx.fillText(detector.name, 4, (top + bottom) / 2);
    ctx.strokeStyle = INK.rule;
    ctx.strokeRect(left + 0.5, top + 0.5, right - left - 1, bottom - top - 1);
    for (const burning of [false, true]) {
      ctx.beginPath();
      history.forEach((sample, i) => {
        const score = sample.scores[detector.key];
        if (score >= 1 !== burning) return;
        ctx.rect(x(i), y(score), Math.max(1, (right - left) / SPAN + 0.5), bottom - y(score));
      });
      ctx.fillStyle = burning ? INK.ember : 'rgba(184,146,90,0.55)';
      ctx.fill();
    }
    ctx.strokeStyle = INK.faint;
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    ctx.moveTo(left, y(1));
    ctx.lineTo(right, y(1));
    ctx.stroke();
    ctx.setLineDash([]);
  });

  // Where the horn sounded.
  let before: Blasts = history[0]?.blasts ?? 0;
  history.forEach((sample, i) => {
    if (sample.blasts > before) {
      ctx.strokeStyle = INK.ember;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x(i), 0);
      ctx.lineTo(x(i), height);
      ctx.stroke();
      ctx.fillStyle = INK.ember;
      ctx.textAlign = 'left';
      ctx.fillText(`horn ×${sample.blasts}`, Math.min(x(i) + 4, right - 52), 10);
    }
    before = sample.blasts;
  });
}

export default function WatchRoom({ sound }: SystemProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const watchRef = useRef<Watch | null>(null);
  const [attack, setAttack] = useState<Attack | null>(null);
  const [horn, setHorn] = useState(sound);
  const hornRef = useRef(horn);
  hornRef.current = horn;
  const [now, setNow] = useState<{ sample: Sample; run: boolean; spilling: boolean; recovering: boolean; firing: Record<keyof Scores, boolean> } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // Four simulated hours of an untroubled plant, to train on; then a minute more, so the chart is not empty.
    const watch = createWatch(2026);
    watchRef.current = watch;
    const history: Sample[] = [];
    const take = () => {
      const sighting = watch.step();
      const sample: Sample = {
        level: sighting.reading.level,
        truth: watch.plant.truth.level,
        flow: sighting.reading.flow,
        current: sighting.reading.current,
        scores: sighting.scores,
        blasts: sighting.blasts,
      };
      history.push(sample);
      if (history.length > SPAN) history.shift();
      return sighting;
    };
    for (let i = 0; i < SPAN; i++) take();
    // (For stills: trouble already let in, some minutes ago.)
    const preset = TROUBLES.find((trouble) => trouble.attack === debug.trouble)?.attack;
    if (preset) {
      watch.setAttack(preset);
      setAttack(preset);
      for (let i = 0; i < 700; i++) take();
    }

    let frame = 0;
    let last = performance.now();
    let owed = 0;
    let loudest: Blasts = 0;
    let told = 0;
    const tick = (time: number) => {
      // After a pause (a hidden tab), carry on from where the plant was rather than racing to catch up.
      owed += Math.min(0.25, (time - last) / 1000) * SPEED;
      last = time;
      let sighting = null;
      while (owed >= 1) {
        owed -= 1;
        sighting = take();
        if (sighting.blasts > loudest && hornRef.current) soundHorn(sighting.blasts);
        loudest = sighting.blasts;
      }
      draw(canvas, history);
      if (sighting && time - told > 180) {
        told = time;
        setNow({
          sample: history[history.length - 1] as Sample,
          run: sighting.reading.run === 1,
          spilling: watch.plant.truth.spilling,
          recovering: watch.recovering,
          firing: sighting.firing,
        });
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  const let_in = (next: Attack | null) => {
    watchRef.current?.setAttack(next);
    setAttack(next);
  };

  const blasts = now?.sample.blasts ?? 0;
  const verdict = now?.recovering
    ? { horn: 'Standing down', lore: 'The gate is shut again.', plain: 'The pump is bringing the well back between its marks. Until it has, the detectors are not asked for a verdict.' }
    : VERDICTS[blasts];
  const deceived = now !== null && Math.abs(now.sample.truth - now.sample.level) > 0.05;

  return (
    <div className="watch">
      <div className="watch-chart">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label="The last minute of the lift station's instruments (level, discharge flow, motor current) and of the three detectors' scores."
        />
        <p className="watch-speed">
          A real minute across; the plant runs at {SPEED} times life speed. The detectors were trained on four of its hours before you arrived.
        </p>
        <p className="watch-honest">
          The plant is a simulation written for this site. The detectors are real and run in your browser as you watch. Hirak’s research at the Purdue
          University Water Institute used LSTM networks, Isolation Forest and statistical baselines on PLC sensor streams; the forest and the baseline are
          rebuilt here from scratch, and the LSTM is not.
        </p>
      </div>

      <div className="watch-side">
        <section className="watch-verdict" data-blasts={blasts} aria-live="polite">
          <p className="watch-horn">
            {verdict.horn}
            <span>{verdict.lore}</span>
          </p>
          <p>{verdict.plain}</p>
        </section>

        <section className="watch-troubles" aria-label="Let something through">
          <h3>Let something through</h3>
          {TROUBLES.map((trouble) => (
            <button type="button" key={trouble.attack} aria-pressed={attack === trouble.attack} onClick={() => let_in(trouble.attack)}>
              <b>{trouble.lore}</b>
              <span>{trouble.plain}</span>
            </button>
          ))}
          <div className="watch-orders">
            <button type="button" onClick={() => let_in(null)} disabled={attack === null && blasts === 0}>
              Stand down
            </button>
            <button type="button" aria-pressed={horn} onClick={() => setHorn(!horn)}>
              Horn {horn ? 'on' : 'off'}
            </button>
          </div>
        </section>

        <section className="watch-detectors" aria-label="The three detectors">
          {DETECTORS.map((detector) => (
            <p key={detector.key} data-firing={now?.firing[detector.key] ? '' : undefined}>
              <b>{detector.name}</b>
              {detector.what}
            </p>
          ))}
        </section>

        {now && (
          <p className="watch-readout">
            Level {now.sample.level.toFixed(2)} m · Discharge {(now.sample.flow * 1000).toFixed(0)} L/s · Motor {now.sample.current.toFixed(0)} A · Pump{' '}
            {now.run ? 'running' : 'stopped'}
            {deceived && (
              <strong>
                The well itself stands at {now.sample.truth.toFixed(2)} m{now.spilling ? ' and is spilling' : ''}. You are shown this; the detectors are not.
              </strong>
            )}
          </p>
        )}

      </div>
    </div>
  );
}
