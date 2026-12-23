import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeRun, yoink } from './_helpers.mjs';
import { NO_CHROME, startSite, yoinkAsync } from './_browser.mjs';
import { writeJsonFile } from './_pixels.mjs';
import { acceptedBreaches } from '../scripts/commands/restraint.mjs';

const COUNTS = { elements: 640, text_nodes: 210, words: 480, text_styles: 9, text_sizes: 5, min_text_px: 13,
  colors: 11, bordered: 14, pills: 0, shadows: 2, animations: 3 };

function setup(cloneCounts, { cloneUrl = 'null' } = {}) {
  const run = makeRun(['name: Sample', 'slug: sample', 'kind: web', 'urls: [https://sample.test]',
    'clone:', '  path: clone', `  url: ${cloneUrl}`, ''].join('\n'));
  writeJsonFile(path.join(run, 'taste', 'measure', 'digest.json'), { meta: { url: 'https://sample.test/' }, counts: COUNTS });
  if (cloneCounts) writeJsonFile(path.join(run, 'parity', 'measure', 'digest.json'), { meta: {}, counts: cloneCounts });
  return run;
}

test('restraint passes a clone that is no noisier than the source', () => {
  const run = setup({ ...COUNTS, colors: 9, min_text_px: 14 });
  const r = yoink(['restraint', '--run', run]);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stderr, /saved clone measurement.*--fresh/);
  assert.match(r.stdout, /^metric\s+source\s+clone\s+verdict/);
  assert.match(r.stdout, /within budget/);
});

test('restraint flags a clone with one more text size, and accepts it when seams.md lists it', () => {
  const run = setup({ ...COUNTS, text_sizes: 6 });
  const r = yoink(['restraint', '--run', run, '--json']);
  assert.equal(r.code, 1);
  const out = JSON.parse(r.stdout);
  assert.equal(out.pass, false);
  assert.deepEqual(out.rows.find((x) => x.metric === 'text_sizes'), { metric: 'text_sizes', source: 5, clone: 6, verdict: 'breach' });
  assert.equal(out.rows.length, 8);
  assert.match(yoink(['restraint', '--run', run]).stdout, /text_sizes\s+5\s+6\s+breach/);

  fs.mkdirSync(path.join(run, 'clone'), { recursive: true });
  fs.writeFileSync(path.join(run, 'clone', 'seams.md'), [
    '## Seams', '', '## Restraint: what the divergence must keep', '- text_sizes: 4 in total', '',
    '## Accepted breaches', '- text sizes: the settings panel needs a 12px legend, agreed 2026-12-09', '',
  ].join('\n'));
  const ok = yoink(['restraint', '--run', run, '--json']);
  assert.equal(ok.code, 0, ok.stderr);
  const row = JSON.parse(ok.stdout).rows.find((x) => x.metric === 'text_sizes');
  assert.equal(row.verdict, 'accepted');
  assert.match(row.reason, /settings panel/);
});

test('smaller smallest text is a breach; the run seams.md also counts', () => {
  const run = setup({ ...COUNTS, min_text_px: 11, pills: 2 });
  const out = JSON.parse(yoink(['restraint', '--run', run, '--json']).stdout);
  assert.equal(out.rows.find((x) => x.metric === 'min_text_px').verdict, 'breach');
  assert.equal(out.rows.find((x) => x.metric === 'pills').verdict, 'breach');
  fs.writeFileSync(path.join(run, 'seams.md'), '## Accepted breaches\n- pills: our tags are pills\n');
  const again = JSON.parse(yoink(['restraint', '--run', run, '--json']).stdout);
  assert.equal(again.rows.find((x) => x.metric === 'pills').verdict, 'accepted');
  assert.equal(again.breaches, 1);
});

test('acceptedBreaches reads only its own section and ignores (none)', () => {
  const m = acceptedBreaches('## Restraint\n- colors: 11\n## Accepted breaches\n- (none)\n- shadows: one more for the menu\n## Later\n- pills: no\n');
  assert.deepEqual([...m.entries()], [['shadows', 'one more for the menu']]);
});

test('without a clone digest or a clone URL, restraint says what to do', () => {
  const run = setup(null);
  const r = yoink(['restraint', '--run', run]);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /parity\/measure\/digest\.json/);
});

test('an explicit clone URL replaces a stale measurement', { skip: NO_CHROME }, async (t) => {
  const site = await startSite();
  t.after(() => site.close());
  const run = setup({ ...COUNTS, colors: 9999 });
  const r = await yoinkAsync(['restraint', '--run', run, '--clone-url', site.url, '--json']);
  assert.ok(r.stdout, r.stderr);
  const row = JSON.parse(r.stdout).rows.find((x) => x.metric === 'colors');
  assert.ok(row.clone > 0 && row.clone < 9999, JSON.stringify(row));
  const digest = JSON.parse(fs.readFileSync(path.join(run, 'parity', 'measure', 'digest.json'), 'utf8'));
  assert.equal(digest.meta.url, site.url + '/');
  assert.equal(digest.counts.colors, row.clone);

  writeJsonFile(path.join(run, 'taste', 'measure', 'digest.json'), { meta: { url: 'https://sample.test/missing' }, counts: COUNTS });
  const missing = await yoinkAsync(['restraint', '--run', run, '--clone-url', site.url]);
  assert.equal(missing.code, 1);
  assert.match(missing.stderr, /HTTP 404/);
});

test('a failed refresh cannot pass on a saved result', () => {
  const run = setup(COUNTS, { cloneUrl: 'http://127.0.0.1:9' });
  const r = yoink(['restraint', '--run', run, '--fresh']);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /clone does not answer/);
});
