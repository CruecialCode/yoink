import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { yoinkAsync } from './_spawn.mjs';
import { FAKE, tmpDir } from './_helpers.mjs';
import { buildRun, copyRun, editText, put, putJson } from './_runs.mjs';
import { blankNotes, skipReason } from '../scripts/commands/promote.mjs';

let BASE;
const made = [];
const scratch = () => { const d = tmpDir('yoink-gate-'); made.push(d); return d; };
test.before(async () => {
  BASE = await buildRun();
  // Planted: what must never leave a run.
  put(BASE, 'raw/net/home.source.jsonl', '{"url": "http://127.0.0.1:9/"}\n');
  put(BASE, 'screens/session.har', '{"log": {}}');
  put(BASE, 'voice/.env', `TOKEN=${FAKE.github()}\n`);
  put(BASE, 'taste/measure/styles.css', 'body { color: #171717; }\n');
  putJson(BASE, 'taste/measure/css.json', { sheets: [] });
  put(BASE, 'taste/.history/20261210T000000Z/tokens.json', '{}');
  put(BASE, 'clone/yoink.clone.json', '{"stack": "web", "layers": {}}\n');
  put(BASE, 'clone/node_modules/x/index.js', 'module.exports = 1;\n');
  put(BASE, 'clone/assets/reference/font-display.woff2', 'not really a font');
  put(BASE, 'clone/assets/_rounds/best/hero.jpg', 'private image');
  put(BASE, 'screens/_rounds/prompts.json', '{}');
  put(BASE, 'parity/round-1/personas.md', 'private notes');
  put(BASE, 'clone/copy/catalog.json', '{}\n');
  put(BASE, 'clone/seams.md', '# Seams\n');
  put(BASE, 'clone/assets/slots.json', '{"slots": []}\n');
  put(BASE, 'clone/.gitignore', 'assets/reference/\n');
  // Planted: a token that scrubbing must remove from the copy.
  fs.appendFileSync(path.join(BASE, 'team.md'), `\nA note someone pasted: ${FAKE.slack()}\n`);
});
test.after(() => { for (const d of [BASE, ...made]) fs.rmSync(d, { recursive: true, force: true }); });

const promote = (run, to, extra = []) => yoinkAsync(['promote', '--run', run, '--to', to, '--no-browser', ...extra]);

