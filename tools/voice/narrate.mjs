// Renders the guide's narration: every passage of src/content/narration.ts,
// spoken in the chosen voice (narrator.json), as one audio file per passage
// in public/voice/, with the moment each line begins and ends written to
// src/content/narration.timing.json. The site's captions are driven by those
// times, so voice and text come from one script and cannot drift apart.
//
//   npm run narrate              (from the project root)
//   npm run narrate -- --only=opening,winterfell
//
// The model (Kokoro-82M, Apache-2.0) runs locally on the CPU. Nothing is sent
// to any service, and the audio it produces is ours to publish. Lines are
// rendered one at a time and cached by what was said, so changing one line
// re-renders one line.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ffmpeg from 'ffmpeg-static';
import { deepen, normalize, writeWav } from './wav.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const outDir = join(root, 'public', 'voice');
const cacheDir = join(here, '.cache');
const timingFile = join(root, 'src', 'content', 'narration.timing.json');
mkdirSync(outDir, { recursive: true });
mkdirSync(cacheDir, { recursive: true });

// The script is TypeScript with nothing but type annotations in it; Node reads it as it is.
const { narration, fingerprint } = await import('../../src/content/narration.ts');
const narrator = JSON.parse(readFileSync(join(here, 'narrator.json'), 'utf8'));
const aged = narrator.take === 'aged' ? narrator.agedRatio : 1;

const only = process.argv.find((arg) => arg.startsWith('--only='))?.slice(7).split(',');

const RATE = 24000;
/** Silence before a passage's first word, between its lines, and after its last. */
const LEAD = 0.12;
const GAP = 0.34;
const TAIL = 0.3;
/** A line cut to picture may start this much late before it is worth a warning. */
const LATE = 0.3;

/** What the voice is given: typographic quotes mean nothing to it, and some trip it. */
const spoken = (line) =>
  (line.say ?? line.text)
    .replace(/[“”]/g, '')
    .replace(/’/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

/** Cut the silence off both ends of a take, leaving a breath of it. */
function trim(samples, floor = 0.006, keep = 0.03) {
  let first = 0;
  let last = samples.length - 1;
  while (first < last && Math.abs(samples[first]) < floor) first++;
  while (last > first && Math.abs(samples[last]) < floor) last--;
  const pad = Math.round(keep * RATE);
  const out = samples.slice(Math.max(0, first - pad), Math.min(samples.length, last + pad));
  // A few milliseconds of fade at each end, so a cut never clicks.
  const fade = Math.min(Math.round(0.006 * RATE), out.length >> 1);
  for (let i = 0; i < fade; i++) {
    out[i] *= i / fade;
    out[out.length - 1 - i] *= i / fade;
  }
  return out;
}

let tts = null;
async function render(text) {
  const key = createHash('sha1')
    .update([narrator.model, narrator.voice, narrator.speed, aged, text].join('|'))
    .digest('hex');
  const cached = join(cacheDir, `${key}.f32`);
  if (existsSync(cached)) {
    const bytes = readFileSync(cached);
    return new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4).slice();
  }
  if (!tts) {
    const { KokoroTTS } = await import('kokoro-js');
    const started = performance.now();
    tts = await KokoroTTS.from_pretrained(narrator.model, { dtype: process.env.VOICE_DTYPE ?? 'q8', device: 'cpu' });
    console.log(`voice model ready in ${((performance.now() - started) / 1000).toFixed(1)} s`);
  }
  // The aged take: spoken a little fast, then slowed and lowered by the same factor.
  const take = await tts.generate(text, { voice: narrator.voice, speed: narrator.speed / aged });
  if (take.sampling_rate !== RATE) throw new Error(`expected ${RATE} Hz from the model, got ${take.sampling_rate}`);
  const samples = normalize(trim(aged === 1 ? take.audio : deepen(take.audio, aged)), 0.085);
  writeFileSync(cached, Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength));
  return samples;
}

const timing = existsSync(timingFile) ? JSON.parse(readFileSync(timingFile, 'utf8')) : { passages: {} };
timing.voice = `${narrator.voice}${aged === 1 ? '' : ' (aged)'}`;
timing.passages ??= {};

let total = 0;
for (const passage of narration) {
  if (only && !only.includes(passage.id)) continue;
  const started = performance.now();

  const takes = [];
  for (const line of passage.lines) takes.push(await render(spoken(line)));

  // Lay the lines end to end, or, where a line is cut to picture, at its moment.
  const lines = [];
  let cursor = LEAD;
  passage.lines.forEach((line, i) => {
    const length = takes[i].length / RATE;
    const start = Math.max(cursor, line.at ?? 0);
    if (line.at !== undefined && start > line.at + LATE) {
      console.warn(`  ! ${passage.id}: "${line.text}" is due at ${line.at} s but the line before it runs until ${(cursor - GAP).toFixed(2)} s`);
    }
    lines.push([start, start + length]);
    cursor = start + length + GAP;
  });
  const duration = lines[lines.length - 1][1] + TAIL;

  const track = new Float32Array(Math.ceil(duration * RATE));
  lines.forEach(([start], i) => track.set(takes[i], Math.round(start * RATE)));

  const wav = join(cacheDir, `${passage.id}.wav`);
  const mp3 = join(outDir, `${passage.id}.mp3`);
  writeWav(wav, track, RATE);
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', wav, '-ac', '1', '-ar', String(RATE), '-codec:a', 'libmp3lame', '-b:a', '48k', mp3]);
  rmSync(wav);

  const round = (seconds) => Math.round(seconds * 1000) / 1000;
  timing.passages[passage.id] = {
    src: `voice/${passage.id}.mp3`,
    script: fingerprint(passage),
    duration: round(duration),
    lines: lines.map(([start, end]) => [round(start), round(end)]),
  };
  total += duration;
  console.log(
    `${passage.id}: ${duration.toFixed(1)} s, ${(statSync(mp3).size / 1024).toFixed(0)} kB` +
      ` (${((performance.now() - started) / 1000).toFixed(1)} s to render)` +
      lines.map(([start, end], i) => `\n    ${start.toFixed(2)}–${end.toFixed(2)}  ${passage.lines[i].text}`).join(''),
  );
}

// Passages in the script's order, and none that the script no longer has.
const ordered = {};
for (const passage of narration) if (timing.passages[passage.id]) ordered[passage.id] = timing.passages[passage.id];
timing.passages = ordered;
writeFileSync(timingFile, `${JSON.stringify(timing, null, 2)}\n`);
console.log(`\n${Object.keys(ordered).length} passages, ${total.toFixed(0)} s rendered this run → ${timingFile}`);
