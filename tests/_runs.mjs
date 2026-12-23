// Builds a run that passes the gate, stage by stage, in-process and without a browser, from the
// hand-written texts in tests/fixtures/run/. The gate's tests break one thing in a copy of it.
import fs from 'node:fs';
import path from 'node:path';
import { STAGES, reportPath } from '../scripts/lib/stages.mjs';
import { encodePng } from '../scripts/lib/png.mjs';
import { appendJsonl, readJson } from '../scripts/lib/fsx.mjs';
import { renderVoice } from '../scripts/commands/voice.mjs';
import { buildCanvas } from '../scripts/commands/canvas.mjs';
import { buildManifest } from '../scripts/commands/manifest.mjs';
import { completeRow, renderLedger, scoreLedger, sortRows } from '../scripts/commands/ledger.mjs';
import { renderIdealize } from '../scripts/commands/idealize.mjs';
import { tmpDir, ROOT } from './_helpers.mjs';

export const FIX = path.join(ROOT, 'tests', 'fixtures', 'run');
export const STAMP = '0.1.0 abcdef1 2026-12-10';
export const BUILDER = 'claude-opus-5-5';
export const JUDGE = 'gpt-5.5';

const fx = (name) => fs.readFileSync(path.join(FIX, name), 'utf8');
const put = (dir, rel, text) => {
  const p = path.join(dir, ...rel.split('/'));
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
  return p;
};
const putJson = (dir, rel, v) => put(dir, rel, JSON.stringify(v, null, 2) + '\n');
export const readRunJson = (dir, rel) => JSON.parse(fs.readFileSync(path.join(dir, rel), 'utf8'));
export const editJson = (dir, rel, fn) => {
  const v = readRunJson(dir, rel);
  const out = fn(v) ?? v;
  putJson(dir, rel, out);
  return out;
};
export const editText = (dir, rel, fn) => put(dir, rel, fn(fs.readFileSync(path.join(dir, rel), 'utf8')));

export const TARGET = (url = 'http://127.0.0.1:9/') => [
  'name: Fixture', 'slug: fixture', 'kind: web', 'urls:', `  - ${url}`,
  'accounts:', '  - id: none', '    kind: none', '    note: logged out',
  'safety:', '  mutations: deny', '  network: observe',
  'viewports:', '  - id: desktop', '    width: 1440', '    height: 900', '    dpr: 1',
  'intent: []',
  'clone:', '  path: clone', '  stack: web', '  url: http://127.0.0.1:4173', '  start: node serve.mjs', `  built_by: ${BUILDER}`,
  'idealize:', '  max_changed_share: 0.15',
  'use: private', '',
].join('\n');

export const INSTRUMENTS = [
  { name: 'chrome', available: true, path: '/x/chrome', version: '1', note: '' },
  { name: 'node', available: true, path: '/x/node', version: '22', note: '' },
  { name: 'rea', available: false, path: null, version: null, note: 'not installed' },
];

const USED = {
  chrome: ['yes', 'measured and drove the fixture page in a headless profile'],
  node: ['yes', 'ran every Y command of this stage'],
};

export function reportText(s, { stamp = STAMP, instruments = INSTRUMENTS, extraRows = [] } = {}) {
  const rows = instruments.filter((i) => i.available).map((i) => {
    const [used, why] = USED[i.name] || ['no', `${i.name} has nothing to read on a static loopback page`];
    return `| ${i.name} | ${used} | ${why} |`;
  });
  return [
    `# Stage ${s.n}: ${s.name}, Fixture`,
    `Run: 2026-12-10T00:00:00Z. Depth: full. Yoink: ${stamp}.`,
    '', '## Found', `What stage ${s.n} found on the fixture page.`,
    '', '## Measured, read from code, by eye', 'Measured with the instruments below.',
    '', '## Instruments', '| Instrument | Used | For what, or why not |', '|---|---|---|', ...rows, ...extraRows,
    '', '## Unknowns', 'Nothing open at this stage.',
    '', '## Next', 'The next stage in the table.', '',
  ].join('\n');
}

