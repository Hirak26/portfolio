// The White Book's rule: how several copies of one page, each written on
// without waiting for the others, come to read the same.
//
// It is a sequence CRDT of the Fugue kind (Weidner and Kleppmann, 2023). A
// letter is never "the 41st on the page": it is a thing with a name of its
// own (which scribe wrote it, and the count of that scribe's changes), hung
// on a tree. Each letter hangs from the letter it was written beside, on its
// left or its right, and the page is the tree read in order: a letter's left
// children, the letter, its right children. Brothers on the same side are
// read in order of their names, so every copy reads the same tree the same
// way. A letter scraped away stays on the tree as a ghost, so that a change
// made elsewhere beside it still finds its place.
//
// Three things follow. Changes may arrive in any order, and twice, and the
// page comes out the same (a change that arrives before the letter it hangs
// from is held back until that letter comes). Two scribes writing at the same
// spot each get their passage whole, one after the other, never shuffled
// letter by letter. And nothing is ever "resolved" by throwing a change away.
//
// Beside it, for comparison, is the rule most first attempts use: a change
// says only "put this letter at place 41". It is here so the difference can
// be seen, and it does not converge.

/** The name of a change: the `seq`-th change (counting from 1) made at `site`. */
export interface Stamp {
  site: number;
  seq: number;
}

export type Side = 'L' | 'R';

export type Op =
  /** A letter hung on the tree: to the left or right of `parent` (null is the top of the page). */
  | { kind: 'insert'; site: number; seq: number; value: string; parent: Stamp | null; side: Side }
  /** A letter scraped away. */
  | { kind: 'delete'; site: number; seq: number; target: Stamp }
  /** The plain rule's changes: a letter put at a place, a letter cut from a place. */
  | { kind: 'put'; site: number; seq: number; index: number; value: string }
  | { kind: 'cut'; site: number; seq: number; index: number };

/** What a change did to the page as it reads: a letter appeared at `index`, or the one there went. */
export interface Effect {
  kind: 'insert' | 'delete';
  index: number;
}

/** One letter as a copy remembers it, ghosts included. */
export interface Remembered {
  value: string;
  site: number;
  gone: boolean;
}

export interface Copy {
  /** The scribe whose copy this is: the site its own changes are stamped with. */
  readonly site: number;
  /** How many letters the page reads as. */
  readonly length: number;
  /** Changes that have arrived and are held back, waiting for an earlier one. */
  readonly held: number;
  /** Changes that arrived a second time and were set aside. */
  readonly ignored: number;
  /** Every change this copy has taken in, its own included. */
  readonly kept: number;
  text(): string;
  /** Whether this copy has already taken in the change of that name. */
  has(stamp: Stamp): boolean;
  /** Who wrote each letter of `text()`. */
  authors(): number[];
  /** Everything the copy remembers, in reading order, scraped letters included. */
  remembered(): Remembered[];
  /** Write one letter so that it reads at `index`. Returns the change to send to the others. */
  insert(index: number, value: string): Op;
  /** Scrape away the letter at `index`. */
  remove(index: number): Op;
  /** Take in a change made elsewhere. Returns what it altered on the page, which is nothing if it was held back or seen before. */
  apply(op: Op): Effect[];
  /** How many of each site's changes this copy has taken in. */
  vector(): number[];
  /** The changes a copy with that vector lacks, in an order it can take them in. */
  since(vector: readonly number[]): Op[];
  /** The sites some of whose changes must have gone missing: the ones the held-back changes are waiting on. */
  missing(): number[];
}

/** No more sites than this may write in one book (a letter's name is packed into one number). */
export const MOST_SITES = 16;

const key = (stamp: Stamp) => stamp.seq * MOST_SITES + stamp.site;

interface Letter {
  site: number;
  seq: number;
  value: string;
  gone: boolean;
  left: Letter[];
  right: Letter[];
}

/** Brothers are read in order of their names: by scribe, then by count. */
const before = (a: Letter, b: Letter) => a.site < b.site || (a.site === b.site && a.seq < b.seq);

function adopt(brothers: Letter[], letter: Letter) {
  let at = brothers.length;
  while (at > 0 && before(letter, brothers[at - 1] as Letter)) at -= 1;
  brothers.splice(at, 0, letter);
}

