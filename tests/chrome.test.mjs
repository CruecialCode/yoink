import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { attach, httpJson, openPage, pickTarget } from '../scripts/lib/cdp.mjs';
import { readJson, readJsonl } from '../scripts/lib/fsx.mjs';
import { NO_CHROME, startSite, siteRun, writeScenario, yoinkAsync } from './_browser.mjs';
import { tmpDir } from './_helpers.mjs';

const CHILD_TMP = tmpDir('yoink-cli-tmp-');
const ENV = { TMPDIR: CHILD_TMP };
const ours = () => spawnSync('pgrep', ['-f', CHILD_TMP], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean);
test.after(() => fs.rmSync(CHILD_TMP, { recursive: true, force: true }));

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

test('chrome start gives an endpoint to attach to; drive --attach works in it; stop leaves nothing', { skip: NO_CHROME }, async () => {
  const site = await startSite();
  const run = siteRun(site.url);
  const port = await freePort();
  let started = null;
  try {
    const r = await yoinkAsync(['chrome', 'start', `${site.url}/`, '--port', String(port), '--run', run, '--json'], { env: ENV });
    assert.equal(r.code, 0, r.stderr);
    started = JSON.parse(r.stdout);
    assert.equal(started.endpoint, `http://127.0.0.1:${port}`);
    assert.match(started.target_id, /^[0-9A-F]{32}$/);
    const state = readJson(path.join(run, 'raw', 'chrome.json'));
    assert.equal(state.pid, started.pid);
    assert.ok(fs.existsSync(state.profile));
    assert.ok(state.profile.startsWith(CHILD_TMP));

    const again = await yoinkAsync(['chrome', 'start', `${site.url}/`, '--port', String(port), '--run', run], { env: ENV });
    assert.equal(again.code, 1);
    assert.match(again.stderr, /already running/);

    // The hand-written WebSocket client against a real Chrome.
    const browser = await attach(started.endpoint);
    const t = await pickTarget(browser, started.target_id);
    const page = await openPage(browser, { targetId: t.id, existing: true });
    assert.equal(await page.evaluate('document.title'), 'Toast fixture');
    assert.equal((await page.evaluate("'x'.repeat(200000)")).length, 200000, 'a message in a 64-bit-length frame');
    assert.equal((await page.screenshot()).subarray(1, 4).toString(), 'PNG');
    await page.close();
    await browser.close();

    const file = writeScenario(run, { id: 'attached', start: '/', steps: [
      { do: 'click', on: 'text=Render a toast' },
      { do: 'wait', for: '[data-toast]', state: 'visible' },
      { do: 'probe', name: 'toasts', js: "document.querySelectorAll('[data-toast]').length" },
      { do: 'shot', screen: 'attached', state: 'default' },
    ] });
    const d = await yoinkAsync(['drive', file, '--run', run, '--attach', started.endpoint, '--target-id', started.target_id], { env: ENV });
    assert.equal(d.code, 0, d.stdout + d.stderr);
    assert.equal(readJson(path.join(run, 'screens', 'probes', 'toasts.desktop.json')).value, 1);
    assert.ok(fs.existsSync(path.join(run, 'screens', 'shots', 'attached.default.desktop.png')));
    const m = await yoinkAsync(['measure', '--attach', started.endpoint, '--target-id', started.target_id, '--no-hover',
      '--out', 'parity/attached', '--run', run, '--json'], { env: ENV });
    assert.equal(m.code, 0, m.stderr);
    const digest = readJson(path.join(run, 'parity', 'attached', 'digest.json'));
    assert.equal(digest.meta.title, 'Toast fixture');
    const copy = readJson(path.join(run, 'parity', 'attached', 'copy.json')).strings.map((x) => x.text);
    assert.ok(copy.includes('Toast number 1') && !copy.includes('No toasts yet.'), 'measured the live page as drive left it');
    assert.ok(fs.existsSync(path.join(run, 'parity', 'attached', 'shots', 'desktop-01.png')));
    const version = await httpJson(`${started.endpoint}/json/version`);
    assert.ok(version.Browser, 'the attached browser is still running after drive');
  } finally {
    const s = await yoinkAsync(['chrome', 'stop', '--run', run, '--json'], { env: ENV });
    assert.equal(s.code, 0, s.stderr);
    if (started) assert.equal(JSON.parse(s.stdout).stopped, true);
    await site.close();
  }
  assert.throws(() => process.kill(started.pid, 0), /ESRCH/);
  assert.equal(fs.existsSync(path.join(run, 'raw', 'chrome.json')), false);
  assert.deepEqual(fs.readdirSync(CHILD_TMP).filter((n) => n.startsWith('yoink-chrome-')), []);
  assert.deepEqual(ours(), []);
  const log = readJsonl(path.join(run, 'actions.jsonl'));
  assert.ok(log.some((e) => e.instrument === 'yoink-chrome' && e.decision === 'allowed'));

  const s2 = await yoinkAsync(['chrome', 'stop', '--run', run], { env: ENV });
  assert.equal(s2.code, 0);
  assert.match(s2.stdout, /no Chrome started/);
});

test('chrome start fails clearly when the port is taken', { skip: NO_CHROME }, async () => {
  const run = siteRun('http://127.0.0.1:9');
  const blocker = net.createServer();
  await new Promise((r) => blocker.listen(0, '127.0.0.1', r));
  const { port } = blocker.address();
  try {
    const r = await yoinkAsync(['chrome', 'start', 'http://127.0.0.1:9/', '--port', String(port), '--run', run], { env: ENV });
    assert.equal(r.code, 1);
    assert.match(r.stderr, new RegExp(`port ${port} is in use`));
    assert.equal(fs.existsSync(path.join(run, 'raw', 'chrome.json')), false);
  } finally {
    blocker.close();
  }
  assert.deepEqual(ours(), []);
});
