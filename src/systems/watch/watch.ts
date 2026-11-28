// The Watch: three detectors standing guard over the lift station, each
// looking for a different kind of wrong, and a horn that says which.
//
// - Drift: a statistical baseline. It knows how fast the well usually fills
//   and empties and how high and low it goes, and speaks up when any of those
//   strays far from habit. It cannot tell a storm from an attack.
// - Forest: an Isolation Forest over the plant's state (the level in the
//   well against how hard the pump is working). It speaks up when the plant
//   is somewhere it never goes, such as a well above its start level with
//   the pump idle.
// - Residual: arithmetic. Water is conserved, so the inflow implied by the
//   level's movement and the measured discharge must be something the sewer
//   could deliver. If the readings imply water vanishing or appearing from
//   nowhere, at least one instrument is lying.
//
// The horn follows the Night's Watch: one blast for something unusual but
// consistent, two when the plant has been driven where it never goes, three
// when the instruments contradict one another.

import { mulberry32 } from '../../world/math/rng';
import { growForest, type Forest } from './forest';
import { PLANT, createPlant, type Attack, type Plant, type Reading } from './plant';

export interface Scores {
  /** Each is scaled so that 1 is its own alarm threshold. */
  drift: number;
  forest: number;
  residual: number;
}

export type Blasts = 0 | 1 | 2 | 3;

export interface Sighting {
  reading: Reading;
  scores: Scores;
  /** Which detectors are speaking up at this moment. */
  firing: { drift: boolean; forest: boolean; residual: boolean };
  /**
   * What the horn has said: the gravest alarm raised since the Watch last
   * stood down. An alarm is not taken back because the detectors fall quiet
   * (a replayed signal looks innocent for minutes at a time); someone has to
   * answer it.
   */
  blasts: Blasts;
}

/** Seconds of slope used to judge how fast the level is moving. */
const WINDOW = 12;
/** A detector must stay over its threshold this many seconds before it is believed. */
const PATIENCE = { drift: 10, forest: 8, residual: 6 } as const;
/**
 * The plant's state as the forest sees it: how full the well is, against how
 * hard the pump is working. (Current, pressure and the run signal all say
 * the same thing as the flow; giving the forest four ways of asking whether
 * the pump is on only teaches it to ask about the level less often.)
 */
const featuresOf = (r: Reading): number[] => [r.level, r.flow / PLANT.pumpFlow];

/** Mean and spread of a list. */
function describe(values: number[]): { mean: number; spread: number } {
  const mean = values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / Math.max(1, values.length);
  return { mean, spread: Math.sqrt(variance) };
}

export interface Detectors {
  /** Show the detectors the next reading. */
  see(reading: Reading): Sighting;
  /** Forget any alarm in progress (after the plant has been put right). */
  standDown(): void;
  /** Take back whatever alarm stands, without forgetting what has been seen. */
  forgive(): void;
}

/**
 * Train the three detectors on a stretch of ordinary operation.
 * `training` must be consecutive one-second readings.
 */
