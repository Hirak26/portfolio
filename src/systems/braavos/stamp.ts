// A reader and writer of OpenTimestamps proofs, written from the format.
//
// OpenTimestamps (opentimestamps.org) is a free public service: you send a
// calendar server a hash, it folds thousands of such hashes into one, and
// puts that one into a Bitcoin transaction. What comes back is a proof: a
// list of small steps (put these bytes before, put these after, hash) that
// lead from your hash to the Merkle root in a Bitcoin block's header. Nobody
// has to be trusted to check it; the steps either arrive at that root or
// they do not.
//
// A proof is a tree. At each point there is a message; it may carry
// attestations ("this message is in Bitcoin block 925,000", or "a calendar
// has promised to put it there"), and operations, each leading to another
// point. This module turns the bytes into that tree and back, and walks it.

import { hex, join, same, textOf, utf8, type Bytes } from './bytes';
import { keccak256 } from './keccak';
import { sha256 } from './sha256';

export type OpName = 'sha256' | 'keccak256' | 'append' | 'prepend' | 'hexlify';

export interface Op {
  name: OpName;
  /** For append and prepend: the bytes put after or before. */
  with?: Bytes;
}

export type Attestation =
  | { kind: 'bitcoin'; height: number }
  /** A calendar has taken the message and promised to commit it; `uri` is where to ask. */
  | { kind: 'pending'; uri: string }
  | { kind: 'unknown'; tag: Bytes; payload: Bytes };

export interface Stamp {
  /** What this point of the proof commits to. */
  message: Bytes;
  attestations: Attestation[];
  ops: { op: Op; then: Stamp }[];
}

const MAGIC = join([0x00], utf8('OpenTimestamps'), [0x00, 0x00], utf8('Proof'), [0x00, 0xbf, 0x89, 0xe2, 0xe8, 0x84, 0xe8, 0x92, 0x94]);
const TAGS = { bitcoin: [0x05, 0x88, 0x96, 0x0d, 0x73, 0xd7, 0x19, 0x01], pending: [0x83, 0xdf, 0xe3, 0x0d, 0x2e, 0xf9, 0x0c, 0x8e] } as const;
const OPS: { [tag: number]: OpName } = { 0x08: 'sha256', 0x67: 'keccak256', 0xf0: 'append', 0xf1: 'prepend', 0xf3: 'hexlify' };
const TAG_OF = Object.fromEntries(Object.entries(OPS).map(([tag, name]) => [name, Number(tag)])) as { [name in OpName]: number };
/** Operations the format knows that nothing in a Bitcoin proof uses; a proof that has one is turned away by name. */
const UNREAD: { [tag: number]: string } = { 0x02: 'sha1', 0x03: 'ripemd160', 0xf2: 'reverse' };

/** The format's own limits, kept so that a hostile proof cannot make the reader work without end. */
const LONGEST_MESSAGE = 4096;
const LONGEST_PAYLOAD = 8192;
const LONGEST_URI = 1000;
const DEEPEST = 256;

export class Unreadable extends Error {}

class Reader {
  at = 0;
  constructor(private bytes: Bytes) {}

  get done(): boolean {
    return this.at >= this.bytes.length;
  }

  byte(): number {
    if (this.at >= this.bytes.length) throw new Unreadable('The proof ends in the middle of something');
    return this.bytes[this.at++] as number;
  }

  take(length: number): Bytes {
    if (this.at + length > this.bytes.length) throw new Unreadable('The proof ends in the middle of something');
    this.at += length;
    return this.bytes.subarray(this.at - length, this.at);
  }

  /** A whole number, seven bits to a byte, least significant first; a set top bit says another byte follows. */
  count(): number {
    let value = 0;
    for (let shift = 0; shift < 35; shift += 7) {
      const byte = this.byte();
      value += (byte & 0x7f) * 2 ** shift;
      if (!(byte & 0x80)) return value;
    }
    throw new Unreadable('A number in the proof is too large');
  }

