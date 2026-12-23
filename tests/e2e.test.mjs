// The whole pipeline, mechanically, on the fixture site: init through rubric compute with no model
// in the loop, through the CLI, then the fixture's drift variant as a clone that must fail exactly
// the rows its three changes touch. Skips without Chrome.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { NO_CHROME, startSite } from './_browser.mjs';
import { tmpDir, ROOT } from './_helpers.mjs';
import { batch } from './_batch.mjs';
import { STAGES } from '../scripts/lib/stages.mjs';

const FIX = path.join(ROOT, 'tests', 'fixtures', 'run');
const CLONE_FIX = path.join(ROOT, 'tests', 'fixtures', 'clone');

// Every Chrome the CLI starts keeps its profile under this TMPDIR, so pgrep sees exactly ours.
const CHILD_TMP = tmpDir('yoink-e2e-tmp-');
const ENV = { TMPDIR: CHILD_TMP };
const ours = () => spawnSync('pgrep', ['-f', CHILD_TMP], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean);

const SCENARIO = {
  id: 'home', start: '/', viewports: ['desktop'],
  aliases: { toast: { source: '[data-toast-source]', clone: '[data-toast]' } },
  // The clone renders after its module awaits the catalogue, after the load event: wait for it
  // and for the title's entrance animation, on both sides alike.
  steps: [
    { do: 'wait', for: 'css=h1', state: 'visible' },
    { do: 'wait', idle: true },
    { do: 'shot', screen: 'home', state: 'default', clip: 'css=h1', pad: 8 },
    { do: 'shot', screen: 'home', state: 'action', clip: "role=button[name='Render a toast']", pad: 4 },
    { do: 'shot', screen: 'home', state: 'empty', clip: 'css=#empty', pad: 4 },
    { do: 'trace', name: 'toast-enter', on: '@toast', props: ['transform', 'opacity'], trigger: { do: 'click', on: 'text=Render a toast' }, max_ms: 1500 },
    { do: 'probe', name: 'toast-count', js: "document.querySelectorAll('[role=status] li').length" },
    { do: 'navigate', url: '/about' },
    { do: 'wait', for: 'css=h1', state: 'visible' },
    { do: 'wait', idle: true },
    { do: 'shot', screen: 'about', state: 'default' },
  ],
};

const USED = {
  chrome: { yes: ['taste', 'capture', 'parity'], why: 'headless Chrome measured and drove the fixture page' },
  node: { yes: STAGES.map((s) => s.id), why: 'ran every Y command of the stage' },
};

// Y report writes the skeleton; this fills what a person would: a line under each heading and the
// instruments table.
function fillReport(runDir, s, { rea = false } = {}) {
  const file = path.join(runDir, 'reports', `stage-${s.n}.md`);
  let text = fs.readFileSync(file, 'utf8');
  text = text.replace(/^\| ([a-z0-9-]+) \|  \|  \|$/gm, (all, name) => {
    const u = USED[name];
    if (u && u.yes.includes(s.id)) return `| ${name} | yes | ${u.why} |`;
    if (name === 'rea') return '| rea | no | REA cannot add anything to a loopback page whose stylesheet is read directly here |';
    return `| ${name} | no | ${name} has nothing to read on a static loopback page |`;
  });
  if (rea && !/^\| rea \|/m.test(text)) text = text.replace(/(\|---\|---\|---\|\n)/, '$1| rea | no | REA is not installed here; the stylesheet was read directly instead |\n');
  for (const h of ['Found', 'Measured, read from code, by eye', 'Unknowns', 'Next']) {
    text = text.replace(`## ${h}\n`, `## ${h}\nStage ${s.n} on the fixture site: see the outputs.\n`);
  }
  fs.writeFileSync(file, text);
}

const cp = (from, to) => {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
};
const readJ = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const writeJ = (p, v) => fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n');
const setTarget = (runDir, re, to) => {
  const f = path.join(runDir, 'target.yaml');
  const t = fs.readFileSync(f, 'utf8');
  assert.match(t, re);
  fs.writeFileSync(f, t.replace(re, to));
};

