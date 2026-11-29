// The elliptic curve Bitcoin and Ethereum sign with, and ECDSA over it:
// making a key, signing, checking a signature, and working back from a
// signature to the key that made it (which is how an Ethereum address is
// read off a signed message).
//
// Written with the language's big integers, for reading and not for speed
// or secrecy: it takes a different time for different keys, which a real
// wallet must never do. It makes throwaway keys and checks signatures here;
// it should never hold a key that guards anything.

import { hex, join, type Bytes } from './bytes';
import { hmac } from './sha256';

/** The field the curve's coordinates live in: whole numbers below this prime. */
const P = 2n ** 256n - 2n ** 32n - 977n;
/** How many points the curve has: the numbers a key or a signature may take. */
export const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;

export interface Point {
  x: bigint;
  y: bigint;
}

/** The point every key is a multiple of. */
export const G: Point = {
  x: 0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n,
  y: 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n,
};

const mod = (value: bigint, modulus: bigint = P): bigint => {
  const rest = value % modulus;
  return rest >= 0n ? rest : rest + modulus;
};

/** The number that multiplies with `value` to give 1 (by Euclid's algorithm, run backwards). */
function inverse(value: bigint, modulus: bigint): bigint {
  let [a, b] = [mod(value, modulus), modulus];
  let [x, y] = [1n, 0n];
  while (b !== 0n) {
    const quotient = a / b;
    [a, b] = [b, a - quotient * b];
    [x, y] = [y, x - quotient * y];
  }
  if (a !== 1n) throw new Error('No inverse');
  return mod(x, modulus);
}

function power(base: bigint, exponent: bigint, modulus: bigint): bigint {
  let result = 1n;
  let square = mod(base, modulus);
  for (let left = exponent; left > 0n; left >>= 1n) {
    if (left & 1n) result = (result * square) % modulus;
    square = (square * square) % modulus;
  }
  return result;
}

/** Whether a point is on the curve y² = x³ + 7. */
export const onCurve = (point: Point): boolean =>
  point.x >= 0n && point.x < P && point.y >= 0n && point.y < P && mod(point.y * point.y - point.x * point.x * point.x - 7n) === 0n;

// Points are added in projective form (x = X/Z², y = Y/Z³), which needs no division until the very end.
type Projective = [X: bigint, Y: bigint, Z: bigint];
const NOWHERE: Projective = [0n, 1n, 0n];

function double([X, Y, Z]: Projective): Projective {
  if (Z === 0n || Y === 0n) return NOWHERE;
  const YY = mod(Y * Y);
  const S = mod(4n * X * YY);
  const M = mod(3n * X * X);
  const X3 = mod(M * M - 2n * S);
  return [X3, mod(M * (S - X3) - 8n * YY * YY), mod(2n * Y * Z)];
}

function add(a: Projective, b: Projective): Projective {
  if (a[2] === 0n) return b;
  if (b[2] === 0n) return a;
  const [X1, Y1, Z1] = a;
  const [X2, Y2, Z2] = b;
  const Z1Z1 = mod(Z1 * Z1);
  const Z2Z2 = mod(Z2 * Z2);
  const U1 = mod(X1 * Z2Z2);
  const U2 = mod(X2 * Z1Z1);
  const S1 = mod(Y1 * Z2 * Z2Z2);
  const S2 = mod(Y2 * Z1 * Z1Z1);
  if (U1 === U2) return S1 === S2 ? double(a) : NOWHERE;
  const H = mod(U2 - U1);
  const R = mod(S2 - S1);
  const HH = mod(H * H);
  const HHH = mod(H * HH);
  const V = mod(U1 * HH);
  const X3 = mod(R * R - HHH - 2n * V);
  return [X3, mod(R * (V - X3) - S1 * HHH), mod(H * Z1 * Z2)];
}

/** A point added to itself `times` times: by doubling, and adding in where `times` has a 1 bit. */
function multiply(times: bigint, point: Point): Projective {
  let result = NOWHERE;
  let doubled: Projective = [point.x, point.y, 1n];
  for (let left = mod(times, N); left > 0n; left >>= 1n) {
    if (left & 1n) result = add(result, doubled);
    doubled = double(doubled);
  }
  return result;
}

function settle([X, Y, Z]: Projective): Point | undefined {
  if (Z === 0n) return undefined;
  const invert = inverse(Z, P);
  const square = mod(invert * invert);
  return { x: mod(X * square), y: mod(Y * square * invert) };
}

const numberOf = (bytes: Bytes): bigint => (bytes.length === 0 ? 0n : BigInt(`0x${hex(bytes)}`));
const bytesOf = (value: bigint): Bytes => {
  const out = new Uint8Array(32);
  for (let at = 31; at >= 0; at--) {
    out[at] = Number(value & 0xffn);
    value >>= 8n;
  }
  return out;
};

