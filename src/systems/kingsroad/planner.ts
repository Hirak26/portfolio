// The Kingsroad planner: a routing engine that weighs how far a road is
// against how dangerous it is.
//
// The realm's castles and towns are a graph; its roads, passes and sea lanes
// are the edges. Danger is a field over the map (storms that move, and
// troubles that sit where they are), given as a rate: the chance of coming to
// harm per league travelled there. From it each road gets a hazard, the rate
// added up along its length, and the chance of travelling it unharmed is
// e^(-hazard). Hazards add along a route exactly as lengths do, so the chance
// of arriving unharmed at the end of one is e^(-total hazard): the risk is
// carried along the path, and a search can minimise it.
//
// The cost of a road is its length plus `caution` times its hazard, where
// caution is how many leagues a traveller would go out of their way to avoid
// one expected harm. At caution 0 that is the shortest road; as caution grows
// it becomes the safest. The search is A*, guided by the distance still to go
// as the raven flies, which can never overstate what is left because danger
// only ever adds to a road's cost.

import { mulberry32 } from '../../world/math/rng';

export type Point = readonly [x: number, z: number];

/** Leagues to one unit of the map. Winterfell to King's Landing by the Kingsroad comes to about five hundred. */
export const LEAGUES = 55;

export interface Town {
  id: string;
  name: string;
  at: Point;
}

/** `pass`: a mountain road, a third longer than it looks. `sea`: a ship's lane. */
export type Way = 'road' | 'pass' | 'sea';

export interface Road {
  a: string;
  b: string;
  way: Way;
  /** What the road is called, if it has a name. */
  name?: string;
}

export const TOWNS: Town[] = [
  { id: 'castle-black', name: 'Castle Black', at: [0.3, -9.0] },
  { id: 'winterfell', name: 'Winterfell', at: [-0.9, -6.3] },
  { id: 'barrowton', name: 'Barrowton', at: [-2.7, -4.5] },
  { id: 'white-harbor', name: 'White Harbor', at: [1.3, -4.05] },
  { id: 'moat-cailin', name: 'Moat Cailin', at: [-0.25, -3.2] },
  { id: 'the-twins', name: 'The Twins', at: [-1.05, -1.75] },
  { id: 'seagard', name: 'Seagard', at: [-2.75, -1.2] },
  { id: 'pyke', name: 'Pyke', at: [-5.0, -0.55] },
  { id: 'riverrun', name: 'Riverrun', at: [-1.65, -0.55] },
  { id: 'crossroads', name: 'The Crossroads', at: [0.9, -1.05] },
  { id: 'the-eyrie', name: 'The Eyrie', at: [2.5, -1.6] },
  { id: 'gulltown', name: 'Gulltown', at: [3.3, -0.85] },
  { id: 'braavos', name: 'Braavos', at: [5.3, -3.75] },
  { id: 'harrenhal', name: 'Harrenhal', at: [1.1, 0.5] },
  { id: 'maidenpool', name: 'Maidenpool', at: [2.35, 0.25] },
  { id: 'duskendale', name: 'Duskendale', at: [2.55, 1.55] },
  { id: 'dragonstone', name: 'Dragonstone', at: [3.95, 1.5] },
  { id: 'golden-tooth', name: 'The Golden Tooth', at: [-3.0, 0.8] },
  { id: 'casterly-rock', name: 'Casterly Rock', at: [-4.2, 2.2] },
  { id: 'stoney-sept', name: 'Stoney Sept', at: [-0.9, 1.6] },
  { id: 'kings-landing', name: 'King’s Landing', at: [1.5, 2.3] },
  { id: 'bitterbridge', name: 'Bitterbridge', at: [-0.3, 4.3] },
  { id: 'storms-end', name: 'Storm’s End', at: [3.25, 4.25] },
  { id: 'highgarden', name: 'Highgarden', at: [-2.6, 5.15] },
  { id: 'summerhall', name: 'Summerhall', at: [1.8, 5.65] },
  { id: 'oldtown', name: 'Oldtown', at: [-2.85, 7.45] },
  { id: 'yronwood', name: 'Yronwood', at: [1.0, 7.5] },
  { id: 'sunspear', name: 'Sunspear', at: [3.55, 8.2] },
];