describe('promote', { concurrency: 4 }, () => {
  test('copies the committable subset, leaves out raw/, forbidden kinds, personas, styles.css and the clone\'s dependencies, and scrubs', async () => {
    const out = path.join(scratch(), 'examples', 'fixture');
    const r = await promote(BASE, out);
    assert.equal(r.code, 0, r.stdout + r.stderr);
    const has = (p) => fs.existsSync(path.join(out, p));
    for (const p of ['target.yaml', 'reports/stage-8.md', 'team.md', 'voice/voice.json', 'taste/tokens.json', 'taste/measure/css.json',
      'screens/manifest.json', 'parity-ledger.json', 'parity/round-1/judge.md', 'rubric/report.md', 'clone/yoink.clone.json', 'clone/assets/slots.json']) {
      assert.ok(has(p), `${p} is promoted`);
    }
    for (const p of ['raw', 'screens/session.har', 'voice/.env', 'parity/round-1/personas.md', 'taste/measure/styles.css', 'taste/.history',
      '.gitignore', 'clone/node_modules', 'clone/assets/reference', 'clone/.gitignore', 'clone/assets/_rounds', 'screens/_rounds']) {
      assert.ok(!has(p), `${p} is not promoted`);
    }
    const team = fs.readFileSync(path.join(out, 'team.md'), 'utf8');
    assert.ok(!team.includes(FAKE.slack()), 'the planted token is scrubbed');
    assert.match(fs.readFileSync(path.join(out, 'target.yaml'), 'utf8'), /^ {4}note: ""$/m);
    assert.match(r.stdout, /^promoted fixture -> .* \(\d+ files, [\d.]+ KB\)\. Scrubbed 1 file\. No secret patterns found\.$/m);
    assert.match(r.stdout, /^largest:\n( +[\d.]+ (B|KB) {2}\S+\n){5}/m);
    const secrets = await yoinkAsync(['check-secrets', out]);
    assert.equal(secrets.code, 0, secrets.stdout);
    const gate = await yoinkAsync(['check', out, '--no-browser', '--json']);
    const g = JSON.parse(gate.stdout);
    assert.equal(g.ok, true, gate.stdout);
  });

  test('--dry-run lists what would be copied and skipped, and writes nothing', async () => {
    const out = path.join(scratch(), 'dry');
    const r = await promote(BASE, out, ['--dry-run']);
    assert.equal(r.code, 0, r.stderr);
    assert.ok(!fs.existsSync(out));
    assert.match(r.stdout, /^copy:\n( {2}\S+\n)+skip:/m);
    for (const line of ['  raw/  (raw/ is never promoted)', '  screens/session.har  (forbidden file kind: .har file)',
      '  voice/.env  (forbidden file kind: env file)', '  parity/round-1/personas.md  (a simulated review of named people is working material)',
      '  clone/node_modules/  (node_modules/ is never promoted)', '  clone/assets/reference/  (assets/reference/ holds the source\'s own files)']) {
      assert.ok(r.stdout.includes(line), `${line}\n${r.stdout}`);
    }
  });

  test('refuses a destination inside the run, one that contains it, and a folder that is not a previous promotion', async () => {
    const inside = await promote(BASE, path.join(BASE, 'examples', 'x'));
    assert.equal(inside.code, 2);
    assert.match(inside.stderr, /is inside the run/);
    const around = await promote(BASE, path.dirname(BASE));
    assert.equal(around.code, 2);
    const other = scratch();
    put(other, 'target.yaml', 'slug: fixture\n');
    put(other, 'notes.md', 'mine\n');
    const r = await promote(BASE, other);
    assert.equal(r.code, 2);
    assert.match(r.stderr, /is not a previous promotion of fixture/);
    assert.equal(fs.readFileSync(path.join(other, 'notes.md'), 'utf8'), 'mine\n');
  });

  test('an incomplete run can be previewed but cannot be promoted', async () => {
    const run = await buildRun({ upTo: 'intake' });
    made.push(run);
    const root = scratch();
    const out = path.join(root, 'incomplete');
    assert.equal((await promote(run, out, ['--dry-run'])).code, 0);
    const r = await promote(run, out);
    assert.equal(r.code, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /team\.md/);
    assert.doesNotMatch(r.stdout, /^promoted /m);
    assert.deepEqual(fs.readdirSync(root), []);
  });

  test('a failed check leaves the previous promotion intact, a valid rerun replaces it', async () => {
    const run = copyRun(BASE);
    made.push(run);
    const root = scratch();
    const out = path.join(root, 'again');
    put(run, 'screens/optional.md', 'earlier');
    assert.equal((await promote(run, out)).code, 0);
    fs.rmSync(path.join(run, 'screens/optional.md'));
    fs.rmSync(path.join(run, 'plan.md'));
    const failed = await promote(run, out, ['--json']);
    assert.equal(failed.code, 1, failed.stdout + failed.stderr);
    const result = JSON.parse(failed.stdout);
    assert.equal(result.ok, false);
    assert.ok(result.check.failures.some((f) => f.file === 'plan.md'));
    assert.equal(fs.readFileSync(path.join(out, 'screens/optional.md'), 'utf8'), 'earlier');
    assert.deepEqual(fs.readdirSync(root), ['again']);
    fs.copyFileSync(path.join(BASE, 'plan.md'), path.join(run, 'plan.md'));
    const r = await promote(run, out, ['--json']);
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.equal(JSON.parse(r.stdout).check.ok, true);
    assert.ok(!fs.existsSync(path.join(out, 'screens/optional.md')));
    assert.deepEqual(fs.readdirSync(root), ['again']);
  });

  test('never replaces a symlink or a promotion edited since its last export', async () => {
    const root = scratch();
    const out = path.join(root, 'original');
    const link = path.join(root, 'alias');
    assert.equal((await promote(BASE, out)).code, 0);
    fs.symlinkSync(out, link, 'dir');
    assert.equal((await promote(BASE, link)).code, 2);
    put(out, 'plan.md', 'my revision');
    assert.equal((await promote(BASE, out)).code, 2);
    assert.equal(fs.readFileSync(path.join(out, 'plan.md'), 'utf8'), 'my revision');
  });

  test('checks the clone at its exported path, even if its original path was different', async () => {
    const run = copyRun(BASE);
    made.push(run);
    const out = path.join(scratch(), 'custom');
    fs.renameSync(path.join(run, 'clone'), path.join(run, 'custom'));
    editText(run, 'target.yaml', (text) => text.replace('path: clone', 'path: custom'));
    fs.rmSync(path.join(run, 'custom/seams.md'));
    const r = await promote(run, out);
    assert.equal(r.code, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /clone\/seams\.md/);
    assert.ok(!fs.existsSync(out));
  });

  test('a custom clone path cannot turn a private working folder into publishable files', async () => {
    const run = copyRun(BASE);
    made.push(run);
    put(run, 'raw/private/yoink.clone.json', '{}');
    put(run, 'raw/private/notes.md', 'private draft');
    fs.symlinkSync('raw', path.join(run, 'alias'), 'dir');
    for (const dir of ['raw', 'alias']) {
      editText(run, 'target.yaml', (text) => text.replace(/path: .*/, `path: ${dir}/private`));
      const r = await promote(run, path.join(scratch(), 'dry'), ['--dry-run', '--json']);
      assert.equal(r.code, 0, r.stdout + r.stderr);
      assert.ok(!JSON.parse(r.stdout).files.includes('clone/notes.md'), dir);
    }
  });

  test('the skip rules and the note blanking, alone', () => {
    assert.equal(skipReason('team.md'), null);
    assert.match(skipReason('screens/cookies-main.json'), /cookie jar/);
    assert.match(skipReason('clone/dist/app.js'), /dist\//);
    assert.match(skipReason('keys/id.pem'), /\.pem/);
    const y = 'accounts:\n  - id: main\n    kind: real\n    note: jane is logged in on the work laptop\nsafety:\n  note: keep\n';
    assert.equal(blankNotes(y), 'accounts:\n  - id: main\n    kind: real\n    note: ""\nsafety:\n  note: keep\n');
    const quoted = '"accounts":\n- id: main\n  "note": private\n"clone":\n  "path": /private\n';
    assert.doesNotMatch(blankNotes(quoted), /private/);
  });
});
