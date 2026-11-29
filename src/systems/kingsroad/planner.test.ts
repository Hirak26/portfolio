import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../world/math/rng';
import {
  LEAGUES,
  MOST_CAUTION,
  ROADS,
  TOWNS,
  asTheRavenFlies,
  buildGraph,
  cautionFor,
  choices,
  createJourney,
  createSky,
  dangerAt,
  plan,
  survey,
  unharmed,
  type Graph,
  type Peril,
  type Plan,
  type Weather,
} from './planner';

const graph = buildGraph();
const town = (id: string) => graph.indexOf(id);
const names = (route: Plan | null) => (route ? route.towns.map((i) => (graph.towns[i] as (typeof TOWNS)[number]).id) : []);
const fair: Weather = { storms: [], troubles: [] };
const over = (at: [number, number], radius = 1.5, rate = 0.006): Weather => ({ storms: [{ at, radius, rate }], troubles: [] });

/** Weather with a few storms thrown down anywhere, for trying the search against. */
function anyWeather(seed: number): Weather {
  const rng = mulberry32(seed);
  const storms: Peril[] = Array.from({ length: 4 }, () => ({ at: [(rng() - 0.5) * 11, (rng() - 0.5) * 20] as const, radius: 0.8 + rng() * 2, rate: rng() * 0.01 }));
  return { storms, troubles: [] };
}

/** The least cost between two towns by Bellman and Ford's method: slow, simple, and nothing like the planner's own. */
function leastCost(g: Graph, hazards: Float64Array, from: number, caution: number): number[] {
  const cost = g.towns.map(() => Infinity);
  cost[from] = 0;
  for (let round = 0; round < g.towns.length; round++) {
    for (const edge of g.edges) {
      const weight = edge.leagues + caution * (hazards[edge.index] as number);
      if ((cost[edge.a] as number) + weight < (cost[edge.b] as number)) cost[edge.b] = (cost[edge.a] as number) + weight;
      if ((cost[edge.b] as number) + weight < (cost[edge.a] as number)) cost[edge.a] = (cost[edge.b] as number) + weight;
    }
  }
  return cost;
}

describe('the realm as a graph', () => {
  it('joins every road to two different towns, and no two towns twice', () => {
    const seen = new Set<string>();
    for (const road of ROADS) {
      expect(road.a).not.toBe(road.b);
      const key = [road.a, road.b].sort().join(' ');
      expect(seen.has(key), key).toBe(false);
      seen.add(key);
    }
    expect(() => buildGraph(TOWNS, [{ a: 'winterfell', b: 'asshai', way: 'road' }])).toThrow(/asshai/);
  });

  it('can be crossed from any town to any other', () => {
    const hazards = survey(graph, fair);
    for (let to = 0; to < graph.towns.length; to++) expect(plan(graph, hazards, town('kings-landing'), to, 0), (graph.towns[to] as (typeof TOWNS)[number]).name).not.toBeNull();
  });

  it('makes the Kingsroad from Winterfell to King’s Landing about five hundred leagues', () => {
    const route = plan(graph, survey(graph, fair), town('winterfell'), town('kings-landing'), 0);
    expect(names(route)).toEqual(['winterfell', 'moat-cailin', 'crossroads', 'harrenhal', 'kings-landing']);
    expect(route?.leagues).toBeGreaterThan(450);
    expect(route?.leagues).toBeLessThan(560);
  });

  it('never makes a road shorter than the raven’s flight between its ends', () => {
    for (const edge of graph.edges) expect(edge.leagues).toBeGreaterThanOrEqual(asTheRavenFlies(graph, edge.a, edge.b) - 1e-9);
  });
});