  /** Bytes with their count before them. */
  counted(longest: number, shortest = 0): Bytes {
    const length = this.count();
    if (length > longest || length < shortest) throw new Unreadable(`A run of ${length} bytes in the proof is outside what the format allows`);
    return this.take(length);
  }
}

function count(value: number): Bytes {
  const out: number[] = [];
  do {
    const low = value % 128;
    value = Math.floor(value / 128);
    out.push(value > 0 ? low | 0x80 : low);
  } while (value > 0);
  return Uint8Array.from(out);
}

const counted = (bytes: Bytes): Bytes => join(count(bytes.length), bytes);

/** Do one operation to a message. */
export function apply(op: Op, message: Bytes): Bytes {
  let result: Bytes;
  if (op.name === 'sha256') result = sha256(message);
  else if (op.name === 'keccak256') result = keccak256(message);
  else if (op.name === 'append') result = join(message, op.with ?? []);
  else if (op.name === 'prepend') result = join(op.with ?? [], message);
  else result = utf8(hex(message));
  if (result.length > LONGEST_MESSAGE) throw new Unreadable('A step of the proof makes a message longer than the format allows');
  return result;
}

function readAttestation(reader: Reader): Attestation {
  const tag = reader.take(8);
  const payload = reader.counted(LONGEST_PAYLOAD);
  const inside = new Reader(payload);
  if (same(tag, Uint8Array.from(TAGS.bitcoin))) {
    const height = inside.count();
    if (!inside.done) throw new Unreadable('A Bitcoin attestation carries more than a block height');
    return { kind: 'bitcoin', height };
  }
  if (same(tag, Uint8Array.from(TAGS.pending))) {
    let uri: string;
    try {
      uri = textOf(inside.counted(LONGEST_URI));
    } catch {
      throw new Unreadable('A calendar’s address in the proof is not text');
    }
    // (The format allows these characters and no others, which keeps anything odd out of an address shown on a page.)
    if (!inside.done || !/^[A-Za-z0-9\-._/:]*$/.test(uri)) throw new Unreadable('A calendar’s address in the proof is not a plain address');
    return { kind: 'pending', uri };
  }
  return { kind: 'unknown', tag: Uint8Array.from(tag), payload: Uint8Array.from(payload) };
}

function writeAttestation(attestation: Attestation): Bytes {
  if (attestation.kind === 'bitcoin') return join(TAGS.bitcoin, counted(count(attestation.height)));
  if (attestation.kind === 'pending') return join(TAGS.pending, counted(counted(utf8(attestation.uri))));
  return join(attestation.tag, counted(attestation.payload));
}

function read(reader: Reader, message: Bytes, deeper: number): Stamp {
  if (deeper === 0) throw new Unreadable('The proof is nested too deeply');
  const stamp: Stamp = { message, attestations: [], ops: [] };
  const one = (tag: number) => {
    if (tag === 0x00) {
      stamp.attestations.push(readAttestation(reader));
      return;
    }
    const name = OPS[tag];
    if (!name) throw new Unreadable(UNREAD[tag] ? `The proof uses “${UNREAD[tag]}”, which this reader does not do` : `The proof has a step this reader does not know (0x${tag.toString(16)})`);
    const op: Op = name === 'append' || name === 'prepend' ? { name, with: Uint8Array.from(reader.counted(LONGEST_MESSAGE, 1)) } : { name };
    stamp.ops.push({ op, then: read(reader, apply(op, message), deeper - 1) });
  };
  // Where a proof forks, every branch but the last is announced with 0xff.
  let tag = reader.byte();
  while (tag === 0xff) {
    one(reader.byte());
    tag = reader.byte();
  }
  one(tag);
  return stamp;
}

/** Read a proof that starts from `message`. Every step is done as it is read, so the tree comes back with its messages filled in. */
export function readStamp(bytes: Bytes, message: Bytes): Stamp {
  const reader = new Reader(bytes);
  const stamp = read(reader, message, DEEPEST);
  if (!reader.done) throw new Unreadable('There is something after the end of the proof');
  return stamp;
}

