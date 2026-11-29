// The scriptorium: three scribes, each with a copy of one page of the White
// Book, and the White Sword Tower between them.
//
// It is the shape of a collaborative editor's back end. A scribe is a client:
// it writes on its own copy at once, without asking anyone, and sends each
// change to the tower. The tower is the server: it keeps every change in a
// copy of its own (the durable record) and passes each one on to the other
// scribes as it comes in (publish and subscribe). The road between a scribe
// and the tower is the network, and here it is simulated: pages take time,
// and on a hard road they are lost, doubled and overtaken.
//
// Nothing on the road is trusted to arrive. Every so often each scribe calls
// the roll: it sends the tower a count of how many of each scribe's changes
// it holds, the tower answers with what is missing and its own count, and the
// scribe sends back what the tower lacks. Only what is old enough to have
// been lost is sent again (the tower: what it already held at that scribe's
// last roll-call; the scribe: what it had sent before calling this one), so on
// a fair road, where nothing is lost, nothing is ever sent twice. A scribe
// coming home from a ride says so, and is sent everything. And nobody waits
// for the roll when the loss is plain to see: a copy holding changes back
// (because an earlier one never came) asks for what it lacks at once. The
// rule of the book (`crdt.ts`) does the rest: changes may come in any order
// and any number of times.

import { mulberry32 } from '../../world/math/rng';
import { createCopy, createPlainCopy, type Copy, type Effect, type Op, type Stamp } from './crdt';

/** `book`: the CRDT. `plain`: changes that name a place on the page and nothing more. */
export type Rule = 'book' | 'plain';

export interface ScribeName {
  /** 1, 2 or 3: the site this scribe's changes are stamped with. Site 0 is the page as it was found. */
  site: number;
  name: string;
  short: string;
}

/** Three Lord Commanders of the Kingsguard, whose duty the book is. */
export const SCRIBES: readonly ScribeName[] = [
  { site: 1, name: 'Ser Barristan Selmy', short: 'Ser Barristan' },
  { site: 2, name: 'Ser Jaime Lannister', short: 'Ser Jaime' },
  { site: 3, name: 'Ser Brienne of Tarth', short: 'Ser Brienne' },
];

/** The tower's place in the list of sites. It keeps a copy and writes nothing. */
export const TOWER = 4;
const SITES = 5;

/** How the page reads when it is opened. */
export const OPENING = 'Hirak of House Modi, First of His Name.';

/** What each scribe sets down when left to write alone. Every line is from the résumé. */
export const LINES: readonly (readonly string[])[] = [
  [],
  ['At CloudFinity he built pipelines on Kafka, Spark and Snowflake.', 'They cut data processing latency by 60 to 75 percent.'],
  ['At DataVizz he built REST services in Python and Node.js.', 'At Mercor he evaluates AI coding agents.'],
  ['He built a collaborative editor on Node.js, Redis and PostgreSQL.', 'A CRDT settles its conflicts; sync latency fell by 40 percent.'],
];

/** The most letters a page holds. */
export const CAP = 640;
/** A page that has taken this many changes is worn through, and takes no more. */
export const WORN = 12000;

/** How often a scribe sends what it has newly written, in seconds. */
const FLUSH = 0.25;
/** How often a scribe asks the tower what it has missed, before the road's length is added. */
const ROLL = 2;
/** A scribe's own pace, in letters a second. */
const PACE = 11;
/** On a hard road: the share of pages lost, and the share sent twice. */
const LOSS = 0.22;
const TWICE = 0.2;

export type Errand =
  /** Changes, from a scribe to the tower or from the tower on to a scribe. */
  | 'news'
  /** A scribe telling the tower how much it holds. */
  | 'roll'
  /** The tower's answer: what that scribe lacks, and how much the tower holds. */
  | 'answer';

/** One page on the road. */
export interface Courier {
  id: number;
  from: number;
  to: number;
  errand: Errand;
  ops: readonly Op[];
  /** With a roll-call and its answer: how many of each scribe's changes the sender holds. */
  vector?: readonly number[];
  /** With a roll-call, and repeated in its answer: how many changes of its own the scribe had sent when it called. */
  echo?: number;
  /** With a roll-call: the scribe has been away, and wants everything it lacks. */
  home?: boolean;
  sent: number;
  arrives: number;
  /** A second copy of a page already sent. */
  again: boolean;
  /** Lost on the way: it gets this share of the road and no further. */
  lostAt?: number;
  /** When it was lost, once it has been. */
  fell?: number;
}