export const ROADS: Road[] = [
  { a: 'castle-black', b: 'winterfell', way: 'road', name: 'the Kingsroad' },
  { a: 'winterfell', b: 'moat-cailin', way: 'road', name: 'the Kingsroad' },
  { a: 'moat-cailin', b: 'crossroads', way: 'road', name: 'the Kingsroad' },
  { a: 'crossroads', b: 'harrenhal', way: 'road', name: 'the Kingsroad' },
  { a: 'harrenhal', b: 'kings-landing', way: 'road', name: 'the Kingsroad' },
  { a: 'kings-landing', b: 'storms-end', way: 'road', name: 'the Kingsroad' },
  { a: 'winterfell', b: 'white-harbor', way: 'road', name: 'the White Knife' },
  { a: 'winterfell', b: 'barrowton', way: 'road' },
  { a: 'barrowton', b: 'moat-cailin', way: 'road' },
  { a: 'white-harbor', b: 'moat-cailin', way: 'road' },
  { a: 'moat-cailin', b: 'the-twins', way: 'road' },
  { a: 'the-twins', b: 'seagard', way: 'road' },
  { a: 'the-twins', b: 'crossroads', way: 'road' },
  { a: 'seagard', b: 'riverrun', way: 'road' },
  { a: 'the-twins', b: 'riverrun', way: 'road' },
  { a: 'riverrun', b: 'crossroads', way: 'road', name: 'the River Road' },
  { a: 'riverrun', b: 'golden-tooth', way: 'pass', name: 'the River Road' },
  { a: 'golden-tooth', b: 'casterly-rock', way: 'road', name: 'the River Road' },
  { a: 'riverrun', b: 'stoney-sept', way: 'road' },
  { a: 'harrenhal', b: 'stoney-sept', way: 'road' },
  { a: 'stoney-sept', b: 'kings-landing', way: 'road' },
  { a: 'stoney-sept', b: 'casterly-rock', way: 'road', name: 'the Gold Road' },
  { a: 'crossroads', b: 'the-eyrie', way: 'pass', name: 'the High Road' },
  { a: 'the-eyrie', b: 'gulltown', way: 'pass' },
  { a: 'crossroads', b: 'maidenpool', way: 'road' },
  { a: 'harrenhal', b: 'maidenpool', way: 'road' },
  { a: 'maidenpool', b: 'duskendale', way: 'road' },
  { a: 'duskendale', b: 'kings-landing', way: 'road' },
  { a: 'kings-landing', b: 'bitterbridge', way: 'road', name: 'the Roseroad' },
  { a: 'bitterbridge', b: 'highgarden', way: 'road', name: 'the Roseroad' },
  { a: 'highgarden', b: 'oldtown', way: 'road', name: 'the Roseroad' },
  { a: 'highgarden', b: 'casterly-rock', way: 'road', name: 'the Ocean Road' },
  { a: 'bitterbridge', b: 'summerhall', way: 'road' },
  { a: 'storms-end', b: 'summerhall', way: 'road' },
  { a: 'summerhall', b: 'yronwood', way: 'pass', name: 'the Boneway' },
  { a: 'highgarden', b: 'yronwood', way: 'pass', name: 'the Prince’s Pass' },
  { a: 'yronwood', b: 'sunspear', way: 'road' },
  // By ship.
  { a: 'white-harbor', b: 'gulltown', way: 'sea' },
  { a: 'white-harbor', b: 'braavos', way: 'sea' },
  { a: 'gulltown', b: 'braavos', way: 'sea' },
  { a: 'gulltown', b: 'dragonstone', way: 'sea' },
  { a: 'dragonstone', b: 'kings-landing', way: 'sea' },
  { a: 'dragonstone', b: 'storms-end', way: 'sea' },
  { a: 'storms-end', b: 'sunspear', way: 'sea' },
  { a: 'oldtown', b: 'sunspear', way: 'sea' },
  { a: 'casterly-rock', b: 'oldtown', way: 'sea' },
  { a: 'seagard', b: 'pyke', way: 'sea' },
  { a: 'casterly-rock', b: 'pyke', way: 'sea' },
];

/** How much longer than the line on the map each kind of way is, and the danger it carries in fair weather (harms per league). */
const WAYS: Record<Way, { stretch: number; hazard: number }> = {
  road: { stretch: 1, hazard: 0.00004 },
  pass: { stretch: 1.3, hazard: 0.00022 },
  sea: { stretch: 1, hazard: 0.00014 },
};

export interface Edge {
  /** Its place in the graph's list of edges. */
  index: number;
  road: Road;
  /** The towns at its ends, by their place in the graph's list of towns. */
  a: number;
  b: number;
  leagues: number;
}

export interface Graph {
  towns: readonly Town[];
  edges: readonly Edge[];
  /** For each town, the edges that leave it. */
  from: readonly (readonly Edge[])[];
  indexOf(id: string): number;
}

