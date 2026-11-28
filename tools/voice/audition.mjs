// Renders one narrator line in several candidate voices so the voice can be
// chosen by ear. Output goes to review/voices/ and is listed in manifest.json,
// which the review page reads.
//
//   cd tools/voice && npm install && npm run audition
//
// The model (Kokoro-82M, Apache-2.0) runs locally on the CPU. Nothing is sent
// to any service, and the audio it produces is ours to publish.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KokoroTTS } from 'kokoro-js';
import { deepen, normalize, writeWav } from './wav.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', '..', 'review', 'voices');
mkdirSync(outDir, { recursive: true });

const LINE =
  'The past is already written. The ink is dry. ' +
  'Come. I will show you what he built. ' +
  'From the Wall, where his watchers guard the waterworks, ' +
  'to the rivers, where his ravens never rest. ' +
  'This is the chronicle of Hirak, of House Modi.';

const CANDIDATES = [
  { voice: 'bm_george', note: 'British, mature and measured' },
  { voice: 'bm_lewis', note: 'British, deeper and rougher' },
  { voice: 'bm_fable', note: 'British, storyteller cadence' },
  { voice: 'bm_daniel', note: 'British, clear and younger' },
  { voice: 'am_onyx', note: 'American, deep and slow' },
  { voice: 'am_michael', note: 'American, warm and steady' },
];

// "Aged" variant: generate a little fast, then drop the pitch by the same factor.
const AGED_RATIO = 0.92;

const dtype = process.env.VOICE_DTYPE ?? 'q8';
console.log(`loading Kokoro-82M (${dtype})…`);
const t0 = performance.now();
const tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
  dtype,
  device: 'cpu',
});
console.log(`model ready in ${((performance.now() - t0) / 1000).toFixed(1)}s`);

const manifest = { line: LINE, model: `Kokoro-82M (${dtype})`, takes: [] };

for (const { voice, note } of CANDIDATES) {
  try {
    const t1 = performance.now();
    const natural = await tts.generate(LINE, { voice, speed: 0.95 });
    const fast = await tts.generate(LINE, { voice, speed: 0.95 / AGED_RATIO });
    const rate = natural.sampling_rate;

    const naturalFile = `${voice}.wav`;
    const agedFile = `${voice}_aged.wav`;
    writeWav(join(outDir, naturalFile), normalize(natural.audio), rate);
    writeWav(join(outDir, agedFile), normalize(deepen(fast.audio, AGED_RATIO)), rate);

    const seconds = natural.audio.length / rate;
    manifest.takes.push({ voice, note, natural: naturalFile, aged: agedFile, seconds });
    console.log(
      `${voice}: ${seconds.toFixed(1)}s of audio in ${((performance.now() - t1) / 1000).toFixed(1)}s`,
    );
  } catch (err) {
    console.error(`${voice}: failed — ${err?.message ?? err}`);
  }
}

writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`wrote ${manifest.takes.length} voices to ${outDir}`);
