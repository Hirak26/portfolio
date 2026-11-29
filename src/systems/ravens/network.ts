// The raven network: a partitioned log and the flock that reads it, in the
// manner of Kafka. Castles send ravens (messages); each raven is filed, by
// the house it concerns (its key), into one of several roosts (partitions),
// where it waits in order; rookeries (the consumers of one group) share the
// roosts out between them, read each in order, pass what they read to the
// Citadel's archive (a slower system downstream), and record how far they
// have got (committed offsets).
//
// Everything a visitor can do to it has a real counterpart:
// - burn a rookery: a consumer dies. Nobody knows until its heartbeats have
//   been missed; then the group rebalances, and whoever inherits its roosts
//   starts from the last recorded place, so ravens read but not yet recorded
//   are read again. That is at-least-once delivery, and why consumers must
//   tolerate duplicates.
// - raise a rookery: a consumer joins, the group rebalances, and it takes a
//   fair share of the roosts with as few as possible changing hands.
// - war: the castles send far more than the flock can read. The roosts fill
//   (lag). Nothing is lost while the backlog is younger than the retention
//   limit; past that, the oldest unread ravens are gone.
// - snow: the archive slows. Each rookery's hands fill, and it stops taking
//   more from its roosts until they empty (backpressure), so the slowness
//   backs up into the log, which is built to hold it, instead of into memory.
//
// The simulation is deterministic for a given seed and advances in small
// steps of time. Nothing here touches the screen.

import { mulberry32 } from '../../world/math/rng';

export const NETWORK = {
  roosts: 6,
  /** Houses that ravens concern. A house's ravens always go to the same roost, so they stay in order. */
  houses: 24,
  /** Ravens sent a second across all castles, in peace. */
  sendRate: 60,
  /** In war, this many times as many. */
  warFactor: 2.4,
  /** Ravens a second one rookery can take from its roosts. */
  readRate: 26,
  /** Ravens a second the archive accepts from one rookery; in snow, this fraction of that. */
  archiveRate: 30,
  snowFactor: 0.3,
  /** Ravens a rookery will hold, read but not yet archived, before it stops reading. */
  hands: 36,
  /** Seconds between a rookery recording how far it has got. */
  commitEvery: 1,
  /** Seconds of missed heartbeats before the group gives a rookery up for dead. */
  sessionTimeout: 3,
  /** Seconds the whole group stops reading while roosts are reassigned. */
  rebalancePause: 1.2,
  /** Unread ravens a roost keeps. Older ones are discarded, read or not. */
  retention: 420,
  maxRookeries: 5,
} as const;

interface Raven {
  id: number;
  house: number;
  offset: number;
  sentAt: number;
  deliveries: number;
}

interface Roost {
  /** Ravens from `base` on; those already recorded as read are dropped from the front. */
  log: Raven[];
  base: number;
  /** One past the newest raven. */
  end: number;
  /** How far its reader has recorded reading. */
  committed: number;
  taken: number;
  owner: number | null;
}

interface Rookery {
  id: number;
  alive: boolean;
  diedAt: number | null;
  /** Where it will read next in each roost it holds, and how far the archive has taken what it read. */
  position: Map<number, number>;
  archived: Map<number, number>;
  /** Read, waiting for the archive. */
  held: { raven: Raven; roost: number }[];
  readBudget: number;
  archiveBudget: number;
  nextRoost: number;
  lastCommit: number;
  paused: boolean;
}

export type GroupState = 'steady' | 'unnoticed' | 'rebalancing';

export interface NetworkView {
  time: number;
  state: GroupState;
  war: boolean;
  snow: boolean;
  /** `taken` counts every raven ever read from the roost (for drawing them leaving it). */
  roosts: { end: number; committed: number; lag: number; taken: number; owner: number | null; ownerAlive: boolean }[];
  rookeries: { id: number; alive: boolean; holds: number[]; held: number; paused: boolean }[];
  totals: { sent: number; archived: number; twice: number; lost: number };
  /** Ravens a second, over the last second or so. */
  rates: { sent: number; archived: number };
  /** Seconds from sending to archiving, over recent ravens. */
  latency: { median: number; worst: number };
  lag: number;
}

export interface NetworkEvent {
  time: number;
  /** For the page to show: what happened, in a sentence. */
  text: string;
  kind: 'burned' | 'noticed' | 'rebalanced' | 'raised' | 'twice' | 'lost' | 'paused' | 'resumed' | 'war' | 'snow';
}

