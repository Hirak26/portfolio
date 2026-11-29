// The raven network, as a visitor meets it: castles on the left sending
// ravens, the roosts they wait in down the middle, the rookeries that read
// them on the right, and four ways of making trouble.

import { useEffect, useRef, useState } from 'react';
import { debug } from '../../system/debug';
import type { SystemProps } from '../registry';
import { NETWORK, createNetwork, type Network, type NetworkEvent, type NetworkView } from './network';
import './ravens.css';

const CASTLES = ['Winterfell', 'Riverrun', 'The Eyrie', 'Sunspear'];
const HUES = ['#dcc089', '#9ccde3', '#a9c38a', '#d99a8b', '#b9a6d9', '#e0c36a', '#8fd0c0'];
const INK = { vellum: '#f4ecd8', faint: 'rgba(199,178,135,0.55)', rule: 'rgba(184,146,90,0.28)', ember: '#e0672c', brass: '#dcc089', frost: '#9ccde3' };
/** Seconds of history under the diagram. */
const SPAN = 60;

interface Flight {
  from: [number, number];
  to: [number, number];
  born: number;
  colour: string;
}

interface Past {
  time: number;
  fullest: number;
  sent: number;
  archived: number;
}

/** Where things stand on a canvas of a given size. On a phone the diagram is drawn tighter, with shorter words. */
function layout(width: number, height: number) {
  const narrow = width < 520;
  const top = 22;
  const flow = height * 0.7;
  return {
    narrow,
    top,
    flow,
    castleX: narrow ? 34 : Math.max(46, width * 0.07),
    roostLeft: width * (narrow ? 0.3 : 0.26),
    roostRight: width * (narrow ? 0.6 : 0.62),
    rookeryX: width * (narrow ? 0.86 : 0.8),
    rookeryW: narrow ? 56 : Math.min(120, width * 0.17),
    /** The height of the i-th of `of` things spread down the diagram. */
    row: (i: number, of: number) => top + ((flow - top) * (i + 0.5)) / of,
  };
}

