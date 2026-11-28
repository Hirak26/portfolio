// The guide's voice. Plays one passage at a time, either aloud or in
// silence, and in both cases reports which line is current, so that captions
// are the same thing as the speech rather than a second thing kept in step.
//
// Aloud, the audio element is the clock. In silence, a stopwatch runs at the
// pace the voice would have spoken. Switching between the two mid-sentence
// carries the position across.

import type { PassageId } from '../content/narration';
import { lineAt, timingOf, type PassageTiming } from './captions';

export interface NarratorEvents {
  /** Which passage is in hand has changed: one has been taken up, or the last has ended or been cut short (null). */
  onPassage?(passage: PassageId | null): void;
  /** A passage has actually begun: the first sound has been made, or the silent stopwatch is running. */
  onStart?(passage: PassageId): void;
  /** The current line has changed. Null in the gaps between lines and when nothing is being said. */
  onLine?(passage: PassageId, line: number | null): void;
  /** A passage has been said through to its end. Not called when it is cut short. */
  onEnd?(passage: PassageId): void;
  /** The browser would not play sound. The passage carries on in silence. */
  onBlocked?(): void;
}

export interface Narrator {
  /** The passage being said (or paused part-way), if any. */
  readonly passage: PassageId | null;
  readonly paused: boolean;
  /**
   * Call from inside a click or key handler before the first `play`. Browsers
   * only let a page make sound in answer to a gesture, and some only if the
   * audio element itself was started during one.
   */
  unlock(): void;
  /** Say a passage from its beginning, cutting short whatever was being said. */
  play(passage: PassageId): void;
  /** Fall silent at once. */
  stop(): void;
  pause(): void;
  resume(): void;
  /** Aloud (true) or in silence (false), from this moment, mid-sentence included. */
  setVoiced(voiced: boolean): void;
  /** Start fetching a passage's audio, so that it can begin without a wait. */
  prepare(passage: PassageId): void;
  dispose(): void;
}