const png = (w = 8, h = 4, shade = 40) => encodePng({ width: w, height: h, data: new Uint8Array(w * h * 4).map((_, i) => (i % 4 === 3 ? 255 : shade)) });

const SHOTS = [
  { screen: 'home', state: 'default', text: [{ text: 'Toasts, on time', tag: 'h1', role: 'heading' }] },
  { screen: 'home', state: 'action', text: [{ text: 'Render a toast', tag: 'button', role: 'button' }] },
  { screen: 'home', state: 'empty', text: [{ text: 'No toasts yet.', tag: 'p', role: 'paragraph' }] },
  { screen: 'about', state: 'default', text: [{ text: 'About', tag: 'h1', role: 'heading' }, { text: 'Back to the toasts', tag: 'a', role: 'link' }] },
];

function writeSide(dir, side) {
  const base = side === 'source' ? 'screens' : 'clone-screens';
  SHOTS.forEach((s, i) => {
    const id = `${s.screen}.${s.state}.desktop`;
    fs.mkdirSync(path.join(dir, base, 'shots'), { recursive: true });
    fs.writeFileSync(path.join(dir, base, 'shots', `${id}.png`), png(8, 4, 30 + i * 40));
    putJson(dir, `${base}/text/${id}.json`, s.text);
    appendJsonl(path.join(dir, base, 'captures.jsonl'), {
      kind: 'shot', id, screen: s.screen, state: s.state, viewport: 'desktop', file: `${base}/shots/${id}.png`,
      url: `http://127.0.0.1:9/${s.screen === 'home' ? '' : s.screen}`, route: s.screen === 'home' ? '/' : `/${s.screen}`,
      width: 8, height: 4, dpr: 1, clip: null, text: `${base}/text/${id}.json`, instrument: 'yoink-drive',
      scenario: 'home', step: i + 1, ts: '2026-12-10T00:00:00Z',
    });
  });
  putJson(dir, `${base}/motion/toast-enter.desktop.trace.json`, { how: 'trace', name: 'toast-enter', viewport: 'desktop', duration_ms: 400, easing: 'ease', declared: [], samples: [] });
  appendJsonl(path.join(dir, base, 'captures.jsonl'), {
    kind: 'motion', id: 'toast-enter.desktop', name: 'toast-enter', viewport: 'desktop', file: `${base}/motion/toast-enter.desktop.trace.json`,
    how: 'trace', duration_ms: 400, easing: 'ease', instrument: 'yoink-drive', scenario: 'home', step: 5, ts: '2026-12-10T00:00:00Z',
  });
  putJson(dir, `${base}/probes/toast-count.desktop.json`, { name: 'toast-count', value: 1 });
  appendJsonl(path.join(dir, base, 'captures.jsonl'), {
    kind: 'probe', id: 'toast-count.desktop', name: 'toast-count', viewport: 'desktop', file: `${base}/probes/toast-count.desktop.json`,
    instrument: 'yoink-drive', ts: '2026-12-10T00:00:00Z',
  });
  if (side === 'source') put(dir, `${base}/inventory.json`, fx('inventory.json'));
  buildManifest(dir, side);
}

