import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { bundlePath } from '../scripts/lib/artifact-graph.mjs';
import { checkRun } from '../scripts/commands/check.mjs';
import { measureCue } from '../skills/yoink-motion/scripts/cue.mjs';
import { buildRun, editText, editJson } from './_runs.mjs';
import { encodePng } from '../scripts/lib/png.mjs';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { makeRun, tmpDir, yoink, FAKE } from './_helpers.mjs';

const run = () => makeRun('name: Study\nslug: study\nkind: native-mac\napp:\n  path: /unopened.app\n');
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
function put(dir, name, data) {
  const file = path.join(dir, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data));
  return file;
}
function cli(dir, ...args) {
  const r = yoink(['artifact', ...args.map(String), '--run', dir, '--json']);
  assert.equal(r.code, 0, r.stderr || r.stdout);
  return JSON.parse(r.stdout);
}

test('inventory keeps the declaring row, reverse lookup, duplicates and unresolved labels', () => {
  const dir = run(),
    source = tmpDir('Yoink source ');
  const at = 'Wrapper/Example.app/Data/Raw/';
  const item = (name, deps) => ({
    Path: 'bundledassets/' + name,
    Size: 10,
    AllDependencies: deps,
    InternalNote: FAKE.google(),
  });
  put(source, at + 'bundledassets.json', {
    Infos: [item('turn', ['bundledassets/light', 'bundledassets/absent']), item('light', []), item('light', [])],
  });
  put(
    source,
    at + 'bundledassets/turn.manifest',
    'Assets:\n- Assets/Hand.prefab\nDependencies:\n- E:/Private/Build/bundledassets/light\n'
  );
  fs.symlinkSync('Wrapper/Example.app', path.join(source, 'WrappedBundle'));
  const s = cli(dir, 'scan', source);
  assert.equal(s.coverage.files, 2);
  assert.equal(s.coverage.symlinks, 1);
  const page = cli(dir, 'view', s.id, '--find', 'bundledassets/turn', '--kind', 'bundle');
  assert.equal(page.total, 1);
  const turn = page.rows[0];
  assert.equal(turn.ordinal, 0);
  const links = cli(dir, 'refs', s.id, turn.row);
  assert.equal(links.rows.filter((r) => r.role === 'depends' && r.matches === 2).length, 2);
  assert.ok(links.rows.some((r) => r.role === 'depends' && r.matches === 0 && r.row === null));
  assert.ok(links.rows.some((r) => r.role === 'manifest' && r.path.endsWith('turn.manifest')));
  const first = cli(dir, 'view', s.id, '--find', 'light', '--kind', 'bundle', '--limit', 1);
  assert.equal(first.total, 2);
  assert.equal(first.next_offset, 1);
  assert.ok(cli(dir, 'refs', s.id, first.rows[0].row).rows.some((r) => r.role === 'required-by' && r.row === turn.row));
  const saved = fs.readFileSync(path.join(dir, s.ref), 'utf8');
  for (const privateText of ['E:/', 'Private', FAKE.google(), source]) assert.ok(!saved.includes(privateText));
  assert.equal(cli(dir, 'scan', source).id, s.id);
  assert.equal(cli(dir, 'check', s.id, source).ok, true);
});

function rejects(dir, args, reason) {
  const r = yoink(['artifact', ...args.map(String), '--run', dir, '--json']);
  assert.ok(r.code === 1 || r.code === 2, r.stdout);
  assert.match(r.stderr + r.stdout, reason);
  assert.doesNotMatch(r.stderr, /Error:|at Module/);
}

test('gate, entry and byte budgets, inert symlinks, scoped differences and no fabricated digest', () => {
  const dir = run(),
    source = tmpDir();
  put(source, 'a.dat', 'old');
  put(source, 'b.dat', Buffer.alloc(1024 * 1024 + 1));
  const privateDir = tmpDir();
  fs.symlinkSync(privateDir, path.join(dir, 'raw'));
  rejects(dir, ['scan', source], /unsafe/);
  assert.deepEqual(fs.readdirSync(privateDir), []);
  fs.unlinkSync(path.join(dir, 'raw'));
  rejects(dir, ['scan', source, '--account', 'no-account'], /blocked/);
  assert.ok(!fs.existsSync(path.join(dir, 'raw')));
  assert.equal(
    JSON.parse(fs.readFileSync(path.join(dir, 'actions.jsonl'), 'utf8').trim().split('\n').at(-1)).decision,
    'blocked'
  );
  const before = cli(dir, 'scan', source, '--max-mib', 1);
  assert.equal(before.coverage.source_complete, false);
  assert.equal(before.coverage.bytes_hashed, 3);
  assert.ok(cli(dir, 'scan', source, '--max-files', 1).omissions.entry_budget);
  assert.equal(cli(dir, 'view', before.id, '--find', 'absent').coverage.source_complete, false);
  assert.equal(cli(dir, 'diff', before.id, before.id).counts.unknown, 1);
  put(source, 'a.dat', 'new');
  put(source, 'new.dat', 'new');
  const after = cli(dir, 'scan', source);
  const delta = cli(dir, 'diff', before.id, after.id);
  assert.deepEqual(delta.counts, { changed: 1, unknown: 1, 'only-right': 1 });
  rejects(dir, ['check', before.id, source], /input has changed/);
  const index = JSON.parse(fs.readFileSync(path.join(dir, after.ref), 'utf8'));
  assert.equal(index.rows[0].sha256, sha('new'));
  index.rows[0].path = 'edited';
  put(dir, after.ref, index);
  rejects(dir, ['view', after.id], /inventory changed/);
  rejects(dir, ['view', '../outside'], /pkg-/);
  rejects(dir, ['scan', dir], /outside/);
});

