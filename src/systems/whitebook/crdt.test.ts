import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../world/math/rng';
import { createCopy, createPlainCopy, type Copy, type Effect, type Op } from './crdt';

const SITES = 4;

/** Write a passage at a place, one letter after another, as a hand does. */
function write(copy: Copy, at: number, passage: string): Op[] {
  return [...passage].map((letter, index) => copy.insert(at + index, letter));
}

/** Write a passage backwards: every letter put in front of the last one. */
function writeBackwards(copy: Copy, at: number, passage: string): Op[] {
  return [...passage].reverse().map((letter) => copy.insert(at, letter));
}

function give(copy: Copy, ops: readonly Op[]) {
  for (const op of ops) copy.apply(op);
}

/** One random change at a copy: mostly writing, sometimes scraping. */
function scribble(copy: Copy, rng: () => number): Op {
  if (copy.length > 0 && rng() < 0.3) return copy.remove(Math.floor(rng() * copy.length));
  return copy.insert(Math.floor(rng() * (copy.length + 1)), String.fromCharCode(97 + Math.floor(rng() * 26)));
}

function shuffled<T>(items: readonly T[], rng: () => number): T[] {
  const out = items.slice();
  for (let at = out.length - 1; at > 0; at -= 1) {
    const other = Math.floor(rng() * (at + 1));
    [out[at], out[other]] = [out[other] as T, out[at] as T];
  }
  return out;
}

describe('one copy, written on alone', () => {
  it('reads as a plain string would after the same changes', () => {
    const rng = mulberry32(11);
    const copy = createCopy(1, SITES);
    let plain = '';
    for (let turn = 0; turn < 600; turn += 1) {
      if (plain.length > 0 && rng() < 0.35) {
        const at = Math.floor(rng() * plain.length);
        copy.remove(at);
        plain = plain.slice(0, at) + plain.slice(at + 1);
      } else {
        const at = Math.floor(rng() * (plain.length + 1));
        const letter = String.fromCharCode(97 + Math.floor(rng() * 26));
        copy.insert(at, letter);
        plain = plain.slice(0, at) + letter + plain.slice(at);
      }
      expect(copy.text()).toBe(plain);
    }
    expect(copy.length).toBe(plain.length);
    expect(copy.authors()).toHaveLength(plain.length);
    expect(copy.kept).toBe(600);
  });

  it('keeps what was scraped away as ghosts', () => {
    const copy = createCopy(1, SITES);
    write(copy, 0, 'Jaime');
    copy.remove(1);
    copy.remove(1);
    expect(copy.text()).toBe('Jme');
    expect(copy.remembered().map((letter) => (letter.gone ? `(${letter.value})` : letter.value)).join('')).toBe('J(a)(i)me');
  });

  it('refuses a place that is not on the page', () => {
    const copy = createCopy(1, SITES);
    expect(() => copy.insert(1, 'x')).toThrow(RangeError);
    expect(() => copy.remove(0)).toThrow(RangeError);
  });

  it('reads a long line typed straight through without running out of stack', () => {
    const copy = createCopy(1, SITES);
    const other = createCopy(2, SITES);
    const line = 'x'.repeat(6000);
    const ops = [...line].map((letter, index) => copy.insert(index, letter));
    expect(copy.length).toBe(6000);
    give(other, ops.slice(0, 50));
    expect(other.text()).toBe(line.slice(0, 50));
  });
});

