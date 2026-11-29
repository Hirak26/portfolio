// Bytes, and the few ways the ledger writes them down.

export type Bytes = Uint8Array;

const HEX = Array.from({ length: 256 }, (_, value) => value.toString(16).padStart(2, '0'));

export function hex(bytes: Bytes): string {
  let out = '';
  for (let at = 0; at < bytes.length; at++) out += HEX[bytes[at] as number];
  return out;
}

export function unhex(text: string): Bytes {
  if (text.length % 2 !== 0 || /[^0-9a-f]/i.test(text)) throw new Error('Not hexadecimal');
  const out = new Uint8Array(text.length / 2);
  for (let at = 0; at < out.length; at++) out[at] = Number.parseInt(text.slice(at * 2, at * 2 + 2), 16);
  return out;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

export const utf8 = (text: string): Bytes => encoder.encode(text);

/** The text the bytes spell. Throws if they are not UTF-8. */
export const textOf = (bytes: Bytes): string => decoder.decode(bytes);

export function join(...parts: (Bytes | readonly number[])[]): Bytes {
  let length = 0;
  for (const part of parts) length += part.length;
  const out = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

export function same(a: Bytes, b: Bytes): boolean {
  if (a.length !== b.length) return false;
  let differ = 0;
  for (let at = 0; at < a.length; at++) differ |= (a[at] as number) ^ (b[at] as number);
  return differ === 0;
}

export const reversed = (bytes: Bytes): Bytes => Uint8Array.from(bytes).reverse();

/** A whole number as bytes, most significant first. */
export function big(value: number, length: number): Bytes {
  if (!Number.isInteger(value) || value < 0 || value >= 256 ** length) throw new Error(`${value} does not fit in ${length} bytes`);
  const out = new Uint8Array(length);
  for (let at = length - 1; at >= 0; at--) {
    out[at] = value % 256;
    value = Math.floor(value / 256);
  }
  return out;
}

export function base64(bytes: Bytes): string {
  let binary = '';
  for (let at = 0; at < bytes.length; at++) binary += String.fromCharCode(bytes[at] as number);
  return btoa(binary);
}

export function unbase64(text: string): Bytes {
  const binary = atob(text);
  const out = new Uint8Array(binary.length);
  for (let at = 0; at < out.length; at++) out[at] = binary.charCodeAt(at);
  return out;
}

/** A long hash cut short for a reader: "3fa9c1…7e02". */
export const short = (hash: string, keep = 6): string => (hash.length <= keep * 2 + 1 ? hash : `${hash.slice(0, keep)}…${hash.slice(-4)}`);