describe('danger', () => {
  it('is slight everywhere in fair weather, and a little more in the passes and at sea', () => {
    const hazards = survey(graph, fair);
    for (const edge of graph.edges) {
      expect(hazards[edge.index]).toBeGreaterThan(0);
      expect(unharmed(hazards[edge.index] as number)).toBeGreaterThan(0.93);
    }
    const perLeague = (way: string) => {
      const edge = graph.edges.find((candidate) => candidate.road.way === way) as (typeof graph.edges)[number];
      return (hazards[edge.index] as number) / edge.leagues;
    };
    expect(perLeague('pass')).toBeGreaterThan(perLeague('sea'));
    expect(perLeague('sea')).toBeGreaterThan(perLeague('road'));
  });

  it('falls on the roads a storm lies over, and not on those far from it', () => {
    const calm = survey(graph, fair);
    const stormy = survey(graph, over([0.9, -1.05]));
    const edge = (a: string, b: string) => (graph.edges.find((candidate) => [candidate.road.a, candidate.road.b].sort().join() === [a, b].sort().join()) as (typeof graph.edges)[number]).index;
    expect(stormy[edge('crossroads', 'harrenhal')]).toBeGreaterThan((calm[edge('crossroads', 'harrenhal')] as number) * 20);
    expect(stormy[edge('yronwood', 'sunspear')]).toBeCloseTo(calm[edge('yronwood', 'sunspear')] as number, 6);
  });

  it('keeps a gale to the ships and a war to the roads', () => {
    const sky = createSky(1, 0);
    sky.set('gale', true);
    expect(dangerAt(sky.at(0), 4.3, 0.6, 'sea')).toBeGreaterThan(0.005);
    expect(dangerAt(sky.at(0), 4.3, 0.6, 'road')).toBe(0);
    sky.set('gale', false);
    sky.set('war', true);
    expect(dangerAt(sky.at(0), 0.9, -1.05, 'road')).toBeGreaterThan(0.004);
    expect(dangerAt(sky.at(0), 0.9, -1.05, 'sea')).toBe(0);
    // A war has an edge: inside it or out of it.
    expect(dangerAt(sky.at(0), 1.5, 2.3, 'road')).toBe(0);
  });

  it('adds up along a road as the chance of coming through multiplies', () => {
    expect(unharmed(0)).toBe(1);
    expect(unharmed(0.3 + 0.5)).toBeCloseTo(unharmed(0.3) * unharmed(0.5), 12);
  });
});

describe('the search', () => {
  const weathers = [fair, over([0.9, -1.05]), anyWeather(3), anyWeather(8), anyWeather(21)];
  const cautions = [0, 40, 600, MOST_CAUTION];

  it('finds the least cost there is, checked against a different method altogether', () => {
    for (const weather of weathers) {
      const hazards = survey(graph, weather);
      for (const caution of cautions) {
        for (const from of [town('winterfell'), town('sunspear'), town('pyke'), town('braavos')]) {
          const truth = leastCost(graph, hazards, from, caution);
          for (let to = 0; to < graph.towns.length; to++) {
            expect((plan(graph, hazards, from, to, caution) as Plan).cost).toBeCloseTo(truth[to] as number, 6);
          }
        }
      }
    }
  });

  it('finds the same cost guided or not, and settles fewer towns guided', () => {
    let guided = 0;
    let unguided = 0;
    for (const weather of weathers) {
      const hazards = survey(graph, weather);
      for (let from = 0; from < graph.towns.length; from++) {
        for (let to = 0; to < graph.towns.length; to++) {
          const a = plan(graph, hazards, from, to, 300) as Plan;
          const b = plan(graph, hazards, from, to, 300, false) as Plan;
          expect(a.cost).toBeCloseTo(b.cost, 6);
          expect(a.settled.length).toBeLessThanOrEqual(b.settled.length);
          guided += a.settled.length;
          unguided += b.settled.length;
        }
      }
    }
    // Not by a hair: by a good third.
    expect(guided).toBeLessThan(unguided * 0.67);
  });

  it('returns a route that hangs together, and whose sums are what it says', () => {
    const hazards = survey(graph, anyWeather(5));
    const route = plan(graph, hazards, town('oldtown'), town('castle-black'), 250) as Plan;
    expect(route.towns[0]).toBe(town('oldtown'));
    expect(route.towns.at(-1)).toBe(town('castle-black'));
    expect(route.edges).toHaveLength(route.towns.length - 1);
    let leagues = 0;
    let hazard = 0;
    route.edges.forEach((index, i) => {
      const edge = graph.edges[index] as (typeof graph.edges)[number];
      expect([edge.a, edge.b].sort()).toEqual([route.towns[i], route.towns[i + 1]].sort());
      leagues += edge.leagues;
      hazard += hazards[index] as number;
    });
    expect(route.leagues).toBeCloseTo(leagues, 9);
    expect(route.hazard).toBeCloseTo(hazard, 9);
    expect(route.cost).toBeCloseTo(leagues + 250 * hazard, 9);
    expect(new Set(route.towns).size).toBe(route.towns.length);
  });

  it('costs the same there as back', () => {
    const hazards = survey(graph, anyWeather(13));
    const there = plan(graph, hazards, town('casterly-rock'), town('the-eyrie'), 500) as Plan;
    const back = plan(graph, hazards, town('the-eyrie'), town('casterly-rock'), 500) as Plan;
    expect(there.cost).toBeCloseTo(back.cost, 9);
  });

  it('goes nowhere to get where it already is, and says so when there is no way', () => {
    const hazards = survey(graph, fair);
    expect(plan(graph, hazards, town('riverrun'), town('riverrun'), 100)).toMatchObject({ towns: [town('riverrun')], edges: [], leagues: 0 });
    const cut = buildGraph(TOWNS, ROADS.filter((road) => road.a !== 'pyke' && road.b !== 'pyke'));
    expect(plan(cut, survey(cut, fair), cut.indexOf('winterfell'), cut.indexOf('pyke'), 0)).toBeNull();
  });

  it('never lets its guide overstate what is left', () => {
    const hazards = survey(graph, fair);
    for (let to = 0; to < graph.towns.length; to += 3) {
      for (let from = 0; from < graph.towns.length; from++) {
        expect(asTheRavenFlies(graph, from, to)).toBeLessThanOrEqual((plan(graph, hazards, from, to, 0) as Plan).leagues + 1e-9);
      }
    }
    expect(asTheRavenFlies(graph, town('winterfell'), town('castle-black'))).toBeCloseTo(Math.hypot(1.2, 2.7) * LEAGUES, 6);
  });
});