function draw(canvas: HTMLCanvasElement, view: NetworkView, flights: Flight[], past: readonly Past[], now: number): void {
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

  const { narrow, top, flow, castleX, roostLeft, roostRight, rookeryX, rookeryW, row } = layout(width, height);

  const heading = (text: string, x: number, align: CanvasTextAlign) => {
    ctx.fillStyle = INK.faint;
    ctx.textAlign = align;
    ctx.fillText(text, x, 9);
  };
  heading(narrow ? 'CASTLES' : 'CASTLES · producers', narrow ? 4 : castleX - 34, 'left');
  heading(narrow ? 'ROOSTS' : 'ROOSTS · partitions', roostLeft, 'left');
  heading(narrow ? 'ROOKERIES' : 'ROOKERIES · consumers', rookeryX + rookeryW / 2, 'right');

  const castleY = (i: number) => row(i, CASTLES.length);
  const roostY = (i: number) => row(i, view.roosts.length);
  const lane = Math.min(22, ((flow - top) / view.roosts.length) * 0.5);
  const rookeryY = (slot: number, of: number) => row(slot, of);
  const slotOf = new Map(view.rookeries.map((rookery, slot) => [rookery.id, slot]));
  const hue = (id: number) => HUES[id % HUES.length] as string;

  // Castles: a small keep and a name.
  CASTLES.forEach((name, i) => {
    const y = castleY(i);
    ctx.fillStyle = 'rgba(184,146,90,0.5)';
    ctx.fillRect(castleX - 9, y - 9, 18, 18);
    for (const dx of [-9, -2, 5]) ctx.fillRect(castleX + dx, y - 14, 4, 5);
    ctx.fillStyle = INK.vellum;
    ctx.textAlign = 'center';
    ctx.fillText(narrow ? name.replace('The ', '') : name, castleX, y + 20);
  });

  // Who reads which roost.
  view.roosts.forEach((roost, i) => {
    if (roost.owner === null) return;
    const slot = slotOf.get(roost.owner);
    if (slot === undefined) return;
    ctx.beginPath();
    ctx.moveTo(roostRight + 4, roostY(i));
    const bend = Math.min(60, (rookeryX - rookeryW / 2 - roostRight) * 0.45);
    ctx.bezierCurveTo(roostRight + bend, roostY(i), rookeryX - rookeryW / 2 - bend, rookeryY(slot, view.rookeries.length), rookeryX - rookeryW / 2, rookeryY(slot, view.rookeries.length));
    ctx.strokeStyle = roost.ownerAlive ? hue(roost.owner) : INK.ember;
    ctx.globalAlpha = view.state === 'rebalancing' ? 0.25 : roost.ownerAlive ? 0.75 : 0.9;
    ctx.lineWidth = 1.4;
    ctx.setLineDash(roost.ownerAlive ? [] : [4, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  });

  // Roosts: each a perch that fills with unread ravens, up to what the roost keeps.
  view.roosts.forEach((roost, i) => {
    const y = roostY(i);
    const full = Math.min(1, roost.lag / NETWORK.retention);
    ctx.strokeStyle = INK.rule;
    ctx.lineWidth = 1;
    ctx.strokeRect(roostLeft + 0.5, y - lane / 2 + 0.5, roostRight - roostLeft, lane);
    ctx.fillStyle = full > 0.92 ? INK.ember : full > 0.5 ? '#c98a3c' : roost.owner !== null && roost.ownerAlive ? hue(roost.owner) : INK.ember;
    ctx.globalAlpha = 0.85;
    // Unread ravens gather at the reading end.
    ctx.fillRect(roostRight - (roostRight - roostLeft) * full, y - lane / 2 + 2, (roostRight - roostLeft) * full, lane - 3);
    ctx.globalAlpha = 1;
    ctx.fillStyle = INK.faint;
    ctx.textAlign = 'left';
    ctx.fillText(`${i + 1}`, roostLeft - 14, y);
    ctx.fillStyle = full > 0.5 ? INK.vellum : INK.faint;
    ctx.textAlign = 'right';
    ctx.fillText(narrow ? `${roost.lag}` : `${roost.lag} waiting`, roostRight - 6, y - lane / 2 - 7);
  });

  // Rookeries.
  view.rookeries.forEach((rookery, slot) => {
    const y = rookeryY(slot, view.rookeries.length);
    const x = rookeryX - rookeryW / 2;
    const h = 34;
    ctx.fillStyle = 'rgba(18,13,9,0.9)';
    ctx.fillRect(x, y - h / 2, rookeryW, h);
    ctx.strokeStyle = rookery.alive ? hue(rookery.id) : INK.ember;
    ctx.lineWidth = rookery.alive ? 1.2 : 1.6;
    ctx.strokeRect(x + 0.5, y - h / 2 + 0.5, rookeryW - 1, h - 1);
    ctx.textAlign = 'left';
    ctx.fillStyle = rookery.alive ? INK.vellum : INK.ember;
    ctx.fillText(narrow ? `No. ${rookery.id + 1}` : `Rookery ${rookery.id + 1}`, x + 7, y - 7);
    if (!rookery.alive) {
      ctx.fillText('burned', x + 7, y + 8);
    } else {
      // Its hands: how many ravens it holds for the archive.
      const hands = Math.min(1, rookery.held / NETWORK.hands);
      ctx.fillStyle = INK.rule;
      ctx.fillRect(x + 7, y + 5, rookeryW - 14, 5);
      ctx.fillStyle = rookery.paused ? INK.frost : hue(rookery.id);
      ctx.fillRect(x + 7, y + 5, (rookeryW - 14) * hands, 5);
      if (rookery.paused) {
        ctx.fillStyle = INK.frost;
        ctx.textAlign = 'right';
        ctx.fillText(narrow ? 'full' : 'hands full: not reading', x + rookeryW, y + h / 2 + 9);
      }
    }
  });

  // Ravens on the wing.
  for (let i = flights.length - 1; i >= 0; i--) {
    const flight = flights[i] as Flight;
    const t = (now - flight.born) / 0.55;
    if (t >= 1) {
      flights.splice(i, 1);
      continue;
    }
    const x = flight.from[0] + (flight.to[0] - flight.from[0]) * t;
    const y = flight.from[1] + (flight.to[1] - flight.from[1]) * t - Math.sin(t * Math.PI) * 9;
    ctx.fillStyle = flight.colour;
    ctx.beginPath();
    ctx.arc(x, y, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  if (view.state !== 'steady') {
    ctx.fillStyle = view.state === 'rebalancing' ? INK.brass : INK.ember;
    ctx.textAlign = 'center';
    ctx.fillText(view.state === 'rebalancing' ? 'reassigning roosts: nobody reads' : 'a rookery is silent: not yet noticed', narrow ? width / 2 : (roostRight + rookeryX - rookeryW / 2) / 2, flow + 2);
  }

  // Below: the fullest roost over the last minute, against the limit beyond which ravens are discarded.
  const chartTop = flow + 20;
  const chartBottom = height - 6;
  const left = 8;
  const right = width - 8;
  ctx.strokeStyle = INK.rule;
  ctx.lineWidth = 1;
  ctx.strokeRect(left + 0.5, chartTop + 0.5, right - left - 1, chartBottom - chartTop - 1);
  const x = (time: number) => right - ((view.time - time) / SPAN) * (right - left);
  const y = (lag: number) => chartBottom - (Math.min(NETWORK.retention * 1.08, lag) / (NETWORK.retention * 1.08)) * (chartBottom - chartTop);
  ctx.strokeStyle = INK.ember;
  ctx.setLineDash([2, 4]);
  ctx.beginPath();
  ctx.moveTo(left, y(NETWORK.retention));
  ctx.lineTo(right, y(NETWORK.retention));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = INK.ember;
  ctx.textAlign = 'right';
  ctx.fillText(narrow ? 'beyond this, ravens are lost unread' : 'a roost keeps this many: beyond it, ravens are lost unread', right - 6, y(NETWORK.retention) + 9);
  ctx.fillStyle = INK.faint;
  ctx.textAlign = 'left';
  ctx.fillText(narrow ? 'FULLEST ROOST, LAST MINUTE' : 'FULLEST ROOST · worst partition lag, last minute', left + 6, chartBottom - 10);
  ctx.beginPath();
  past.forEach((entry, i) => (i === 0 ? ctx.moveTo(x(entry.time), y(entry.fullest)) : ctx.lineTo(x(entry.time), y(entry.fullest))));
  ctx.strokeStyle = INK.vellum;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function sentence(view: NetworkView): string {
  if (view.state === 'unnoticed') return `A rookery has burned and the flock does not know yet. It waits ${NETWORK.sessionTimeout} seconds of silence before giving a rookery up.`;
  if (view.state === 'rebalancing') return 'The roosts are being reassigned. Until that is done, nobody reads.';
  const fullest = Math.max(...view.roosts.map((roost) => roost.lag));
  if (fullest >= NETWORK.retention - 2) return 'Ravens are being lost. The flock is further behind than the roosts keep, so the oldest are discarded unread.';
  if (view.rookeries.some((rookery) => rookery.paused)) return 'Backpressure. Rookeries with their hands full have stopped reading, and the backlog waits in the roosts, where it is safe.';
  if (view.lag > 220) return `The flock is behind by ${view.lag} ravens, but nothing is lost: they wait in the roosts, in order.`;
  return 'The flock keeps up. Ravens are read as fast as they arrive.';
}

export default function RavenNetwork(_: SystemProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const networkRef = useRef<Network | null>(null);
  const [view, setView] = useState<NetworkView | null>(null);
  const [log, setLog] = useState<NetworkEvent[]>([]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const network = createNetwork(2026);
    networkRef.current = network;
    const flights: Flight[] = [];
    const past: Past[] = [];
    const STEP = 0.05;

    // (For stills: a state worth photographing, reached before the first frame.)
    const settle = (seconds: number) => {
      for (let i = 0; i < seconds / STEP; i++) {
        network.step(STEP);
        const seen = network.view();
        if (i % 4 === 0) past.push({ time: seen.time, fullest: Math.max(...seen.roosts.map((roost) => roost.lag)), sent: seen.rates.sent, archived: seen.rates.archived });
      }
    };
    settle(20);
    if (debug.trouble === 'burn') {
      network.burn();
      settle(2);
    } else if (debug.trouble === 'war') {
      network.setWar(true);
      settle(12);
    } else if (debug.trouble === 'snow') {
      network.setSnow(true);
      settle(14);
    }
    network.drain();

    let frame = 0;
    let last = performance.now();
    let owed = 0;
    let told = 0;
    let before = network.view();
    const tick = (time: number) => {
      owed += Math.min(0.25, (time - last) / 1000);
      last = time;
      let stepped = false;
      while (owed >= STEP) {
        owed -= STEP;
        network.step(STEP);
        stepped = true;
      }
      const seen = network.view();
      if (stepped) {
        past.push({ time: seen.time, fullest: Math.max(...seen.roosts.map((roost) => roost.lag)), sent: seen.rates.sent, archived: seen.rates.archived });
        while (past.length > 0 && (past[0] as Past).time < seen.time - SPAN) past.shift();

        // A raven drawn for a few of those sent and read: enough to show the traffic, not so many as to hide it.
        const place = layout(canvas.clientWidth, canvas.clientHeight);
        const slots = new Map(seen.rookeries.map((rookery, slot) => [rookery.id, slot]));
        seen.roosts.forEach((roost, i) => {
          const was = before.roosts[i];
          if (!was) return;
          const roostY = place.row(i, seen.roosts.length);
          const sent = Math.min(2, roost.end - was.end);
          for (let n = 0; n < sent; n++) {
            const castle = Math.floor(Math.random() * CASTLES.length);
            flights.push({ from: [place.castleX + 12, place.row(castle, CASTLES.length)], to: [place.roostLeft, roostY], born: time / 1000 + n * 0.02, colour: INK.vellum });
          }
          const slot = roost.owner === null ? undefined : slots.get(roost.owner);
          if (slot !== undefined && roost.taken > was.taken) {
            flights.push({
              from: [place.roostRight, roostY],
              to: [place.rookeryX - place.rookeryW / 2, place.row(slot, seen.rookeries.length)],
              born: time / 1000,
              colour: HUES[(roost.owner as number) % HUES.length] as string,
            });
          }
        });
        before = seen;
        const news = network.drain();
        if (news.length > 0) setLog((old) => [...news.reverse(), ...old].slice(0, 6));
      }
      draw(canvas, seen, flights, past, time / 1000);
      if (time - told > 160) {
        told = time;
        setView(seen);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  const network = networkRef.current;
  const alive = view?.rookeries.filter((rookery) => rookery.alive).length ?? 3;

  return (
    <div className="ravens">
      <div className="ravens-chart">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label="Castles sending ravens into six roosts, the rookeries reading them, and the fullest roost's backlog over the last minute."
        />
        <p className="ravens-words">
          Raven: a message. Roost: a partition, where a house’s ravens wait in the order they were sent. Rookery: a consumer in one group. Archive: the
          slower store they write to.
        </p>
        <p className="ravens-honest">
          A simulation, written for this site, of how a partitioned log behaves: Kafka’s model of partitions, a consumer group, committed offsets,
          at-least-once delivery, rebalancing and retention. It is not Hirak’s pipeline at CloudFinity, which ran on Kafka, Spark, Hive and Snowflake;
          it shows the behaviour that work depended on.
        </p>
      </div>

      <div className="ravens-side">
        <p className="ravens-state" aria-live="polite" data-state={view?.state}>
          {view ? sentence(view) : 'Sending the first ravens…'}
        </p>

        <section className="ravens-chaos" aria-label="Make trouble">
          <h3>
            Make trouble <q>Chaos isn’t a pit. Chaos is a ladder.</q> <cite>Petyr Baelish</cite>
          </h3>
          <button type="button" onClick={() => network?.burn()} disabled={alive <= 1}>
            <b>Burn a rookery</b>
            <span>A consumer dies. Watch who notices, and when.</span>
          </button>
          <button type="button" onClick={() => network?.raise()} disabled={alive >= NETWORK.maxRookeries || view?.state === 'rebalancing'}>
            <b>Raise a rookery</b>
            <span>A consumer joins, and the roosts are shared out again.</span>
          </button>
          <button type="button" aria-pressed={view?.war ?? false} onClick={() => network?.setWar(!(view?.war ?? false))}>
            <b>War in the Riverlands</b>
            <span>The castles send {NETWORK.warFactor} times as many ravens.</span>
          </button>
          <button type="button" aria-pressed={view?.snow ?? false} onClick={() => network?.setSnow(!(view?.snow ?? false))}>
            <b>Snow on the Citadel road</b>
            <span>The archive downstream slows to a third of its pace.</span>
          </button>
        </section>

        {view && (
          <dl className="ravens-counts">
            <div>
              <dt>Sent</dt>
              <dd>
                {view.totals.sent.toLocaleString()} <small>{view.rates.sent.toFixed(0)}/s</small>
              </dd>
            </div>
            <div>
              <dt>Archived</dt>
              <dd>
                {view.totals.archived.toLocaleString()} <small>{view.rates.archived.toFixed(0)}/s</small>
              </dd>
            </div>
            <div>
              <dt>Waiting</dt>
              <dd>
                {view.lag.toLocaleString()} <small>lag</small>
              </dd>
            </div>
            <div>
              <dt>Delay</dt>
              <dd>
                {view.latency.median.toFixed(1)} s <small>worst {view.latency.worst.toFixed(1)}</small>
              </dd>
            </div>
            <div data-bad={view.totals.twice > 0 ? '' : undefined}>
              <dt>Arrived twice</dt>
              <dd>{view.totals.twice.toLocaleString()}</dd>
            </div>
            <div data-bad={view.totals.lost > 0 ? '' : undefined}>
              <dt>Lost</dt>
              <dd>{view.totals.lost.toLocaleString()}</dd>
            </div>
          </dl>
        )}

        <ol className="ravens-log" aria-label="What has happened">
          {log.map((event, i) => (
            <li key={`${event.time}-${i}`} data-kind={event.kind}>
              {event.text}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
