import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../world/math/rng';
import { CAP, LINES, OPENING, SCRIBES, createScriptorium, keystrokes, mark, type Scriptorium } from './scriptorium';

const everyLine = LINES.flat();

function texts(room: Scriptorium) {
  return [...room.scribes.map((scribe) => scribe.copy.text()), room.tower.text()];
}

function allWrite(room: Scriptorium) {
  for (const scribe of room.scribes) room.setWriting(scribe.site, true);
}

/** Let the scribes finish, and the road empty. */
function settle(room: Scriptorium, seconds = 60) {
  room.run(seconds);
  return room.verdict();
}

describe('the scribes’ lines', () => {
  it('fit on one page together, with room left for a visitor', () => {
    const letters = OPENING.length + everyLine.reduce((sum, line) => sum + line.length + 1, 0);
    expect(letters).toBeLessThan(CAP - 100);
    expect(SCRIBES.map((scribe) => (LINES[scribe.site] ?? []).length)).toEqual([2, 2, 2]);
  });

  it('are struck with one slip each, put right at once', () => {
    const rng = mulberry32(3);
    for (const line of everyLine) {
      const page: string[] = [];
      const keys = keystrokes(line, rng, false);
      for (const key of keys) {
        if (key === null) page.pop();
        else page.push(key);
      }
      expect(page.join('')).toBe(`\n${line}`);
      expect(keys.filter((key) => key === null).length).toBeLessThanOrEqual(2);
    }
  });
});

describe('a fair road', () => {
  it('begins with four copies that read the same', () => {
    const room = createScriptorium(1);
    expect(new Set(texts(room)).size).toBe(1);
    expect(room.tower.text()).toBe(OPENING);
    const verdict = room.verdict();
    expect(verdict).toMatchObject({ owed: 0, split: false, away: [] });
    expect(new Set(verdict.marks)).toEqual(new Set([mark(OPENING)]));
  });

  it('carries a hand’s writing from one desk to all the others', () => {
    const room = createScriptorium(1);
    expect(room.edit(2, 0, 5, 'HIRAK')).toBe(5);
    expect(room.scribes[1]?.copy.text().startsWith('HIRAK of House Modi')).toBe(true);
    expect(room.tower.text()).toBe(OPENING);
    expect(room.verdict().owed).toBeGreaterThan(0);
    const verdict = settle(room, 4);
    expect(verdict.owed).toBe(0);
    expect(new Set(texts(room)).size).toBe(1);
    expect(room.tower.text().startsWith('HIRAK of House Modi')).toBe(true);
    // Who wrote what goes with it.
    expect(room.scribes[0]?.copy.authors().slice(0, 6)).toEqual([2, 2, 2, 2, 2, 0]);
  });

  it('brings three scribes writing at once to one reading, every line whole', () => {
    for (const seed of [1, 2, 3]) {
      const room = createScriptorium(seed);
      allWrite(room);
      room.run(3);
      // Part-way through, the copies are not yet the same...
      expect(room.verdict().owed).toBeGreaterThan(0);
      const verdict = settle(room);
      // ...and once everything has arrived they are.
      expect(verdict).toMatchObject({ owed: 0, split: false });
      expect(new Set(texts(room)).size).toBe(1);
      expect(new Set(verdict.marks).size).toBe(1);
      const page = room.tower.text();
      for (const line of everyLine) expect(page).toContain(`\n${line}`);
      expect(page.length).toBe(OPENING.length + everyLine.reduce((sum, line) => sum + line.length + 1, 0));
      expect(room.scribes.every((scribe) => scribe.spent && !scribe.writing)).toBe(true);
    }
  });

  it('never sends a change twice', () => {
    const room = createScriptorium(4);
    allWrite(room);
    settle(room);
    const tally = room.tally();
    expect(tally.twice).toBe(0);
    expect(tally.lost).toBe(0);
    expect(tally.held).toBe(0);
    // Each scribe's every letter, its slips and its scrapings: all of them changes.
    expect(tally.made).toBe(room.tower.kept - OPENING.length);
    expect(tally.reach).toBeGreaterThan(1);
    expect(tally.reach).toBeLessThan(1.8);
  });

  it('gets a change round faster on a shorter road', () => {
    const room = createScriptorium(4);
    room.setDelay(0.1);
    allWrite(room);
    settle(room);
    expect(room.tally().reach).toBeLessThan(0.5);
  });

  it('keeps the ghosts of the scribes’ slips', () => {
    const room = createScriptorium(2);
    allWrite(room);
    settle(room);
    const ghosts = room.tower.remembered().filter((letter) => letter.gone);
    expect(ghosts.length).toBeGreaterThan(0);
    expect(ghosts.length).toBeLessThanOrEqual(2 * everyLine.length);
    for (const scribe of room.scribes) expect(scribe.copy.remembered()).toEqual(room.tower.remembered());
  });

  it('says what happened', () => {
    const room = createScriptorium(1);
    allWrite(room);
    settle(room);
    const said = room.happenings().map((happening) => happening.text);
    expect(said.filter((text) => text.includes('begins a line'))).toHaveLength(6);
    expect(said.filter((text) => text.includes('no more to set down'))).toHaveLength(3);
    expect(said.at(-1)).toBe('All four copies read the same again.');
    expect(room.happenings()).toEqual([]);
  });

  it('is the same every time from the same seed', () => {
    const once = createScriptorium(9);
    const again = createScriptorium(9);
    for (const room of [once, again]) {
      allWrite(room);
      room.run(7.5);
    }
    expect(texts(once)).toEqual(texts(again));
    expect(once.tally()).toEqual(again.tally());
  });
});

