// What Ethereum builds on the curve: an address from a public key, and the
// signing of a plain message, as a wallet does it when a site asks for a
// signature and no transaction ("personal_sign", EIP-191).
//
// Signing a message costs nothing and moves nothing. It proves one thing:
// that whoever holds the key of an address saw exactly these words.

import { hex, join, unhex, utf8, type Bytes } from './bytes';
import { keccak256 } from './keccak';
import { pointBytes, publicKeyOf, readSignature, recover, sign, signatureBytes, type Point } from './secp256k1';

/**
 * An address with its capitals set (EIP-55): each letter is a capital if the matching digit of the address's own
 * hash is 8 or more. A mistyped address then almost never has the right capitals, which is all the checksum
 * Ethereum addresses have.
 */
export function withCapitals(address: string): string {
  const plain = address.toLowerCase().replace(/^0x/, '');
  if (!/^[0-9a-f]{40}$/.test(plain)) throw new Error('Not an address');
  const hash = hex(keccak256(utf8(plain)));
  return `0x${[...plain].map((digit, at) => (Number.parseInt(hash[at] as string, 16) >= 8 ? digit.toUpperCase() : digit)).join('')}`;
}

/** An address is the last twenty bytes of the hash of the public key. */
export const addressOf = (key: Point): string => withCapitals(hex(keccak256(pointBytes(key)).subarray(12)));

export const addressOfSecret = (secret: Bytes): string => addressOf(publicKeyOf(secret));

/**
 * What is really signed: the message with a preamble before it that no transaction can begin with, so that a
 * signature given to a website can never be replayed as a payment.
 */
export function hashMessage(message: string): Bytes {
  const bytes = utf8(message);
  return keccak256(join(utf8(`\x19Ethereum Signed Message:\n${bytes.length}`), bytes));
}

/** Sign a message as a wallet would: 65 bytes, r then s then a last byte (27 or 28) that says which of two keys signed. */
export function signMessage(message: string, secret: Bytes): string {
  const signature = sign(hashMessage(message), secret);
  return `0x${hex(join(signatureBytes(signature), [27 + signature.recovery]))}`;
}

/** The address that signed a message, worked back from the signature alone; nothing if it is not a signature of it by anyone. */
export function signerOf(message: string, signature: string): string | undefined {
  let bytes: Bytes;
  try {
    bytes = unhex(signature.replace(/^0x/, ''));
  } catch {
    return undefined;
  }
  if (bytes.length !== 65) return undefined;
  // (Most wallets end with 27 or 28; a few with 0 or 1.)
  const last = bytes[64] as number;
  const recovery = last >= 27 ? last - 27 : last;
  if (recovery !== 0 && recovery !== 1) return undefined;
  const key = recover(hashMessage(message), readSignature(bytes, recovery));
  return key ? addressOf(key) : undefined;
}