describe('copies that exchange changes', () => {
  it('tells what each change did to the page as it reads', () => {
    const rng = mulberry32(5);
    const writer = createCopy(1, SITES);
    const reader = createCopy(2, SITES);
    const page: string[] = [];
    for (let turn = 0; turn < 400; turn += 1) {
      const op = scribble(writer, rng);
      const effects: Effect[] = reader.apply(op);
      expect(effects).toHaveLength(1);
      const [effect] = effects as [Effect];
      if (effect.kind === 'insert') page.splice(effect.index, 0, op.kind === 'insert' ? op.value : '?');
      else page.splice(effect.index, 1);
      expect(page.join('')).toBe(writer.text());
    }
    expect(reader.text()).toBe(writer.text());
  });

  it('come to read the same whatever order the changes arrive in, and however often', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const rng = mulberry32(seed);
      const copies = [createCopy(1, SITES), createCopy(2, SITES), createCopy(3, SITES)];
      const made: Op[] = [];
      for (let round = 0; round < 12; round += 1) {
        // Everyone writes without hearing from anyone...
        for (const copy of copies) {
          const count = 1 + Math.floor(rng() * 12);
          for (let turn = 0; turn < count; turn += 1) made.push(scribble(copy, rng));
        }
        // ...then some of it gets through to some of them, out of order.
        for (const copy of copies) {
          for (const op of shuffled(made, rng)) if (rng() < 0.4) copy.apply(op);
        }
      }
      for (const copy of copies) give(copy, shuffled([...made, ...made.slice(0, 40)], rng));

      const [first, ...rest] = copies as [Copy, ...Copy[]];
      for (const copy of rest) {
        expect(copy.text()).toBe(first.text());
        expect(copy.authors()).toEqual(first.authors());
        expect(copy.remembered()).toEqual(first.remembered());
      }
      for (const copy of copies) {
        expect(copy.held).toBe(0);
        expect(copy.kept).toBe(made.length);
        expect(copy.ignored).toBeGreaterThan(0);
      }
    }
  });

  it('holds a change back until the letter it hangs from has come', () => {
    const jaime = createCopy(1, SITES);
    const brienne = createCopy(2, SITES);
    const ops = write(jaime, 0, 'oath');
    const [o, a, t, h] = ops as [Op, Op, Op, Op];

    expect(brienne.apply(h)).toEqual([]);
    expect(brienne.apply(t)).toEqual([]);
    expect(brienne.held).toBe(2);
    expect(brienne.text()).toBe('');

    expect(brienne.apply(o)).toHaveLength(1);
    expect(brienne.text()).toBe('o');
    // The last one in releases the two that were waiting, in their right order.
    expect(brienne.apply(a)).toEqual([
      { kind: 'insert', index: 1 },
      { kind: 'insert', index: 2 },
      { kind: 'insert', index: 3 },
    ]);
    expect(brienne.text()).toBe('oath');
    expect(brienne.held).toBe(0);
  });

  it('holds back the scraping of a letter it has not yet been sent', () => {
    const jaime = createCopy(1, SITES);
    const brienne = createCopy(2, SITES);
    const tower = createCopy(3, SITES);
    const written = write(jaime, 0, 'ab');
    give(brienne, written);
    const scraped = brienne.remove(0);

    expect(tower.apply(scraped)).toEqual([]);
    expect(tower.held).toBe(1);
    give(tower, written);
    expect(tower.text()).toBe('b');
    expect(tower.held).toBe(0);
  });

  it('sets aside a change it has seen before', () => {
    const jaime = createCopy(1, SITES);
    const brienne = createCopy(2, SITES);
    const ops = write(jaime, 0, 'gold');
    give(brienne, ops);
    give(brienne, ops);
    expect(brienne.text()).toBe('gold');
    expect(brienne.ignored).toBe(4);
    // Its own changes, sent back to it, as well.
    give(jaime, ops);
    expect(jaime.text()).toBe('gold');
  });

  it('lets two scribes scrape away the same letter', () => {
    const jaime = createCopy(1, SITES);
    const brienne = createCopy(2, SITES);
    give(brienne, write(jaime, 0, 'abc'));
    const his = jaime.remove(1);
    const hers = brienne.remove(1);
    expect(jaime.apply(hers)).toEqual([]);
    expect(brienne.apply(his)).toEqual([]);
    expect(jaime.text()).toBe('ac');
    expect(brienne.text()).toBe('ac');
  });

  it('keeps a letter written beside one that was being scraped away elsewhere', () => {
    const jaime = createCopy(1, SITES);
    const brienne = createCopy(2, SITES);
    give(brienne, write(jaime, 0, 'ser'));
    // He scrapes the whole word away while she adds to the end of it.
    const scrapings = [jaime.remove(2), jaime.remove(1), jaime.remove(0)];
    const added = write(brienne, 3, 's');
    give(jaime, added);
    give(brienne, scrapings);
    expect(jaime.text()).toBe('s');
    expect(brienne.text()).toBe('s');
  });

  it('can tell another copy exactly what it lacks', () => {
    const jaime = createCopy(1, SITES);
    const brienne = createCopy(2, SITES);
    give(brienne, write(jaime, 0, 'kings'));
    write(jaime, 5, 'guard');
    write(brienne, 0, 'the ');

    const forHer = jaime.since(brienne.vector());
    const forHim = brienne.since(jaime.vector());
    expect(forHer).toHaveLength(5);
    expect(forHim).toHaveLength(4);
    give(brienne, forHer);
    give(jaime, forHim);
    expect(jaime.text()).toBe('the kingsguard');
    expect(brienne.text()).toBe('the kingsguard');
    expect(jaime.vector()).toEqual(brienne.vector());
    expect(jaime.since(brienne.vector())).toEqual([]);
    expect(brienne.ignored).toBe(0);
  });
});

