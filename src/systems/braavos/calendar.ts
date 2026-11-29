// The ledger's dealings with the outside world: the OpenTimestamps calendars
// that carry a hash into Bitcoin, and the public block explorers that say
// what is in a block. Both are free and ask for no account.
//
// Nothing that comes back is believed. A calendar's answer is a proof, and is
// followed step by step like any other; an explorer's header is weighed for
// its work and compared with a second explorer's. Addresses are never taken
// from a proof: only the calendars and explorers named here are ever asked.

import { hex, unhex, type Bytes } from './bytes';
import { readHeader } from './bitcoin';
import { merge, readStamp, routesOf, type Route, type Stamp } from './stamp';

export const CALENDARS = ['https://alice.btc.calendar.opentimestamps.org', 'https://bob.btc.calendar.opentimestamps.org', 'https://finney.calendar.eternitywall.com'] as const;

export const EXPLORERS = [
  { name: 'mempool.space', api: 'https://mempool.space/api', page: 'https://mempool.space/block/' },
  { name: 'blockstream.info', api: 'https://blockstream.info/api', page: 'https://blockstream.info/block/' },
] as const;

const ACCEPT = 'application/vnd.opentimestamps.v1';
/** No answer wanted here is longer than this (the calendars' own client reads no more). */
const LONGEST = 10_000;

const say = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function ask(url: string, init: RequestInit = {}): Promise<{ status: number; bytes: Bytes }> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000), credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > LONGEST) throw new Error('The answer was longer than any real one');
  return { status: response.status, bytes };
}

/** A calendar's name without its address: "alice.btc.calendar.opentimestamps.org". */
export const nameOf = (calendar: string): string => calendar.replace(/^https:\/\//, '');

export interface Submitted {
  /** The calendars' proofs joined into one. Missing if none of them answered. */
  stamp?: Stamp;
  answers: { calendar: string; ok: boolean; why?: string }[];
}

/** Send a hash to every calendar. Each answers with a proof that ends in its promise to commit it to Bitcoin. */
export async function submit(message: Bytes): Promise<Submitted> {
  const taken = await Promise.all(
    CALENDARS.map(async (calendar) => {
      try {
        const { status, bytes } = await ask(`${calendar}/digest`, { method: 'POST', body: Uint8Array.from(message), headers: { Accept: ACCEPT, 'Content-Type': 'application/x-www-form-urlencoded' } });
        if (status !== 200) return { calendar, ok: false, why: `it answered ${status}` };
        return { calendar, ok: true, stamp: readStamp(bytes, message) };
      } catch (error) {
        return { calendar, ok: false, why: say(error) };
      }
    }),
  );
  let stamp: Stamp | undefined;
  for (const answer of taken) {
    if (!answer.stamp) continue;
    if (stamp) merge(stamp, answer.stamp);
    else stamp = answer.stamp;
  }
  return { ...(stamp ? { stamp } : {}), answers: taken.map(({ calendar, ok, why }) => ({ calendar, ok, ...(why ? { why } : {}) })) };
}

export type Asked = { state: 'sealed'; more: Stamp } | { state: 'waiting' } | { state: 'unreachable'; why: string };

/** Ask the calendar that made a promise whether it has kept it. If it has, it answers with the rest of the proof. */
export async function askCalendar(route: Route): Promise<Asked> {
  if (route.attestation.kind !== 'pending') return { state: 'unreachable', why: 'There is no promise here to ask after' };
  const calendar = CALENDARS.find((known) => route.attestation.kind === 'pending' && known === route.attestation.uri);
  if (!calendar) return { state: 'unreachable', why: 'The proof names a calendar this page does not know' };
  try {
    const { status, bytes } = await ask(`${calendar}/timestamp/${hex(route.message)}`, { headers: { Accept: ACCEPT } });
    if (status === 404) return { state: 'waiting' };
    if (status !== 200) return { state: 'unreachable', why: `It answered ${status}` };
    const more = readStamp(bytes, route.message);
    return routesOf(more).some((found) => found.attestation.kind === 'bitcoin') ? { state: 'sealed', more } : { state: 'waiting' };
  } catch (error) {
    // A calendar still waiting on Bitcoin answers "not found", and (unlike its other answers) that one comes without
    // leave for a web page to read it. A browser reports this exactly as it reports a calendar that is down. So the
    // calendar's front page is asked for, which a page may read: if that comes, the calendar is up, and still waiting.
    if (await reachable(calendar)) return { state: 'waiting' };
    return { state: 'unreachable', why: say(error) };
  }
}

async function reachable(calendar: string): Promise<boolean> {
  try {
    const response = await fetch(`${calendar}/`, { signal: AbortSignal.timeout(10_000), credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
    void response.body?.cancel();
    return response.ok;
  } catch {
    return false;
  }
}

export interface Sighting {
  explorer: string;
  /** The hash it gives for the block at that height. */
  hash?: string;
  why?: string;
}

/** What each public explorer says the hash of the block at a height is. */
export function askExplorers(height: number): Promise<Sighting[]> {
  return Promise.all(
    EXPLORERS.map(async ({ name, api }) => {
      try {
        const { status, bytes } = await ask(`${api}/block-height/${height}`);
        const hash = new TextDecoder().decode(bytes).trim();
        if (status !== 200 || !/^[0-9a-f]{64}$/.test(hash)) return { explorer: name, why: status === 404 ? 'It knows no such block' : `It answered ${status}` };
        return { explorer: name, hash };
      } catch (error) {
        return { explorer: name, why: say(error) };
      }
    }),
  );
}

/**
 * The header of the block at a height, fetched from the explorers. Each one's header must hash to the hash that
 * explorer gives for the height, and those that answer must agree. Returns the header as hexadecimal, and who gave it.
 */
export async function fetchHeader(height: number): Promise<{ header: string; from: string[] }> {
  const got = await Promise.all(
    EXPLORERS.map(async ({ name, api }) => {
      try {
        const { status, bytes } = await ask(`${api}/block-height/${height}`);
        const hash = new TextDecoder().decode(bytes).trim();
        if (status !== 200 || !/^[0-9a-f]{64}$/.test(hash)) return undefined;
        const answer = await ask(`${api}/block/${hash}/header`);
        const header = new TextDecoder().decode(answer.bytes).trim();
        if (answer.status !== 200 || !/^[0-9a-f]{160}$/.test(header)) return undefined;
        return readHeader(unhex(header)).hash === hash ? { name, header } : undefined;
      } catch {
        return undefined;
      }
    }),
  );
  const answered = got.filter((answer) => answer !== undefined);
  const [first] = answered;
  if (!first) throw new Error(`No explorer could give the header of block ${height}`);
  if (answered.some((answer) => answer.header !== first.header)) throw new Error(`The explorers do not agree on block ${height}`);
  return { header: first.header, from: answered.map((answer) => answer.name) };
}
