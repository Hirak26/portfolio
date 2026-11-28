// A check on the narration that needs no ears: every rendered passage is
// given to a speech recogniser (Whisper, running locally), and what it heard
// is printed beside what the script says. Where the two disagree, the voice
// has mispronounced something, or the recogniser has; either way it marks a
// line worth listening to.
//
//   npm run listen              (from tools/voice)
//   npm run listen -- --only=water-gardens

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ffmpeg from 'ffmpeg-static';
import { pipeline } from '@huggingface/transformers';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const { narration } = await import('../../src/content/narration.ts');
const timing = JSON.parse(readFileSync(join(root, 'src', 'content', 'narration.timing.json'), 'utf8'));
const only = process.argv.find((arg) => arg.startsWith('--only='))?.slice(7).split(',');

const HEARING = 16000;
const listen = await pipeline('automatic-speech-recognition', process.env.LISTEN_MODEL ?? 'onnx-community/whisper-base.en', {
  dtype: 'q8',
  device: 'cpu',
});

/** Words only: case, punctuation and the spelling of numbers are not what is being checked. */
const words = (text) =>
  text
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);

let doubtful = 0;
for (const passage of narration) {
  if (only && !only.includes(passage.id)) continue;
  const file = join(root, 'public', timing.passages[passage.id].src);
  const pcm = execFileSync(ffmpeg, ['-loglevel', 'error', '-i', file, '-ac', '1', '-ar', String(HEARING), '-f', 'f32le', '-'], {
    maxBuffer: 1 << 28,
  });
  const samples = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.byteLength / 4).slice();
  console.log(`\n${passage.id}`);

  // Each line is heard on its own, cut out by the times the renderer recorded.
  for (const [i, line] of passage.lines.entries()) {
    const [start, end] = timing.passages[passage.id].lines[i];
    const clip = samples.slice(Math.max(0, Math.floor((start - 0.15) * HEARING)), Math.ceil((end + 0.2) * HEARING));
    const { text } = await listen(clip);
    const said = words(line.text);
    const heard = new Set(words(text));
    const missed = said.filter((word) => !heard.has(word));
    const share = 1 - missed.length / said.length;
    if (share < 0.8) doubtful++;
    console.log(`  ${share < 0.8 ? '?' : ' '} script: ${line.text}\n     heard: ${text.trim()}${missed.length ? `\n    missed: ${missed.join(' ')}` : ''}`);
  }
}
console.log(`\n${doubtful} line(s) where under four fifths of the words were recognised.`);
