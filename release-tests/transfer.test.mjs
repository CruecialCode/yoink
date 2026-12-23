import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { sandbox } from './run.mjs';
import { instrumentFiles } from '../assets/notes/teach.mjs';
import { archive } from '../assets/transfer.mjs';
import { readWave } from '../skills/yoink-sound/scripts/wave.mjs';

test('exported skill plays a new phrase in an empty directory without source audio', async (t) => {
  const { cwd, file, run } = sandbox(t);
  const source = new URL('../assets/notes/strike.wav', import.meta.url);
  const result = run('sound', 'rebuild', decodeURIComponent(source.pathname), 'scratch');
  assert.equal(result.status, 0, result.stderr);
  const patch = JSON.parse(readFileSync(file('scratch/tone.json'), 'utf8'));
  const kit = instrumentFiles(patch);
  for (const filename of ['play.mjs', 'render.mjs']) {
    kit['scripts/' + filename] = readFileSync(
      new URL('../skills/yoink-sound/scripts/' + filename, import.meta.url)
    );
  }
  const zipped = archive(
    Object.fromEntries(Object.entries(kit).map(([key, value]) => ['demo/' + key, value]))
  );
  assert.ok(zipped.size < 40000);
  writeFileSync(file('demo.zip'), new Uint8Array(await zipped.arrayBuffer()));
  if (process.platform === 'win32') {
    const { mkdirSync } = await import('node:fs');
    mkdirSync(file('demo/scripts'), { recursive: true });
    for (const filename of ['SKILL.md', 'tone.json']) writeFileSync(file('demo/' + filename), kit[filename]);
    for (const filename of ['play.mjs', 'render.mjs']) {
      copyFileSync(
        new URL('../skills/yoink-sound/scripts/' + filename, import.meta.url),
        file('demo/scripts/' + filename)
      );
    }
  } else {
    const extract = spawnSync('unzip', ['-q', 'demo.zip'], { cwd });
    assert.equal(extract.status, 0, String(extract.stderr));
  }
  assert.deepEqual(readdirSync(file('demo')).sort(), ['SKILL.md', 'scripts', 'tone.json']);
  const take = (...args) =>
    spawnSync(process.execPath, ['scripts/render.mjs', 'tone.json', ...args], { cwd: file('demo') });
  const phrase = take('take.wav', '0', '-7', '12');
  assert.equal(phrase.status, 0, String(phrase.stderr));
  assert.equal(readWave(readFileSync(file('demo/take.wav'))).frames, Math.round(3.72 * 44100));
  assert.equal(take('take.wav', '0').status, 2);
  assert.equal(take('bad.wav', 'NaN').status, 2);
});
