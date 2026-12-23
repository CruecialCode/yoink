import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  findRun, loadTarget, validateTarget, readTarget, paths, rel, sideDir, skillDir, forbiddenNames, withDefaults,
} from '../scripts/lib/run.mjs';
import { YoinkError } from '../scripts/lib/errors.mjs';
import { ROOT, makeRun, tmpDir } from './_helpers.mjs';

test('skillDir is the repo root', () => {
  assert.equal(skillDir(), ROOT);
});

test('loadTarget fills every default', () => {
  const dir = makeRun('name: Demo\nslug: demo\nkind: web\nurls: [https://example.com]\n');
  const t = loadTarget(dir);
  assert.deepEqual(t.safety, { mutations: 'deny', allow: [], allow_accounts: [], network: 'observe' });
  assert.deepEqual(t.viewports, [
    { id: 'desktop', width: 1440, height: 900, dpr: 1 },
    { id: 'phone', width: 390, height: 844, dpr: 2, mobile: true },
  ]);
  assert.deepEqual(t.depth, { team: 'full', voice: 'full', taste: 'full', intent: 'full', build: 'full', capture: 'full' });
  assert.deepEqual(t.parity, { channel_threshold: 16, max_diff_pct: 1.0 });
  assert.deepEqual(t.idealize, { max_changed_share: 0.15 });
  assert.equal(t.clone.built_by, null);
  assert.equal(t.use, 'private');
  assert.equal(t.clone.path, 'clone');
  assert.deepEqual(t.accounts, [{ id: 'none', kind: 'none', note: 'logged out' }]);
  assert.deepEqual(t.intent, []);
  assert.deepEqual(t.app, { path: null, bundle_id: null });
});

test('loadTarget keeps given values over defaults', () => {
  const dir = makeRun([
    'name: Demo', 'slug: demo', 'kind: web', 'urls: [https://example.com]',
    'safety:', '  mutations: scratch-only', 'depth:', '  team: light',
    'parity:', '  max_diff_pct: 0.5', 'clone:', '  path: /abs/clone', '',
  ].join('\n'));
  const t = loadTarget(dir);
  assert.equal(t.safety.mutations, 'scratch-only');
  assert.equal(t.safety.network, 'observe');
  assert.equal(t.depth.team, 'light');
  assert.equal(t.depth.taste, 'full');
  assert.equal(t.parity.max_diff_pct, 0.5);
  assert.equal(t.parity.channel_threshold, 16);
  assert.equal(paths(dir, t).clone, '/abs/clone');
});

test('validateTarget names each problem', () => {
  const t = withDefaults({
    name: 'X',
    slug: 'Not_Kebab',
    kind: 'desktop',
    accounts: [{ id: 'a', kind: 'admin' }, { id: 'a', kind: 'real' }],
    safety: { mutations: 'sometimes', allow: ['read', 'write'], allow_accounts: ['ghost'] },
    viewports: [{ id: 'v', width: 10 }, { width: 1, height: 1 }, { id: 'v', width: 1, height: 1 }],
    intent: [{ id: 'i' }, { id: 'i' }],
  });
  const problems = validateTarget(t).join('\n');
  for (const re of [/slug "Not_Kebab" is not kebab-case/, /kind "desktop"/, /account a: kind "admin"/,
    /duplicate account id "a"/, /safety.mutations "sometimes"/, /safety.allow entry "read" is not a mutation class/,
    /allow_accounts entry "ghost"/, /viewport v needs a positive integer height/, /viewports\[1\] has no id/,
    /duplicate viewport id "v"/, /duplicate intent id "i"/]) {
    assert.match(problems, re);
  }
  assert.doesNotMatch(problems, /entry "write"/);
});

test('validateTarget: urls for web, app.path for electron and native-mac', () => {
  const base = { name: 'X', slug: 'x' };
  assert.match(validateTarget(withDefaults({ ...base, kind: 'web' })).join(), /web target needs at least one url/);
  assert.match(validateTarget(withDefaults({ ...base, kind: 'electron' })).join(), /electron target needs app.path/);
  assert.match(validateTarget(withDefaults({ ...base, kind: 'native-mac' })).join(), /native-mac target needs app.path/);
  assert.deepEqual(validateTarget(withDefaults({ ...base, kind: 'native-mac', app: { path: '/A.app' } })), []);
  assert.deepEqual(validateTarget(withDefaults({ ...base, kind: 'mobile' })), []);
});