export interface Scribe extends ScribeName {
  readonly copy: Copy;
  /** Ridden out: cut off from the tower, and still writing on the copy carried along. */
  readonly away: boolean;
  /** Writing lines of their own, unprompted. */
  readonly writing: boolean;
  /** Nothing left to set down on this page. */
  readonly spent: boolean;
  /** Changes written and not yet put on the road. */
  readonly unsent: number;
}

export interface Verdict {
  /** Changes that some copy at the tower's table has not yet taken in. */
  owed: number;
  /** Every change has reached every copy at the table, and they read differently all the same. */
  split: boolean;
  /** For each scribe who has ridden out: changes of their own the tower has not seen, and changes they have not. */
  away: { site: number; own: number; missed: number }[];
  /** A short mark of how each copy reads: the three scribes', then the tower's. Equal marks, equal pages. */
  marks: string[];
}

export interface Tally {
  /** Changes written, by hand or by a scribe alone. */
  made: number;
  /** Pages sent, pages that arrived, pages lost. */
  sent: number;
  carried: number;
  lost: number;
  /** Changes that arrived a second time somewhere and were set aside. */
  twice: number;
  /** Changes held back somewhere, waiting for an earlier one. */
  held: number;
  /** The usual time for a change to reach another desk, in seconds, once there is enough to judge by. */
  reach: number | null;
}

export interface Happening {
  time: number;
  text: string;
}

export interface Scriptorium {
  readonly rule: Rule;
  readonly time: number;
  /** Counts up whenever something a screen shows has changed. */
  readonly revision: number;
  readonly scribes: readonly Scribe[];
  readonly tower: Copy;
  readonly couriers: readonly Courier[];
  readonly road: { readonly delay: number; readonly hard: boolean };
  /** Too many changes for one page: it takes no more. */
  readonly worn: boolean;
  step(seconds: number): void;
  /** Step in even paces, for tests and for stills. */
  run(seconds: number): void;
  /** A hand at a scribe's desk: scrape `removed` letters away at `at`, then write there. Returns how many letters went on the page. */
  edit(site: number, at: number, removed: number, written: string): number;
  setAway(site: number, away: boolean): void;
  setWriting(site: number, writing: boolean): void;
  setDelay(seconds: number): void;
  setHard(hard: boolean): void;
  verdict(): Verdict;
  tally(): Tally;
  /** What has happened since this was last asked. */
  happenings(): Happening[];
  /** What others (and the scribe's own unprompted hand) have done to a scribe's page since this was last asked. */
  effects(site: number): Effect[];
}

/** A short mark of a text: the same text always gives the same mark. (FNV-1a, folded to four hex digits.) */
export function mark(text: string) {
  let hash = 0x811c9dc5;
  for (let at = 0; at < text.length; at += 1) {
    hash ^= text.charCodeAt(at);
    hash = Math.imul(hash, 0x01000193);
  }
  return ((hash ^ (hash >>> 16)) & 0xffff).toString(16).padStart(4, '0');
}

/** The keys a scribe strikes to set a line down: null is a letter scraped away. One slip of the pen in each line, put right at once. */
export function keystrokes(line: string, rng: () => number, fresh: boolean): (string | null)[] {
  const keys: (string | null)[] = fresh ? [] : ['\n'];
  const slip = 5 + Math.floor(rng() * Math.max(1, line.length - 12));
  const lettered = (at: number) => /[a-z]/.test(line[at] ?? '');
  for (let at = 0; at < line.length; at += 1) {
    if (at === slip && lettered(at) && lettered(at + 1)) keys.push(line[at + 1] as string, line[at] as string, null, null);
    keys.push(line[at] as string);
  }
  return keys;
}

const name = (stamp: Stamp) => stamp.seq * 16 + stamp.site;