describe('a scribe who rides out', () => {
  it('writes on alone, and brings it all home', () => {
    const room = createScriptorium(5);
    room.setAway(2, true);
    allWrite(room);
    room.run(30);

    const apart = room.verdict();
    expect(apart.away).toHaveLength(1);
    const [jaime] = apart.away as [(typeof apart.away)[number]];
    expect(jaime.site).toBe(2);
    expect(jaime.own).toBeGreaterThan(90);
    expect(jaime.missed).toBeGreaterThan(200);
    // The two who stayed agree with the tower, and none of them has a word of his.
    expect(apart).toMatchObject({ owed: 0, split: false });
    expect(room.tower.text()).not.toContain('DataVizz');
    expect(room.scribes[1]?.copy.text()).toContain('DataVizz');
    expect(room.scribes[1]?.copy.text()).not.toContain('CloudFinity');

    room.setAway(2, false);
    const verdict = settle(room, 8);
    expect(verdict).toMatchObject({ owed: 0, split: false, away: [] });
    expect(new Set(texts(room)).size).toBe(1);
    for (const line of everyLine) expect(room.tower.text()).toContain(`\n${line}`);
    expect(room.tally().twice).toBe(0);

    const said = room.happenings().map((happening) => happening.text);
    expect(said).toContain('Ser Jaime rides out, with a copy of the page.');
    expect(said.some((text) => /^Ser Jaime rides home: \d+ changes to hand in, \d+ changes to take up\.$/.test(text))).toBe(true);
  });

  it('loses nothing that was on the road when the gate shut', () => {
    const room = createScriptorium(6);
    room.setDelay(1.5);
    allWrite(room);
    room.run(4);
    // Pages to and from Ser Barristan are in the air at this moment, and find nobody.
    room.setAway(1, true);
    room.run(5);
    expect(room.tally().lost).toBeGreaterThan(0);
    room.setAway(1, false);
    const verdict = settle(room);
    expect(verdict).toMatchObject({ owed: 0, split: false, away: [] });
    expect(new Set(texts(room)).size).toBe(1);
    for (const line of everyLine) expect(room.tower.text()).toContain(`\n${line}`);
  });

  it('can take a hand’s writing while away, at the very place the others are writing', () => {
    const room = createScriptorium(7);
    room.setAway(3, true);
    const end = OPENING.length;
    room.edit(3, end, 0, '\nSer Brienne added this on the road.');
    room.edit(1, end, 0, '\nSer Barristan added this at his desk.');
    room.run(3);
    room.setAway(3, false);
    settle(room, 8);
    const page = room.tower.text();
    expect(new Set(texts(room)).size).toBe(1);
    // Both passages whole, one after the other, in the order of the scribes' names.
    expect(page).toBe(`${OPENING}\nSer Barristan added this at his desk.\nSer Brienne added this on the road.`);
  });
});

