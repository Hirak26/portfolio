// A duplex sewage lift station, simulated: the plant the ladder program runs.
// Sewage arrives through a bar screen, which catches rags and is raked clean
// by a motor, and falls into a wet well. Two pumps empty the well into a
// shared rising main. The station knows nothing of the program: it is given
// the three outputs wired to it (two pump starters and the rake) and gives
// back what its instruments say.
//
// Deterministic for a given seed.

import { mulberry32 } from '../../world/math/rng';

export const STATION = {
  /** Plan area of the wet well, square metres. */
  area: 6,
  /** Levels, metres above the floor of the well. */
  cutout: 0.5,
  stop: 0.8,
  lead: 2.0,
  lag: 2.6,
  /** The float switch rises here, and drops again a little lower. */
  float: 3.0,
  floatDrops: 2.9,
  /** The well spills at this level. */
  overflow: 3.4,
  /** Typical dry-weather inflow, cubic metres a second, and how many times that a storm brings. */
  inflow: 0.024,
  storm: 3,
  /** What one pump delivers alone; two together lose a little to the shared main. */
  pumpFlow: 0.06,
  shared: 0.015,
  /** Seconds a pump takes to reach speed or to stop, and a contactor takes to close and say so. */
  ramp: 3,
  pickup: 0.5,
  /** The differential level across the bar screen, metres, at which its switch trips. */
  differential: 0.15,
} as const;

/**
 * - `storm`: rain. The inflow triples; one pump cannot keep up.
 * - `trip`: pump 1's starter will not hold in. It is told to run and does not.
 * - `dark`: the level transmitter's signal is lost, and it reads zero.
 * - `rags`: a slug of rags reaches the bar screen, which blinds forty times faster.
 */
export type Trouble = 'storm' | 'trip' | 'dark' | 'rags';

/** What the station's instruments report. */
export interface Signals {
  LT101: number;
  LSHH101: boolean;
  P101_AUX: boolean;
  P102_AUX: boolean;
  LDSH201: boolean;
}

export interface Station {
  /** Advance by `seconds` with these outputs applied, and return what the instruments then say. */
  step(outputs: { pump1: boolean; pump2: boolean; rake: boolean }, seconds: number): Signals;
  /** What is really happening. */
  readonly truth: {
    level: number;
    inflow: number;
    /** What the pumps are delivering, cubic metres a second. */
    out: number;
    /** How fast each pump is turning, 0 to 1. */
    speeds: readonly [number, number];
    /** How blinded the bar screen is, 0 to 1. */
    blind: number;
    raking: boolean;
    spilling: boolean;
    /** Cubic metres pumped and spilled since the start. */
    pumped: number;
    spilled: number;
  };
  has(trouble: Trouble): boolean;
  setTrouble(trouble: Trouble, on: boolean): void;
}

export function createStation(seed = 1): Station {
  const rng = mulberry32(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());

  let t = 0;
  let level = STATION.stop + (STATION.lead - STATION.stop) * 0.55;
  let inflow: number = STATION.inflow;
  let wander = 0;
  let surge = 1;
  const speeds: [number, number] = [0, 0];
  /** Seconds each contactor has been closed. */
  const closed: [number, number] = [0, 0];
  let out = 0;
  let blind = 0;
  let raking = false;
  let float = false;
  let spilling = false;
  let pumped = 0;
  let spilled = 0;
  const troubles = new Set<Trouble>();

  return {
    get truth() {
      return { level, inflow, out, speeds, blind, raking, spilling, pumped, spilled };
    },
    has: (trouble) => troubles.has(trouble),
    setTrouble(trouble, on) {
      if (on) troubles.add(trouble);
      else troubles.delete(trouble);
    },
    step(outputs, seconds) {
      t += seconds;

      // Inflow: an hourly rhythm, a slow wander, and in a storm a surge that builds over twenty seconds.
      wander += (-wander / 120 + gauss() * 0.0003) * seconds;
      surge += ((troubles.has('storm') ? STATION.storm : 1) - surge) * Math.min(1, seconds / 20);
      inflow = Math.max(0, (STATION.inflow * (1 + 0.15 * Math.sin((t / 3600) * Math.PI * 2)) + wander) * surge);

      // The pumps. A contactor closes when told to, unless its starter has tripped.
      const commands = [outputs.pump1, outputs.pump2] as const;
      for (const i of [0, 1] as const) {
        const holds = commands[i] && !(i === 0 && troubles.has('trip'));
        closed[i] = holds ? closed[i] + seconds : 0;
        speeds[i] = Math.min(1, Math.max(0, speeds[i] + ((holds ? 1 : -1) * seconds) / STATION.ramp));
      }
      // No pump moves water it cannot reach.
      const wet = level > 0.16 ? 1 : 0;
      out = (STATION.pumpFlow * (speeds[0] + speeds[1]) - STATION.shared * Math.min(speeds[0], speeds[1])) * wet;

      level += ((inflow - out) * seconds) / STATION.area;
      pumped += out * seconds;
      spilling = level >= STATION.overflow;
      if (spilling) {
        spilled += (level - STATION.overflow) * STATION.area;
        level = STATION.overflow;
      }
      level = Math.max(0.15, level);

      // The float switch, with the slack every float has.
      if (level >= STATION.float) float = true;
      else if (level <= STATION.floatDrops) float = false;

      // The bar screen blinds as sewage passes through it, and the rake clears it.
      raking = outputs.rake;
      blind += (seconds * (inflow / STATION.inflow)) / (troubles.has('rags') ? 45 : 1800);
      if (raking) blind -= seconds / 15;
      blind = Math.min(1, Math.max(0, blind));
      const differential = 0.02 + 0.28 * blind;

      return {
        LT101: troubles.has('dark') ? 0 : Math.max(0, level + gauss() * 0.002),
        LSHH101: float,
        P101_AUX: closed[0] >= STATION.pickup,
        P102_AUX: closed[1] >= STATION.pickup,
        LDSH201: differential >= STATION.differential,
      };
    },
  };
}
