// The Iron Bank's screen. Three leaves: the ledger, with the proof that each
// entry is anchored in Bitcoin laid out rung by rung; a line of the record to
// forge, to see where a forgery breaks; and the iron coin a witness takes
// away. Every check shown is done here, in the page, when it is shown.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, ReactNode, Ref } from 'react';
import { debug } from '../../system/debug';
import { releaseShutter } from '../../system/shutter';
import type { SystemProps } from '../registry';
import type { Passage } from '../weirwood/record';
import { theRecord } from '../weirwood/theRecord';
import { bitsOfWork } from './bitcoin';
import { hex, short, unhex, utf8, type Bytes } from './bytes';
import { askCalendar, askExplorers, EXPLORERS, fetchHeader, nameOf, type Sighting } from './calendar';
import { addressOfSecret, signMessage } from './ethereum';
import { audit, findFile, idOf, lastRecord, leafBytes, PREAMBLE, proofFileFor, weigh, type Checked, type Entry, type Ledger, type Seal } from './ledger';
import { climb, leafOf, pathOf } from './merkle';
import { validSecret } from './secp256k1';
import { sha256 } from './sha256';
import { graft, routesOf, sayOp, type Route, type Stamp } from './stamp';
import { theLedger } from './theLedger';
import { Declined, findWallets, signWith, type Provider, type Wallet } from './wallet';
import { assay, clipped, faceOf, fileNameOf, insideOf, readCoin, wordsOf, type Coin } from './witness';
import './braavos.css';

const LEAVES = [
  { id: 'ledger', name: 'The ledger', plain: 'what is sealed, and the proof of it' },
  { id: 'forge', name: 'Forge a line', plain: 'change his record and see where it breaks' },
  { id: 'coin', name: 'The iron coin', plain: 'sign as a witness, with a wallet or without' },
] as const;
type Leaf = (typeof LEAVES)[number]['id'];

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2026-11-29" as "29 November 2026". */
const day = (when: string) => {
  const [year, month, date] = when.split('-').map(Number);
  return `${date} ${MONTHS[(month ?? 1) - 1]} ${year}`;
};

/** A block's time as "29 November 2026, 22:13 UTC". */
const clock = (seconds: number) => {
  const at = new Date(seconds * 1000);
  return `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]} ${at.getUTCFullYear()}, ${String(at.getUTCHours()).padStart(2, '0')}:${String(at.getUTCMinutes()).padStart(2, '0')} UTC`;
};

const count = (value: number) => value.toLocaleString('en-US');
const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

/** A hash, shown short, with the whole of it a hover away. */
function Hash({ of, keep = 8 }: { of: string; keep?: number }) {
  return (
    <code className="ib-hash" title={of}>
      {short(of, keep)}
    </code>
  );
}

type State = 'ok' | 'bad' | 'wait' | 'idle';
const TICKS: { [state in State]: string } = { ok: '✓', bad: '✗', wait: '…', idle: '·' };

function Rung({ state, title, children }: { state: State; title: string; children: ReactNode }) {
  return (
    <li data-state={state}>
      {state === 'idle' ? (
        <span className="ib-tick" aria-hidden="true">
          {TICKS[state]}
        </span>
      ) : (
        <span className="ib-tick" role="img" aria-label={state === 'ok' ? 'Checked' : state === 'bad' ? 'Failed' : 'Waiting'}>
          {TICKS[state]}
        </span>
      )}
      <div>
        <h4>{title}</h4>
        {children}
      </div>
    </li>
  );
}

/** What has been learned about an entry since the page opened, by asking the calendars. */
interface Live {
  asking: boolean;
  answers: { calendar: string; says: string }[];
  seals: Seal[];
  stamp?: Stamp;
}