test('private labels and forbidden files stay out of every view and their child records', () => {
  const dir = run(),
    source = tmpDir();
  const sensitive = FAKE.google();
  put(source, '.env.local', sensitive);
  put(source, 'protected.key', sensitive);
  put(source, 'bundledassets.json', {
    Infos: [
      { Path: sensitive, AllDependencies: ['bundledassets/turn'] },
      { Path: 'bundledassets/turn', AllDependencies: [sensitive, 'bundledassets/one'] },
      { Path: 'bundledassets/one', AllDependencies: [] },
    ],
  });
  put(source, sensitive + '.manifest', 'Assets:\n- Assets/Child.png\nDependencies: []\n');
  put(source, 'unparsed.manifest', 'malformed ' + sensitive);
  put(source, 'info.plist', 'this is a malformed plist');
  const s = cli(dir, 'scan', source);
  assert.equal(s.coverage.source_complete, false);
  assert.ok(s.omissions.sensitive_labels);
  assert.equal(s.omissions.excluded, 2);
  assert.equal(s.omissions.opaque_metadata, 2);
  assert.equal(s.coverage.assets, 0);
  assert.equal(s.coverage.dependencies, 1);
  assert.equal(s.coverage.bundles, 2);
  const rows = cli(dir, 'view', s.id).rows;
  const turn = rows.find((x) => x.path.endsWith('/turn'));
  assert.equal(cli(dir, 'refs', s.id, turn.row).rows.filter((r) => r.role === 'depends').length, 1);
  assert.doesNotMatch(fs.readFileSync(path.join(dir, s.ref), 'utf8'), new RegExp(sensitive + '|Child.png'));
  assert.doesNotMatch(fs.readFileSync(path.join(dir, 'actions.jsonl'), 'utf8'), new RegExp(sensitive));
});

function sample(dir = run()) {
  const source = tmpDir();
  put(
    source,
    'Info.plist',
    '<?xml version="1.0"?><plist version="1.0"><dict>' +
      '<key>CFBundleIdentifier</key><string>org.example.demo</string>' +
      '<key>CFBundleVersion</key><string>7</string>' +
      '<key>PrivateNotes</key><string>' +
      FAKE.google() +
      '</string></dict></plist>'
  );
  const s = cli(dir, 'scan', source);
  const receipt = 'raw/behavior.json';
  const rea = {
    evidence_id: 'ev_' + sha('test'),
    operation: 'inspect_plist',
    authority: 'shipped-artifact',
    normalized_result: { value: { CFBundleIdentifier: 'org.example.demo', CFBundleVersion: '7' } },
    limitations: ['Artifact identity is unavailable.'],
  };
  put(dir, 'raw/rea/identity.json', rea);
  put(dir, 'screens/probes/focus.json', { cases: [{ hot: false }, { hot: true }] });
  const observation = (name, n) => ({
    kind: 'probe',
    case: name,
    ref: 'screens/probes/focus.json',
    pointer: '/cases/' + n + '/hot',
    equals: n === 1,
    note: 'The focus flag is now ' + (n === 1),
  });
  const q = {
    id: 'focus',
    status: 'paired',
    rows: [1],
    question: 'Does focus require selection?',
    declared: 'This is the seventh build of the demonstration.',
    analyses: [
      {
        kind: 'rea',
        row: 1,
        ref: 'raw/rea/identity.json',
        evidence_id: rea.evidence_id,
        limit: 'No runtime observation was made.',
      },
    ],
    observations: [observation('blocked', 0), observation('allowed', 1)],
    inference: 'The flag follows the offer.',
    alternative: 'The flag follows the pointer.',
    unknown: 'Which material received this signal?',
    next: 'Hold still and change only the offer.',
  };
  const plan = { inventory: s.id, questions: [q] };
  const save = () => put(dir, receipt, plan);
  save();
  return { dir, source, receipt, plan, q, save, s, rea };
}