/** A twentieth of a second of silence, as a WAV file in a data: URL, for `unlock`. */
function silence(): string {
  const samples = 400;
  const bytes = new Uint8Array(44 + samples).fill(128);
  const view = new DataView(bytes.buffer);
  const tag = (at: number, text: string) => [...text].forEach((ch, i) => view.setUint8(at + i, ch.charCodeAt(0)));
  tag(0, 'RIFF');
  view.setUint32(4, 36 + samples, true);
  tag(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, 8000, true);
  view.setUint32(28, 8000, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  tag(36, 'data');
  view.setUint32(40, samples, true);
  return `data:audio/wav;base64,${btoa(String.fromCharCode(...bytes))}`;
}

export function createNarrator(
  events: NarratorEvents,
  /** `rate` hurries the silent stopwatch along, for walking a whole tour quickly when checking it. */
  options: { voiced: boolean; base: string; rate?: number },
): Narrator {
  const audio = new Audio();
  audio.preload = 'auto';
  // A second element whose only job is to pull the next passage into the browser's cache.
  const warm = new Audio();
  warm.preload = 'auto';
  warm.muted = true;

  let voiced = options.voiced;
  let current: {
    id: PassageId;
    timing: PassageTiming;
    line: number | null;
    /** Playback has been set going (the audio element has agreed to play, or the stopwatch is running). */
    started: boolean;
    /** `onStart` has been reported: the first sound has actually been made. */
    announced: boolean;
    /** When playing was asked for, on the stopwatch. */
    asked: number;
    /** Whether this passage is running off the audio element (true) or the stopwatch. */
    sounding: boolean;
    /** Stopwatch: the moment on the page's clock that counts as the passage's start. */
    zero: number;
    pausedAt: number | null;
  } | null = null;
  // Every play() gets a number; a late answer from an earlier one is ignored.
  let turn = 0;
  let raf = 0;

  const rate = options.rate ?? 1;
  // The stopwatch's seconds: the page's, or (hurried) several to each of the page's.
  const now = () => (performance.now() / 1000) * rate;
  const url = (timing: PassageTiming) => options.base + timing.src;

  const position = () => {
    if (!current) return 0;
    if (current.pausedAt !== null) return current.pausedAt;
    return current.sounding ? audio.currentTime : now() - current.zero;
  };

  const watch = () => {
    raf = 0;
    if (!current || !current.started) return;
    const at = position();
    if (!current.announced) {
      // An audio element agrees to play a moment before any sound comes out
      // (a second, on some output devices). The passage has not begun until
      // its clock moves; anything started on that signal, such as the
      // opening's picture, would otherwise run ahead of the voice.
      const waiting = current.sounding && current.pausedAt === null && at < 0.01 && now() - current.asked < 3 * rate;
      if (waiting) {
        raf = requestAnimationFrame(watch);
        return;
      }
      current.announced = true;
      events.onStart?.(current.id);
    }
    const index = lineAt(current.timing.lines, at);
    const line = index < 0 ? null : index;
    if (line !== current.line) {
      current.line = line;
      events.onLine?.(current.id, line);
    }
    if (current.pausedAt === null && (at >= current.timing.duration || (current.sounding && audio.ended))) {
      const { id } = current;
      const wasShowing = current.line !== null;
      current = null;
      if (wasShowing) events.onLine?.(id, null);
      events.onPassage?.(null);
      events.onEnd?.(id);
      return;
    }
    raf = requestAnimationFrame(watch);
  };

  const begun = (mine: number) => {
    if (mine !== turn || !current || current.started) return;
    current.started = true;
    if (!raf) raf = requestAnimationFrame(watch);
  };

  /** Carry on from `at` on the stopwatch: sound was refused, failed to load, or was switched off. */
  const silently = (at: number) => {
    if (!current) return;
    current.sounding = false;
    current.zero = now() - at;
  };

  /** Start (or restart) the audio element at `at` for the current passage. */
  const aloud = (at: number, mine: number) => {
    if (!current) return;
    current.sounding = true;
    if (!audio.src.endsWith(current.timing.src)) audio.src = url(current.timing);
    audio.currentTime = at;
    audio.play().then(
      () => begun(mine),
      (error: unknown) => {
        if (mine !== turn || !current) return;
        // Refused for want of a gesture, or the file could not be had: the words still get said, on screen.
        if ((error as { name?: string } | null)?.name === 'NotAllowedError') events.onBlocked?.();
        silently(current.pausedAt ?? at);
        begun(mine);
      },
    );
  };

  const stop = () => {
    turn++;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (!current) return;
    const { id, line, sounding } = current;
    current = null;
    if (sounding) audio.pause();
    if (line !== null) events.onLine?.(id, null);
    events.onPassage?.(null);
  };

  return {
    get passage() {
      return current?.id ?? null;
    },
    get paused() {
      return current?.pausedAt != null;
    },
    unlock() {
      if (current) return;
      audio.src = silence();
      audio.play().catch(() => undefined);
    },
    play(id) {
      stop();
      const timing = timingOf(id);
      if (!timing) {
        // Nothing was rendered for this passage: treat it as said, so that a tour is never stuck on it.
        queueMicrotask(() => events.onEnd?.(id));
        return;
      }
      const mine = ++turn;
      current = { id, timing, line: null, started: false, announced: false, asked: now(), sounding: false, zero: now(), pausedAt: null };
      events.onPassage?.(id);
      if (voiced) aloud(0, mine);
      else queueMicrotask(() => begun(mine));
    },
    stop,
    pause() {
      if (!current || current.pausedAt !== null) return;
      current.pausedAt = position();
      if (current.sounding) audio.pause();
    },
    resume() {
      if (!current || current.pausedAt === null) return;
      const at = current.pausedAt;
      current.pausedAt = null;
      if (current.sounding) aloud(at, turn);
      else current.zero = now() - at;
      if (!raf && current.started) raf = requestAnimationFrame(watch);
    },
    setVoiced(next) {
      if (next === voiced) return;
      voiced = next;
      if (!current) return;
      const at = position();
      if (!next) {
        if (current.sounding) audio.pause();
        silently(at);
      } else if (current.pausedAt === null) {
        aloud(at, turn);
      } else {
        // Paused: it will pick up aloud when resumed.
        current.sounding = true;
        audio.src = url(current.timing);
        audio.currentTime = at;
      }
    },
    prepare(id) {
      const timing = timingOf(id);
      if (!timing || !voiced) return;
      warm.src = url(timing);
      warm.load();
    },
    dispose() {
      stop();
      audio.removeAttribute('src');
      warm.removeAttribute('src');
    },
  };
}
