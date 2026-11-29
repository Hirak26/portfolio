// SHA-256 (FIPS 180-4), written out here. Every proof in the ledger rests on
// it: an entry's number, the tree over the record, the path to a Bitcoin
// block and the block's own proof of work are all this one function.
//
// Its constants are not copied in. The standard defines them as the first
// thirty-two bits of the fractional parts of the square roots (for the
// starting state) and cube roots (for the round constants) of the first
// primes, so they are worked out from that definition when the module loads.

import type { Bytes } from './bytes';

/** The largest whole number whose `power`th power does not exceed `value`. */
function floorRoot(value: bigint, power: bigint): bigint {
  let low = 0n;
  let high = 1n << 40n;
  while (low < high) {
    const middle = (low + high + 1n) >> 1n;
    if (middle ** power <= value) low = middle;
    else high = middle - 1n;
  }
  return low;
}

const primes: bigint[] = [];
for (let candidate = 2n; primes.length < 64; candidate++) {
  if (primes.every((prime) => candidate % prime !== 0n)) primes.push(candidate);
}

/** The first 32 bits after the point of a prime's root. */
const fraction = (prime: bigint, power: bigint) => Number(floorRoot(prime << (32n * power), power) & 0xffffffffn) | 0;

const START = Int32Array.from(primes.slice(0, 8), (prime) => fraction(prime, 2n));
const ROUND = Int32Array.from(primes, (prime) => fraction(prime, 3n));

const words = new Int32Array(64);

/** Stir one 64-byte block into the state. */
function compress(state: Int32Array, block: Bytes, from: number): void {
  for (let at = 0; at < 16; at++) {
    const byte = from + at * 4;
    words[at] = ((block[byte] as number) << 24) | ((block[byte + 1] as number) << 16) | ((block[byte + 2] as number) << 8) | (block[byte + 3] as number);
  }
  for (let at = 16; at < 64; at++) {
    const early = words[at - 15] as number;
    const late = words[at - 2] as number;
    const s0 = ((early >>> 7) | (early << 25)) ^ ((early >>> 18) | (early << 14)) ^ (early >>> 3);
    const s1 = ((late >>> 17) | (late << 15)) ^ ((late >>> 19) | (late << 13)) ^ (late >>> 10);
    words[at] = ((words[at - 16] as number) + s0 + (words[at - 7] as number) + s1) | 0;
  }

  let a = state[0] as number;
  let b = state[1] as number;
  let c = state[2] as number;
  let d = state[3] as number;
  let e = state[4] as number;
  let f = state[5] as number;
  let g = state[6] as number;
  let h = state[7] as number;
  for (let at = 0; at < 64; at++) {
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const choose = (e & f) ^ (~e & g);
    const first = (h + S1 + choose + (ROUND[at] as number) + (words[at] as number)) | 0;
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const majority = (a & b) ^ (a & c) ^ (b & c);
    const second = (S0 + majority) | 0;
    h = g;
    g = f;
    f = e;
    e = (d + first) | 0;
    d = c;
    c = b;
    b = a;
    a = (first + second) | 0;
  }
  state[0] = ((state[0] as number) + a) | 0;
  state[1] = ((state[1] as number) + b) | 0;
  state[2] = ((state[2] as number) + c) | 0;
  state[3] = ((state[3] as number) + d) | 0;
  state[4] = ((state[4] as number) + e) | 0;
  state[5] = ((state[5] as number) + f) | 0;
  state[6] = ((state[6] as number) + g) | 0;
  state[7] = ((state[7] as number) + h) | 0;
}

export function sha256(message: Bytes): Bytes {
  const state = Int32Array.from(START);
  const whole = message.length - (message.length % 64);
  for (let at = 0; at < whole; at += 64) compress(state, message, at);

  // The end: what is left over, a single 1 bit, zeros, and the message's length in bits.
  const left = message.length - whole;
  const tail = new Uint8Array(left + 9 <= 64 ? 64 : 128);
  tail.set(message.subarray(whole));
  tail[left] = 0x80;
  const view = new DataView(tail.buffer);
  view.setUint32(tail.length - 8, Math.floor(message.length / 2 ** 29));
  view.setUint32(tail.length - 4, (message.length * 8) >>> 0);
  for (let at = 0; at < tail.length; at += 64) compress(state, tail, at);

  const out = new Uint8Array(32);
  const written = new DataView(out.buffer);
  for (let at = 0; at < 8; at++) written.setInt32(at * 4, state[at] as number);
  return out;
}

/** SHA-256 twice over, as Bitcoin hashes a block header. */
export const sha256d = (message: Bytes): Bytes => sha256(sha256(message));

/** HMAC-SHA-256 (RFC 2104): a hash that only the holder of a key can make. */
export function hmac(key: Bytes, message: Bytes): Bytes {
  const block = new Uint8Array(64);
  block.set(key.length > 64 ? sha256(key) : key);
  const inner = new Uint8Array(64 + message.length);
  const outer = new Uint8Array(64 + 32);
  for (let at = 0; at < 64; at++) {
    inner[at] = (block[at] as number) ^ 0x36;
    outer[at] = (block[at] as number) ^ 0x5c;
  }
  inner.set(message, 64);
  outer.set(sha256(inner), 64);
  return sha256(outer);
}