test('link verifies real plist fields and probe values, then detects stale or relocated evidence', () => {
  const { dir, receipt, plan, q, save, s, rea } = sample();
  const args = ['link', s.id, receipt];
  assert.equal(cli(dir, ...args).paired, 1);
  const check = cli(dir, 'check', s.id);
  assert.equal(check.ok, true);
  assert.equal(cli(dir, 'refs', s.id, 1).questions[0], q.id);
  const record = JSON.parse(fs.readFileSync(path.join(dir, check.ref), 'utf8'));
  assert.equal(record.questions[0].analyses[0].tie, 'bundle-version');
  assert.equal(record.questions[0].analyses[0].limitations, 1);
  assert.ok(!JSON.stringify(record).includes(FAKE.google()));
  q.observations[1].equals = false;
  save();
  rejects(dir, args, /probe observation/);
  rejects(dir, ['check', s.id], /plan changed/);
  q.observations[1].pointer = q.observations[0].pointer;
  save();
  rejects(dir, args, /cannot count twice/);
  plan.questions[0].observations[1].pointer = '/cases/1/hot';
  q.observations[1].equals = true;
  save();
  assert.equal(cli(dir, 'check', s.id).proof, check.proof);
  rea.normalized_result.value.CFBundleVersion = '8';
  put(dir, 'raw/rea/identity.json', rea);
  rejects(dir, ['check', s.id], /evidence changed/);
  rejects(dir, args, /identity or version/);
  q.analyses[0].evidence_id = 'ev_' + sha('wrong');
  save();
  rejects(dir, args, /evidence_id/);
  q.analyses = [];
  q.observations[0].ref = 'raw/../target.yaml';
  save();
  rejects(dir, args, /relative evidence file/);
  fs.symlinkSync(path.join(dir, 'screens'), path.join(dir, 'raw', 'linked'));
  q.observations[0].ref = 'raw/linked/probes/focus.json';
  save();
  rejects(dir, args, /unsafe evidence/);
  q.status = 'open';
  delete q.observations;
  delete q.inference;
  save();
  const open = cli(dir, ...args);
  assert.equal(open.open, 1);
  assert.equal(open.paired, 0);
});

test('only paired, explicit expectations enter the ledger and revised observations reopen matches', () => {
  const { dir, receipt, s, q, save } = sample();
  fs.appendFileSync(path.join(dir, 'target.yaml'), 'clone:\n  built_by: claude-test\n');
  const ledger = (...args) => yoink(['ledger', ...args, '--run', dir, '--json']);
  const enroll = () => ledger('import', '--from', 'artifact', s.id);
  cli(dir, 'link', s.id, receipt);
  assert.equal(enroll().code, 1);
  q.expect = 'Keep the hovered item readable while the control is busy.';
  save();
  const linked = cli(dir, 'link', s.id, receipt);
  assert.equal(JSON.parse(enroll().stdout).added, 1);
  assert.equal(JSON.parse(enroll().stdout).unchanged, 1);
  const row = () => JSON.parse(fs.readFileSync(path.join(dir, 'parity-ledger.json'))).rows[0];
  assert.equal(row().status, 'not-started');
  assert.equal(row().source.evidence[0].ref, linked.citations[0].ref);
  put(dir, 'clone-screens/sample.json', { observed: true });
  const matched = ledger(
    'set',
    row().id,
    '--status',
    'matched',
    '--judge',
    'gpt-test',
    '--evidence',
    'probe:clone-screens/sample.json'
  );
  assert.equal(matched.code, 0, matched.stderr);
  assert.equal(ledger('verify').code, 0);
  q.observations[0].note = 'Different reading at the earlier time.';
  save();
  assert.equal(ledger('verify').code, 1);
  cli(dir, 'link', s.id, receipt);
  assert.equal(ledger('verify').code, 1);
  assert.deepEqual(JSON.parse(enroll().stdout).reopened, [row().id]);
  assert.equal(row().status, 'built');
  assert.equal(row().judge, null);
  assert.equal(ledger('verify').code, 0);
});

test('the build gate accepts first-party evidence and reopens a claim after a stale observation', async () => {
  const { dir, receipt, s } = sample(await buildRun({ upTo: 'build' }));
  const r = cli(dir, 'link', s.id, receipt);
  editText(dir, 'reports/stage-5.md', (text) =>
    text.replace(/^\| rea .*\n/m, '| yoink-artifact | yes | Checked bundle identity in ' + s.id + ' |\n')
  );
  editJson(dir, 'claims.json', (c) => {
    c.claims[0].evidence = [{ type: 'digest', ref: r.citations[0].ref }];
  });
  const check = () => checkRun(dir, { browser: false, stage: 5 });
  assert.deepEqual((await check()).failures, []);
  put(dir, 'screens/probes/focus.json', { cases: [] });
  const errors = (await check()).failures;
  assert.ok(
    errors.some((r) => r.file === 'claims.json' && /evidence changed/.test(r.reason)),
    JSON.stringify(errors)
  );
});