function ledgerRows(dir) {
  const manifest = readRunJson(dir, 'screens/manifest.json');
  const rows = [];
  for (const s of manifest.shots) {
    const isDefault = s.state === 'default';
    rows.push({
      id: isDefault ? `scr-${s.screen}-desktop` : `state-${s.screen}-${s.state}-desktop`, kind: isDefault ? 'screen' : 'state',
      title: `${s.screen} ${s.state}`, screen: s.screen, priority: 'P0',
      source: { evidence: [{ type: 'shot', ref: s.file }], measured: { width: s.width, height: s.height }, how: 'measured' },
      check: { type: 'pixel', ref: s.id },
    });
  }
  rows.push({
    id: 'motion-toast-enter-desktop', kind: 'motion', title: 'toast-enter, desktop: 400 ms, ease', priority: 'P0',
    source: { evidence: [{ type: 'trace', ref: 'screens/motion/toast-enter.desktop.trace.json' }], measured: { duration_ms: 400, easing: 'ease' }, how: 'measured' },
    check: { type: 'timing', ref: 'toast-enter.desktop' },
  });
  rows.push({
    id: 'data-toast-count-desktop', kind: 'data', title: 'toast-count, desktop', priority: 'P1',
    source: { evidence: [{ type: 'probe', ref: 'screens/probes/toast-count.desktop.json' }], measured: {}, how: 'measured' },
    check: { type: 'probe', ref: 'toast-count.desktop' },
  });
  for (const s of readRunJson(dir, 'screens/copy.json').strings) {
    rows.push({
      id: `copy-${s.key.replace(/[^a-z0-9]+/g, '-')}`, kind: 'copy', title: `"${s.text}"`, priority: 'P1',
      source: { evidence: [{ type: 'doc', ref: 'screens/copy.json' }], measured: { text: s.text }, how: 'measured' },
      check: { type: 'string', ref: s.key },
    });
  }
  const tokens = readRunJson(dir, 'taste/tokens.json');
  for (const [g, entries] of Object.entries(tokens)) {
    for (const [name, t] of Object.entries(entries)) {
      rows.push({
        id: `token-${g}-${name}`, kind: 'token', title: `${g}.${name}`, priority: 'P1',
        source: { evidence: [{ type: 'digest', ref: 'taste/measure/digest.json' }], measured: { value: t.value }, how: 'measured' },
        check: { type: 'value', ref: `${g}.${name}` },
      });
    }
  }
  rows.push({
    id: 'backend-get-api-items', kind: 'backend', title: 'GET /api/items', priority: 'P1',
    source: { evidence: [{ type: 'net', ref: 'api/endpoints.json' }], measured: {}, how: 'measured' },
    check: { type: 'behavior', ref: 'GET /api/items' },
  });
  const protect = {};
  for (const block of fx('soul.md').split(/^## /m).slice(1)) {
    const id = block.match(/(soul-[a-z0-9-]+)\s*$/m)[1];
    for (const r of (block.match(/Protect:\s*(.*)$/m)[1].match(/[a-z0-9]+(?:-[a-z0-9]+)+/g) || [])) protect[r] = id;
  }
  return rows.map((r) => completeRow(protect[r.id] ? { ...r, protected: true, soul: protect[r.id] } : r));
}

function writeLedger(dir, ledger) {
  const out = { version: 1, target: 'fixture', rows: sortRows(ledger.rows) };
  putJson(dir, 'parity-ledger.json', out);
  put(dir, 'parity-ledger.md', renderLedger(out));
  return out;
}

const BUILD = {
  async intake(dir) {
    put(dir, 'target.yaml', TARGET());
    put(dir, '.gitignore', '*\n');
    putJson(dir, 'instruments.json', { detected_at: '2026-12-10T00:00:00Z', host: { platform: 'darwin', arch: 'arm64' }, yoink: { version: '0.1.0' }, instruments: INSTRUMENTS, target: { app: { exists: false } } });
    fs.mkdirSync(path.join(dir, 'raw'), { recursive: true });
    put(dir, 'actions.jsonl', '');
  },
  async team(dir) {
    put(dir, 'team.md', fx('team.md'));
    putJson(dir, 'recon/help-search.json', { official: 'Inspected both fixture routes for support links',
      search: 'Searched the local fixture for documentation',
      none_found: 'The two-page test fixture has no help center' });
    put(dir, 'claims.json', fx('claims.json'));
  },
  async voice(dir) {
    put(dir, 'voice/voice.json', fx('voice.json'));
    const v = readRunJson(dir, 'voice/voice.json');
    put(dir, 'voice/loved.md', renderVoice(v, 'love'));
    put(dir, 'voice/complaints.md', renderVoice(v, 'complaint'));
  },
  async taste(dir) {
    put(dir, 'taste/measure/digest.json', fx('digest.json'));
    put(dir, 'taste/tokens.json', fx('tokens.json'));
    put(dir, 'taste/rules.md', fx('rules.md'));
    put(dir, 'taste/summary.md', fx('summary.md'));
    fs.writeFileSync(path.join(dir, 'taste', 'contact-sheet.png'), png(16, 8, 200));
    await buildCanvas(dir, { init: true });
    editText(dir, 'taste/canvas/index.html', (t) => t.replace('<!-- yoink:pieces -->', `<!-- yoink:pieces -->\n${fx('canvas-pieces.html')}`));
    appendJsonl(path.join(dir, 'actions.jsonl'), {
      ts: '2026-12-10T00:00:00Z', stage: 3, instrument: 'yoink-measure', account: 'none', target: 'http://127.0.0.1:9/', action: 'measure',
      on: null, class: 'read', decision: 'allowed', reason: 'mutations: deny, class read', label: 'measure the page: read only, no clicks', ack: null,
    });
  },
  async intent(dir) {
    putJson(dir, 'intent/slop-candidates.json', {
      scanned_at: '2026-12-10T00:00:00Z', side: 'source', catalog: { entries: 64, version: 'x' }, inputs: {},
      candidates: [], skipped: [], judge_only: [], score: { hits: 0, weighted: 0, by_area: {} },
    });
    put(dir, 'intent/intent-map.json', fx('intent-map.json'));
    put(dir, 'intent/soul.md', fx('soul.md'));
  },
  async build(dir) {
    put(dir, 'build.md', fx('build.md'));
    putJson(dir, 'api/endpoints.json', {
      built_at: '2026-12-10T00:00:00Z', sources: [], requests: 1,
      endpoints: [{ method: 'GET', origin: 'http://127.0.0.1:9', path: '/api/items', count: 1, query: ['page'], statuses: [200], content_types: ['application/json'], request_headers: [], request_shape: null, response_shape: { items: ['object'] }, scenarios: ['home'] }],
    });
    editJson(dir, 'claims.json', (c) => {
      c.claims[0].verdict = 'verified';
      c.claims[0].evidence = [{ type: 'doc', ref: 'build.md', note: 'transition on .toast, no keyframes' }];
    });
  },
  async capture(dir) {
    writeSide(dir, 'source');
    put(dir, 'screens/flows.md', fx('flows.md'));
    appendJsonl(path.join(dir, 'actions.jsonl'), {
      ts: '2026-12-10T00:00:01Z', stage: 6, instrument: 'yoink-drive', target: 'http://127.0.0.1:9/', action: 'click', on: 'text=Render a toast',
      account: 'none', class: 'read', decision: 'allowed', reason: 'mutations: deny, class read', label: null, ack: null,
      element: { role: 'button', name: 'Render a toast', text: 'Render a toast' },
    });
  },
  async spec(dir) {
    writeLedger(dir, { rows: ledgerRows(dir) });
    editJson(dir, 'voice/voice.json', (v) => {
      for (const it of v.items) {
        if (it.kind === 'love') it.disposition = 'protect';
        else {
          it.disposition = 'out-of-scope';
          it.reason = 'a dark theme would recolour every token the soul protects; it belongs to a later seam';
        }
      }
    });
    const v = readRunJson(dir, 'voice/voice.json');
    put(dir, 'voice/loved.md', renderVoice(v, 'love'));
    put(dir, 'voice/complaints.md', renderVoice(v, 'complaint'));
    const plan = { budget: { max_changed_share: 0.15 }, changes: [] };
    putJson(dir, 'idealize.json', plan);
    put(dir, 'idealize.md', renderIdealize(plan, readRunJson(dir, 'parity-ledger.json'), 0.15));
    put(dir, 'plan.md', fx('plan.md'));
    put(dir, 'seams.md', fx('seams.md'));
  },
  async parity(dir) {
    writeSide(dir, 'clone');
    const ledger = readRunJson(dir, 'parity-ledger.json');
    const results = [];
    for (const r of ledger.rows) {
      if (['pixel', 'timing', 'probe', 'string', 'value'].includes(r.check.type)) {
        results.push({ id: r.check.ref, type: r.check.type, pass: true });
        r.status = 'matched';
        r.clone.evidence = [{ type: r.check.type === 'pixel' ? 'shot' : 'doc', ref: r.check.type === 'pixel' ? `clone-screens/shots/${r.check.ref}.png` : 'parity/round-1/report.json' }];
      } else {
        r.status = 'matched';
        r.clone.evidence = [{ type: 'net', ref: 'api/endpoints.json' }];
        r.judge = { model: JUDGE, at: '2026-12-10' };
      }
    }
    putJson(dir, 'parity/round-1/report.json', {
      round: 1, at: '2026-12-10T00:00:00Z',
      thresholds: { channel: 16, max_diff_pct: 1, timing_ms: 17, timing_pct: 5, curve_dev: 0.05, loosened: false },
      results, missing: { clone: [], source: [] }, summary: { pass: results.length, fail: 0, missing: 0 },
    });
    const saved = writeLedger(dir, ledger);
    putJson(dir, 'parity/score.json', { round: 1, at: '2026-12-10T00:00:00Z', ...scoreLedger(saved) });
    put(dir, 'parity/round-1/judge.md', `# Judge report: Fixture, round 1\nJudge: ${JUDGE}, openai. Builder: ${BUILDER}, anthropic.\n## Verdict\nIndistinguishable.\n`);
    fs.mkdirSync(path.join(dir, 'parity', 'measure'), { recursive: true });
    fs.copyFileSync(path.join(dir, 'taste', 'measure', 'digest.json'), path.join(dir, 'parity', 'measure', 'digest.json'));
    fs.copyFileSync(path.join(dir, 'intent', 'slop-candidates.json'), path.join(dir, 'parity', 'slop-candidates.json'));
    const { computeScores, recordJudge, renderReport, scoresDigest } = await import('../scripts/commands/rubric.mjs');
    for (const d of ['fidelity', 'human-signal', 'slop', 'complaints', 'loved', 'restraint', 'evidence']) {
      await recordJudge(dir, { mode: 'parity', dimension: d, score: 9.5, evidence: ['shot:screens/shots/home.default.desktop.png'], judge: JUDGE, note: 'matches the source', browser: false });
    }
    const { scores, rubric } = await computeScores(dir, { mode: 'parity', browser: false });
    putJson(dir, 'rubric/scores.json', scores);
    put(dir, 'rubric/report.md', renderReport(scores, rubric, 'parity', scoresDigest(fs.readFileSync(path.join(dir, 'rubric', 'scores.json'))), 'Fixture'));
  },
};

// A run whose stages up to `upTo` are complete. `reports: false` leaves the reports out.
export async function buildRun({ upTo = 'parity', reports = true } = {}) {
  const dir = tmpDir('yoink-gate-');
  const last = STAGES.findIndex((s) => s.id === upTo);
  for (const s of STAGES.slice(0, last + 1)) {
    if (BUILD[s.id]) await BUILD[s.id](dir);
    if (reports && s.id !== 'ours') {
      const extra = s.id === 'build' ? ['| rea | no | REA is not installed here; the stylesheet and the bundle were read directly |'] : [];
      put(dir, reportPath(s.id), reportText(s, { extraRows: extra }));
    }
  }
  return dir;
}

// A copy of a built run, so one build serves many tests.
export function copyRun(src) {
  const dir = tmpDir('yoink-gate-');
  fs.cpSync(src, dir, { recursive: true });
  return dir;
}

export { put, putJson, png, readJson };