export interface Network {
  /** Advance `dt` seconds. */
  step(dt: number): void;
  view(): NetworkView;
  /** Events since the last call. */
  drain(): NetworkEvent[];
  /** Kill a rookery (the one given, or the one holding most). Returns its id, or null if only one is left. */
  burn(id?: number): number | null;
  /** A new rookery joins the group. Returns its id, or null if the group is full. */
  raise(): number | null;
  setWar(on: boolean): void;
  setSnow(on: boolean): void;
  /** The order in which each house's ravens reached the archive for the first time: for checking that order is kept. */
  readonly arrivals: ReadonlyMap<number, number[]>;
}

/**
 * Share roosts among rookeries so that none holds more than one more than
 * another, moving as few as possible from where they were (a sticky
 * assignment). `before` gives each roost's present owner, or null.
 */
export function assign(before: readonly (number | null)[], alive: readonly number[]): (number | null)[] {
  if (alive.length === 0) return before.map(() => null);
  const after: (number | null)[] = before.map((owner) => (owner !== null && alive.includes(owner) ? owner : null));
  const count = new Map<number, number>(alive.map((id) => [id, 0]));
  for (const owner of after) if (owner !== null) count.set(owner, (count.get(owner) as number) + 1);
  const most = Math.ceil(before.length / alive.length);
  const least = Math.floor(before.length / alive.length);

  // Anyone holding more than a fair share gives up the surplus…
  for (let roost = after.length - 1; roost >= 0; roost--) {
    const owner = after[roost];
    if (owner === null || owner === undefined) continue;
    if ((count.get(owner) as number) > most) {
      after[roost] = null;
      count.set(owner, (count.get(owner) as number) - 1);
    }
  }
  // …and if some would still be left short once the unheld roosts are dealt out, those at the upper limit give one more.
  const fewest = () => alive.reduce((a, b) => ((count.get(b) as number) < (count.get(a) as number) ? b : a));
  const unheld = () => after.filter((owner) => owner === null).length;
  const short = () => alive.reduce((sum, id) => sum + Math.max(0, least - (count.get(id) as number)), 0);
  for (let roost = after.length - 1; roost >= 0 && short() > unheld(); roost--) {
    const owner = after[roost];
    if (owner === null || owner === undefined) continue;
    if ((count.get(owner) as number) > least) {
      after[roost] = null;
      count.set(owner, (count.get(owner) as number) - 1);
    }
  }
  // Unheld roosts go to whoever holds fewest.
  for (let roost = 0; roost < after.length; roost++) {
    if (after[roost] !== null) continue;
    const to = fewest();
    after[roost] = to;
    count.set(to, (count.get(to) as number) + 1);
  }
  return after;
}

