// What the guide is saying at a given moment, and where the tour goes next.
// Everything here is plain arithmetic on the script and on the times the
// voice was rendered to, so it can be tested without a browser.

import { narration, type Passage, type PassageId } from '../content/narration';
import { realm } from '../content/realm';
import type { PlaceId } from '../content/types';
import rendered from '../content/narration.timing.json';

/** One passage as the voice renders it. */
export interface PassageTiming {
  /** The audio file, relative to the site's root. */
  src: string;
  /** Fingerprint of the script it was rendered from. */
  script: string;
  /** Length of the audio in seconds. */
  duration: number;
  /** For each line of the passage, when it begins and ends, in seconds from the start. */
  lines: [start: number, end: number][];
}

const timings = rendered.passages as unknown as Partial<Record<PassageId, PassageTiming>>;
const passages = new Map<PassageId, Passage>(narration.map((passage) => [passage.id, passage]));

export const passageOf = (id: PassageId): Passage | undefined => passages.get(id);
export const timingOf = (id: PassageId): PassageTiming | undefined => timings[id];

/** A caption stays up this long after its line ends, unless the next line takes its place first. */
const LINGER = 0.7;

/**
 * Which line's caption should be showing `time` seconds into a passage, or −1
 * for none. A caption appears as its line begins and stays through the breath
 * after it, so that lines spoken back to back hand over without a flicker.
 */
export function lineAt(lines: readonly (readonly [number, number])[], time: number): number {
  for (let i = lines.length - 1; i >= 0; i--) {
    const [start, end] = lines[i] as readonly [number, number];
    if (time >= start) return time < end + LINGER ? i : -1;
  }
  return -1;
}

/** The places the tour visits, in order. */
export const STOPS: readonly PlaceId[] = realm.map((place) => place.id);

/** The stop after a given one; the first stop from nowhere; null after the last. */
export function nextStop(from: PlaceId | null): PlaceId | null {
  if (!from) return STOPS[0] ?? null;
  return STOPS[STOPS.indexOf(from) + 1] ?? null;
}

/** Seconds the tour waits at a place after the camera sets off, before the guide begins: it speaks as the picture arrives. */
export const ARRIVAL = 1.15;
/** Seconds of quiet at a place after the guide has finished with it. */
export const PAUSE = 1.5;

/** Roughly how long the whole tour runs, in minutes, for telling a visitor before they start. */
export function tourMinutes(): number {
  let seconds = (timingOf('opening')?.duration ?? 0) + (timingOf('farewell')?.duration ?? 0);
  for (const stop of STOPS) seconds += (timingOf(stop)?.duration ?? 0) + ARRIVAL + PAUSE;
  return Math.max(1, Math.round(seconds / 60));
}