describe('two scribes writing at the same spot', () => {
  const meet = (make: (site: number, sites: number) => Copy, how: typeof write) => {
    const jaime = make(1, SITES);
    const brienne = make(2, SITES);
    give(brienne, write(jaime, 0, '[]'));
    const his = how(jaime, 1, 'kingslayer');
    const hers = how(brienne, 1, 'OATHKEEPER');
    // Each hears of the other's passage only after finishing their own.
    give(jaime, hers);
    give(brienne, his);
    return [jaime.text(), brienne.text()] as const;
  };

  it('leaves each passage whole, one after the other', () => {
    const [his, hers] = meet(createCopy, write);
    expect(his).toBe(hers);
    expect(his).toBe('[kingslayerOATHKEEPER]');
  });

  it('does the same when both wrote backwards', () => {
    const [his, hers] = meet(createCopy, writeBackwards);
    expect(his).toBe(hers);
    expect(his).toBe('[kingslayerOATHKEEPER]');
  });

  it('keeps passages whole even when the letters arrive a few at a time, as they are written', () => {
    const jaime = createCopy(1, SITES);
    const brienne = createCopy(2, SITES);
    give(brienne, write(jaime, 0, '[]'));
    const his = 'kingslayer';
    const hers = 'OATHKEEPER';
    // His hand stays after his own last letter, and hers after hers, while the other's letters trickle in.
    let hisPlace = 1;
    let herPlace = 1;
    for (let turn = 0; turn < his.length; turn += 1) {
      const fromHim = jaime.insert(hisPlace, his[turn] as string);
      hisPlace += 1;
      const fromHer = brienne.insert(herPlace, hers[turn] as string);
      herPlace += 1;
      for (const effect of jaime.apply(fromHer)) if (effect.index < hisPlace) hisPlace += 1;
      for (const effect of brienne.apply(fromHim)) if (effect.index < herPlace) herPlace += 1;
    }
    expect(jaime.text()).toBe(brienne.text());
    expect(jaime.text()).toBe('[kingslayerOATHKEEPER]');
  });

  it('under the plain rule, leaves the copies disagreeing', () => {
    const jaime = createPlainCopy(1, SITES);
    const brienne = createPlainCopy(2, SITES);
    give(brienne, write(jaime, 0, 'Ser  of Tarth'));
    // He adds her name at place 4 while she writes "Lady" over "Ser" at the front.
    const his = write(jaime, 4, 'Brienne');
    const hers = [brienne.remove(0), brienne.remove(0), brienne.remove(0), ...write(brienne, 0, 'Lady')];
    give(jaime, hers);
    give(brienne, his);
    // Every change arrived at both, and still:
    expect(jaime.vector()).toEqual(brienne.vector());
    expect(jaime.text()).toBe('Lady Brienne of Tarth');
    expect(brienne.text()).not.toBe(jaime.text());
  });

  it('under the book’s rule, the same changes agree', () => {
    const jaime = createCopy(1, SITES);
    const brienne = createCopy(2, SITES);
    give(brienne, write(jaime, 0, 'Ser  of Tarth'));
    const his = write(jaime, 4, 'Brienne');
    const hers = [brienne.remove(0), brienne.remove(0), brienne.remove(0), ...write(brienne, 0, 'Lady')];
    give(jaime, hers);
    give(brienne, his);
    expect(jaime.text()).toBe('Lady Brienne of Tarth');
    expect(brienne.text()).toBe('Lady Brienne of Tarth');
  });
});

describe('the plain rule', () => {
  it('works well enough for one scribe at a time', () => {
    const jaime = createPlainCopy(1, SITES);
    const brienne = createPlainCopy(2, SITES);
    give(brienne, write(jaime, 0, 'white'));
    give(jaime, write(brienne, 5, ' book'));
    give(brienne, [jaime.remove(0), jaime.insert(0, 'W')]);
    expect(jaime.text()).toBe('White book');
    expect(brienne.text()).toBe('White book');
    expect(brienne.authors()).toEqual([1, 1, 1, 1, 1, 2, 2, 2, 2, 2]);
  });

  it('still takes each scribe’s changes in order and only once', () => {
    const jaime = createPlainCopy(1, SITES);
    const brienne = createPlainCopy(2, SITES);
    const ops = write(jaime, 0, 'abc');
    give(brienne, [ops[2] as Op, ops[1] as Op, ops[0] as Op, ops[1] as Op]);
    expect(brienne.text()).toBe('abc');
    expect(brienne.ignored).toBe(1);
    expect(brienne.held).toBe(0);
  });
});
