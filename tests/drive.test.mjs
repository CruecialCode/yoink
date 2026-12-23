import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { readJson, readJsonl } from '../scripts/lib/fsx.mjs';
import { interruptJump, loadScenario, summariseTrace } from '../scripts/commands/drive.mjs';
import { NO_CHROME, startSite, siteRun, writeScenario, yoinkAsync } from './_browser.mjs';
import { tmpDir } from './_helpers.mjs';

// The CLI's Chromes put their profiles under this TMPDIR, so the leftover check sees only ours.
const CHILD_TMP = tmpDir('yoink-cli-tmp-');
const ENV = { TMPDIR: CHILD_TMP };
const ours = () => spawnSync('pgrep', ['-f', CHILD_TMP], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean);
test.after(() => fs.rmSync(CHILD_TMP, { recursive: true, force: true }));

let site;

// Limit simultaneous browsers so the animation tests don't lose frames under load.
const subs = [];
const sub = (name, opts, fn) => subs.push([name, opts, fn]);

const HOME = {
  id: 'home', start: '/', viewports: ['desktop'],
  aliases: { toast: { source: '[data-toast-source]', clone: '[data-toast]' } },
  steps: [
    { do: 'shot', screen: 'home', state: 'default' },
    { do: 'shot', screen: 'home', state: 'full', full: true },
    { do: 'hover', on: "role=button[name='Render a toast']" },
    { do: 'shot', screen: 'home', state: 'cta-hover', clip: "role=button[name='Render a toast']", pad: 24 },
    { do: 'trace', name: 'toast-enter', on: '@toast', props: ['transform', 'opacity'],
      trigger: { do: 'click', on: 'text=Render a toast' }, max_ms: 1500 },
    { do: 'shot', screen: 'home', state: 'toast-open' },
    { do: 'probe', name: 'toast-count', js: "document.querySelectorAll('[role=status] li').length" },
    { do: 'probe', name: 'phone-only', js: '1', only: ['phone'] },
    { do: 'record', name: 'toast-second', ms: 500, trigger: { do: 'click', on: 'text=Render a toast' }, only: ['desktop'] },
    { do: 'key', keys: 'Tab' },
    { do: 'probe', name: 'focused', js: 'document.activeElement.id' },
    { do: 'shot', screen: 'home', state: 'first-focus', clip: { x: 0, y: 0, w: 300, h: 200 } },
    { do: 'emulate', media: { 'prefers-color-scheme': 'dark' }, only: ['desktop'] },
    { do: 'probe', name: 'dark', js: "matchMedia('(prefers-color-scheme: dark)').matches", only: ['desktop'] },
    { do: 'resize', width: 700, height: 500, only: ['desktop'] },
    { do: 'probe', name: 'width', js: 'innerWidth', only: ['desktop'] },
    { do: 'navigate', url: '/about', only: ['desktop'] },
    { do: 'wait', for: 'text=Back to the toasts', state: 'visible', only: ['desktop'] },
    { do: 'click', on: 'text=Back to the toasts', only: ['desktop'] },
    { do: 'probe', name: 'back-home', js: 'location.pathname', only: ['desktop'] },
  ],
};