export function buildGraph(towns: readonly Town[] = TOWNS, roads: readonly Road[] = ROADS): Graph {
  const index = new Map(towns.map((town, i) => [town.id, i]));
  const indexOf = (id: string) => {
    const found = index.get(id);
    if (found === undefined) throw new Error(`no town called ${id}`);
    return found;
  };
  const from: Edge[][] = towns.map(() => []);
  const edges = roads.map((road, i): Edge => {
    const a = indexOf(road.a);
    const b = indexOf(road.b);
    const [ax, az] = (towns[a] as Town).at;
    const [bx, bz] = (towns[b] as Town).at;
    const edge = { index: i, road, a, b, leagues: Math.hypot(bx - ax, bz - az) * LEAGUES * WAYS[road.way].stretch };
    (from[a] as Edge[]).push(edge);
    (from[b] as Edge[]).push(edge);
    return edge;
  });
  return { towns, edges, from, indexOf };
}

// ---- Danger -----------------------------------------------------------------

/** A patch of danger: round, worst at its centre and fading outward, or (if `flat`) the same throughout. */
export interface Peril {
  at: Point;
  radius: number;
  /** Harms per league at its worst. */
  rate: number;
  flat?: boolean;
  /** Only ships are troubled by it, or only travellers by land. */
  only?: 'sea' | 'land';
}

/** Troubles a visitor can set loose. They stay where they are put. */
export type Trouble = 'war' | 'reavers' | 'winter' | 'gale';

const TROUBLES: Record<Trouble, Peril[]> = {
  // War in the Riverlands: every road about the Trident.
  war: [{ at: [0.15, -0.35], radius: 1.75, rate: 0.0052, flat: true, only: 'land' }],
  // Ironborn reaving the western shore, and the waters off it.
  reavers: [
    { at: [-4.3, 0.3], radius: 2.0, rate: 0.006 },
    { at: [-3.3, -1.4], radius: 1.1, rate: 0.004 },
  ],
  // Winter: the whole North, worse the further north.
  winter: [
    { at: [-0.4, -9.4], radius: 4.4, rate: 0.0062 },
    { at: [-0.6, -5.2], radius: 2.6, rate: 0.0026 },
  ],
  // A gale in the narrow sea.
  gale: [{ at: [4.3, 0.6], radius: 3.4, rate: 0.0075, only: 'sea' }],
};

export interface Weather {
  /** Storms, which move. */
  storms: Peril[];
  /** Troubles, which do not. */
  troubles: Peril[];
}

/** The chance of harm per league at a point, for a traveller by land or by sea, over and above the way's own. */
export function dangerAt(weather: Weather, x: number, z: number, way: Way): number {
  let rate = 0;
  for (const perils of [weather.storms, weather.troubles]) {
    for (const peril of perils) {
      if (peril.only === 'sea' && way !== 'sea') continue;
      if (peril.only === 'land' && way === 'sea') continue;
      const d2 = (x - peril.at[0]) ** 2 + (z - peril.at[1]) ** 2;
      const r2 = peril.radius ** 2;
      if (peril.flat) rate += d2 <= r2 ? peril.rate : 0;
      else rate += peril.rate * Math.exp(-d2 / (0.5 * r2));
    }
  }
  return rate;
}

/** How many places along a road its danger is read at. */
const SAMPLES = 8;

/** Every road's hazard in this weather: the danger added up along it. */
export function survey(graph: Graph, weather: Weather): Float64Array {
  const hazards = new Float64Array(graph.edges.length);
  for (const edge of graph.edges) {
    const [ax, az] = (graph.towns[edge.a] as Town).at;
    const [bx, bz] = (graph.towns[edge.b] as Town).at;
    let rate = 0;
    for (let i = 0; i < SAMPLES; i++) {
      const t = (i + 0.5) / SAMPLES;
      rate += dangerAt(weather, ax + (bx - ax) * t, az + (bz - az) * t, edge.road.way);
    }
    hazards[edge.index] = (rate / SAMPLES + WAYS[edge.road.way].hazard) * edge.leagues;
  }
  return hazards;
}

/** The chance of coming through unharmed, given a hazard. */
export const unharmed = (hazard: number) => Math.exp(-hazard);

/**
 * The sky: two storms that cross the realm on their own tracks, and whatever
 * troubles have been set loose. What it holds at any moment follows from the
 * time alone.
 */
export interface Sky {
  at(time: number): Weather;
  has(trouble: Trouble): boolean;
  set(trouble: Trouble, on: boolean): void;
}

