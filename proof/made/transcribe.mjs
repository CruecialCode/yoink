import { spectrum } from '../../skills/yoink-sound/scripts/wave.mjs';
import { play } from '../../skills/yoink-sound/scripts/play.mjs';

// This experiment knows the instrument. It expects clean, separate attacks at
// integer semitones. The tails can overlap. Reject a poor match instead of
// filling the gaps with plausible pitches.
export function transcriber(tone, rate) {
  const width = Math.round(rate * 0.048);
  const sweep = Math.round(rate * 0.012);
  const keys = Array.from({ length: 73 }, (_, i) => {
    const attack = play(tone, rate, i - 36).slice(0, width);
    const energy = attack.reduce((s, x) => s + x * x, 0);
    return { steps: i - 36, attack, energy };
  });

  function find(rest, onset) {
    let best;
    // We detect a note a little after it starts. Slide the attacks back to
    // recover the actual start sample. Check promising alignments in full.
    for (let start = Math.max(0, onset - sweep); start <= Math.min(onset, rest.length - width); start++) {
      let power = 0;
      for (let i = 0; i < width; i++) power += rest[start + i] ** 2;
      for (const { steps, attack, energy } of keys) {
        const scale = Math.sqrt(energy * power);
        let dot = 0;
        for (let i = 0; i < width; i += 9) dot += rest[start + i] * attack[i];
        if (dot * 9 < 0.8 * scale) continue;
        dot = 0;
        for (let i = 0; i < width; i++) dot += rest[start + i] * attack[i];
        const score = dot / scale;
        if (score > (best?.score ?? 0.99)) best = { steps, start, score, level: dot / energy };
      }
    }
    return best;
  }

  return (input) => {
    const rest = Float64Array.from(input);
    const notes = [];
    for (;;) {
      const onset = rest.findIndex((x) => Math.abs(x) > 0.003);
      if (onset === -1) return notes;
      if (notes.length === 64) return null;
      const match = find(rest, onset);
      if (!match || (notes.length && match.start < notes.at(-1).start + width)) return null;
      const { steps, start, level } = match;
      const sound = play(tone, rate, steps);
      for (let i = 0; i < sound.length && start + i < rest.length; i++) rest[start + i] -= level * sound[i];
      notes.push({ steps, start, level });
    }
  };
}

export function perform(tone, rate, notes, length) {
  const samples = new Float32Array(length);
  for (const { steps, start, level } of notes) {
    const note = play(tone, rate, steps);
    for (let i = 0; i < note.length && start + i < length; i++) samples[start + i] += level * note[i];
  }
  return samples;
}

// The strongest frequency in a short window just after each attack.
export function loudestStep(tone, rate, data, start) {
  const size = 65536;
  const offset = start + Math.round(rate * 0.016);
  const bins = spectrum(size, Math.round(rate * 0.147), (i) => data[i + offset]);
  const peak = (bins.indexOf(Math.max(...bins)) * rate) / size;
  return Math.round(12 * Math.log2(peak / tone.modes[0].hz));
}