test('zip inventory never expands data, never resolves labels and retains duplicate occurrences', () => {
  const dir = run(),
    source = tmpDir();
  const zip = path.join(source, 'example.ipa');
  const result = spawnSync(
    'python3',
    [
      '-I',
      '-c',
      'import sys, zipfile\n' +
        'with zipfile.ZipFile(sys.argv[1],"w",zipfile.ZIP_DEFLATED) as z:\n' +
        ' z.writestr("Payload/Example.app/a", bytes(4096*1024))\n' +
        ' z.writestr("Payload/Example.app/a", "again")\n' +
        ' z.writestr("../../escaped", "unsafe")\n' +
        ' z.writestr("Payload/.env", "private")\n' +
        ' item=zipfile.ZipInfo("alias")\n' +
        ' item.external_attr=0o120777<<16\n' +
        ' z.writestr(item, "ignored")',
      zip,
    ],
    { encoding: 'utf8' }
  );
  assert.equal(result.status, 0, result.stderr);
  const scan = cli(dir, 'scan', zip);
  assert.equal(scan.coverage.members, 2);
  assert.equal(scan.omissions.unsafe_member, 3);
  const r = cli(dir, 'view', scan.id, '--kind', 'member');
  assert.deepEqual(
    r.rows.map((x) => x.ordinal),
    [0, 1]
  );
  assert.equal(r.rows[0].size, 4096 * 1024);
  assert.ok(r.rows[0].packed < 10000);
  assert.deepEqual(fs.readdirSync(source), ['example.ipa']);
  put(source, 'bad.zip', 'PK\x03\x04');
  assert.equal(cli(dir, 'scan', source).omissions.opaque_metadata, 1);
});

test('two PNGs with the same pixels cannot establish two observed states', () => {
  const { dir, receipt, s, q, save } = sample();
  const png = (n) => encodePng({ width: 2, height: 2, data: Buffer.alloc(16, n) });
  put(dir, 'screens/shots/static.png', png(1));
  put(dir, 'screens/shots/hover.png', Buffer.concat([png(1), Buffer.from('extra data')]));
  q.observations = ['static', 'hover'].map((name) => ({
    kind: 'shot',
    case: name,
    ref: 'screens/shots/' + name + '.png',
    note: 'State is ' + name,
  }));
  save();
  rejects(dir, ['link', s.id, receipt], /same pixels/);
  put(dir, 'screens/shots/hover.png', png(2));
  assert.equal(cli(dir, 'link', s.id, receipt).paired, 1);
});

test('MP4 observations have distinct ranges with real presentation samples', (t) => {
  if (['ffmpeg', 'ffprobe'].some((bin) => spawnSync(bin, ['-version']).status !== 0)) return t.skip('needs FFmpeg');
  const { dir, receipt, s, q, save } = sample();
  const clip = path.join(dir, 'raw', 'test clip.mov');
  const result = spawnSync(
    'ffmpeg',
    ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=16x16:rate=10:duration=1', '-threads', '1', '-c:v', 'png', clip],
    { encoding: 'utf8' }
  );
  assert.equal(result.status, 0, result.stderr);
  q.observations = ['before', 'after'].map((name, i) => ({
    case: name,
    kind: 'clip',
    ref: 'raw/test clip.mov',
    from_ms: 500 * i,
    to_ms: 500 * i + 500,
    note: 'The source shows the ' + name + ' state.',
  }));
  save();
  const a = cli(dir, 'link', s.id, receipt);
  assert.deepEqual(
    JSON.parse(fs.readFileSync(path.join(dir, a.ref))).questions[0].observations.map((o) => o.samples),
    [5, 5]
  );
  q.observations[1].from_ms = 493;
  save();
  rejects(dir, ['link', s.id, receipt], /twice/);
  q.observations[1].from_ms = 551;
  q.observations[1].to_ms = 593;
  save();
  rejects(dir, ['link', s.id, receipt], /out-of-range/);
  q.observations[1].to_ms = 1100;
  save();
  rejects(dir, ['link', s.id, receipt], /out-of-range/);
});