/** Move a place on the page to follow a change made by someone else: a letter written exactly there goes after it. */
export function follow(place: number, effect: Effect) {
  if (effect.index >= place) return place;
  return effect.kind === 'insert' ? place + 1 : place - 1;
}

interface Desk {
  site: number;
  name: string;
  short: string;
  copy: Copy;
  away: boolean;
  writing: boolean;
  spent: boolean;
  /** Changes written and not yet sent. */
  outbox: Op[];
  flushAt: number;
  rollAt: number;
  /** Since when this scribe has been at the table without a break. */
  since: number;
  /** Just back from a ride, or holding changes back for one that never came: the next roll-call asks for everything. */
  home: boolean;
  /** Not before when this desk may next ask out of turn, and the tower may next ask this desk. */
  askAt: number;
  askedAt: number;
  /** The line being written: the keys to strike, and how many have been. */
  hand: { keys: (string | null)[]; at: number } | null;
  /**
   * Where the scribe's own pen stands on the page, once it has written anything. It stays after the scribe's own
   * last letter whatever the others do around it, as a hand does, so each scribe's lines grow in one place.
   */
  pen: number | null;
  line: number;
  keyAt: number;
  effects: Effect[];
  /** When the last page on the way to, and from, this desk is due: on a fair road nothing overtakes. */
  due: [number, number];
}

