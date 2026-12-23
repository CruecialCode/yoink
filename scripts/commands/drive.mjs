import fs from 'node:fs';
import path from 'node:path';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { ensureDir, readJson, sha256File, writeBytes, writeJson } from '../lib/fsx.mjs';
import { findRun, loadTarget, paths, rel, sideDir } from '../lib/run.mjs';
import { CLASSES, classify, logAction } from '../lib/safety.mjs';
import { scrubJson, scrubText } from '../lib/secrets.mjs';
import { stageNumber } from '../lib/stages.mjs';
import { emit, note } from '../lib/out.mjs';
import { attach, delay, launchChrome, openPage, pickTarget, waitEvent } from '../lib/cdp.mjs';
import { compile, query, resolve, withLib } from '../lib/selectors.mjs';
import { pressChord } from '../lib/keys.mjs';
import { attachNetLog, originOf, READ_METHODS, stripUrl } from '../lib/netlog.mjs';
import { buildManifest, registerCapture } from './manifest.mjs';

export const usage = `Y drive <scenario.json> [--side source|clone] [--base-url URL] [--viewport ID]... [--account ID]
        [--attach <endpoint> [--target-id ID]] [--headed] [--chrome PATH] [--keep-going] [--run D] [--json]
Finds the scenario in the working directory, the run, or screens/scenarios/ by name.
Each viewport starts in a fresh browser context. Every acting step is classified and logged to
actions.jsonl before it runs. A blocked step fails the pass (exit 1).
Writes shots, text, traces, frames and probes to screens/ (source) or
clone-screens/ (clone), appends captures.jsonl, logs requests to raw/net/<scenario>.<side>.jsonl,
and rebuilds the manifest. --keep-going runs the remaining steps after a failure, still exiting 1.
With --attach it drives a page already open in a running browser or Electron app: the viewport is
the window's own, nothing is closed, and it navigates to the scenario's start only with --base-url.`;

const ACTING = new Set(['navigate', 'hover', 'click', 'focus', 'press', 'release', 'key', 'type', 'scroll', 'drag']);
const STEPS = new Set([...ACTING, 'shot', 'wait', 'trace', 'record', 'probe', 'emulate', 'resize']);
const INSTRUMENT = 'yoink-drive';
const CARET_CSS = '*{caret-color:transparent!important}';
const SETTLE_MS = 3000;

class StepFailure extends Error {
  constructor(message, { blocked = false } = {}) {
    super(message);
    this.blocked = blocked;
  }
}

// ---------------------------------------------------------------------------------------------
// Scenario validation

function need(step, i, ...fields) {
  for (const f of fields) {
    if (step[f] === undefined || step[f] === null || step[f] === '') {
      throw new YoinkError(`step ${i + 1} (${step.do}) needs "${f}"`, 2);
    }
  }
}

function validateStep(step, i, { nested = false } = {}) {
  if (!step || typeof step !== 'object' || Array.isArray(step)) throw new YoinkError(`step ${i + 1} is not an object`, 2);
  if (!STEPS.has(step.do)) throw new YoinkError(`step ${i + 1}: unknown "do": ${JSON.stringify(step.do)} (one of ${[...STEPS].join(', ')})`, 2);
  if (step.class !== undefined && !CLASSES.includes(step.class)) {
    throw new YoinkError(`step ${i + 1}: class "${step.class}" is not one of ${CLASSES.join(', ')}`, 2);
  }
  if (step.only !== undefined && !Array.isArray(step.only)) throw new YoinkError(`step ${i + 1}: "only" must be a list of viewport ids`, 2);
  switch (step.do) {
    case 'navigate': need(step, i, 'url'); break;
    case 'shot': need(step, i, 'screen', 'state'); break;
    case 'hover': case 'click': case 'focus': case 'press': need(step, i, 'on'); break;
    case 'key': need(step, i, 'keys'); break;
    case 'type': need(step, i, 'on'); if (typeof step.text !== 'string') throw new YoinkError(`step ${i + 1} (type) needs "text"`, 2); break;
    case 'scroll':
      if (step.to === undefined && step.y === undefined && step.by === undefined) throw new YoinkError(`step ${i + 1} (scroll) needs "to", "y" or "by"`, 2);
      break;
    case 'drag':
      need(step, i, 'from');
      if (step.to === undefined && step.by === undefined) throw new YoinkError(`step ${i + 1} (drag) needs "to" or "by"`, 2);
      break;
    case 'wait':
      if (step.ms === undefined && step.for === undefined && !step.idle) throw new YoinkError(`step ${i + 1} (wait) needs "ms", "for" or "idle"`, 2);
      break;
    case 'trace': case 'record':
      need(step, i, 'name', 'trigger');
      if (step.do === 'trace') need(step, i, 'on');
      if (step.do === 'record') need(step, i, 'ms');
      if (nested) throw new YoinkError(`step ${i + 1}: a ${step.do} cannot be a trigger`, 2);
      if (!ACTING.has(step.trigger?.do)) throw new YoinkError(`step ${i + 1} (${step.do}): the trigger must be an acting step (${[...ACTING].join(', ')})`, 2);
      validateStep(step.trigger, i, { nested: true });
      if (step.do === 'trace' && step.interrupt !== undefined) validateInterrupt(step.interrupt, i);
      break;
    case 'probe': need(step, i, 'name', 'js'); break;
    case 'emulate': need(step, i, 'media'); break;
    case 'resize': need(step, i, 'width', 'height'); break;
    default: break;
  }
  for (const f of ['name', 'screen', 'state']) {
    if (step[f] !== undefined && !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(String(step[f]))) {
      throw new YoinkError(`step ${i + 1}: ${f} "${step[f]}" may hold only letters, digits, - and _`, 2);
    }
  }
}

function validateInterrupt(it, i) {
  const bad = (why) => new YoinkError(`step ${i + 1} (trace): interrupt ${why}`, 2);
  if (!it || typeof it !== 'object' || Array.isArray(it)) throw bad('must be an object: {"at": 0.3} or {"at_ms": 120}');
  const hasAt = it.at !== undefined;
  const hasMs = it.at_ms !== undefined;
  if (hasAt === hasMs) throw bad('needs exactly one of "at" (a share of the declared duration) or "at_ms"');
  if (hasAt && !(Number.isFinite(it.at) && it.at > 0 && it.at < 1)) throw bad('"at" must be a number between 0 and 1');
  if (hasMs && !(Number.isFinite(it.at_ms) && it.at_ms >= 0)) throw bad('"at_ms" must be a number of milliseconds');
  if (it.trigger !== undefined) {
    if (!ACTING.has(it.trigger?.do)) throw bad(`trigger must be an acting step (${[...ACTING].join(', ')})`);
    validateStep(it.trigger, i, { nested: true });
  }
}

