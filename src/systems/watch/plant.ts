// A sewage lift station, simulated: the kind of plant the detectors of the
// Watch stand guard over. Sewage runs into a wet well; when the well is full
// enough a pump starts and empties it into the rising main; when it is low
// enough the pump stops. Four instruments report to the control room: the
// level in the well, the flow in the discharge pipe, the pressure there, and
// the pump motor's current, along with whether the pump is running.
//
// The simulation is deterministic for a given seed and advances one second
// at a time. An attacker can be let in three ways (see `Attack`).

import { mulberry32 } from '../../world/math/rng';

/** What the control room is told, once a second. This is all a detector ever sees. */
export interface Reading {
  /** Seconds since the simulation began. */
  t: number;
  /** Level in the wet well, metres. */
  level: number;
  /** Flow in the discharge pipe, cubic metres a second. */
  flow: number;
  /** Discharge pressure, bar. */
  pressure: number;
  /** Pump motor current, amperes. */
  current: number;
  /** Whether the pump is reported running. */
  run: 0 | 1;
}

/**
 * - `storm`: nothing hostile. Rain doubles the inflow, and the station works
 *   harder than usual but exactly as designed.
 * - `forced-off`: someone on the network writes the pump's output off and
 *   holds it there. The instruments keep telling the truth.
 * - `replay`: the pump is held off as before, and the level signal is
 *   replaced with a recording of an ordinary hour, so the control room
 *   watches a healthy well while the real one fills.
 */
export type Attack = 'storm' | 'forced-off' | 'replay';

export const PLANT = {
  /** Plan area of the wet well, square metres. */
  area: 6,
  /** The pump stops when the level falls to this, and starts when it rises to `high`. Metres. */
  low: 1.0,
  high: 2.2,
  /** The well spills at this level. */
  overflow: 3.2,
  /** What the pump delivers at full speed, cubic metres a second. */
  pumpFlow: 0.075,
  /** Typical dry-weather inflow, and the most the inlet sewer can carry. */
  inflow: 0.028,
  maxInflow: 0.09,
  /** Full-load motor current, amperes. */
  fullCurrent: 38.5,
  /** Seconds the pump takes to reach full speed, or to stop. */
  ramp: 8,
} as const;

export interface Plant {
  /** Advance one second and return what the instruments report. */
  step(): Reading;
  /** What is really happening, which the control room cannot see. */
  readonly truth: { level: number; inflow: number; spilling: boolean };
  readonly attack: Attack | null;
  /** Let an attacker in (or, for `storm`, the weather), or with null put everything right. */
  setAttack(attack: Attack | null): void;
}

export function createPlant(seed = 1): Plant {
  const rng = mulberry32(seed);
  // Normally distributed noise, by Box and Muller's method.
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());

  let t = 0;
  let level = PLANT.low + (PLANT.high - PLANT.low) * 0.3;
  let speed = 0;
  let command: 0 | 1 = 0;
  // Slow wander in the inflow, on top of its daily rhythm.
  let wander = 0;
  let surge = 1;
  let inflow = PLANT.inflow as number;
  let spilling = false;
  let attack: Attack | null = null;

  // The last half hour of level readings, for an attacker to record.
  const TAPE = 1800;
  const recent = new Float32Array(TAPE);
  let written = 0;
  let replaying: { tape: Float32Array; at: number } | null = null;

  return {
    get truth() {
      return { level, inflow, spilling };
    },
    get attack() {
      return attack;
    },
    setAttack(next) {
      attack = next;
      replaying = null;
      if (next !== 'replay') return;
      // Cut a loop out of the recording that begins and ends at the level
      // showing now, so the forgery joins on without a jump: back from the
      // present to the last moment, at least one pump cycle ago, when the
      // well stood at this level and was moving the same way.
      const have = Math.min(written, TAPE);
      const read = (ago: number) => recent[(((written - 1 - ago) % TAPE) + TAPE) % TAPE] as number;
      const now = read(0);
      const rising = read(0) >= read(5);
      let length = Math.min(have - 6, 600);
      for (let ago = 240; ago < have - 6; ago++) {
        if (Math.abs(read(ago) - now) < 0.006 && read(ago) >= read(ago + 5) === rising) {
          length = ago;
          break;
        }
      }
      const tape = new Float32Array(Math.max(1, length));
      for (let i = 0; i < tape.length; i++) tape[i] = read(tape.length - i);
      replaying = { tape, at: 0 };
    },
    step() {
      t += 1;

      // Inflow: a daily rhythm, a slow wander, and (in a storm) a surge that builds over half a minute.
      wander += (-wander / 90 + gauss() * 0.00035) * 1;
      surge += ((attack === 'storm' ? 2.05 : 1) - surge) / 30;
      inflow = Math.max(0, (PLANT.inflow * (1 + 0.18 * Math.sin((t / 5400) * Math.PI * 2)) + wander) * surge);

      // What the level transmitter is sending: the truth, or the forgery.
      let seen = level + gauss() * 0.004;
      if (replaying) {
        seen = (replaying.tape[replaying.at] as number) + gauss() * 0.0015;
        replaying.at = (replaying.at + 1) % replaying.tape.length;
      }
      recent[written % TAPE] = seen;
      written++;

      // The controller: start high, stop low. It believes its transmitter.
      if (seen >= PLANT.high) command = 1;
      else if (seen <= PLANT.low) command = 0;
      // An attacker holding the output off overrides whatever the controller asks for.
      const held = attack === 'forced-off' || attack === 'replay';
      const running = command === 1 && !held;

      speed = Math.min(1, Math.max(0, speed + (running ? 1 : -1) / PLANT.ramp));
      const out = PLANT.pumpFlow * speed * (0.93 + 0.07 * (level / PLANT.high));
      level += (inflow - out) / PLANT.area;
      spilling = level >= PLANT.overflow;
      level = Math.min(PLANT.overflow, Math.max(0.2, level));

      return {
        t,
        level: seen,
        flow: Math.max(0, out + gauss() * 0.0007 * (speed > 0 ? 1 : 0.3)),
        pressure: 0.3 + 1.7 * speed * speed + gauss() * 0.012,
        current: Math.max(0, (speed > 0.02 ? 2.5 : 0) + (PLANT.fullCurrent - 2.5) * speed ** 2.2 + gauss() * 0.35 * (speed > 0 ? 1 : 0.2)),
        run: running ? 1 : 0,
      };
    },
  };
}
