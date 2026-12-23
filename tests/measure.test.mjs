import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { readJson, readJsonl } from '../scripts/lib/fsx.mjs';
import { breakpointsIn, keyframesRule, rootVarNames, spaceUnit } from '../scripts/commands/measure.mjs';
import { NO_CHROME, startSite, siteRun, yoinkAsync } from './_browser.mjs';
import { tmpDir } from './_helpers.mjs';

const CHILD_TMP = tmpDir('yoink-cli-tmp-');
const ours = () => spawnSync('pgrep', ['-f', CHILD_TMP], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean);
test.after(() => fs.rmSync(CHILD_TMP, { recursive: true, force: true }));

test('stylesheet text helpers: breakpoints, keyframes, root vars, space unit', () => {
  const css = '@media (max-width: 640px) { a {} } @media (min-width: 48em) and (max-width:1024px){b{}} @media (width >= 1280px) {}\n'
    + ':root { --ink: #111; --gap: 4px } html, body { --x: 1 } .a { --no: 2 }\n'
    + '@keyframes spin { from { transform: rotate(0) } to { transform: rotate(360deg) } } @keyframes other { to { opacity: 0 } }';
  assert.deepEqual(breakpointsIn(css), [640, 768, 1024, 1280]);
  assert.equal(keyframesRule(css, 'spin'), '@keyframes spin { from { transform: rotate(0) } to { transform: rotate(360deg) } }');
  assert.equal(keyframesRule(css, 'missing'), null);
  assert.deepEqual([...rootVarNames(css)].sort(), ['--gap', '--ink', '--x']);
  assert.equal(spaceUnit([{ px: 8, count: 5 }, { px: 16, count: 3 }, { px: 24, count: 2 }]), 8);
  assert.equal(spaceUnit([{ px: 4, count: 5 }, { px: 12, count: 3 }, { px: 16, count: 2 }]), 4);
  assert.equal(spaceUnit([{ px: 10, count: 8 }, { px: 20, count: 2 }]), 10);
  assert.equal(spaceUnit([{ px: 7, count: 5 }, { px: 13, count: 5 }]), null);
  assert.equal(spaceUnit([]), null);
});