test('an attached cue must reproduce on the same bytes and interval before the plan can cite it', async (t) => {
  if (['ffmpeg', 'ffprobe'].some((bin) => spawnSync(bin, ['-version']).status !== 0)) return t.skip('needs FFmpeg');
  const { dir, receipt, s, q, save } = sample();
  const source = 'raw/private test.mov', file = path.join(dir, source);
  const made = spawnSync('ffmpeg', [
    '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=128x96:rate=10:duration=1', '-threads', '1', '-c:v', 'png', file,
  ], { encoding: 'utf8' });
  assert.equal(made.status, 0, made.stderr);
  const args = ['link', s.id, receipt];
  const ref = 'raw/colour.json';
  const report = await measureCue(file, { cue: 'green', crop: '1,1,7,9', from: 0, to: 500 });
  put(dir, ref, report);
  const cue = { ref, pointer: '/summary/median_count', equals: report.summary.median_count };
  q.observations = ['on', 'off'].map((name, i) => ({
    case: name, kind: 'clip', ref: source, from_ms: i * 500, to_ms: i * 500 + 500, note: 'The sample is ' + name,
  }));
  q.observations[0].cue = cue;
  save();
  const r = cli(dir, ...args);
  const observation = JSON.parse(fs.readFileSync(path.join(dir, r.ref))).questions[0].observations[0];
  assert.equal(observation.cue.value, cue.equals);
  assert.deepEqual(observation.cue.crop, [1, 1, 7, 9]);
  assert.equal(cli(dir, 'check', s.id).ok, true);
  put(dir, ref, { ...report, sha256: sha('another recording') });
  rejects(dir, ['check', s.id], /changed/);
  rejects(dir, args, /exact recording/);
  put(dir, ref, { ...report, window_ms: [0, 490] });
  rejects(dir, args, /cited window/);
  put(dir, ref, { ...report, summary: { ...report.summary, median_count: ++cue.equals } });
  save();
  rejects(dir, args, /repeat measurement/);
  put(dir, ref, report);
  rejects(dir, args, /probe observation/);
  cue.equals--;
  const other = await measureCue(file, { cue: 'change', from: 500, to: 1000, locate: true, anchors: '24,24,90,36' });
  const changes = 'raw/changes.json';
  put(dir, changes, other);
  const i = other.samples.findIndex((sample) => sample.region);
  assert.ok(i > 0);
  const x = other.samples[i].region.centroid_px[0];
  q.observations[1].cue = { ref: changes, pointer: `/samples/${i}/region/centroid_px/0`, equals: x };
  save();
  const linked = cli(dir, ...args);
  assert.equal(linked.paired, 1);
  const pair = JSON.parse(fs.readFileSync(path.join(dir, linked.ref))).questions[0].observations;
  assert.equal(pair[1].cue.value, x);
  assert.equal(cli(dir, 'check', s.id).ok, true);
  // A matching centre alone cannot validate an altered footprint.
  const altered = structuredClone(other);
  altered.samples[i].region.box_px[2]++;
  put(dir, changes, altered);
  rejects(dir, args, /repeat measurement/);
  // A claim about colour also binds any accompanying relative measurements.
  const moved = structuredClone(other);
  moved.samples[i].shift.relative_px[1]++;
  put(dir, changes, moved);
  rejects(dir, args, /repeat measurement/);
  put(dir, changes, other);
  const shift = other.samples[i].shift.relative_px[1];
  q.observations[1].cue = { ref: changes, pointer: `/samples/${i}/shift/relative_px/1`, equals: shift };
  save();
  assert.equal(cli(dir, ...args).paired, 1);
  // The report and the pixels it measured are one observation, even when
  // a second case tries to treat a different scalar as an independent probe.
  q.observations[1] = {
    kind: 'probe', case: 'duplicate', note: 'Count the same event twice.',
    ref, pointer: '/summary/n', equals: report.summary.n,
  };
  save();
  rejects(dir, args, /attach.*clip/i);
  q.observations[1].cue = cue;
  save();
  rejects(dir, args, /only a clip/);
  q.observations[1] = { ...q.observations[0], case: 'duplicate' };
  save();
  rejects(dir, args, /twice/);
});

