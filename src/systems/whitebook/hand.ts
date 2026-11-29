// A hand at a desk. The page is an ordinary text box, which says only how it
// reads after each keystroke, not what the keystroke did; this works that out.

export interface Handiwork {
  /** Where on the page the change begins. */
  at: number;
  /** How many letters were scraped away there. */
  removed: number;
  /** What was then written there. */
  written: string;
}

/**
 * What a hand did to a page, from how it read before and after and where the
 * cursor was left. Typing, pasting and deleting all leave the cursor at the end
 * of what they changed, so everything after the cursor is taken as untouched:
 * that is what tells a letter typed into a run of the same letter from one typed
 * at its end. (Where that does not hold, as after an undo, the longest unchanged
 * ending is used instead.)
 */
export function handiwork(before: string, after: string, cursor: number): Handiwork {
  let tail = Math.max(0, Math.min(after.length - cursor, before.length));
  if (before.slice(before.length - tail) !== after.slice(after.length - tail)) {
    tail = 0;
    while (tail < before.length && tail < after.length && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail += 1;
  }
  let head = 0;
  const most = Math.min(before.length, after.length) - tail;
  while (head < most && before[head] === after[head]) head += 1;
  return { at: head, removed: before.length - tail - head, written: after.slice(head, after.length - tail) };
}