export function writeStamp(stamp: Stamp): Bytes {
  const branches = [
    ...stamp.attestations.map((attestation) => join([0x00], writeAttestation(attestation))),
    ...stamp.ops.map(({ op, then }) => join([TAG_OF[op.name]], op.with ? counted(op.with) : [], writeStamp(then))),
  ];
  if (branches.length === 0) throw new Error('A proof that proves nothing cannot be written');
  return join(...branches.flatMap((branch, at) => (at < branches.length - 1 ? [[0xff], branch] : [branch])));
}

/** A proof as the OpenTimestamps tools keep it beside a file: a header, the file's SHA-256, and the proof from there. */
export function readProofFile(bytes: Bytes): Stamp {
  const reader = new Reader(bytes);
  if (!same(reader.take(MAGIC.length), MAGIC)) throw new Unreadable('This is not an OpenTimestamps proof');
  if (reader.count() !== 1) throw new Unreadable('This proof is of a version this reader does not know');
  if (reader.byte() !== TAG_OF.sha256) throw new Unreadable('This proof starts from a hash other than SHA-256');
  const digest = Uint8Array.from(reader.take(32));
  return readStamp(bytes.subarray(reader.at), digest);
}

export function writeProofFile(stamp: Stamp): Bytes {
  if (stamp.message.length !== 32) throw new Error('A proof file starts from a SHA-256 hash');
  return join(MAGIC, [0x01, TAG_OF.sha256], stamp.message, writeStamp(stamp));
}

/** One way through a proof: the steps from its first message to one attestation. */
export interface Route {
  steps: { op: Op; result: Bytes }[];
  /** The message the attestation is made about: for Bitcoin, the Merkle root of the block. */
  message: Bytes;
  attestation: Attestation;
}

export function routesOf(stamp: Stamp): Route[] {
  const routes: Route[] = [];
  const walk = (point: Stamp, steps: Route['steps']) => {
    for (const attestation of point.attestations) routes.push({ steps, message: point.message, attestation });
    for (const { op, then } of point.ops) walk(then, [...steps, { op, result: then.message }]);
  };
  walk(stamp, []);
  return routes;
}

const sameOp = (a: Op, b: Op) => a.name === b.name && same(a.with ?? new Uint8Array(0), b.with ?? new Uint8Array(0));
const sameAttestation = (a: Attestation, b: Attestation) => same(writeAttestation(a), writeAttestation(b));

/** Fold another proof of the same message into this one. */
export function merge(into: Stamp, other: Stamp): void {
  if (!same(into.message, other.message)) throw new Error('Two proofs of different messages cannot be joined');
  for (const attestation of other.attestations) {
    if (!into.attestations.some((had) => sameAttestation(had, attestation))) into.attestations.push(attestation);
  }
  for (const branch of other.ops) {
    const had = into.ops.find((mine) => sameOp(mine.op, branch.op));
    if (had) merge(had.then, branch.then);
    else into.ops.push(branch);
  }
}

/**
 * Join what a calendar has since learned onto the point where it had only promised. `more` starts from that point's
 * message. The promise is dropped once what it promised is there. Returns whether anything was joined.
 */
export function graft(stamp: Stamp, more: Stamp): boolean {
  // (A calendar that only repeats its promise has told us nothing; the promise stays.)
  if (!routesOf(more).some((route) => route.attestation.kind === 'bitcoin')) return false;
  let joined = false;
  const walk = (point: Stamp) => {
    if (same(point.message, more.message) && point.attestations.some((attestation) => attestation.kind === 'pending')) {
      merge(point, more);
      point.attestations = point.attestations.filter((attestation) => attestation.kind !== 'pending');
      joined = true;
    }
    for (const { then } of point.ops) walk(then);
  };
  walk(stamp);
  return joined;
}

/** The step as a reader would say it. */
export function sayOp(op: Op): string {
  if (op.name === 'append') return `put ${op.with?.length ?? 0} bytes after`;
  if (op.name === 'prepend') return `put ${op.with?.length ?? 0} bytes before`;
  if (op.name === 'hexlify') return 'write out as hexadecimal';
  return `hash (${op.name === 'sha256' ? 'SHA-256' : 'Keccak-256'})`;
}
