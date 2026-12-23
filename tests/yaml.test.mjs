import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseYaml, formatScalar } from '../scripts/lib/yaml.mjs';
import { YoinkError } from '../scripts/lib/errors.mjs';
import { ROOT } from './_helpers.mjs';

function throwsAtLine(text, line, re) {
  assert.throws(() => parseYaml(text), (err) => {
    assert.ok(err instanceof YoinkError, `expected YoinkError, got ${err}`);
    assert.match(err.message, new RegExp(`line ${line}\\b`));
    if (re) assert.match(err.message, re);
    return true;
  });
}

test('templates/target.yaml parses to the shape in formats.md', () => {
  const t = parseYaml(fs.readFileSync(path.join(ROOT, 'templates', 'target.yaml'), 'utf8'));
  assert.deepEqual(t, {
    name: 'Example',
    slug: 'example',
    kind: 'web',
    urls: ['https://example.com'],
    app: { path: null, bundle_id: null },
    repos: [],
    people: [],
    accounts: [{ id: 'none', kind: 'none', note: 'logged out' }],
    safety: { mutations: 'deny', allow: [], allow_accounts: [], network: 'observe' },
    viewports: [
      { id: 'desktop', width: 1440, height: 900, dpr: 1 },
      { id: 'phone', width: 390, height: 844, dpr: 2, mobile: true },
    ],
    depth: { team: 'full', voice: 'full', taste: 'full', intent: 'full', build: 'full', capture: 'full' },
    intent: [],
    clone: { build: true, path: 'clone', stack: null, url: 'http://127.0.0.1:4173', start: 'node serve.mjs', built_by: null },
    parity: { channel_threshold: 16, max_diff_pct: 1.0 },
    idealize: { max_changed_share: 0.15 },
    use: 'private',
  });
});

test('nested maps by indentation', () => {
  assert.deepEqual(parseYaml('a:\n  b:\n    c: 1\n  d: two\ne: 3\n'), { a: { b: { c: 1 }, d: 'two' }, e: 3 });
});

test('block lists of scalars, at the key indent or deeper', () => {
  assert.deepEqual(parseYaml('a:\n  - x\n  - y\nb:\n- z\n'), { a: ['x', 'y'], b: ['z'] });
});

test('block lists of maps with sibling keys', () => {
  const text = 'intent:\n  - id: brand\n    change: our own name\n    layers: [copy, assets]\n  - id: b2\n    nested:\n      k: v\n';
  assert.deepEqual(parseYaml(text), {
    intent: [
      { id: 'brand', change: 'our own name', layers: ['copy', 'assets'] },
      { id: 'b2', nested: { k: 'v' } },
    ],
  });
});

test('inline lists of scalars, including quoted entries and []', () => {
  assert.deepEqual(parseYaml('a: [1, two, "three, four", \'five\', null, true]\nb: []\nc: [ ]\n'), {
    a: [1, 'two', 'three, four', 'five', null, true],
    b: [],
    c: [],
  });
});

test('comments: full-line, trailing, and not inside quotes', () => {
  const text = '# top\na: 1 # trailing\n  # indented comment\nb: "x # not a comment" # yes\nc: \'y # also not\'\nd: e#f\n';
  assert.deepEqual(parseYaml(text), { a: 1, b: 'x # not a comment', c: 'y # also not', d: 'e#f' });
});

test('quoted scalars keep their type and escapes', () => {
  const t = parseYaml('a: "true"\nb: \'12\'\nc: "line\\nnext \\"q\\""\nd: \'it\'\'s\'\ne: ""\n');
  assert.deepEqual(t, { a: 'true', b: '12', c: 'line\nnext "q"', d: "it's", e: '' });
});

test('null, ~, booleans, integers and floats', () => {
  assert.deepEqual(parseYaml('a: null\nb: ~\nc: true\nd: false\ne: 42\nf: -7\ng: 1.0\nh: 0.25\ni: 1e3\nj: 1.2.3\n'), {
    a: null, b: null, c: true, d: false, e: 42, f: -7, g: 1, h: 0.25, i: 1000, j: '1.2.3',
  });
});

test('an empty value with nothing under it is null; with a block under it, the block', () => {
  assert.deepEqual(parseYaml('a:\nb:\n  c: 1\nd:\n'), { a: null, b: { c: 1 }, d: null });
});

test('urls with colons stay scalars', () => {
  assert.deepEqual(parseYaml('u: http://127.0.0.1:4173/x\nl:\n  - https://a.test:8080/p\n'), {
    u: 'http://127.0.0.1:4173/x', l: ['https://a.test:8080/p'],
  });
});

test('bad input is reported with its line number', () => {
  throwsAtLine('a: 1\n  b: 2\n', 2, /indentation/);
  throwsAtLine('a: 1\nthis is not a key\n', 2);
  throwsAtLine('a: 1\nb: "open\n', 2, /quote/);
  throwsAtLine('a:\n  - x\n  y: 1\n', 3);
  throwsAtLine('a: 1\na: 2\n', 2, /duplicate/);
  throwsAtLine('a: |\n  text\n', 1, /multi-line/);
  throwsAtLine('a: &x 1\n', 1, /anchor/);
  throwsAtLine('ok: 1\nb: [1, [2]]\n', 2, /nested/);
  throwsAtLine('a: 1\n\tb: 2\n', 2, /tab/);
});

test('formatScalar round-trips through parseYaml', () => {
  for (const v of ['plain', 'two words', 'https://x.test/a?b=c#frag', 'a: b', '#hash', 'true', '12', '', ' pad',
    "it's", 'say "hi"', '/Applications/My App.app', null, true, 3, 1.5, '- dash', '[x]']) {
    const back = parseYaml(`k: ${formatScalar(v)}\n`).k;
    assert.deepEqual(back, v, `round trip of ${JSON.stringify(v)} via ${formatScalar(v)}`);
  }
});
