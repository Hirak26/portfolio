import { describe, expect, it } from 'vitest';
import { fingerprint, narration } from '../content/narration';
import { realm } from '../content/realm';
import { FEATURED, INTRO, riseStart } from '../world/choreography';
import { STOPS, lineAt, nextStop, timingOf, tourMinutes } from './captions';

describe('the script', () => {
  it('opens, visits every place in the realm in the tour’s order, and takes its leave', () => {
    expect(narration.map((passage) => passage.id)).toEqual(['opening', ...realm.map((place) => place.id), 'farewell']);
  });

  it('is written in lines short enough to read as captions', () => {
    for (const passage of narration) {
      expect(passage.lines.length, passage.id).toBeGreaterThan(0);
      for (const line of passage.lines) {
        expect(line.text.length, line.text).toBeLessThanOrEqual(120);
        // A respelling for the voice is only worth having if it differs from the caption.
        if (line.say !== undefined) expect(line.say, line.text).not.toBe(line.text);
      }
    }
  });

  it('cuts the opening to picture: each place is named while the camera is on it', () => {
    const opening = narration[0];
    const shown = (opening?.lines ?? []).filter((line) => line.shows);
    expect(shown.map((line) => line.shows)).toEqual(FEATURED.map((place) => place.id));
    shown.forEach((line, i) => {
      const from = riseStart(line.shows as (typeof FEATURED)[number]['id']);
      const until = FEATURED[i + 1]?.rise ?? INTRO.cameraSettles;
      expect(line.at, line.text).toBeGreaterThanOrEqual(from);
      expect(line.at, line.text).toBeLessThan(until);
    });
  });
});

describe('the voice', () => {
  it('has been rendered from the script as it stands (if this fails, run `npm run narrate`)', () => {
    for (const passage of narration) {
      expect(timingOf(passage.id)?.script, passage.id).toBe(fingerprint(passage));
    }
  });

  it('times every line, in order, without two lines overlapping', () => {
    for (const passage of narration) {
      const timing = timingOf(passage.id);
      if (!timing) throw new Error(`no timing for ${passage.id}`);
      expect(timing.lines.length, passage.id).toBe(passage.lines.length);
      let previousEnd = 0;
      for (const [start, end] of timing.lines) {
        expect(start, passage.id).toBeGreaterThanOrEqual(previousEnd);
        expect(end, passage.id).toBeGreaterThan(start);
        previousEnd = end;
      }
      expect(timing.duration, passage.id).toBeGreaterThanOrEqual(previousEnd);
    }
  });

  it('speaks each line of the opening at the moment the script asks for', () => {
    const opening = narration[0];
    const timing = timingOf('opening');
    opening?.lines.forEach((line, i) => {
      if (line.at === undefined) return;
      const start = timing?.lines[i]?.[0] ?? Number.NaN;
      expect(start, line.text).toBeGreaterThanOrEqual(line.at);
      expect(start, line.text).toBeLessThan(line.at + 0.3);
    });
  });

  it('paces a line at speaking speed: nobody is given less than a second per four words to read', () => {
    for (const passage of narration) {
      const timing = timingOf(passage.id);
      passage.lines.forEach((line, i) => {
        const [start, end] = timing?.lines[i] ?? [0, 0];
        const words = line.text.split(/\s+/).length;
        expect((end - start) / words, line.text).toBeGreaterThan(0.25);
      });
    }
  });
});

describe('captions', () => {
  const lines = [
    [0.4, 2.0],
    [2.3, 5.0],
    [9.0, 11.0],
  ] as const;

  it('show nothing before the first line begins', () => {
    expect(lineAt(lines, 0)).toBe(-1);
    expect(lineAt(lines, 0.39)).toBe(-1);
  });

  it('show a line from its first word', () => {
    expect(lineAt(lines, 0.4)).toBe(0);
    expect(lineAt(lines, 1.9)).toBe(0);
  });

  it('hold a line through the breath before the next, so back-to-back lines do not flicker', () => {
    expect(lineAt(lines, 2.15)).toBe(0);
    expect(lineAt(lines, 2.3)).toBe(1);
  });

  it('clear in a long silence, and come back with the next line', () => {
    expect(lineAt(lines, 5.5)).toBe(1);
    expect(lineAt(lines, 6.5)).toBe(-1);
    expect(lineAt(lines, 9.2)).toBe(2);
    expect(lineAt(lines, 12.5)).toBe(-1);
  });
});

describe('the tour', () => {
  it('starts at the first place, visits each once, and ends after the last', () => {
    const route = [];
    for (let stop = nextStop(null); stop; stop = nextStop(stop)) route.push(stop);
    expect(route).toEqual([...STOPS]);
    expect(route[0]).toBe('winterfell');
    expect(route[route.length - 1]).toBe('iron-throne');
  });

  it('can be told how long it runs', () => {
    expect(tourMinutes()).toBeGreaterThanOrEqual(2);
    expect(tourMinutes()).toBeLessThanOrEqual(7);
  });
});