/** A secret key is any number from 1 to N − 1, as 32 bytes. */
export function validSecret(secret: Bytes): boolean {
  if (secret.length !== 32) return false;
  const value = numberOf(secret);
  return value > 0n && value < N;
}

/** The public key of a secret: G added to itself that many times. Getting back from the point to the number is the problem nobody can solve. */
export function publicKeyOf(secret: Bytes): Point {
  if (!validSecret(secret)) throw new Error('Not a secret key');
  return settle(multiply(numberOf(secret), G)) as Point;
}

/** A public key as 64 bytes: x, then y. */
export const pointBytes = (point: Point): Bytes => join(bytesOf(point.x), bytesOf(point.y));

export interface Signature {
  r: bigint;
  s: bigint;
  /** Which of the points with x = r was the signer's: 0 or 1 (2 and 3 are possible and all but never seen). */
  recovery: number;
}

/**
 * The one-time number a signature needs, made from the key and the message as RFC 6979 lays down, so that signing
 * needs no dice: the same key and message always give the same signature, and a bad random number generator (which
 * has given away real keys) cannot.
 */
function* oneTimeNumbers(hash: Bytes, secret: Bytes): Generator<bigint> {
  const reduced = bytesOf(mod(numberOf(hash), N));
  let V: Bytes = new Uint8Array(32).fill(1);
  let K: Bytes = new Uint8Array(32);
  K = hmac(K, join(V, [0], secret, reduced));
  V = hmac(K, V);
  K = hmac(K, join(V, [1], secret, reduced));
  V = hmac(K, V);
  for (;;) {
    V = hmac(K, V);
    const candidate = numberOf(V);
    if (candidate > 0n && candidate < N) yield candidate;
    K = hmac(K, join(V, [0]));
    V = hmac(K, V);
  }
}

/** Sign a 32-byte hash. */
export function sign(hash: Bytes, secret: Bytes): Signature {
  if (hash.length !== 32) throw new Error('A signature is made over a 32-byte hash');
  if (!validSecret(secret)) throw new Error('Not a secret key');
  const z = numberOf(hash);
  const d = numberOf(secret);
  for (const k of oneTimeNumbers(hash, secret)) {
    const R = settle(multiply(k, G));
    if (!R) continue;
    const r = mod(R.x, N);
    if (r === 0n) continue;
    let s = mod(inverse(k, N) * (z + r * d), N);
    if (s === 0n) continue;
    let recovery = Number(R.y & 1n) | (R.x >= N ? 2 : 0);
    // Either s or N − s makes a valid signature. Ethereum takes only the lower, so that a signature has one form.
    if (s > N >> 1n) {
      s = N - s;
      recovery ^= 1;
    }
    return { r, s, recovery };
  }
  throw new Error('No signature could be made');
}

export function verify(hash: Bytes, signature: Pick<Signature, 'r' | 's'>, key: Point): boolean {
  const { r, s } = signature;
  if (hash.length !== 32 || r <= 0n || r >= N || s <= 0n || s >= N || !onCurve(key)) return false;
  const w = inverse(s, N);
  const point = settle(add(multiply(mod(numberOf(hash) * w, N), G), multiply(mod(r * w, N), key)));
  return point !== undefined && mod(point.x, N) === r;
}

/** The public key that made a signature over a hash. A signature and a message are enough to name their signer. */
export function recover(hash: Bytes, signature: Signature): Point | undefined {
  const { r, s, recovery } = signature;
  if (hash.length !== 32 || r <= 0n || r >= N || s <= 0n || s >= N || recovery < 0 || recovery > 3) return undefined;
  const x = r + (recovery & 2 ? N : 0n);
  if (x >= P) return undefined;
  // The point R the signer made: x is given, and y is one of the two square roots of x³ + 7.
  const square = mod(x * x * x + 7n);
  let y = power(square, (P + 1n) / 4n, P);
  if (mod(y * y) !== square) return undefined;
  if (Number(y & 1n) !== (recovery & 1)) y = P - y;
  const invert = inverse(r, N);
  const key = settle(add(multiply(mod(s * invert, N), { x, y }), multiply(mod(-numberOf(hash) * invert, N), G)));
  return key && verify(hash, signature, key) ? key : undefined;
}

/** The numbers of a signature as 64 bytes: r, then s. */
export const signatureBytes = (signature: Pick<Signature, 'r' | 's'>): Bytes => join(bytesOf(signature.r), bytesOf(signature.s));

export const readSignature = (bytes: Bytes, recovery: number): Signature => ({ r: numberOf(bytes.subarray(0, 32)), s: numberOf(bytes.subarray(32, 64)), recovery });

/** For the tests: the curve's own facts, which every other function rests on. */
export const curve = { P, N, multiply: (times: bigint, point: Point) => settle(multiply(times, point)) };
