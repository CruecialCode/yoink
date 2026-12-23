import { readFileSync, statSync } from 'node:fs';
import { readWave, strongestBin } from './wave.mjs';

const round = (value) => Math.round(value * 100) / 100;
const db = (power) => (power > 0 ? round(10 * Math.log10(power)) : null);

function measure(wave) {
  const { rate, channels, frames, sample } = wave;
  const envelope = [];
  let peak = 0,
    sum = 0,
    best = 0,
    center = 0,
    louder = 0;
  const boundary = (i) => Math.min(frames, Math.round((i * rate) / 100));
  for (let i = 0; boundary(i) < frames; i++) {
    const start = boundary(i),
      end = boundary(i + 1);
    const energy = [0, 0];
    for (let f = start; f < end; f++) {
      for (let ch = 0; ch < channels; ch++) {
        const power = sample(f, ch) ** 2;
        peak = Math.max(peak, power);
        energy[ch] += power;
      }
    }
    sum += energy[0] + energy[1];
    const power = (energy[0] + energy[1]) / ((end - start) * channels);
    envelope.push(power);
    if (power > best) {
      best = power;
      center = Math.floor((start + end) / 2);
      louder = Number(energy[1] > energy[0]);
    }
  }
  if (!peak) throw new Error('Silent input. No onset or spectrum to measure.');
  const audible = (p) => p >= best / 10000;
  const ms = (i) => round((boundary(i) * 1000) / rate);
  return {
    rate,
    channels,
    durationMs: round((1000 * frames) / rate),
    peakDbfs: db(peak),
    rmsDbfs: db(sum / (frames * channels)),
    onsetMs: ms(envelope.findIndex(audible)),
    endMs: ms(envelope.findLastIndex(audible) + 1),
    dominantHz: strongestBin(wave, center, louder),
    envelopeDbfs: envelope.map(db)
  };
}

try {
  const [path, ...extra] = process.argv.slice(2);
  if (!path || extra.length) throw new Error('Usage: node listen.mjs short-clip.wav');
  const file = statSync(path);
  if (!file.isFile() || file.size > 32 * 1024 ** 2) throw new Error('Use a local WAV up to 32 MiB.');
  console.log(JSON.stringify(measure(readWave(readFileSync(path)))));
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