export function createScriptorium(seed: number, rule: Rule = 'book'): Scriptorium {
  const rng = mulberry32(seed);
  const make = rule === 'book' ? createCopy : createPlainCopy;

  // The page as it was found: the same changes given to every copy, so they begin as one.
  const found = make(0, SITES);
  const opening = [...OPENING].map((letter, at) => found.insert(at, letter));
  const begin = (site: number) => {
    const copy = make(site, SITES);
    for (const op of opening) copy.apply(op);
    return copy;
  };

  const tower = begin(TOWER);
  const desks: Desk[] = SCRIBES.map((scribe, index) => ({
    ...scribe,
    copy: begin(scribe.site),
    away: false,
    writing: false,
    spent: false,
    outbox: [],
    flushAt: 0,
    rollAt: ROLL * (0.4 + index * 0.3),
    since: 0,
    home: false,
    askAt: 0,
    askedAt: 0,
    hand: null,
    pen: null,
    line: 0,
    keyAt: 0,
    effects: [],
    due: [0, 0],
  }));
  const deskOf = (site: number) => {
    const desk = desks[site - 1];
    if (!desk) throw new RangeError(`no scribe ${site}`);
    return desk;
  };

  const road = { delay: 0.6, hard: false };
  let time = 0;
  let revision = 0;
  let couriers: Courier[] = [];
  let issued = 0;
  const counts = { made: 0, sent: 0, carried: 0, lost: 0 };
  /** When each change was written, and whether its writer was at the table. */
  const born = new Map<number, number>();
  const reaches: number[] = [];
  let told: Happening[] = [];
  /** Since when the copies at the table have not all read the same (or -1 while they do). */
  let unsettled = -1;
  let saidSplit = false;
  /** What the tower itself held at each scribe's last roll-call. */
  const atLastRoll: (number[] | null)[] = desks.map(() => null);

  const tell = (text: string) => {
    told.push({ time, text });
    revision += 1;
  };

  const send = (from: number, to: number, errand: Errand, ops: readonly Op[], more?: Pick<Courier, 'vector' | 'echo' | 'home'>) => {
    const desk = deskOf(from === TOWER ? to : from);
    const way = from === TOWER ? 1 : 0;
    const dispatch = (again: boolean) => {
      let arrives = time + road.delay * (road.hard ? 0.4 + 1.6 * rng() : 0.85 + 0.3 * rng());
      if (!road.hard) {
        arrives = Math.max(arrives, (desk.due[way] as number) + 0.002);
        desk.due[way] = arrives;
      }
      issued += 1;
      const courier: Courier = { id: issued, from, to, errand, ops, ...more, sent: time, arrives, again };
      if (road.hard && rng() < LOSS) courier.lostAt = 0.25 + 0.5 * rng();
      couriers.push(courier);
      counts.sent += 1;
    };
    dispatch(false);
    if (road.hard && errand === 'news' && rng() < TWICE) dispatch(true);
  };

  /** A change a scribe has just made on their own copy. `unprompted`: by the scribe alone, not by a hand at the desk. */
  const wrote = (desk: Desk, op: Op, effect: Effect, unprompted: boolean) => {
    desk.outbox.push(op);
    counts.made += 1;
    // (Only changes written at the table count towards how long a change takes to get round.)
    if (!desk.away) born.set(name(op), time);
    if (unprompted) desk.effects.push(effect);
    else if (desk.pen !== null) desk.pen = follow(desk.pen, effect);
    revision += 1;
  };

  const takeIn = (desk: Desk, ops: readonly Op[]) => {
    for (const op of ops) {
      const fresh = !desk.copy.has(op);
      const effects = desk.copy.apply(op);
      for (const effect of effects) {
        desk.effects.push(effect);
        if (desk.pen !== null) desk.pen = follow(desk.pen, effect);
      }
      if (effects.length > 0) revision += 1;
      const written = born.get(name(op));
      if (fresh && desk.copy.has(op) && written !== undefined && written >= desk.since) {
        reaches.push(time - written);
        if (reaches.length > 80) reaches.shift();
      }
    }
    // Something is being held back, so something earlier went astray: ask now, not at the next roll-call.
    // (After a short wait, in case it was only overtaken, and not again until an answer has had time to come.)
    if (desk.copy.held > 0 && time >= desk.askAt) {
      desk.askAt = time + 2.5 * road.delay + 0.3;
      desk.home = true;
      desk.rollAt = Math.min(desk.rollAt, time + 0.5 * road.delay + 0.1);
    }
  };

  const arrive = (courier: Courier) => {
    counts.carried += 1;
    if (courier.to === TOWER) {
      const fresh = courier.ops.filter((op) => !tower.has(op));
      for (const op of courier.ops) tower.apply(op);
      // Publish: every other scribe at the table is sent what the tower has not seen before.
      if (fresh.length > 0) {
        for (const desk of desks) if (desk.site !== courier.from && !desk.away) send(TOWER, desk.site, 'news', fresh);
      }
      if (courier.errand === 'roll' && courier.vector) {
        const before = atLastRoll[courier.from - 1];
        const lacking = tower.since(courier.vector);
        // What the tower held at this scribe's last roll-call was sent long ago: if it is still lacking, it was lost.
        const mend = courier.home ? lacking : lacking.filter((op) => before && op.seq <= (before[op.site] as number));
        const holds = tower.vector();
        atLastRoll[courier.from - 1] = holds;
        const answer: Pick<Courier, 'vector' | 'echo'> = { vector: holds };
        if (courier.echo !== undefined) answer.echo = courier.echo;
        send(TOWER, courier.from, 'answer', mend, answer);
      }
      // The tower holding changes back means a page to it was lost: it asks the scribe whose changes are missing.
      for (const site of tower.missing()) {
        const desk = desks[site - 1];
        if (!desk || desk.away || time < desk.askedAt) continue;
        desk.askedAt = time + 2.5 * road.delay + 0.3;
        send(TOWER, site, 'answer', [], { vector: tower.vector(), echo: Number.MAX_SAFE_INTEGER });
      }
      return;
    }
    const desk = deskOf(courier.to);
    takeIn(desk, courier.ops);
    if (courier.errand === 'answer' && courier.vector) {
      // Anything of this scribe's own that was sent before the roll was called, and that the tower still lacks, was lost.
      const called = courier.echo ?? 0;
      const lacking = desk.copy.since(courier.vector).filter((op) => op.site !== desk.site || op.seq <= called);
      if (lacking.length > 0) send(desk.site, TOWER, 'news', lacking);
    }
  };

  const strike = (desk: Desk) => {
    if (!desk.hand) {
      const line = (LINES[desk.site] ?? [])[desk.line];
      if (line === undefined) {
        desk.writing = false;
        desk.spent = true;
        return;
      }
      if (desk.copy.length + line.length + 1 > CAP) {
        desk.writing = false;
        tell(`${desk.short} lays down the quill: the page is full.`);
        return;
      }
      // A first line goes straight below the page as it was found (not at the foot, where another scribe may be mid-line).
      desk.pen ??= desk.copy.authors().lastIndexOf(0) + 1;
      desk.hand = { keys: keystrokes(line, rng, desk.copy.length === 0), at: 0 };
      desk.line += 1;
      tell(`${desk.short} begins a line: “${line.length > 30 ? `${line.slice(0, 29).trimEnd()}…` : line}”`);
    }
    const hand = desk.hand;
    const pen = desk.pen ?? 0;
    const key = hand.keys[hand.at];
    hand.at += 1;
    if (key === null) {
      // The pen may have nothing behind it, if a hand at the desk scraped the slip away first.
      if (pen > 0) {
        desk.pen = pen - 1;
        wrote(desk, desk.copy.remove(pen - 1), { kind: 'delete', index: pen - 1 }, true);
      }
    } else if (key !== undefined && desk.copy.length < CAP) {
      desk.pen = pen + 1;
      wrote(desk, desk.copy.insert(pen, key), { kind: 'insert', index: pen }, true);
    }
    if (hand.at < hand.keys.length) {
      desk.keyAt += (0.5 + rng()) / PACE;
      return;
    }
    desk.hand = null;
    desk.keyAt += 1.1 + 1.3 * rng();
    if ((LINES[desk.site] ?? [])[desk.line] === undefined) {
      desk.writing = false;
      desk.spent = true;
      tell(`${desk.short} has no more to set down on this page.`);
    }
  };

  const verdict = (): Verdict => {
    const held = tower.vector();
    const present = desks.filter((desk) => !desk.away);
    let owed = 0;
    const away: Verdict['away'] = [];
    for (const desk of desks) {
      const theirs = desk.copy.vector();
      let own = 0;
      let missed = 0;
      for (let site = 0; site < SITES; site += 1) {
        const gap = (theirs[site] as number) - (held[site] as number);
        if (gap > 0) own += gap;
        else missed -= gap;
      }
      if (desk.away) away.push({ site: desk.site, own, missed });
      else owed += own + missed;
    }
    const reads = tower.text();
    return {
      owed,
      split: owed === 0 && present.some((desk) => desk.copy.text() !== reads),
      away,
      marks: [...desks.map((desk) => mark(desk.copy.text())), mark(reads)],
    };
  };

  const tick = (seconds: number) => {
    time += seconds;
    for (const desk of desks) {
      while (desk.writing && time >= desk.keyAt && tower.kept < WORN) strike(desk);
      if (desk.away) continue;
      if (desk.outbox.length > 0 && time >= desk.flushAt) {
        send(desk.site, TOWER, 'news', desk.outbox);
        desk.outbox = [];
        desk.flushAt = time + FLUSH;
      }
      if (time >= desk.rollAt) {
        // (Whatever is written goes first, so that everything of this scribe's is on the road before the roll is called.)
        if (desk.outbox.length > 0) {
          send(desk.site, TOWER, 'news', desk.outbox);
          desk.outbox = [];
          desk.flushAt = time + FLUSH;
        }
        const holds = desk.copy.vector();
        const call: Pick<Courier, 'vector' | 'echo' | 'home'> = { vector: holds, echo: holds[desk.site] as number };
        if (desk.home) call.home = true;
        send(desk.site, TOWER, 'roll', [], call);
        desk.home = false;
        desk.rollAt = time + ROLL + 2 * road.delay;
      }
    }

    const due: Courier[] = [];
    const still: Courier[] = [];
    for (const courier of couriers) {
      if (courier.fell !== undefined) {
        // (A lost page lies where it fell for a moment, to be seen.)
        if (time < courier.fell + 0.7) still.push(courier);
        continue;
      }
      // A page for, or from, a scribe who has ridden out finds nobody.
      const gone = deskOf(courier.from === TOWER ? courier.to : courier.from).away;
      const span = courier.arrives - courier.sent;
      if (courier.lostAt !== undefined && time >= courier.sent + span * courier.lostAt) {
        courier.fell = time;
        counts.lost += 1;
        still.push(courier);
      } else if (time < courier.arrives) {
        still.push(courier);
      } else if (gone) {
        counts.lost += 1;
      } else {
        due.push(courier);
      }
    }
    couriers = still;
    due.sort((a, b) => a.arrives - b.arrives || a.id - b.id);
    for (const courier of due) arrive(courier);
    if (due.length > 0) revision += 1;

    // Say so when the table comes back to one reading after a while apart, and when it never will.
    const now = verdict();
    const settled = now.owed === 0 && !now.split && now.away.length === 0;
    if (now.split && !saidSplit) {
      saidSplit = true;
      tell('Every change has been delivered, and the copies read differently.');
    }
    if (!settled && unsettled < 0) unsettled = time;
    if (settled && unsettled >= 0) {
      if (time - unsettled > 4) tell('All four copies read the same again.');
      unsettled = -1;
      saidSplit = false;
    }
  };

  return {
    rule,
    get time() {
      return time;
    },
    get revision() {
      return revision;
    },
    scribes: desks.map((desk) => ({
      site: desk.site,
      name: desk.name,
      short: desk.short,
      copy: desk.copy,
      get away() {
        return desk.away;
      },
      get writing() {
        return desk.writing;
      },
      get spent() {
        return desk.spent;
      },
      get unsent() {
        return desk.outbox.length;
      },
    })),
    tower,
    get couriers() {
      return couriers;
    },
    road,
    get worn() {
      return tower.kept >= WORN;
    },

    step(seconds) {
      for (let left = Math.min(seconds, 1); left > 1e-9; left -= 0.05) tick(Math.min(left, 0.05));
    },

    run(seconds) {
      for (let pace = Math.round(seconds / 0.05); pace > 0; pace -= 1) tick(0.05);
    },

    edit(site, at, removed, written) {
      const desk = deskOf(site);
      if (tower.kept >= WORN) return 0;
      const from = Math.max(0, Math.min(at, desk.copy.length));
      for (let count = Math.min(removed, desk.copy.length - from); count > 0; count -= 1) {
        wrote(desk, desk.copy.remove(from), { kind: 'delete', index: from }, false);
      }
      const fits = written.slice(0, Math.max(0, CAP - desk.copy.length));
      for (let index = 0; index < fits.length; index += 1) {
        wrote(desk, desk.copy.insert(from + index, fits[index] as string), { kind: 'insert', index: from + index }, false);
      }
      return fits.length;
    },

    setAway(site, away) {
      const desk = deskOf(site);
      if (desk.away === away) return;
      if (away) {
        desk.away = true;
        tell(`${desk.short} rides out, with a copy of the page.`);
        return;
      }
      const absent = verdict().away.find((entry) => entry.site === site);
      desk.away = false;
      desk.since = time;
      desk.home = true;
      desk.rollAt = time;
      desk.flushAt = time + FLUSH;
      const changes = (count: number) => (count === 1 ? '1 change' : `${count} changes`);
      tell(`${desk.short} rides home: ${changes(absent?.own ?? 0)} to hand in, ${changes(absent?.missed ?? 0)} to take up.`);
    },

    setWriting(site, writing) {
      const desk = deskOf(site);
      if (desk.writing === writing || (writing && desk.spent)) return;
      desk.writing = writing;
      if (writing) desk.keyAt = time + 0.25 + 0.5 * rng();
      revision += 1;
    },

    setDelay(seconds) {
      road.delay = Math.max(0.05, Math.min(4, seconds));
      revision += 1;
    },

    setHard(hard) {
      if (road.hard === hard) return;
      road.hard = hard;
      tell(hard ? 'The road turns hard: pages will be lost, doubled and overtaken.' : 'The road is fair again.');
    },

    verdict,

    tally() {
      const copies = [...desks.map((desk) => desk.copy), tower];
      const sorted = reaches.slice().sort((a, b) => a - b);
      return {
        ...counts,
        twice: copies.reduce((sum, copy) => sum + copy.ignored, 0),
        held: copies.reduce((sum, copy) => sum + copy.held, 0),
        reach: sorted.length >= 8 ? (sorted[Math.floor(sorted.length / 2)] as number) : null,
      };
    },

    happenings() {
      const out = told;
      told = [];
      return out;
    },

    effects(site) {
      const desk = deskOf(site);
      const out = desk.effects;
      desk.effects = [];
      return out;
    },
  };
}