export function createSky(seed = 1, storms = 2): Sky {
  const rng = mulberry32(seed);
  // Each storm blows in from the sunset sea, crosses to the narrow sea, and comes round again.
  const tracks = Array.from({ length: storms }, (_, i) => ({
    z: -6.5 + ((i + rng() * 0.6) / Math.max(1, storms)) * 13,
    drift: (rng() - 0.5) * 0.5,
    speed: 0.17 + rng() * 0.1,
    offset: rng() * 22,
    radius: 1.25 + rng() * 0.5,
    rate: 0.0055 + rng() * 0.003,
  }));
  const loose = new Set<Trouble>();
  const SPAN = 22;
  return {
    at(time) {
      return {
        storms: tracks.map((track) => {
          const along = (((track.offset + time * track.speed) % SPAN) + SPAN) % SPAN;
          // It gathers as it comes ashore and blows itself out as it leaves.
          const strength = Math.min(1, along / 2.5, (SPAN - along) / 2.5);
          return { at: [-11 + along, track.z + track.drift * (along - SPAN / 2)] as const, radius: track.radius, rate: track.rate * Math.max(0, strength) };
        }),
        troubles: [...loose].flatMap((trouble) => TROUBLES[trouble]),
      };
    },
    has: (trouble) => loose.has(trouble),
    set(trouble, on) {
      if (on) loose.add(trouble);
      else loose.delete(trouble);
    },
  };
}

// ---- The search -------------------------------------------------------------

export interface Plan {
  /** The towns passed through, first to last, and the edges between them. */
  towns: number[];
  edges: number[];
  leagues: number;
  hazard: number;
  /** Leagues plus caution times hazard: what the search minimised. */
  cost: number;
  /** The towns the search settled, in the order it settled them. */
  settled: number[];
}

/** A binary heap of towns, least cost first. */
class Queue {
  private readonly items: { town: number; key: number }[] = [];

  get size(): number {
    return this.items.length;
  }

  push(town: number, key: number): void {
    const items = this.items;
    items.push({ town, key });
    let i = items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if ((items[parent] as { key: number }).key <= key) break;
      [items[i], items[parent]] = [items[parent] as { town: number; key: number }, items[i] as { town: number; key: number }];
      i = parent;
    }
  }

  pop(): { town: number; key: number } {
    const items = this.items;
    const top = items[0] as { town: number; key: number };
    const last = items.pop() as { town: number; key: number };
    if (items.length > 0) {
      items[0] = last;
      let i = 0;
      for (;;) {
        const left = i * 2 + 1;
        const right = left + 1;
        let least = i;
        if (left < items.length && (items[left] as { key: number }).key < (items[least] as { key: number }).key) least = left;
        if (right < items.length && (items[right] as { key: number }).key < (items[least] as { key: number }).key) least = right;
        if (least === i) break;
        [items[i], items[least]] = [items[least] as { town: number; key: number }, items[i] as { town: number; key: number }];
        i = least;
      }
    }
    return top;
  }
}

/** The leagues from one town to another as the raven flies: never more than any road between them. */
export function asTheRavenFlies(graph: Graph, a: number, b: number): number {
  const [ax, az] = (graph.towns[a] as Town).at;
  const [bx, bz] = (graph.towns[b] as Town).at;
  return Math.hypot(bx - ax, bz - az) * LEAGUES;
}

/**
 * Find the least-cost route. With `guided` (the default) the search is A*:
 * it tries first the towns that lie toward the goal. Without, it is
 * Dijkstra's, spreading evenly outward. Both find a route of the same cost;
 * A* settles fewer towns to do it. Returns null if there is no way through.
 */
export function plan(graph: Graph, hazards: Float64Array, from: number, to: number, caution: number, guided = true): Plan | null {
  const count = graph.towns.length;
  const best = new Float64Array(count).fill(Infinity);
  const cameBy = new Int32Array(count).fill(-1);
  const done = new Uint8Array(count);
  const settled: number[] = [];
  const queue = new Queue();
  const ahead = (town: number) => (guided ? asTheRavenFlies(graph, town, to) : 0);

  best[from] = 0;
  queue.push(from, ahead(from));
  while (queue.size > 0) {
    const { town } = queue.pop();
    if (done[town]) continue;
    done[town] = 1;
    settled.push(town);
    if (town === to) break;
    for (const edge of graph.from[town] as readonly Edge[]) {
      const next = edge.a === town ? edge.b : edge.a;
      if (done[next]) continue;
      const cost = (best[town] as number) + edge.leagues + caution * (hazards[edge.index] as number);
      if (cost < (best[next] as number)) {
        best[next] = cost;
        cameBy[next] = edge.index;
        queue.push(next, cost + ahead(next));
      }
    }
  }
  if (!done[to]) return null;

  const towns = [to];
  const edges: number[] = [];
  let leagues = 0;
  let hazard = 0;
  for (let at = to; at !== from; ) {
    const edge = graph.edges[cameBy[at] as number] as Edge;
    edges.push(edge.index);
    leagues += edge.leagues;
    hazard += hazards[edge.index] as number;
    at = edge.a === at ? edge.b : edge.a;
    towns.push(at);
  }
  towns.reverse();
  edges.reverse();
  return { towns, edges, leagues, hazard, cost: best[to] as number, settled };
}