describe('the choice of roads', () => {
  it('takes the shortest road at no caution and a safer, longer one as caution grows', () => {
    for (const weather of [over([0.9, -1.05]), anyWeather(3), anyWeather(8)]) {
      const hazards = survey(graph, weather);
      for (const [from, to] of [
        ['winterfell', 'kings-landing'],
        ['oldtown', 'white-harbor'],
        ['casterly-rock', 'gulltown'],
      ] as const) {
        const roads = choices(graph, hazards, town(from), town(to));
        expect(roads.length).toBeGreaterThanOrEqual(1);
        expect(roads[0]?.leagues).toBeCloseTo((plan(graph, hazards, town(from), town(to), 0) as Plan).leagues, 9);
        for (let i = 1; i < roads.length; i++) {
          expect(roads[i]?.leagues).toBeGreaterThan((roads[i - 1] as Plan).leagues);
          expect(roads[i]?.hazard).toBeLessThan((roads[i - 1] as Plan).hazard);
        }
      }
    }
  });

  it('finds different roads to the same castle when a storm sits on the Kingsroad', () => {
    const hazards = survey(graph, over([0.9, -1.05], 1.6, 0.008));
    const roads = choices(graph, hazards, town('kings-landing'), town('winterfell'));
    expect(roads.length).toBeGreaterThanOrEqual(2);
    // The fast road goes straight through the storm; the safe one keeps clear of the crossroads.
    expect(names(roads[0] as Plan)).toContain('crossroads');
    expect(names(roads.at(-1) as Plan)).not.toContain('crossroads');
    expect(unharmed((roads.at(-1) as Plan).hazard)).toBeGreaterThan(unharmed((roads[0] as Plan).hazard) + 0.2);
  });

  it('takes ship round a war in the Riverlands', () => {
    const sky = createSky(1, 0);
    sky.set('war', true);
    const hazards = survey(graph, sky.at(0));
    const fast = plan(graph, hazards, town('kings-landing'), town('winterfell'), 0) as Plan;
    const safe = plan(graph, hazards, town('kings-landing'), town('winterfell'), MOST_CAUTION) as Plan;
    expect(names(fast)).toContain('harrenhal');
    expect(names(safe)).toEqual(['kings-landing', 'dragonstone', 'gulltown', 'white-harbor', 'winterfell']);
  });

  it('maps a caution setting from nothing up to its most', () => {
    expect(cautionFor(0)).toBe(0);
    expect(cautionFor(1)).toBeCloseTo(MOST_CAUTION, 6);
    expect(cautionFor(0.5)).toBeGreaterThan(cautionFor(0.25));
  });
});

