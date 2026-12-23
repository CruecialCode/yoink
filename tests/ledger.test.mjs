import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeRun } from './_helpers.mjs';
import { yoinkAsync } from './_spawn.mjs';
import { comparisonSources } from '../scripts/commands/compare.mjs';
import { parseEvidence, renderLedger, scoreLedger } from '../scripts/commands/ledger.mjs';

const Y = (run, ...args) => yoinkAsync(['ledger', ...args, '--run', run]);
const Yin = (run, input, ...args) => yoinkAsync(['ledger', ...args, '--run', run], { input });

function targetYaml({ builtBy = 'claude-opus-4-1' } = {}) {
  return [
    'name: Demo', 'slug: demo', 'kind: web', 'urls: [https://demo.test]',
    'viewports:',
    '  - id: desktop', '    width: 1440', '    height: 900',
    '  - id: phone', '    width: 390', '    height: 844',
    'intent:',
    '  - id: brand', '    change: our name and voice',
    '  - id: ai', '    change: another model provider',
    'clone:', '  path: clone', `  built_by: ${builtBy ?? 'null'}`, '',
  ].join('\n');
}

const SOUL = `# Demo: soul
## 1. Toasts stack as a pile        soul-stack
- Values: 3 visible, 14 px apart
- Protect: motion-toast-enter-desktop
- Never: collapse to a list
## 2. One ink        soul-one-ink
- Protect: (filled from the ledger in stage 7)
- Never: a second accent
## 3. Nothing moves on load        soul-still
- Protect:
- Never: an entrance animation on load
`;

function put(run, rel, content) {
  const file = path.join(run, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content, null, 2) + '\n');
}

const readLedger = (run) => JSON.parse(fs.readFileSync(path.join(run, 'parity-ledger.json'), 'utf8'));
const rowOf = (run, id) => readLedger(run).rows.find((r) => r.id === id);

const MANIFEST = {
  side: 'source', built_at: '2026-12-01T00:00:00Z', viewports: ['desktop', 'phone'],
  shots: [
    { kind: 'shot', id: 'home.default.desktop', screen: 'home', state: 'default', viewport: 'desktop', file: 'screens/shots/home.default.desktop.png', width: 1440, height: 900 },
    { kind: 'shot', id: 'home.default.phone', screen: 'home', state: 'default', viewport: 'phone', file: 'screens/shots/home.default.phone.png', width: 390, height: 844 },
    { kind: 'shot', id: 'home.menu-open.desktop', screen: 'home', state: 'menu-open', viewport: 'desktop', file: 'screens/shots/home.menu-open.desktop.png', width: 1440, height: 900 },
  ],
  motion: [
    { kind: 'motion', id: 'toast-enter.desktop', name: 'toast-enter', viewport: 'desktop', file: 'screens/motion/toast-enter.desktop.trace.json', how: 'trace', duration_ms: 400, easing: 'ease' },
    { kind: 'motion', id: 'toast-exit.desktop', name: 'toast-exit', viewport: 'desktop', file: 'screens/motion/toast-exit.desktop.frames/frames.json', how: 'frames', duration_ms: 200, easing: 'ease-in' },
  ],
  probes: [
    { kind: 'probe', id: 'toast-stack.desktop', name: 'toast-stack', viewport: 'desktop', file: 'screens/probes/toast-stack.desktop.json' },
  ],
  coverage: { captured: 6, na: 0, blocked: 0, planned: [] },
};

// A run with every input the imports read, written as formats.md and the stage references
// describe them.
function fixture({ builtBy, soul = true } = {}) {
  const run = makeRun(targetYaml({ builtBy }));
  for (const s of MANIFEST.shots) put(run, s.file, 'png bytes');
  put(run, 'screens/motion/toast-enter.desktop.trace.json', { how: 'trace', duration_ms: 400 });
  put(run, 'screens/motion/toast-exit.desktop.frames/frames.json', [{ file: '0001.png', t_ms: 0 }]);
  put(run, 'screens/probes/toast-stack.desktop.json', { count: 3 });
  put(run, 'screens/manifest.json', MANIFEST);
  put(run, 'screens/copy.json', { strings: [
    { key: 'home.render-a-toast', text: 'Render a toast', role: 'button', seen_in: ['home.default.desktop'] },
    { key: 'home.long', text: 'L'.repeat(130), role: 'paragraph', seen_in: ['home.default.desktop'] },
  ] });
  put(run, 'taste/measure/digest.json', { color: { fill: [] } });
  put(run, 'taste/tokens.json', {
    color: { ground: { value: '#fcfcfc', role: 'page background', how: 'measured', evidence: 'taste/measure/digest.json#color.fill' } },
    motion: { enter: { value: { duration: '400ms', easing: 'ease' }, role: 'toast enter', how: 'read-from-code', evidence: '…' } },
    radius: {}, space: {},
  });
  put(run, 'api/endpoints.json', { endpoints: [
    { method: 'GET', path: '/api/toasts/:id', statuses: [200] },
    { method: 'post', path: '/api/toasts', statuses: [201] },
  ] });
  put(run, 'raw/rea/evidence.json', { evidence_id: 'ev-123', normalized_result: { ledger: { obligations: [
    { id: 'auth-token-refresh', title: 'Refresh the token before it expires' },
    { title: 'Settings screen renders its sections', category: 'screen', priority: 'P0' },
  ] } } });
  if (soul) {
    put(run, 'intent/soul.md', SOUL);
    put(run, 'intent/intent-map.json', { ruled_by: 'claude', items: [
      { id: 'token-color-ground', kind: 'token', subject: 'color.ground', class: 'human-signal', soul: 'soul-one-ink', rows: [] },
      { id: 'pattern-stack', kind: 'component', subject: 'toast stack', class: 'human-signal', soul: 'soul-stack', rows: ['scr-home-desktop'] },
    ] });
  }
  put(run, 'idealize.json', { budget: { max_changed_share: 0.15 }, changes: [
    { id: 'ideal-quiet-copy', title: 'Shorter help text', cites: [{ type: 'slop', ref: 'x' }], rows: ['copy-home-long'], status: 'planned' },
    { id: 'ideal-other', title: 'Something else', cites: [], rows: ['scr-home-phone'], status: 'planned' },
  ] });
  put(run, 'seams.md', '# Seams\n\n## Seams\n| id | intent | layer | where | status |\n|---|---|---|---|---|\n| brand | our name | copy | copy/catalog.json | planned |\n| legacy | old | copy | x | planned |\n\n## Restraint: what the divergence must keep\n- Smallest text 13 px.\n');
  put(run, 'clone-screens/shots/home.menu-open.desktop.png', 'png bytes');
  return run;
}