export function trainDetectors(training: readonly Reading[], seed = 7): Detectors {
  // ---- What ordinary looks like ---------------------------------------------
  const slopeAt = (history: readonly Reading[], i: number) => ((history[i] as Reading).level - (history[i - WINDOW] as Reading).level) / WINDOW;
  const meanFlow = (history: readonly Reading[], i: number) => {
    let sum = 0;
    for (let j = i - WINDOW + 1; j <= i; j++) sum += (history[j] as Reading).flow;
    return sum / WINDOW;
  };

  const filling: number[] = [];
  const emptying: number[] = [];
  let lowest = Infinity;
  let highest = -Infinity;
  for (let i = WINDOW; i < training.length; i++) {
    const flow = meanFlow(training, i);
    const slope = slopeAt(training, i);
    // Only the settled parts of each phase: not the seconds while the pump is running up or down.
    if (flow < PLANT.pumpFlow * 0.02) filling.push(slope);
    else if (flow > PLANT.pumpFlow * 0.9) emptying.push(slope);
    lowest = Math.min(lowest, (training[i] as Reading).level);
    highest = Math.max(highest, (training[i] as Reading).level);
  }
  const fill = describe(filling);
  const empty = describe(emptying);

  const rng = mulberry32(seed);
  const forest: Forest = growForest(training.map(featuresOf), { rng, trees: 150, sampleSize: 256, margin: 1 });
  // The forest's threshold is set from its own scores on ordinary data: just beyond the most it ever gave.
  const ordinary = training.filter((_, i) => i % 7 === 0).map((reading) => forest.score(featuresOf(reading))).sort((a, b) => a - b);
  const typical = ordinary[Math.floor(ordinary.length / 2)] as number;
  const alarm = (ordinary[ordinary.length - 1] as number) + 0.035;

  // ---- Watching ----------------------------------------------------------------
  const recent: Reading[] = [];
  const over = { drift: 0, forest: 0, residual: 0 };
  let held: Blasts = 0;

  return {
    forgive() {
      held = 0;
      over.drift = over.forest = over.residual = 0;
    },
    standDown() {
      held = 0;
      over.drift = over.forest = over.residual = 0;
      recent.length = 0;
    },
    see(reading) {
      recent.push(reading);
      if (recent.length > WINDOW + 1) recent.shift();
      const scores: Scores = { drift: 0, forest: 0, residual: 0 };

      if (recent.length === WINDOW + 1) {
        const i = recent.length - 1;
        const slope = slopeAt(recent, i);
        const flow = meanFlow(recent, i);

        // Drift: how many spreads from habit, on whichever habits apply at the moment.
        const Z = 4;
        let z = Math.max((reading.level - highest) / 0.02, (lowest - reading.level) / 0.02, 0) / Z;
        if (flow < PLANT.pumpFlow * 0.02) z = Math.max(z, Math.abs(slope - fill.mean) / (fill.spread * Z));
        else if (flow > PLANT.pumpFlow * 0.9) z = Math.max(z, Math.abs(slope - empty.mean) / (empty.spread * Z));
        scores.drift = z;

        // Residual: the inflow the readings imply, against what the sewer can physically carry.
        const implied = PLANT.area * slope + flow;
        const tolerance = 0.012;
        scores.residual = Math.max(-implied, implied - PLANT.maxInflow, 0) / tolerance;
      }

      // Forest: this second's state, scored against ordinary states.
      scores.forest = Math.max(0, (forest.score(featuresOf(reading)) - typical) / (alarm - typical));

      const firing = { drift: false, forest: false, residual: false };
      for (const name of ['drift', 'forest', 'residual'] as const) {
        over[name] = scores[name] >= 1 ? over[name] + 1 : 0;
        firing[name] = over[name] >= PATIENCE[name];
      }

      const now: Blasts = firing.residual ? 3 : firing.forest ? 2 : firing.drift ? 1 : 0;
      if (now > held) held = now;
      return { reading, scores, firing, blasts: held };
    },
  };
}

export interface Watch {
  readonly plant: Plant;
  /** Advance the plant one second and show the detectors what it reports. */
  step(): Sighting;
  /** Let an attacker in, or the weather; null puts the plant right and stands the Watch down. */
  setAttack(attack: Attack | null): void;
  /**
   * True from a stand-down until the well is back between its marks. A plant
   * recovering from an attack is not ordinary, and the detectors would say
   * so; the Watch has been told why, and holds its horn until it is over.
   */
  readonly recovering: boolean;
}

/** How long the detectors watch an untroubled plant before they go on duty, in simulated seconds. */
export const TRAINING = 4 * 3600;

/** A plant, and detectors trained on its own untroubled past. */
export function createWatch(seed = 2026): Watch {
  const plant = createPlant(seed);
  const training: Reading[] = [];
  for (let i = 0; i < TRAINING; i++) training.push(plant.step());
  const detectors = trainDetectors(training, seed + 1);
  // Seen once so the detectors' short memory is full when the visitor arrives.
  for (const reading of training.slice(-WINDOW - 1)) detectors.see(reading);
  /** Seconds the well must stay between its marks before a recovery counts as over. */
  const SETTLED = 45;
  let settling = 0;
  return {
    plant,
    get recovering() {
      return settling > 0;
    },
    step() {
      const sighting = detectors.see(plant.step());
      if (settling === 0) return sighting;
      const between = sighting.reading.level > PLANT.low - 0.03 && sighting.reading.level < PLANT.high + 0.03;
      settling = between ? settling - 1 : SETTLED;
      detectors.forgive();
      return { ...sighting, firing: { drift: false, forest: false, residual: false }, blasts: 0 };
    },
    setAttack(attack) {
      plant.setAttack(attack);
      if (attack === null) {
        detectors.standDown();
        settling = SETTLED;
      }
    },
  };
}
