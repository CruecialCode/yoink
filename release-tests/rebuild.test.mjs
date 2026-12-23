import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { analyze } from '../skills/yoink-sound/scripts/analyze.mjs';
import { play, wave } from '../skills/yoink-sound/scripts/play.mjs';
import { readWave, strongestBin } from '../skills/yoink-sound/scripts/wave.mjs';
import { sandbox } from './run.mjs';

const rate = 32000;
const strike = fileURLToPath(new URL('../assets/notes/strike.wav', import.meta.url));
const signal = (seconds, fn) =>
  Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => fn(i / rate));
const sine = (tone, t) => Math.sin(t * 2 * Math.PI * tone);
function snr(a, b) {
  let power = 0,
    error = 0;
  for (let i = 0; i < a.length; i++) {
    power += a[i] ** 2;
    error += (a[i] - b[i]) ** 2;
  }
  return 10 * Math.log10(power / error);
}

test(
  'the short download and the source sent to the agent contain the same samples',
  { skip: spawnSync('ffmpeg', ['-version']).status !== 0 },
  () => {
    const pcm = (file) => execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 's16le', '-']);
    assert.deepEqual(pcm(strike.replace(/\.wav$/, '.flac')), pcm(strike));
  }
);

test('the oscillators follow inharmonic strikes, decay, delayed attacks and an unrecorded key', () => {
  const original = signal(1.2, (t) =>
    t < 0.1 ? 0 : 0.5 * sine(443.38, t) * Math.exp(-3 * t) + 0.16 * sine(1255.8, t) * Math.exp(-5 * t)
  );
  const patch = analyze(original, rate);
  assert.ok(Math.abs(patch.modes[0].hz - 443.38) < 0.4);
  assert.ok(patch.modes.some((m) => Math.abs(m.hz - 1255.8) < 1));
  assert.ok(JSON.stringify(patch).length < original.length / 2);
  const rebuilt = play(patch, rate);
  assert.equal(rebuilt.length, original.length);
  assert.ok(snr(original, rebuilt) > 17);
  const higher = play(patch, rate, 12);
  assert.equal(higher.length, original.length);
  assert.ok(Math.abs(strongestBin(readWave(Buffer.from(wave(higher, rate))), 9000, 0) - 887) < 4);
  assert.ok(!higher.slice(0, 0.07 * rate).some((v) => v !== 0));
});

test('a real recording becomes portable numbers, and the result beats a fitted sine', (t) => {
  const { run, file } = sandbox(t);
  const result = run('sound', 'rebuild', strike, 'glass');
  assert.equal(result.status, 0, result.stderr);
  const patch = JSON.parse(readFileSync(file('glass/tone.json'), 'utf8'));
  const ref = readWave(readFileSync(strike));
  const original = Float32Array.from({ length: ref.frames }, (_, i) => ref.sample(i, 0));
  assert.ok(patch.modes.length >= 2 && patch.modes.length <= 16);
  assert.ok(Math.abs(patch.modes[0].hz - 1053.5) < 2);
  assert.ok(patch.modes.some((m) => Math.abs(m.hz - 3096.5) < 6));
  assert.ok(JSON.stringify(patch).length < original.length / 2);
  const sound = play(patch, rate);
  assert.deepEqual(Buffer.from(wave(sound, rate)), readFileSync(file('glass/rebuilt.wav')));
  assert.ok(snr(original, sound) > 10);
  assert.ok(snr(original, sound) > snr(original, play({ ...patch, modes: patch.modes.slice(0, 1) }, rate)));
  assert.equal(run('sound', 'rebuild', strike, 'glass').status, 2);
  assert.equal(run('sound', 'rebuild', strike, 'x', 'y').status, 2);
});

test('reject unusable audio rather than inventing a patch', () => {
  const one = signal(0.8, (t) => 0.6 * sine(330, t));
  for (const bad of [new Float32Array(0), new Float32Array(rate), one.with(10, NaN), one.subarray(0, 800)]) {
    assert.throws(() => analyze(bad, rate));
  }
  assert.throws(() => analyze(one, 0));
  assert.throws(() => play({ modes: [] }, 48000));
  assert.throws(() => play(analyze(one, rate), rate, NaN));
});