export function createNetwork(seed = 7): Network {
  const rng = mulberry32(seed);
  let time = 0;
  let nextId = 1;
  let nextRookery = 0;
  let war = false;
  let snow = false;
  let state: GroupState = 'steady';
  let rebalanceAt = Infinity;
  let sendBudget = 0;

  const roosts: Roost[] = Array.from({ length: NETWORK.roosts }, () => ({ log: [], base: 0, end: 0, committed: 0, taken: 0, owner: null }));
  const rookeries: Rookery[] = [];
  const totals = { sent: 0, archived: 0, twice: 0, lost: 0 };
  const events: NetworkEvent[] = [];
  const arrivals = new Map<number, number[]>();
  const latencies: number[] = [];
  const recent: { time: number; sent: number; archived: number }[] = [];
  const say = (kind: NetworkEvent['kind'], text: string) => events.push({ time, kind, text });

  const join = (): Rookery => {
    const rookery: Rookery = {
      id: nextRookery++,
      alive: true,
      diedAt: null,
      position: new Map(),
      archived: new Map(),
      held: [],
      readBudget: 0,
      archiveBudget: 0,
      nextRoost: 0,
      lastCommit: time,
      paused: false,
    };
    rookeries.push(rookery);
    return rookery;
  };

  const living = () => rookeries.filter((rookery) => rookery.alive);
  const byId = (id: number | null) => rookeries.find((rookery) => rookery.id === id) ?? null;

  /** Record how far the archive has taken what this rookery read. */
  const commit = (rookery: Rookery) => {
    for (const [roost, upTo] of rookery.archived) {
      const r = roosts[roost] as Roost;
      if (r.owner !== rookery.id || upTo <= r.committed) continue;
      r.committed = upTo;
      // What is recorded as read need not be kept.
      const drop = Math.min(r.log.length, r.committed - r.base);
      if (drop > 0) {
        r.log.splice(0, drop);
        r.base += drop;
      }
    }
    rookery.lastCommit = time;
  };

  /** Deal the roosts out among the living, and start each new holder from the last recorded place. */
  const rebalance = () => {
    const before = roosts.map((roost) => roost.owner);
    const after = assign(
      before,
      living().map((rookery) => rookery.id),
    );
    let moved = 0;
    after.forEach((owner, i) => {
      const roost = roosts[i] as Roost;
      if (owner === roost.owner) return;
      moved++;
      const from = byId(roost.owner);
      if (from) {
        from.position.delete(i);
        from.archived.delete(i);
        // Whatever it had in hand from this roost is dropped: the new holder will read it again.
        from.held = from.held.filter((item) => item.roost !== i);
      }
      roost.owner = owner;
      const to = byId(owner);
      to?.position.set(i, roost.committed);
      to?.archived.set(i, roost.committed);
    });
    state = 'steady';
    say('rebalanced', `The flock is reassigned: ${moved} ${moved === 1 ? 'roost changes' : 'roosts change'} hands among ${living().length} ${living().length === 1 ? 'rookery' : 'rookeries'}.`);
  };

  const beginRebalance = () => {
    // Before roosts change hands, everyone records where they have got to.
    for (const rookery of living()) commit(rookery);
    state = 'rebalancing';
    rebalanceAt = time + NETWORK.rebalancePause;
  };

  // Three rookeries to begin with, already settled.
  for (let i = 0; i < 3; i++) join();
  rebalance();
  events.length = 0;

  return {
    arrivals,
    step(dt) {
      time += dt;

      // ---- The castles send ---------------------------------------------------
      sendBudget += NETWORK.sendRate * (war ? NETWORK.warFactor : 1) * dt * (0.75 + rng() * 0.5);
      let sent = 0;
      while (sendBudget >= 1) {
        sendBudget -= 1;
        const house = Math.floor(rng() * NETWORK.houses);
        const roost = roosts[house % NETWORK.roosts] as Roost;
        roost.log.push({ id: nextId++, house, offset: roost.end, sentAt: time, deliveries: 0 });
        roost.end++;
        sent++;
      }
      totals.sent += sent;

      // ---- Retention: a roost keeps only so many unread ravens ------------------
      let lostNow = 0;
      roosts.forEach((roost, i) => {
        const over = roost.end - roost.base - NETWORK.retention;
        if (over <= 0) return;
        roost.log.splice(0, over);
        roost.base += over;
        if (roost.base > roost.committed) {
          lostNow += roost.base - roost.committed;
          roost.committed = roost.base;
          // Its reader finds its place gone, and starts from the oldest raven still there.
          const owner = byId(roost.owner);
          if (owner && (owner.position.get(i) ?? 0) < roost.base) owner.position.set(i, roost.base);
          if (owner && (owner.archived.get(i) ?? 0) < roost.base) owner.archived.set(i, roost.base);
        }
      });
      if (lostNow > 0) {
        if (totals.lost === 0 || Math.floor((totals.lost + lostNow) / 100) > Math.floor(totals.lost / 100)) {
          say('lost', 'A roost is full. Its oldest ravens are discarded unread: the flock fell further behind than the log keeps.');
        }
        totals.lost += lostNow;
      }

      // ---- The group notices its dead, and reassigns -----------------------------
      if (state === 'unnoticed') {
        const dead = rookeries.find((rookery) => !rookery.alive && rookery.diedAt !== null && roosts.some((roost) => roost.owner === rookery.id));
        if (dead && time - (dead.diedAt as number) >= NETWORK.sessionTimeout) {
          say('noticed', `No word from rookery ${dead.id + 1} for ${NETWORK.sessionTimeout} seconds. The flock gives it up and begins to reassign its roosts.`);
          beginRebalance();
        }
      }
      if (state === 'rebalancing' && time >= rebalanceAt) rebalance();

      // ---- The rookeries read, and the archive takes what they hold ----------------
      let archived = 0;
      let twiceNow = 0;
      for (const rookery of rookeries) {
        if (!rookery.alive) continue;

        // Reading stops while roosts are being reassigned, and while its hands are full.
        const was = rookery.paused;
        rookery.paused = rookery.held.length >= NETWORK.hands;
        if (rookery.paused && !was) say('paused', `Rookery ${rookery.id + 1} has its hands full and stops reading until the archive catches up.`);
        if (!rookery.paused && was && rookery.held.length < NETWORK.hands / 2) say('resumed', `Rookery ${rookery.id + 1} is reading again.`);

        const mine = roosts.map((roost, i) => (roost.owner === rookery.id ? i : -1)).filter((i) => i >= 0);
        if (state !== 'rebalancing' && mine.length > 0) {
          rookery.readBudget = Math.min(rookery.readBudget + NETWORK.readRate * dt, NETWORK.readRate * 0.5);
          let idle = 0;
          while (rookery.readBudget >= 1 && rookery.held.length < NETWORK.hands && idle < mine.length) {
            const i = mine[rookery.nextRoost % mine.length] as number;
            rookery.nextRoost++;
            const roost = roosts[i] as Roost;
            const at = rookery.position.get(i) ?? roost.committed;
            if (at >= roost.end) {
              idle++;
              continue;
            }
            idle = 0;
            rookery.held.push({ raven: roost.log[at - roost.base] as Raven, roost: i });
            rookery.position.set(i, at + 1);
            roost.taken++;
            rookery.readBudget -= 1;
          }
        }

        rookery.archiveBudget = Math.min(rookery.archiveBudget + NETWORK.archiveRate * (snow ? NETWORK.snowFactor : 1) * dt, NETWORK.archiveRate * 0.5);
        while (rookery.archiveBudget >= 1 && rookery.held.length > 0) {
          const { raven, roost } = rookery.held.shift() as { raven: Raven; roost: number };
          rookery.archiveBudget -= 1;
          raven.deliveries++;
          rookery.archived.set(roost, raven.offset + 1);
          archived++;
          if (raven.deliveries === 1) {
            const order = arrivals.get(raven.house) ?? [];
            order.push(raven.id);
            arrivals.set(raven.house, order);
            latencies.push(time - raven.sentAt);
            if (latencies.length > 240) latencies.shift();
          } else {
            twiceNow++;
          }
        }
        if (time - rookery.lastCommit >= NETWORK.commitEvery) commit(rookery);
      }
      totals.archived += archived;
      if (twiceNow > 0) {
        if (totals.twice === 0) say('twice', 'Some ravens reach the archive a second time: they had been read, but not yet recorded as read, when their rookery burned.');
        totals.twice += twiceNow;
      }

      recent.push({ time, sent, archived });
      while (recent.length > 0 && (recent[0] as { time: number }).time < time - 1.5) recent.shift();
    },
    view() {
      const span = Math.max(0.2, recent.length > 1 ? time - (recent[0] as { time: number }).time : 1);
      const sorted = [...latencies].sort((a, b) => a - b);
      const lags = roosts.map((roost) => roost.end - roost.committed);
      return {
        time,
        state,
        war,
        snow,
        roosts: roosts.map((roost, i) => ({
          end: roost.end,
          committed: roost.committed,
          lag: lags[i] as number,
          taken: roost.taken,
          owner: roost.owner,
          ownerAlive: byId(roost.owner)?.alive ?? false,
        })),
        rookeries: rookeries
          .filter((rookery) => rookery.alive || roosts.some((roost) => roost.owner === rookery.id))
          .map((rookery) => ({
            id: rookery.id,
            alive: rookery.alive,
            holds: roosts.map((roost, i) => (roost.owner === rookery.id ? i : -1)).filter((i) => i >= 0),
            held: rookery.held.length,
            paused: rookery.paused,
          })),
        totals: { ...totals },
        rates: {
          sent: recent.reduce((sum, entry) => sum + entry.sent, 0) / span,
          archived: recent.reduce((sum, entry) => sum + entry.archived, 0) / span,
        },
        latency: { median: sorted[Math.floor(sorted.length / 2)] ?? 0, worst: sorted[Math.floor(sorted.length * 0.99)] ?? 0 },
        lag: lags.reduce((sum, lag) => sum + lag, 0),
      };
    },
    drain() {
      return events.splice(0, events.length);
    },
    burn(id) {
      const alive = living();
      if (alive.length <= 1) return null;
      const target =
        (id !== undefined ? alive.find((rookery) => rookery.id === id) : undefined) ??
        alive.reduce((a, b) => (roosts.filter((roost) => roost.owner === b.id).length > roosts.filter((roost) => roost.owner === a.id).length ? b : a));
      target.alive = false;
      target.diedAt = time;
      target.held = [];
      target.paused = false;
      if (state === 'steady') state = 'unnoticed';
      say('burned', `Rookery ${target.id + 1} burns. Its roosts go unread, and for now nobody knows.`);
      return target.id;
    },
    raise() {
      if (living().length >= NETWORK.maxRookeries) return null;
      const rookery = join();
      say('raised', `Rookery ${rookery.id + 1} is raised and asks to join. The flock stops to reassign.`);
      beginRebalance();
      return rookery.id;
    },
    setWar(on) {
      if (on !== war) say('war', on ? 'War. The castles send more ravens than the flock can read.' : 'The war ends, and the castles send as they did.');
      war = on;
    },
    setSnow(on) {
      if (on !== snow) say('snow', on ? 'Snow on the Citadel road. The archive takes ravens at a third of its pace.' : 'The road to the Citadel clears.');
      snow = on;
    },
  };
}
