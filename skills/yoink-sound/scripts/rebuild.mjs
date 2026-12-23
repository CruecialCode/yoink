import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { readWave } from './wave.mjs';
import { play, wave } from './play.mjs';
import { analyze, errorRatio } from './analyze.mjs';

try {
  const [source, out, ...extra] = process.argv.slice(2);
  if (!source || !out || extra.length) throw new Error('Usage: node rebuild.mjs note.wav new-directory');
  const file = statSync(source);
  if (!file.isFile() || file.size > 32 * 1024 ** 2) throw new Error('Use a short local WAV.');
  const { frames, rate, sample, channels } = readWave(readFileSync(source));
  if (frames > 8 * rate) throw new Error('Use up to eight seconds.');
  const power = [0, 0];
  for (let i = 0; i < frames; i++) for (let j = 0; j < channels; j++) power[j] += sample(i, j) ** 2;
  const channel = Number(power[1] > power[0]);
  const input = Float32Array.from({ length: frames }, (_, i) => sample(i, channel));
  const patch = analyze(input, rate);
  const note = play(patch, rate);
  const lower = play(patch, rate, -5);
  const residual = errorRatio(input, note);
  if (residual >= 0.5)
    console.error(
      'Weak fit. At least half the signal energy remains in the difference. Check the attack and noise.'
    );
  mkdirSync(out);
  const save = (name, bytes) => writeFileSync(join(out, name), bytes, { flag: 'wx' });
  save('tone.json', JSON.stringify(patch) + '\n');
  save('rebuilt.wav', wave(note, rate));
  save('down-five.wav', wave(lower, rate));
  save(
    'difference.wav',
    wave(
      input.map((v, i) => (v - note[i]) / 2),
      rate
    )
  );
  console.log(
    JSON.stringify({
      channel,
      rate,
      residual,
      seconds: patch.duration,
      resonancesHz: patch.modes.map((m) => m.hz)
    })
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
