// The Iron Bank's ledger: a short chain of entries, each naming the one
// before it by its hash, and each sealed in the Bitcoin blockchain.
//
// An entry says: on this day, this thing had this fingerprint. The thing is
// either a file (its SHA-256) or the record this site is written from (the
// root of a Merkle tree over its passages). The entry's own number is the
// SHA-256 of its bytes, and those bytes include the number of the entry
// before, so to change an old entry is to change every number after it.
// That makes the ledger hard to rewrite quietly. What makes it hard to
// rewrite at all is the seal: each number was sent to the OpenTimestamps
// calendars, which committed it to a Bitcoin block, and the proof of that is
// kept beside the entry.
//
// Everything here is checking, and all of it runs in the page: `audit` takes
// the ledger as written and believes none of it.

import { base64, big, hex, join, same, unbase64, unhex, utf8, type Bytes } from './bytes';
import { LEAST_WORK, readHeader, type Header } from './bitcoin';
import { leafOf, rootOf } from './merkle';
import { sha256 } from './sha256';
import { readStamp, routesOf, writeProofFile, writeStamp, type Route, type Stamp } from './stamp';

/** What begins every entry's bytes, so that an entry's hash can never be mistaken for a hash of anything else. */
export const PREAMBLE = utf8('House Modi ledger 1\n');
export const KINDS = { file: 1, record: 2 } as const;
export type Kind = keyof typeof KINDS;
export const NOTHING_BEFORE = '0'.repeat(64);

export interface Entry {
  /** Its place in the ledger, from 1. */
  n: number;
  /** The day it was written, as its writer says (YYYY-MM-DD). What can be checked is the seal's time, not this. */
  when: string;
  kind: Kind;
  /** What was sealed, in plain words. */
  what: string;
  /** The fingerprint sealed: a file's SHA-256, or the Merkle root of the record. Hexadecimal. */
  mark: string;
  /** The number of the entry before, or zeros for the first. */
  prev: string;
  /** This entry's number: the SHA-256 of its bytes. */
  id: string;
  /** The OpenTimestamps proof that starts from the number, in base64. */
  proof?: string;
  /** For the record: each passage's name and leaf hash, as sealed. */
  leaves?: { id: string; leaf: string }[];
  /** For a file: what it was called and how long it was. */
  file?: { name: string; bytes: number };
}

export interface Ledger {
  entries: Entry[];
  /** The headers of the Bitcoin blocks the proofs end in, by height, as hexadecimal. */
  blocks: { [height: string]: string };
}

/**
 * An entry's bytes. Each field has a fixed length or its length before it, so no two entries share their bytes, and
 * the fingerprint comes last: a proof can then lead from a file's own hash to the entry by putting `before` in
 * front of it and hashing.
 */
export function bytesOf(entry: Pick<Entry, 'n' | 'when' | 'kind' | 'what' | 'mark' | 'prev'>): { before: Bytes; bytes: Bytes } {
  const when = utf8(entry.when);
  const what = utf8(entry.what);
  const mark = unhex(entry.mark);
  const prev = unhex(entry.prev);
  if (mark.length !== 32 || prev.length !== 32) throw new Error('A fingerprint is 32 bytes');
  const before = join(PREAMBLE, big(entry.n, 4), prev, [KINDS[entry.kind]], big(when.length, 2), when, big(what.length, 2), what);
  return { before, bytes: join(before, mark) };
}

export const idOf = (entry: Pick<Entry, 'n' | 'when' | 'kind' | 'what' | 'mark' | 'prev'>): string => hex(sha256(bytesOf(entry).bytes));

/** Write the next entry of a ledger. */
export function append(ledger: Ledger, next: Pick<Entry, 'when' | 'kind' | 'what' | 'mark'> & Pick<Entry, 'leaves' | 'file'>): Entry {
  const last = ledger.entries.at(-1);
  const written = { n: ledger.entries.length + 1, when: next.when, kind: next.kind, what: next.what, mark: next.mark, prev: last ? last.id : NOTHING_BEFORE };
  const entry: Entry = { ...written, id: idOf(written), ...(next.leaves ? { leaves: next.leaves } : {}), ...(next.file ? { file: next.file } : {}) };
  ledger.entries.push(entry);
  return entry;
}

/** The leaf a passage of the record makes: its name and its words, and nothing about how it is shown. */
export const leafBytes = (passage: { id: string; text: string }): Bytes => utf8(JSON.stringify([passage.id, passage.text]));

export const leavesOf = (passages: readonly { id: string; text: string }[]): { id: string; leaf: string }[] =>
  passages.map((passage) => ({ id: passage.id, leaf: hex(leafOf(leafBytes(passage))) }));

export const rootOfLeaves = (leaves: readonly { leaf: string }[]): string => hex(rootOf(leaves.map((entry) => unhex(entry.leaf))));

/** A proof that ends in a Bitcoin block whose header is held here and has been weighed. */
export interface Seal {
  height: number;
  header: Header;
  route: Route;
}

/** Something found wrong with an entry, and which of the checks found it. */
export interface Fault {
  about: 'number' | 'link' | 'record' | 'proof';
  says: string;
}

export interface Checked {
  entry: Entry;
  bytes: Bytes;
  /** The bytes before the fingerprint. */
  before: Bytes;
  /** Everything found wrong with it. Empty when every check passed. */
  faults: Fault[];
  stamp?: Stamp;
  /** Its seals in Bitcoin, earliest block first. */
  seals: Seal[];
  /** Calendars that have taken it and not yet said which block it is in. */
  waiting: Route[];
  /** For an entry with no seal of its own yet: the first later entry that has one. That entry names this one through the chain, so its seal covers both. */
  coveredBy?: number;
}

