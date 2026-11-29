// The waterworks whole: the simulated station wired to the controller that
// runs its ladder program, with the operator's panel between them. One step
// is one scan of the controller and the quarter second of plant time that
// goes with it: the instruments are read, the rungs are solved, and the
// outputs reach the plant at the start of the next step, as they would
// through real wiring.

import { createController, type Controller } from './ladder';
import { LOGGED, PROGRAM } from './program';
import { createStation, type Station, type Trouble } from './station';

/** Seconds of plant time to a scan: a periodic task of 250 ms. */
export const SCAN = 0.25;
/** Scans a pressed button stays down for. */
const PRESS = 3;

export type Selector = 'hand' | 'off' | 'auto';

export interface Change {
  /** Plant time, seconds. */
  time: number;
  scan: number;
  tag: string;
  on: boolean;
}

export interface Waterworks {
  readonly controller: Controller;
  readonly station: Station;
  /** Plant time, seconds. */
  readonly time: number;
  /** One scan. Returns every BOOL that changed in it, inputs and memory alike. */
  step(): Change[];
  /** Scan until something changes (or `limit` scans pass), and return what did. */
  stepToChange(limit?: number): Change[];
  selector(pump: 0 | 1): Selector;
  setSelector(pump: 0 | 1, to: Selector): void;
  /** Press and release the acknowledge or the reset button. */
  press(button: 'ack' | 'reset'): void;
  setTrouble(trouble: Trouble, on: boolean): void;
  /** Take the events logged since this was last called: changes of the tags in `LOGGED`, oldest first. */
  drain(): Change[];
}

export function createWaterworks(seed = 1): Waterworks {
  const controller = createController(PROGRAM);
  const station = createStation(seed);
  const boolNames = PROGRAM.tags.filter((tag) => tag.type === 'BOOL').map((tag) => tag.name);
  const selectors: [Selector, Selector] = ['auto', 'auto'];
  const held = { ack: 0, reset: 0 };
  let time = 0;
  let before = controller.bits();
  let logged: Change[] = [];

  const step = (): Change[] => {
    time += SCAN;
    const signals = station.step({ pump1: controller.bit('P101_RUN'), pump2: controller.bit('P102_RUN'), rake: controller.bit('M201_RUN') }, SCAN);
    controller.scan(
      {
        ...signals,
        P101_AUTO: selectors[0] === 'auto',
        P101_HAND: selectors[0] === 'hand',
        P102_AUTO: selectors[1] === 'auto',
        P102_HAND: selectors[1] === 'hand',
        ACK_PB: held.ack > 0,
        RESET_PB: held.reset > 0,
      },
      SCAN,
    );
    if (held.ack > 0) held.ack--;
    if (held.reset > 0) held.reset--;

    const after = controller.bits();
    const changes: Change[] = [];
    if (after !== before) {
      for (let i = 0; i < after.length; i++) {
        if (after[i] === before[i]) continue;
        const change = { time, scan: controller.scans, tag: boolNames[i] as string, on: after[i] === '1' };
        changes.push(change);
        if (change.tag in LOGGED) logged.push(change);
      }
      before = after;
    }
    return changes;
  };

  return {
    controller,
    station,
    get time() {
      return time;
    },
    step,
    stepToChange(limit = 20000) {
      for (let i = 0; i < limit; i++) {
        const changes = step();
        if (changes.length > 0) return changes;
      }
      return [];
    },
    selector: (pump) => selectors[pump],
    setSelector(pump, to) {
      selectors[pump] = to;
    },
    press(button) {
      held[button] = PRESS;
    },
    setTrouble: (trouble, on) => station.setTrouble(trouble, on),
    drain() {
      const taken = logged;
      logged = [];
      return taken;
    },
  };
}
