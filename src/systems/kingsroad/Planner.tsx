// The Kingsroad planner, as a visitor meets it: a chart of the realm's roads
// with storms crossing it, a rider on the road the engine has chosen, and
// beside it the choice itself: how far, how safe, and what the other roads
// would have cost.

import { useEffect, useMemo, useRef, useState } from 'react';
import { debug } from '../../system/debug';
import { ESSOS, ISLANDS, MAINLAND, RIVERS, WALL, ellipse, smoothClosed } from '../../world/map/geography';
import type { SystemProps } from '../registry';
import {
  buildGraph,
  cautionFor,
  createJourney,
  createSky,
  plan,
  survey,
  unharmed,
  type Edge,
  type Journey,
  type Plan,
  type Point,
  type Sky,
  type Town,
  type Trouble,
  type Weather,
} from './planner';
import './kingsroad.css';

/** The part of the realm the chart shows. */
const VIEW = { minX: -6.2, maxX: 6.2, minZ: -9.9, maxZ: 9.25 };
const ASPECT = (VIEW.maxX - VIEW.minX) / (VIEW.maxZ - VIEW.minZ);
/** Leagues a rider covers in a day, and in a second of the visitor's time. */
const DAY = 12;
const PACE = 38;
/** How many settings of caution the roads are tried at, to find the different ones. */
const STEPS = 24;

const TROUBLES: { trouble: Trouble; lore: string; plain: string; at: Point }[] = [
  { trouble: 'war', lore: 'War in the Riverlands', plain: 'Every road about the Trident is dangerous.', at: [0.15, -0.35] },
  { trouble: 'reavers', lore: 'The ironborn are reaving', plain: 'The western shore, and the sea off it.', at: [-4.3, 0.3] },
  { trouble: 'winter', lore: 'Winter is coming', plain: 'The North, worse the further north.', at: [-0.4, -8.2] },
  { trouble: 'gale', lore: 'A gale in the narrow sea', plain: 'Ships only. The roads are untroubled.', at: [4.3, 0.6] },
];

/** Where each town's name is written beside its mark, and a shorter name where the full one will not fit. */
const LABELS: Record<string, ['l' | 'r' | 'a' | 'b', string?]> = {
  'castle-black': ['r'],
  winterfell: ['l'],
  barrowton: ['l'],
  'white-harbor': ['r'],
  'moat-cailin': ['r'],
  'the-twins': ['l', 'The Twins'],
  seagard: ['l'],
  pyke: ['b'],
  riverrun: ['b'],
  crossroads: ['a', 'Crossroads'],
  'the-eyrie': ['a'],
  gulltown: ['r'],
  braavos: ['b'],
  harrenhal: ['l'],
  maidenpool: ['r'],
  duskendale: ['r'],
  dragonstone: ['a'],
  'golden-tooth': ['l', 'Golden Tooth'],
  'casterly-rock': ['b'],
  'stoney-sept': ['l'],
  'kings-landing': ['r'],
  bitterbridge: ['l'],
  'storms-end': ['r'],
  highgarden: ['l'],
  summerhall: ['r'],
  oldtown: ['l'],
  yronwood: ['b'],
  sunspear: ['b'],
};

const INK = {
  sea: '#0d0b0a',
  land: '#2b2117',
  coast: 'rgba(184,146,90,0.5)',
  river: 'rgba(156,205,227,0.22)',
  wall: 'rgba(214,236,246,0.75)',
  road: 'rgba(199,178,135,0.5)',
  vellum: '#f4ecd8',
  faint: 'rgba(199,178,135,0.7)',
  brass: '#dcc089',
  frost: '#9ccde3',
  ember: '#e0672c',
};

const LAND = [smoothClosed(MAINLAND, 2), smoothClosed(ESSOS, 2), ...ISLANDS.map((island) => ellipse(island.at, island.rx, island.rz, island.turn, 14))];

interface Choice extends Plan {
  /** The setting of caution, 0 to 1, at which this road is first the one to take. */
  setting: number;
}

/** What the engine makes of the realm at one moment. */
interface Reading {
  weather: Weather;
  hazards: Float64Array;
  chosen: Plan | null;
  /** Every different road, from the fastest to the safest. */
  choices: Choice[];
  /** How many towns Dijkstra's search would have settled to find the same road. */
  unguided: number;
}

