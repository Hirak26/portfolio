import { describe, expect, it } from 'vitest';
import { BOUTS } from './bouts';
import { all, attempt, compare, judge, race, rule, same, show, strike, type Bout, type Check, type Ruling } from './harness';

const bout = (id: string) => BOUTS.find((entry) => entry.id === id) as Bout;
/** Each bout fought once, and its ruling kept (the slow answers are slow). */
const rulings = new Map<string, Ruling>();
const ruled = (id: string) => rulings.get(id) ?? (rulings.set(id, judge(bout(id))).get(id) as Ruling);
/** The requirements a champion failed, by their marks. */
const failed = (id: string, side: 0 | 1) =>
  ruled(id)
    .rubric.filter((row) => !row.met[side])
    .map((row) => row.requirement.mark);
const whys = (id: string, side: 0 | 1) =>
  ruled(id)
    .blows.map((blow) => blow.findings[side])
    .flatMap((finding) => (finding.ok ? [] : [finding.why]));

describe('the harness', () => {
  it('compares values all the way down', () => {
    expect(same([[1, 2], [3]], [[1, 2], [3]])).toBe(true);
    expect(same([[1, 2], [3]], [[1, 2], [4]])).toBe(false);
    expect(same([1, 2], [1, 2, 3])).toBe(false);
    expect(same(undefined, undefined)).toBe(true);
    expect(same(undefined, null)).toBe(false);
    expect(same(['a', 1], ['a', 1])).toBe(true);
  });

  it('writes values out for a reader, and cuts long ones short', () => {
    expect(show([[1, 2]])).toBe('[[1,2]]');
    expect(show(undefined)).toBe('undefined');
    expect(show('x'.repeat(300))).toHaveLength(120);
  });

  it('says what was given, wanted and got', () => {
    expect(compare('[1]', [1], [1])).toEqual({ ok: true });
    expect(compare('[1]', [1], [2])).toEqual({ ok: false, why: 'given [1]: wanted [1], got [2]' });
    expect(all([{ ok: true }, { ok: false, why: 'first' }, { ok: false, why: 'second' }])).toEqual({ ok: false, why: 'first' });
  });

  it('counts an answer that throws as a failure, and keeps its last words', () => {
    const check: Check = { requirement: 'R1', tries: 'anything', run: (answer) => compare('x', 1, (answer as () => number)()) };
    const finding = attempt(check, () => {
      throw new TypeError('nothing here');
    });
    expect(finding).toEqual({ ok: false, why: 'threw TypeError: nothing here' });
  });

  it('fails an answer many times slower than the reference, and no other', () => {
    const spin = (turns: number) => () => {
      let sum = 0;
      for (let at = 0; at < turns; at += 1) sum += Math.sqrt(at);
      return sum;
    };
    expect(race(spin(2e6), spin(2e6)).ok).toBe(true);
    expect(race(spin(1e3), spin(2e6)).ok).toBe(true);
    const slow = race(spin(6e7), spin(2e6));
    expect(slow.ok).toBe(false);
    expect(slow.ok ? '' : slow.why).toMatch(/^took \d+ ms, against [\d.]+ ms for a plain good answer$/);
  });

  it('meets a requirement only when every check on it passes', () => {
    const first = bout('merge');
    const none = rule(first, []);
    expect(none.score).toEqual([0, 0]);
    expect(none.winner).toBeNull();
    const one = rule(first, [strike(first, first.checks[0] as Check)]);
    expect(one.rubric[0]?.met).toEqual([true, true]);
    expect(one.rubric[1]?.met).toEqual([false, false]);
  });
});

describe('the bouts', () => {
  it('are three, each with six requirements and a check on every one', () => {
    expect(BOUTS.map((entry) => entry.id)).toEqual(['merge', 'cache', 'words']);
    for (const entry of BOUTS) {
      expect(entry.requirements).toHaveLength(6);
      const marks = entry.requirements.map((requirement) => requirement.mark);
      expect(new Set(entry.checks.map((check) => check.requirement))).toEqual(new Set(marks));
      for (const champion of entry.champions) {
        expect(champion.source).toContain('export default function');
        expect(typeof champion.answer).toBe('function');
      }
    }
  });

  it('show each champion the code that is run, and nothing else', () => {
    // The text shown is the file the function came from: the function's own text appears in it.
    for (const entry of BOUTS) {
      for (const champion of entry.champions) {
        const name = /export default function (\w+)/.exec(champion.source)?.[1];
        expect(champion.answer.name).toBe(name);
      }
    }
  });
});

describe('the Mountain and the Viper', () => {
  it('finds for the Mountain, six requirements to four', () => {
    const ruling = ruled('merge');
    expect(ruling.score).toEqual([4, 6]);
    expect(ruling.winner).toBe(1);
  });

  it('faults the Viper for intervals that touch, and for sorting the caller’s list', () => {
    expect(failed('merge', 0)).toEqual(['R2', 'R4']);
    expect(whys('merge', 0)).toEqual([
      'given [[1,2],[2,3]]: wanted [[1,3]], got [[1,2],[2,3]]',
      'handed [[5,6],[1,2],[1,9]], which was [[1,2],[1,9],[5,6]] afterwards',
    ]);
    expect(failed('merge', 1)).toEqual([]);
  });
});

describe('Bronn and Ser Vardis', () => {
  it('finds for Bronn, six requirements to five', () => {
    const ruling = ruled('cache');
    expect(ruling.score).toEqual([6, 5]);
    expect(ruling.winner).toBe(0);
  });

  it('faults Ser Vardis for throwing out a key that was only just set again', () => {
    expect(failed('cache', 1)).toEqual(['R4']);
    const [short, long] = whys('cache', 1);
    expect(short).toBe('a cache of 2, after set a=1, set b=2, set a=9, set c=3: get b should give undefined, gave 2');
    expect(long).toMatch(/^a cache of 4, after \d+ sets and gets: get k\d+ should give /);
    expect(whys('cache', 1)).toHaveLength(2);
  });
});

describe('the Hound and Lord Beric', () => {
  it('finds for Lord Beric, six requirements to five', () => {
    const ruling = ruled('words');
    expect(ruling.score).toEqual([6, 5]);
    expect(ruling.winner).toBe(0);
  });

  it('faults the Hound for nothing but his speed', () => {
    expect(failed('words', 1)).toEqual(['R6']);
    expect(whys('words', 1)).toHaveLength(1);
    expect(whys('words', 1)[0]).toMatch(/^took \d+ ms, against [\d.]+ ms for a plain good answer$/);
  });

  it('keeps the slow answer from holding the page up for long', () => {
    const slow = ruled('words').blows.at(-1)?.findings[1];
    const took = Number(/^took (\d+) ms/.exec(slow && !slow.ok ? slow.why : '')?.[1]);
    // (Timed twice by the race, so the page waits for about double this.)
    expect(took).toBeGreaterThan(20);
    expect(took).toBeLessThan(1500);
  });

  it('notes how long the fast answers took', () => {
    const last = ruled('words').blows.at(-1);
    expect(last?.findings[0]).toMatchObject({ ok: true });
    expect(last?.findings[0].ok && last.findings[0].note).toMatch(/ms, against/);
  });
});
