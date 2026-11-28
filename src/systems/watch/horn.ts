// The horn of the Night's Watch, made from two oscillators and a filter
// rather than a recording: one long low blast for each count.

let context: AudioContext | null = null;

/** Sound `blasts` blasts, about a second and a half apart. Does nothing if the browser has no audio. */
export function soundHorn(blasts: number): void {
  if (typeof AudioContext === 'undefined' || blasts <= 0) return;
  context ??= new AudioContext();
  const audio = context;
  void audio.resume();

  const LENGTH = 1.05;
  const APART = 1.45;
  for (let i = 0; i < blasts; i++) {
    const start = audio.currentTime + 0.05 + i * APART;
    const out = audio.createGain();
    const filter = audio.createBiquadFilter();
    filter.type = 'lowpass';
    // A horn brightens as it is blown harder and dulls as the breath fails.
    filter.frequency.setValueAtTime(260, start);
    filter.frequency.linearRampToValueAtTime(720, start + 0.22);
    filter.frequency.linearRampToValueAtTime(380, start + LENGTH);
    filter.Q.value = 2.2;

    for (const [frequency, level] of [
      [98, 0.5],
      [147.4, 0.22],
    ] as const) {
      const voice = audio.createOscillator();
      voice.type = 'sawtooth';
      // It comes up to its note from a little below.
      voice.frequency.setValueAtTime(frequency * 0.94, start);
      voice.frequency.exponentialRampToValueAtTime(frequency, start + 0.16);
      const gain = audio.createGain();
      gain.gain.value = level;
      voice.connect(gain).connect(filter);
      voice.start(start);
      voice.stop(start + LENGTH + 0.1);
    }

    out.gain.setValueAtTime(0.0001, start);
    out.gain.exponentialRampToValueAtTime(0.32, start + 0.09);
    out.gain.setValueAtTime(0.32, start + LENGTH - 0.3);
    out.gain.exponentialRampToValueAtTime(0.0001, start + LENGTH);
    filter.connect(out).connect(audio.destination);
  }
}