test('Unity sidecars keep the end of a long gallery and read the independent build index', () => {
  const dir = run(),
    source = tmpDir();
  const assets = Array.from({ length: 1800 }, (_, i) => '- Assets/Tray/Item ' + i + '.png');
  assets[27] = '- Assets/Tray/A long filename\n  with\n  spaces#2.png';
  assets[1799] = '- Assets/Tray/Focus.prefab';
  put(
    source,
    'bundledassets/turn.manifest',
    '\ufeffAssets:\r\n' + assets.join('\r\n') + '\r\nDependencies:\r\n- D:/out/bundledassets/light\r\n'
  );
  put(source, 'bundledassets.json', {
    Infos: [
      { Path: 'bundledassets/turn', AllDependencies: ['bundledassets/light', 'bundledassets/glass'] },
      { Path: 'bundledassets/light', AllDependencies: [] },
    ],
  });
  const master =
    'ManifestFileVersion: 0\nAssetBundleManifest:\n  AssetBundleInfos:\n' +
    '    Info_0:\n      Name: bundledassets/turn\n      Dependencies:\n' +
    '        Dependency_0: bundledassets/light\n' +
    '    Info_1:\n      Name: bundledassets/light\n      Dependencies: {}\n';
  put(source, 'build.manifest', master);
  const s = cli(dir, 'scan', source);
  assert.equal(s.coverage.assets, 1800);
  assert.equal(s.coverage.indexes, 2);
  assert.equal(s.coverage.dependencies, 4);
  assert.equal(s.coverage.source_complete, true);
  const page = cli(dir, 'view', s.id, '--kind', 'asset', '--limit', 10, '--offset', 1790);
  assert.equal(page.total, 1800);
  assert.equal(page.next_offset, null);
  assert.equal(page.rows.at(-1).path, 'Assets/Tray/Focus.prefab');
  assert.equal(page.rows.at(-1).ordinal, 1799);
  const folded = cli(dir, 'view', s.id, '--find', 'with spaces#2');
  assert.equal(folded.rows[0].path, 'Assets/Tray/A long filename with spaces#2.png');
  const index = cli(dir, 'view', s.id, '--kind', 'index', '--find', '/turn').rows[0];
  assert.equal(index.dependency_count, 1);
  const related = cli(dir, 'refs', s.id, index.row);
  const bundle = related.rows.find((r) => r.role === 'bundle');
  assert.equal(bundle.dependency_count, 2);
  assert.equal(related.rows.find((r) => r.role === 'depends').matches, 1);
  assert.ok(cli(dir, 'refs', s.id, bundle.row).rows.some((r) => r.row === index.row && r.role === 'index'));
  put(source, 'broken.manifest', master.replace('Info_1:', 'Info_0:'));
  assert.equal(cli(dir, 'scan', source).omissions.opaque_metadata, 1);
});

test('dependency audit compares only unambiguous retained names and bounds cycles', () => {
  const dir = run(),
    source = tmpDir();
  const write = (prefix, entries) => {
    const key = (name) => 'bundledassets/' + name;
    const list = entries.map(([name, direct, all]) => ({
      Path: key(name),
      Size: 4,
      AllDependencies: all.map(key),
    }));
    put(source, prefix + 'bundledassets.json', { Infos: list });
    put(
      source,
      prefix + 'build.manifest',
      'AssetBundleManifest:\n  AssetBundleInfos:\n' +
        entries
          .map(([name, direct], i) => {
            put(source, prefix + key(name), 'body');
            put(
              source,
              prefix + key(name) + '.manifest',
              'Assets: []\nDependencies:' +
                (direct.length ? '\n' + direct.map((n) => '- ' + key(n)).join('\n') : ' []') +
                '\n'
            );
            return (
              '    Info_' +
              i +
              ':\n      Name: ' +
              key(name) +
              '\n      Dependencies:' +
              (direct.length
                ? '\n' + direct.map((n, j) => '        Dependency_' + j + ': ' + key(n)).join('\n')
                : ' {}')
            );
          })
          .join('\n') +
        '\n'
    );
  };
  write('one/', [
    ['turn', ['light', 'light'], ['light', 'glass']],
    ['light', ['glass'], ['glass']],
    ['glass', [], []],
  ]);
  write('two/', [
    ['light', ['other'], ['other']],
    ['other', ['light'], ['light']],
  ]);
  write('mybundledassets/', [['bad', ['light'], ['light']]]);
  const s = cli(dir, 'scan', source);
  const audit = cli(dir, 'audit', s.id, '--issues');
  assert.equal(audit.counts.names, 6);
  assert.equal(audit.counts.reachable.match, 5);
  assert.equal(audit.counts.sidecar.match, 6);
  assert.equal(audit.counts.size.match, 6);
  assert.equal(audit.counts.direct.different, 1);
  assert.equal(audit.total, 1);
  assert.equal(audit.rows[0].reachable, 'unresolved');
  const one = cli(dir, 'audit', s.id, '--find', 'one/bundledassets/turn').rows[0];
  assert.equal(one.direct_count, 1);
  assert.equal(one.reachable_count, 2);
  const hand = cli(dir, 'refs', s.id, one.index);
  assert.equal(hand.resolution.resolved, 1);
  assert.equal(hand.rows.find((r) => r.role === 'depends').occurrences, 2);
  const reverse = cli(dir, 'refs', s.id, hand.rows.find((r) => r.role === 'depends' && r.kind === 'index').row);
  assert.equal(reverse.rows.filter((r) => r.role === 'required-by').length, 3);
  const missing = cli(dir, 'refs', s.id, audit.rows[0].manifest);
  assert.equal(missing.resolution.unresolved, 1);
  put(source, 'one/bundledassets/light', 'broken');
  put(source, 'one/bundledassets/turn.manifest', 'Assets: []\nDependencies: []\n');
  const changed = cli(dir, 'scan', source);
  const broken = cli(dir, 'audit', changed.id);
  assert.equal(broken.counts.size.different, 1);
  assert.equal(broken.counts.sidecar.different, 1);
});