test('measure on the fixture: digest with its colours, sizes and 150 ms transition; slices, hover pairs, copy', { skip: NO_CHROME }, async () => {
  const site = await startSite();
  try {
    const run = siteRun(site.url);
    const r = await yoinkAsync(['measure', `${site.url}/?utm=x`, '--run', run, '--dark', '--json'], { env: { TMPDIR: CHILD_TMP } });
    assert.equal(r.code, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.out, 'taste/measure');
    assert.equal(out.dark.unchanged, true, 'the fixture has no dark palette');
    const dir = path.join(run, 'taste', 'measure');
    const d = readJson(path.join(dir, 'digest.json'));

    assert.deepEqual(Object.keys(d), ['meta', 'fonts', 'type', 'color', 'border', 'radius', 'shadow', 'gradient', 'space',
      'width', 'transition', 'keyframes', 'vars', 'classes', 'breakpoints', 'icons', 'counts', 'warnings']);
    assert.equal(d.meta.url, `${site.url}/?utm=`, 'query values dropped');
    assert.equal(d.meta.title, 'Toast fixture');
    assert.deepEqual(d.meta.viewport, { id: 'desktop', width: 1024, height: 700, dpr: 1 });
    for (const k of ['ttfb_ms', 'fcp_ms', 'lcp_ms', 'load_ms', 'requests', 'transfer_bytes', 'script_bytes']) {
      assert.equal(typeof d.meta.perf[k], 'number', `perf.${k}`);
    }
    assert.ok(d.meta.perf.requests >= 3);

    const values = (list) => list.map((c) => c.value);
    assert.ok(values(d.color.text).includes('#171717'));
    assert.ok(values(d.color.text).includes('#6f6f6f'));
    assert.ok(values(d.color.fill).includes('#fcfcfc'));
    assert.ok(values(d.color.border).includes('#ededed'));
    assert.ok(Object.prototype.hasOwnProperty.call(d.color, 'ground_shares'));
    assert.deepEqual([...new Set(d.type.map((t) => t.size_px))].sort((a, b) => a - b), [13, 14, 16, 32]);
    const h1 = d.type.find((t) => t.size_px === 32);
    assert.deepEqual([h1.line_px, h1.weight, h1.tracking_em, h1.color, h1.tags], [40, 600, -0.02, '#171717', ['h1']]);
    assert.equal(d.fonts.families[0].family, 'system-ui');
    assert.equal(d.fonts.families[0].generic, 'sans-serif');
    assert.equal(d.fonts.families[0].declared, 'system-ui, -apple-system, "Segoe UI", sans-serif');
    assert.ok(d.transition.some((t) => t.property === 'background-color' && t.duration_ms === 150 && t.easing === 'ease'));
    assert.deepEqual(d.radius, [{ px: 6, count: 2 }]);
    assert.ok(d.border.some((b) => b.width_px === 1 && b.style === 'solid' && b.color === '#ededed'));
    assert.equal(d.space.unit, 8);
    assert.deepEqual(d.width, [{ px: 672, what: 'max-width', count: 1 }]);
    assert.equal(d.keyframes.length, 1);
    assert.equal(d.keyframes[0].name, 'rise');
    assert.equal(d.keyframes[0].duration_ms, 200);
    assert.match(d.keyframes[0].rule, /^@keyframes rise \{/);
    assert.ok(d.vars.some((v) => v.name === '--ink' && v.value === '#171717'));
    assert.deepEqual(d.breakpoints, [640]);
    assert.equal(d.icons.svg_count, 1);
    assert.deepEqual(d.icons.libraries, [{ name: 'lucide', count: 1 }]);
    assert.deepEqual(d.icons.stroke_widths, [{ value: 2, count: 1 }]);
    assert.ok(d.classes.some((c) => c.name === 'primary'));
    assert.deepEqual(d.counts, {
      elements: d.counts.elements, text_nodes: 6, words: 27, bordered: 2, pills: 0,
      text_styles: 6, text_sizes: 4, min_text_px: 13, colors: 5, shadows: 0, animations: 3,
    });

    for (const f of ['desktop-01.png', 'desktop-full.png', 'phone-01.png']) assert.ok(fs.existsSync(path.join(dir, 'shots', f)), f);
    const idx = readJson(path.join(dir, 'hover', 'index.json'));
    const cta = idx.controls.find((c) => c.name === 'Render a toast');
    assert.equal(cta.selector, '#render');
    assert.ok(cta.changed.some((c) => c.property === 'background-color' && c.rest === 'rgb(23, 23, 23)' && c.hover === 'rgb(51, 51, 51)'));
    assert.match(cta.transition, /background-color 0\.15s/);
    for (const s of ['rest', 'hover', 'focus']) assert.ok(fs.existsSync(path.join(dir, 'hover', cta.files[s])));

    const css = fs.readFileSync(path.join(dir, 'styles.css'), 'utf8');
    assert.match(css, /^\/\* source: http:\/\/127\.0\.0\.1:\d+\/style\.css \*\/\n:root \{/);
    const dom = fs.readFileSync(path.join(dir, 'dom.html'), 'utf8');
    assert.match(dom, /^<!doctype html>\n<html lang="en">/);
    assert.match(dom, /<p class="muted empty" id="empty"( hidden="")?>No toasts yet\.<\/p>/);
    assert.ok(out.files.includes('taste/measure/dom.html'));
    const copy = readJson(path.join(dir, 'copy.json')).strings;
    assert.deepEqual(copy.slice(0, 2).map((s) => [s.text, s.tag, s.role]),
      [['Toasts, on time', 'h1', 'heading'], ['A small page with one action. Press the button and a toast slides in.', 'p', 'paragraph']]);
    assert.ok(copy.every((s) => s.selector));
    assert.ok(Array.isArray(readJson(path.join(dir, 'assets.json')).assets));

    const log = readJsonl(path.join(run, 'actions.jsonl'));
    assert.equal(log.length, 1);
    assert.deepEqual([log[0].instrument, log[0].action, log[0].class, log[0].decision, log[0].stage], ['yoink-measure', 'measure', 'read', 'allowed', 3]);
  } finally {
    await site.close();
  }
  assert.deepEqual(ours(), []);
});

test('ground shares report a colour that is on the page, not the average of near colours', async () => {
  const { groundShares } = await import('../scripts/commands/measure.mjs');
  const { encodePng } = await import('../scripts/lib/png.mjs');
  const w = 100;
  const h = 100;
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const v = i < 7000 ? 0xfc : 0xff; // 70% page ground, 30% white cards: one 4-bit group
    data.set([v, v, v, 255], i * 4);
  }
  const { shares } = await groundShares(encodePng({ width: w, height: h, data }));
  assert.equal(shares[0].value, '#fcfcfc');
  assert.equal(shares[0].share, 1);
});