function serveClone(cloneDir) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['serve.mjs'], { cwd: cloneDir, env: { ...process.env, PORT: '0' } });
    let out = '';
    child.stdout.on('data', (d) => {
      out += d;
      const m = out.match(/serving (http:\/\/127\.0\.0\.1:\d+)/);
      if (m) resolve({ url: m[1], close: () => child.kill('SIGTERM') });
    });
    child.on('error', reject);
    child.on('exit', (code) => reject(new Error(`clone server exited ${code}: ${out}`)));
  });
}

test('the pipeline runs end to end on the fixture site, and the drift variant fails exactly its rows', { skip: NO_CHROME, timeout: 240000 }, async (t) => {
  const cpu0 = process.cpuUsage();
  const src = await startSite();
  const drift = await startSite({ variant: 'drift' });
  const base = tmpDir('yoink-e2e-');
  let clone = null;
  // Every command runs as the dispatcher runs it, in one long-lived node process: the CPU budget
  // goes to Chrome, not to forty node start-ups.
  const cli = batch({ env: ENV });
  const Y = async (args, { ok = true } = {}) => {
    const r = await cli.run([...args, ...(['init', 'lint-layers'].includes(args[0]) ? [] : ['--run', run])]);
    if (ok) assert.equal(r.code, 0, `Y ${args.join(' ')} exited ${r.code}\n${r.stdout}${r.stderr}`);
    return r;
  };
  const run = path.join(base, 'runs', 'fixture');
  const report = async (id, opts) => {
    const s = STAGES.find((x) => x.id === id);
    await Y(['report', String(s.n)]);
    fillReport(run, s, opts);
  };
  try {
    // 0. intake. One viewport keeps the test cheap.
    await Y(['init', 'fixture', '--name', 'Fixture', '--url', src.url, '--dir', path.join(base, 'runs')]);
    setTarget(run, /  - id: phone\n(    .*\n)+?(?=depth:)/, '');
    await report('intake');

    // 1. the team, 2. the users: hand-written, from fixtures.
    cp(path.join(FIX, 'team.md'), path.join(run, 'team.md'));
    fs.mkdirSync(path.join(run, 'recon'), { recursive: true });
    fs.writeFileSync(path.join(run, 'recon/help-search.json'), JSON.stringify({
      official: 'Checked home and about for support links', search: 'Searched the local fixture for documentation',
      none_found: 'The fixture serves only two application pages' }));
    cp(path.join(FIX, 'claims.json'), path.join(run, 'claims.json'));
    await report('team');
    cp(path.join(FIX, 'voice.json'), path.join(run, 'voice', 'voice.json'));
    await Y(['voice', 'render']);
    await Y(['voice', 'check']);
    await report('voice');

    // 3. taste: measured, drafted tokens accepted as they are, the canvas with its authored pieces.
    await Y(['measure', `${src.url}/`, '--no-hover']);
    await Y(['tokens', 'draft']);
    cp(path.join(FIX, 'rules.md'), path.join(run, 'taste', 'rules.md'));
    cp(path.join(FIX, 'summary.md'), path.join(run, 'taste', 'summary.md'));
    await Y(['canvas', 'init']);
    const canvas = path.join(run, 'taste', 'canvas', 'index.html');
    fs.writeFileSync(canvas, fs.readFileSync(canvas, 'utf8').replace('<!-- yoink:pieces -->', `<!-- yoink:pieces -->\n${fs.readFileSync(path.join(FIX, 'canvas-pieces.html'), 'utf8')}`));
    await Y(['css']);
    await Y(['sheet']);
    await report('taste');

    // 4. intent: the scan, the draft, the soul items from fixtures, everything else convention.
    await Y(['slop', 'scan', '--no-browser']);
    cp(path.join(FIX, 'intent-map.json'), path.join(run, 'intent', 'intent-map.json'));
    await Y(['intent', 'draft']);
    const mapFile = path.join(run, 'intent', 'intent-map.json');
    const map = readJ(mapFile);
    for (const item of map.items) if (!item.class) item.class = 'convention';
    writeJ(mapFile, map);
    cp(path.join(FIX, 'soul.md'), path.join(run, 'intent', 'soul.md'));
    await Y(['intent', 'check']);
    await report('intent');

    // 6. capture (before 5: the API catalogue is built from the capture's network log).
    fs.mkdirSync(path.join(run, 'screens', 'scenarios'), { recursive: true });
    const scenario = path.join(run, 'screens', 'scenarios', 'home.json');
    writeJ(scenario, SCENARIO);
    cp(path.join(FIX, 'inventory.json'), path.join(run, 'screens', 'inventory.json'));
    await Y(['drive', scenario]);
    cp(path.join(FIX, 'flows.md'), path.join(run, 'screens', 'flows.md'));
    await report('capture');

    // 5. how it is built.
    await Y(['api', 'build']);
    cp(path.join(FIX, 'build.md'), path.join(run, 'build.md'));
    const claims = readJ(path.join(run, 'claims.json'));
    claims.claims[0].verdict = 'verified';
    claims.claims[0].evidence = [{ type: 'code', ref: 'taste/measure/styles.css', note: 'transition on .toast, no keyframes for it' }];
    writeJ(path.join(run, 'claims.json'), claims);
    await report('build', { rea: true });

    // 7. the spec: the ledger from every import, dispositions, an empty idealization plan, the scaffold.
    for (const from of ['manifest', 'motion', 'probes', 'copy', 'tokens', 'api', 'soul']) await Y(['ledger', 'import', '--from', from]);
    const voice = readJ(path.join(run, 'voice', 'voice.json'));
    for (const it of voice.items) {
      if (it.kind === 'love') it.disposition = 'protect';
      else Object.assign(it, { disposition: 'out-of-scope', reason: 'a dark theme would recolour every token the soul protects; it belongs to a later seam' });
    }
    writeJ(path.join(run, 'voice', 'voice.json'), voice);
    await Y(['voice', 'render']);
    await Y(['voice', 'check', '--dispositions']);
    writeJ(path.join(run, 'idealize.json'), { budget: { max_changed_share: 0.15 }, changes: [] });
    await Y(['idealize', 'render']);
    await Y(['idealize', 'check']);
    cp(path.join(FIX, 'plan.md'), path.join(run, 'plan.md'));
    cp(path.join(FIX, 'seams.md'), path.join(run, 'seams.md'));
    const cloneDir = path.join(run, 'clone');
    await Y(['scaffold', cloneDir, '--stack', 'web']);
    for (const f of ['components/button/button.css', 'components/button/button.js', 'screens/home.css', 'screens/home.js', 'src/main.js', 'index.html']) fs.rmSync(path.join(cloneDir, f), { force: true });
    fs.cpSync(CLONE_FIX, cloneDir, { recursive: true });
    const catalog = readJ(path.join(cloneDir, 'copy', 'catalog.json'));
    writeJ(path.join(cloneDir, 'copy', 'catalog.json'), { ...catalog, ...readJ(path.join(cloneDir, 'catalog-extra.json')) });
    fs.rmSync(path.join(cloneDir, 'catalog-extra.json'));
    await Y(['lint-layers', cloneDir]);
    setTarget(run, /stack: null/, 'stack: web');
    setTarget(run, /built_by: null/, 'built_by: claude-opus-5-5');
    await report('spec');
    await Y(['ledger', 'verify']);

    // 8. parity: the layered clone, served by its own server.
    clone = await serveClone(cloneDir);
    setTarget(run, /url: http:\/\/127\.0\.0\.1:4173/, `url: ${clone.url}`);
    await Y(['drive', scenario, '--side', 'clone']);
    const cmp = await Y(['compare', '--json']);
    const round1 = JSON.parse(cmp.stdout);
    assert.deepEqual(round1.results.filter((r) => !r.pass).map((r) => `${r.type} ${r.id}: ${r.reason ?? r.diff_pct ?? r.curve_max_dev ?? ''}`), [], 'the layered clone matches every machine-checked capture');
    await Y(['ledger', 'sync']);
    await Y(['ledger', 'verify']);
    await Y(['ledger', 'score']);
    const ledger = readJ(path.join(run, 'parity-ledger.json'));
    const machine = ledger.rows.filter((r) => ['pixel', 'timing', 'probe', 'string', 'value'].includes(r.check.type));
    assert.equal(machine.length, 31);
    assert.deepEqual(machine.filter((r) => r.status !== 'matched').map((r) => r.id), [], 'every machine-checked row is matched');
    assert.equal(ledger.rows.find((r) => r.id === 'backend-get-api-items').status, 'not-started', 'a behaviour row waits for a judge');
    assert.deepEqual(ledger.rows.filter((r) => r.protected).map((r) => r.id).sort(),
      ['copy-home-no-toasts-yet', 'motion-toast-enter-desktop', 'state-home-action-desktop', 'state-home-empty-desktop', 'token-color-surface']);

    const gate = await Y(['check', '--stage', 'spec', '--json']);
    const g = JSON.parse(gate.stdout);
    assert.equal(g.ok, true, JSON.stringify(g.failures, null, 1));
    assert.deepEqual(g.warnings, []);

    const rub = await Y(['rubric', 'compute', '--json', '--no-browser']);
    const scores = JSON.parse(rub.stdout);
    assert.equal(scores.mode, 'parity');
    assert.ok(fs.existsSync(path.join(run, 'rubric', 'scores.json')) && !fs.existsSync(path.join(run, 'rubric', 'spec-scores.json')));
    const metric = (id) => scores.dimensions.flatMap((d) => d.computed.metrics).find((m) => m.metric === id);
    assert.equal(metric('unchanged_hard_matched_share').value, 0.857, '6 of 7 hard rows: the behaviour row has no judge yet');
    assert.equal(metric('protected_matched_share').value, 1);
    assert.equal(metric('gate_failures').value, 0, JSON.stringify(scores.dimensions.find((d) => d.id === 'evidence')));

    const promoted = path.join(base, 'examples', 'fixture');
    const unjudged = await Y(['promote', '--to', promoted, '--no-browser'], { ok: false });
    assert.equal(unjudged.code, 1);
    assert.match(unjudged.stdout, /judge.md/);
    assert.ok(!fs.existsSync(promoted));

    // The drift variant as the clone: a blue button, a 600 ms toast, a changed empty string.
    setTarget(run, new RegExp(`url: ${clone.url.replace(/[.:/]/g, '\\$&')}`), `url: ${drift.url}`);
    await Y(['drive', scenario, '--side', 'clone']);
    const cmp2 = await Y(['compare', '--json'], { ok: false });
    assert.equal(cmp2.code, 1);
    const round2 = JSON.parse(cmp2.stdout);
    assert.equal(round2.round, 2);
    assert.deepEqual(round2.results.filter((r) => !r.pass).map((r) => `${r.type} ${r.id}`).sort(), [
      'pixel home.action.desktop', // the colour
      'pixel home.empty.desktop', // the string, as pixels
      'string home.no-toasts-yet', // the string
      'timing toast-enter.desktop', // the 600 ms
    ]);
    assert.equal(round2.results.find((r) => r.id === 'toast-enter.desktop').duration_delta_ms, 200);
    await Y(['ledger', 'sync']);
    const after = readJ(path.join(run, 'parity-ledger.json'));
    assert.deepEqual(after.rows.filter((r) => machine.some((m) => m.id === r.id) && r.status !== 'matched').map((r) => r.id).sort(),
      ['copy-home-no-toasts-yet', 'motion-toast-enter-desktop', 'state-home-action-desktop', 'state-home-empty-desktop']);
  } finally {
    cli.close();
    clone?.close();
    await src.close();
    await drift.close();
  }
  const u = process.cpuUsage(cpu0);
  t.diagnostic(`e2e test process CPU ${Math.round((u.user + u.system) / 1000)} ms (children not included)`);
  const left = ours();
  assert.deepEqual(left, [], `Chrome left running: ${left.join(', ')}`);
  fs.rmSync(base, { recursive: true, force: true });
  fs.rmSync(CHILD_TMP, { recursive: true, force: true });
});
