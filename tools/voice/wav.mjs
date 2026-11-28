import { readFileSync, writeFileSync } from 'node:fs';

/** Write mono float samples (-1..1) as a 16-bit PCM WAV file. */
export function writeWav(path, samples, sampleRate) {
  const dataBytes = samples.length * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16); // fmt chunk size
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28); // byte rate
  buf.writeUInt16LE(2, 32); // block align
  buf.writeUInt16LE(16, 34); // bits per sample
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(s < 0 ? s * 0x8000 : s * 0x7fff), 44 + i * 2);
  }
  writeFileSync(path, buf);
}

/**
 * Lower the pitch by resampling: reading the source at `ratio` (< 1) of normal
 * speed makes the voice deeper and proportionally slower. Generate the source
 * slightly fast to land back at a natural pace.
 */
export function deepen(samples, ratio) {
  const outLength = Math.floor(samples.length / ratio);
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const i1 = Math.min(i0 + 1, samples.length - 1);
    const frac = pos - i0;
    out[i] = samples[i0] * (1 - frac) + samples[i1] * frac;
  }
  return out;
}

/**
 * Bring a take to a target loudness (RMS), so voices can be compared fairly:
 * matching peaks alone leaves a voice with one sharp consonant sounding quiet.
 * Peaks pushed past `knee` by the gain are rounded off rather than clipped.
 */
export function normalize(samples, targetRms = 0.1, knee = 0.8) {
  let sumSquares = 0;
  for (let i = 0; i < samples.length; i++) sumSquares += samples[i] * samples[i];
  const rms = Math.sqrt(sumSquares / Math.max(1, samples.length));
  if (rms === 0) return samples;
  const gain = targetRms / rms;
  const room = 1 - knee;
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i] * gain;
    const mag = Math.abs(s);
    out[i] = mag <= knee ? s : Math.sign(s) * (knee + room * Math.tanh((mag - knee) / room));
  }
  return out;
}

/** Read a 16-bit mono PCM WAV written by `writeWav`. */
export function readWav(path) {
  const buf = readFileSync(path);
  const sampleRate = buf.readUInt32LE(24);
  const count = (buf.length - 44) / 2;
  const samples = new Float32Array(count);
  for (let i = 0; i < count; i++) samples[i] = buf.readInt16LE(44 + i * 2) / 0x8000;
  return { samples, sampleRate };
}
