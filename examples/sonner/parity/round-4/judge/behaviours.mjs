// The six behaviour rows, exercised identically on the source and the clone.
// usage: node behaviours.mjs <sheen|bridge|observer|capture|hidden|sound|all>
import fs from 'node:fs';
import path from 'node:path';
import { both, delay, HERE } from './harness.mjs';

const which = process.argv[2] || 'all';
const want = (n) => which === 'all' || which === n;
const results = {};

// Page-side sampler: records fn() every animation frame into window.__s.
const sampler = (body) => `(() => { window.__s = []; const t0 = performance.now(); window.__run = true; const tick = () => { if (!window.__run) return; try { window.__s.push({ t: Math.round((performance.now() - t0) * 10) / 10, v: (${body})() }); } catch (e) { window.__s.push({ t: -1, e: String(e) }); } requestAnimationFrame(tick); }; requestAnimationFrame(tick); return true; })()`;
const stopSampler = `(() => { window.__run = false; return window.__s; })()`;

// ------------------------------------------------------------------------------------------
if (want('sheen')) {
  results.sheen = await both('desktop', async (P) => {
    const read = `(() => { const gh = [...document.querySelectorAll('a')].find((a) => a.textContent.trim() === 'GitHub'); const c = getComputedStyle(gh); const a = getComputedStyle(gh, '::after'); return { bg: c.backgroundImage, shadow: c.boxShadow, overflow: c.overflow, w: c.width, h: c.height, radius: c.borderRadius, afterBg: a.backgroundImage, afterTransform: a.transform, afterTransition: a.transition, afterOpacity: a.opacity, afterInset: a.inset, afterH: a.height, afterStops: (a.backgroundImage.match(/%|0px|\\)\\)$/g) || []).length }; })()`;
    const rest = await P.ev(read);
    const el = await P.locate('GitHub', 'a');
    const clip = { x: Math.round(el.left) - 20, y: Math.round(el.top) - 20, w: Math.round(el.w) + 40, h: Math.round(el.h) + 40 };
    await P.move(10, 10);
    await delay(300);
    const shotRest = await P.shot('sheen-rest', clip);
    await P.ev(sampler(`() => { const gh = [...document.querySelectorAll('a')].find((a) => a.textContent.trim() === 'GitHub'); return getComputedStyle(gh, '::after').transform; }`));
    await delay(100);
    await P.hoverText('GitHub', 'hover the GitHub link to watch the sheen rise', 'a');
    await delay(100);
    const shotMid = await P.shot('sheen-mid', clip);
    await delay(400);
    const samples = await P.ev(stopSampler);
    const hover = await P.ev(read);
    const shotHover = await P.shot('sheen-hover', clip);
    // Leave, and watch it fall back.
    await P.ev(sampler(`() => { const gh = [...document.querySelectorAll('a')].find((a) => a.textContent.trim() === 'GitHub'); return getComputedStyle(gh, '::after').transform; }`));
    await delay(60);
    P.log('hover', '10,10', 'move the pointer off the GitHub link');
    await P.move(10, 10);
    await delay(450);
    const samplesOut = await P.ev(stopSampler);
    // Interrupt: hover, leave at ~90 ms, check it retargets from where it was.
    await P.ev(sampler(`() => { const gh = [...document.querySelectorAll('a')].find((a) => a.textContent.trim() === 'GitHub'); return getComputedStyle(gh, '::after').transform; }`));
    await delay(60);
    P.log('hover', 'text=GitHub', 'hover the GitHub link then leave part-way');
    await P.move(el.x, el.y);
    await delay(90);
    await P.move(10, 10);
    await delay(450);
    const samplesInt = await P.ev(stopSampler);
    const ty = (m) => { if (!m || m === 'none') return 0; const p = m.match(/matrix\(([^)]+)\)/); return p ? Number(p[1].split(',')[5]) : null; };
    const curve = (s) => s.map((x) => [x.t, ty(x.v)]);
    const out = { rest, hover, curveIn: curve(samples), curveOut: curve(samplesOut), curveInterrupt: curve(samplesInt), shots: [shotRest, shotMid, shotHover] };
    P.save('sheen', out);
    return out;
  });
}