export function loadScenario(file) {
  const s = readJson(file);
  if (!s || typeof s !== 'object' || Array.isArray(s)) throw new YoinkError(`${file}: a scenario is a JSON object`, 2);
  if (typeof s.id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(s.id)) throw new YoinkError(`${file}: "id" must be a simple name (letters, digits, -, _)`, 2);
  if (!Array.isArray(s.steps) || !s.steps.length) throw new YoinkError(`${file}: "steps" must be a non-empty list`, 2);
  s.steps.forEach((step, i) => validateStep(step, i));
  if (s.aliases !== undefined && (typeof s.aliases !== 'object' || Array.isArray(s.aliases))) throw new YoinkError(`${file}: "aliases" must be an object`, 2);
  return s;
}

// ---------------------------------------------------------------------------------------------
// The gate for each acting step

function describeEl(el) {
  if (!el) return null;
  const clean = (s) => scrubText(String(s || '')).text.slice(0, 120);
  return { role: el.role || el.tag || null, name: clean(el.name), text: clean(el.text) };
}

function gateStep(P, step, { action, on = null, element = null, keys = null, url = null }) {
  const cls = step.class || 'read';
  const label = step.label ?? null;
  const base = {
    stage: P.stage, instrument: INSTRUMENT, target: stripUrl(url || P.currentUrl || P.base), action, on,
  };
  const el = describeEl(element);
  let entry;
  if (P.side === 'clone') {
    entry = logAction(P.runDir, {
      ...base, account: 'clone', class: cls, decision: 'allowed', reason: 'clone side: our own build',
      label, ack: step.ack ?? null, ...(keys ? { keys } : {}), ...(el ? { element: el } : {}),
    });
  } else {
    // The tripwire also reads what the element says, so a "Delete account" button is caught
    // whatever the step's label claims.
    const seen = el ? `${el.role || ''} "${el.name}" ${el.text}` : '';
    const v = classify({
      class: cls, account: P.account, label: [label, seen].filter(Boolean).join(' | '), on, keys, ack: step.ack,
    }, P.target);
    entry = logAction(P.runDir, {
      ...base, account: v.account, class: v.class, decision: v.decision, reason: v.reason,
      label, ack: typeof step.ack === 'string' && step.ack.trim() ? step.ack : null,
      ...(keys ? { keys } : {}), ...(el ? { element: el } : {}),
    });
  }
  if (entry.decision !== 'allowed') throw new StepFailure(`blocked: ${entry.reason}`, { blocked: true });
  return entry;
}

function blockNavigation(P, step, url, why) {
  logAction(P.runDir, {
    stage: P.stage, instrument: INSTRUMENT, account: P.side === 'clone' ? 'clone' : P.account,
    target: stripUrl(url), action: 'navigate', on: stripUrl(url), class: step?.class || 'read',
    decision: 'blocked', reason: why, label: step?.label ?? null, ack: null,
  });
  throw new StepFailure(`blocked: ${why}`, { blocked: true });
}

function absoluteUrl(P, url) {
  try {
    return new URL(String(url), P.base).href;
  } catch {
    throw new StepFailure(`bad url ${url}`);
  }
}

function checkOrigin(P, step, url) {
  const origin = originOf(url);
  if (!origin || !P.origins.has(origin)) {
    blockNavigation(P, step, url, `navigation outside the target's origins: ${origin || url}`);
  }
}

// ---------------------------------------------------------------------------------------------
// Page helpers

const SETTLE_JS = `(async () => {
  await document.fonts.ready;
  const end = performance.now() + ${SETTLE_MS};
  const busy = () => document.getAnimations().some((a) => {
    if (a.playState !== 'running' && a.playState !== 'pending') return false;
    const t = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : null;
    return t && Number.isFinite(t.endTime);
  });
  while (busy() && performance.now() < end) await new Promise((r) => setTimeout(r, 30));
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return true;
})()`;

async function settle(page) {
  await page.evaluate(SETTLE_JS, { awaitPromise: true });
}

async function afterLoad(page) {
  await page.evaluate(`(async () => {
    if (document.readyState !== 'complete') await new Promise((r) => addEventListener('load', r, { once: true }));
    await document.fonts.ready;
    return true;
  })()`, { awaitPromise: true });
}

async function waitNavigation(P) {
  if (!P.loading) return;
  const l = P.loading;
  P.loading = null;
  await l;
  await afterLoad(P.page);
}

async function mouse(page, type, x, y, extra = {}) {
  await page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', ...extra });
}

async function point(P, where) {
  if (where && typeof where === 'object' && Number.isFinite(where.x) && Number.isFinite(where.y)) {
    return { x: where.x, y: where.y, element: null, on: `${where.x},${where.y}` };
  }
  const el = await resolve(P.page, where, P.aliases, P.side);
  return { x: el.x, y: el.y, element: el, on: String(where) };
}

