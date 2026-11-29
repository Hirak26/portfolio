// The iron coin: a witness's receipt.
//
// A ledger kept by one man can be rewritten by that man. What stops him is
// other people holding proof of what it once said. So a visitor may sign a
// short message that names the ledger's newest number, and keep the
// signature: the coin. If the ledger here is ever rewritten, the number in
// the coin is no longer in it, and the coin shows as much to anyone who
// checks. (Certificate Transparency keeps the web's certificate logs honest
// the same way, with "witnesses" who countersign each log's head.)
//
// The coin is a small picture with the message and signature inside it.
// Nothing is sent anywhere: there is no server behind this page to send it to.

import { base64, textOf, unbase64, utf8 } from './bytes';
import { signerOf } from './ethereum';
import { keccak256 } from './keccak';
import type { Ledger } from './ledger';

export interface Witnessing {
  /** The entry the ledger ended on when it was seen. */
  entry: number;
  /** That entry's number, which stands for the whole ledger up to it. */
  head: string;
  /** The day it was seen (YYYY-MM-DD), as the witness's own clock had it. */
  seen: string;
}

/** The words a witness signs. Plain ASCII, so that every wallet shows them as they are. */
export const wordsOf = (witnessing: Witnessing): string =>
  [
    "House Modi - the Iron Bank's ledger",
    '',
    `I have seen this ledger as it stood at entry ${witnessing.entry}.`,
    `Head: ${witnessing.head}`,
    `Seen on: ${witnessing.seen}`,
    '',
    'Signing this costs nothing and moves nothing.',
  ].join('\n');

/** Read the words back. They must be exactly as `wordsOf` writes them: a message that only resembles one is not one. */
export function readWords(words: string): Witnessing | undefined {
  const found = /^House Modi - the Iron Bank's ledger\n\nI have seen this ledger as it stood at entry ([1-9]\d{0,5})\.\nHead: ([0-9a-f]{64})\nSeen on: (\d{4}-\d{2}-\d{2})\n\nSigning this costs nothing and moves nothing\.$/.exec(words);
  if (!found) return undefined;
  return { entry: Number(found[1]), head: found[2] as string, seen: found[3] as string };
}

export interface Coin {
  words: string;
  /** 65 bytes as hexadecimal, as a wallet gives it. */
  signature: string;
  /** Who the coin says signed it. */
  address: string;
}

export interface Assay {
  /** Whether the coin is good in every respect. */
  good: boolean;
  /** Each thing looked at, in the order it was looked at. */
  checks: { ok: boolean; says: string }[];
  witnessing?: Witnessing;
}

/** Test a coin against the ledger as it stands. */
export function assay(coin: Coin, ledger: Ledger): Assay {
  const checks: Assay['checks'] = [];
  const witnessing = readWords(coin.words);
  checks.push(witnessing ? { ok: true, says: 'Its words are a witness’s words, to the letter.' } : { ok: false, says: 'Its words are not the words a witness signs.' });

  const signer = signerOf(coin.words, coin.signature);
  if (!signer) checks.push({ ok: false, says: 'Its signature is not a signature of these words by anyone.' });
  else if (signer.toLowerCase() !== coin.address.toLowerCase()) checks.push({ ok: false, says: `The signature is not this address’s signature of these words. (Worked back from it, the signer would be ${signer}.)` });
  else checks.push({ ok: true, says: `The signature, worked backwards, gives the address on the coin: ${signer} signed exactly these words.` });

  if (witnessing) {
    const entry = ledger.entries[witnessing.entry - 1];
    if (!entry) checks.push({ ok: false, says: `It names entry ${witnessing.entry}, and the ledger here has only ${ledger.entries.length}.` });
    else if (entry.id !== witnessing.head) checks.push({ ok: false, says: `It saw entry ${witnessing.entry} with another number than the ledger here gives it. One of the two has been rewritten.` });
    else
      checks.push({
        ok: true,
        says:
          witnessing.entry === ledger.entries.length
            ? `The number it saw is entry ${witnessing.entry}’s number, the ledger’s newest: nothing has been rewritten since.`
            : `The number it saw is still entry ${witnessing.entry}’s number: the ledger has grown since, and nothing before has been rewritten.`,
      });
  }
  return { good: checks.every((check) => check.ok), checks, ...(witnessing ? { witnessing } : {}) };
}

/** How a coin's face is punched: three rings of twelve places, each struck or left, and a rim of notches. All of it comes from the signer's address and signature, so no two signers' coins look alike. */
export interface Face {
  rings: boolean[][];
  /** Depth of each of the 48 notches round the rim, from 0 to 1. */
  rim: number[];
}

export function faceOf(coin: Pick<Coin, 'address' | 'signature'>): Face {
  const fromAddress = keccak256(utf8(coin.address.toLowerCase()));
  const fromSignature = keccak256(utf8(coin.signature.toLowerCase()));
  const bit = (at: number) => (((fromAddress[at >> 3] as number) >> (at & 7)) & 1) === 1;
  return {
    rings: [0, 1, 2].map((ring) => Array.from({ length: 12 }, (_, place) => bit(ring * 12 + place))),
    rim: Array.from({ length: 48 }, (_, at) => ((fromSignature[at % 32] as number) % 16) / 15),
  };
}

const OPEN = '<metadata id="house-modi-coin">';
const CLOSE = '</metadata>';
/** No real coin is longer than this (the words and signature are a few hundred bytes). */
const LONGEST = 4000;

/** What is written inside the coin's picture: the words, the signature and the address. */
export const insideOf = (coin: Coin): string => base64(utf8(JSON.stringify({ words: coin.words, signature: coin.signature, address: coin.address })));

/**
 * Read a coin out of the text of a picture someone hands over. The picture is never drawn or run: this looks for
 * the one element a coin keeps its words in, and reads that as data.
 */
export function readCoin(text: string): Coin | undefined {
  const from = text.indexOf(OPEN);
  const to = from < 0 ? -1 : text.indexOf(CLOSE, from);
  if (to < 0) return undefined;
  const inside = text.slice(from + OPEN.length, to).trim();
  if (inside.length > LONGEST || !/^[A-Za-z0-9+/=]+$/.test(inside)) return undefined;
  try {
    const read: unknown = JSON.parse(textOf(unbase64(inside)));
    if (typeof read !== 'object' || read === null) return undefined;
    const { words, signature, address } = read as { [key: string]: unknown };
    if (typeof words !== 'string' || typeof signature !== 'string' || typeof address !== 'string') return undefined;
    if (words.length > 1000 || !/^0x[0-9a-fA-F]{130}$/.test(signature) || !/^0x[0-9a-fA-F]{40}$/.test(address)) return undefined;
    return { words, signature, address };
  } catch {
    return undefined;
  }
}

/** A coin with one letter of its words changed: what a forger would hand over. */
export function clipped(coin: Coin): Coin {
  const witnessing = readWords(coin.words);
  if (!witnessing) return { ...coin, words: `${coin.words} ` };
  // The day before the first of the month, or the first where it was not: either way, a date the witness never signed.
  const day = witnessing.seen.endsWith('-01') ? '02' : '01';
  return { ...coin, words: wordsOf({ ...witnessing, seen: `${witnessing.seen.slice(0, 8)}${day}` }) };
}

/** A name for the file a coin is saved as. */
export const fileNameOf = (coin: Coin): string => `iron-coin-${coin.address.slice(2, 10).toLowerCase()}.svg`;