/** The tree read in order, ghosts and all. (Not by recursion: a line typed straight through is a branch as deep as it is long.) */
function read(top: Letter): Letter[] {
  const out: Letter[] = [];
  const path: Letter[] = [top];
  const stage: number[] = [0];
  while (path.length > 0) {
    const depth = path.length - 1;
    const letter = path[depth] as Letter;
    const step = stage[depth] as number;
    const lefts = letter.left.length;
    stage[depth] = step + 1;
    if (step < lefts) {
      path.push(letter.left[step] as Letter);
      stage.push(0);
    } else if (step === lefts) {
      if (letter !== top) out.push(letter);
    } else if (step - lefts - 1 < letter.right.length) {
      path.push(letter.right[step - lefts - 1] as Letter);
      stage.push(0);
    } else {
      path.pop();
      stage.pop();
    }
  }
  return out;
}

/** The shared bookkeeping of both rules: each site's changes are taken in order, once. */
class Ledger {
  readonly have: number[];
  readonly log: Op[] = [];
  waiting: Op[] = [];
  ignored = 0;

  constructor(sites: number) {
    this.have = new Array<number>(sites).fill(0);
  }

  seen(op: Stamp) {
    return op.seq <= (this.have[op.site] as number);
  }

  next(op: Op) {
    return op.seq === (this.have[op.site] as number) + 1;
  }

  record(op: Op) {
    this.have[op.site] = op.seq;
    this.log.push(op);
  }

  stamp(site: number): Stamp {
    return { site, seq: (this.have[site] as number) + 1 };
  }

  /** Take in a change, and then any held back that it has made ready. */
  take(op: Op, ready: (op: Op) => boolean, enact: (op: Op) => Effect | null): Effect[] {
    if (this.seen(op) || this.waiting.some((held) => held.site === op.site && held.seq === op.seq)) {
      this.ignored += 1;
      return [];
    }
    const effects: Effect[] = [];
    const settle = (one: Op) => {
      const effect = enact(one);
      this.record(one);
      if (effect) effects.push(effect);
    };
    if (!this.next(op) || !ready(op)) {
      this.waiting.push(op);
      return effects;
    }
    settle(op);
    for (let moved = true; moved && this.waiting.length > 0; ) {
      moved = false;
      for (let at = 0; at < this.waiting.length; at += 1) {
        const held = this.waiting[at] as Op;
        if (!this.next(held) || !ready(held)) continue;
        this.waiting.splice(at, 1);
        settle(held);
        moved = true;
        at -= 1;
      }
    }
    return effects;
  }

  since(vector: readonly number[]) {
    return this.log.filter((op) => op.seq > (vector[op.site] ?? 0));
  }

  /** Whose changes the held-back ones wait on: their own scribe's earlier ones, or else the letter they refer to. */
  missing(refersTo: (op: Op) => Stamp | null) {
    const sites = new Set<number>();
    for (const op of this.waiting) {
      if (!this.next(op)) sites.add(op.site);
      else {
        const other = refersTo(op);
        if (other && !this.seen(other)) sites.add(other.site);
      }
    }
    return [...sites];
  }
}

