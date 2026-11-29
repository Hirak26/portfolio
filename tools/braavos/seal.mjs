// Write in the Iron Bank's ledger, and have what is written anchored in Bitcoin.
//
//   node tools/braavos/seal.mjs file <path> "What it is"   seal a file's fingerprint (a résumé as sent out)
//   node tools/braavos/seal.mjs record                     seal the record the site is written from, if it has changed
//   node tools/braavos/seal.mjs upgrade                    ask the calendars whether Bitcoin now holds what was sent
//   node tools/braavos/seal.mjs check                      check the whole ledger, as the page does
//
// Sealing sends one hash (32 bytes, and nothing else) to the public OpenTimestamps calendars. They answer at once
// with a promise; some hours later the hash is in a Bitcoin block, and `upgrade` fetches the proof of that and the
// block's header. Until then the entry shows on the page as waiting. It costs nothing and needs no account or key.
//
// The ledger is src/systems/braavos/ledger.json. It is only ever added to: an entry, once anyone has seen it, must
// never be changed or removed, since the whole point of the place is that it cannot be.
//
// The checking is done by the site's own modules, loaded here as Vite loads them for the site.

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const path = resolve(root, 'src/systems/braavos/ledger.json');
const [command, ...rest] = process.argv.slice(2);
const vite = await createServer({ root, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const load = (module) => vite.ssrLoadModule(`/src/systems/${module}.ts`);

const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

try {
  const { hex, unhex, unbase64 } = await load('braavos/bytes');
  const { sha256 } = await load('braavos/sha256');
  const { append, audit, findFile, lastRecord, leavesOf, proofOf, rootOfLeaves } = await load('braavos/ledger');
  const { readStamp, routesOf, graft } = await load('braavos/stamp');
  const { askCalendar, fetchHeader, nameOf, submit } = await load('braavos/calendar');
  const { readHeader, bitsOfWork } = await load('braavos/bitcoin');

  const ledger = JSON.parse(readFileSync(path, 'utf8'));
  const save = () => writeFileSync(path, `${JSON.stringify(ledger, null, 2)}\n`);

  /** Send an entry's number to the calendars, and keep what they answer. */
  const send = async (entry) => {
    const { stamp, answers } = await submit(unhex(entry.id));
    for (const answer of answers) console.log(`  ${answer.ok ? 'taken by' : 'NOT taken by'} ${nameOf(answer.calendar)}${answer.why ? ` (${answer.why})` : ''}`);
    if (stamp) entry.proof = proofOf(stamp);
    else console.log('  No calendar answered. The entry is written; run `upgrade` later to send it again.');
  };

  const report = () => {
    const found = audit(ledger);
    for (const checked of found.entries) {
      const { entry } = checked;
      const state = checked.seals.length
        ? checked.seals.map((seal) => `in Bitcoin block ${seal.height} (${new Date(seal.header.time * 1000).toISOString()}, 2^${bitsOfWork(seal.header.work).toFixed(1)} hashes of work)`).join('; ')
        : checked.waiting.length
          ? `waiting on ${checked.waiting.map((route) => nameOf(route.attestation.uri)).join(', ')}${checked.coveredBy ? `; covered by entry ${checked.coveredBy}` : ''}`
          : 'NOT SENT';
      console.log(`${entry.n}. ${entry.when}  ${entry.what}\n     ${entry.kind === 'file' ? 'SHA-256' : 'root   '} ${entry.mark}\n     number  ${entry.id}\n     ${state}`);
      for (const fault of checked.faults) console.log(`     FAULT: ${fault.says}`);
    }
    console.log(found.sound ? 'The ledger holds.' : `The ledger does NOT hold: ${found.faults} fault(s).`);
    return found;
  };

  if (command === 'file') {
    const [file, what] = rest;
    if (!file || !what) throw new Error('Say which file, and what it is: seal.mjs file <path> "Résumé, as sent out in November 2026"');
    const bytes = new Uint8Array(readFileSync(resolve(process.cwd(), file)));
    const mark = hex(sha256(bytes));
    // (The site's own SHA-256 does the hashing; the platform's is asked too, since a wrong fingerprint sealed in Bitcoin could not be taken back.)
    if (mark !== createHash('sha256').update(bytes).digest('hex')) throw new Error('The site’s SHA-256 and the platform’s disagree');
    const had = findFile(ledger, mark);
    if (had) {
      console.log(`That file is already in the ledger, as entry ${had.n} (${had.what}).`);
    } else {
      const entry = append(ledger, { when: today(), kind: 'file', what, mark, file: { name: basename(file), bytes: bytes.length } });
      console.log(`Entry ${entry.n}: ${what}\n  SHA-256 ${mark}`);
      await send(entry);
      save();
    }
  } else if (command === 'record') {
    const { theRecord } = await load('weirwood/theRecord');
    const leaves = leavesOf(theRecord().passages);
    const mark = rootOfLeaves(leaves);
    if (lastRecord(ledger)?.mark === mark) {
      console.log('The record has not changed since it was last sealed.');
    } else {
      const entry = append(ledger, { when: today(), kind: 'record', what: `The record this site is written from, in ${leaves.length} passages`, mark, leaves });
      console.log(`Entry ${entry.n}: ${entry.what}\n  root ${mark}`);
      await send(entry);
      save();
    }
  } else if (command === 'upgrade') {
    for (const entry of ledger.entries) {
      if (!entry.proof) {
        console.log(`Entry ${entry.n} was never taken by a calendar; sending it now.`);
        await send(entry);
        continue;
      }
      const stamp = readStamp(unbase64(entry.proof), unhex(entry.id));
      for (const route of routesOf(stamp)) {
        if (route.attestation.kind !== 'pending') continue;
        const asked = await askCalendar(route);
        const calendar = nameOf(route.attestation.uri);
        if (asked.state === 'waiting') console.log(`Entry ${entry.n}: ${calendar} has not reached Bitcoin with it yet.`);
        else if (asked.state === 'unreachable') console.log(`Entry ${entry.n}: ${calendar} could not be asked (${asked.why}).`);
        else if (graft(stamp, asked.more)) console.log(`Entry ${entry.n}: ${calendar} has it in Bitcoin.`);
      }
      entry.proof = proofOf(stamp);
      // Every block a proof ends in: keep its header, once two explorers agree on it and it holds the proof's root.
      for (const route of routesOf(stamp)) {
        if (route.attestation.kind !== 'bitcoin') continue;
        const { height } = route.attestation;
        if (ledger.blocks[height]) continue;
        const { header, from } = await fetchHeader(height);
        const read = readHeader(unhex(header));
        if (hex(read.merkleRoot) !== hex(route.message)) throw new Error(`Entry ${entry.n}: the proof does not arrive at the Merkle root of block ${height}. Nothing was saved.`);
        if (from.length < 2) console.log(`  (Only ${from.join()} answered for block ${height}. The header still has to carry its own proof of work, which the check below weighs.)`);
        ledger.blocks[height] = header;
        console.log(`  Block ${height}: header from ${from.join(' and ')}, mined ${new Date(read.time * 1000).toISOString()}.`);
      }
    }
    save();
    report();
  } else if (command === 'check') {
    if (!report().sound) process.exitCode = 1;
  } else {
    console.log('seal.mjs file <path> "What it is" | record | upgrade | check');
  }
} finally {
  await vite.close();
}