// ------------------------------------------------------------------------------------------
if (want('bridge')) {
  results.bridge = await both('desktop', async (P) => {
    for (let i = 0; i < 3; i++) { await P.click('Render a toast', 'render a toast to build a three-card stack'); await delay(200); }
    await delay(600);
    const front = await P.rect(P.S.toast, 0);
    P.log('hover', P.S.toast, 'hover the front toast to fan the stack out');
    await P.move(front.x, front.y);
    await delay(700);
    const state = `(() => { const ts = [...document.querySelectorAll(${JSON.stringify(P.S.toast)})]; return ts.map((t) => { const b = t.getBoundingClientRect(); const a = getComputedStyle(t, '::after'); return { top: Math.round(b.top * 100) / 100, bottom: Math.round(b.bottom * 100) / 100, left: b.left, right: b.right, expanded: t.getAttribute('data-expanded'), after: { content: a.content, position: a.position, height: a.height, bottom: a.bottom, top: a.top, left: a.left, right: a.right, width: a.width, transform: a.transform } }; }); })()`;
    const expanded = await P.ev(state);
    const shotExpanded = await P.shot('bridge-expanded');
    // Walk the pointer straight up through both gaps in 1 px steps, 40 ms a step, so it rests
    // in each gap for longer than a frame. Record every step, not only the last.
    const sorted = expanded.map((e) => e).sort((a, b) => b.top - a.top);
    const yStart = Math.round(sorted[0].top + 12);
    const yEnd = Math.round(sorted[2].bottom - 12);
    const x = Math.round(front.x);
    const walk = [];
    P.log('hover', `${x},${yStart}..${yEnd}`, 'walk the pointer up through the gaps between the fanned-out cards');
    for (let y = yStart; y >= yEnd; y--) {
      await P.move(x, y);
      await delay(40);
      walk.push(await P.ev(`(() => { const ts = [...document.querySelectorAll(${JSON.stringify(P.S.toast)})]; const hit = document.elementFromPoint(${x}, ${y}); const li = hit && hit.closest ? hit.closest(${JSON.stringify(P.S.toast)}) : null; const inCard = ts.some((t) => { const b = t.getBoundingClientRect(); return ${y} >= b.top && ${y} <= b.bottom; }); return { y: ${y}, inCard, hitToastIndex: li ? li.getAttribute('data-index') : null, hitTag: hit ? hit.tagName : null, allExpanded: ts.every((t) => t.getAttribute('data-expanded') === 'true') }; })()`));
    }
    // Rest in the middle of the first gap for a full second: longer than the 400 ms collapse.
    const gapY = Math.round((sorted[0].top + sorted[1].bottom) / 2);
    P.log('hover', `${x},${gapY}`, 'rest the pointer in the gap between two cards for one second');
    await P.move(x, gapY);
    await delay(1000);
    const resting = await P.ev(state);
    const shotGap = await P.shot('bridge-gap-rest');
    const gapRows = walk.filter((w) => !w.inCard);
    const out = {
      expanded, gapY, gapHeightPx: [Math.round((sorted[0].top - sorted[1].bottom) * 100) / 100, Math.round((sorted[1].top - sorted[2].bottom) * 100) / 100],
      gapSteps: gapRows.length, gapStepsExpanded: gapRows.filter((w) => w.allExpanded).length,
      gapStepsHittingToast: gapRows.filter((w) => w.hitToastIndex !== null).length,
      everCollapsedDuringWalk: walk.some((w) => !w.allExpanded),
      restingInGapAllExpanded: resting.every((r) => r.expanded === 'true'),
      restingTops: resting.map((r) => r.top), walk, shots: [shotExpanded, shotGap],
    };
    P.save('bridge', out);
    return out;
  });
}

