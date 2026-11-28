import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PassageId } from '../content/narration';
import { timingOf } from './captions';
import { createNarrator } from './narrator';

// A stand-in for the browser's audio element. Playing, it keeps time by the
// page's clock, as a real one does by the sound card's.
class FakeAudio {
  static refuse: 'NotAllowedError' | 'NotSupportedError' | null = null;
  static playing: FakeAudio[] = [];
  src = '';
  preload = '';
  muted = false;
  ended = false;
  private offset = 0;
  private since: number | null = null;
  get currentTime() {
    return this.since === null ? this.offset : this.offset + (performance.now() - this.since) / 1000;
  }
  set currentTime(value: number) {
    this.offset = value;
    if (this.since !== null) this.since = performance.now();
  }
  play() {
    if (FakeAudio.refuse) return Promise.reject(Object.assign(new Error('refused'), { name: FakeAudio.refuse }));
    this.since = performance.now();
    FakeAudio.playing.push(this);
    return Promise.resolve();
  }
  pause() {
    this.offset = this.currentTime;
    this.since = null;
    FakeAudio.playing = FakeAudio.playing.filter((audio) => audio !== this);
  }
  load() {}
  removeAttribute() {}
}

interface Heard {
  started: PassageId[];
  lines: (number | null)[];
  ended: PassageId[];
  blocked: number;
}

function listen(voiced: boolean) {
  const heard: Heard = { started: [], lines: [], ended: [], blocked: 0 };
  const narrator = createNarrator(
    {
      onStart: (passage) => heard.started.push(passage),
      onLine: (_, line) => heard.lines.push(line),
      onEnd: (passage) => heard.ended.push(passage),
      onBlocked: () => heard.blocked++,
    },
    { voiced, base: '/' },
  );
  return { narrator, heard };
}

const seconds = (s: number) => vi.advanceTimersByTimeAsync(s * 1000);
const lineCount = timingOf('winterfell')?.lines.length ?? 0;
const duration = timingOf('winterfell')?.duration ?? 0;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'queueMicrotask'] });
  vi.stubGlobal('Audio', FakeAudio);
  // Node has no animation frames; sixty a second on the (faked) timer stands in for them.
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(() => callback(performance.now()), 16));
  vi.stubGlobal('cancelAnimationFrame', (handle: number) => clearTimeout(handle));
  FakeAudio.refuse = null;
  FakeAudio.playing = [];
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the narrator, in silence', () => {
  it('goes through a passage line by line at speaking pace, then says it has finished', async () => {
    const { narrator, heard } = listen(false);
    narrator.play('winterfell');
    await seconds(duration + 0.5);
    expect(heard.started).toEqual(['winterfell']);
    expect(heard.lines.filter((line) => line !== null)).toEqual(Array.from({ length: lineCount }, (_, i) => i));
    expect(heard.ended).toEqual(['winterfell']);
    expect(narrator.passage).toBeNull();
    expect(FakeAudio.playing).toEqual([]);
  });

  it('holds its place while paused', async () => {
    const { narrator, heard } = listen(false);
    narrator.play('winterfell');
    await seconds(1);
    narrator.pause();
    await seconds(duration * 2);
    expect(narrator.paused).toBe(true);
    expect(heard.ended).toEqual([]);
    expect(heard.lines).toEqual([0]);
    narrator.resume();
    await seconds(duration);
    expect(heard.ended).toEqual(['winterfell']);
  });

  it('can be cut short: the caption clears and no ending is reported', async () => {
    const { narrator, heard } = listen(false);
    narrator.play('winterfell');
    await seconds(1);
    narrator.stop();
    await seconds(duration);
    expect(heard.lines).toEqual([0, null]);
    expect(heard.ended).toEqual([]);
  });

  it('drops one passage for another without the first reporting an ending', async () => {
    const { narrator, heard } = listen(false);
    narrator.play('winterfell');
    await seconds(1);
    narrator.play('farewell');
    await seconds((timingOf('farewell')?.duration ?? 0) + 0.5);
    expect(heard.started).toEqual(['winterfell', 'farewell']);
    expect(heard.ended).toEqual(['farewell']);
  });
});

describe('the narrator, aloud', () => {
  it('takes its time from the audio, and its captions with it', async () => {
    const { narrator, heard } = listen(true);
    narrator.play('winterfell');
    await seconds(1);
    expect(FakeAudio.playing).toHaveLength(1);
    expect(FakeAudio.playing[0]?.src).toBe('/voice/winterfell.mp3');
    expect(heard.lines).toEqual([0]);
    await seconds(duration);
    expect(heard.ended).toEqual(['winterfell']);
  });

  it('carries on in silence, and says so, when the browser will not play sound', async () => {
    FakeAudio.refuse = 'NotAllowedError';
    const { narrator, heard } = listen(true);
    narrator.play('winterfell');
    await seconds(duration + 0.5);
    expect(heard.blocked).toBe(1);
    expect(heard.started).toEqual(['winterfell']);
    expect(heard.lines.filter((line) => line !== null)).toHaveLength(lineCount);
    expect(heard.ended).toEqual(['winterfell']);
  });

  it('carries on in silence, without complaint, when the audio cannot be had at all', async () => {
    FakeAudio.refuse = 'NotSupportedError';
    const { narrator, heard } = listen(true);
    narrator.play('winterfell');
    await seconds(duration + 0.5);
    expect(heard.blocked).toBe(0);
    expect(heard.ended).toEqual(['winterfell']);
  });

  it('keeps its place when the voice is switched off and on in mid-sentence', async () => {
    const { narrator, heard } = listen(true);
    narrator.play('winterfell');
    await seconds(5);
    narrator.setVoiced(false);
    expect(FakeAudio.playing).toEqual([]);
    await seconds(3);
    narrator.setVoiced(true);
    await seconds(0.1);
    expect(FakeAudio.playing).toHaveLength(1);
    expect(FakeAudio.playing[0]?.currentTime).toBeGreaterThan(7.9);
    expect(FakeAudio.playing[0]?.currentTime).toBeLessThan(8.4);
    await seconds(duration - 8 + 0.5);
    expect(heard.ended).toEqual(['winterfell']);
    // Every line was shown once, in order, across both switches.
    expect(heard.lines.filter((line) => line !== null)).toEqual(Array.from({ length: lineCount }, (_, i) => i));
  });
});