export interface Audit {
  entries: Checked[];
  /** Whether nothing at all was found wrong. */
  sound: boolean;
  /** How many things were found wrong, over all the entries. */
  faults: number;
}

/**
 * Weigh one way through a proof that ends in a Bitcoin block, against that block's header: the steps must arrive at
 * the header's Merkle root, and the header must carry real proof of work.
 */
export function weigh(route: Route, written: string | undefined): { seal: Seal; fault?: undefined } | { seal?: undefined; fault: string } {
  if (route.attestation.kind !== 'bitcoin') return { fault: 'This is not a proof that ends in Bitcoin.' };
  const { height } = route.attestation;
  if (!written) return { fault: `Its proof ends in Bitcoin block ${height}, whose header is not kept here.` };
  let header: Header;
  try {
    header = readHeader(unhex(written));
  } catch {
    return { fault: `What is kept for block ${height} is not a block header.` };
  }
  if (!same(header.merkleRoot, route.message)) return { fault: `Its proof does not arrive at the Merkle root of block ${height}.` };
  if (!header.proven) return { fault: `The header kept for block ${height} does not meet its own target.` };
  if (header.work < LEAST_WORK) return { fault: `The header kept for block ${height} shows too little work: less than any Bitcoin block has since 2020, and this ledger was begun in 2026.` };
  return { seal: { height, header, route } };
}

/** Check a ledger from nothing: every number, every link, every proof, every block. */
export function audit(ledger: Ledger): Audit {
  const entries: Checked[] = [];
  let before = NOTHING_BEFORE;
  ledger.entries.forEach((entry, at) => {
    const faults: Fault[] = [];
    let bytes: { before: Bytes; bytes: Bytes } = { before: new Uint8Array(0), bytes: new Uint8Array(0) };
    try {
      bytes = bytesOf(entry);
      if (hex(sha256(bytes.bytes)) !== entry.id) faults.push({ about: 'number', says: 'Its bytes do not hash to its number: it has been changed since it was written.' });
    } catch {
      faults.push({ about: 'number', says: 'It is not written as an entry should be.' });
    }
    if (entry.n !== at + 1) faults.push({ about: 'link', says: `It says it is entry ${entry.n}, and stands at ${at + 1}.` });
    if (entry.prev !== before) faults.push({ about: 'link', says: at === 0 ? 'The first entry names an entry before it.' : 'It does not name the entry before it.' });
    before = entry.id;

    if (entry.kind === 'record') {
      if (!entry.leaves) faults.push({ about: 'record', says: 'The passages it sealed are not listed.' });
      else if (rootOfLeaves(entry.leaves) !== entry.mark) faults.push({ about: 'record', says: 'The passages listed do not fold up to the root it sealed.' });
    }

    const checked: Checked = { entry, bytes: bytes.bytes, before: bytes.before, faults, seals: [], waiting: [] };
    if (entry.proof) {
      try {
        const stamp = readStamp(unbase64(entry.proof), unhex(entry.id));
        checked.stamp = stamp;
        for (const route of routesOf(stamp)) {
          if (route.attestation.kind === 'pending') checked.waiting.push(route);
          if (route.attestation.kind !== 'bitcoin') continue;
          const weighed = weigh(route, ledger.blocks[String(route.attestation.height)]);
          if (weighed.seal) checked.seals.push(weighed.seal);
          else faults.push({ about: 'proof', says: weighed.fault });
        }
        checked.seals.sort((a, b) => a.height - b.height);
      } catch (error) {
        faults.push({ about: 'proof', says: `Its proof cannot be read: ${error instanceof Error ? error.message : String(error)}` });
      }
    }
    entries.push(checked);
  });

  // A sealed entry vouches for every entry before it, since its number is built on theirs.
  let covering: number | undefined;
  for (let at = entries.length - 1; at >= 0; at--) {
    const checked = entries[at] as Checked;
    if (checked.seals.length > 0 && checked.faults.length === 0) covering = checked.entry.n;
    else if (covering !== undefined) checked.coveredBy = covering;
  }

  const faults = entries.reduce((sum, checked) => sum + checked.faults.length, 0);
  return { entries, sound: faults === 0, faults };
}

/** The entry that sealed a file with this fingerprint, if there is one. */
export const findFile = (ledger: Ledger, fingerprint: string): Entry | undefined =>
  ledger.entries.find((entry) => entry.kind === 'file' && entry.mark === fingerprint.toLowerCase());

/** The newest sealing of the record. */
export const lastRecord = (ledger: Ledger): Entry | undefined => ledger.entries.findLast((entry) => entry.kind === 'record');

/**
 * A file entry's proof as the OpenTimestamps tools expect it beside the file: from the file's own SHA-256, through
 * the entry's bytes, and on by the entry's proof. With it, the seal can be checked without this site.
 */
export function proofFileFor(checked: Checked): Bytes {
  if (checked.entry.kind !== 'file' || !checked.stamp) throw new Error('Only a sealed file has a proof file');
  const digest = unhex(checked.entry.mark);
  const stamp: Stamp = {
    message: digest,
    attestations: [],
    ops: [{ op: { name: 'prepend', with: checked.before }, then: { message: checked.bytes, attestations: [], ops: [{ op: { name: 'sha256' }, then: checked.stamp }] } }],
  };
  return writeProofFile(stamp);
}

export const proofOf = (stamp: Stamp): string => base64(writeStamp(stamp));