// ------------------------------------------------------------------------------------------
if (want('observer')) {
  results.observer = await both('desktop', async (P) => {
    // What the page exposes: is there a React context provider wrapping the toaster? We cannot read
    // module scope on the source, so the behaviour is exercised through the page's own buttons:
    // toast() from a plain click handler, and toast.promise() through its three states.
    const el = await P.click('Promise', 'start the promise toast to watch loading become success');
    await delay(450);
    const loading = await P.ev(`(() => { const t = document.querySelector(${JSON.stringify(P.S.toast)}); if (!t) return null; const bars = [...t.querySelectorAll('[class*="loading-bar"]')]; const b0 = bars[0] ? getComputedStyle(bars[0]) : null; const wrap = t.querySelector('[class*="loading-wrapper"]'); const w = wrap ? getComputedStyle(wrap) : null; const loader = t.querySelector('[class*="loader"]'); const l = loader ? getComputedStyle(loader) : null; return { type: t.getAttribute('data-type'), promise: t.getAttribute('data-promise'), text: t.textContent.trim(), bars: bars.length, barAnim: b0 ? { name: b0.animationName === 'none' ? 'none' : 'named', duration: b0.animationDuration, timing: b0.animationTimingFunction, iteration: b0.animationIterationCount, w: b0.width, h: b0.height, radius: b0.borderRadius, bg: b0.backgroundColor } : null, delays: bars.map((b) => getComputedStyle(b).animationDelay), barTransforms: bars.slice(0, 3).map((b) => b.style.transform || getComputedStyle(b).transform), wrapper: w ? { w: w.width, h: w.height, transition: w.transition, opacity: w.opacity } : null, loader: l ? { transition: l.transition, opacity: l.opacity, transform: l.transform, position: l.position } : null, height: t.getBoundingClientRect().height }; })()`);
    const shotLoading = await P.shot('observer-promise-loading');
    // Sample the swap: loader opacity/transform and icon opacity/transform each frame.
    await P.ev(sampler(`() => { const t = document.querySelector(${JSON.stringify(P.S.toast)}); if (!t) return null; const loader = t.querySelector('[class*="loader"]'); const icon = t.querySelector('[data-icon] > svg'); const ls = loader ? getComputedStyle(loader) : null; const is = icon ? getComputedStyle(icon) : null; return { type: t.getAttribute('data-type'), text: t.querySelector('[data-title]')?.textContent, lo: ls ? ls.opacity : null, lt: ls ? ls.transform : null, io: is ? is.opacity : null, it: is ? is.transform : null, ia: is ? is.animationName !== 'none' : null, h: t.getBoundingClientRect().height }; }`));
    await P.waitFor(`(() => { const t = document.querySelector(${JSON.stringify(P.S.toast)}); return t && /has been/.test(t.textContent); })()`, 6000);
    await delay(60);
    const shotSwap = await P.shot('observer-promise-swap-60ms');
    await delay(600);
    const samples = await P.ev(stopSampler);
    const success = await P.ev(`(() => { const t = document.querySelector(${JSON.stringify(P.S.toast)}); if (!t) return null; const icon = t.querySelector('[data-icon] > svg'); const is = icon ? getComputedStyle(icon) : null; const ic = t.querySelector('[data-icon]'); const ics = ic ? getComputedStyle(ic) : null; return { type: t.getAttribute('data-type'), text: t.textContent.trim(), icon: is ? { w: is.width, h: is.height, animDuration: is.animationDuration, animTiming: is.animationTimingFunction, animNamed: is.animationName !== 'none', color: is.color } : null, iconBox: ics ? { w: ics.width, h: ics.height, margin: ics.margin } : null }; })()`);
    const shotSuccess = await P.shot('observer-promise-success');
    // The swap curve: from the first frame the type is success.
    const i0 = samples.findIndex((s) => s.v && s.v.type === 'success');
    const t0 = i0 >= 0 ? samples[i0].t : null;
    const sc = (m) => { if (!m || m === 'none') return 1; const p = m.match(/matrix\(([^)]+)\)/); return p ? Math.round(Number(p[1].split(',')[0]) * 1000) / 1000 : null; };
    const swap = i0 >= 0 ? samples.slice(Math.max(0, i0 - 2), i0 + 30).map((s) => ({ t: Math.round((s.t - t0) * 10) / 10, type: s.v?.type, loaderOpacity: s.v?.lo == null ? null : Math.round(Number(s.v.lo) * 1000) / 1000, loaderScale: sc(s.v?.lt), iconOpacity: s.v?.io == null ? null : Math.round(Number(s.v.io) * 1000) / 1000, iconScale: sc(s.v?.it), h: s.v?.h })) : [];
    // A plain toast() from a click handler, twice in the same task, to show calls are imperative.
    await delay(4600);
    await P.click('Render a toast', 'call toast() from the hero button');
    await delay(500);
    const plain = await P.ev(`document.querySelectorAll(${JSON.stringify(P.S.toast)}).length`);
    const out = { loading, success, swap, plainToastCount: plain, loadingMsBeforeSuccess: t0, shots: [shotLoading, shotSwap, shotSuccess] };
    P.save('observer', out);
    return out;
  });
}