test('filter a very large gallery before the row cap, preserve the source ordinal and repeat the scope', () => {
  const dir = run(),
    source = tmpDir();
  put(
    source,
    'huge.manifest',
    'Assets:\n' + '- Assets/Background.png\n'.repeat(100120) + '- Assets/Focus/Here.png\nDependencies: []\n'
  );
  put(source, 'runtime.dat', 'UnityFS\0example');
  const s = cli(dir, 'scan', source, '--assets-like', 'FOCUS/');
  assert.equal(s.omissions.filtered_assets, 100120);
  assert.equal(s.coverage.assets, 1);
  const one = cli(dir, 'view', s.id, '--kind', 'asset');
  assert.equal(one.rows[0].ordinal, 100120);
  assert.equal(one.coverage.source_complete, false);
  const filtered = cli(dir, 'view', s.id, '--signature', 'UnityFS');
  assert.equal(filtered.total, 1);
  assert.equal(filtered.rows[0].path, 'runtime.dat');
  assert.equal(cli(dir, 'check', s.id, source).ok, true);
  const report = yoink(['report', '5', '--run', dir, '--json']);
  assert.equal(report.code, 0, report.stderr);
  assert.ok(JSON.parse(report.stdout).instruments.includes('yoink-artifact'));
});

test('paired cases require verified declaration bytes and safe history locations', () => {
  const { dir, receipt, source, s, q, plan, save } = sample();
  cli(dir, 'link', s.id, receipt);
  const elsewhere = tmpDir();
  fs.symlinkSync(elsewhere, path.join(dir, 'raw', 'artifacts', '.history'));
  q.observations[1].note = 'Reading changed in a new review.';
  save();
  rejects(dir, ['link', s.id, receipt], /unsafe/);
  assert.deepEqual(fs.readdirSync(elsewhere), []);
  fs.unlinkSync(path.join(dir, 'raw', 'artifacts', '.history'));
  put(source, 'unseen.bin', Buffer.alloc(1024 * 1024));
  const limited = cli(dir, 'scan', source, '--max-mib', 1);
  const unavailable = cli(dir, 'view', limited.id, '--find', 'unseen').rows[0];
  assert.equal(unavailable.sha256, undefined);
  plan.inventory = limited.id;
  q.rows.push(unavailable.row);
  save();
  rejects(dir, ['link', limited.id, receipt], /read budget/);
  const one = cli(dir, 'scan', source, '--max-mib', 2);
  plan.inventory = one.id;
  save();
  assert.equal(cli(dir, 'link', one.id, receipt).paired, 1);
});

test('identical joined paths cannot resolve across independent catalog roots', () => {
  const dir = run();
  const source = tmpDir();
  put(source, 'bundledassets.json', { Infos: [{ Path: 'turn', AllDependencies: ['other/light'] }] });
  put(source, 'other/bundledassets.json', { Infos: [{ Path: 'light', AllDependencies: [] }] });
  const s = cli(dir, 'scan', source);
  const turn = cli(dir, 'view', s.id, '--find', 'turn').rows[0];
  const link = cli(dir, 'refs', s.id, turn.row);
  assert.equal(link.resolution.unresolved, 1);
  assert.equal(link.rows.find((r) => r.role === 'depends').row, null);
});