describe('the sky', () => {
  it('holds the same weather at the same time, every time', () => {
    expect(createSky(4).at(31.5)).toEqual(createSky(4).at(31.5));
    expect(createSky(4).at(31.5)).not.toEqual(createSky(5).at(31.5));
  });

  it('moves its storms from the sunset sea to the narrow sea, and brings them round again', () => {
    const sky = createSky(2);
    const [first] = sky.at(0).storms;
    const [later] = sky.at(10).storms;
    expect((later as Peril).at[0]).not.toBeCloseTo((first as Peril).at[0], 1);
    // Out over the sea at either end of its track it has blown itself out.
    let weakest = Infinity;
    let strongest = 0;
    for (let time = 0; time < 200; time += 0.5) {
      const storm = sky.at(time).storms[0] as Peril;
      expect(Math.abs(storm.at[0])).toBeLessThanOrEqual(11);
      weakest = Math.min(weakest, storm.rate);
      strongest = Math.max(strongest, storm.rate);
    }
    expect(weakest).toBeLessThan(strongest * 0.2);
  });

  it('keeps the troubles it is given until they are called off', () => {
    const sky = createSky(1);
    expect(sky.at(0).troubles).toHaveLength(0);
    sky.set('winter', true);
    sky.set('war', true);
    expect(sky.has('winter')).toBe(true);
    expect(sky.at(0).troubles.length).toBeGreaterThanOrEqual(2);
    sky.set('winter', false);
    sky.set('war', false);
    expect(sky.at(50).troubles).toHaveLength(0);
  });
});

describe('a journey', () => {
  it('rides the road it planned when nothing changes, and arrives', () => {
    const sky = createSky(1, 0);
    const journey = createJourney(graph, sky, town('storms-end'), town('winterfell'), 0, 300);
    const planned = plan(graph, survey(graph, sky.at(0)), town('storms-end'), town('winterfell'), 300) as Plan;
    for (let time = 0; !journey.arrived && time < 400; time += 0.1) journey.ride(4, time, 300);
    expect(journey.arrived).toBe(true);
    expect(journey.route).toEqual(planned.towns);
    expect(journey.leagues).toBeCloseTo(planned.leagues, 6);
    expect(journey.hazard).toBeCloseTo(planned.hazard, 6);
    expect(journey.drain()).toEqual([]);
  });

  it('counts its progress town by town', () => {
    const journey = createJourney(graph, createSky(1, 0), town('kings-landing'), town('harrenhal'), 0, 0);
    expect(journey.progress).toBe(0);
    const edge = graph.edges.find((candidate) => candidate.road.a === 'harrenhal' && candidate.road.b === 'kings-landing') as (typeof graph.edges)[number];
    journey.ride(edge.leagues / 4, 0, 0);
    expect(journey.progress).toBeCloseTo(0.25, 9);
    journey.ride(edge.leagues, 1, 0);
    expect(journey.progress).toBe(1);
    expect(journey.arrived).toBe(true);
    expect(journey.leagues).toBeCloseTo(edge.leagues, 9);
  });

  it('turns aside at the next town when war breaks out on the road ahead', () => {
    const sky = createSky(1, 0);
    const caution = MOST_CAUTION;
    const journey = createJourney(graph, sky, town('storms-end'), town('winterfell'), 0, caution);
    expect(journey.route[2]).toBe(town('harrenhal'));
    journey.ride(30, 0, caution);
    sky.set('war', true);
    for (let time = 0.1; !journey.arrived && time < 600; time += 0.1) journey.ride(4, time, caution);
    expect(journey.arrived).toBe(true);
    const turns = journey.drain();
    expect(turns).toHaveLength(1);
    expect(turns[0]).toMatchObject({ at: town('kings-landing'), toward: town('dragonstone'), instead: town('harrenhal') });
    // What lay behind it is kept; what lay ahead is new.
    expect(journey.route.slice(0, 2)).toEqual([town('storms-end'), town('kings-landing')]);
    expect(journey.route).not.toContain(town('harrenhal'));
    expect(journey.route.at(-1)).toBe(town('winterfell'));
  });

  it('always arrives, whatever the weather does on the way', () => {
    for (const seed of [1, 2, 3, 4]) {
      const sky = createSky(seed, 3);
      const journey = createJourney(graph, sky, town('sunspear'), town('castle-black'), 0, 800);
      for (let time = 0; !journey.arrived && time < 900; time += 0.1) {
        if (Math.abs(time - 12) < 0.05) sky.set('winter', true);
        journey.ride(4, time, 800);
      }
      expect(journey.arrived, `seed ${seed}`).toBe(true);
      expect(journey.route.at(-1)).toBe(town('castle-black'));
      expect(new Set(journey.route).size, `seed ${seed}: never the same town twice`).toBe(journey.route.length);
    }
  });
});
