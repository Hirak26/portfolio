import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../world/math/rng';
import { handiwork } from './hand';

/** Do to a text what the handiwork says was done. */
const redo = (before: string, work: ReturnType<typeof handiwork>) =>
  before.slice(0, work.at) + work.written + before.slice(work.at + work.removed);

describe('working out what a hand did', () => {
  it('sees a letter typed', () => {
    expect(handiwork('Ser Jaime', 'Ser Jaimes', 10)).toEqual({ at: 9, removed: 0, written: 's' });
    expect(handiwork('Ser Jaime', 'Sera Jaime', 4)).toEqual({ at: 3, removed: 0, written: 'a' });
    expect(handiwork('', 'x', 1)).toEqual({ at: 0, removed: 0, written: 'x' });
  });

  it('puts a letter typed into a run of the same letter where the cursor was, not at the run’s end', () => {
    expect(handiwork('aaaa', 'aaaaa', 1)).toEqual({ at: 0, removed: 0, written: 'a' });
    expect(handiwork('aaaa', 'aaaaa', 3)).toEqual({ at: 2, removed: 0, written: 'a' });
    expect(handiwork('aaaa', 'aaaaa', 5)).toEqual({ at: 4, removed: 0, written: 'a' });
  });

  it('sees a letter rubbed out, from behind the cursor or ahead of it', () => {
    expect(handiwork('gold', 'god', 2)).toEqual({ at: 2, removed: 1, written: '' });
    expect(handiwork('gold', 'old', 0)).toEqual({ at: 0, removed: 1, written: '' });
    expect(handiwork('aaaa', 'aaa', 1)).toEqual({ at: 1, removed: 1, written: '' });
  });

  it('sees a passage pasted over a selection', () => {
    expect(handiwork('the Kingslayer rode', 'the Lord Commander rode', 18)).toEqual({ at: 4, removed: 10, written: 'Lord Commander' });
    expect(handiwork('abc', '', 0)).toEqual({ at: 0, removed: 3, written: '' });
  });

  it('sees nothing where nothing was done', () => {
    expect(handiwork('same', 'same', 2)).toEqual({ at: 2, removed: 0, written: '' });
  });

  it('still accounts for the change when the cursor is somewhere unexpected', () => {
    // An undo may put the cursor anywhere.
    for (const cursor of [0, 3, 7, 12]) {
      const work = handiwork('white book', 'white sword', cursor);
      expect(redo('white book', work)).toBe('white sword');
    }
  });

  it('always gives a change that turns the one text into the other', () => {
    const rng = mulberry32(21);
    const letters = 'ab \n';
    const some = (length: number) => Array.from({ length }, () => letters[Math.floor(rng() * letters.length)]).join('');
    for (let turn = 0; turn < 2000; turn += 1) {
      const before = some(Math.floor(rng() * 12));
      const at = Math.floor(rng() * (before.length + 1));
      const removed = Math.floor(rng() * (before.length - at + 1));
      const written = some(Math.floor(rng() * 4));
      const after = before.slice(0, at) + written + before.slice(at + removed);
      const work = handiwork(before, after, at + written.length);
      expect(redo(before, work)).toBe(after);
      // And no more of a change than was made.
      expect(work.written.length).toBeLessThanOrEqual(written.length);
      expect(work.removed).toBeLessThanOrEqual(removed);
    }
  });
});