// ------------------------------------------------------------------------------------------
if (want('capture')) {
  const init = `(() => { window.__cap = []; const sp = Element.prototype.setPointerCapture; Element.prototype.setPointerCapture = function (id) { window.__cap.push({ call: 'set', tag: this.tagName, toast: this.hasAttribute('data-sonner-toast') || this.hasAttribute('data-toast-item'), inToast: !!this.closest('[data-sonner-toast],[data-toast-item]') }); return sp.call(this, id); }; document.addEventListener('gotpointercapture', (e) => window.__cap.push({ ev: 'got', tag: e.target.tagName }), true); document.addEventListener('lostpointercapture', (e) => window.__cap.push({ ev: 'lost', tag: e.target.tagName }), true); })()`;
  results.capture = await both('desktop', async (P) => {
    const st = `(() => { const t = document.querySelector(${JSON.stringify(P.S.toast)}); if (!t) return { present: false, count: 0 }; const b = t.getBoundingClientRect(); return { present: true, count: document.querySelectorAll(${JSON.stringify(P.S.toast)}).length, x: t.style.getPropertyValue('--swipe-amount-x'), y: t.style.getPropertyValue('--swipe-amount-y'), swiping: t.getAttribute('data-swiping'), swiped: t.getAttribute('data-swiped'), swipeOut: t.getAttribute('data-swipe-out'), dir: t.getAttribute('data-swipe-direction'), left: Math.round(b.left * 10) / 10, top: Math.round(b.top * 10) / 10, transition: getComputedStyle(t).transitionDuration }; })()`;
    const fresh = async (label) => {
      await P.move(200, 200);
      await P.waitFor(`document.querySelectorAll(${JSON.stringify(P.S.toast)}).length === 0`, 12000);
      await P.click('Render a toast', label);
      await P.waitFor(`!!document.querySelector(${JSON.stringify(P.S.toast)})`);
      await delay(520);
      await P.ev('(window.__cap.length = 0, true)');
      return P.rect(P.S.toast, 0);
    };
    const out = {};

    // A. Lock the swipe to x, then take the pointer 300 px above the toast and keep moving right.
    let r = await fresh('render a toast to drag it with the pointer far outside its bounds');
    P.log('drag', P.S.toast, 'drag the toast right while the pointer travels 300 px above it, then let go');
    await P.down(r.x, r.y);
    await P.move(r.x + 4, r.y, 1); await delay(30);
    await P.move(r.x + 10, r.y, 1); await delay(30);
    const a1 = await P.ev(st);
    await P.move(r.x + 20, r.y - 150, 1); await delay(40);
    await P.move(r.x + 30, r.y - 300, 1); await delay(40);
    const a2 = await P.ev(st);
    await P.move(r.x + 55, r.y - 300, 1); await delay(40);
    await P.move(r.x + 80, r.y - 300, 1); await delay(60);
    const a3 = await P.ev(st);
    const cap = await P.ev('window.__cap.slice()');
    const shotOutside = await P.shot('capture-outside-bounds');
    await P.up(r.x + 80, r.y - 300);
    await delay(60);
    const a4 = await P.ev(st);
    await delay(400);
    const a5 = await P.ev(st);
    out.outside = { start: r, locked: a1, pointer300pxAbove_x30: a2, pointer300pxAbove_x80: a3, capture: cap, afterRelease60ms: a4, afterRelease460ms: a5, shot: shotOutside };

    // B. Same path, but stop short (20 px, slowly) and release outside: it must snap back.
    r = await fresh('render a toast to drag it a short way outside its bounds and let go');
    P.log('drag', P.S.toast, 'drag the toast 20 px right slowly with the pointer 300 px above it, then let go');
    await P.down(r.x, r.y);
    await P.move(r.x + 5, r.y, 1); await delay(80);
    await P.move(r.x + 10, r.y - 150, 1); await delay(120);
    await P.move(r.x + 20, r.y - 300, 1); await delay(250);
    const b1 = await P.ev(st);
    await P.up(r.x + 20, r.y - 300);
    await delay(60);
    const b2 = await P.ev(st);
    await delay(500);
    const b3 = await P.ev(st);
    out.cancelOutside = { held: b1, afterRelease60ms: b2, afterRelease560ms: b3 };
    // After the cancel, does plain hovering move it? (The stuck-swipe complaint.)
    await P.move(r.x + 60, r.y);
    await delay(120);
    out.cancelOutside.hoverAfter = await P.ev(st);

    // C. Opposite direction, slow: 60 px up over 600 ms, held. Damped, not clamped.
    r = await fresh('render a toast to drag it against its exit direction');
    P.log('drag', P.S.toast, 'drag the toast 60 px upward slowly and hold');
    await P.down(r.x, r.y);
    const up = [];
    for (let i = 1; i <= 12; i++) { await P.move(r.x, r.y - i * 5, 1); await delay(50); up.push([i * 5, (await P.ev(st)).y]); }
    const c1 = await P.ev(st);
    await P.up(r.x, r.y - 60);
    await delay(500);
    const c2 = await P.ev(st);
    out.oppositeSlow = { damping: up, held: c1, afterRelease500ms: c2 };

    // D. Opposite direction, fast flick: 40 px up in about 40 ms, released.
    r = await fresh('render a toast to flick it against its exit direction');
    P.log('drag', P.S.toast, 'flick the toast 40 px upward in about 40 ms and let go');
    await P.down(r.x, r.y);
    await P.move(r.x, r.y - 10, 1); await delay(10);
    await P.move(r.x, r.y - 20, 1); await delay(10);
    await P.move(r.x, r.y - 30, 1); await delay(10);
    await P.move(r.x, r.y - 40, 1); await delay(10);
    const d1 = await P.ev(st);
    await P.up(r.x, r.y - 40);
    await delay(50);
    const d2 = await P.ev(st);
    await delay(450);
    const d3 = await P.ev(st);
    out.oppositeFlick = { held: d1, afterRelease50ms: d2, afterRelease500ms: d3 };

    // E. Left (against the x exit) flick.
    r = await fresh('render a toast to flick it left, against its exit direction');
    P.log('drag', P.S.toast, 'flick the toast 40 px left in about 40 ms and let go');
    await P.down(r.x, r.y);
    await P.move(r.x - 10, r.y, 1); await delay(10);
    await P.move(r.x - 20, r.y, 1); await delay(10);
    await P.move(r.x - 30, r.y, 1); await delay(10);
    await P.move(r.x - 40, r.y, 1); await delay(10);
    const e1 = await P.ev(st);
    await P.up(r.x - 40, r.y);
    await delay(50);
    const e2 = await P.ev(st);
    await delay(450);
    const e3 = await P.ev(st);
    out.leftFlick = { held: e1, afterRelease50ms: e2, afterRelease500ms: e3 };

    // F. Secondary (right) mouse button down and move: does a swipe start?
    r = await fresh('render a toast to press it with the secondary mouse button');
    P.log('press', P.S.toast, 'press the secondary mouse button on the toast and move 30 px');
    await P.move(r.x, r.y);
    await P.page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'right', buttons: 2, clickCount: 1 });
    await P.page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x + 15, y: r.y, button: 'right', buttons: 2 }); await delay(40);
    await P.page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x + 30, y: r.y, button: 'right', buttons: 2 }); await delay(40);
    const f1 = await P.ev(st);
    await P.page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x + 30, y: r.y, button: 'right', buttons: 0, clickCount: 1 });
    await delay(400);
    const f2 = await P.ev(st);
    out.secondaryButton = { held: f1, afterRelease400ms: f2 };

    P.save('capture', out);
    return out;
  }, { init });
}