/** A copy of the page kept by the book's rule. `sites` is how many scribes may ever write in it. */
export function createCopy(site: number, sites: number): Copy {
  if (sites > MOST_SITES) throw new Error(`a book takes at most ${MOST_SITES} scribes`);
  const ledger = new Ledger(sites);
  const top: Letter = { site: -1, seq: 0, value: '', gone: true, left: [], right: [] };
  const letters = new Map<number, Letter>();
  // The page in reading order, worked out again only after something changes.
  let all: Letter[] | null = null;
  let shown: Letter[] | null = null;
  let words: string | null = null;

  const everything = () => (all ??= read(top));
  const visible = () => (shown ??= everything().filter((letter) => !letter.gone));
  const stale = () => {
    all = null;
    shown = null;
    words = null;
  };

  const ready = (op: Op) => {
    if (op.kind === 'insert') return op.parent === null || letters.has(key(op.parent));
    if (op.kind === 'delete') return letters.has(key(op.target));
    throw new Error('this copy keeps the book’s rule, and was sent a change made under the plain one');
  };

  const enact = (op: Op): Effect | null => {
    if (op.kind === 'insert') {
      const letter: Letter = { site: op.site, seq: op.seq, value: op.value, gone: false, left: [], right: [] };
      const parent = op.parent === null ? top : (letters.get(key(op.parent)) as Letter);
      adopt(op.side === 'L' ? parent.left : parent.right, letter);
      letters.set(key(op), letter);
      stale();
      return { kind: 'insert', index: visible().indexOf(letter) };
    }
    if (op.kind === 'delete') {
      const letter = letters.get(key(op.target)) as Letter;
      // Two scribes may scrape away the same letter. The second finds it gone already, which is the agreement they wanted.
      if (letter.gone) return null;
      const index = visible().indexOf(letter);
      letter.gone = true;
      stale();
      return { kind: 'delete', index };
    }
    return null;
  };

  const stampOf = (letter: Letter): Stamp | null => (letter === top ? null : { site: letter.site, seq: letter.seq });

  return {
    site,
    get length() {
      return visible().length;
    },
    get held() {
      return ledger.waiting.length;
    },
    get ignored() {
      return ledger.ignored;
    },
    get kept() {
      return ledger.log.length;
    },
    text: () =>
      (words ??= visible()
        .map((letter) => letter.value)
        .join('')),
    has: (stamp) => ledger.seen(stamp),
    authors: () => visible().map((letter) => letter.site),
    remembered: () => everything().map((letter) => ({ value: letter.value, site: letter.site, gone: letter.gone })),

    insert(index, value) {
      const page = visible();
      if (index < 0 || index > page.length) throw new RangeError(`no place ${index} on a page of ${page.length} letters`);
      // The letter to the left as the page reads, and whatever stands next after it on the tree, ghost or not.
      const leftward = index === 0 ? top : (page[index - 1] as Letter);
      let parent = leftward;
      let side: Side = 'R';
      if (leftward.right.length > 0) {
        // Something already hangs to its right, so the new letter goes on the left of the first of those to be read.
        parent = leftward.right[0] as Letter;
        while (parent.left.length > 0) parent = parent.left[0] as Letter;
        side = 'L';
      }
      const op: Op = { kind: 'insert', ...ledger.stamp(site), value, parent: stampOf(parent), side };
      enact(op);
      ledger.record(op);
      return op;
    },

    remove(index) {
      const letter = visible()[index];
      if (!letter) throw new RangeError(`no letter at place ${index}`);
      const op: Op = { kind: 'delete', ...ledger.stamp(site), target: { site: letter.site, seq: letter.seq } };
      enact(op);
      ledger.record(op);
      return op;
    },

    apply: (op) => ledger.take(op, ready, enact),
    vector: () => ledger.have.slice(),
    since: (vector) => ledger.since(vector),
    missing: () => ledger.missing((op) => (op.kind === 'insert' ? op.parent : op.kind === 'delete' ? op.target : null)),
  };
}

/**
 * A copy kept by the plain rule: changes name a place on the page and nothing
 * else. Each scribe's changes are still taken in order and only once, so every
 * change does arrive everywhere. The copies disagree all the same, because
 * "place 41" meant one thing where it was written and another where it lands.
 */
export function createPlainCopy(site: number, sites: number): Copy {
  const ledger = new Ledger(sites);
  const page: { value: string; site: number }[] = [];

  const enact = (op: Op): Effect | null => {
    if (op.kind === 'put') {
      const index = Math.min(op.index, page.length);
      page.splice(index, 0, { value: op.value, site: op.site });
      return { kind: 'insert', index };
    }
    if (op.kind === 'cut') {
      // The place it named may not exist here any more.
      if (op.index >= page.length) return null;
      page.splice(op.index, 1);
      return { kind: 'delete', index: op.index };
    }
    throw new Error('this copy keeps the plain rule, and was sent a change made under the book’s');
  };

  return {
    site,
    get length() {
      return page.length;
    },
    get held() {
      return ledger.waiting.length;
    },
    get ignored() {
      return ledger.ignored;
    },
    get kept() {
      return ledger.log.length;
    },
    text: () => page.map((letter) => letter.value).join(''),
    has: (stamp) => ledger.seen(stamp),
    authors: () => page.map((letter) => letter.site),
    remembered: () => page.map((letter) => ({ ...letter, gone: false })),

    insert(index, value) {
      if (index < 0 || index > page.length) throw new RangeError(`no place ${index} on a page of ${page.length} letters`);
      const op: Op = { kind: 'put', ...ledger.stamp(site), index, value };
      enact(op);
      ledger.record(op);
      return op;
    },

    remove(index) {
      if (index < 0 || index >= page.length) throw new RangeError(`no letter at place ${index}`);
      const op: Op = { kind: 'cut', ...ledger.stamp(site), index };
      enact(op);
      ledger.record(op);
      return op;
    },

    apply: (op) => ledger.take(op, () => true, enact),
    vector: () => ledger.have.slice(),
    since: (vector) => ledger.since(vector),
    missing: () => ledger.missing(() => null),
  };
}
