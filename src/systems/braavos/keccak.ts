// Keccak-256, the hash Ethereum uses for addresses and for the messages a
// wallet signs. It is the sponge that became SHA-3 (FIPS 202), with the one
// difference that Ethereum kept the padding byte of the original submission
// (0x01) where the standard later chose 0x06.
//
// The round constants and rotation offsets are not copied in: both have a
// short rule in the specification, and are worked out from it when the
// module loads.

import type { Bytes } from './bytes';

const MASK = (1n << 64n) - 1n;
const rotate = (lane: bigint, by: bigint) => (by === 0n ? lane : ((lane << by) | (lane >> (64n - by))) & MASK);

/** The round constants, from the specification's shift register (x⁸ + x⁶ + x⁵ + x⁴ + 1). */
const ROUNDS: bigint[] = [];
{
  let register = 1;
  for (let round = 0; round < 24; round++) {
    let constant = 0n;
    for (let bit = 0; bit < 7; bit++) {
      if (register & 1) constant ^= 1n << BigInt(2 ** bit - 1);
      register = register & 0x80 ? ((register << 1) ^ 0x71) & 0xff : register << 1;
    }
    ROUNDS.push(constant);
  }
}

/** Stir the 25 lanes of the state: the permutation Keccak-f[1600]. */
function permute(lanes: bigint[]): void {
  const column = new Array<bigint>(5).fill(0n);
  const row = new Array<bigint>(5).fill(0n);
  for (let round = 0; round < 24; round++) {
    // θ: each lane takes in the parity of two neighbouring columns.
    for (let x = 0; x < 5; x++) {
      column[x] = (lanes[x] as bigint) ^ (lanes[x + 5] as bigint) ^ (lanes[x + 10] as bigint) ^ (lanes[x + 15] as bigint) ^ (lanes[x + 20] as bigint);
    }
    for (let x = 0; x < 5; x++) {
      const mix = (column[(x + 4) % 5] as bigint) ^ rotate(column[(x + 1) % 5] as bigint, 1n);
      for (let y = 0; y < 25; y += 5) lanes[x + y] = (lanes[x + y] as bigint) ^ mix;
    }
    // ρ and π: each lane is turned by its own amount and moved to another place.
    let x = 1;
    let y = 0;
    let carried = lanes[1] as bigint;
    for (let step = 0; step < 24; step++) {
      [x, y] = [y, (2 * x + 3 * y) % 5];
      const next = lanes[x + 5 * y] as bigint;
      lanes[x + 5 * y] = rotate(carried, BigInt((((step + 1) * (step + 2)) / 2) % 64));
      carried = next;
    }
    // χ: the one step that is not linear.
    for (let from = 0; from < 25; from += 5) {
      for (let at = 0; at < 5; at++) row[at] = lanes[from + at] as bigint;
      for (let at = 0; at < 5; at++) lanes[from + at] = (row[at] as bigint) ^ (~(row[(at + 1) % 5] as bigint) & MASK & (row[(at + 2) % 5] as bigint));
    }
    // ι: the round's constant, so that no two rounds are alike.
    lanes[0] = (lanes[0] as bigint) ^ (ROUNDS[round] as bigint);
  }
}

/**
 * The sponge, at the width that gives 256 bits out: the message is soaked up 136 bytes at a time, and the answer
 * squeezed from what is left. `padding` is the byte that ends the message: 0x01 for Keccak, 0x06 for SHA-3.
 */
function sponge(message: Bytes, padding: number): Bytes {
  const RATE = 136;
  const padded = new Uint8Array((Math.floor(message.length / RATE) + 1) * RATE);
  padded.set(message);
  padded[message.length] = padding;
  padded[padded.length - 1] = (padded[padded.length - 1] as number) | 0x80;

  const lanes = new Array<bigint>(25).fill(0n);
  const view = new DataView(padded.buffer);
  for (let from = 0; from < padded.length; from += RATE) {
    for (let lane = 0; lane < RATE / 8; lane++) lanes[lane] = (lanes[lane] as bigint) ^ view.getBigUint64(from + lane * 8, true);
    permute(lanes);
  }

  const out = new Uint8Array(32);
  const written = new DataView(out.buffer);
  for (let lane = 0; lane < 4; lane++) written.setBigUint64(lane * 8, lanes[lane] as bigint, true);
  return out;
}

export const keccak256 = (message: Bytes): Bytes => sponge(message, 0x01);

/** SHA3-256, the standardised sibling. Nothing here uses it but the tests, which can check it against the platform's own. */
export const sha3 = (message: Bytes): Bytes => sponge(message, 0x06);