test('a bundle path uses direct links in one build and exposes the loop behind the broad catalog', () => {
  const dir = run(),
    source = tmpDir('Yoink route ');
  const index = (name, entries) =>
    put(
      source,
      name + '.manifest',
      'AssetBundleManifest:\n  AssetBundleInfos:\n' +
        entries
          .map(
            ([key, deps], i) =>
              '    Info_' +
              i +
              ':\n      Name: ' +
              key +
              '\n      Dependencies:' +
              (deps.length ? '\n' + deps.map((v, n) => '        Dependency_' + n + ': ' + v).join('\n') : ' {}')
          )
          .join('\n') +
        '\n'
    );
  // A catalog lists the transitive target directly. One other branch is longer.
  const start = 'bundledassets/a',
    end = 'bundledassets/d';
  put(source, 'bundledassets.json', { Infos: [{ Path: start, AllDependencies: [end, 'b', 'c'] }] });
  put(source, start + '.manifest', 'Assets:\n- Assets/Page.prefab\n- Assets/Ink.mat\nDependencies:\n- b\n- c\n');
  put(source, end + '.manifest', 'Assets:\n- Assets/Sun.shader\nDependencies: []\n');
  index('main', [
    [start, ['b', 'c', 'c']],
    ['b', ['c']],
    ['c', [end]],
    [end, [start]],
    ['alone', []],
  ]);
  const { id, ref } = cli(dir, 'scan', source);
  const rows = JSON.parse(fs.readFileSync(path.join(dir, ref))).rows;
  const pick = (name, kind = 'asset') => rows.find((r) => r.kind === kind && r.path === name).row;
  const page = pick('Assets/Page.prefab'),
    sun = pick('Assets/Sun.shader');
  const trail = cli(dir, 'path', id, page, sun, '--limit', 2);
  assert.equal(trail.route.status, 'indirect');
  assert.equal(trail.route.hops, 2);
  assert.equal(trail.route.mutual, 4);
  assert.equal(trail.route.returns, true);
  assert.equal(trail.total, 3);
  assert.equal(trail.next_offset, 2);
  assert.deepEqual(
    trail.rows.map((v) => v.path),
    [start, 'c']
  );
  assert.deepEqual(
    trail.rows.map((v) => v.sidecar),
    ['match', 'unknown']
  );
  const last = cli(dir, 'path', id, pick(start, 'bundle'), sun, '--offset', 2);
  assert.equal(last.rows[0].sidecar, 'different');
  assert.equal(last.rows[0].hop, 2);
  assert.equal(cli(dir, 'path', id, sun, page).route.status, 'direct');
  assert.equal(cli(dir, 'path', id, page, pick('Assets/Ink.mat')).route.status, 'same-bundle');
  assert.equal(cli(dir, 'path', id, pick('alone', 'index'), sun).route.status, 'no-retained-path');
  rejects(dir, ['path', id, page, 9999], /row number/);
  rejects(dir, ['path', id, page], /artifact path/);
  rejects(dir, ['path', id, page, sun, '--find', 'a'], /unknown flag/);
  // A second build in the same directory must never supply a missing link.
  index('other', [
    ['x', ['c']],
    ['z', ['z']],
  ]);
  put(source, 'bundledassets.json', { Infos: [{ Path: 'x', AllDependencies: ['c', end, start, 'b'] }] });
  const two = cli(dir, 'scan', source);
  const pair = cli(dir, 'view', two.id, '--kind', 'index').rows;
  const select = (key) => pair.find((r) => r.path === key).row;
  assert.equal(cli(dir, 'path', two.id, select('x'), select(end)).route.status, 'different-index');
  const gap = cli(dir, 'path', two.id, select('x'), select('z'));
  assert.equal(gap.route.status, 'incomplete');
  assert.equal(gap.route.unresolved, 1);
  assert.deepEqual(gap.rows, []);
  assert.equal(cli(dir, 'refs', two.id, select('x')).resolution.unresolved, 1);
  assert.equal(cli(dir, 'audit', two.id, '--find', 'x').rows[0].reachable, 'unresolved');
  assert.equal(
    cli(dir, 'refs', two.id, select('c')).rows.some((r) => r.row === select('x')),
    false
  );
  index('main', [
    [start, ['b']],
    ['b', [end]],
    ['b', []],
    [end, []],
  ]);
  const dup = cli(dir, 'scan', source);
  const both = cli(dir, 'view', dup.id, '--kind', 'asset').rows;
  const again = (name) => both.find((r) => r.path === name).row;
  const bad = cli(dir, 'path', dup.id, again('Assets/Page.prefab'), again('Assets/Sun.shader'));
  assert.equal(bad.route.status, 'incomplete');
  assert.equal(bad.route.ambiguous, 1);
  assert.deepEqual(bad.rows, []);
  const ambiguous = cli(dir, 'view', dup.id, '--kind', 'index').rows.find((r) => r.path === 'b');
  assert.equal(cli(dir, 'path', dup.id, ambiguous.row, again('Assets/Sun.shader')).route.status, 'ambiguous');
  const master = cli(dir, 'view', dup.id, '--kind', 'file', '--find', 'main.manifest').rows[0];
  assert.equal(cli(dir, 'path', dup.id, master.row, again('Assets/Sun.shader')).route.status, 'unresolved');
});

test('long chains remain iterative and partial lists preserve known links without asserting absence', () => {
  const size = 12500;
  const data = [{ row: 1, kind: 'file', path: 'archive/build.manifest' }];
  for (let i = 0; i < size; i++)
    data.push({
      kind: 'index',
      row: i + 2,
      path: 'asset/' + i,
      owner: 1,
      ordinal: i,
      dependencies: ['asset/' + ((i + 1) % size)],
    });
  const hit = bundlePath(data, data[1], data.at(-1));
  assert.equal(hit.route.hops, size - 1);
  assert.equal(hit.route.mutual, size);
  assert.equal(hit.route.returns, true);
  data[3].incomplete_dependencies = true;
  data[3].dependencies = [];
  const miss = bundlePath(data, data[1], data.at(-1));
  assert.equal(miss.route.status, 'incomplete');
  assert.equal(miss.route.incomplete, 1);
  assert.equal(miss.route.returns, false);
  assert.equal(miss.route.mutual, 0);
  data[3].dependencies = ['asset/3'];
  const back = bundlePath(data, data[1], data[4]);
  assert.equal(back.route.hops, 3);
  assert.equal(back.route.incomplete, 1);
});
