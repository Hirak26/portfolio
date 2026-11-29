import { createECDH, createHash, createHmac, createPrivateKey, createPublicKey, randomBytes, sign as platformSign, verify as platformVerify } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { bitsOfWork, LEAST_WORK, readHeader } from './bitcoin';
import { base64, big, hex, join, same, unbase64, unhex, utf8 } from './bytes';
import { addressOfSecret, hashMessage, signerOf, signMessage, withCapitals } from './ethereum';
import { keccak256, sha3 } from './keccak';
import { theRecord } from '../weirwood/theRecord';
import { append, audit, bytesOf, findFile, idOf, lastRecord, leafBytes, leavesOf, NOTHING_BEFORE, proofFileFor, proofOf, rootOfLeaves, weigh, type Ledger } from './ledger';
import { theLedger } from './theLedger';
import { climb, leadsTo, leafOf, pairOf, pathOf, rootOf } from './merkle';
import { curve, G, onCurve, pointBytes, publicKeyOf, readSignature, recover, sign, signatureBytes, validSecret, verify } from './secp256k1';
import { hmac, sha256 } from './sha256';
import { Declined, findWallets, signWith, type Provider } from './wallet';
import { assay, clipped, faceOf, insideOf, readCoin, readWords, wordsOf, type Coin } from './witness';
import { graft, merge, readProofFile, readStamp, routesOf, Unreadable, writeProofFile, writeStamp, type Stamp } from './stamp';

/** Lengths around every edge of a 64-byte and a 136-byte block. */
const LENGTHS = [0, 1, 3, 31, 32, 55, 56, 57, 63, 64, 65, 119, 120, 127, 128, 135, 136, 137, 271, 272, 273, 1000, 4097];