describe('a hard road', () => {
  it('loses pages, doubles them and lets them overtake, and the copies agree all the same', () => {
    for (const seed of [1, 2, 3, 4]) {
      const room = createScriptorium(seed);
      room.setHard(true);
      allWrite(room);
      room.run(12);
      room.setAway(1, true);
      room.run(4);
      room.setAway(1, false);
      const verdict = settle(room, 90);

      expect(verdict).toMatchObject({ owed: 0, split: false, away: [] });
      expect(new Set(texts(room)).size).toBe(1);
      const page = room.tower.text();
      for (const line of everyLine) expect(page).toContain(`\n${line}`);
      const tally = room.tally();
      expect(tally.lost).toBeGreaterThan(5);
      expect(tally.twice).toBeGreaterThan(5);
      expect(tally.held).toBe(0);
      expect(tally.carried + tally.lost).toBeLessThanOrEqual(tally.sent);
    }
  });

  it('mends itself after the road turns fair again', () => {
    const room = createScriptorium(8);
    room.setHard(true);
    allWrite(room);
    room.run(10);
    room.setHard(false);
    const verdict = settle(room, 40);
    expect(verdict).toMatchObject({ owed: 0, split: false });
    expect(new Set(texts(room)).size).toBe(1);
  });
});

describe('the plain rule', () => {
  it('agrees while only one scribe writes', () => {
    const room = createScriptorium(1, 'plain');
    room.setWriting(1, true);
    const verdict = settle(room, 30);
    expect(verdict).toMatchObject({ owed: 0, split: false });
    expect(new Set(texts(room)).size).toBe(1);
    for (const line of LINES[1] ?? []) expect(room.tower.text()).toContain(`\n${line}`);
  });

  it('delivers every change when three write at once, and leaves the copies disagreeing', () => {
    for (const seed of [1, 2, 3]) {
      const room = createScriptorium(seed, 'plain');
      allWrite(room);
      const verdict = settle(room);
      expect(verdict.owed).toBe(0);
      expect(verdict.split).toBe(true);
      expect(new Set(texts(room)).size).toBeGreaterThan(1);
      expect(new Set(verdict.marks).size).toBeGreaterThan(1);
      // And the lines themselves are shuffled into one another.
      const whole = everyLine.filter((line) => room.tower.text().includes(`\n${line}`));
      expect(whole.length).toBeLessThan(everyLine.length);
      expect(room.happenings().map((happening) => happening.text)).toContain('Every change has been delivered, and the copies read differently.');
    }
  });
});

describe('the page’s limits', () => {
  it('takes no more letters than it holds', () => {
    const room = createScriptorium(1);
    const written = room.edit(1, 0, 0, 'x'.repeat(CAP * 2));
    expect(written).toBe(CAP - OPENING.length);
    expect(room.scribes[0]?.copy.length).toBe(CAP);
    expect(room.edit(1, 0, 0, 'y')).toBe(0);
    // Scraping some away makes room again.
    expect(room.edit(1, 0, 10, 'y')).toBe(1);
  });

  it('forgives a hand that names a place off the page', () => {
    const room = createScriptorium(1);
    expect(room.edit(1, 9999, 50, '!')).toBe(1);
    expect(room.scribes[0]?.copy.text()).toBe(`${OPENING}!`);
  });

  it('tells a desk what others did to its page, so a cursor can follow', () => {
    const room = createScriptorium(1);
    room.edit(1, 0, 0, 'ab');
    // The desk that was written at by hand is told nothing: it saw it happen.
    expect(room.effects(1)).toEqual([]);
    room.run(2);
    expect(room.effects(2)).toEqual([
      { kind: 'insert', index: 0 },
      { kind: 'insert', index: 1 },
    ]);
    expect(room.effects(2)).toEqual([]);
  });
});