test('loadTarget throws one YoinkError listing all problems', () => {
  const dir = makeRun('name: X\nslug: Bad Slug\nkind: web\n');
  assert.throws(() => loadTarget(dir), (err) => err instanceof YoinkError && err.exitCode === 2
    && /2 problems/.test(err.message) && /kebab/.test(err.message) && /url/.test(err.message));
  assert.equal(readTarget(dir).slug, 'Bad Slug', 'readTarget does not validate');
});

test('loadTarget reports a YAML error with its line', () => {
  const dir = makeRun('name: X\nslug: x\n  kind: web\n');
  assert.throws(() => loadTarget(dir), /target.yaml: yaml line 3/);
});

test('findRun: flag, then $YOINK_RUN, then cwd', () => {
  const a = makeRun('name: A\n');
  const b = makeRun('name: B\n');
  const empty = tmpDir();
  const saved = process.env.YOINK_RUN;
  try {
    delete process.env.YOINK_RUN;
    assert.equal(findRun(a, empty), a);
    assert.equal(findRun(path.relative(empty, a), empty), a);
    assert.equal(findRun(undefined, b), b);
    assert.throws(() => findRun(undefined, empty), (e) => e instanceof YoinkError && e.exitCode === 2);
    assert.throws(() => findRun(empty, b), (e) => e.exitCode === 2);
    process.env.YOINK_RUN = a;
    assert.equal(findRun(undefined, b), a);
    assert.equal(findRun(b, empty), b);
  } finally {
    if (saved === undefined) delete process.env.YOINK_RUN;
    else process.env.YOINK_RUN = saved;
  }
});

test('paths, rel and sideDir', () => {
  const dir = makeRun('name: A\nslug: a\nkind: web\nurls: [https://a.test]\n');
  const p = paths(dir);
  const expected = {
    target: 'target.yaml', instruments: 'instruments.json', actions: 'actions.jsonl', reports: 'reports',
    team: 'team.md', claims: 'claims.json', voice: 'voice', voiceJson: 'voice/voice.json',
    loved: 'voice/loved.md', complaints: 'voice/complaints.md', taste: 'taste', measure: 'taste/measure',
    tokens: 'taste/tokens.json', rules: 'taste/rules.md', canvas: 'taste/canvas', intent: 'intent',
    slopCandidates: 'intent/slop-candidates.json', intentMap: 'intent/intent-map.json', soul: 'intent/soul.md',
    build: 'build.md', api: 'api', raw: 'raw', screens: 'screens', cloneScreens: 'clone-screens',
    ledgerJson: 'parity-ledger.json', ledgerMd: 'parity-ledger.md', plan: 'plan.md', seams: 'seams.md',
    idealizeJson: 'idealize.json', idealizeMd: 'idealize.md', parity: 'parity', rubric: 'rubric',
    rubricScores: 'rubric/scores.json', clone: 'clone',
  };
  assert.deepEqual(Object.keys(p).sort(), Object.keys(expected).sort());
  for (const [k, v] of Object.entries(expected)) assert.equal(rel(dir, p[k]), v, k);
  assert.equal(rel(dir, sideDir(dir, 'source')), 'screens');
  assert.equal(rel(dir, sideDir(dir, 'clone')), 'clone-screens');
  assert.throws(() => sideDir(dir, 'other'), (e) => e.exitCode === 2);
  fs.writeFileSync(path.join(dir, 'target.yaml'), 'name: A\nclone:\n  path: elsewhere/c\n');
  assert.equal(rel(dir, paths(dir).clone), 'elsewhere/c');
});

test('forbiddenNames: slug, name words and host labels', () => {
  const names = forbiddenNames({
    slug: 'acme-notes', name: 'Acme Notes Pro', urls: ['https://www.acmenotes.com/x', 'https://app.getacme.io'],
  });
  assert.deepEqual(names, ['acme', 'acme-notes', 'acmenotes', 'getacme', 'notes']);
});