function read(graph: ReturnType<typeof buildGraph>, sky: Sky, time: number, from: number, to: number, setting: number): Reading {
  const weather = sky.at(time);
  const hazards = survey(graph, weather);
  const chosen = plan(graph, hazards, from, to, cautionFor(setting));
  const choices: Choice[] = [];
  for (let i = 0; i <= STEPS; i++) {
    const route = plan(graph, hazards, from, to, cautionFor(i / STEPS));
    if (!route) break;
    const before = choices[choices.length - 1];
    if (!before || before.edges.join() !== route.edges.join()) choices.push({ ...route, setting: i / STEPS });
  }
  const unguided = plan(graph, hazards, from, to, cautionFor(setting), false)?.settled.length ?? 0;
  return { weather, hazards, chosen, choices, unguided };
}

interface Scene {
  reading: Reading;
  journey: Journey | null;
  from: number;
  to: number;
  hover: number;
  time: number;
}

function draw(canvas: HTMLCanvasElement, graph: ReturnType<typeof buildGraph>, scene: Scene): void {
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
  const scale = width / (VIEW.maxX - VIEW.minX);
  const px = (x: number) => (x - VIEW.minX) * scale;
  const py = (z: number) => (z - VIEW.minZ) * scale;
  const trace = (points: readonly Point[], close = false) => {
    ctx.beginPath();
    points.forEach(([x, z], i) => (i === 0 ? ctx.moveTo(px(x), py(z)) : ctx.lineTo(px(x), py(z))));
    if (close) ctx.closePath();
  };
  const { reading, journey } = scene;

  // Sea, land, rivers, the Wall.
  ctx.fillStyle = INK.sea;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = INK.land;
  ctx.strokeStyle = INK.coast;
  ctx.lineWidth = 1;
  for (const shore of LAND) {
    trace(shore, true);
    ctx.fill();
    ctx.stroke();
  }
  ctx.strokeStyle = INK.river;
  ctx.lineWidth = 1.2;
  for (const river of RIVERS) {
    trace(river);
    ctx.stroke();
  }
  ctx.strokeStyle = INK.wall;
  ctx.lineWidth = 2.5;
  trace([
    [WALL.westX, WALL.z],
    [WALL.eastX, WALL.z],
  ]);
  ctx.stroke();

  // Danger: troubles that sit where they are, and storms that turn as they travel.
  for (const peril of reading.weather.troubles) {
    const [x, z] = peril.at;
    const glow = ctx.createRadialGradient(px(x), py(z), 0, px(x), py(z), peril.radius * scale);
    glow.addColorStop(0, `rgba(190,52,30,${peril.flat ? 0.3 : 0.42})`);
    glow.addColorStop(peril.flat ? 0.92 : 0.55, `rgba(190,52,30,${peril.flat ? 0.24 : 0.16})`);
    glow.addColorStop(1, 'rgba(190,52,30,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(px(x), py(z), peril.radius * scale, 0, Math.PI * 2);
    ctx.fill();
  }
  reading.weather.storms.forEach((storm, i) => {
    if (storm.rate <= 0) return;
    const [x, z] = storm.at;
    const strength = Math.min(1, storm.rate / 0.006);
    const glow = ctx.createRadialGradient(px(x), py(z), 0, px(x), py(z), storm.radius * scale);
    glow.addColorStop(0, `rgba(156,205,227,${0.4 * strength})`);
    glow.addColorStop(0.6, `rgba(156,205,227,${0.14 * strength})`);
    glow.addColorStop(1, 'rgba(156,205,227,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(px(x), py(z), storm.radius * scale, 0, Math.PI * 2);
    ctx.fill();
    // Its arms.
    ctx.strokeStyle = `rgba(214,236,246,${0.5 * strength})`;
    ctx.lineWidth = 1.1;
    for (let arm = 0; arm < 3; arm++) {
      ctx.beginPath();
      for (let s = 0; s <= 1; s += 0.08) {
        const angle = scene.time * 0.9 + i * 2 + (arm * Math.PI * 2) / 3 + s * 2.6;
        const reach = s * storm.radius * 0.72 * scale;
        const sx = px(x) + Math.cos(angle) * reach;
        const sy = py(z) + Math.sin(angle) * reach;
        if (s === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    }
  });

  const ends = (edge: Edge) => {
    const [ax, az] = (graph.towns[edge.a] as Town).at;
    const [bx, bz] = (graph.towns[edge.b] as Town).at;
    return [px(ax), py(az), px(bx), py(bz)] as const;
  };
  const dashOf = (edge: Edge) => (edge.road.way === 'sea' ? [7, 5] : edge.road.way === 'pass' ? [2, 3] : []);

  // Every road, the redder the more dangerous it is just now.
  for (const edge of graph.edges) {
    const harm = 1 - unharmed(reading.hazards[edge.index] as number);
    const [ax, ay, bx, by] = ends(edge);
    const heat = Math.min(1, harm / 0.35);
    ctx.strokeStyle = heat < 0.04 ? (edge.road.way === 'sea' ? 'rgba(156,205,227,0.4)' : INK.road) : `rgba(${199 + 25 * heat},${178 - 110 * heat},${135 - 100 * heat},${0.55 + 0.4 * heat})`;
    ctx.lineWidth = 1.2 + heat * 1.2;
    ctx.setLineDash(dashOf(edge));
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // The other roads worth taking, and over them the one chosen.
  const chosenEdges = new Set(reading.chosen?.edges ?? []);
  for (const choice of reading.choices) {
    for (const index of choice.edges) {
      if (chosenEdges.has(index)) continue;
      const [ax, ay, bx, by] = ends(graph.edges[index] as Edge);
      ctx.strokeStyle = 'rgba(220,192,137,0.85)';
      ctx.lineWidth = 2;
      ctx.setLineDash([1, 5]);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
  }
  ctx.setLineDash([]);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const route = reading.chosen?.towns ?? [];
  const along = (towns: readonly number[], colour: string, wide: number) => {
    if (towns.length < 2) return;
    ctx.strokeStyle = colour;
    ctx.lineWidth = wide;
    ctx.beginPath();
    towns.forEach((index, i) => {
      const [x, z] = (graph.towns[index] as Town).at;
      if (i === 0) ctx.moveTo(px(x), py(z));
      else ctx.lineTo(px(x), py(z));
    });
    ctx.stroke();
  };
  // The rider's own road lies under the planner's: it shows only where the
  // weather has changed the answer since the rider passed the turning.
  if (journey) along(journey.route, 'rgba(224,103,44,0.9)', 2.5);
  along(route, 'rgba(11,8,6,0.9)', 6.5);
  along(route, INK.vellum, 3);
  ctx.lineCap = 'butt';

  // The towns the search settled before it was sure: a ring round each.
  const settled = new Set(reading.chosen?.settled ?? []);

  ctx.font = '10.5px "JetBrains Mono Variable", ui-monospace, monospace';
  graph.towns.forEach((town, index) => {
    const [x, z] = town.at;
    const end = index === scene.from || index === scene.to;
    const on = route.includes(index);
    if (settled.has(index) && !end) {
      ctx.strokeStyle = 'rgba(156,205,227,0.75)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(px(x), py(z), 7, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(px(x), py(z), end ? 5.5 : 3.2, 0, Math.PI * 2);
    ctx.fillStyle = end ? INK.vellum : on ? INK.vellum : INK.brass;
    ctx.fill();
    ctx.strokeStyle = INK.sea;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    if (index === scene.hover && !end) {
      ctx.strokeStyle = INK.vellum;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px(x), py(z), 9, 0, Math.PI * 2);
      ctx.stroke();
    }

    const [side, short] = LABELS[town.id] ?? ['r'];
    const text = short ?? town.name;
    const gap = end ? 9 : 7;
    ctx.textAlign = side === 'l' ? 'right' : side === 'r' ? 'left' : 'center';
    ctx.textBaseline = side === 'a' ? 'bottom' : side === 'b' ? 'top' : 'middle';
    const tx = px(x) + (side === 'l' ? -gap : side === 'r' ? gap : 0);
    const ty = py(z) + (side === 'a' ? -gap : side === 'b' ? gap : 0);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(11,8,6,0.85)';
    ctx.strokeText(text, tx, ty);
    ctx.fillStyle = end || on ? INK.vellum : INK.faint;
    ctx.fillText(text, tx, ty);
  });

  // The rider.
  if (journey && journey.route.length > 1) {
    const leg = Math.min(journey.route.length - 2, Math.floor(journey.progress));
    const part = journey.progress - leg;
    const [ax, az] = (graph.towns[journey.route[leg] as number] as Town).at;
    const [bx, bz] = (graph.towns[journey.route[leg + 1] as number] as Town).at;
    const x = px(ax + (bx - ax) * part);
    const y = py(az + (bz - az) * part);
    ctx.fillStyle = INK.ember;
    ctx.strokeStyle = INK.sea;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // A pennant, so that it can be told from a town.
    ctx.strokeStyle = INK.vellum;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y - 4);
    ctx.lineTo(x, y - 15);
    ctx.stroke();
    ctx.fillStyle = INK.ember;
    ctx.beginPath();
    ctx.moveTo(x, y - 15);
    ctx.lineTo(x + 9, y - 12);
    ctx.lineTo(x, y - 9);
    ctx.closePath();
    ctx.fill();
  }
}

const percent = (chance: number) => `${Math.round(chance * 100)}`;

export default function Planner(_: SystemProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const graph = useMemo(() => buildGraph(), []);
  const sky = useMemo(() => createSky(2026), []);
  const [from, setFrom] = useState(() => graph.indexOf('kings-landing'));
  const [to, setTo] = useState(() => graph.indexOf('winterfell'));
  const [setting, setSetting] = useState(0.5);
  /** Which end of the journey the next click on the map moves. */
  const [picking, setPicking] = useState<'from' | 'to'>('to');
  const [riding, setRiding] = useState(true);
  const live = useRef({ from, to, setting, picking, riding, hover: -1, fresh: true });
  Object.assign(live.current, { from, to, setting, picking, riding });
  const [shown, setShown] = useState<{ reading: Reading; days: number; hazard: number; arrived: boolean; troubles: Trouble[] } | null>(null);
  const [log, setLog] = useState<{ key: string; text: string }[]>([]);

  // A new journey whenever its ends or the traveller's caution change.
  useEffect(() => {
    live.current.fresh = true;
    setLog([]);
  }, [from, to, setting]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // (For stills: a trouble already loose, and a rider who takes it seriously.)
    const preset = TROUBLES.find((entry) => entry.trouble === debug.trouble)?.trouble;
    if (preset) {
      sky.set(preset, true);
      setSetting(0.85);
      live.current.setting = 0.85;
    }

    let journey: Journey | null = null;
    let rested = 0;
    let time = preset ? 9 : 4;
    let frame = 0;
    let last = performance.now();
    let told = 0;
    const tick = (now: number) => {
      const passed = Math.min(0.25, (now - last) / 1000);
      last = now;
      time += passed;
      const at = live.current;
      const caution = cautionFor(at.setting);
      if (at.fresh || !journey) {
        journey = at.riding && at.from !== at.to ? createJourney(graph, sky, at.from, at.to, time, caution) : null;
        at.fresh = false;
        rested = 0;
      }
      if (journey && !at.riding) journey = null;
      if (journey) {
        if (!journey.arrived) {
          journey.ride(PACE * passed, time, caution);
          const turns = journey.drain();
          if (turns.length > 0) {
            const name = (index: number) => (graph.towns[index] as Town).name;
            const day = Math.round((journey.leagues ?? 0) / DAY);
            setLog((old) => [...turns.map((turn) => ({ key: `${turn.time}`, text: `Day ${day}, at ${name(turn.at)}: made for ${name(turn.toward)} instead of ${name(turn.instead)}.` })), ...old].slice(0, 5));
          }
        } else {
          // Arrived: rest a while, then set out again.
          rested += passed;
          if (rested > 2.6) at.fresh = true;
        }
      }
      // What the engine would choose now, from where the rider is (or from the start, with nobody on the road).
      const reading = read(graph, sky, time, at.from, at.to, at.setting);
      draw(canvas, graph, { reading, journey, from: at.from, to: at.to, hover: at.hover, time });
      if (now - told > 170) {
        told = now;
        setShown({
          reading,
          days: journey ? journey.leagues / DAY : 0,
          hazard: journey ? journey.hazard : 0,
          arrived: journey?.arrived ?? false,
          troubles: TROUBLES.map((entry) => entry.trouble).filter((trouble) => sky.has(trouble)),
        });
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [graph, sky]);

  /** The town under a point of the chart, if there is one near enough. */
  const townAt = (event: { clientX: number; clientY: number }) => {
    const canvas = canvasRef.current;
    if (!canvas) return -1;
    const box = canvas.getBoundingClientRect();
    const scale = box.width / (VIEW.maxX - VIEW.minX);
    let nearest = -1;
    let least = 18;
    graph.towns.forEach((town, index) => {
      const d = Math.hypot((town.at[0] - VIEW.minX) * scale - (event.clientX - box.left), (town.at[1] - VIEW.minZ) * scale - (event.clientY - box.top));
      if (d < least) {
        least = d;
        nearest = index;
      }
    });
    return nearest;
  };

  const choose = (index: number) => {
    if (index < 0) return;
    if (picking === 'from') {
      if (index === to) setTo(from);
      setFrom(index);
      setPicking('to');
    } else {
      if (index === from) setFrom(to);
      setTo(index);
      setPicking('from');
    }
  };

  const reading = shown?.reading;
  const chosen = reading?.chosen ?? null;
  const name = (index: number) => (graph.towns[index] as Town).name;
  // The road in force: the last of the choices that this much caution reaches.
  let current = reading?.choices[0];
  for (const choice of reading?.choices ?? []) if (choice.setting <= setting + 1e-9) current = choice;
  const caution = cautionFor(setting);
  // What that much caution means in plain terms: the leagues it will go round to avoid a one-in-ten chance of harm.
  const detour = Math.round(caution * -Math.log(0.9));
  const byName = chosen ? [...new Set(chosen.edges.map((index) => (graph.edges[index] as Edge).road.name ?? ((graph.edges[index] as Edge).road.way === 'sea' ? 'ship' : null)).filter(Boolean))] : [];

  return (
    <div className="kr">
      <div className="kr-chart">
        <canvas
          ref={canvasRef}
          style={{ aspectRatio: String(ASPECT) }}
          role="img"
          aria-label="A chart of the Seven Kingdoms’ roads, passes and sea lanes, with the storms crossing them and the road the planner has chosen."
          onClick={(event) => choose(townAt(event))}
          onMouseMove={(event) => {
            live.current.hover = townAt(event);
            event.currentTarget.style.cursor = live.current.hover >= 0 ? 'pointer' : 'default';
          }}
          onMouseLeave={() => {
            live.current.hover = -1;
          }}
        />
      </div>

      <div className="kr-side">
       <div className="kr-col">
        <section className="kr-ends" aria-label="The journey">
          <label>
            <span>From</span>
            <select value={from} onChange={(event) => setFrom(Number(event.target.value))}>
              {graph.towns.map((town, index) => (
                <option value={index} key={town.id} disabled={index === to}>
                  {town.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="kr-swap"
            onClick={() => {
              setFrom(to);
              setTo(from);
            }}
            aria-label="Swap the two ends"
          >
            ⇄
          </button>
          <label>
            <span>To</span>
            <select value={to} onChange={(event) => setTo(Number(event.target.value))}>
              {graph.towns.map((town, index) => (
                <option value={index} key={town.id} disabled={index === from}>
                  {town.name}
                </option>
              ))}
            </select>
          </label>
          <p className="kr-pick">
            Or click a castle on the chart to set{' '}
            <button type="button" aria-pressed={picking === 'from'} onClick={() => setPicking('from')}>
              where from
            </button>
            <button type="button" aria-pressed={picking === 'to'} onClick={() => setPicking('to')}>
              where to
            </button>
          </p>
        </section>

        <section className="kr-caution">
          <label htmlFor="kr-caution">
            <b>Caution</b>
            {setting <= 0 ? 'None: the shortest road, whatever lies on it.' : `Will go ${detour.toLocaleString()} leagues out of the way to avoid a one-in-ten chance of harm.`}
          </label>
          <input id="kr-caution" type="range" min={0} max={1} step={1 / STEPS} value={setting} onChange={(event) => setSetting(Number(event.target.value))} />
          <p>
            <span>The fast road</span>
            <span>The safe road</span>
          </p>
        </section>

        <section className="kr-verdict" aria-live="polite">
          {chosen ? (
            <>
              <p className="kr-route">{chosen.towns.map(name).join(' → ')}</p>
              <dl>
                <div>
                  <dt>Leagues</dt>
                  <dd>{Math.round(chosen.leagues).toLocaleString()}</dd>
                </div>
                <div>
                  <dt>Days</dt>
                  <dd>{Math.round(chosen.leagues / DAY)}</dd>
                </div>
                <div data-bad={unharmed(chosen.hazard) < 0.7 ? '' : undefined}>
                  <dt>Arrives unharmed</dt>
                  <dd>
                    {percent(unharmed(chosen.hazard))} <small>in 100</small>
                  </dd>
                </div>
              </dl>
              {byName.length > 0 && <p className="kr-by">By {byName.join(', ')}.</p>}
            </>
          ) : (
            <p className="kr-route">{from === to ? 'Choose two different castles.' : 'There is no way through.'}</p>
          )}
        </section>

        {reading && reading.choices.length > 0 && (
          <section className="kr-choices" aria-label="The roads worth taking">
            <h3>
              {reading.choices.length === 1 ? 'One road worth taking' : `${reading.choices.length} roads worth taking`}
              <q>Different roads sometimes lead to the same castle.</q>
            </h3>
            {reading.choices.map((choice, i) => (
              <button type="button" key={choice.edges.join()} aria-pressed={choice === current} onClick={() => setSetting(choice.setting)}>
                <b>{i === 0 ? 'Fastest' : i === reading.choices.length - 1 ? 'Safest' : 'Between'}</b>
                <span>
                  {Math.round(choice.leagues).toLocaleString()} leagues · {percent(unharmed(choice.hazard))} in 100 unharmed
                </span>
                <small>via {choice.towns.slice(1, -1).map(name).join(', ') || 'no town between'}</small>
              </button>
            ))}
          </section>
        )}

       </div>
       <div className="kr-col">
        {chosen && reading && (
          <p className="kr-search">
            <b>The search.</b> A* settled {chosen.settled.length} of {graph.towns.length} towns to be sure of this road (ringed on the chart). Dijkstra’s
            search, which does not know which way the goal lies, would have settled {reading.unguided}.
          </p>
        )}

        <section className="kr-troubles" aria-label="Make trouble">
          <h3>Trouble on the road</h3>
          {TROUBLES.map((entry) => (
            <button
              type="button"
              key={entry.trouble}
              aria-pressed={shown?.troubles.includes(entry.trouble) ?? false}
              onClick={() => sky.set(entry.trouble, !sky.has(entry.trouble))}
            >
              <b>{entry.lore}</b>
              <span>{entry.plain}</span>
            </button>
          ))}
        </section>

        <section className="kr-rider">
          <button type="button" aria-pressed={riding} onClick={() => setRiding(!riding)}>
            {riding ? 'A rider is on the road' : 'Send a rider'}
          </button>
          <p>
            {!riding
              ? 'With nobody on the road, the chart shows the road the planner would choose this moment.'
              : shown?.arrived
                ? `Arrived after ${Math.round(shown.days)} days, having run a ${percent(1 - unharmed(shown.hazard))} in 100 chance of harm.`
                : `Day ${Math.round(shown?.days ?? 0)}. At every town the rider asks the planner again, and turns aside if the weather has changed the answer.`}
          </p>
          <ol aria-label="Where the rider turned aside">
            {log.map((entry) => (
              <li key={entry.key}>{entry.text}</li>
            ))}
          </ol>
        </section>

        <p className="kr-honest">
          A routing engine written for this page: A* search over the realm’s roads, each road’s cost its length plus the traveller’s caution times
          its danger, the storms and troubles simulated. Hirak’s Risk-Aware Graph Routing System does this in Python, for cities and weather risk;
          this is that idea built again here, not that code.
        </p>
       </div>
      </div>
    </div>
  );
}
