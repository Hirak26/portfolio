// A Merkle tree: many things folded into one hash, so that any one of them
// can be shown to be among them with a handful of hashes and not the whole
// list. The shape is the one Certificate Transparency uses (RFC 6962): a leaf
// is hashed with a 0 before it and a pair with a 1, so that no pair can be
// passed off as a leaf, and a list that is not a power of two long is split
// at the largest power of two below its length.

import { join, type Bytes } from './bytes';
import { sha256 } from './sha256';

export const leafOf = (data: Bytes): Bytes => sha256(join([0x00], data));
export const pairOf = (left: Bytes, right: Bytes): Bytes => sha256(join([0x01], left, right));

/** The largest power of two below `count`. */
function split(count: number): number {
  let power = 1;
  while (power * 2 < count) power *= 2;
  return power;
}

/** The root over a list of leaf hashes. */
export function rootOf(leaves: readonly Bytes[]): Bytes {
  if (leaves.length === 0) return sha256(new Uint8Array(0));
  if (leaves.length === 1) return leaves[0] as Bytes;
  const at = split(leaves.length);
  return pairOf(rootOf(leaves.slice(0, at)), rootOf(leaves.slice(at)));
}

/** One rung on the way from a leaf to the root: the neighbour it is paired with, and on which side that neighbour stands. */
export interface Rung {
  side: 'left' | 'right';
  with: Bytes;
}

/** The neighbours a leaf meets on its way up, nearest first. */
export function pathOf(leaves: readonly Bytes[], at: number): Rung[] {
  if (!Number.isInteger(at) || at < 0 || at >= leaves.length) throw new Error(`There is no leaf ${at} among ${leaves.length}`);
  if (leaves.length === 1) return [];
  const middle = split(leaves.length);
  return at < middle
    ? [...pathOf(leaves.slice(0, middle), at), { side: 'right', with: rootOf(leaves.slice(middle)) }]
    : [...pathOf(leaves.slice(middle), at - middle), { side: 'left', with: rootOf(leaves.slice(0, middle)) }];
}

/** Every hash on the way up from a leaf: the result of each rung, the last of them the root. */
export function climb(leaf: Bytes, path: readonly Rung[]): Bytes[] {
  const results: Bytes[] = [];
  let hash = leaf;
  for (const rung of path) {
    hash = rung.side === 'left' ? pairOf(rung.with, hash) : pairOf(hash, rung.with);
    results.push(hash);
  }
  return results;
}

/** Where a leaf's path leads. With no rungs, the leaf is itself the root. */
export const leadsTo = (leaf: Bytes, path: readonly Rung[]): Bytes => climb(leaf, path).at(-1) ?? leaf;