// ------------------------------------------------------------------------------------------
if (want('hidden')) {
  // document.hidden is emulated in our own browser: the getter is overridden and a real
  // visibilitychange event is dispatched, which is what the page listens for.
  const init = `(() => { window.__hidden = false; Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get() { return window.__hidden; } }); Object.defineProperty(Document.prototype, 'visibilityState', { configurable: true, get() { return window.__hidden ? 'hidden' : 'visible'; } }); window.__setHidden = (h) => { window.__hidden = h; document.dispatchEvent(new Event('visibilitychange')); return document.hidden; }; })()`;
  results.hidden = await both('desktop', async (P) => {
    const count = `document.querySelectorAll(${JSON.stringify(P.S.toast)}).length`;
    const gone = `(() => { const t = document.querySelector(${JSON.stringify(P.S.toast)}); return !t || t.getAttribute('data-removed') === 'true'; })()`;
    const out = {};
    // Baseline: an untouched toast, pointer parked far away.
    await P.move(200, 200);
    let t0 = Date.now();
    await P.click('Render a toast', 'render a toast and time its unattended life');
    await P.waitFor(`!!document.querySelector(${JSON.stringify(P.S.toast)})`);
    const born = Date.now();
    await P.waitFor(gone, 9000);
    out.baselineLifeMs = Date.now() - born;
    await P.waitFor(`${count} === 0`, 4000);

    // Hidden at 1000 ms, stay hidden 6000 ms, then visible again.
    await P.click('Render a toast', 'render a toast, then hide the tab one second in');
    await P.waitFor(`!!document.querySelector(${JSON.stringify(P.S.toast)})`);
    t0 = Date.now();
    await delay(1000 - (Date.now() - t0));
    const hidAt = Date.now() - t0;
    P.log('emulate', 'document.hidden=true', 'mark the tab hidden in our own browser');
    await P.ev('window.__setHidden(true)');
    await delay(6000);
    out.hiddenAtMs = hidAt;
    out.presentAfter6sHidden = await P.ev(`(() => { const t = document.querySelector(${JSON.stringify(P.S.toast)}); return !!t && t.getAttribute('data-removed') !== 'true'; })()`);
    const shotHidden = await P.shot('hidden-after-6s');
    P.log('emulate', 'document.hidden=false', 'mark the tab visible again');
    await P.ev('window.__setHidden(false)');
    const shown = Date.now();
    await P.waitFor(gone, 9000);
    out.msFromVisibleToDismiss = Date.now() - shown;
    out.expectedRemainingMs = 4000 - hidAt;
    await P.waitFor(`${count} === 0`, 4000);

    // Two pause cycles: hidden at 1000 for 2000, visible 1000, hidden 2000, visible -> ~2000 left.
    await P.click('Render a toast', 'render a toast, then hide and show the tab twice');
    await P.waitFor(`!!document.querySelector(${JSON.stringify(P.S.toast)})`);
    t0 = Date.now();
    await delay(1000 - (Date.now() - t0));
    await P.ev('window.__setHidden(true)'); await delay(2000);
    await P.ev('window.__setHidden(false)'); const v1 = Date.now(); await delay(1000);
    const ranFor = Date.now() - v1;
    await P.ev('window.__setHidden(true)'); await delay(2000);
    const stillThere = await P.ev(`(() => { const t = document.querySelector(${JSON.stringify(P.S.toast)}); return !!t && t.getAttribute('data-removed') !== 'true'; })()`);
    await P.ev('window.__setHidden(false)');
    const v2 = Date.now();
    await P.waitFor(gone, 9000);
    out.twoCycles = { presentAfterSecondHide: stillThere, msFromSecondVisibleToDismiss: Date.now() - v2, expectedRemainingMs: 4000 - 1000 - ranFor };
    out.shot = shotHidden;
    P.save('hidden', out);
    return out;
  }, { init });
}

