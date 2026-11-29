// A Bitcoin block header, read and weighed.
//
// A header is eighty bytes: a version, the hash of the block before, the
// Merkle root of the block's transactions, a time, the difficulty target and
// a nonce. Its hash (SHA-256 twice) must be a number below the target, and
// the only way to find such a header is to try nonces: at today's difficulty,
// about 6 × 10²³ of them (2⁷⁹). That is what makes a header evidence in itself. Given
// one, anybody can check in a millisecond that the work was done, and nobody
// can make another that says something else without doing the work again.

import { hex, reversed, type Bytes } from './bytes';
import { sha256d } from './sha256';

export interface Header {
  version: number;
  /** The hash of the block before, as explorers print it. */
  previous: string;
  /** The Merkle root of its transactions, in the byte order the header holds it. A timestamp proof ends on these bytes. */
  merkleRoot: Bytes;
  /** When the miner says it was mined, in seconds since 1970. The network lets this be about two hours out. */
  time: number;
  bits: number;
  nonce: number;
  /** The header's own hash, as explorers print it. */
  hash: string;
  /** What the hash had to be below. */
  target: bigint;
  /** Whether it is. */
  proven: boolean;
  /** How many hashes it takes, on average, to find a header that meets the target. */
  work: bigint;
}

/**
 * The least work a header must show to be believed here: 2⁷⁶ hashes, a level the Bitcoin network passed in 2020.
 * A header is its own proof only if its target is a real one; an easy target chosen by a forger would be met in no
 * time. Every block mined since this ledger was begun shows several times this much.
 */
export const LEAST_WORK = 1n << 76n;

export function readHeader(bytes: Bytes): Header {
  if (bytes.length !== 80) throw new Error(`A Bitcoin block header is 80 bytes, not ${bytes.length}`);
  const view = new DataView(bytes.buffer, bytes.byteOffset, 80);
  const bits = view.getUint32(72, true);
  // The target is written like a number in scientific notation: three bytes of digits and one of exponent.
  const exponent = bits >>> 24;
  const digits = BigInt(bits & 0x007fffff);
  const negative = (bits & 0x00800000) !== 0;
  const target = negative ? 0n : exponent <= 3 ? digits >> BigInt(8 * (3 - exponent)) : digits << BigInt(8 * (exponent - 3));
  const hash = hex(reversed(sha256d(bytes)));
  return {
    version: view.getInt32(0, true),
    previous: hex(reversed(bytes.subarray(4, 36))),
    merkleRoot: Uint8Array.from(bytes.subarray(36, 68)),
    time: view.getUint32(68, true),
    bits,
    nonce: view.getUint32(76, true),
    hash,
    target,
    proven: target > 0n && BigInt(`0x${hash}`) <= target,
    work: (1n << 256n) / (target + 1n),
  };
}

/** A count of hashes as a power of two, for a reader: 2⁷⁹·³ is said as 79.3. */
export function bitsOfWork(work: bigint): number {
  if (work <= 0n) return 0;
  const length = work.toString(2).length;
  // The top 53 bits are enough to place it between two powers of two.
  const shift = Math.max(0, length - 53);
  return Math.log2(Number(work >> BigInt(shift))) + shift;
}