const IMPORTS = ['manifest', 'motion', 'probes', 'copy', 'tokens', 'api'];

async function importAll(run) {
  const out = [];
  for (const src of IMPORTS) out.push(await Y(run, 'import', '--from', src));
  out.push(await Y(run, 'import', '--from', 'rea', path.join(run, 'raw/rea/evidence.json')));
  return out;
}

const row = (id, kind, over = {}) => ({
  id, kind, title: id, priority: 'P1',
  source: { evidence: [{ type: 'shot', ref: 'screens/shots/home.default.desktop.png' }], measured: {}, how: 'measured' },
  ...over,
});

describe('ledger', { concurrency: true }, () => {
  test('parseEvidence keeps a URL whole and splits its note', () => {
    assert.deepEqual(parseEvidence('code:https://github.com/o/r/blob/main/a.css#L12: transition: 400ms'),
      { type: 'code', ref: 'https://github.com/o/r/blob/main/a.css#L12', note: 'transition: 400ms' });
    assert.deepEqual(parseEvidence('code:https://example.com:8443/x'), { type: 'code', ref: 'https://example.com:8443/x' });
    assert.deepEqual(parseEvidence('doc:idealize.json:ideal-x'), { type: 'doc', ref: 'idealize.json', note: 'ideal-x' });
    assert.deepEqual(parseEvidence('shot:screens/a.png'), { type: 'shot', ref: 'screens/a.png' });
  });

  test('add by flags, with URL evidence and a note, and by JSON from stdin and a file', async () => {
    const run = fixture();
    let r = await Y(run, 'add', '--kind', 'interaction', '--id', 'int-escape-closes-menu', '--title', 'Escape closes the menu',
      '--screen', 'home', '--priority', 'P0',
      '--evidence', 'shot:screens/shots/home.menu-open.desktop.png#top',
      '--evidence', 'code:https://github.com/org/repo/blob/main/src/menu.ts#L40: onKeyDown: Escape closes',
      '--measured', 'closes=true', '--measured', 'delay_ms=0', '--measured', 'key=Escape',
      '--how', 'read-from-code', '--note', 'checked by hand');
    assert.equal(r.code, 0, r.stderr);
    const a = rowOf(run, 'int-escape-closes-menu');
    assert.deepEqual(a.source.evidence[1], { type: 'code', ref: 'https://github.com/org/repo/blob/main/src/menu.ts#L40', note: 'onKeyDown: Escape closes' });
    assert.deepEqual(a.source.measured, { closes: true, delay_ms: 0, key: 'Escape' });
    assert.deepEqual(a.check, { type: 'behavior', ref: null });
    assert.equal(a.status, 'not-started');
    assert.deepEqual(a.clone, { evidence: [], measured: {}, result: null });
    assert.match(a.notes, /^\d{4}-\d\d-\d\d checked by hand$/);

    r = await Yin(run, JSON.stringify([
      { id: 'sound-none-on-toast', kind: 'sound', title: 'No sound when a toast appears', how: 'by-eye', evidence: ['doc:screens/copy.json'] },
      { id: 'data-new-account-empty', kind: 'data', title: 'A new account has no toasts', source: { evidence: [{ type: 'probe', ref: 'screens/probes/toast-stack.desktop.json' }], how: 'measured' }, check: 'probe:toast-stack.desktop', priority: 'P0' },
    ]), 'add', '--from-json', '-');
    assert.equal(r.code, 0, r.stderr);
    const s = rowOf(run, 'sound-none-on-toast');
    assert.equal(s.priority, 'P1');
    assert.equal(s.source.how, 'by-eye');
    assert.deepEqual(s.check, { type: 'manual', ref: null });
    assert.deepEqual(rowOf(run, 'data-new-account-empty').check, { type: 'probe', ref: 'toast-stack.desktop' });

    put(run, 'rows.json', [row('el-cta', 'element', { status: 'built' })]);
    r = await Y(run, 'add', '--from-json', path.join(run, 'rows.json'));
    assert.equal(r.code, 0, r.stderr);
    // Sorted by kind in the ledger.md order, then id.
    assert.deepEqual(readLedger(run).rows.map((x) => x.id), ['el-cta', 'int-escape-closes-menu', 'sound-none-on-toast', 'data-new-account-empty']);
  });

  test('add rejects each bad row and writes nothing', async () => {
    const run = fixture();
    assert.equal((await Yin(run, JSON.stringify([row('el-x', 'element')]), 'add', '--from-json', '-')).code, 0);
    const before = fs.readFileSync(path.join(run, 'parity-ledger.json'), 'utf8');
    const bad = [
      [row('el-x', 'element'), /el-x: duplicate id/],
      [row('El_Y', 'element'), /El_Y: id "El_Y" is not kebab-case/],
      [row('scr-wrong-prefix', 'element'), /scr-wrong-prefix: id "scr-wrong-prefix" must start with el-/],
      [row('el-no-how', 'element', { source: { evidence: [{ type: 'shot', ref: 'screens/shots/home.default.desktop.png' }] } }), /el-no-how: source.how "" is not one of/],
      [row('el-no-evidence', 'element', { source: { evidence: [], how: 'measured' } }), /el-no-evidence: no source evidence/],
      [row('el-missing-file', 'element', { source: { evidence: [{ type: 'shot', ref: 'screens/shots/nope.png' }], how: 'measured' } }), /el-missing-file: source evidence screens\/shots\/nope.png does not exist/],
      [row('el-http', 'element', { source: { evidence: [{ type: 'code', ref: 'http://example.com/a.css' }], how: 'measured' } }), /el-http: source evidence http:\/\/example.com\/a.css is a URL but not https/],
      [row('el-outside', 'element', { source: { evidence: [{ type: 'doc', ref: '../target.yaml' }], how: 'measured' } }), /el-outside: source evidence ..\/target.yaml is outside the run/],
      [row('widget-x', 'widget'), /widget-x: kind "widget" is not one of/],
      [row('el-bad-check', 'element', { check: { type: 'vibes', ref: null } }), /el-bad-check: check.type "vibes" is not one of/],
      [row('el-bad-ev', 'element', { source: { evidence: [{ type: 'screenshot', ref: 'screens/shots/home.default.desktop.png' }], how: 'measured' } }), /el-bad-ev: source.evidence\[0\] type "screenshot" is not one of/],
      [row('el-pixel-no-ref', 'element', { check: { type: 'pixel' } }), /el-pixel-no-ref: a pixel check needs a ref/],
      [row('el-sneaky', 'element', { status: 'matched' }), /el-sneaky: status matched cannot be added/],
      [row('el-fake-soul', 'element', { protected: true, soul: 'soul-made-up' }), /el-fake-soul: protected for soul-made-up, which is not a decision/],
    ];
    const r = await Yin(run, JSON.stringify(bad.map((b) => b[0])), 'add', '--from-json', '-');
    assert.equal(r.code, 1);
    for (const [, re] of bad) assert.match(r.stderr, re);
    assert.equal(fs.readFileSync(path.join(run, 'parity-ledger.json'), 'utf8'), before);

    // One good row alongside a bad one: still nothing written.
    let r2 = await Yin(run, JSON.stringify([row('el-good', 'element'), row('el-x', 'element')]), 'add', '--from-json', '-');
    assert.equal(r2.code, 1);
    assert.equal(rowOf(run, 'el-good'), undefined);
    // A fragment is ignored for the existence check.
    r2 = await Y(run, 'add', '--kind', 'element', '--id', 'el-frag', '--title', 't', '--how', 'measured', '--evidence', 'digest:taste/measure/digest.json#color.fill');
    assert.equal(r2.code, 0, r2.stderr);
    r2 = await Y(run, 'add', '--kind', 'element', '--id', 'el-z', '--title', 't', '--evidence', 'shot:screens/shots/home.default.desktop.png');
    assert.equal(r2.code, 2);
    assert.match(r2.stderr, /missing --how/);
    r2 = await Y(run, 'add', '--kind', 'element', '--id', 'el-z', '--title', 't', '--how', 'measured');
    assert.equal(r2.code, 2);
    assert.match(r2.stderr, /missing --evidence/);
  });

  test('every import, twice: the second changes nothing and a status set between survives', async () => {
    const run = fixture();
    const first = await importAll(run);
    for (const r of first) assert.equal(r.code, 0, r.stderr);
    assert.match(first[0].stdout, /manifest: 3 added, 0 refreshed, 0 left alone/);
    const l = readLedger(run);
    assert.equal(l.version, 1);
    assert.equal(l.target, 'demo');
    const ids = l.rows.map((x) => x.id);
    assert.deepEqual(ids, [
      'scr-home-desktop', 'scr-home-phone', 'scr-rea-settings-screen-renders-its-sections',
      'state-home-menu-open-desktop',
      'motion-toast-enter-desktop', 'motion-toast-exit-desktop',
      'copy-home-long', 'copy-home-render-a-toast',
      'data-toast-stack-desktop',
      'backend-get-api-toasts-id', 'backend-post-api-toasts', 'backend-rea-auth-token-refresh',
      'token-color-ground', 'token-motion-enter',
    ]);
    const by = Object.fromEntries(l.rows.map((x) => [x.id, x]));
    assert.equal(by['scr-home-desktop'].priority, 'P0');
    assert.equal(by['scr-home-phone'].priority, 'P1');
    assert.deepEqual(by['scr-home-desktop'].check, { type: 'pixel', ref: 'home.default.desktop' });
    assert.deepEqual(by['state-home-menu-open-desktop'].check, { type: 'pixel', ref: 'home.menu-open.desktop' });
    assert.equal(by['state-home-menu-open-desktop'].kind, 'state');
    assert.deepEqual(by['motion-toast-enter-desktop'].source.evidence, [{ type: 'trace', ref: 'screens/motion/toast-enter.desktop.trace.json' }]);
    assert.deepEqual(by['motion-toast-enter-desktop'].source.measured, { duration_ms: 400, easing: 'ease' });
    assert.deepEqual(by['motion-toast-enter-desktop'].check, { type: 'timing', ref: 'toast-enter.desktop' });
    assert.equal(by['motion-toast-exit-desktop'].source.evidence[0].type, 'clip');
    assert.equal(by['motion-toast-exit-desktop'].priority, 'P0');
    assert.deepEqual(by['data-toast-stack-desktop'].check, { type: 'probe', ref: 'toast-stack.desktop' });
    assert.deepEqual(by['copy-home-render-a-toast'].check, { type: 'string', ref: 'home.render-a-toast' });
    assert.equal(by['copy-home-render-a-toast'].source.measured.text, 'Render a toast');
    assert.equal(by['copy-home-render-a-toast'].priority, 'P1');
    assert.equal(by['copy-home-long'].priority, 'P2');
    assert.deepEqual(by['token-color-ground'].source.evidence, [{ type: 'digest', ref: 'taste/measure/digest.json#color.fill' }]);
    assert.deepEqual(by['token-color-ground'].check, { type: 'value', ref: 'color.ground' });
    assert.deepEqual(by['token-motion-enter'].source.evidence, [{ type: 'digest', ref: 'taste/tokens.json' }]);
    assert.equal(by['token-motion-enter'].source.how, 'read-from-code');
    assert.deepEqual(by['token-motion-enter'].source.measured, { value: { duration: '400ms', easing: 'ease' } });
    assert.deepEqual(by['backend-post-api-toasts'].source.evidence, [{ type: 'net', ref: 'api/endpoints.json' }]);
    assert.equal(by['backend-post-api-toasts'].check.type, 'behavior');
    assert.deepEqual(by['backend-rea-auth-token-refresh'].source, {
      evidence: [{ type: 'rea', ref: 'raw/rea/evidence.json', note: 'ev-123' }], measured: {}, how: 'read-from-code',
    });
    assert.equal(by['scr-rea-settings-screen-renders-its-sections'].kind, 'screen');
    assert.equal(by['scr-rea-settings-screen-renders-its-sections'].priority, 'P0');

    let r = await Y(run, 'set', 'scr-home-desktop', '--status', 'built', '--note', 'first pass of the home screen');
    assert.equal(r.code, 0, r.stderr);
    r = await Y(run, 'set', 'backend-post-api-toasts', '--status', 'built');
    assert.equal(r.code, 0, r.stderr);
    const between = fs.readFileSync(path.join(run, 'parity-ledger.json'), 'utf8');
    const versions = () => fs.readdirSync(path.join(run, '.history')).length;
    const versionsBefore = versions();
    const second = await importAll(run);
    for (const r2 of second) {
      assert.equal(r2.code, 0, r2.stderr);
      assert.match(r2.stdout, /: 0 added, 0 refreshed, \d+ left alone/);
    }
    assert.equal(fs.readFileSync(path.join(run, 'parity-ledger.json'), 'utf8'), between);
    assert.equal(versions(), versionsBefore, 'no rewrite happened');

    // Changed source values are refreshed; status, notes and priority stay.
    const m = JSON.parse(JSON.stringify(MANIFEST));
    m.shots[0].width = 1280;
    put(run, 'screens/manifest.json', m);
    r = await Y(run, 'import', '--from', 'manifest');
    assert.match(r.stdout, /0 added, 1 refreshed, 2 left alone/);
    const after = rowOf(run, 'scr-home-desktop');
    assert.equal(after.source.measured.width, 1280);
    assert.equal(after.status, 'built');
    assert.match(after.notes, /first pass of the home screen/);
  });

  test('import --from rea names the keys it saw when there is no obligations array', async () => {
    const run = fixture();
    // The run reached through a symlink, the file through its real path: still inside the run.
    const link = path.join(fs.mkdtempSync(path.join(path.dirname(run), 'yoink-link-')), 'run');
    fs.symlinkSync(run, link);
    const ok = await yoinkAsync(['ledger', 'import', '--from', 'rea', 'raw/rea/evidence.json', '--run', link], { cwd: run });
    assert.equal(ok.code, 0, ok.stderr);
    assert.match(ok.stdout, /rea: 2 added/);
    put(run, 'raw/rea/other.json', { evidence_id: 'x', normalized_result: { summary: 'nothing' } });
    const r = await Y(run, 'import', '--from', 'rea', path.join(run, 'raw/rea/other.json'));
    assert.equal(r.code, 1);
    assert.match(r.stderr, /top-level keys seen: evidence_id, normalized_result, normalized_result.summary/);
  });

  test('import --from soul protects the named rows, and fails on a decision with none', async () => {
    const run = fixture();
    for (const src of ['manifest', 'motion', 'tokens']) assert.equal((await Y(run, 'import', '--from', src)).code, 0);
    let r = await Y(run, 'import', '--from', 'soul');
    assert.equal(r.code, 1);
    assert.match(r.stdout, /error: soul-still has no protected row/);
    const l = readLedger(run);
    const prot = l.rows.filter((x) => x.protected).map((x) => [x.id, x.soul, x.priority]);
    assert.deepEqual(prot, [
      ['scr-home-desktop', 'soul-stack', 'P0'],
      ['motion-toast-enter-desktop', 'soul-stack', 'P0'],
      ['token-color-ground', 'soul-one-ink', 'P0'],
    ]);

    r = await Y(run, 'add', '--kind', 'motion', '--id', 'motion-nothing-on-load', '--title', 'Nothing animates on load',
      '--how', 'measured', '--evidence', 'shot:screens/shots/home.default.desktop.png', '--check', 'manual');
    assert.equal(r.code, 0, r.stderr);
    r = await Y(run, 'protect', 'motion-nothing-on-load', '--soul', 'soul-made-up');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /soul-made-up is not a decision in intent\/soul.md/);
    r = await Y(run, 'protect', 'motion-nothing-on-load', '--soul', 'soul-still');
    assert.equal(r.code, 0, r.stderr);
    r = await Y(run, 'import', '--from', 'soul');
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /0 rows newly protected, 3 already protected/);

    r = await Y(run, 'list', '--protected', '--json');
    assert.deepEqual(JSON.parse(r.stdout).map((x) => x.id), ['scr-home-desktop', 'motion-nothing-on-load', 'motion-toast-enter-desktop', 'token-color-ground']);
    r = await Y(run, 'list', '--protected', '--kind', 'motion');
    assert.match(r.stdout, /motion-nothing-on-load +P0 +not-started +manual +\[soul-still\] Nothing animates on load/);
    assert.match(r.stdout, /^2 rows$/m);
    r = await Y(run, 'list', '--status', 'built');
    assert.equal(r.stdout, 'no rows\n');
  });

  test('set refuses hand-matching a machine row and pointing at sync', async () => {
    const run = fixture();
    await Y(run, 'import', '--from', 'manifest');
    const r = await Y(run, 'set', 'scr-home-desktop', '--status', 'matched', '--evidence', 'shot:clone-screens/shots/home.menu-open.desktop.png', '--judge', 'gpt-5');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /pixel check: it is matched only by a passing compare result\. Run Y compare, then Y ledger sync/);
    assert.equal(rowOf(run, 'scr-home-desktop').status, 'not-started');
  });

  test('set matched on a judged row: needs clone evidence, a judge of another family, and built_by', async () => {
    const run = fixture();
    const add = (r) => Yin(r, JSON.stringify([row('int-escape-closes', 'interaction', { source: { evidence: [{ type: 'shot', ref: 'screens/shots/home.menu-open.desktop.png' }], how: 'measured' } })]), 'add', '--from-json', '-');
    assert.equal((await add(run)).code, 0);
    const base = ['set', 'int-escape-closes', '--status', 'matched'];
    const clone = ['--evidence', 'shot:clone-screens/shots/home.menu-open.desktop.png'];
    const source = ['--evidence', 'shot:screens/shots/home.menu-open.desktop.png'];

    let r = await Y(run, ...base, ...source, ...clone);
    assert.equal(r.code, 1);
    assert.match(r.stderr, /give --judge/);
    r = await Y(run, ...base, ...source, ...clone, '--judge', 'claude-sonnet-4-5');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /judge claude-sonnet-4-5 \(anthropic\) is not from a different family than the builder claude-opus-4-1 \(anthropic\)/);
    r = await Y(run, ...base, ...source, '--judge', 'gpt-5');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /at least one --evidence from the clone/);
    r = await Y(run, ...base, ...source, '--evidence', 'shot:clone-screens/shots/gone.png', '--judge', 'gpt-5');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /does not exist in the run/);
    r = await Y(run, ...base, '--evidence', 'shot:clone-screens/shots', '--judge', 'gpt-5');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /not a file/);
    r = await Y(run, ...base, '--evidence', 'doc:https://example.org', '--judge', 'gpt-5');
    assert.equal(r.code, 1, 'a link alone provides no file showing the clone');
    assert.equal(rowOf(run, 'int-escape-closes').status, 'not-started');

    r = await Y(run, ...base, ...source, ...clone, '--judge', 'gpt-5', '--json');
    assert.equal(r.code, 0, r.stderr);
    const m = rowOf(run, 'int-escape-closes');
    assert.equal(m.status, 'matched');
    assert.equal(m.judge.model, 'gpt-5');
    assert.deepEqual(m.clone.evidence, [{ type: 'shot', ref: 'clone-screens/shots/home.menu-open.desktop.png' }]);
    assert.equal(m.source.evidence.length, 1);

    put(run, 'target.yaml', targetYaml({ builtBy: 'gpt-5' }));
    const tampered = readLedger(run);
    tampered.rows[0].clone.evidence[0].ref = 'clone-screens/shots';
    put(run, 'parity-ledger.json', tampered);
    r = await Y(run, 'verify');
    assert.equal(r.code, 1);
    assert.match(r.stdout, /judge gpt-5 .*different family/);
    assert.match(r.stdout, /clone evidence .*not a file/);

    const unset = fixture({ builtBy: null });
    assert.equal((await add(unset)).code, 0);
    r = await Y(unset, ...base, ...clone, '--judge', 'gpt-5');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /clone.built_by is not set/);
  });

  test('new source evidence invalidates only affected matches, even when replaying a passing report', async () => {
    const run = fixture({ soul: false });
    const copy = (text, second = true) => put(run, 'screens/copy.json', { strings: [
      { key: 'home.action', text, seen_in: ['home.default.desktop'] },
      ...(second ? [{ key: 'home.extra', text: 'Help', seen_in: ['home.default.desktop'] }] : []),
    ] });
    const tokens = (ink, second = true) => ({ color: {
      ink: { value: ink }, ...(second ? { paper: { value: '#eee' } } : {}), accent: { value: '#369' },
    } });
    const clone = (text, ink) => {
      put(run, 'clone/copy/catalog.json', { 'home.action': text, 'home.extra': 'Help' });
      put(run, 'clone-screens/text/home.default.desktop.json', [text, 'Help']);
      put(run, 'clone/tokens/tokens.json', tokens(ink));
      put(run, 'clone/src/page.css', 'body{color:var(--color-ink);background:var(--color-paper)}a{color:var(--color-accent)}');
    };
    const compare = () => yoinkAsync(['compare', '--run', run]);
    const sync = async (...args) => {
      const r = await Y(run, 'sync', ...args);
      assert.equal(r.code, 0, r.stderr);
    };
    const matched = () => readLedger(run).rows.filter((r) => r.status === 'matched').map((r) => r.id);
    const load = async () => {
      for (const source of ['copy', 'tokens']) assert.equal((await Y(run, 'import', '--from', source)).code, 0);
    };
    put(run, 'screens/manifest.json', { shots: [], motion: [], probes: [] });
    copy('Start');
    put(run, 'taste/tokens.json', tokens('#000'));
    clone('Start', '#000');
    await load();
    put(run, 'intent/soul.md', '## 1. Text ink        soul-ink\n- Protect: token-color-ink\n');
    assert.equal((await Y(run, 'protect', 'token-color-ink', '--soul', 'soul-ink')).code, 0);
    assert.equal((await Y(run, 'set', 'token-color-ink', '--note', 'Keep this note')).code, 0);
    assert.equal((await compare()).code, 0);
    await sync();
    assert.equal(matched().length, 5);
    assert.equal((await Y(run, 'verify')).code, 0);

    copy('Continue', false);
    put(run, 'taste/tokens.json', tokens('#fff', false));
    const stale = await Y(run, 'verify');
    assert.equal(stale.code, 1, 'verify detects stale proof even before re-import');
    for (const id of ['copy-home-action', 'copy-home-extra', 'token-color-ink', 'token-color-paper']) assert.match(stale.stdout, new RegExp(id));
    assert.equal(JSON.parse((await Y(run, 'score', '--json')).stdout).matched, 1, 'do not credit stale matches before import');
    await load();
    assert.deepEqual(matched(), ['token-color-accent']);
    assert.equal(rowOf(run, 'copy-home-action').title, '"Continue"');
    assert.match(rowOf(run, 'token-color-ink').notes, /Keep this note/);
    assert.equal(rowOf(run, 'token-color-ink').protected, true);
    assert.match(rowOf(run, 'copy-home-extra').notes, /removed|missing/);
    const once = readLedger(run);
    await load();
    assert.deepEqual(readLedger(run), once);
    await sync('--round', '1');
    assert.deepEqual(matched(), ['token-color-accent']);
    const score = JSON.parse((await Y(run, 'score', '--json')).stdout);
    assert.equal(score.protected.matched, 0);
    assert.equal(score.matched, 1);
    assert.equal((await compare()).code, 1);
    await sync();
    assert.deepEqual(matched(), ['token-color-accent']);

    clone('Continue', '#fff');
    await sync('--round', '1');
    assert.deepEqual(matched(), ['token-color-accent'], 'the old pass belongs to a different source');
    assert.equal((await compare()).code, 0);
    await sync();
    assert.deepEqual(matched(), ['copy-home-action', 'token-color-accent', 'token-color-ink']);
    assert.equal((await Y(run, 'verify')).code, 0);
  });

  test('replacing a probe at the same path invalidates a pass, including an older round', async () => {
    const run = fixture({ soul: false });
    const probe = MANIFEST.probes[0];
    const file = 'clone-screens/probes/toast-stack.desktop.json';
    put(run, 'clone-screens/manifest.json', { probes: [{ ...probe, file }] });
    put(run, file, { count: 3 });
    assert.equal((await Y(run, 'import', '--from', 'probes')).code, 0);
    assert.equal((await yoinkAsync(['compare', '--only', probe.id, '--run', run])).code, 0);
    assert.equal((await Y(run, 'sync')).code, 0);
    assert.equal(readLedger(run).rows[0].status, 'matched');
    put(run, probe.file, { count: 4 });
    assert.equal((await Y(run, 'verify')).code, 1);
    assert.equal((await Y(run, 'sync', '--round', '1')).code, 0);
    assert.equal(readLedger(run).rows[0].status, 'built');
  });

  test('set improved needs a change naming the row; refused on a protected row', async () => {
    const run = fixture();
    await Y(run, 'import', '--from', 'copy');
    await Y(run, 'import', '--from', 'manifest');
    let r = await Y(run, 'set', 'copy-home-long', '--status', 'improved');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /improved needs --change/);
    r = await Y(run, 'set', 'copy-home-long', '--status', 'improved', '--change', 'ideal-other');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /change ideal-other does not name this row/);
    r = await Y(run, 'set', 'copy-home-long', '--status', 'improved', '--change', 'ideal-gone');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /change ideal-gone is not in idealize.json/);
    r = await Y(run, 'set', 'copy-home-long', '--status', 'improved', '--change', 'ideal-quiet-copy');
    assert.equal(r.code, 0, r.stderr);
    assert.equal(rowOf(run, 'copy-home-long').change, 'ideal-quiet-copy');

    assert.equal((await Y(run, 'protect', 'scr-home-phone', '--soul', 'soul-stack')).code, 0);
    r = await Y(run, 'set', 'scr-home-phone', '--status', 'improved', '--change', 'ideal-other');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /is protected \(soul-stack\): the idealization plan can never change it/);
    // Protecting a row that is already improved is refused too.
    r = await Y(run, 'protect', 'copy-home-long', '--soul', 'soul-stack');
    assert.equal(r.code, 1);
  });

  test('set diverged needs a seam in both target.yaml intent and seams.md; protected needs the user\'s words', async () => {
    const run = fixture();
    await Y(run, 'import', '--from', 'copy');
    let r = await Y(run, 'set', 'copy-home-render-a-toast', '--status', 'diverged', '--seam', 'ai');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /seam ai is not in the seams table of seams.md/);
    assert.doesNotMatch(r.stderr, /not in target.yaml intent/);
    r = await Y(run, 'set', 'copy-home-render-a-toast', '--status', 'diverged', '--seam', 'legacy');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /seam legacy is not in target.yaml intent/);
    assert.doesNotMatch(r.stderr, /seams table/);
    r = await Y(run, 'set', 'copy-home-render-a-toast', '--status', 'diverged', '--seam', 'brand');
    assert.equal(r.code, 0, r.stderr);
    assert.equal(rowOf(run, 'copy-home-render-a-toast').seam, 'brand');

    assert.equal((await Y(run, 'protect', 'copy-home-long', '--soul', 'soul-one-ink')).code, 0);
    r = await Y(run, 'set', 'copy-home-long', '--status', 'diverged', '--seam', 'brand');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /needs --user-approved/);
    r = await Y(run, 'set', 'copy-home-long', '--status', 'diverged', '--seam', 'brand', '--user-approved', 'yes, rewrite that line in our voice');
    assert.equal(r.code, 0, r.stderr);
    const d = rowOf(run, 'copy-home-long');
    assert.equal(d.user_approved, 'yes, rewrite that line in our voice');
    assert.match(d.notes, /user approved diverging on seam brand: "yes, rewrite that line in our voice"/);
    // Flags that belong to another status are usage errors.
    r = await Y(run, 'set', 'copy-home-long', '--status', 'built', '--seam', 'brand');
    assert.equal(r.code, 2);
  });

  test('sync moves rows both ways, never touches improved or diverged rows, and refuses a loosened report', async () => {
    const run = fixture();
    for (const src of ['manifest', 'motion', 'probes', 'copy', 'tokens']) await Y(run, 'import', '--from', src);
    await Y(run, 'set', 'copy-home-long', '--status', 'improved', '--change', 'ideal-quiet-copy');
    put(run, 'parity/round-1/home.default.desktop.side.png', 'png');
    put(run, 'clone-screens/probes/toast-stack.desktop.json', { count: 2 });
    put(run, 'clone-screens/manifest.json', { side: 'clone', shots: [], motion: [], probes: [
      { kind: 'probe', id: 'toast-stack.desktop', name: 'toast-stack', viewport: 'desktop', file: 'clone-screens/probes/toast-stack.desktop.json' },
    ] });
    const sources = comparisonSources(run);
    const report = (n, results, extra = {}) => put(run, `parity/round-${n}/report.json`, {
      round: n, at: '2026-12-10T00:00:00Z', thresholds: { channel: 16, max_diff_pct: 1.0, loosened: false },
      results: results.map((r) => ({ ...r, source_sha256: sources.hash(r.type, r.id) })),
      missing: { clone: [], source: [] }, summary: {}, ...extra,
    });
    report(1, [
      { id: 'home.default.desktop', type: 'pixel', pass: true, diff_pct: 0.2, side: 'parity/round-1/home.default.desktop.side.png' },
      { id: 'toast-enter.desktop', type: 'timing', pass: true, duration_delta_ms: 0 },
      { id: 'toast-stack.desktop', type: 'probe', pass: false, diffs: [{ path: 'count', source: 3, clone: 2 }] },
      { id: 'home.render-a-toast', type: 'string', pass: true },
      { id: 'home.long', type: 'string', pass: false },
      { id: 'color.ground', type: 'value', pass: true },
    ]);
    let r = await Y(run, 'sync');
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /scr-home-desktop: not-started -> matched/);
    assert.match(r.stdout, /data-toast-stack-desktop: not-started -> built/);
    let l = Object.fromEntries(readLedger(run).rows.map((x) => [x.id, x]));
    assert.equal(l['scr-home-desktop'].status, 'matched');
    assert.deepEqual(l['scr-home-desktop'].clone.evidence, [{ type: 'shot', ref: 'parity/round-1/home.default.desktop.side.png' }]);
    assert.equal(l['scr-home-desktop'].clone.result.diff_pct, 0.2);
    assert.equal(l['motion-toast-enter-desktop'].status, 'matched');
    assert.deepEqual(l['motion-toast-enter-desktop'].clone.evidence, [{ type: 'doc', ref: 'parity/round-1/report.json#toast-enter.desktop' }]);
    assert.equal(l['data-toast-stack-desktop'].status, 'built');
    assert.deepEqual(l['data-toast-stack-desktop'].clone.evidence, [{ type: 'probe', ref: 'clone-screens/probes/toast-stack.desktop.json' }]);
    assert.deepEqual(l['copy-home-render-a-toast'].clone.evidence, [{ type: 'doc', ref: 'parity/round-1/report.json#home.render-a-toast' }]);
    assert.equal(l['token-color-ground'].status, 'matched');
    assert.equal(l['copy-home-long'].status, 'improved');
    assert.equal(l['copy-home-long'].clone.result, null);
    assert.equal(l['scr-home-phone'].status, 'not-started');

    report(2, [
      { id: 'home.default.desktop', type: 'pixel', pass: false, diff_pct: 4.1 },
      { id: 'toast-stack.desktop', type: 'probe', pass: true },
    ], { missing: { clone: ['toast-enter.desktop'], source: [] } });
    r = await Y(run, 'sync');
    assert.equal(r.code, 0, r.stderr);
    l = Object.fromEntries(readLedger(run).rows.map((x) => [x.id, x]));
    assert.equal(l['scr-home-desktop'].status, 'built');
    assert.match(l['scr-home-desktop'].notes, /regressed in round 2/);
    assert.equal(l['data-toast-stack-desktop'].status, 'matched');
    assert.equal(l['motion-toast-enter-desktop'].status, 'not-started');
    assert.equal(l['copy-home-render-a-toast'].status, 'matched', 'a row the round does not cover is left alone');

    report(3, [{ id: 'home.default.desktop', type: 'pixel', pass: true, diff_pct: 3 }],
      { thresholds: { channel: 16, max_diff_pct: 5, loosened: true } });
    r = await Y(run, 'sync');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /loosened/);
    assert.equal(rowOf(run, 'scr-home-desktop').status, 'built');
    r = await Y(run, 'sync', '--allow-loosened');
    assert.equal(r.code, 0, r.stderr);
    const s = rowOf(run, 'scr-home-desktop');
    assert.equal(s.status, 'matched');
    assert.match(s.notes, /round 3 was compared with loosened thresholds/);
    assert.doesNotMatch(rowOf(run, 'data-toast-stack-desktop').notes, /loosened/);
    // An earlier round by number.
    r = await Y(run, 'sync', '--round', '2');
    assert.equal(r.code, 0, r.stderr);
    assert.equal(rowOf(run, 'scr-home-desktop').status, 'built');
  });

  test('score on a hand-counted ledger; history does not grow on a repeat', async () => {
    const run = fixture({ soul: false });
    const shot = { evidence: [{ type: 'shot', ref: 'screens/shots/home.default.desktop.png' }], measured: {}, how: 'measured' };
    const clone = { evidence: [{ type: 'shot', ref: 'clone-screens/shots/home.menu-open.desktop.png' }], measured: {}, result: null };
    const mk = (id, kind, check, status, over = {}) => ({
      id, kind, title: id, screen: null, priority: 'P1', source: shot, check, status, protected: false, soul: null,
      clone: { evidence: [], measured: {}, result: null }, judge: null, seam: null, change: null, notes: '', ...over,
    });
    const rows = [
      mk('scr-a', 'screen', { type: 'pixel', ref: 'home.default.desktop' }, 'matched', { clone, protected: true, soul: 'soul-x', priority: 'P0' }),
      mk('scr-b', 'screen', { type: 'pixel', ref: 'b.default.desktop' }, 'built', { priority: 'P0' }),
      mk('state-c', 'state', { type: 'pixel', ref: 'c.open.desktop' }, 'not-started'),
      mk('motion-d', 'motion', { type: 'timing', ref: 'toast-enter.desktop' }, 'matched', { clone, priority: 'P0' }),
      mk('copy-e', 'copy', { type: 'string', ref: 'home.render-a-toast' }, 'matched', { clone }),
      mk('copy-f', 'copy', { type: 'string', ref: 'f' }, 'improved', { change: 'ideal-quiet-copy', priority: 'P2' }),
      mk('token-g', 'token', { type: 'value', ref: 'color.ground' }, 'matched', { clone }),
      mk('int-h', 'interaction', { type: 'behavior', ref: null }, 'diverged', { seam: 'brand' }),
      mk('data-i', 'data', { type: 'probe', ref: 'i.desktop' }, 'built', { protected: true, soul: 'soul-y', priority: 'P0' }),
      mk('backend-j', 'backend', { type: 'behavior', ref: null }, 'matched', { clone, judge: { model: 'gpt-5', at: '2026-12-10T00:00:00Z' } }),
    ];
    put(run, 'parity-ledger.json', { version: 1, target: 'demo', rows });
    // Legacy results are still usable when the ledger already carries the match and its evidence.
    const results = rows.filter((r) => r.status === 'matched' && !r.judge)
      .map(({ check }) => ({ type: check.type, id: check.ref, pass: true }));
    put(run, 'parity/round-4/report.json', { round: 4, results });

    const r = await Y(run, 'score', '--json');
    assert.equal(r.code, 0, r.stderr);
    const s = JSON.parse(r.stdout);
    const expected = {
      round: 4, rows: 10, matched: 5, built: 2, not_started: 1, improved: 1, diverged: 1,
      parity: 0.625, parity_hard: 0.5, done: 0.7, changed: 0.2, improved_share: 0.1,
      protected: { rows: 2, matched: 1, changed: 0, parity: 0.5 },
    };
    for (const [k, v] of Object.entries(expected)) assert.deepEqual(s[k], v, k);
    assert.deepEqual(s.by_kind.screen, { rows: 2, matched: 1, parity: 0.5 });
    assert.deepEqual(s.by_kind.copy, { rows: 2, matched: 1, parity: 1 }, 'the improved row leaves the denominator');
    assert.deepEqual(s.by_kind.interaction, { rows: 1, matched: 0, parity: null }, 'the diverged row leaves the denominator');
    assert.deepEqual(s.by_priority.P0, { rows: 4, matched: 2, parity: 0.5 });
    assert.deepEqual(s.top_misses.map((m) => m.id), ['data-i', 'scr-b', 'state-c']);
    assert.deepEqual(s.top_misses[0], { id: 'data-i', title: 'data-i', priority: 'P0', protected: true, status: 'built' });
    const file = JSON.parse(fs.readFileSync(path.join(run, 'parity/score.json'), 'utf8'));
    assert.deepEqual(Object.keys(file).slice(0, 2), ['round', 'at']);
    assert.deepEqual({ ...file, at: null }, { ...scoreLedger({ rows }), round: 4, at: null });

    const scoreBytes = fs.readFileSync(path.join(run, 'parity/score.json'), 'utf8');
    const human = await Y(run, 'score');
    assert.match(human.stdout, /parity 62\.5%: 5 of 8 unchanged rows matched/);
    assert.match(human.stdout, /hard rows 50\.0%: 3 of 6/);
    assert.match(human.stdout, /top misses:\n {2}P0 {2}protected {2}built +data-i/);
    assert.equal(fs.readFileSync(path.join(run, 'parity/score.json'), 'utf8'), scoreBytes, 'unchanged numbers keep the file');
    const history = () => fs.readFileSync(path.join(run, 'parity/history.jsonl'), 'utf8').trim().split('\n');
    assert.equal(history().length, 1);

    rows[2].status = 'built';
    put(run, 'parity-ledger.json', { version: 1, target: 'demo', rows });
    await Y(run, 'score');
    assert.equal(history().length, 2);
    put(run, 'parity/round-5/report.json', { round: 5, results });
    await Y(run, 'score');
    assert.equal(history().length, 3, 'a new round appends even with the same numbers');
    assert.equal(JSON.parse(history()[2]).round, 5);
  });

  test('render is stable; verify catches a stale render, a deleted evidence file and a failing matched row', async () => {
    const run = fixture({ soul: false });
    for (const src of ['manifest', 'copy']) await Y(run, 'import', '--from', src);
    // Every ledger write refreshes the markdown, so an import leaves it current.
    let r = await Y(run, 'verify');
    assert.equal(r.code, 0, r.stdout);
    fs.rmSync(path.join(run, 'parity-ledger.md'));
    r = await Y(run, 'verify');
    assert.equal(r.code, 1);
    assert.match(r.stdout, /parity-ledger.md is missing/);
    r = await Y(run, 'render');
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /wrote parity-ledger.md/);
    const md = fs.readFileSync(path.join(run, 'parity-ledger.md'), 'utf8');
    r = await Y(run, 'render');
    assert.match(r.stdout, /unchanged: parity-ledger.md/);
    assert.equal(fs.readFileSync(path.join(run, 'parity-ledger.md'), 'utf8'), md);
    assert.equal(renderLedger(readLedger(run)), md);
    assert.match(md, /^# Parity ledger: demo\n\nGenerated from `parity-ledger.json`/);
    assert.match(md, /\| `scr-home-desktop` \| home screen, desktop \| P0 \| not-started \| pixel `home.default.desktop` \| width 1440; height 900 \| \[shot: home.default.desktop.png\]\(screens\/shots\/home.default.desktop.png\) \|  \|/);
    r = await Y(run, 'verify');
    assert.equal(r.code, 0, r.stdout);

    await Y(run, 'set', 'copy-home-long', '--status', 'built');
    r = await Y(run, 'verify');
    assert.equal(r.code, 0, 'a set refreshes the markdown: ' + r.stdout);
    assert.match(fs.readFileSync(path.join(run, 'parity-ledger.md'), 'utf8'), /`copy-home-long`[^\n]*\| built \|/);
    // Edited by hand, it is stale, and verify says so.
    fs.appendFileSync(path.join(run, 'parity-ledger.md'), 'a line someone typed\n');
    r = await Y(run, 'verify');
    assert.equal(r.code, 1);
    assert.equal(r.stdout, '(ledger): parity-ledger.md is stale: run Y ledger render\n');
    await Y(run, 'render');

    fs.rmSync(path.join(run, 'screens/shots/home.default.phone.png'));
    put(run, 'parity/round-1/home.default.desktop.side.png', 'png');
    put(run, 'parity/round-1/report.json', { round: 1, results: [{
      id: 'home.default.desktop', type: 'pixel', pass: true, side: 'parity/round-1/home.default.desktop.side.png',
      source_sha256: comparisonSources(run).hash('pixel', 'home.default.desktop'),
    }] });
    await Y(run, 'sync');
    await Y(run, 'render');
    put(run, 'parity/round-2/report.json', { round: 2, results: [{ id: 'home.default.desktop', type: 'pixel', pass: false }] });
    r = await Y(run, 'verify');
    assert.equal(r.code, 1);
    assert.match(r.stdout, /^scr-home-phone: source evidence screens\/shots\/home.default.phone.png does not exist in the run$/m);
    assert.match(r.stdout, /^scr-home-desktop: matched, but round 2 fails home.default.desktop$/m);
    assert.equal(r.stdout.trim().split('\n').length, 2);
    r = await Y(run, 'verify', '--json');
    assert.equal(JSON.parse(r.stdout).ok, false);
  });

  test('verify checks improved and diverged citations and soul coverage', async () => {
    const run = fixture();
    await Y(run, 'import', '--from', 'copy');
    await Y(run, 'set', 'copy-home-long', '--status', 'improved', '--change', 'ideal-quiet-copy');
    await Y(run, 'set', 'copy-home-render-a-toast', '--status', 'diverged', '--seam', 'brand');
    await Y(run, 'render');
    put(run, 'idealize.json', { changes: [{ id: 'ideal-quiet-copy', rows: [] }] });
    put(run, 'seams.md', '## Seams\n| id | intent |\n|---|---|\n| other | x |\n');
    const r = await Y(run, 'verify');
    assert.equal(r.code, 1);
    assert.match(r.stdout, /^copy-home-long: improved by change ideal-quiet-copy, which no longer names this row$/m);
    assert.match(r.stdout, /^copy-home-render-a-toast: diverged on seam brand, which is not in the seams table of seams.md$/m);
    for (const s of ['soul-stack', 'soul-one-ink', 'soul-still']) assert.match(r.stdout, new RegExp(`^${s}: soul decision with no protected row$`, 'm'));
  });

  test('usage errors exit 2', async () => {
    const run = fixture();
    assert.equal((await Y(run)).code, 2);
    assert.equal((await Y(run, 'frobnicate')).code, 2);
    assert.equal((await Y(run, 'import', '--from', 'nowhere')).code, 2);
    assert.equal((await Y(run, 'set', 'x', '--status', 'perfect')).code, 2);
    assert.equal((await Y(run, 'list', '--kind', 'widget')).code, 2);
    const r = await Y(run, 'set', 'scr-nope', '--status', 'built');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /no row "scr-nope"/);
  });
});