sub('a scenario on the fixture writes shots, text, a 400 ms ease trace, probes and frames', { skip: NO_CHROME }, async () => {
  const run = siteRun(site.url);
  const file = writeScenario(run, HOME);
  const r = await yoinkAsync(['drive', file, '--run', run], { env: ENV });
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /drive home \(source\): 1 viewport, 5 shots, 2 motion, 5 probes, 0 failed/);
  const screens = path.join(run, 'screens');

  for (const vp of ['desktop']) {
    const t = readJson(path.join(screens, 'motion', `toast-enter.${vp}.trace.json`));
    assert.equal(t.how, 'trace');
    assert.ok(Math.abs(t.duration_ms - 400) <= 17, `${vp} duration ${t.duration_ms}`);
    assert.equal(t.easing, 'ease');
    assert.ok(t.declared.some((d) => d.property === 'transform' && d.type === 'CSSTransition' && d.duration_ms === 400));
    assert.ok(t.samples.length > 10);
    assert.equal(t.samples.at(-1).values.opacity, '1');
    assert.ok(t.start_ms >= 0 && t.start_ms < 200, `start ${t.start_ms}`);
    assert.equal(t.end_ms, t.start_ms + 400);
    assert.equal(readJson(path.join(screens, 'probes', `toast-count.${vp}.json`)).value, 1);
    assert.equal(readJson(path.join(screens, 'probes', `focused.${vp}.json`)).value, 'clear', 'Tab moves on from the clicked button');
  }
  assert.equal(readJson(path.join(screens, 'probes', 'dark.desktop.json')).value, true);
  assert.equal(readJson(path.join(screens, 'probes', 'width.desktop.json')).value, 700);
  assert.equal(readJson(path.join(screens, 'probes', 'back-home.desktop.json')).value, '/');
  assert.equal(fs.existsSync(path.join(screens, 'probes', 'phone-only.desktop.json')), false, 'only: skips other viewports');

  const frames = readJson(path.join(screens, 'motion', 'toast-second.desktop.frames', 'frames.json'));
  assert.ok(frames.length >= 5, `${frames.length} frames`);
  assert.ok(frames.every((f) => fs.existsSync(path.join(screens, 'motion', 'toast-second.desktop.frames', f.file))));
  assert.ok(frames.filter((f) => f.t_ms < 0).length <= 1);
  assert.ok(frames.at(-1).t_ms <= 500);

  const png = fs.readFileSync(path.join(screens, 'shots', 'home.cta-hover.desktop.png'));
  const text = readJson(path.join(screens, 'text', 'home.cta-hover.desktop.json'));
  assert.deepEqual(text.map((t) => t.text), ['Render a toast', 'Clear'], 'text limited to the clip');
  // The button is 38 px tall (20 line, 16 padding, 2 border); 24 px pad each side, rounded outwards.
  assert.ok(png.readUInt32BE(16) < 400 && [86, 87].includes(png.readUInt32BE(20)), `clip ${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`);
  const desk = fs.readFileSync(path.join(screens, 'shots', 'home.default.desktop.png'));
  assert.deepEqual([desk.readUInt32BE(16), desk.readUInt32BE(20)], [1024, 700]);

  const caps = readJsonl(path.join(screens, 'captures.jsonl'));
  assert.equal(caps.length, 12);
  const shot = caps.find((c) => c.id === 'home.default.desktop');
  assert.deepEqual(Object.keys(shot), ['kind', 'id', 'screen', 'state', 'viewport', 'file', 'url', 'route', 'width', 'height',
    'dpr', 'clip', 'text', 'instrument', 'scenario', 'step', 'ts', 'sha256']);
  assert.equal(shot.route, '/');
  assert.equal(shot.instrument, 'yoink-drive');
  const motion = caps.find((c) => c.id === 'toast-enter.desktop');
  assert.equal(motion.duration_ms, 400);
  assert.equal(motion.easing, 'ease');
  assert.equal(motion.file, 'screens/motion/toast-enter.desktop.trace.json');

  const m = readJson(path.join(screens, 'manifest.json'));
  assert.equal(m.side, 'source');
  assert.deepEqual(m.viewports, ['desktop']);
  assert.equal(m.shots.length, 5);
  assert.equal(m.motion.length, 2);
  const copy = readJson(path.join(screens, 'copy.json'));
  const toast = copy.strings.find((s) => s.text === 'Render a toast');
  assert.equal(toast.key, 'home.render-a-toast');
  assert.equal(toast.role, 'button');
  assert.ok(toast.seen_in.includes('home.default.desktop'));

  const log = readJsonl(path.join(run, 'actions.jsonl'));
  assert.equal(log.length, 7, "start, hover, two clicks, key, navigate, click back");
  assert.ok(log.every((e) => e.decision === 'allowed' && e.stage === 6 && e.instrument === 'yoink-drive'));
  const click = log.find((e) => e.action === 'click');
  assert.deepEqual(click.element, { role: 'button', name: 'Render a toast', text: 'Render a toast' });

  const net = readJsonl(path.join(run, 'raw', 'net', 'home.source.jsonl'));
  const items = net.find((n) => n.url.endsWith('/api/items?page=&q='));
  assert.ok(items, 'query values dropped');
  assert.deepEqual(items.shape, { items: [{ id: 'number', name: 'string', done: 'boolean' }], total: 'number' });
  assert.ok(items.request_headers.every((h) => /^[a-z0-9-]+$/.test(h)), 'header names only');
  assert.ok(!JSON.stringify(net).includes('toast&'), 'no query value anywhere');
});

