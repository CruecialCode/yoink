import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { decodePng } from '../skills/yoink-ui/scripts/lib/png.mjs';
import { learn, color, cube } from '../skills/yoink-design/scripts/grade.mjs';
import { sandbox } from './run.mjs';

function patches(edit, width = 128, height = 112) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const rgb = [(i * 97) % 256, Math.floor(i / width) * 2, Math.floor(i / 9) % 256];
    data.set([...edit(...rgb, i), 255], i * 4);
  }
  return { data, width, height };
}
const input = patches((r, g, b) => [r, g, b]);

test('identity and channel rotation survive a .cube export in red-fastest order', () => {
  const identity = learn(input, input);
  assert.equal(identity.report.mean, 0);
  assert.deepEqual(color(identity.channels, [14, 107, 239]), [14, 107, 239]);
  const rotation = learn(
    input,
    patches((r, g, b) => [g, b, r])
  );
  assert.equal(rotation.report.mean, 0);
  assert.deepEqual(color(rotation.channels, [102, 88, 13]), [88, 13, 102]);
  const rows = cube(rotation.channels)
    .trim()
    .split('\n')
    .filter((line) => /^[0-9]/.test(line));
  assert.equal(rows.length, 33 ** 3);
  /** @type {[number,number[]][]} */
  const primaries = [
    [32, [0, 0, 1]],
    [32 * 33, [1, 0, 0]],
    [32 * 33 ** 2, [0, 1, 0]]
  ];
  for (const [i, rgb] of primaries) {
    assert.deepEqual(rows[i].split(' ').map(Number), rgb);
  }
});

test('recover a nonlinear mix with separate tiles for selection and measurement', () => {
  const curve = (r, g, b) => [((0.3 * r + 0.7 * b) / 255) ** 2 * 255, Math.sqrt(g / 255) * 255, (r + g) / 2];
  const result = learn(input, patches(curve));
  assert.ok(result.report.mean < 0.7, JSON.stringify(result.report));
  assert.ok(result.report.p95 <= 2);
  assert.ok(result.report.fit + result.report.select + result.report.test <= input.width * input.height);
  for (const rgb of [
    [97, 115, 47],
    [240, 196, 82],
    [150, 39, 218]
  ]) {
    const error = color(result.channels, rgb).map((v, i) => Math.abs(v - curve(...rgb)[i]));
    assert.ok(Math.max(...error) < 2);
  }
});

test('reject unaligned, blank and locally inconsistent pairs', () => {
  const flat = patches(() => [0, 0, 0]);
  assert.throws(() => learn(input, { ...input, height: 86 }), /size/);
  assert.throws(() => learn(flat, flat), /variation/);
  assert.throws(() => learn(input, flat), /variation/);
  assert.throws(
    () =>
      learn(
        input,
        patches((r, g, b, i) => (i < 7200 ? [r, g, b] : [255 - r, 255 - g, 255 - b]))
      ),
    /global/
  );
  assert.throws(() => learn(input, { ...input, data: input.data.slice(973) }));
});

const file = (name) => fileURLToPath(new URL('../assets/color/' + name, import.meta.url));
test(
  'recover the poppy grade from pixels and render the export in FFmpeg',
  {
    skip: spawnSync('ffmpeg', ['-version']).status !== 0
  },
  (t) => {
    const { run, file: out, cwd } = sandbox(t);
    const result = run('design', 'learn', file('before.png'), file('after.png'), 'tide.cube');
    assert.equal(result.status, 0, result.stderr);
    const report = JSON.parse(result.stdout).report;
    assert.ok(report.mean < 1, JSON.stringify(report));
    assert.equal(run('design', 'learn', file('before.png'), file('after.png'), 'tide.cube').status, 2);
    const ff = spawnSync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-i',
        file('before.png'),
        '-vf',
        'format=rgb24,lut3d=tide.cube:interp=trilinear,format=rgb24',
        'result.png'
      ],
      { cwd }
    );
    assert.equal(ff.status, 0, ff.stderr.toString());
    const expected = decodePng(readFileSync(file('after.png'))).data;
    const actual = decodePng(readFileSync(out('result.png'))).data;
    let error = 0;
    for (let i = 0; i < expected.length; i++) error += Math.abs(actual[i] - expected[i]);
    assert.ok(error / (expected.length * 0.75) < 1.6);
  }
);