function pageRoute(url) {
  try {
    return new URL(url).pathname;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------------
// Steps

const ACT = {
  async navigate(P, step) {
    const url = absoluteUrl(P, step.url);
    checkOrigin(P, step, url);
    gateStep(P, step, { action: 'navigate', on: stripUrl(url), url });
    await P.page.goto(url);
    P.loading = null;
    await afterLoad(P.page);
  },

  async hover(P, step) {
    const el = await resolve(P.page, step.on, P.aliases, P.side);
    gateStep(P, step, { action: 'hover', on: step.on, element: el });
    await mouse(P.page, 'mouseMoved', el.x, el.y, { button: 'none' });
  },

  async click(P, step) {
    const el = await resolve(P.page, step.on, P.aliases, P.side);
    gateStep(P, step, { action: 'click', on: step.on, element: el });
    await mouse(P.page, 'mouseMoved', el.x, el.y, { button: 'none' });
    await mouse(P.page, 'mousePressed', el.x, el.y, { clickCount: 1, buttons: 1 });
    await mouse(P.page, 'mouseReleased', el.x, el.y, { clickCount: 1, buttons: 0 });
  },

  async focus(P, step) {
    const el = await resolve(P.page, step.on, P.aliases, P.side);
    gateStep(P, step, { action: 'focus', on: step.on, element: el });
    await P.page.evaluate(withLib('(Y.last.focus({ focusVisible: true }), true)'));
  },

  async press(P, step) {
    const el = await resolve(P.page, step.on, P.aliases, P.side);
    gateStep(P, step, { action: 'press', on: step.on, element: el });
    await mouse(P.page, 'mouseMoved', el.x, el.y, { button: 'none' });
    await mouse(P.page, 'mousePressed', el.x, el.y, { clickCount: 1, buttons: 1 });
    P.pressed = { x: el.x, y: el.y };
  },

  async release(P, step) {
    let at = P.pressed;
    let el = null;
    if (step.on) {
      el = await resolve(P.page, step.on, P.aliases, P.side, { scroll: false });
      at = { x: el.x, y: el.y };
    }
    if (!at) throw new StepFailure('release without a press');
    gateStep(P, step, { action: 'release', on: step.on ?? null, element: el });
    await mouse(P.page, 'mouseReleased', at.x, at.y, { clickCount: 1, buttons: 0 });
    P.pressed = null;
  },

  async key(P, step) {
    const keys = Array.isArray(step.keys) ? step.keys.map(String) : [String(step.keys)];
    // Enter or Space on a focused "Delete" button is a click on it: let the tripwire see it.
    const focused = await P.page.evaluate(withLib(`(() => {
      const el = document.activeElement;
      return el && el !== document.body && el !== document.documentElement ? Y.describe(el) : null;
    })()`));
    gateStep(P, step, { action: 'key', on: step.on ?? null, element: focused, keys });
    for (const k of keys) await pressChord(P.page, k);
  },

  async type(P, step) {
    const el = await resolve(P.page, step.on, P.aliases, P.side);
    gateStep(P, step, { action: 'type', on: step.on, element: el });
    await P.page.evaluate(withLib('(Y.last.focus(), true)'));
    await P.page.send('Input.insertText', { text: step.text });
  },

  async scroll(P, step) {
    const on = step.to ?? step.in ?? null;
    gateStep(P, step, { action: 'scroll', on: on ? String(on) : `y=${step.y ?? ''} by=${JSON.stringify(step.by ?? null)}` });
    const sel = (s) => JSON.stringify(compile(s, P.aliases, P.side));
    const by = typeof step.by === 'object' && step.by ? { dx: step.by.dx || 0, dy: step.by.dy || 0 } : { dx: 0, dy: Number(step.by) || 0 };
    const ok = await P.page.evaluate(withLib(`(() => {
      const box = ${step.in ? `Y.find(${sel(step.in)})` : 'null'};
      if (${step.in ? 'true' : 'false'} && !box) return 'no element matches the scroll container';
      const scroller = box || document.scrollingElement || document.documentElement;
      ${step.to !== undefined ? `const t = Y.find(${sel(step.to)}); if (!t) return 'no visible element matches the scroll target'; t.scrollIntoView({ block: 'start', behavior: 'instant' });` : ''}
      ${step.y !== undefined ? `scroller.scrollTo({ top: ${Number(step.y)}, behavior: 'instant' });` : ''}
      ${step.by !== undefined ? `scroller.scrollBy({ left: ${by.dx}, top: ${by.dy}, behavior: 'instant' });` : ''}
      return true;
    })()`));
    if (ok !== true) throw new StepFailure(`${ok}: ${step.to ?? step.in}`);
    await P.page.evaluate('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))', { awaitPromise: true });
  },

  async drag(P, step) {
    const from = await point(P, step.from);
    gateStep(P, step, { action: 'drag', on: from.on, element: from.element });
    let to;
    if (step.to !== undefined) to = await point(P, step.to);
    else to = { x: from.x + (Number(step.by.dx) || 0), y: from.y + (Number(step.by.dy) || 0) };
    const steps = Math.max(1, Math.round(Number(step.steps) || 20));
    const ms = Math.max(0, Number(step.ms ?? 300));
    const touch = step.pointer === 'touch';
    const at = (i) => ({ x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps });
    const t = (type, p) => P.page.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    if (touch) await t('touchStart', from);
    else {
      await mouse(P.page, 'mouseMoved', from.x, from.y, { button: 'none' });
      await mouse(P.page, 'mousePressed', from.x, from.y, { clickCount: 1, buttons: 1 });
    }
    const t0 = Date.now();
    for (let i = 1; i <= steps; i++) {
      const due = t0 + (ms * i) / steps;
      const wait = due - Date.now();
      if (wait > 0) await delay(wait);
      const p = at(i);
      if (touch) await t('touchMove', p);
      else await mouse(P.page, 'mouseMoved', p.x, p.y, { buttons: 1 });
    }
    if (step.hold) {
      P.pressed = { x: to.x, y: to.y };
      return;
    }
    if (touch) await t('touchEnd', null);
    else await mouse(P.page, 'mouseReleased', to.x, to.y, { clickCount: 1, buttons: 0 });
  },
};

async function runTrigger(P, step) {
  await ACT[step.do](P, step);
}

async function shot(P, step, index) {
  await settle(P.page);
  const id = `${step.screen}.${step.state}.${P.vp.id}`;
  let clip = null;
  if (step.clip) {
    const pad = Number(step.pad) || 0;
    let box;
    if (typeof step.clip === 'object') box = { x: Number(step.clip.x), y: Number(step.clip.y), w: Number(step.clip.w), h: Number(step.clip.h) };
    else box = (await resolve(P.page, step.clip, P.aliases, P.side, { scroll: false })).page_box;
    const size = await P.page.evaluate('({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight })');
    const x = Math.max(0, Math.floor(box.x - pad));
    const y = Math.max(0, Math.floor(box.y - pad));
    const x2 = Math.min(size.w, Math.ceil(box.x + box.w + pad));
    const y2 = Math.min(size.h, Math.ceil(box.y + box.h + pad));
    if (x2 <= x || y2 <= y) throw new StepFailure(`clip ${JSON.stringify(step.clip)} is empty or off the page`);
    clip = { x, y, w: x2 - x, h: y2 - y };
  }
  const png = await P.page.screenshot({ clip, full: !!step.full && !clip });
  let textClip = clip;
  if (!clip && !step.full) {
    textClip = await P.page.evaluate('({ x: scrollX, y: scrollY, w: innerWidth, h: innerHeight })');
  }
  const text = await P.page.evaluate(withLib(`Y.visibleText(${JSON.stringify(textClip)})`));
  const shotFile = path.join(P.dir, 'shots', `${id}.png`);
  const textFile = path.join(P.dir, 'text', `${id}.json`);
  writeBytes(shotFile, png);
  writeJson(textFile, text.map((t) => ({ ...t, text: scrubText(t.text).text })));
  const url = await P.page.evaluate('location.href');
  return registerCapture(P.runDir, P.side, {
    kind: 'shot', id, screen: step.screen, state: step.state, viewport: P.vp.id,
    file: rel(P.runDir, shotFile), url: stripUrl(url), route: pageRoute(url),
    width: png.readUInt32BE(16), height: png.readUInt32BE(20), dpr: P.vp.dpr ?? 1, clip,
    text: rel(P.runDir, textFile), instrument: INSTRUMENT, scenario: P.scenario.id, step: index + 1,
    ts: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'), sha256: sha256File(shotFile),
  });
}

// The sampler runs in the page: every animation frame it reads the requested computed properties
// and the box of the first element matching the selector, until nothing has changed for 200 ms
// after the first change, or max_ms.
// The input event that marks t = 0 for each kind of trigger; without one, the moment of arming.
const TRIGGER_EVENTS = {
  click: ['pointerdown', 'mousedown'], press: ['pointerdown', 'mousedown'], release: ['pointerup', 'mouseup'],
  drag: ['pointerdown', 'mousedown', 'touchstart'], hover: ['pointerover', 'mouseover', 'mousemove'],
  focus: ['focusin'], key: ['keydown'], type: ['beforeinput', 'input'], scroll: ['scroll'], navigate: [],
};

// With an interrupt, the sampler holds off the quiet stop until the interruption has fired: it
// resolves T.due when the moment comes (at_ms, or a share of the longest declared duration), drive
// fires the second trigger, and the quiet stop then counts from the later of the last change and
// the interruption.
function samplerSource(sel, props, maxMs, subtree, triggerDo, interrupt = null) {
  return withLib(`(() => {
    const sel = ${JSON.stringify(sel)};
    const props = ${JSON.stringify(props)};
    const maxMs = ${Number(maxMs)};
    const I = ${JSON.stringify(interrupt ? { at: interrupt.at ?? null, at_ms: interrupt.at_ms ?? null } : null)};
    const QUIET = 200;
    const T = { t0: performance.now(), samples: [], declared: [], armed: false };
    const seen = new Set();
    let last = null, firstChange = null, lastChange = null;
    // Once the element is found, keep watching that node. Looking it up again every frame would
    // switch to a different element the moment a newer match is inserted ahead of it (a stack
    // that puts the newest toast first), and the trace would then show a jump that never happened.
    let pinned = null;
    const rnd = (n) => Math.round(n * 100) / 100;
    const onInput = (e) => { if (T.armed && !T.fromEvent) { T.t0 = e.timeStamp; T.fromEvent = true; } };
    for (const t of ${JSON.stringify(TRIGGER_EVENTS[triggerDo] || [])}) addEventListener(t, onInput, { capture: true, passive: true });
    // A stationary pointer can hold a drag past QUIET. Count settling
    // from release so a gesture's first move cannot hide the drop motion.
    const drag = ${JSON.stringify(triggerDo === 'drag')};
    let release = null;
    const endDrag = e => {
      if (T.armed && T.fromEvent && release === null) release = e.timeStamp - T.t0;
    };
    const endEvents = ['pointerup','pointercancel','mouseup','touchend','touchcancel'];
    if (drag) for (const name of endEvents) addEventListener(name, endDrag, { capture: true, passive: true });
    T.arm = () => { T.t0 = performance.now(); T.armed = true; };
    let dueResolve = null;
    if (I) {
      T.interrupt = { at_ms: null, signalled: false, marked: false, fromEvent: false };
      T.due = new Promise((r) => { dueResolve = r; });
      T.markInterrupt = () => { T.interrupt.marked = true; T.interrupt.at_ms = performance.now() - T.t0; return true; };
      const onInterrupt = (e) => {
        if (T.interrupt.marked && !T.interrupt.fromEvent) { T.interrupt.at_ms = e.timeStamp - T.t0; T.interrupt.fromEvent = true; }
      };
      for (const t of ${JSON.stringify(TRIGGER_EVENTS[interrupt?.trigger?.do ?? triggerDo] || [])}) addEventListener(t, onInterrupt, { capture: true, passive: true });
    }
    const dueAt = () => {
      if (I.at_ms !== null) return I.at_ms;
      const ds = T.declared.filter((d) => d.iterations !== 'infinite' && Number.isFinite(d.duration_ms)
        && (!d.property || d.property === 'all' || props.includes(d.property)));
      if (!ds.length) return null;
      const d = ds.sort((a, b) => (b.duration_ms + b.delay_ms) - (a.duration_ms + a.delay_ms))[0];
      return (d.start_ms ?? d.delay_ms) + I.at * d.duration_ms;
    };
    T.finished = new Promise((resolve) => {
      const tick = (now) => {
        if (!T.armed) { requestAnimationFrame(tick); return; }
        const t = now - T.t0;
        if (!pinned || !pinned.isConnected) pinned = Y.find(sel, { visibleOnly: false });
        const el = pinned;
        if (el && t >= 0) {
          const cs = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          const values = {};
          for (const p of props) values[p] = cs.getPropertyValue(p);
          values.rect = { x: rnd(r.left), y: rnd(r.top), w: rnd(r.width), h: rnd(r.height) };
          const key = JSON.stringify(values);
          if (last !== null && key !== last) { if (firstChange === null) firstChange = t; lastChange = t; }
          last = key;
          T.samples.push({ t: rnd(t), values });
          for (const a of el.getAnimations({ subtree: ${subtree ? 'true' : 'false'} })) {
            const timing = a.effect ? a.effect.getTiming() : {};
            let easing = timing.easing;
            if ((!easing || easing === 'linear') && a.effect && a.effect.getKeyframes) {
              const k = a.effect.getKeyframes();
              if (k.length && k[0].easing && k[0].easing !== 'linear') easing = k[0].easing;
            }
            const d = {
              property: a.transitionProperty || null, name: a.animationName || null,
              type: a.constructor && a.constructor.name || 'Animation',
              duration_ms: typeof timing.duration === 'number' ? timing.duration : null,
              delay_ms: timing.delay || 0, easing: easing || null,
              iterations: timing.iterations === Infinity ? 'infinite' : (timing.iterations ?? 1),
            };
            const k = JSON.stringify(d);
            if (!seen.has(k)) {
              seen.add(k);
              // A gesture may have moved the element before the animation took over.
              if (a.timeline === document.timeline && a.playbackRate === 1 && Number.isFinite(a.currentTime)) {
                d.start_ms = rnd(t - a.currentTime + d.delay_ms);
              }
              T.declared.push(d);
            }
          }
        }
        if (I && !T.interrupt.signalled) {
          const due = dueAt();
          if (due !== null && t >= due) { T.interrupt.signalled = true; dueResolve(true); }
        }
        const holding = (drag && release === null) || (I && !T.interrupt.marked);
        const settled = firstChange !== null && t - Math.max(lastChange, release ?? -Infinity, I && T.interrupt.at_ms !== null ? T.interrupt.at_ms : -Infinity) >= QUIET;
        const quiet = !holding && settled;
        if (quiet || t >= maxMs) {
          if (drag) for (const name of endEvents) removeEventListener(name, endDrag, true);
          T.found = !!el || T.samples.length > 0;
          T.firstChange = firstChange;
          T.lastChange = lastChange;
          if (I && !T.interrupt.signalled) { T.interrupt.signalled = true; dueResolve(false); }
          resolve({ samples: T.samples, declared: T.declared, firstChange, lastChange, found: T.found, stoppedBy: quiet ? 'quiet' : 'max_ms',
            interrupt: I ? { at_ms: T.interrupt.marked ? T.interrupt.at_ms : null } : null });
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    window.__yoinkTrace = T;
    return true;
  })()`);
}

// duration and easing from the declared animation when there is one (the longest among the traced
// properties), else from the first and last sample that changed.
export function summariseTrace(result, props) {
  const { samples, declared, firstChange, lastChange } = result;
  const round = (n) => (n === null || n === undefined ? null : Math.round(n));
  const relevant = declared.filter((d) => d.iterations !== 'infinite' && Number.isFinite(d.duration_ms)
    && (!d.property || d.property === 'all' || props.includes(d.property)));
  const pick = relevant.sort((a, b) => (b.duration_ms + b.delay_ms) - (a.duration_ms + a.delay_ms))[0];
  let start = null;
  if (firstChange !== null) {
    // Sample times are rounded to 0.01 ms and firstChange is not: compared raw, a sample whose
    // time rounded down fell before it, and the start landed one frame late about half the time.
    const fc = Math.round(firstChange * 100) / 100;
    const i = samples.findIndex((s) => s.t >= fc);
    start = i > 0 ? samples[i - 1].t : firstChange;
  }
  if (pick) {
    const s = pick.start_ms ?? start ?? 0;
    return { start_ms: round(s), end_ms: round(s + pick.duration_ms), duration_ms: round(pick.duration_ms), easing: pick.easing };
  }
  if (firstChange === null) return { start_ms: null, end_ms: null, duration_ms: null, easing: null };
  return { start_ms: round(start), end_ms: round(lastChange), duration_ms: round(lastChange - start), easing: null };
}

// The numbers in one sample, keyed by property and position; a 'none' transform is the identity
// matrix, so it lines up with the matrices around it.
function sampleNumbers(values) {
  const out = {};
  for (const [k, v] of Object.entries(values || {})) {
    if (k === 'rect') {
      for (const [rk, rv] of Object.entries(v || {})) out[`rect.${rk}`] = Number(rv);
      continue;
    }
    let text = String(v);
    if (k === 'transform' && text === 'none') text = 'matrix(1, 0, 0, 1, 0, 0)';
    (text.match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || []).forEach((n, i) => { out[`${k}#${i}`] = Number(n); });
  }
  return out;
}

// The largest change in progress between two consecutive samples around the interruption, as a
// share of the full travel of whichever value moved furthest in that step. The window reaches a
// little before the interruption (the input event and the next frame can straddle it) and 150 ms
// after (a restart shows within a frame or two; a retarget never shows a step larger than usual).
export function interruptJump(samples, atMs, { before = 34, after = 150 } = {}) {
  if (!Number.isFinite(atMs) || !Array.isArray(samples) || samples.length < 2) return null;
  const nums = samples.map((x) => sampleNumbers(x.values));
  const ranges = {};
  for (const n of nums) {
    for (const [k, v] of Object.entries(n)) {
      if (!Number.isFinite(v)) continue;
      const r = ranges[k] || (ranges[k] = [v, v]);
      r[0] = Math.min(r[0], v);
      r[1] = Math.max(r[1], v);
    }
  }
  const keys = Object.keys(ranges).filter((k) => ranges[k][1] - ranges[k][0] > 1e-6);
  let jump = 0;
  for (let i = 1; i < samples.length; i++) {
    const t = samples[i].t;
    if (t < atMs - before || t > atMs + after) continue;
    for (const k of keys) {
      const a = nums[i - 1][k];
      const b = nums[i][k];
      if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
      jump = Math.max(jump, Math.abs(b - a) / (ranges[k][1] - ranges[k][0]));
    }
  }
  return Math.round(jump * 1000) / 1000;
}

// How many elements a selector matches, visible or not: the warning for a trace that saw nothing
// move says how many there were to choose from.
function countSource(sel) {
  return withLib(`(() => {
    const sel = ${JSON.stringify(sel)};
    if (sel.kind === 'css') { try { return document.querySelectorAll(sel.value).length; } catch { return 0; } }
    if (sel.kind === 'role') return Y.all().filter((el) => Y.role(el) === sel.role && (sel.name == null || Y.name(el) === Y.norm(sel.name))).length;
    const want = Y.norm(sel.value);
    const hit = (el) => (sel.kind === 'text' ? Y.textOf(el) === want : Y.textOf(el).toLowerCase().includes(want.toLowerCase()));
    const m = Y.all().filter(hit);
    const set = new Set(m);
    return m.filter((el) => ![...el.querySelectorAll('*')].some((o) => set.has(o))).length;
  })()`);
}

async function trace(P, step, index) {
  const props = Array.isArray(step.props) && step.props.length ? step.props.map(String) : ['transform', 'opacity'];
  const sel = compile(step.on, P.aliases, P.side);
  const maxMs = Number(step.max_ms ?? 2000);
  const interrupt = step.interrupt || null;
  await P.page.evaluate(samplerSource(sel, props, maxMs, !!step.subtree, step.trigger.do, interrupt));
  await P.page.evaluate('(window.__yoinkTrace.arm(), true)');
  await runTrigger(P, step.trigger);
  if (interrupt) {
    const due = await P.page.evaluate('window.__yoinkTrace.due', { awaitPromise: true });
    if (due) {
      await P.page.evaluate('window.__yoinkTrace.markInterrupt()');
      await runTrigger(P, interrupt.trigger || step.trigger);
    }
  }
  const result = await P.page.evaluate('window.__yoinkTrace.finished', { awaitPromise: true });
  if (!result.found) throw new StepFailure(`trace ${step.name}: no element matched ${step.on} within ${maxMs} ms`);
  if (interrupt && result.interrupt?.at_ms == null) {
    throw new StepFailure(`trace ${step.name}: the interrupt never fired: ${interrupt.at_ms !== undefined
      ? `at_ms ${interrupt.at_ms} is past the end of the trace (max_ms ${maxMs})`
      : 'no declared duration to take a share of; use "at_ms"'}`);
  }
  let sum = summariseTrace(result, props);
  const changed = result.firstChange !== null;
  if (!changed) {
    const n = await P.page.evaluate(countSource(sel));
    const which = n > 1 ? `the first of ${n} elements matching ${step.on}` : `the only element matching ${step.on}`;
    P.warnings.add(`trace ${step.name}: nothing changed on ${which}; select the one that moves`);
    sum = { ...sum, start_ms: null, end_ms: null, duration_ms: null };
  }
  const id = `${step.name}.${P.vp.id}`;
  const file = path.join(P.dir, 'motion', `${id}.trace.json`);
  writeJson(file, {
    how: 'trace', name: step.name, viewport: P.vp.id, selector: typeof step.on === 'string' && step.on.startsWith('@') ? `${step.on} (${sel.value ?? sel.role})` : step.on,
    declared: result.declared.map(({ iterations, ...d }) => d), samples: result.samples, ...sum,
    ...(changed ? {} : { changed: false }),
    ...(interrupt ? { interrupt: { at_ms: Math.round(result.interrupt.at_ms), jump: interruptJump(result.samples, result.interrupt.at_ms) } } : {}),
    stopped_by: result.stoppedBy,
  });
  return registerCapture(P.runDir, P.side, {
    kind: 'motion', id, name: step.name, viewport: P.vp.id, file: rel(P.runDir, file), how: 'trace',
    duration_ms: sum.duration_ms, easing: sum.easing, ...(changed ? {} : { changed: false }),
    instrument: INSTRUMENT, scenario: P.scenario.id, step: index + 1,
    ts: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
  });
}

async function record(P, step, index) {
  const id = `${step.name}.${P.vp.id}`;
  const dir = path.join(P.dir, 'motion', `${id}.frames`);
  if (fs.existsSync(dir)) {
    const stamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z').replace(/[-:]/g, '');
    const hist = path.join(P.dir, 'motion', '.history', stamp);
    ensureDir(hist);
    fs.renameSync(dir, path.join(hist, path.basename(dir)));
  }
  ensureDir(dir);
  const ms = Math.max(1, Number(step.ms));
  const minGap = step.fps ? 1000 / Number(step.fps) : 0;
  const frames = [];
  let triggerAt = null;
  let lastPre = null;
  let lastKept = -Infinity;
  const off = P.page.on('Page.screencastFrame', (f) => {
    P.page.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
    const ts = f.metadata?.timestamp ? f.metadata.timestamp * 1000 : Date.now();
    if (triggerAt === null) { lastPre = { data: f.data, ts }; return; }
    const t = ts - triggerAt;
    if (t > ms) return;
    if (t - lastKept < minGap - 0.5) return;
    lastKept = t;
    frames.push({ data: f.data, t });
  });
  const vp = P.page.viewport || {};
  await P.page.send('Page.startScreencast', { format: 'png', everyNthFrame: 1, maxWidth: vp.width ? Math.round(vp.width * (vp.dpr || 1)) : undefined, maxHeight: vp.height ? Math.round(vp.height * (vp.dpr || 1)) : undefined });
  try {
    const first = Date.now();
    while (!lastPre && Date.now() - first < 1000) await delay(16);
    triggerAt = Date.now();
    await runTrigger(P, step.trigger);
    const wait = triggerAt + ms - Date.now();
    if (wait > 0) await delay(wait);
    await delay(50);
  } finally {
    off();
    await P.page.send('Page.stopScreencast').catch(() => {});
  }
  // The last frame before the trigger is the rest state; it keeps its negative time.
  const all = [...(lastPre ? [{ data: lastPre.data, t: lastPre.ts - triggerAt }] : []), ...frames];
  const index_ = all.map((f, i) => {
    const name = `${String(i + 1).padStart(4, '0')}.png`;
    fs.writeFileSync(path.join(dir, name), Buffer.from(f.data, 'base64'));
    return { file: name, t_ms: Math.round(f.t * 10) / 10 };
  });
  writeJson(path.join(dir, 'frames.json'), index_);
  let clip = null;
  if (typeof step.clip === 'string') clip = (await query(P.page, step.clip, P.aliases, P.side))?.box ?? null;
  else if (step.clip && typeof step.clip === 'object') clip = step.clip;
  return registerCapture(P.runDir, P.side, {
    kind: 'motion', id, name: step.name, viewport: P.vp.id, file: rel(P.runDir, dir), how: 'frames',
    duration_ms: null, easing: null, frames: index_.length, clip,
    instrument: INSTRUMENT, scenario: P.scenario.id, step: index + 1, ts: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
  });
}

async function probe(P, step, index) {
  const id = `${step.name}.${P.vp.id}`;
  let value;
  try {
    value = await P.page.evaluate(String(step.js), { awaitPromise: true });
  } catch (err) {
    throw new StepFailure(`probe ${step.name}: ${err.message}`);
  }
  const file = path.join(P.dir, 'probes', `${id}.json`);
  writeJson(file, { name: step.name, viewport: P.vp.id, value: scrubJson(value === undefined ? null : value, {}) });
  return registerCapture(P.runDir, P.side, {
    kind: 'probe', id, name: step.name, viewport: P.vp.id, file: rel(P.runDir, file),
    instrument: INSTRUMENT, scenario: P.scenario.id, step: index + 1, ts: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
  });
}

async function wait(P, step) {
  if (step.idle) await settle(P.page);
  if (step.for !== undefined) {
    const state = step.state || 'visible';
    if (!['visible', 'hidden'].includes(state)) throw new StepFailure(`wait: state must be visible or hidden (got ${state})`);
    const limit = Number(step.timeout_ms ?? step.ms ?? 10000);
    const end = Date.now() + limit;
    for (;;) {
      const el = await query(P.page, step.for, P.aliases, P.side);
      if ((state === 'visible') === !!el) break;
      if (Date.now() > end) throw new StepFailure(`wait: ${step.for} not ${state} after ${limit} ms`);
      await delay(50);
    }
  } else if (step.ms !== undefined) {
    await delay(Number(step.ms));
  }
}

async function runStep(P, step, index) {
  await waitNavigation(P);
  let capture = null;
  switch (step.do) {
    case 'shot': capture = await shot(P, step, index); break;
    case 'trace': capture = await trace(P, step, index); break;
    case 'record': capture = await record(P, step, index); break;
    case 'probe': capture = await probe(P, step, index); break;
    case 'wait': await wait(P, step); break;
    case 'emulate': {
      const m = step.media;
      if (typeof m === 'string') await P.page.send('Emulation.setEmulatedMedia', { media: m });
      else await P.page.send('Emulation.setEmulatedMedia', { features: Object.entries(m).map(([name, value]) => ({ name, value: String(value) })) });
      break;
    }
    case 'resize': {
      const vp = P.page.viewport || P.vp;
      await P.page.setViewport({ width: Number(step.width), height: Number(step.height), dpr: vp.dpr ?? 1, mobile: vp.mobile });
      await delay(50);
      break;
    }
    default:
      await ACT[step.do](P, step);
      // A click or key may start a navigation: give it a moment to begin, then wait for its load.
      if (['click', 'key', 'release', 'drag'].includes(step.do)) await delay(30);
  }
  return capture;
}

// ---------------------------------------------------------------------------------------------
// One viewport

async function enableFetch(P) {
  const blockWrites = P.side === 'source' && P.target.safety.network === 'block-writes';
  const patterns = blockWrites
    ? [{ urlPattern: '*', requestStage: 'Request' }]
    : [{ urlPattern: '*', resourceType: 'Document', requestStage: 'Request' }];
  P.page.on('Fetch.requestPaused', async (e) => {
    const url = e.request.url;
    const origin = originOf(url);
    try {
      if (e.resourceType === 'Document' && e.frameId === P.mainFrame && origin && !P.origins.has(origin)) {
        logAction(P.runDir, {
          stage: P.stage, instrument: INSTRUMENT, account: P.side === 'clone' ? 'clone' : P.account,
          target: stripUrl(url), action: 'navigate', on: stripUrl(url), class: 'read', decision: 'blocked',
          reason: `navigation outside the target's origins: ${origin}`, label: null, ack: null,
        });
        P.offOrigin = origin;
        await P.page.send('Fetch.failRequest', { requestId: e.requestId, errorReason: 'BlockedByClient' });
        return;
      }
      if (blockWrites && !READ_METHODS.has(e.request.method) && origin && P.origins.has(origin)) {
        netWrite(P, e.request.method, url, 'blocked', 'network: block-writes');
        await P.page.send('Fetch.failRequest', { requestId: e.requestId, errorReason: 'BlockedByClient' });
        return;
      }
      await P.page.send('Fetch.continueRequest', { requestId: e.requestId });
    } catch { /* the page went away */ }
  });
  await P.page.send('Fetch.enable', { patterns });
  return blockWrites;
}

function netWrite(P, method, url, decision, reason) {
  logAction(P.runDir, {
    stage: P.stage, instrument: INSTRUMENT, account: P.side === 'clone' ? 'clone' : P.account,
    target: stripUrl(url), action: 'net-write', on: `${method} ${stripUrl(url)}`, class: 'write',
    decision, reason, label: null, ack: null,
  });
}

async function runViewport(P) {
  const { page } = P;
  const frame = await page.send('Page.getFrameTree');
  P.mainFrame = frame.frameTree.frame.id;
  // Wait for frameStoppedLoading, not loadEventFired: a same-document navigation (pushState,
  // replaceState, which every client-side router does, often right after load) starts and stops
  // "loading" without ever firing a load event, and waiting for one would hang the next step.
  page.on('Page.frameStartedLoading', ({ frameId }) => {
    if (frameId !== P.mainFrame || P.loading) return;
    P.loading = waitEvent(page, 'Page.frameStoppedLoading', 30000, 'the page to load after a step',
      (p) => p.frameId === P.mainFrame);
    P.loading.catch(() => {});
  });
  page.on('Page.frameNavigated', ({ frame: f }) => {
    if (!f.parentId) P.currentUrl = f.url;
  });
  await page.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => { const add = () => { if (document.getElementById('__yoink-caret')) return; const s = document.createElement('style'); s.id = '__yoink-caret'; s.textContent = ${JSON.stringify(CARET_CSS)}; (document.head || document.documentElement).appendChild(s); }; if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add); else add(); })()`,
  });
  const intercept = await enableFetch(P);
  P.net = attachNetLog(page, {
    file: P.netFile, scenario: P.scenario.id, side: P.side, viewport: P.vp.id, intercept,
    onWrite: (r) => {
      const origin = originOf(r.url);
      if (origin && P.origins.has(origin)) {
        netWrite(P, r.method, r.url, P.side === 'clone' ? 'allowed' : 'observed',
          P.side === 'clone' ? 'clone side: our own build' : 'network: observe; sent, logged for review');
      }
    },
  });

  const out = { viewport: P.vp.id, ok: true, captures: [], failures: [] };
  const startStep = { do: 'navigate', url: P.scenario.start || '/', label: 'open the scenario start' };
  try {
    if (!P.attached || P.navigateStart) {
      await ACT.navigate(P, startStep);
    } else {
      P.currentUrl = await page.evaluate('location.href');
    }
    await page.evaluate(`(() => { if (!document.getElementById('__yoink-caret')) { const s = document.createElement('style'); s.id = '__yoink-caret'; s.textContent = ${JSON.stringify(CARET_CSS)}; (document.head || document.documentElement).appendChild(s); } return true; })()`);
  } catch (err) {
    out.ok = false;
    out.failures.push({ step: 0, do: 'navigate', error: err.message, blocked: !!err.blocked });
    return out;
  }

  for (let i = 0; i < P.scenario.steps.length; i++) {
    const step = P.scenario.steps[i];
    if (step.only && !step.only.includes(P.vp.id)) continue;
    try {
      const c = await runStep(P, step, i);
      if (P.offOrigin) {
        const o = P.offOrigin;
        P.offOrigin = null;
        throw new StepFailure(`blocked: navigation outside the target's origins: ${o}`, { blocked: true });
      }
      if (c) out.captures.push(c);
    } catch (err) {
      if (!(err instanceof StepFailure) && !(err instanceof YoinkError)) throw err;
      out.ok = false;
      out.failures.push({ step: i + 1, do: step.do, error: err.message, blocked: !!err.blocked });
      if (!P.keepGoing) break;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------

function pickViewports(target, scenario, flags) {
  const defined = new Map(target.viewports.map((v) => [String(v.id), v]));
  let ids = Array.isArray(scenario.viewports) && scenario.viewports.length ? scenario.viewports.map(String) : [...defined.keys()];
  for (const id of ids) if (!defined.has(id)) throw new YoinkError(`viewport "${id}" is not defined in target.yaml`, 2);
  if (flags.viewport.length) {
    for (const id of flags.viewport) if (!defined.has(id)) throw new YoinkError(`--viewport ${id} is not defined in target.yaml`, 2);
    ids = ids.filter((id) => flags.viewport.includes(id));
    if (!ids.length) throw new YoinkError(`none of --viewport ${flags.viewport.join(', ')} is in the scenario's viewports`, 2);
  }
  return ids.map((id) => defined.get(id));
}

// On the clone side the base URL is our own build wherever it is served, so it is always allowed.
// On the source side only the target's own origins are: --base-url cannot widen them.
function allowedOrigins(target, side = 'source', base = null) {
  const set = new Set();
  for (const u of [...target.urls, target.clone?.url, side === 'clone' ? base : null]) {
    const o = u ? originOf(String(u)) : null;
    if (o) set.add(o);
  }
  return set;
}

function pickAccount(target, flags, side) {
  if (side === 'clone') return 'clone';
  if (flags.account) {
    if (!target.accounts.some((a) => String(a.id) === flags.account)) throw new YoinkError(`--account ${flags.account} is not in target.yaml`, 2);
    return flags.account;
  }
  if (target.accounts.length === 1) return String(target.accounts[0].id);
  throw new YoinkError(`target.yaml has ${target.accounts.length} accounts: name one with --account`, 2);
}

export default async function run(ctx) {
  const { flags, positionals } = parseArgs(ctx.argv, {
    flags: {
      side: 'string', 'base-url': 'string', viewport: 'list', account: 'string', attach: 'string',
      'target-id': 'string', headed: 'boolean', chrome: 'string', 'keep-going': 'boolean', run: 'string', json: 'boolean',
    },
  });
  if (positionals.length !== 1) throw new YoinkError('usage: Y drive <scenario.json> [--side source|clone] (Y drive --help)', 2);
  const side = flags.side || 'source';
  if (!['source', 'clone'].includes(side)) throw new YoinkError('--side must be source or clone', 2);
  const runDir = findRun(flags.run, ctx.cwd);
  const target = loadTarget(runDir);
  const [name] = positionals;
  const scenarioFile = [
    path.resolve(ctx.cwd, name),
    path.resolve(runDir, name),
    path.join(runDir, 'screens', 'scenarios', name.endsWith('.json') ? name : `${name}.json`),
  ].find((file) => fs.statSync(file, { throwIfNoEntry: false })?.isFile());
  if (!scenarioFile) throw new YoinkError(`no scenario at ${name}`, 2);
  const scenario = loadScenario(scenarioFile);
  const base = flags['base-url'] || (side === 'source' ? target.urls[0] : target.clone.url);
  if (!base) throw new YoinkError(`no base URL: pass --base-url or set ${side === 'source' ? 'urls' : 'clone.url'} in target.yaml`, 2);
  if (!originOf(base)) throw new YoinkError(`base URL ${base} is not http(s)`, 2);
  const account = pickAccount(target, flags, side);
  const viewports = flags.attach ? null : pickViewports(target, scenario, flags);

  const dir = sideDir(runDir, side);
  const netFile = path.join(paths(runDir, target).raw, 'net', `${scenario.id}.${side}.jsonl`);
  const common = {
    runDir, target, side, dir, scenario, base, origins: allowedOrigins(target, side, base), account, netFile,
    aliases: scenario.aliases || {}, stage: stageNumber(side === 'source' ? 'capture' : 'parity'),
    keepGoing: flags['keep-going'], attached: !!flags.attach, navigateStart: !!flags['base-url'],
    warnings: new Set(),
  };

  const passes = [];
  async function capture(vp, page) {
    const P = { ...common, vp, page };
    try {
      passes.push(await runViewport(P));
    } finally {
      if (P.net) await P.net.flush();
      await page.close();
    }
  }

  let browser;
  try {
    if (flags.attach) {
      browser = await attach(flags.attach);
      const t = await pickTarget(browser, flags['target-id']);
      const page = await openPage(browser, { targetId: t.id, existing: true });
      const win = await page.evaluate('({ width: innerWidth, height: innerHeight, dpr: devicePixelRatio })');
      const id = flags.viewport[0] || (Array.isArray(scenario.viewports) && scenario.viewports[0]) || 'desktop';
      page.viewport = { ...win, mobile: false };
      await capture({ id, ...win }, page);
    } else {
      browser = await launchChrome({ headed: flags.headed, chrome: flags.chrome });
      for (const vp of viewports) {
        const { browserContextId } = await browser.send('Target.createBrowserContext');
        try {
          const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank', browserContextId });
          const { width, height, dpr, mobile } = vp;
          const page = await openPage(browser, { targetId, width, height, dpr, mobile });
          await capture(vp, page);
        } finally {
          await browser.send('Target.disposeBrowserContext', { browserContextId });
        }
      }
    }
  } finally {
    if (browser) await browser.close();
  }

  const m = buildManifest(runDir, side);
  const captures = passes.flatMap((p) => p.captures);
  const failures = passes.flatMap((p) => p.failures.map((f) => ({ viewport: p.viewport, ...f })));
  for (const w of [...common.warnings, ...m.warnings]) note(`yoink: warning: ${w}`);
  for (const f of failures) note(`yoink: ${f.viewport} step ${f.step} (${f.do}): ${f.error}`);
  const lines = captures.map((c) => `${c.kind.padEnd(6)} ${c.id.padEnd(36)} ${c.file}${c.kind === 'motion' && c.duration_ms !== null ? `  ${c.duration_ms} ms ${c.easing ?? ''}` : ''}`);
  for (const f of failures) lines.push(`FAILED ${f.viewport} step ${f.step} (${f.do}): ${f.error}`);
  const counts = { shot: 0, motion: 0, probe: 0 };
  for (const c of captures) counts[c.kind]++;
  lines.push(`drive ${scenario.id} (${side}): ${passes.length} viewport${passes.length === 1 ? '' : 's'}, ${counts.shot} shots, ${counts.motion} motion, ${counts.probe} probes, ${failures.length} failed; manifest ${rel(runDir, m.path)}`);
  emit(ctx, lines, {
    scenario: scenario.id, side, ok: failures.length === 0,
    passes: passes.map((p) => ({ viewport: p.viewport, ok: p.ok, captures: p.captures.map((c) => c.id), failures: p.failures })),
    captures, failures, warnings: [...common.warnings], manifest: rel(runDir, m.path), net: rel(runDir, netFile),
  });
  return failures.length ? 1 : 0;
}