/** The most caution the planner is asked for: at this, it will go five thousand leagues round to spare one expected harm. */
export const MOST_CAUTION = 5000;

/** Caution for a setting between 0 (the fast road) and 1 (the safe road): nothing at first, then growing fast. */
export const cautionFor = (setting: number) => (setting <= 0 ? 0 : 12 * (MOST_CAUTION / 12) ** Math.min(1, setting));

/**
 * Every different road worth taking between two towns: from the shortest to
 * the safest, each one longer than the last and safer than it. These are the
 * choices; caution picks among them.
 */
export function choices(graph: Graph, hazards: Float64Array, from: number, to: number, steps = 24): Plan[] {
  const found: Plan[] = [];
  for (let i = 0; i <= steps; i++) {
    const route = plan(graph, hazards, from, to, cautionFor(i / steps));
    if (!route) return [];
    const before = found[found.length - 1];
    if (!before || before.edges.join() !== route.edges.join()) found.push(route);
  }
  return found;
}

// ---- A journey --------------------------------------------------------------

export interface Turn {
  /** When, in the journey's own seconds. */
  time: number;
  /** The town at which the rider changed their mind, and the road taken instead. */
  at: number;
  toward: number;
  instead: number;
}

export interface Journey {
  readonly from: number;
  readonly to: number;
  /** The route as it now stands, from the start, including what is behind. */
  readonly route: readonly number[];
  /** How far along the route the rider is: 2.4 is four tenths of the way from its third town to its fourth. */
  readonly progress: number;
  readonly arrived: boolean;
  /** Leagues ridden, and the hazard run, so far. */
  readonly leagues: number;
  readonly hazard: number;
  /** Advance the rider by `leagues`, in the weather at `time`. At each town reached the rest of the route is planned afresh. */
  ride(leagues: number, time: number, caution: number): void;
  /** Take the times the rider turned aside since this was last called. */
  drain(): Turn[];
}

export function createJourney(graph: Graph, sky: Sky, from: number, to: number, time: number, caution: number): Journey {
  const first = plan(graph, survey(graph, sky.at(time)), from, to, caution);
  let route = first ? first.towns : [from];
  let leg = 0;
  let along = 0;
  let ridden = 0;
  let hazard = 0;
  let turns: Turn[] = [];

  const edgeBetween = (a: number, b: number) => (graph.from[a] as readonly Edge[]).find((edge) => (edge.a === a ? edge.b : edge.a) === b) as Edge;

  return {
    from,
    to,
    get route() {
      return route;
    },
    get progress() {
      const edge = leg < route.length - 1 ? edgeBetween(route[leg] as number, route[leg + 1] as number) : null;
      return leg + (edge ? along / edge.leagues : 0);
    },
    get arrived() {
      return leg >= route.length - 1;
    },
    get leagues() {
      return ridden;
    },
    get hazard() {
      return hazard;
    },
    ride(leagues, now, cautionNow) {
      let left = leagues;
      while (left > 0 && leg < route.length - 1) {
        const here = route[leg] as number;
        const edge = edgeBetween(here, route[leg + 1] as number);
        const step = Math.min(left, edge.leagues - along);
        // The danger actually met on this stretch, in the weather as it is while it is ridden.
        const hazards = survey(graph, sky.at(now));
        hazard += ((hazards[edge.index] as number) * step) / edge.leagues;
        along += step;
        ridden += step;
        left -= step;
        if (along >= edge.leagues - 1e-9) {
          leg++;
          along = 0;
          // At a town: is the road ahead still the best one?
          const town = route[leg] as number;
          if (town !== to) {
            const afresh = plan(graph, hazards, town, to, cautionNow);
            if (afresh && afresh.towns.join() !== route.slice(leg).join()) {
              turns.push({ time: now, at: town, toward: afresh.towns[1] as number, instead: route[leg + 1] as number });
              route = [...route.slice(0, leg), ...afresh.towns];
            }
          }
        }
      }
    },
    drain() {
      const taken = turns;
      turns = [];
      return taken;
    },
  };
}