function danger(extra = []) {
  return {
    id: 'danger', start: '/danger', viewports: ['desktop'],
    steps: [
      { do: 'type', on: "role=textbox[name='Name']", text: 'Ada' },
      { do: 'probe', name: 'typed', js: "document.getElementById('name').value" },
      { do: 'drag', from: '#pad', by: { dx: 80, dy: 20 }, ms: 120, steps: 6 },
      { do: 'probe', name: 'dragged', js: 'JSON.parse(document.body.dataset.drag || "null")' },
      { do: 'press', on: 'text=Sync now' },
      { do: 'probe', name: 'pressed', js: "document.querySelector('#sync').matches(':active')" },
      { do: 'release' },
      { do: 'wait', for: 'text~=synced', ms: 5000 },
      { do: 'probe', name: 'result', js: "document.getElementById('result').textContent" },
      ...extra,
    ],
  };
}

sub('the tripwire blocks a click on a button named Delete, whatever the label says; net-write is logged', { skip: NO_CHROME }, async () => {
  const run = siteRun(site.url);
  const file = writeScenario(run, danger([
    { do: 'click', on: '#del', label: 'look at the settings' },
    { do: 'navigate', url: 'http://127.0.0.1:9/elsewhere' },
    { do: 'shot', screen: 'danger', state: 'after' },
  ]));
  const r = await yoinkAsync(['drive', file, '--run', run, '--keep-going'], { env: ENV });
  assert.equal(r.code, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /step 10 \(click\): blocked: tripwire: "delete"/);
  assert.match(r.stderr, /step 11 \(navigate\): blocked: navigation outside the target's origins: http:\/\/127\.0\.0\.1:9/);
  const probe = (n) => readJson(path.join(run, 'screens', 'probes', `${n}.desktop.json`)).value;
  assert.equal(probe('typed'), 'Ada');
  const drag = probe('dragged');
  assert.deepEqual([drag.dx, drag.dy], [80, 20]);
  assert.ok(drag.moves >= 5);
  assert.equal(probe('pressed'), true);
  assert.equal(probe('result'), 'synced');
  assert.ok(fs.existsSync(path.join(run, 'screens', 'shots', 'danger.after.desktop.png')), '--keep-going ran the last step');

  const log = readJsonl(path.join(run, 'actions.jsonl'));
  const blocked = log.find((e) => e.action === 'click' && e.decision === 'blocked');
  assert.ok(blocked, 'the blocked click is in the log');
  assert.equal(blocked.on, '#del');
  assert.equal(blocked.label, 'look at the settings');
  assert.equal(blocked.element.name, 'Delete');
  assert.match(blocked.reason, /tripwire: "delete"/);
  const nav = log.find((e) => e.action === 'navigate' && e.decision === 'blocked');
  assert.match(nav.reason, /outside the target's origins/);
  const writes = log.filter((e) => e.action === 'net-write');
  assert.ok(writes.length >= 1);
  assert.equal(writes[0].decision, 'observed');
  assert.equal(writes[0].class, 'write');
  assert.match(writes[0].on, /^POST http:\/\/127\.0\.0\.1:\d+\/api\/items$/);

  const net = readJsonl(path.join(run, 'raw', 'net', 'danger.source.jsonl'));
  const post = net.find((n) => n.method === 'POST');
  assert.equal(post.status, 201);
  assert.deepEqual(post.request_shape, { name: 'string', done: 'boolean', tags: ['string'] });
  assert.deepEqual(post.shape, { ok: 'boolean', item: { id: 'number', name: 'string', done: 'boolean', tags: ['string'] } });
  assert.ok(!JSON.stringify(net).includes('note'), 'no body values');
});

sub('block-writes aborts writes to the target and logs them blocked; the clone side allows and logs', { skip: NO_CHROME }, async () => {
  const run = siteRun(site.url, { network: 'block-writes' });
  const scenario = {
    id: 'sync', start: '/danger', viewports: ['desktop'],
    steps: [
      { do: 'click', on: 'text=Sync now' },
      { do: 'wait', for: 'text=failed', ms: 5000 },
      { do: 'shot', screen: 'danger', state: 'blocked' },
    ],
  };
  const file = writeScenario(run, scenario);
  const r = await yoinkAsync(['drive', file, '--run', run], { env: ENV });
  assert.equal(r.code, 0, r.stdout + r.stderr);
  const log = readJsonl(path.join(run, 'actions.jsonl'));
  const w = log.find((e) => e.action === 'net-write');
  assert.equal(w.decision, 'blocked');
  assert.equal(w.reason, 'network: block-writes');
  const post = readJsonl(path.join(run, 'raw', 'net', 'sync.source.jsonl')).find((n) => n.method === 'POST');
  assert.match(post.error, /blocked|failed/i);

  const clone = writeScenario(run, { id: 'clone-delete', start: '/danger', viewports: ['desktop'],
    steps: [{ do: 'click', on: 'text=Delete' }, { do: 'shot', screen: 'danger', state: 'deleted' }] });
  const c = await yoinkAsync(['drive', clone, '--run', run, '--side', 'clone'], { env: ENV });
  assert.equal(c.code, 0, c.stdout + c.stderr);
  assert.ok(fs.existsSync(path.join(run, 'clone-screens', 'shots', 'danger.deleted.desktop.png')));
  assert.equal(readJson(path.join(run, 'clone-screens', 'manifest.json')).side, 'clone');
  const del = readJsonl(path.join(run, 'actions.jsonl')).find((e) => e.action === 'click' && e.account === 'clone');
  assert.equal(del.decision, 'allowed');
  assert.equal(del.reason, 'clone side: our own build');
  assert.equal(del.stage, 8);
});

// A stack that inserts the newest item first: the trace must keep watching the toast it started
// with, not whichever element is first in the document after the second click.
sub('a trace stays on the element it first found when a newer match is inserted ahead of it', {}, async () => {
  const run = siteRun(site.url);
  const file = writeScenario(run, { id: 'pin', start: '/?order=newest-first', viewports: ['desktop'],
    aliases: { toast: { source: '[data-toast-source]', clone: '[data-toast]' } },
    steps: [
      { do: 'trace', name: 'first-toast', on: '@toast', props: ['transform', 'opacity'],
        trigger: { do: 'click', on: 'text=Render a toast' }, interrupt: { at: 0.3 }, max_ms: 1500 },
      { do: 'probe', name: 'order', js: "[...document.querySelectorAll('[data-toast]')].map((t) => t.textContent)" },
    ] });
  const r = await yoinkAsync(['drive', file, '--run', run], { env: ENV });
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.deepEqual(readJson(path.join(run, 'screens', 'probes', 'order.desktop.json')).value, ['Toast number 2', 'Toast number 1']);
  const t = readJson(path.join(run, 'screens', 'motion', 'first-toast.desktop.trace.json'));
  // The first toast keeps fading in through the second click. Had the trace switched to the newer
  // toast, its opacity would have dropped back to the start.
  const opacity = t.samples.map((s) => Number(s.values.opacity));
  const drops = opacity.filter((v, i) => i > 0 && v < opacity[i - 1] - 0.05);
  assert.deepEqual(drops, [], `opacity never falls back: ${opacity.join(' ')}`);
  assert.equal(opacity.at(-1), 1);
  assert.equal(t.duration_ms, 400);
});

sub('a new viewport starts without the previous visitor’s cookies or local storage', {}, async () => {
  const run = siteRun(site.url);
  const file = writeScenario(run, { id: 'visits', start: '/', viewports: ['desktop', 'phone'], steps: [
    { do: 'probe', name: 'before', js: '[localStorage.getItem("banner"), document.cookie]' },
    { do: 'probe', name: 'dismiss', js: '(localStorage.setItem("banner", "closed"), document.cookie = "seen=yes")' },
    { do: 'navigate', url: '/about' },
    { do: 'probe', name: 'after', js: '[localStorage.getItem("banner"), document.cookie]' },
  ] });
  const r = await yoinkAsync(['drive', file, '--run', run], { env: ENV });
  assert.equal(r.code, 0, r.stdout + r.stderr);
  for (const vp of ['desktop', 'phone']) {
    const probe = (name) => readJson(path.join(run, 'screens', 'probes', `${name}.${vp}.json`)).value;
    assert.deepEqual(probe('before'), [null, ''], vp);
    assert.deepEqual(probe('after'), ['closed', 'seen=yes'], vp);
  }
});

sub('a drag trace separates the pointer movement from the animation on release', {}, async () => {
  const run = siteRun(site.url);
  const file = writeScenario(run, { id: 'drag-release', start: '/danger', viewports: ['desktop'], steps: [
    { do: 'probe', name: 'setup', js: `(() => {
      const pad = document.querySelector('#pad');
      pad.onpointermove = e => { if (e.buttons) pad.style.transform = 'translateX(30px)'; };
      pad.onpointerup = () => pad.animate([{ transform: 'translateX(30px)' }, { transform: 'translateX(80px)' }],
        { duration: 250, fill: 'forwards' });
    })()` },
    { do: 'trace', name: 'release', on: '#pad', props: ['transform'],
      // Hold beyond the 200 ms quiet window, with only one visual change
      // before release. The animation must still be measured.
      trigger: { do: 'drag', from: '#pad', by: { dx: 60 }, steps: 8, ms: 360 } },
  ] });
  const r = await yoinkAsync(['drive', file, '--run', run], { env: ENV });
  assert.equal(r.code, 0, r.stdout + r.stderr);
  const trace = readJson(path.join(run, 'screens', 'motion', 'release.desktop.trace.json'));
  assert.equal(trace.duration_ms, 250);
  assert.ok(trace.start_ms >= 330, `release began after the drag, got ${trace.start_ms}ms`);
  assert.ok(trace.samples.some(s => s.t < trace.start_ms && s.values.transform.endsWith(', 30, 0)')));
});

// Client-side routers call pushState or replaceState, often right after load. Chrome reports that
// as loading that starts and stops with no load event; drive must not wait for one.
sub('a same-document navigation does not stall the next step', {}, async () => {
  const run = siteRun(site.url);
  const file = writeScenario(run, { id: 'spa', start: '/', viewports: ['desktop'], steps: [
    { do: 'probe', name: 'push', js: "(history.pushState({}, '', '/?tab=2'), history.replaceState({}, '', '/?tab=3'), location.search)" },
    { do: 'wait', ms: 200 },
    { do: 'shot', screen: 'home', state: 'after-route-change' },
    { do: 'click', on: 'text=Render a toast' },
    { do: 'probe', name: 'toasts', js: "document.querySelectorAll('[role=status] li').length" },
  ] });
  const started = Date.now();
  const r = await yoinkAsync(['drive', path.relative(run, file), '--run', run], { env: ENV });
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.ok(Date.now() - started < 25000, 'a route change must not cost a 30 second load wait');
  assert.ok(fs.existsSync(path.join(run, 'screens', 'shots', 'home.after-route-change.desktop.png')));
  assert.equal(readJson(path.join(run, 'screens', 'probes', 'toasts.desktop.json')).value, 1);
});

// An interruption half-way: the toast's transition carries on (a step like any other), the bar's
// keyframe animation restarts from zero (a jump of about half its travel). And a trace of a stack's
// front card, which never moves, says so and records no duration.
sub('interrupted traces measure the jump; a trace that sees nothing move warns and exits 0', { skip: NO_CHROME }, async () => {
  const run = siteRun(site.url);
  const file = writeScenario(run, { id: 'traces', start: '/', viewports: ['desktop'],
    aliases: { toast: { source: '[data-toast-source]', clone: '[data-toast]' } }, steps: [
      { do: 'trace', name: 'toast-again', on: '@toast', trigger: { do: 'click', on: 'text=Render a toast' }, interrupt: { at: 0.3 }, max_ms: 1500 },
      { do: 'navigate', url: '/motion' },
      { do: 'trace', name: 'bar-restart', on: '#bar', trigger: { do: 'click', on: 'text=Play' }, interrupt: { at_ms: 500 }, max_ms: 3000 },
      { do: 'trace', name: 'stack-expand', on: '[data-card]', trigger: { do: 'click', on: 'text=Expand' }, max_ms: 800 },
    ] });
  const r = await yoinkAsync(['drive', file, '--run', run], { env: ENV });
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.match(r.stderr, /warning: trace stack-expand: nothing changed on the first of 3 elements matching \[data-card\]; select the one that moves/);
  const trace = (n) => readJson(path.join(run, 'screens', 'motion', `${n}.desktop.trace.json`));
  const toast = trace('toast-again');
  assert.ok(toast.interrupt.at_ms >= 100 && toast.interrupt.at_ms < 400, `at ${toast.interrupt.at_ms}`);
  assert.ok(toast.interrupt.jump < 0.25, `a transition that carries on jumps little: ${toast.interrupt.jump}`);
  assert.equal(toast.duration_ms, 400);
  const bar = trace('bar-restart');
  assert.ok(bar.interrupt.at_ms >= 500 && bar.interrupt.at_ms < 900, `at ${bar.interrupt.at_ms}`);
  assert.ok(bar.interrupt.jump > 0.35, `a restart jumps back: ${bar.interrupt.jump}`);
  assert.ok(bar.samples.at(-1).t > bar.interrupt.at_ms + 900, 'sampling continued until the restarted motion settled');
  const stack = trace('stack-expand');
  assert.equal(stack.changed, false);
  assert.equal(stack.duration_ms, null);
  assert.equal('changed' in toast, false);
  const caps = readJsonl(path.join(run, 'screens', 'captures.jsonl'));
  const cap = caps.find((c) => c.id === 'stack-expand.desktop');
  assert.equal(cap.changed, false);
  assert.equal(cap.duration_ms, null);
  assert.equal(readJsonl(path.join(run, 'actions.jsonl')).filter((e) => e.action === 'click').length, 5, 'each interruption is a logged action');
});

test('drive on the fixture site', { skip: NO_CHROME, concurrency: 2 }, async (t) => {
  site = await startSite();
  t.after(() => site.close());
  await Promise.all(subs.map(([name, opts, fn]) => t.test(name, opts, fn)));
});

test('bad scenarios are usage errors', async () => {
  const run = siteRun('http://127.0.0.1:9');
  const check = (scenario, re) => {
    const file = writeScenario(run, scenario);
    assert.throws(() => loadScenario(file), (err) => err.exitCode === 2 && re.test(err.message), JSON.stringify(scenario));
  };
  const bad = [
    [{ id: 'x', steps: [] }, /non-empty list/],
    [{ id: 'x', steps: [{ do: 'explode' }] }, /unknown "do"/],
    [{ id: 'x', steps: [{ do: 'shot', screen: 'a' }] }, /needs "state"/],
    [{ id: 'x', steps: [{ do: 'trace', name: 't', on: 'a', trigger: { do: 'shot' } }] }, /trigger must be an acting step/],
    [{ id: 'x', steps: [{ do: 'click', on: 'a', class: 'nuke' }] }, /class "nuke"/],
  ];
  for (const [scenario, re] of bad) check(scenario, re);
  // Through the CLI, once: a viewport the target does not define.
  const file = writeScenario(run, { id: 'x', viewports: ['tablet'], steps: [{ do: 'probe', name: 'p', js: '1' }] });
  const r = await yoinkAsync(['drive', file, '--run', run], { env: ENV });
  assert.equal(r.code, 2);
  assert.match(r.stderr, /^yoink: viewport "tablet" is not defined in target.yaml/);
});

test('interrupt jump: the largest step around the interruption as a share of the travel; bad interrupts are usage errors', () => {
  const at = (t, x) => ({ t, values: { transform: x === 0 ? 'none' : `matrix(1, 0, 0, 1, ${x}, 0)`, opacity: '1' } });
  const smooth = [0, 16, 32, 48, 64, 80, 96, 112].map((t) => at(t, t));
  assert.equal(interruptJump(smooth, 50), 0.143);
  const restart = [at(0, 0), at(16, 20), at(32, 40), at(48, 60), at(64, 0), at(80, 20), at(96, 100)];
  assert.equal(interruptJump(restart, 60), 0.8);
  assert.equal(interruptJump(restart, 1000), 0, 'nothing in the window');
  assert.equal(interruptJump([], 10), null);

  const run = siteRun('http://127.0.0.1:9');
  const base = { do: 'trace', name: 't', on: 'a', trigger: { do: 'click', on: 'b' } };
  for (const [interrupt, re] of [[{}, /exactly one of/], [{ at: 0.3, at_ms: 10 }, /exactly one of/], [{ at: 2 }, /between 0 and 1/],
    [{ at_ms: 10, trigger: { do: 'shot' } }, /trigger must be an acting step/]]) {
    const file = writeScenario(run, { id: 'x', steps: [{ ...base, interrupt }] });
    assert.throws(() => loadScenario(file), (err) => err.exitCode === 2 && re.test(err.message), JSON.stringify(interrupt));
  }
});

test('trace summary: declared timing wins, else the first and last changed samples', () => {
  const samples = [0, 16, 33, 50, 66].map((t, i) => ({ t, values: { opacity: String(Math.min(1, i * 0.3)) } }));
  const declared = [{ property: 'opacity', type: 'CSSTransition', duration_ms: 400, delay_ms: 0, easing: 'ease', iterations: 1 },
    { property: 'color', type: 'CSSTransition', duration_ms: 900, delay_ms: 0, easing: 'linear', iterations: 1 }];
  assert.deepEqual(summariseTrace({ samples, declared, firstChange: 16, lastChange: 66 }, ['opacity']),
    { start_ms: 0, end_ms: 400, duration_ms: 400, easing: 'ease' });
  assert.deepEqual(summariseTrace({ samples, declared: [], firstChange: 16, lastChange: 66 }, ['opacity']),
    { start_ms: 0, end_ms: 66, duration_ms: 66, easing: null });
  assert.deepEqual(summariseTrace({ samples, declared: [], firstChange: null, lastChange: null }, ['opacity']),
    { start_ms: null, end_ms: null, duration_ms: null, easing: null });
  // Sample times are rounded to 0.01 ms; a first change a hair above its own sample's rounded time
  // must still start at the frame before that sample, not one frame later.
  const fine = [0, 16.67, 33.33, 50].map((t, i) => ({ t, values: { opacity: String(i * 0.3) } }));
  assert.equal(summariseTrace({ samples: fine, declared, firstChange: 16.674, lastChange: 50 }, ['opacity']).start_ms, 0);
  assert.equal(summariseTrace({ samples: fine, declared, firstChange: 16.666, lastChange: 50 }, ['opacity']).start_ms, 0);
});

test('no Chrome started by these tests is left running', { skip: NO_CHROME }, () => {
  assert.deepEqual(ours(), []);
  assert.deepEqual(fs.readdirSync(CHILD_TMP).filter((n) => n.startsWith('yoink-chrome-')), [], 'every profile removed');
});