describe('SHA-256', () => {
  it('gives the standard’s own answers', () => {
    expect(hex(sha256(utf8('')))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(hex(sha256(utf8('abc')))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(hex(sha256(utf8('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')))).toBe('248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
  });

  it('agrees with the platform’s at every length around a block’s edge', () => {
    for (const length of LENGTHS) {
      const message = randomBytes(length);
      expect(hex(sha256(message)), `${length} bytes`).toBe(createHash('sha256').update(message).digest('hex'));
    }
  });

  it('hashes a megabyte as the platform does', () => {
    const message = randomBytes(1_300_007);
    expect(hex(sha256(message))).toBe(createHash('sha256').update(message).digest('hex'));
  });

  it('makes keyed hashes as the platform does', () => {
    for (const keyLength of [0, 1, 32, 64, 65, 200]) {
      const key = randomBytes(keyLength);
      const message = randomBytes(77);
      expect(hex(hmac(key, message)), `a ${keyLength}-byte key`).toBe(createHmac('sha256', key).update(message).digest('hex'));
    }
  });
});

describe('Keccak-256', () => {
  it('has the permutation and sponge right: its SHA-3 sibling agrees with the platform’s', () => {
    for (const length of LENGTHS) {
      const message = randomBytes(length);
      expect(hex(sha3(message)), `${length} bytes`).toBe(createHash('sha3-256').update(message).digest('hex'));
    }
  });

  it('gives Ethereum’s answers', () => {
    // The hash of nothing is the code hash of every Ethereum account that has no code.
    expect(hex(keccak256(utf8('')))).toBe('c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470');
    expect(hex(keccak256(utf8('abc')))).toBe('4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45');
    // The first four bytes of this one are the selector every ERC-20 transfer begins with.
    expect(hex(keccak256(utf8('transfer(address,uint256)'))).slice(0, 8)).toBe('a9059cbb');
  });
});

describe('the Merkle tree', () => {
  const leaves = (count: number) => Array.from({ length: count }, (_, at) => leafOf(utf8(`passage ${at}`)));

  /** The root worked out the slow way the RFC defines it, to hold the real one against. */
  const slowly = (list: Uint8Array[]): Uint8Array => {
    if (list.length === 1) return list[0] as Uint8Array;
    let power = 1;
    while (power * 2 < list.length) power *= 2;
    return sha256(join([1], slowly(list.slice(0, power)), slowly(list.slice(power))));
  };

  it('folds a list of any length to one root', () => {
    expect(hex(rootOf([]))).toBe(hex(sha256(new Uint8Array(0))));
    for (const count of [1, 2, 3, 4, 5, 7, 8, 9, 67, 100]) expect(hex(rootOf(leaves(count))), `${count} leaves`).toBe(hex(slowly(leaves(count))));
  });

  it('gives every leaf a path that arrives at the root', () => {
    for (const count of [1, 2, 3, 5, 8, 13, 67]) {
      const list = leaves(count);
      const root = hex(rootOf(list));
      list.forEach((leaf, at) => expect(hex(leadsTo(leaf, pathOf(list, at))), `leaf ${at} of ${count}`).toBe(root));
    }
  });

  it('needs no more rungs than the tree is tall', () => {
    const list = leaves(67);
    for (let at = 0; at < 67; at++) expect(pathOf(list, at).length).toBeLessThanOrEqual(7);
    expect(climb(list[0] as Uint8Array, pathOf(list, 0))).toHaveLength(pathOf(list, 0).length);
  });

  it('does not arrive at the root from a changed leaf, a changed rung or the wrong place', () => {
    const list = leaves(67);
    const root = hex(rootOf(list));
    const path = pathOf(list, 20);
    expect(hex(leadsTo(leafOf(utf8('passage 20.')), path))).not.toBe(root);
    expect(hex(leadsTo(list[21] as Uint8Array, path))).not.toBe(root);
    const bent = path.map((rung, at) => (at === 2 ? { ...rung, side: rung.side === 'left' ? ('right' as const) : ('left' as const) } : rung));
    expect(hex(leadsTo(list[20] as Uint8Array, bent))).not.toBe(root);
  });

  it('cannot have a pair passed off as a leaf', () => {
    const [a, b] = leaves(2) as [Uint8Array, Uint8Array];
    expect(hex(leafOf(join(a, b)))).not.toBe(hex(pairOf(a, b)));
  });
});

// Proofs the OpenTimestamps project publishes as examples (opentimestamps-client, examples/).
//
// The first is of the PDF in which the US Department of Commerce published its GDP figures in August 2025, which
// the department itself committed to Bitcoin; it is in block 912,095. (gdp2q25-2nd.pdf.ots)
const GDP =
  'AE9wZW5UaW1lc3RhbXBzAABQcm9vZgC/ieLohOiSlAEIxwlyoSkItzwkB9nMaEK6KgIgOmkPMJDNKfMMRfDP2T3xYwIAAAACNTE71JgdZnkaPFuV+2vxQ/RN/h8czDvYS6kv5zdgPxYAAAAAAP3///83p2gTClYGpmscCXzWIlTMElmD4tqhQBvJkfaDaJ5FqgAAAAAA/f///wIAAAAAAAAAACJqIPAj0loAAAAAAAAWABRDl3KafBOqk0Nu+4ksMYw7bwcWvN3qDQAICPAgzzw8OIr2Yxk9/yM8NDxjG1U+0RCETQncte39In61nsMICPAg68bwcQyQUQuYasjGB5L14cxdsAlHObcQhzO+v21KsbAICPAgtSXmkM5drcxSKB30q55twcuWsqF60FwTs2dNDdqng3QICPAgW1UrDoX6DElEam+1/6yXVz128HRoO3G7A951S1qipisICPEgS2nFHl/N49NQXnQRigjfX3/+r9YvZF9h8QKkguioyWoICPEgX41KoznMZPU8VfQjJW42hNsiKGQE5c19DOXEq347QVUICPAgvfbt1B3tAU1H49b1Sm5efJhN/1wjPeBtIwBwzus+yYMICPEg5dqmZ9ra0Rl/rcx3LZmws2EOrLE6s0Ib2Ni/1iTuoKQICPEg+fFVnN/woD6FeYcCQVgwW0vdwZy8qt52reIkAFQPzVcICPAgyQWo6q3OzcusNtFzd/iavdL4Crc5g5peTAh89r7iD6oICPAghd3TGA2Nw0wmtfekeRXk/Lwir4LALaNzCP/8ni/PyOYICPAguDrO7lkYnyEN88VTqKWERnco4K6LCyphvjgDuItvMmQICAAFiJYNc9cZAQPf1Tc=';
/** A proof a calendar has only promised to complete. (incomplete.txt.ots) */
const PROMISED =
  'AE9wZW5UaW1lc3RhbXBzAABQcm9vZgC/ieLohOiSlAEIBcT2FqjlMQ0Z2TjP12mGTX9MzcLKi0ebEK+DVksJevnwEOdUv5OAan66poDve9ARS/QI8BC1c+iFDP2eY9HwQ/u2/CUOCPEEV8+lxPAIb7GsjU5OsOcAg9/jDS75DI4uLWh0dHBzOi8vYWxpY2UuYnRjLmNhbGVuZGFyLm9wZW50aW1lc3RhbXBzLm9yZw==';
/** What that calendar answers today when asked after its promise: the rest of the proof, ending in block 428,648 of September 2016. */
const KEPT =
  'CPEgZWO7QyqCmsjWxU0akzDSJAZkytgzjdBeY+7BKhimjVAI8CC6g92+K9Z3K0WEtG6u0jYGtxLddAqJ6Z6SdXH3f2SqIQjxIBk8gecORHK1KBH+eDfOEpOx01QrJE8n9EGCr4KH/J9OCPEgxsV2lvzTm02ZJHeInQTmiCgp9f5VYwSigdziWLeKHwcI8a4BAQAAAAG1ksoDjqqcG2mKBJsJvo7olytdDsopwZlGAnupJIrLAwAAAABIRzBEAiAPmS1dvsbtsUP3bBTkU44KUNZrrifGg89CkeR1KH7GrwIgELrpRDOQqtvS4ri591e+6ibT9cNF9+a02Bs9OQ7dOBgB/f///wIusUIAAAAAACMhAziySQ6qlJU4Qjc3zYNEmDXRBh3KiPT/rKcYG8rGfSCVrAAAAAAAAAAAImog8ARnigYACAjxIJd6w52Ju4uHnUosOPykigQMgmN5NnB/xFLJ2xOQtRXICAjwIHQmiyPmFJl9GMfAY9jYLX4dtXtfxDRsxHrCxG1UFo1xCAjxIFYMRbhU+FB8i/rPJmL+8mnCCKfl31wxRcvOQX7KzFleCAjxIA26hyG5zUrHwvzH4Vuiy58pBr/Fd8ISdHzTUtYbXX/bCAjxIIEQegENUn0Yuqh0vJnBmjp6Jd/hEKTImFvzD2w+d7rtCAjwIMo83NcJNJiz8YCzipdzIH5S/KmSwtsdZg/fobMpUAw5CAjwIMpsZGTdAs7WTJyCJGzPxibKp42eYkzBEBPjtLvAnpiRCAjwIBx64P6sAY+hm9hFmkrpcbPmyBaoclQxfgqfDslCW6dhCAjxIJAmOnPkFal13AdwZ3LbtiAO8NCiMAYhjmXUpdgRIGcwCAjxIHlTAWOw2RIklDhii9eRrJQC+nB+sxTGI3sO+QJxYlyECAgABYiWDXPXGQED6JQa';
/** The header of block 428,648, as two public explorers give it. */
const BLOCK_2016 = '000000208d4d8ed1a5fd3babdbc78d738384042b0ead38c1439b4f000000000000000000da18fe135a3bac24ea548961c6638c29d97f6258166bc9583c2e9fc8e9dd8c071baccf5708fb0418d71bd783';
/** The project's first example, from 2015: "Hello World!\n" in block 358,391. It takes a RIPEMD-160 step, which no proof made today does. (hello-world.txt.ots) */
const HELLO =
  'AE9wZW5UaW1lc3RhbXBzAABQcm9vZgC/ieLohOiSlAEIA7ogTlDRJuRnTABeBNguhMITZngK8fQ71Uo3gWtqs0AD8cgBAQAAAAHkgvnTLsw7ple2nYmAEIV7VEV6kEl5gv9W+XxOxY5vmAEAAABrSDBFAiEAslOt0dHPkIRDOKR1oE/xP8nnvSQrB3Yt6gf1YIst42cCIACyaMqcM0KzdpzdBiiRMXzc74eqwxC2hV6dk4mOu+jsASECDY5NEH0rM5sAUO/dS0oJJFqgVgSPElOWN06moqsHCcb/////AmUz5gUAAAAAGXapFAvwV9QPu6Z0SGJRX1tVojEN5XcviKyghgEAAAAAABl2qRTwBoisAAAAAAgI8SCph/cWxTORPDFMeONdNYhMrJQ/pCysSdKyxp9AA/hfiAgI8SDexVs0h+Hj9yKkm1WneDIVhieF9KOss5KEYBn3HcZKnQgI8SCyyhj0heCAR44CXas9RktBbA4ey2Ypya786MghTQQkMggI8CARsOkGYRlv9LCBPD7aFBurXpFgSDe996DJ3zfbDjoRmAgI8CDDS8GkoQk//RSMAWseZkdCkU6Tnvq+TT01ZRWRSybZ4ggI8CDD5ufDjGn2ryTCvjTrrEglft5h7AohuVNeREMne+MGRggI8SAHmL+GBuAAJOXV1UvwyWD2Kd+52taRV0VbbyZSwOjegQgI8CA/mtptYLqiRABrsKrVFEitL6+51LZIegmZz/JrkfD1NggI8SDHAwGelZqN0/rvdIm7MoukhVdHWOcJHwFGTrZYcsl1yAgI8CDL/v/1E/+EuRXj/tb515lnZjD4Nk6ipsdVf62UpbXXiAgI8SAL4jcJhZkTur1EYLvd+O0hPnyHc6Sx+s4w+Kz98JO3BQgIAAWIlg1z1xkBA/fvFQ==';
/** The header of block 912,095, as two public explorers give it. They call its difficulty 129,699,156,960,680.9. */
const BLOCK = '0040072027d5ece5d7440d91fcad537678e1400b1f58778e5c3100000000000000000000ae390025e12b85acb0cf0472c8e42ad40f78a9c6c1d832198e982941993161936e55b068912b0217d32176de';
const HEIGHT = 912095;

describe('the timestamp proof reader', () => {
  it('follows a published proof from the file to the block', () => {
    const stamp = readProofFile(unbase64(GDP));
    expect(hex(stamp.message)).toBe('c70972a12908b73c2407d9cc6842ba2a02203a690f3090cd29f30c45f0cfd93d');
    const routes = routesOf(stamp);
    expect(routes).toHaveLength(1);
    const [route] = routes as [(typeof routes)[number]];
    expect(route.attestation).toEqual({ kind: 'bitcoin', height: HEIGHT });
    // Where the steps arrive is the Merkle root in the block's header: the proof holds.
    expect(hex(route.message)).toBe(hex(readHeader(unhex(BLOCK)).merkleRoot));
    expect(route.steps).toHaveLength(40);
    expect(new Set(route.steps.map((step) => step.op.name))).toEqual(new Set(['prepend', 'append', 'sha256']));
  });

  it('writes a proof back byte for byte', () => {
    for (const example of [GDP, PROMISED]) expect(base64(writeProofFile(readProofFile(unbase64(example))))).toBe(example);
  });

  it('reads a promise, and where to ask after it', () => {
    const stamp = readProofFile(unbase64(PROMISED));
    expect(hex(stamp.message)).toBe(hex(sha256(utf8('The timestamp on this file is incomplete, and can be upgraded.\n'))));
    expect(routesOf(stamp).map((route) => route.attestation)).toEqual([{ kind: 'pending', uri: 'https://alice.btc.calendar.opentimestamps.org' }]);
  });

  it('does not arrive at the block from any other file', () => {
    const real = unbase64(GDP);
    const start = readProofFile(real).message;
    // The same steps, begun from a hash one bit away.
    const steps = real.subarray(real.length - writeStamp(readProofFile(real)).length);
    const other = Uint8Array.from(start);
    other[31] = (other[31] as number) ^ 1;
    const root = hex(readHeader(unhex(BLOCK)).merkleRoot);
    expect(hex(routesOf(readStamp(steps, start))[0]?.message ?? new Uint8Array(0))).toBe(root);
    expect(hex(routesOf(readStamp(steps, other))[0]?.message ?? new Uint8Array(0))).not.toBe(root);
  });

  it('turns away what is not a proof, whatever it is', () => {
    const real = unbase64(GDP);
    expect(() => readProofFile(utf8('not a proof at all, only some words that run on for a while'))).toThrow(Unreadable);
    expect(() => readProofFile(real.subarray(0, 300))).toThrow(Unreadable);
    expect(() => readProofFile(join(real, [0]))).toThrow(Unreadable);
    // A step the format has but no proof made today uses is refused by name, and one it has not is refused too.
    expect(() => readProofFile(unbase64(HELLO))).toThrow(/ripemd160/);
    expect(() => readStamp(Uint8Array.from([0x02, 0x00]), new Uint8Array(32))).toThrow(/sha1/);
    expect(() => readStamp(Uint8Array.from([0x55, 0x00]), new Uint8Array(32))).toThrow(Unreadable);
    // A proof that hashes forever, and one that grows without end.
    expect(() => readStamp(new Uint8Array(400).fill(0x08), new Uint8Array(32))).toThrow(Unreadable);
    const grow = join(...Array.from({ length: 5 }, () => join([0xf0, 0x80, 0x08], new Uint8Array(1024))), [0x08]);
    expect(() => readStamp(grow, new Uint8Array(32))).toThrow(Unreadable);
    // Whatever bytes arrive, it either reads them or says it cannot: it never fails any other way.
    for (let round = 0; round < 300; round++) {
      const noise = randomBytes(1 + (round % 90));
      try {
        readStamp(noise, new Uint8Array(32));
      } catch (error) {
        expect(error).toBeInstanceOf(Unreadable);
      }
    }
  });

  it('keeps an odd address out', () => {
    const address = utf8('javascript:alert(1)//<b>');
    const promise = join([0x00, 0x83, 0xdf, 0xe3, 0x0d, 0x2e, 0xf9, 0x0c, 0x8e], [address.length + 1, address.length], address);
    expect(() => readStamp(promise, new Uint8Array(32))).toThrow(/plain address/);
  });

  it('joins what a calendar learns onto what it promised', () => {
    const message = sha256(utf8('an entry'));
    const promised = readStamp(writeStamp({ message, attestations: [], ops: [{ op: { name: 'sha256' }, then: { message: sha256(message), attestations: [{ kind: 'pending', uri: 'https://a.example' }], ops: [] } }] }), message);
    const commitment = sha256(message);
    const learned: Stamp = { message: commitment, attestations: [], ops: [{ op: { name: 'append', with: utf8('x') }, then: { message: join(commitment, utf8('x')), attestations: [{ kind: 'bitcoin', height: 900000 }], ops: [] } }] };
    // A calendar that repeats its promise changes nothing.
    expect(graft(promised, { message: commitment, attestations: [{ kind: 'pending', uri: 'https://a.example' }], ops: [] })).toBe(false);
    expect(graft(promised, { ...learned, message: sha256(utf8('some other entry')) })).toBe(false);
    expect(graft(promised, learned)).toBe(true);
    expect(routesOf(promised).map((route) => route.attestation)).toEqual([{ kind: 'bitcoin', height: 900000 }]);
    // And it survives being written and read again.
    expect(routesOf(readStamp(writeStamp(promised), message))).toHaveLength(1);
  });

  it('joins a calendar’s real answer onto its real promise, and arrives at the block', () => {
    const stamp = readProofFile(unbase64(PROMISED));
    const [promise] = routesOf(stamp) as [ReturnType<typeof routesOf>[number]];
    expect(graft(stamp, readStamp(unbase64(KEPT), promise.message))).toBe(true);
    const routes = routesOf(stamp);
    expect(routes.map((route) => route.attestation)).toEqual([{ kind: 'bitcoin', height: 428648 }]);
    const [route] = routes as [(typeof routes)[number]];
    const header = readHeader(unhex(BLOCK_2016));
    expect(hex(route.message)).toBe(hex(header.merkleRoot));
    expect(header.proven).toBe(true);
    expect(new Date(header.time * 1000).toISOString().slice(0, 10)).toBe('2016-09-07');
    // The proof, made whole, still reads back from the file it began with.
    expect(routesOf(readProofFile(writeProofFile(stamp)))[0]?.attestation).toEqual({ kind: 'bitcoin', height: 428648 });
    // It is a true block, and still not one this ledger would take: the network did less work in 2016 than the
    // least a header must show here, and nothing in a ledger begun in 2026 can be in a block that old.
    expect(weigh(route, BLOCK_2016).fault).toMatch(/too little work/);
    // Begun from another promise's message, the calendar's answer does not join at all.
    const other = readProofFile(unbase64(PROMISED));
    expect(() => graft(other, readStamp(unbase64(KEPT), sha256(utf8('some other commitment'))))).not.toThrow();
    expect(routesOf(other)[0]?.attestation.kind).toBe('pending');
  });

  it('joins two calendars’ proofs of one message', () => {
    const message = sha256(utf8('an entry'));
    const from = (uri: string, salt: string): Stamp => ({ message, attestations: [], ops: [{ op: { name: 'append', with: utf8(salt) }, then: { message: join(message, utf8(salt)), attestations: [{ kind: 'pending', uri }], ops: [] } }] });
    const both = from('https://a.example', 'one');
    merge(both, from('https://b.example', 'two'));
    merge(both, from('https://b.example', 'two'));
    expect(routesOf(readStamp(writeStamp(both), message)).map((route) => route.attestation.kind === 'pending' && route.attestation.uri)).toEqual(['https://a.example', 'https://b.example']);
  });
});

describe('a Bitcoin block header', () => {
  const header = readHeader(unhex(BLOCK));

  it('is read as the explorers read it', () => {
    expect(header.hash).toBe('000000000000000000007f0753c6209263c7072e51b725e89e75a0c708b90345');
    expect(header.previous).toBe('00000000000000000000315c8e77581f0b40e1787653adfc910d44d7e5ecd527');
    expect(header).toMatchObject({ version: 537346048, time: 1756386670, bits: 386018193, nonce: 3732283859 });
    expect(new Date(header.time * 1000).toISOString()).toBe('2025-08-28T13:11:10.000Z');
  });

  it('carries its proof of work', () => {
    expect(header.proven).toBe(true);
    // "Difficulty" counts in units of 2³² hashes, less one part in 65,536 (it is measured from a target of 0xffff·2²⁰⁸).
    const difficulty = ((Number(header.work) / 2 ** 32) * 65535) / 65536;
    expect(difficulty / 129699156960680.9).toBeCloseTo(1, 9);
    expect(bitsOfWork(header.work)).toBeCloseTo(78.88, 2);
    expect(header.work > LEAST_WORK).toBe(true);
  });

  it('loses it if a single bit is changed', () => {
    for (const at of [0, 20, 40, 70, 79]) {
      const bent = unhex(BLOCK);
      bent[at] = (bent[at] as number) ^ 1;
      expect(readHeader(bent).proven, `byte ${at}`).toBe(false);
    }
  });

  it('is not fooled by an easy target', () => {
    // A forger's header: a target so easy that half of all nonces meet it. It is "proven", and worth nothing.
    const forged = unhex(BLOCK);
    forged.set([0xff, 0xff, 0x7f, 0x20], 72);
    let read = readHeader(forged);
    for (let nonce = 0; !read.proven && nonce < 64; nonce++) {
      forged[76] = nonce;
      read = readHeader(forged);
    }
    expect(read.proven).toBe(true);
    expect(read.work < LEAST_WORK).toBe(true);
  });
});

/** A ledger of three entries, the second sealed by the published example's block. (The seal is real; what it seals here is made up for the test, so the proof is built to fit.) */
function threeEntries(): Ledger {
  const ledger: Ledger = { entries: [], blocks: {} };
  append(ledger, { when: '2026-11-29', kind: 'file', what: 'A file', mark: hex(sha256(utf8('the file'))), file: { name: 'file.txt', bytes: 8 } });
  const leaves = leavesOf([
    { id: 'one', text: 'The first passage.' },
    { id: 'two', text: 'The second passage.' },
    { id: 'three', text: 'The third.' },
  ]);
  append(ledger, { when: '2026-11-30', kind: 'record', what: 'The record', mark: rootOfLeaves(leaves), leaves });
  append(ledger, { when: '2026-12-01', kind: 'file', what: 'Another file', mark: hex(sha256(utf8('another'))) });
  return ledger;
}

describe('the ledger', () => {
  it('numbers each entry by its bytes, and builds each on the one before', () => {
    const ledger = threeEntries();
    const [first, second, third] = ledger.entries as [Ledger['entries'][number], Ledger['entries'][number], Ledger['entries'][number]];
    expect(first.prev).toBe(NOTHING_BEFORE);
    expect(second.prev).toBe(first.id);
    expect(third.prev).toBe(second.id);
    expect(first.id).toBe(hex(sha256(bytesOf(first).bytes)));
    expect(audit(ledger)).toMatchObject({ sound: true, faults: 0 });
  });

  it('writes an entry so that no other entry has the same bytes', () => {
    const base = { n: 1, when: '2026-11-29', kind: 'file' as const, what: 'ab', mark: 'aa'.repeat(32), prev: NOTHING_BEFORE };
    const ids = new Set([
      idOf(base),
      idOf({ ...base, n: 2 }),
      idOf({ ...base, kind: 'record' }),
      idOf({ ...base, when: '2026-11-2', what: '9ab' }),
      idOf({ ...base, what: 'ab ' }),
      idOf({ ...base, mark: 'ab'.repeat(32) }),
      idOf({ ...base, prev: '01'.repeat(32) }),
    ]);
    expect(ids.size).toBe(7);
    // The fingerprint is the last thing in the bytes, which is what lets a proof start from the file itself.
    const { before, bytes } = bytesOf(base);
    expect(hex(bytes)).toBe(hex(before) + base.mark);
    expect(hex(big(258, 2))).toBe('0102');
  });

  it('shows a change to any entry, in that entry and in the one after', () => {
    for (const change of [
      (ledger: Ledger) => ((ledger.entries[0] as Ledger['entries'][number]).what = 'A better file'),
      (ledger: Ledger) => ((ledger.entries[0] as Ledger['entries'][number]).when = '2020-01-01'),
      (ledger: Ledger) => ((ledger.entries[0] as Ledger['entries'][number]).mark = hex(sha256(utf8('a forged file')))),
    ]) {
      const ledger = threeEntries();
      change(ledger);
      const found = audit(ledger);
      expect(found.sound).toBe(false);
      expect(found.entries[0]?.faults.map((fault) => fault.says).join(' ')).toMatch(/changed since it was written/);
    }
    // A forger who also rewrites the changed entry's number is caught by the next entry, which names the old one.
    const ledger = threeEntries();
    const first = ledger.entries[0] as Ledger['entries'][number];
    first.what = 'A better file';
    first.id = idOf(first);
    const found = audit(ledger);
    expect(found.entries[0]?.faults).toEqual([]);
    expect(found.entries[1]?.faults.map((fault) => fault.says).join(' ')).toMatch(/does not name the entry before/);
  });

  it('shows a passage changed, dropped or slipped in', () => {
    const second = (ledger: Ledger) => ledger.entries[1] as Ledger['entries'][number];
    const changed = threeEntries();
    (second(changed).leaves as { leaf: string }[])[1] = { ...(second(changed).leaves?.[1] as { id: string; leaf: string }), leaf: hex(leafOf(utf8('other words'))) };
    expect(audit(changed).entries[1]?.faults.map((fault) => fault.says).join(' ')).toMatch(/do not fold up/);
    const dropped = threeEntries();
    second(dropped).leaves?.pop();
    expect(audit(dropped).entries[1]?.faults.map((fault) => fault.says).join(' ')).toMatch(/do not fold up/);
    const entries = threeEntries();
    entries.entries.splice(1, 1);
    expect(audit(entries).sound).toBe(false);
  });

  it('finds a file by its fingerprint, and nothing by any other', () => {
    const ledger = threeEntries();
    expect(findFile(ledger, hex(sha256(utf8('the file'))))?.n).toBe(1);
    expect(findFile(ledger, hex(sha256(utf8('the file'))).toUpperCase())?.n).toBe(1);
    expect(findFile(ledger, hex(sha256(utf8('the file.'))))).toBeUndefined();
    // The record's root is not a file, though it is a fingerprint in the ledger.
    expect(findFile(ledger, (ledger.entries[1] as Ledger['entries'][number]).mark)).toBeUndefined();
  });

  it('believes a seal only when the proof arrives at a block that shows its work', () => {
    const header = readHeader(unhex(BLOCK));
    /** The ledger with its second entry given a proof of one step, said to end in the block. */
    const sealed = (lands: Uint8Array): Ledger => {
      const ledger = threeEntries();
      const second = ledger.entries[1] as Ledger['entries'][number];
      second.proof = proofOf({ message: unhex(second.id), attestations: [], ops: [{ op: { name: 'sha256' }, then: { message: lands, attestations: [{ kind: 'bitcoin', height: HEIGHT }], ops: [] } }] });
      return ledger;
    };
    // The proof says it lands on the block's root. Read again from the entry, it does not, and the audit says so.
    const claimed = sealed(header.merkleRoot);
    claimed.blocks[HEIGHT] = BLOCK;
    expect(audit(claimed).entries[1]?.faults.map((fault) => fault.says).join(' ')).toMatch(/does not arrive at the Merkle root of block 912095/);
    expect(audit(claimed).entries[1]?.seals).toHaveLength(0);
    // With no header kept, there is nothing to check it against.
    expect(audit(sealed(header.merkleRoot)).entries[1]?.faults.map((fault) => fault.says).join(' ')).toMatch(/whose header is not kept/);
  });

  it('believes a seal that holds: a header made to carry the entry, at a difficulty a test can mine', () => {
    // No test can mine a real block. So the check of the path and the check of the work are held separately above
    // (a real proof to a real header), and here the two are shown joined, with the floor on work let down.
    const ledger = threeEntries();
    const second = ledger.entries[1] as Ledger['entries'][number];
    const root = sha256(unhex(second.id));
    second.proof = proofOf({ message: unhex(second.id), attestations: [], ops: [{ op: { name: 'sha256' }, then: { message: root, attestations: [{ kind: 'bitcoin', height: 7 }], ops: [] } }] });
    const made = unhex(BLOCK);
    made.set(root, 36);
    ledger.blocks['7'] = hex(made);
    // The real header's nonce no longer fits the new root: the work is gone.
    expect(audit(ledger).entries[1]?.faults.map((fault) => fault.says).join(' ')).toMatch(/does not meet its own target/);
    // Given an easy target and a nonce that meets it, the header is "proven", and still refused for too little work.
    made.set([0xff, 0xff, 0x7f, 0x20], 72);
    for (let nonce = 0; nonce < 64 && !readHeader(made).proven; nonce++) made[76] = nonce;
    ledger.blocks['7'] = hex(made);
    const found = audit(ledger);
    expect(found.entries[1]?.faults.map((fault) => fault.says).join(' ')).toMatch(/too little work/);
    expect(found.entries[1]?.seals).toHaveLength(0);
  });

  it('counts an entry as covered by a later seal, and waits on a promise', () => {
    const ledger = threeEntries();
    const [first, second] = ledger.entries as [Ledger['entries'][number], Ledger['entries'][number]];
    first.proof = proofOf({ message: unhex(first.id), attestations: [{ kind: 'pending', uri: 'https://alice.btc.calendar.opentimestamps.org' }], ops: [] });
    const found = audit(ledger);
    expect(found.sound).toBe(true);
    expect(found.entries[0]?.waiting).toHaveLength(1);
    expect(found.entries[0]?.seals).toHaveLength(0);
    expect(found.entries.map((checked) => checked.coveredBy)).toEqual([undefined, undefined, undefined]);
    expect(second.proof).toBeUndefined();
  });

  it('gives a sealed file a proof the standard tools can start from the file itself', () => {
    const ledger = threeEntries();
    const first = ledger.entries[0] as Ledger['entries'][number];
    first.proof = proofOf({ message: unhex(first.id), attestations: [{ kind: 'pending', uri: 'https://alice.btc.calendar.opentimestamps.org' }], ops: [] });
    const checked = audit(ledger).entries[0];
    if (!checked) throw new Error('no entry');
    const file = readProofFile(proofFileFor(checked));
    // It starts from the file's own SHA-256, and its second step is the entry's number.
    expect(hex(file.message)).toBe(hex(sha256(utf8('the file'))));
    const [route] = routesOf(file);
    expect(route?.steps.map((step) => step.op.name)).toEqual(['prepend', 'sha256']);
    expect(hex(route?.message ?? new Uint8Array(0))).toBe(first.id);
    expect(same(route?.steps[0]?.result ?? new Uint8Array(0), checked.bytes)).toBe(true);
  });
});

describe('the curve', () => {
  it('has its generator on it, and comes back to nowhere after N steps', () => {
    expect(onCurve(G)).toBe(true);
    expect(curve.multiply(curve.N, G)).toBeUndefined();
    expect(curve.multiply(curve.N + 1n, G)).toEqual(G);
    expect(onCurve({ x: G.x, y: G.y + 1n })).toBe(false);
  });

  it('makes the public keys the platform makes', () => {
    for (let round = 0; round < 6; round++) {
      const ecdh = createECDH('secp256k1');
      ecdh.generateKeys();
      const secret = unhex(ecdh.getPrivateKey('hex').padStart(64, '0'));
      // (The platform writes a public key as a 4, then x, then y.)
      expect(`04${hex(pointBytes(publicKeyOf(secret)))}`).toBe(ecdh.getPublicKey('hex'));
    }
  });

  /** The platform's key objects for a secret, to sign and check with OpenSSL. */
  const platformKeys = (secret: Uint8Array) => {
    const point = pointBytes(publicKeyOf(secret));
    const jwk = { kty: 'EC', crv: 'secp256k1', x: Buffer.from(point.subarray(0, 32)).toString('base64url'), y: Buffer.from(point.subarray(32)).toString('base64url') };
    return { secret: createPrivateKey({ key: { ...jwk, d: Buffer.from(secret).toString('base64url') }, format: 'jwk' }), open: createPublicKey({ key: jwk, format: 'jwk' }) };
  };

  it('signs what the platform accepts, and accepts what the platform signs', () => {
    for (let round = 0; round < 4; round++) {
      const secret = randomBytes(32);
      const keys = platformKeys(secret);
      const message = randomBytes(40 + round);
      const hash = sha256(message);
      // Ours, checked by OpenSSL.
      const ours = sign(hash, secret);
      expect(platformVerify('sha256', message, { key: keys.open, dsaEncoding: 'ieee-p1363' }, signatureBytes(ours))).toBe(true);
      // OpenSSL's, checked by ours.
      const theirs = platformSign('sha256', message, { key: keys.secret, dsaEncoding: 'ieee-p1363' });
      expect(verify(hash, readSignature(theirs, 0), publicKeyOf(secret))).toBe(true);
      // And neither holds for another message or another key.
      expect(verify(sha256(randomBytes(40)), ours, publicKeyOf(secret))).toBe(false);
      expect(verify(hash, ours, publicKeyOf(randomBytes(32)))).toBe(false);
    }
  });

  it('signs the same message the same way every time, and always with the lower s', () => {
    const secret = randomBytes(32);
    const hash = sha256(utf8('the same words'));
    expect(sign(hash, secret)).toEqual(sign(hash, secret));
    for (let round = 0; round < 6; round++) expect(sign(sha256(randomBytes(8)), secret).s <= curve.N >> 1n).toBe(true);
  });

  it('works back from a signature to the key that made it', () => {
    for (let round = 0; round < 5; round++) {
      const secret = randomBytes(32);
      const hash = sha256(randomBytes(20));
      const signature = sign(hash, secret);
      expect(recover(hash, signature)).toEqual(publicKeyOf(secret));
      // Told the wrong one of the two candidate points, it names some other key.
      expect(recover(hash, { ...signature, recovery: signature.recovery ^ 1 })).not.toEqual(publicKeyOf(secret));
    }
  });

  it('turns away what is not a key or a signature', () => {
    const hash = sha256(utf8('x'));
    expect(validSecret(new Uint8Array(32))).toBe(false);
    expect(validSecret(new Uint8Array(32).fill(0xff))).toBe(false);
    expect(validSecret(new Uint8Array(31).fill(1))).toBe(false);
    expect(() => publicKeyOf(new Uint8Array(32))).toThrow();
    expect(verify(hash, { r: 0n, s: 1n }, G)).toBe(false);
    expect(verify(hash, { r: 1n, s: curve.N }, G)).toBe(false);
    expect(verify(hash, { r: 1n, s: 1n }, { x: 1n, y: 1n })).toBe(false);
    expect(recover(hash, { r: 0n, s: 1n, recovery: 0 })).toBeUndefined();
    expect(recover(hash, { r: 1n, s: 1n, recovery: 7 })).toBeUndefined();
  });
});

describe('Ethereum’s addresses and signed messages', () => {
  it('sets an address’s capitals as the standard’s own examples have them', () => {
    // From EIP-55.
    for (const address of ['0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed', '0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359', '0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB', '0xD1220A0cf47c7B9Be7A2E6BA89F429762e7b9aDb']) {
      expect(withCapitals(address.toLowerCase())).toBe(address);
    }
    expect(() => withCapitals('0x1234')).toThrow();
  });

  it('gives the well-known address of the simplest key', () => {
    // The secret key 1, whose public key is the generator itself.
    expect(addressOfSecret(unhex('01'.padStart(64, '0')))).toBe('0x7E5F4552091A69125d5DfCb7b8C2659029395Bdf');
  });

  it('names the signer of a message from the signature alone', () => {
    const secret = randomBytes(32);
    const message = 'I have seen the ledger.\nEvery word of it — and an é.';
    const signature = signMessage(message, secret);
    expect(signature).toMatch(/^0x[0-9a-f]{130}$/);
    expect(['1b', '1c']).toContain(signature.slice(-2));
    expect(signerOf(message, signature)).toBe(addressOfSecret(secret));
    // One letter changed and it is some other address's signature, or nobody's.
    expect(signerOf(message.replace('seen', 'sean'), signature)).not.toBe(addressOfSecret(secret));
    // A wallet that ends with 0 or 1 where most end with 27 or 28 is read the same.
    const plain = `${signature.slice(0, -2)}0${Number.parseInt(signature.slice(-2), 16) - 27}`;
    expect(signerOf(message, plain)).toBe(addressOfSecret(secret));
  });

  it('reads a message hash as wallets do', () => {
    // The preamble counts the message's bytes, not its letters.
    expect(hex(hashMessage('é'))).toBe(hex(keccak256(join(utf8('\x19Ethereum Signed Message:\n2'), utf8('é')))));
  });

  it('names no signer for what is not a signature', () => {
    for (const not of ['', '0x', 'hello', `0x${'00'.repeat(65)}`, `0x${'ff'.repeat(65)}`, `0x${'11'.repeat(64)}`, `0x${'11'.repeat(64)}1d`, '<svg onload=alert(1)>']) {
      expect(signerOf('a message', not), not).toBeUndefined();
    }
  });
});

describe('the iron coin', () => {
  const ledger = threeEntries();
  const head = ledger.entries.at(-1) as Ledger['entries'][number];
  const secret = sha256(utf8('a witness’s throwaway key'));
  const words = wordsOf({ entry: head.n, head: head.id, seen: '2026-11-29' });
  const coin: Coin = { words, signature: signMessage(words, secret), address: addressOfSecret(secret) };

  it('reads back the words a witness signs, and nothing that only resembles them', () => {
    expect(readWords(words)).toEqual({ entry: 3, head: head.id, seen: '2026-11-29' });
    expect(words).toMatch(/^[\x20-\x7e\n]+$/);
    for (const not of [`${words}\n`, ` ${words}`, words.replace('entry 3', 'entry 03'), words.replace('Head: ', 'Head: 0x'), words.replace('nothing', 'everything'), words.toUpperCase(), '']) {
      expect(readWords(not), not).toBeUndefined();
    }
  });

  it('passes a true coin', () => {
    const found = assay(coin, ledger);
    expect(found.good).toBe(true);
    expect(found.checks).toHaveLength(3);
    expect(found.checks.at(-1)?.says).toMatch(/newest/);
  });

  it('still passes it when the ledger has grown, and says so', () => {
    const grown = threeEntries();
    append(grown, { when: '2026-12-25', kind: 'file', what: 'One more', mark: hex(sha256(utf8('more'))) });
    const found = assay(coin, grown);
    expect(found.good).toBe(true);
    expect(found.checks.at(-1)?.says).toMatch(/grown since/);
  });

  it('fails a clipped coin, a borrowed one and a made-up one', () => {
    const clip = clipped(coin);
    expect(clip.words).not.toBe(coin.words);
    expect(readWords(clip.words)).toBeDefined();
    expect(assay(clip, ledger).good).toBe(false);
    expect(assay(clip, ledger).checks[1]?.says).toMatch(/not this address’s signature/);
    // Someone else's name on a true signature.
    expect(assay({ ...coin, address: addressOfSecret(sha256(utf8('another'))) }, ledger).good).toBe(false);
    // A signature of other words.
    expect(assay({ ...coin, signature: signMessage('other words', secret) }, ledger).good).toBe(false);
    expect(assay({ ...coin, signature: `0x${'00'.repeat(65)}` }, ledger).checks[1]?.says).toMatch(/by anyone/);
    expect(assay({ words: 'I am a coin', signature: signMessage('I am a coin', secret), address: addressOfSecret(secret) }, ledger).good).toBe(false);
  });

  it('shows a ledger rewritten behind a witness’s back', () => {
    // The keeper changes an old entry and renumbers everything after it, so the ledger agrees with itself again.
    const rewritten = threeEntries();
    const [first, second, third] = rewritten.entries as [Ledger['entries'][number], Ledger['entries'][number], Ledger['entries'][number]];
    first.what = 'A better file';
    first.id = idOf(first);
    second.prev = first.id;
    second.id = idOf(second);
    third.prev = second.id;
    third.id = idOf(third);
    expect(audit(rewritten).sound).toBe(true);
    // The coin remembers.
    const found = assay(coin, rewritten);
    expect(found.good).toBe(false);
    expect(found.checks.at(-1)?.says).toMatch(/has been rewritten/);
    // And a ledger cut short is no better.
    rewritten.entries.pop();
    expect(assay(coin, rewritten).checks.at(-1)?.says).toMatch(/has only 2/);
  });

  it('is read out of its picture as data, and out of nothing else', () => {
    const picture = `<svg xmlns="http://www.w3.org/2000/svg"><metadata id="house-modi-coin">${insideOf(coin)}</metadata><circle r="4"/></svg>`;
    expect(readCoin(picture)).toEqual(coin);
    expect(readCoin('<svg><circle r="4"/></svg>')).toBeUndefined();
    expect(readCoin('')).toBeUndefined();
    expect(readCoin('<metadata id="house-modi-coin">not base64 !!</metadata>')).toBeUndefined();
    expect(readCoin(`<metadata id="house-modi-coin">${base64(utf8('{"words": 1}'))}</metadata>`)).toBeUndefined();
    expect(readCoin(`<metadata id="house-modi-coin">${base64(utf8('[1,2,3]'))}</metadata>`)).toBeUndefined();
    expect(readCoin(`<metadata id="house-modi-coin">${base64(utf8(JSON.stringify({ ...coin, address: '<script>alert(1)</script>' })))}</metadata>`)).toBeUndefined();
    expect(readCoin(`<metadata id="house-modi-coin">${'A'.repeat(5000)}</metadata>`)).toBeUndefined();
    expect(readCoin(`<metadata id="house-modi-coin">${insideOf(coin)}`)).toBeUndefined();
  });

  it('has a face of its own for every signer', () => {
    const face = faceOf(coin);
    expect(face.rings.map((ring) => ring.length)).toEqual([12, 12, 12]);
    expect(face.rim).toHaveLength(48);
    expect(face.rim.every((depth) => depth >= 0 && depth <= 1)).toBe(true);
    expect(faceOf(coin)).toEqual(face);
    const other = sha256(utf8('another'));
    expect(faceOf({ address: addressOfSecret(other), signature: signMessage(words, other) })).not.toEqual(face);
  });
});

describe('a visitor’s wallet', () => {
  /** A wallet that speaks the standard protocol, signing with this site's own code. */
  const standIn = (secret: Uint8Array, says: { declines?: boolean } = {}): Provider => ({
    async request({ method, params }) {
      if (says.declines) throw Object.assign(new Error('User rejected the request.'), { code: 4001 });
      if (method === 'eth_requestAccounts') return [addressOfSecret(secret)];
      if (method === 'personal_sign') {
        const [message, address] = params as [string, string];
        if (address !== addressOfSecret(secret)) throw new Error('not my address');
        return signMessage(new TextDecoder().decode(unhex(message.slice(2))), secret);
      }
      throw new Error(`unsupported: ${method}`);
    },
  });
  const secret = sha256(utf8('a wallet’s key'));

  it('finds the wallets that announce themselves, and an older one that only sits there', async () => {
    const page = new EventTarget();
    page.addEventListener('eip6963:requestProvider', () => {
      for (const name of ['Rabbit', 'Fox']) page.dispatchEvent(Object.assign(new Event('eip6963:announceProvider'), { detail: { info: { name, uuid: name }, provider: standIn(secret) } }));
      page.dispatchEvent(Object.assign(new Event('eip6963:announceProvider'), { detail: { info: { name: 'Broken' }, provider: {} } }));
    });
    expect((await findWallets(page, 5)).map((wallet) => wallet.name)).toEqual(['Rabbit', 'Fox']);
    expect(await findWallets(new EventTarget(), 5)).toEqual([]);
    const old = Object.assign(new EventTarget(), { ethereum: standIn(secret) });
    expect((await findWallets(old, 5)).map((wallet) => wallet.name)).toEqual(['Your browser’s wallet']);
  });

  it('gets a signature that names the wallet’s address', async () => {
    const words = wordsOf({ entry: 1, head: 'ab'.repeat(32), seen: '2026-11-29' });
    const signed = await signWith({ name: 'Rabbit', provider: standIn(secret) }, words);
    expect(signed.address).toBe(addressOfSecret(secret));
    expect(signerOf(words, signed.signature)).toBe(signed.address);
  });

  it('says so plainly when the owner declines, or the wallet answers nonsense', async () => {
    await expect(signWith({ name: 'Rabbit', provider: standIn(secret, { declines: true }) }, 'words')).rejects.toBeInstanceOf(Declined);
    await expect(signWith({ name: 'Odd', provider: { request: async () => 'nonsense' } }, 'words')).rejects.toThrow(/no address/);
    await expect(signWith({ name: 'Odd', provider: { request: async ({ method }) => (method === 'eth_requestAccounts' ? [addressOfSecret(secret)] : '0x1234') } }, 'words')).rejects.toThrow(/not a signature/);
  });
});

describe('the ledger as it is kept', () => {
  const found = audit(theLedger);

  it('holds: every number, link, proof and block', () => {
    expect(found.entries.flatMap((checked) => checked.faults.map((fault) => `entry ${checked.entry.n}: ${fault.says}`))).toEqual([]);
    expect(found.sound).toBe(true);
    expect(theLedger.entries.length).toBeGreaterThanOrEqual(2);
  });

  it('has sent every entry out: each is in Bitcoin, or with a calendar that has promised', () => {
    for (const checked of found.entries) expect(checked.seals.length + checked.waiting.length, `entry ${checked.entry.n}`).toBeGreaterThan(0);
  });

  it('believes no block that shows less work than Bitcoin did in 2020', () => {
    for (const checked of found.entries) for (const seal of checked.seals) expect(seal.header.work >= LEAST_WORK, `block ${seal.height}`).toBe(true);
    expect(bitsOfWork(LEAST_WORK)).toBe(76);
  });

  it('has sealed the record as it now stands', () => {
    // If this fails, the content has changed since the record was sealed. Seal it again (it adds an entry; nothing
    // is rewritten): `npm run seal -- record`, and some hours later `npm run seal -- upgrade`.
    const sealed = lastRecord(theLedger);
    expect(sealed?.mark, 'The record has changed since it was sealed. Run: npm run seal -- record').toBe(rootOfLeaves(leavesOf(theRecord().passages)));
    expect(sealed?.leaves?.map((leaf) => leaf.id)).toEqual(theRecord().passages.map((passage) => passage.id));
  });

  it('can lead every passage of the record up to the sealed root', () => {
    const sealed = lastRecord(theLedger);
    const leaves = (sealed?.leaves ?? []).map((leaf) => unhex(leaf.leaf));
    theRecord().passages.forEach((passage, at) => {
      expect(hex(leadsTo(leafOf(leafBytes(passage)), pathOf(leaves, at))), passage.id).toBe(sealed?.mark);
      // And one letter more in any of them leads somewhere else.
      if (at % 9 === 0) expect(hex(leadsTo(leafOf(leafBytes({ id: passage.id, text: `${passage.text} ` })), pathOf(leaves, at))), passage.id).not.toBe(sealed?.mark);
    });
  });

  it('names its résumé by a fingerprint a file can be held against', () => {
    const [first] = theLedger.entries;
    expect(first).toMatchObject({ kind: 'file', n: 1 });
    expect(findFile(theLedger, first?.mark ?? '')?.n).toBe(1);
    expect(findFile(theLedger, hex(sha256(utf8('some other file'))))).toBeUndefined();
  });
});
