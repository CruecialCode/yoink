import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readWave, spectrum } from '../../skills/yoink-sound/scripts/wave.mjs';
import { analyze, errorRatio } from '../../skills/yoink-sound/scripts/analyze.mjs';
import { play } from '../../skills/yoink-sound/scripts/play.mjs';

const root = process.argv[2];
const manifest = root
  ? JSON.parse(
      readFileSync(
        new URL(process.argv.includes('--reserve') ? './reserve.json' : './recordings.json', import.meta.url),
        'utf8'
      )
    )
  : [{ path: 'strike.wav' }];
const round = (v) => Math.round(v * 100) / 100;
function load(entry) {
  if (!root) {
    const { frames, sample } = readWave(
      readFileSync(new URL('../../assets/notes/' + entry.path, import.meta.url))
    );
    return Float32Array.from({ length: frames }, (_, i) => sample(i, 0));
  }
  const file = resolve(root, process.argv.includes('--numbered') ? entry.file : entry.path);
  const hash = createHash('sha256').update(readFileSync(file)).digest('hex');
  if (hash !== entry.sha256) throw new Error('Recording changed: ' + entry.path);
  const buf = execFileSync('ffmpeg', [
    '-v',
    'error',
    '-i',
    file,
    '-t',
    '3',
    '-ac',
    '1',
    '-ar',
    '32000',
    '-f',
    'f32le',
    '-'
  ]);
  const samples = new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4);
  let peak = 0;
  for (const v of samples) peak = Math.max(peak, Math.abs(v));
  if (peak > 0) for (let i = 0; i < samples.length; i++) samples[i] *= 0.74 / peak;
  return samples;
}

const signalToError = (x, y) => round(-10 * Math.log10(errorRatio(x, y)));

// Inspect the rendered sound of the strike independently of its fitted modes.
const first48ms = 1536; // 32 kHz
function start(samples) {
  const peak = samples.reduce((p, v) => Math.max(p, Math.abs(v)), 0);
  return samples.findIndex((x) => Math.abs(x) > peak * 0.025);
}
function attackHz(samples) {
  const onset = start(samples);
  const bins = spectrum(32768, first48ms, (i) => samples[onset + i]);
  return Math.round((bins.indexOf(bins.reduce((p, v) => Math.max(p, v), 0)) * 32000) / 32768);
}

const rows = manifest.map((entry) => {
  const input = load(entry);
  const family = entry.path.split('/')[2] ?? 'Glass';
  const row = { family, path: entry.path.split('/').pop() };
  let patch;
  try {
    patch = analyze(input, 32000);
  } catch (e) {
    if (!e.message.startsWith('No clear')) throw e;
    return { ...row, rejected: true };
  }
  const full = play(patch, 32000);
  const solo = play({ ...patch, modes: patch.modes.slice(0, 1) }, 32000);
  if (!root) {
    const error = input.map((x, i) => x - full[i]);
    const energy = (x) => x.reduce((sum, v) => sum + v * v, 0);
    const onset = start(input);
    row.attackErrorPercent = round((100 * energy(error.subarray(onset, onset + first48ms))) / energy(error));
    const predicted = patch.modes[0].hz * 2 ** (-5 / 12);
    const original = load({ path: 'check.wav' });
    const measured = analyze(original, 32000)
      .modes.map((m) => m.hz)
      .reduce((a, b) => (Math.abs(a - predicted) < Math.abs(b - predicted) ? a : b));
    const originalAttack = attackHz(original);
    const copyAttack = attackHz(play(patch, 32000, -5));
    row.downFive = { predicted: round(predicted), measured: round(measured), originalAttack, copyAttack };
    assert.ok(Math.abs(measured - predicted) < 2);
    assert.ok(Math.abs(originalAttack - copyAttack) > (2 * 1000) / 48);
  }
  return {
    ...row,
    modes: patch.modes.length,
    bytes: JSON.stringify(patch).length,
    hz: round(patch.modes[0].hz),
    full: signalToError(input, full),
    single: signalToError(input, solo)
  };
});

if (process.argv.includes('--rows') || !root) {
  console.log(JSON.stringify(rows, null, 2));
} else {
  for (const [family, set] of Object.entries(Object.groupBy(rows, (r) => r.family))) {
    const fit = set.filter((r) => !r.rejected);
    const median = (key) => {
      const vs = fit.map((r) => r[key]).sort((a, b) => a - b);
      return vs.length
        ? round((vs[Math.floor(vs.length / 2)] + vs[Math.floor((vs.length - 1) / 2)]) / 2)
        : null;
    };
    const win = fit.filter((r) => r.full > r.single).length;
    const tie = fit.filter((r) => r.full === r.single).length;
    console.log(family, {
      total: set.length,
      fit: fit.length,
      weak: fit.filter((r) => r.full <= 3.01).length,
      win,
      tie,
      loss: fit.length - win - tie,
      full: median('full'),
      single: median('single'),
      bytes: median('bytes')
    });
  }
}