// ------------------------------------------------------------------------------------------
if (want('sound')) {
  const init = `(() => { window.__audio = { ctx: 0, audioEl: 0, play: 0, osc: 0, speech: 0, vibrate: 0 }; const wrap = (name) => { const C = window[name]; if (!C) return; window[name] = new Proxy(C, { construct(t, a) { window.__audio.ctx++; return new t(...a); } }); }; wrap('AudioContext'); wrap('webkitAudioContext'); const A = window.Audio; window.Audio = new Proxy(A, { construct(t, a) { window.__audio.audioEl++; return new t(...a); } }); const p = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { window.__audio.play++; return p.apply(this, arguments); }; if (window.speechSynthesis) { const s = window.speechSynthesis.speak; window.speechSynthesis.speak = function () { window.__audio.speech++; return s.apply(this, arguments); }; } if (navigator.vibrate) { const v = navigator.vibrate.bind(navigator); navigator.vibrate = function () { window.__audio.vibrate++; return v.apply(navigator, arguments); }; } })()`;
  results.sound = await both('desktop', async (P) => {
    for (const label of ['Render a toast', 'Success', 'Error', 'Action', 'Promise']) {
      await P.click(label, `render the ${label} toast and listen for any sound`);
      await delay(350);
    }
    // Dismiss one by swipe, let the rest expire.
    const r = await P.rect(P.S.toast, 0);
    P.log('drag', P.S.toast, 'swipe the front toast away and listen for any sound');
    await P.down(r.x, r.y);
    for (let i = 1; i <= 6; i++) { await P.move(r.x + i * 15, r.y, 1); await delay(15); }
    await P.up(r.x + 90, r.y);
    await delay(6500);
    const counters = await P.ev('window.__audio');
    const dom = await P.ev(`({ audio: document.querySelectorAll('audio').length, video: document.querySelectorAll('video').length, embed: document.querySelectorAll('embed,object').length })`);
    const media = P.net.filter((n) => n.type === 'Media' || /^(audio|video)\//.test(n.mime || '') || /\.(mp3|wav|ogg|m4a|aac|flac|webm|mp4)$/i.test(n.url));
    const types = {};
    for (const n of P.net) types[n.type] = (types[n.type] || 0) + 1;
    const out = { counters, dom, mediaResponses: media.length, mediaUrls: media.map((m) => m.url), responsesByType: types, nonGetRequests: P.reqs.filter((q) => q.method !== 'GET').map((q) => `${q.method} ${new URL(q.url).origin}${new URL(q.url).pathname}`) };
    P.save('sound', out);
    return out;
  }, { init });
}

fs.writeFileSync(path.join(HERE, `behaviours.${which}.json`), JSON.stringify(results, null, 1) + '\n');
console.log('done', which);
