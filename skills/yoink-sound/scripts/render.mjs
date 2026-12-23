import { readFileSync, writeFileSync } from 'node:fs';
import { play, wave, mix } from './play.mjs';

// A fresh destination protects old takes. Pitches are relative to the reference.
try {
  const [profile, target, ...pitches] = process.argv.slice(2);
  if (!profile || !target || !pitches.length || pitches.length > 64 || pitches.some((p) => !p.trim())) {
    throw new Error('Usage: node render.mjs tone.json new.wav 0 -5 7 12  (one to 64 pitches in semitones)');
  }
  const patch = JSON.parse(readFileSync(profile, 'utf8'));
  const rate = 44100,
    spacing = Math.round(rate * 0.36);
  const take = mix(
    pitches.map((pitch, i) => ({ offset: i * spacing, note: play(patch, rate, Number(pitch)) }))
  );
  writeFileSync(target, wave(take, rate), { flag: 'wx' });
  console.log('Wrote ' + target + ' (' + pitches.length + ' notes at ' + rate + ' Hz).');
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