/** An entry's bytes, set out field by field. */
function EntryBytes({ checked }: { checked: Checked }) {
  const { entry } = checked;
  const when = utf8(entry.when);
  const what = utf8(entry.what);
  const fields: { name: string; bytes: Bytes; says?: string }[] = [
    { name: 'what kind of thing this is', bytes: PREAMBLE, says: '“House Modi ledger 1”' },
    { name: 'its place in the ledger', bytes: checked.bytes.subarray(PREAMBLE.length, PREAMBLE.length + 4), says: String(entry.n) },
    { name: 'the number of the entry before', bytes: unhex(entry.prev), ...(entry.n === 1 ? { says: 'none: this is the first' } : {}) },
    { name: 'file or record', bytes: checked.bytes.subarray(PREAMBLE.length + 36, PREAMBLE.length + 37), says: entry.kind },
    { name: 'the day, with its length before it', bytes: checked.bytes.subarray(PREAMBLE.length + 37, PREAMBLE.length + 39 + when.length), says: entry.when },
    { name: 'the description, with its length before it', bytes: checked.bytes.subarray(PREAMBLE.length + 39 + when.length, PREAMBLE.length + 41 + when.length + what.length), says: entry.what },
    { name: 'the fingerprint', bytes: unhex(entry.mark) },
  ];
  return (
    <dl className="ib-bytes">
      {fields.map((field) => (
        <div key={field.name}>
          <dt>
            {field.name} <i>{field.bytes.length} bytes</i>
          </dt>
          <dd>
            <code>{hex(field.bytes)}</code>
            {field.says && <span>{field.says}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Steps({ route }: { route: Route }) {
  return (
    <ol className="ib-steps">
      {route.steps.map((step, at) => (
        <li key={at}>
          <span>
            {sayOp(step.op)}
            {step.op.with && <code title={hex(step.op.with)}> {short(hex(step.op.with), 6)}</code>}
          </span>
          <Hash of={hex(step.result)} keep={10} />
        </li>
      ))}
    </ol>
  );
}

function download(name: string, bytes: Bytes | string, type: string) {
  const url = URL.createObjectURL(new Blob([typeof bytes === 'string' ? bytes : Uint8Array.from(bytes)], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The proof of one entry, from what was sealed down to the block that holds it. */
function Proof({ checked, live, was, onAsk, onForge }: { checked: Checked; live: Live | undefined; was: string | undefined; onAsk(): void; onForge(): void }) {
  const { entry } = checked;
  /** Whether the entry has been given a number other than the one that was sent out (by the visitor, trying to rewrite it). */
  const renumbered = was !== undefined && was !== entry.id;
  const seals = renumbered ? [] : checked.seals.length > 0 ? checked.seals : (live?.seals ?? []);
  const seal = seals[0];
  const [sightings, setSightings] = useState<Sighting[] | 'asking' | undefined>();
  const hashed = !checked.faults.some((fault) => fault.about === 'number');
  const linked = !checked.faults.some((fault) => fault.about === 'link');
  const other = checked.faults.filter((fault) => fault.about === 'record' || fault.about === 'proof');
  const calendars = checked.waiting.map((route) => (route.attestation.kind === 'pending' ? nameOf(route.attestation.uri) : ''));

  const askAround = async (height: number) => {
    setSightings('asking');
    setSightings(await askExplorers(height));
  };
  // For stills, with `?trouble=ask&later` or `explorers&later`: the buttons are pressed, and the page photographed when the world has answered.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    if (debug.trouble === 'ask' && !seal) {
      asked.current = true;
      onAsk();
    } else if (debug.trouble === 'explorers' && seal) {
      asked.current = true;
      void askAround(seal.height);
    }
  });
  useEffect(() => {
    // (Where there is nothing to ask, because the entry is already sealed or is not yet, the page is ready as it is.)
    if (debug.trouble === 'ask' && (seal || (live && !live.asking))) releaseShutter();
    if (debug.trouble === 'explorers' && (!seal || Array.isArray(sightings))) {
      // (The explorers' answers are the last thing in the proof, below what a photograph of the top would show.)
      document.getElementById('ib-leaf')?.scrollTo(0, 100_000);
      releaseShutter();
    }
  }, [live, sightings, seal]);

  return (
    <section className="ib-proof" aria-label={`The proof of entry ${entry.n}`}>
      <header>
        <p className="ib-no">
          Entry {entry.n} · {day(entry.when)}
        </p>
        <h3>{entry.what}</h3>
      </header>
      <ol className="ib-rungs">
        <Rung state="idle" title={entry.kind === 'file' ? 'The file’s fingerprint' : 'The record’s fingerprint'}>
          {entry.kind === 'file' ? (
            <p>
              The SHA-256 of the file{entry.file ? ` (${count(entry.file.bytes)} bytes)` : ''}: <Hash of={entry.mark} keep={12} />. Change one byte of the file and this changes entirely.
            </p>
          ) : (
            <p>
              The root of a Merkle tree over the record’s {entry.leaves?.length ?? 0} passages: <Hash of={entry.mark} keep={12} />. Any one passage can be shown to be under it with a handful of
              hashes.{' '}
              <button type="button" className="ib-link" onClick={onForge}>
                Follow a passage up to it
              </button>
            </p>
          )}
        </Rung>

        <Rung state={hashed ? 'ok' : 'bad'} title="The entry’s number">
          <p>
            Its {checked.bytes.length} bytes, hashed just now, give <Hash of={entry.id} keep={12} />
            {hashed ? ', the number it is filed under.' : ', which is NOT the number it is filed under: it has been changed since it was written.'}
          </p>
          <details open={debug.trouble === 'bytes'}>
            <summary>The {checked.bytes.length} bytes</summary>
            <EntryBytes checked={checked} />
          </details>
        </Rung>

        <Rung state={linked ? 'ok' : 'bad'} title="Built on the entry before">
          <p>
            {entry.n === 1
              ? linked
                ? 'The first entry: it names nothing before it.'
                : checked.faults.find((fault) => fault.about === 'link')?.says
              : linked
                ? `Its bytes hold entry ${entry.n - 1}’s number, so entry ${entry.n - 1} cannot be altered without this number changing too.`
                : checked.faults.find((fault) => fault.about === 'link')?.says}
          </p>
        </Rung>

        {renumbered ? (
          <Rung state="bad" title="Nothing vouches for this number">
            <p>
              The calendars were sent <Hash of={was} keep={12} />, the number this entry had before you changed it. They hold that one, and Bitcoin holds or will hold it; no proof leads from
              the new number to any block.
            </p>
          </Rung>
        ) : seal ? (
          <>
            <Rung state="ok" title="Carried to Bitcoin">
              <p>
                {seal.route.steps.length} small steps (put these bytes before, put these after, hash) lead from the number to <Hash of={hex(seal.route.message)} keep={12} />. Each was done here
                just now.
              </p>
              <details open={debug.trouble === 'steps'}>
                <summary>The {seal.route.steps.length} steps</summary>
                <Steps route={seal.route} />
              </details>
            </Rung>
            <Rung state="ok" title={`In Bitcoin block ${count(seal.height)}`}>
              <p>
                Where the steps arrive is the Merkle root in that block’s header. The block was mined on <strong>{clock(seal.header.time)}</strong>, so this entry existed by then. (A block’s
                clock may be out by up to two hours.)
              </p>
            </Rung>
            <Rung state="ok" title="The block’s proof of work">
              <p>
                The header’s hash, worked out here, is <Hash of={seal.header.hash} keep={22} />: below its target, which takes about 2<sup>{bitsOfWork(seal.header.work).toFixed(0)}</sup>{' '}
                tries to meet. No one can make another header, for another root, without doing that work again, and then the work of every block mined since.
              </p>
            </Rung>
            <Rung state={Array.isArray(sightings) ? (sightings.some((seen) => seen.hash === seal.header.hash) && !sightings.some((seen) => seen.hash && seen.hash !== seal.header.hash) ? 'ok' : 'bad') : 'idle'} title="Do not take this page’s word">
              <p>
                The header is kept with the ledger, and proves its own work. Whether it is block {count(seal.height)} of the real chain, anyone can say:{' '}
                <button type="button" className="ib-link" onClick={() => void askAround(seal.height)} disabled={sightings === 'asking'}>
                  {sightings === 'asking' ? 'Asking…' : 'ask two public explorers'}
                </button>
                {entry.kind === 'file' && checked.stamp && (
                  <>
                    , or{' '}
                    <button type="button" className="ib-link" onClick={() => download(`${entry.file?.name ?? `entry-${entry.n}`}.ots`, proofFileFor({ ...checked, ...(live?.stamp ? { stamp: live.stamp } : {}) }), 'application/octet-stream')}>
                      take the proof away
                    </button>{' '}
                    and check it with the OpenTimestamps tools and your own copy of the file
                  </>
                )}
                .
              </p>
              {Array.isArray(sightings) && (
                <ul className="ib-sightings">
                  {sightings.map((seen) => (
                    <li key={seen.explorer} data-ok={seen.hash === seal.header.hash}>
                      <b>{seen.explorer}</b>{' '}
                      {seen.hash === undefined ? `could not be asked (${seen.why}).` : seen.hash === seal.header.hash ? `gives block ${count(seal.height)} this same hash.` : 'gives that block ANOTHER hash.'}{' '}
                      {seen.hash === seal.header.hash && (
                        <a href={`${EXPLORERS.find((explorer) => explorer.name === seen.explorer)?.page}${seal.header.hash}`} target="_blank" rel="noopener noreferrer">
                          See the block
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Rung>
          </>
        ) : checked.waiting.length > 0 ? (
          <Rung state="wait" title="On its way to Bitcoin">
            <p>
              The number was sent to {calendars.length === 1 ? 'a public calendar' : `${calendars.length} public calendars`} ({calendars.join(', ')}). Each has put it in its own tree and promised
              to commit that tree to a Bitcoin block, which takes some hours.
              {checked.coveredBy ? ` Entry ${checked.coveredBy}, which is built on this one, is already in Bitcoin, and so vouches for it.` : ''}{' '}
              <button type="button" className="ib-link" onClick={onAsk} disabled={live?.asking}>
                {live?.asking ? 'Asking…' : 'Ask them now'}
              </button>
            </p>
            <details open={debug.trouble === 'steps'}>
              <summary>
                The steps so far ({(checked.waiting[0] as Route).steps.length}, to {calendars[0]})
              </summary>
              <Steps route={checked.waiting[0] as Route} />
            </details>
            {live && live.answers.length > 0 && (
              <ul className="ib-sightings">
                {live.answers.map((answer) => (
                  <li key={answer.calendar}>
                    <b>{answer.calendar}</b> {answer.says}
                  </li>
                ))}
              </ul>
            )}
          </Rung>
        ) : (
          <Rung state="bad" title="Not sent">
            <p>This entry’s number has not been sent to a calendar, so nothing outside this page vouches for it yet.</p>
          </Rung>
        )}

        {other.map((fault) => (
          <Rung state="bad" title="Found wrong" key={fault.says}>
            <p>{fault.says}</p>
          </Rung>
        ))}
      </ol>
    </section>
  );
}

/** What a file handed over turned out to be. */
type Copy = { name: string; bytes: number; mark: string; took: number; entry: Entry | undefined } | { name: string; why: string };

/** The largest file the page will hash: far more than any résumé, and little enough to hold in memory. */
const LARGEST = 150 * 1024 * 1024;

/** How far the visitor has gone in rewriting the ledger: not at all, an old entry backdated, or that entry also given a new number to match. */
type Rewrite = 0 | 1 | 2;

/** A copy of the ledger with its first entry dated a year earlier, and (at the second step) renumbered to hide it. */
function rewritten(step: Rewrite): Ledger {
  const copy = structuredClone(theLedger);
  const [first] = copy.entries;
  if (!first || step === 0) return copy;
  first.when = `${Number(first.when.slice(0, 4)) - 1}${first.when.slice(4)}`;
  if (step === 2) first.id = idOf(first);
  return copy;
}

function LedgerLeaf({ kept, took, onForge }: { kept: ReturnType<typeof audit>; took: number; onForge(): void }) {
  const [rewrite, setRewrite] = useState<Rewrite>(debug.trouble === 'backdate' ? 1 : debug.trouble === 'renumber' ? 2 : 0);
  const found = useMemo(() => (rewrite === 0 ? kept : audit(rewritten(rewrite))), [rewrite, kept]);
  const [chosen, setChosen] = useState(() => {
    const wanted = debug.rung ?? (rewrite === 1 ? 1 : rewrite === 2 ? 2 : found.entries.length);
    return Math.min(Math.max(1, wanted), Math.max(1, found.entries.length));
  });
  const [live, setLive] = useState<{ [n: number]: Live }>({});
  const [copy, setCopy] = useState<Copy>();
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const checked = found.entries[chosen - 1];

  const take = async (file: File) => {
    if (file.size > LARGEST) {
      setCopy({ name: file.name, why: 'It is larger than this page will read.' });
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const started = performance.now();
      const mark = hex(sha256(bytes));
      const entry = findFile(theLedger, mark);
      setCopy({ name: file.name, bytes: bytes.length, mark, took: performance.now() - started, entry });
      if (entry) setChosen(entry.n);
    } catch {
      setCopy({ name: file.name, why: 'It could not be read.' });
    }
  };
  const chose = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    if (file) void take(file);
    event.currentTarget.value = '';
  };
  const dropped = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    const file = event.dataTransfer.files[0];
    if (file) void take(file);
  };

  // For stills, with `?trouble=copy&file=<address>&later`: a file is fetched and handed to the real file box, as if chosen.
  useEffect(() => {
    if (debug.trouble !== 'copy' || !debug.file || !input.current) return;
    const box = input.current;
    void fetch(debug.file)
      .then((response) => response.blob())
      .then((blob) => {
        const hand = new DataTransfer();
        hand.items.add(new File([blob], decodeURIComponent((debug.file as string).split('/').at(-1) ?? 'file')));
        box.files = hand.files;
        box.dispatchEvent(new Event('change', { bubbles: true }));
      });
  }, []);
  useEffect(() => {
    if (debug.trouble === 'copy' && copy) releaseShutter();
  }, [copy]);

  /** Ask each calendar that made a promise whether it has kept it, and weigh whatever it answers. */
  const ask = async (asked: Checked) => {
    if (!asked.stamp) return;
    const n = asked.entry.n;
    setLive((old) => ({ ...old, [n]: { asking: true, answers: [], seals: [] } }));
    const stamp = structuredClone(asked.stamp);
    const answers: Live['answers'] = [];
    const seals: Seal[] = [];
    for (const route of asked.waiting) {
      if (route.attestation.kind !== 'pending') continue;
      const calendar = nameOf(route.attestation.uri);
      const answer = await askCalendar(route);
      if (answer.state === 'waiting') answers.push({ calendar, says: 'has it, and has not reached a Bitcoin block with it yet.' });
      else if (answer.state === 'unreachable') answers.push({ calendar, says: `could not be asked (${answer.why}).` });
      else {
        graft(stamp, answer.more);
        answers.push({ calendar, says: 'now has it in Bitcoin, and has sent the rest of the proof.' });
      }
    }
    for (const route of routesOf(stamp)) {
      if (route.attestation.kind !== 'bitcoin') continue;
      const { height } = route.attestation;
      try {
        const { header, from } = await fetchHeader(height);
        const weighed = weigh(route, header);
        if (weighed.seal) {
          seals.push(weighed.seal);
          answers.push({ calendar: from.join(' and '), says: `gave the header of block ${count(height)}; the proof arrives at its Merkle root, and its work was weighed here.` });
        } else answers.push({ calendar: `Block ${count(height)}`, says: weighed.fault });
      } catch (error) {
        answers.push({ calendar: `Block ${count(height)}`, says: error instanceof Error ? error.message : 'could not be fetched.' });
      }
    }
    seals.sort((a, b) => a.height - b.height);
    setLive((old) => ({ ...old, [n]: { asking: false, answers, seals, stamp } }));
  };

  const sealed = found.entries.filter((entry) => entry.entry.id === theLedger.entries[entry.entry.n - 1]?.id && (entry.seals.length > 0 || (live[entry.entry.n]?.seals.length ?? 0) > 0)).length;

  return (
    <>
      <div className="ib-door">
        <Vault sound={found.sound} />
        <div className="ib-standing" role="status">
          <p className="ib-verdict" data-sound={found.sound}>
            {found.sound ? 'The ledger holds.' : 'The ledger does not hold.'}
          </p>
          <p>
            {!found.sound && (
              <strong>
                {found.faults} thing{found.faults === 1 ? '' : 's'} found wrong{rewrite > 0 ? ', all of your doing' : ''}.{' '}
              </strong>
            )}
            {count(found.entries.length)} entr{found.entries.length === 1 ? 'y' : 'ies'}, {sealed === found.entries.length ? 'all' : sealed === 0 ? 'none yet' : sealed} anchored in Bitcoin
            {sealed < found.entries.length ? `, ${found.entries.length - sealed} on ${found.entries.length - sealed === 1 ? 'its' : 'their'} way` : ''}. Every number, link and proof was worked out
            again in your browser when you opened this, in {took < 1 ? 'under a millisecond' : `${took.toFixed(0)} ms`}.
          </p>
        </div>
        <div className="ib-drop" data-over={over || undefined} onDragOver={(event) => (event.preventDefault(), setOver(true))} onDragLeave={() => setOver(false)} onDrop={dropped}>
          <p>
            <strong>Hold a copy of his résumé?</strong> Drop the file here, or{' '}
            <button type="button" className="ib-link" onClick={() => input.current?.click()}>
              choose it
            </button>
            . It is not sent anywhere: its fingerprint is worked out on your machine.
          </p>
          <input ref={input} type="file" onChange={chose} hidden aria-label="A file to check against the ledger" />
        </div>
      </div>

      {copy && (
        <p className="ib-copy" role="status" data-found={'mark' in copy ? copy.entry !== undefined : false}>
          {'why' in copy ? (
            <>
              <b>{copy.name}</b> {copy.why}
            </>
          ) : copy.entry ? (
            <>
              <b>✓ {copy.name} is the file sealed in entry {copy.entry.n}</b>, byte for byte: the one he put his name to on {day(copy.entry.when)}. SHA-256 <Hash of={copy.mark} keep={10} />, worked
              out here over {count(copy.bytes)} bytes in {copy.took.toFixed(0)} ms.
            </>
          ) : (
            <>
              <b>{copy.name} is not in the ledger.</b> SHA-256 <Hash of={copy.mark} keep={10} />. Only the files listed below were sealed, so it may simply be another version; or it has been
              changed, since one altered byte gives a different fingerprint.
            </>
          )}
        </p>
      )}

      <div className="ib-book">
        <ol className="ib-entries" aria-label="The entries of the ledger">
          {found.entries.map((entry) => {
            const seals = entry.seals.length > 0 ? entry.seals : (live[entry.entry.n]?.seals ?? []);
            const renumbered = entry.entry.id !== theLedger.entries[entry.entry.n - 1]?.id;
            return (
              <li key={entry.entry.n}>
                <button type="button" aria-pressed={entry.entry.n === chosen} onClick={() => setChosen(entry.entry.n)} data-faulty={entry.faults.length > 0 || undefined}>
                  <span className="ib-no">
                    {entry.entry.n} · {day(entry.entry.when)}
                  </span>
                  <b>{entry.entry.what}</b>
                  <span className="ib-mark">
                    {entry.entry.kind === 'file' ? 'SHA-256' : 'Merkle root'} <Hash of={entry.entry.mark} />
                  </span>
                  <span className="ib-state" data-state={entry.faults.length > 0 || renumbered ? 'bad' : seals[0] ? 'ok' : 'wait'}>
                    {entry.faults.length > 0
                      ? 'Found wrong'
                      : renumbered
                        ? 'No proof for this number'
                        : seals[0]
                          ? `In Bitcoin block ${count(seals[0].height)}`
                          : entry.waiting.length > 0
                            ? 'On its way to Bitcoin'
                            : 'Not sent'}
                  </span>
                </button>
              </li>
            );
          })}
          <li className="ib-rewrite">
            <h3>Try to rewrite it</h3>
            {rewrite === 0 ? (
              <p>Each entry names the one before it by its number. Say he wished entry 1 had been written a year sooner.</p>
            ) : rewrite === 1 ? (
              <p>Entry 1 now says {day(found.entries[0]?.entry.when ?? '')}, and its bytes no longer hash to its number. A careful forger would give it a new number.</p>
            ) : (
              <p>Entry 1 agrees with itself again. But entry 2 was built on its old number, and so was what the calendars were sent.</p>
            )}
            <p className="ib-ready">
              {rewrite === 0 && (
                <button type="button" onClick={() => (setRewrite(1), setChosen(1))}>
                  Backdate entry 1
                </button>
              )}
              {rewrite === 1 && (
                <button type="button" onClick={() => (setRewrite(2), setChosen(Math.min(2, found.entries.length)))}>
                  Give it a new number to match
                </button>
              )}
              {rewrite > 0 && (
                <button type="button" onClick={() => setRewrite(0)}>
                  Put it back
                </button>
              )}
            </p>
          </li>
        </ol>
        {checked && (
          <Proof
            checked={checked}
            live={rewrite === 0 ? live[checked.entry.n] : undefined}
            was={theLedger.entries[checked.entry.n - 1]?.id}
            onAsk={() => void ask(checked)}
            onForge={onForge}
            key={`${rewrite}-${checked.entry.n}`}
          />
        )}
      </div>
    </>
  );
}

/** The bank's door: a round vault door, its bolts thrown when the ledger holds. */
function Vault({ sound }: { sound: boolean }) {
  return (
    <svg className="ib-vault" viewBox="0 0 120 120" aria-hidden="true" data-sound={sound}>
      <defs>
        <radialGradient id="ib-iron" cx="0.38" cy="0.32" r="0.8">
          <stop offset="0" stopColor="#8d949e" />
          <stop offset="0.55" stopColor="#474c54" />
          <stop offset="1" stopColor="#1b1d21" />
        </radialGradient>
      </defs>
      <circle cx="60" cy="60" r="56" fill="#14161a" stroke="#0a0b0d" strokeWidth="2" />
      <circle cx="60" cy="60" r="48" fill="url(#ib-iron)" stroke="#0a0b0d" strokeWidth="1.5" />
      {Array.from({ length: 12 }, (_, at) => {
        const angle = (at / 12) * Math.PI * 2;
        return <circle key={at} cx={60 + Math.cos(angle) * 41} cy={60 + Math.sin(angle) * 41} r="2.6" fill="#22252a" stroke="#9aa1ab" strokeWidth="0.6" />;
      })}
      <circle cx="60" cy="60" r="30" fill="none" stroke="#15171b" strokeWidth="2.5" />
      <g className="ib-wheel">
        {Array.from({ length: 6 }, (_, at) => (
          <rect key={at} x="58" y="34" width="4" height="52" rx="1.5" fill="#b8925a" stroke="#3b2c15" strokeWidth="0.6" transform={`rotate(${at * 30} 60 60)`} />
        ))}
        <circle cx="60" cy="60" r="9" fill="#dcc089" stroke="#3b2c15" strokeWidth="1" />
        <circle cx="60" cy="60" r="3.2" fill="#3b2c15" />
      </g>
    </svg>
  );
}

/** Two ready forgeries, for a visitor who would rather press than type. */
const FORGERIES = [
  { name: 'Give him a 4.0', passage: 'school:purdue-university', forge: (text: string) => text.replace(/GPA [\d.]+/, 'GPA 4.0') },
  { name: 'Add Rust to his languages', passage: 'link:languages', forge: (text: string) => text.replace(/\.$/, ', Rust.') },
] as const;

function ForgeLeaf({ found }: { found: ReturnType<typeof audit> }) {
  const passages = theRecord().passages;
  const sealing = lastRecord(theLedger);
  const sealed = sealing?.leaves ?? [];
  const leaves = useMemo(() => sealed.map((leaf) => unhex(leaf.leaf)), [sealed]);
  const preset = debug.trouble === 'forge' ? FORGERIES[0] : debug.trouble === 'rust' ? FORGERIES[1] : undefined;
  const [at, setAt] = useState(() => Math.max(0, passages.findIndex((passage) => passage.id === (preset?.passage ?? 'school:purdue-university'))));
  const passage = passages[at] as Passage;
  const [forged, setForged] = useState<string | undefined>(() => (preset ? preset.forge(passage.text) : undefined));
  const list = useRef<HTMLOListElement>(null);

  // Bring the chosen line into view within the list (and only the list: the page itself is not to move).
  useEffect(() => {
    const box = list.current;
    const chosen = box?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (box && chosen && (chosen.offsetTop < box.scrollTop || chosen.offsetTop + chosen.offsetHeight > box.scrollTop + box.clientHeight)) {
      box.scrollTop = chosen.offsetTop - box.clientHeight / 2;
    }
  }, [at]);

  const pick = (next: number, text?: string) => {
    setAt(next);
    setForged(text);
  };

  const text = forged ?? passage.text;
  const place = sealed.findIndex((leaf) => leaf.id === passage.id);
  const path = place >= 0 ? pathOf(leaves, place) : [];
  const wasLeaf = place >= 0 ? (leaves[place] as Bytes) : undefined;
  const nowLeaf = leafOf(leafBytes({ id: passage.id, text }));
  const was = wasLeaf ? climb(wasLeaf, path) : [];
  const now = climb(nowLeaf, path);
  const root = hex(now.at(-1) ?? nowLeaf);
  const holds = sealing !== undefined && root === sealing.mark;
  const entry = found.entries.find((checked) => checked.entry.n === sealing?.n);
  const seal = entry?.seals[0];
  const since = seal ? Math.max(1, Math.floor((Date.now() / 1000 - seal.header.time) / 600)) : 0;

  if (!sealing || !entry) return <p className="ib-none">The record has not been sealed yet.</p>;

  return (
    <div className="ib-forge">
      <div className="ib-lines">
        <h3>A line of his record</h3>
        <ol ref={list} aria-label="The passages of the record">
          {passages.map((line, index) => (
            <li key={line.id}>
              {line.heading !== passages[index - 1]?.heading && <span className="ib-heading">{line.heading}</span>}
              <button type="button" aria-pressed={index === at} onClick={() => pick(index)}>
                {line.text}
              </button>
            </li>
          ))}
        </ol>
      </div>

      <div className="ib-bench">
        <label htmlFor="ib-line">
          {passage.heading} <i>change it as you please</i>
        </label>
        <textarea id="ib-line" value={text} rows={3} spellCheck={false} maxLength={1200} onChange={(event) => setForged(event.currentTarget.value === passage.text ? undefined : event.currentTarget.value)} />
        <p className="ib-ready">
          {FORGERIES.map((forgery) => (
            <button
              type="button"
              key={forgery.name}
              onClick={() => {
                const index = passages.findIndex((line) => line.id === forgery.passage);
                if (index >= 0) pick(index, forgery.forge((passages[index] as Passage).text));
              }}
            >
              {forgery.name}
            </button>
          ))}
          <button type="button" onClick={() => setForged(undefined)} disabled={forged === undefined}>
            Put it back
          </button>
        </p>

        <p className="ib-ruling" data-holds={holds} role="status">
          {place < 0 ? (
            <>
              <b>This line was not in the record when it was sealed.</b> It has been added since, and the next sealing will take it in.
            </>
          ) : holds ? (
            <>
              <b>✓ This line is as it was sealed.</b> {path.length} hashes join it to the root; the root is the fingerprint in entry {sealing.n}; and entry {sealing.n}{' '}
              {seal ? `is in Bitcoin block ${count(seal.height)}, mined ${clock(seal.header.time)}.` : 'is with the calendars, on its way to a Bitcoin block.'}
            </>
          ) : (
            <>
              <b>✗ The forgery shows.</b> The changed line has another hash, and so has everything above it: the root no longer matches the one in entry {sealing.n}.{' '}
              {seal ? (
                <>
                  To make your version stand you would need a new entry in Bitcoin, dated before today: block {count(seal.height)} done again, and every block mined since. That is about{' '}
                  {count(since)} block{since === 1 ? '' : 's'}, each about 2<sup>{bitsOfWork(seal.header.work).toFixed(0)}</sup> tries.
                </>
              ) : (
                'You could work out a new root and write a new entry, but the calendars already hold the old entry’s number, and Bitcoin will hold it within hours.'
              )}
            </>
          )}
        </p>

        <table className="ib-climb">
          <thead>
            <tr>
              <th scope="col">The way up</th>
              <th scope="col">As sealed</th>
              <th scope="col">As it stands now</th>
            </tr>
          </thead>
          <tbody>
            <tr data-same={wasLeaf ? hex(wasLeaf) === hex(nowLeaf) : false}>
              <th scope="row">The line, hashed</th>
              <td>{wasLeaf ? <Hash of={hex(wasLeaf)} /> : '—'}</td>
              <td>
                <Hash of={hex(nowLeaf)} />
              </td>
            </tr>
            {path.map((rung, index) => (
              <tr key={index} data-same={hex(was[index] as Bytes) === hex(now[index] as Bytes)}>
                <th scope="row">
                  hashed with <Hash of={hex(rung.with)} keep={5} /> on its {rung.side}
                  {index === path.length - 1 ? ': the root' : ''}
                </th>
                <td>
                  <Hash of={hex(was[index] as Bytes)} />
                </td>
                <td>
                  <Hash of={hex(now[index] as Bytes)} />
                </td>
              </tr>
            ))}
            <tr data-same={holds}>
              <th scope="row">The root sealed in entry {sealing.n}</th>
              <td>
                <Hash of={sealing.mark} />
              </td>
              <td>{holds ? 'the same' : 'not this'}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** The coin's face, drawn from who signed it. Everything is set on the elements themselves, so the picture stands on its own when it is saved. */
function CoinFace({ coin, good, picture }: { coin: Coin; good: boolean; picture?: Ref<SVGSVGElement> }) {
  const face = faceOf(coin);
  const address = coin.address.slice(2);
  return (
    <svg ref={picture} className="ib-coin" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200" role="img" aria-label={`An iron coin struck for ${coin.address}`}>
      <metadata id="house-modi-coin">{insideOf(coin)}</metadata>
      <defs>
        <radialGradient id="coin-iron" cx="0.36" cy="0.3" r="0.85">
          <stop offset="0" stopColor="#9aa1ab" />
          <stop offset="0.45" stopColor="#555b64" />
          <stop offset="1" stopColor="#1d1f23" />
        </radialGradient>
        <path id="coin-over" d="M 30 100 A 70 70 0 0 1 170 100" fill="none" />
        <path id="coin-under" d="M 22 100 A 78 78 0 0 0 178 100" fill="none" />
      </defs>
      <circle cx="100" cy="100" r="97" fill="#101114" />
      <circle cx="100" cy="100" r="94" fill="url(#coin-iron)" stroke="#08090a" strokeWidth="1.5" />
      {face.rim.map((depth, at) => {
        const angle = (at / face.rim.length) * Math.PI * 2;
        const inner = 94 - 2 - depth * 5;
        return <line key={at} x1={100 + Math.cos(angle) * inner} y1={100 + Math.sin(angle) * inner} x2={100 + Math.cos(angle) * 94} y2={100 + Math.sin(angle) * 94} stroke="#0c0d0f" strokeWidth="1.6" />;
      })}
      <circle cx="100" cy="100" r="84" fill="none" stroke="#0c0d0f" strokeWidth="1" opacity="0.7" />
      <circle cx="100" cy="100" r="62" fill="none" stroke="#0c0d0f" strokeWidth="1" opacity="0.7" />
      <text fontFamily="Cinzel, 'Times New Roman', serif" fontSize="11.5" fontWeight="700" letterSpacing="2.6" fill="#d9dde3" textAnchor="middle">
        <textPath href="#coin-over" startOffset="50%">
          VALAR MORGHULIS
        </textPath>
      </text>
      <text fontFamily="Cinzel, 'Times New Roman', serif" fontSize="11.5" fontWeight="700" letterSpacing="2.6" fill="#d9dde3" textAnchor="middle">
        <textPath href="#coin-under" startOffset="50%">
          VALAR DOHAERIS
        </textPath>
      </text>
      {face.rings.map((ring, level) =>
        ring.map((struck, at) => {
          const angle = ((at + (level % 2) / 2) / ring.length) * Math.PI * 2 - Math.PI / 2;
          const radius = 52 - level * 12;
          const size = 4.4 - level * 0.7;
          return (
            <circle
              key={`${level}-${at}`}
              cx={100 + Math.cos(angle) * radius}
              cy={100 + Math.sin(angle) * radius}
              r={struck ? size : size * 0.4}
              fill={struck ? '#0d0e10' : '#3a3f46'}
              stroke={struck ? '#aab1bb' : 'none'}
              strokeWidth="0.7"
            />
          );
        }),
      )}
      <circle cx="100" cy="100" r="17" fill="#17191c" stroke="#aab1bb" strokeWidth="0.8" />
      <text x="100" y="98" fontFamily="'JetBrains Mono', ui-monospace, monospace" fontSize="8.2" fill="#dcc089" textAnchor="middle">
        {address.slice(0, 4)}
      </text>
      <text x="100" y="108" fontFamily="'JetBrains Mono', ui-monospace, monospace" fontSize="8.2" fill="#dcc089" textAnchor="middle">
        {address.slice(-4)}
      </text>
      {!good && <path d="M 28 52 L 84 88 L 76 104 L 128 126 L 118 142 L 176 168" fill="none" stroke="#c0563a" strokeWidth="3.5" strokeLinejoin="bevel" />}
    </svg>
  );
}

/** For stills only: a key that guards nothing, so that the same coin is struck each time. */
const STILL_KEY = sha256(utf8('a key for photographs of this page'));

/** For stills, with `?trouble=wallet&later`: a wallet that speaks the standard protocol and signs with the page's own code. */
function standInWallet(): Provider {
  return {
    async request({ method, params }) {
      if (method === 'eth_requestAccounts') return [addressOfSecret(STILL_KEY)];
      if (method === 'personal_sign') return signMessage(new TextDecoder().decode(unhex(String((params as unknown[])[0]).slice(2))), STILL_KEY);
      throw new Error(`The stand-in wallet does not do ${method}`);
    },
  };
}

type Minted = { coin: Coin; how: 'struck' | 'wallet' | 'presented' | 'clipped'; by?: string };

function CoinLeaf() {
  const head = theLedger.entries.at(-1);
  const [minted, setMinted] = useState<Minted | undefined>(() => {
    if (!head || (debug.trouble !== 'coin' && debug.trouble !== 'clipped' && debug.trouble !== 'present')) return undefined;
    const words = wordsOf({ entry: head.n, head: head.id, seen: today() });
    const coin = { words, signature: signMessage(words, STILL_KEY), address: addressOfSecret(STILL_KEY) };
    return debug.trouble === 'clipped' ? { coin: clipped(coin), how: 'clipped' } : { coin, how: 'struck' };
  });
  const [wallets, setWallets] = useState<Wallet[]>();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string>();
  const picture = useRef<SVGSVGElement>(null);
  const present = useRef<HTMLInputElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const struck = useRef<HTMLDivElement>(null);

  // On a narrow screen the coin lands below the buttons: bring it into view when it is struck. (Where it is already in view, nothing moves.)
  useEffect(() => {
    if (minted) struck.current?.scrollIntoView({ block: 'nearest' });
  }, [minted]);

  useEffect(() => {
    let gone = false;
    if (debug.trouble === 'wallet') {
      const announce = () => window.dispatchEvent(Object.assign(new Event('eip6963:announceProvider'), { detail: { info: { name: 'Stand-in wallet (for this photograph)', uuid: 'stand-in' }, provider: standInWallet() } }));
      window.addEventListener('eip6963:requestProvider', announce);
    }
    void findWallets(window).then((found) => !gone && setWallets(found));
    return () => {
      gone = true;
    };
  }, []);
  // For stills: the stand-in wallet's button is pressed as a visitor would press it, and the page photographed once the coin is struck.
  useEffect(() => {
    if (debug.trouble === 'wallet' && wallets && !minted) first.current?.click();
  }, [wallets]);
  useEffect(() => {
    if (debug.trouble === 'wallet' && minted) releaseShutter();
  }, [minted]);
  // And with `?trouble=present&later`: the coin on the page is written out as "Keep the coin" writes it, and handed
  // back through the real file box, so that what is photographed is a coin read from its own picture.
  useEffect(() => {
    if (debug.trouble !== 'present' || !picture.current || !present.current) return;
    if (minted?.how === 'presented') {
      releaseShutter();
      return;
    }
    const hand = new DataTransfer();
    hand.items.add(new File([`<?xml version="1.0" encoding="UTF-8"?>\n${picture.current.outerHTML}\n`], 'iron-coin.svg', { type: 'image/svg+xml' }));
    present.current.files = hand.files;
    present.current.dispatchEvent(new Event('change', { bubbles: true }));
  }, [minted]);

  if (!head) return <p className="ib-none">There is nothing in the ledger to witness yet.</p>;
  const words = wordsOf({ entry: head.n, head: head.id, seen: today() });

  const strike = () => {
    // A key made here, used once and let go: it is never stored or shown, and guards nothing.
    const secret = new Uint8Array(32);
    do crypto.getRandomValues(secret);
    while (!validSecret(secret));
    setSaid(undefined);
    setMinted({ coin: { words, signature: signMessage(words, secret), address: addressOfSecret(secret) }, how: 'struck' });
    secret.fill(0);
  };
  const sign = async (wallet: Wallet) => {
    setBusy(true);
    setSaid(undefined);
    try {
      const signed = await signWith(wallet, words);
      setMinted({ coin: { words, ...signed }, how: 'wallet', by: wallet.name });
    } catch (error) {
      setSaid(error instanceof Declined ? error.message : `The wallet could not sign: ${error instanceof Error ? error.message : 'it gave no reason'}.`);
    } finally {
      setBusy(false);
    }
  };
  const presented = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    const coin = file.size > 200_000 ? undefined : readCoin(await file.text());
    if (coin) {
      setSaid(undefined);
      setMinted({ coin, how: 'presented' });
    } else setSaid(`${file.name} holds no coin of this bank.`);
  };
  const save = () => {
    if (picture.current && minted) download(fileNameOf(minted.coin), `<?xml version="1.0" encoding="UTF-8"?>\n${picture.current.outerHTML}\n`, 'image/svg+xml');
  };

  const tested = minted ? assay(minted.coin, theLedger) : undefined;

  return (
    <div className="ib-mint">
      <div className="ib-why">
        <h3>Why a witness</h3>
        <p>
          A ledger kept by one man can be rewritten by that man. What stops him is other people holding proof of what it once said. Sign the ledger’s newest number and keep the signature:
          if an old entry here is ever changed, your coin will no longer match, and anyone can see it.
        </p>
        <h3>The words you sign</h3>
        <pre className="ib-words">{words}</pre>
        <div className="ib-ways">
          <button type="button" onClick={strike} disabled={busy}>
            <b>Strike me a key</b>
            <i>no wallet needed: a key is made in this tab, signs once, and is forgotten</i>
          </button>
          {wallets?.map((wallet, index) => (
            <button type="button" key={wallet.name} onClick={() => void sign(wallet)} disabled={busy} ref={index === 0 ? first : undefined}>
              <b>Sign with {wallet.name}</b>
              <i>your wallet will show you these words; it asks for no payment and sends nothing</i>
            </button>
          ))}
          {wallets?.length === 0 && <p className="ib-nowallet">No wallet was found in this browser (MetaMask and its kind). None is needed.</p>}
        </div>
        <p className="ib-present">
          Have a coin from before?{' '}
          <button type="button" className="ib-link" onClick={() => present.current?.click()}>
            Present it
          </button>{' '}
          and it will be tested against the ledger as it stands today.
          <input ref={present} type="file" accept=".svg,image/svg+xml" onChange={(event) => void presented(event)} hidden aria-label="A coin to test" />
        </p>
        {said && (
          <p className="ib-said" role="alert">
            {said}
          </p>
        )}
      </div>

      <div className="ib-struck" data-good={tested?.good} ref={struck}>
        {minted && tested ? (
          <>
            <CoinFace coin={minted.coin} good={tested.good} picture={picture} />
            <div className="ib-assay" role="status">
              <h3>
                {minted.how === 'clipped' ? 'The coin, clipped' : minted.how === 'presented' ? 'The coin you presented' : minted.how === 'wallet' ? `Struck with ${minted.by}` : 'Struck with a key made here'}
              </h3>
              <p className="ib-verdict" data-sound={tested.good}>
                {tested.good ? 'True iron.' : 'False coin.'}
              </p>
              <ul>
                {tested.checks.map((check) => (
                  <li key={check.says} data-ok={check.ok}>
                    <span>{check.ok ? '✓' : '✗'}</span> {check.says}
                  </li>
                ))}
              </ul>
              <details open={minted.how === 'clipped' || minted.how === 'presented'}>
                <summary>The words inside it</summary>
                <pre className="ib-words">{minted.coin.words}</pre>
              </details>
              <p className="ib-coin-do">
                <button type="button" onClick={save}>
                  Keep the coin
                </button>
                {minted.how !== 'clipped' && tested.good && (
                  <button type="button" onClick={() => setMinted({ coin: clipped(minted.coin), how: 'clipped' })}>
                    Clip it <i>change one date in its words</i>
                  </button>
                )}
              </p>
              <p className="ib-small">
                The coin is a small picture with the words and the signature inside it. Nothing was sent anywhere, and the bank keeps no copy: there is no server behind this page. “Valar
                morghulis.” “Valar dohaeris.”
              </p>
            </div>
          </>
        ) : (
          <div className="ib-blank">
            <svg viewBox="0 0 200 200" aria-hidden="true">
              <circle cx="100" cy="100" r="94" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="5 7" />
              <circle cx="100" cy="100" r="62" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="3 8" />
            </svg>
            <p>
              No coin struck yet. Its face is punched from the signer’s address and signature, so no two signers’ coins are alike, and the signature is checked here by working the signer’s
              address back out of it.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export default function Braavos(_: SystemProps) {
  const { found, took } = useMemo(() => {
    const started = performance.now();
    const result = audit(theLedger);
    return { found: result, took: performance.now() - started };
  }, []);
  const [leaf, setLeaf] = useState<Leaf>(() =>
    debug.trouble === 'forge' || debug.trouble === 'rust' || debug.trouble === 'line' ? 'forge' : ['coin', 'clipped', 'wallet', 'present'].includes(debug.trouble ?? '') ? 'coin' : 'ledger',
  );

  return (
    <div className="ib">
      <div className="ib-leaves" role="tablist" aria-label="The Iron Bank’s three leaves">
        {LEAVES.map((entry) => (
          <button type="button" role="tab" key={entry.id} id={`ib-tab-${entry.id}`} aria-selected={entry.id === leaf} aria-controls="ib-leaf" onClick={() => setLeaf(entry.id)}>
            <b>{entry.name}</b>
            <i>{entry.plain}</i>
          </button>
        ))}
      </div>

      <div className="ib-leaf" id="ib-leaf" role="tabpanel" aria-labelledby={`ib-tab-${leaf}`} data-leaf={leaf}>
        {leaf === 'ledger' ? <LedgerLeaf kept={found} took={took} onForge={() => setLeaf('forge')} /> : leaf === 'forge' ? <ForgeLeaf found={found} /> : <CoinLeaf />}
      </div>

      <p className="ib-honest">
        Built for this site: Hirak’s résumé claims no blockchain work. SHA-256, Keccak-256, the Merkle tree, the secp256k1 signatures and the reader of timestamp proofs are written here from
        their specifications, and run in your browser. The anchoring is real: each entry’s number went to the public OpenTimestamps calendars, which commit it to the Bitcoin blockchain at no
        cost; no contract was deployed, and no money of any kind is spent or issued. A seal proves that a thing existed, unchanged, by a certain time. It cannot prove that what the thing
        says is true.
      </p>
    </div>
  );
}
