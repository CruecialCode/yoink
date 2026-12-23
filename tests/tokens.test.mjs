import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeRun, tmpDir, yoink } from './_helpers.mjs';
import { writeJsonFile } from './_pixels.mjs';
import { forbiddenNames, withDefaults } from '../scripts/lib/run.mjs';
import { cssVarName, tokensToCss } from '../scripts/commands/tokens.mjs';

const DIGEST = {
  meta: { url: 'https://ground-control.test/', viewport: { id: 'desktop', width: 1440, height: 900, dpr: 1 } },
  fonts: { families: [
    { family: 'Inter', generic: 'sans-serif', share: 0.88, count: 400 },
    { family: 'JetBrains Mono', generic: 'monospace', share: 0.1, count: 40 },
    { family: 'Helvetica', generic: 'sans-serif', share: 0.02, count: 4 },
  ] },
  type: [
    { family: 'Inter', size_px: 14, line_px: 20, weight: 400, tracking_em: 0, count: 96 },
    { family: 'Inter', size_px: 14, line_px: 20, weight: 600, tracking_em: 0, count: 20 },
    { family: 'Inter', size_px: 48, line_px: 48, weight: 600, tracking_em: -0.03, count: 1 },
    { family: 'Inter', size_px: 20, line_px: 28, weight: 600, tracking_em: 0, count: 6 },
    { family: 'Inter', size_px: 13, line_px: 18, weight: 400, tracking_em: 0, count: 12 },
  ],
  color: {
    text: [{ value: '#171717', count: 320 }, { value: '#6f6f6f', count: 80 }, { value: '#6366f1', count: 3 }],
    fill: [{ value: '#ffffff', count: 41 }, { value: '#fcfcfc', count: 10 }, { value: '#f4f4f5', count: 6 }, { value: '#6366f1', count: 2 }, { value: '#ff0000', count: 1 }],
    border: [{ value: '#ededed', count: 14 }],
    ground_shares: [{ value: '#fcfcfc', share: 0.91 }, { value: '#ffffff', share: 0.09 }],
  },
  border: [{ width_px: 1, style: 'solid', color: '#ededed', count: 14 }],
  radius: [{ px: 6, count: 22 }, { px: 9999, count: 4 }, { px: 12, count: 3 }, { px: 0, count: 100 }],
  shadow: [{ value: '0 4px 12px rgba(0, 0, 0, 0.1)', count: 3 }],
  space: { unit: 4, values: [{ px: 16, kind: 'gap', count: 40 }, { px: 8, kind: 'padding', count: 30 }, { px: 24, kind: 'margin', count: 9 }, { px: 16, kind: 'padding', count: 5 }] },
  transition: [
    { property: 'opacity', duration_ms: 150, delay_ms: 0, easing: 'ease', count: 12 },
    { property: 'transform', duration_ms: 400, delay_ms: 0, easing: 'cubic-bezier(0.2, 0, 0, 1)', count: 4 },
    { property: 'color', duration_ms: 200, delay_ms: 0, easing: 'ease-out', count: 6 },
  ],
  counts: { text_sizes: 4 },
};

const TARGET = (name, slug, url) => [`name: ${name}`, `slug: ${slug}`, 'kind: web', `urls: [${url}]`, ''].join('\n');

function draft(target) {
  const run = makeRun(target);
  writeJsonFile(path.join(run, 'taste', 'measure', 'digest.json'), DIGEST);
  const r = yoink(['tokens', 'draft', '--run', run, '--json']);
  assert.equal(r.code, 0, r.stderr);
  return { run, out: JSON.parse(r.stdout) };
}

const names = (tokens) => Object.entries(tokens).flatMap(([g, group]) => Object.keys(group).map((n) => `${g}.${n}`));

test('tokens draft names roles by rule, all measured, each with evidence in the digest', () => {
  const { run, out } = draft(TARGET('Sample', 'sample', 'https://sample.test'));
  const t = out.tokens;
  assert.equal(t.color.ground.value, '#fcfcfc');
  assert.equal(t.color.ground.evidence, 'taste/measure/digest.json#color.ground_shares[0]');
  assert.equal(t.color.ink.value, '#171717');
  assert.equal(t.color['ink-soft'].value, '#6f6f6f');
  assert.equal(t.color.line.value, '#ededed');
  assert.equal(t.color.accent.value, '#6366f1', 'the red used once is not an accent');
  assert.equal(t.color.surface.value, '#ffffff');
  assert.equal(t.color['surface-2'].value, '#f4f4f5');
  assert.equal(t.font.sans.value, 'Inter, system-ui, sans-serif');
  assert.equal(t.font.mono.value, '"JetBrains Mono", ui-monospace, monospace');
  assert.equal(t.font.sans.swap, null);
  assert.deepEqual(Object.keys(t.type), ['title', 'heading', 'body', 'small']);
  assert.deepEqual(t.type.body.value, { size: '14px', line: '20px', weight: 400, tracking: '0' });
  assert.deepEqual(t.type.title.value, { size: '48px', line: '48px', weight: 600, tracking: '-0.03em' });
  assert.deepEqual(Object.fromEntries(Object.entries(t.radius).map(([k, v]) => [k, v.value])), { control: '6px', panel: '12px', pill: '9999px' });
  assert.equal(t.space.unit.value, '4px');
  assert.deepEqual(['step-1', 'step-2', 'step-3'].map((k) => t.space[k].value), ['8px', '16px', '24px']);
  assert.equal(t.shadow.raised.value, '0 4px 12px rgba(0, 0, 0, 0.1)');
  assert.deepEqual(t.motion.fast.value, { duration: '150ms', easing: 'ease' });
  assert.deepEqual(t.motion.base.value, { duration: '200ms', easing: 'ease-out' });
  assert.deepEqual(t.motion.slow.value, { duration: '400ms', easing: 'cubic-bezier(0.2, 0, 0, 1)' });
  for (const [g, group] of Object.entries(t)) {
    for (const [n, tok] of Object.entries(group)) {
      assert.equal(tok.how, 'measured', `${g}.${n}`);
      assert.match(tok.evidence, /^taste\/measure\/digest\.json#/, `${g}.${n}`);
    }
  }
  assert.deepEqual(Object.keys(t), ['color', 'font', 'type', 'radius', 'space', 'border', 'shadow', 'motion', 'sound']);
  assert.ok(fs.existsSync(path.join(run, 'taste', 'tokens.json')));
  assert.ok(fs.existsSync(path.join(run, 'taste', 'tokens.json.draft')));
});

test('tokens draft never emits a forbidden name, even when the target is named after the roles', () => {
  const yaml = TARGET('Ground Control', 'ground-control', 'https://www.surface-panel.io');
  const { out } = draft(yaml);
  const forbidden = forbiddenNames(withDefaults({ name: 'Ground Control', slug: 'ground-control', urls: ['https://www.surface-panel.io'] }));
  assert.ok(forbidden.includes('ground') && forbidden.includes('control') && forbidden.includes('surface') && forbidden.includes('panel'));
  const all = names(out.tokens);
  assert.ok(all.length > 15);
  for (const n of all) {
    const name = n.split('.')[1];
    for (const w of forbidden) assert.ok(!name.includes(w), `${n} contains the forbidden word ${w}`);
  }
  assert.equal(out.tokens.color.page.value, '#fcfcfc', 'ground falls back to page');
  assert.equal(out.tokens.radius.input.value, '6px', 'control falls back to input');
});

test('tokens draft writes the draft every time but never overwrites tokens.json', () => {
  const { run } = draft(TARGET('Sample', 'sample', 'https://sample.test'));
  const main = path.join(run, 'taste', 'tokens.json');
  fs.writeFileSync(main, '{"color": {}}\n');
  const r = yoink(['tokens', 'draft', '--run', run]);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /left alone/);
  assert.equal(fs.readFileSync(main, 'utf8'), '{"color": {}}\n');
});

test('tokens draft without a digest says to measure first', () => {
  const run = makeRun(TARGET('Sample', 'sample', 'https://sample.test'));
  const r = yoink(['tokens', 'draft', '--run', run]);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /measure/);
});

test('cssVarName and tokensToCss follow the naming in formats.md', () => {
  assert.equal(cssVarName('color', 'ink-soft'), '--color-ink-soft');
  assert.equal(cssVarName('motion', 'enter', 'duration'), '--motion-enter-duration');
  const css = tokensToCss({ color: { ground: { value: '#fcfcfc' } }, motion: { enter: { value: { duration: '400ms', easing: 'ease' } } } });
  assert.match(css, /^\/\* Generated by/);
  assert.match(css, /:root \{\n {2}--color-ground: #fcfcfc;\n {2}--motion-enter-duration: 400ms;\n {2}--motion-enter-easing: ease;\n\}\n$/);
});

test('tokens build writes a stable tokens.css from the clone tokens', () => {
  const clone = path.join(tmpDir(), 'my clone');
  const tokens = {
    sound: {},
    type: { body: { value: { size: '14px', line: '20px', weight: 400, tracking: '0' }, role: 'body' } },
    color: { ground: { value: '#fcfcfc' }, ink: { value: '#171717' } },
    font: { sans: { value: 'Inter, system-ui, sans-serif', swap: null } },
  };
  writeJsonFile(path.join(clone, 'tokens', 'tokens.json'), tokens);
  const r1 = yoink(['tokens', 'build', clone]);
  assert.equal(r1.code, 0, r1.stderr);
  const file = path.join(clone, 'tokens', 'tokens.css');
  const first = fs.readFileSync(file, 'utf8');
  assert.match(first, /--color-ground: #fcfcfc;/);
  assert.match(first, /--type-body-size: 14px;/);
  assert.match(first, /--type-body-weight: 400;/);
  assert.ok(first.indexOf('--color-ground') < first.indexOf('--font-sans') && first.indexOf('--font-sans') < first.indexOf('--type-body'),
    'groups in the fixed order');
  const r2 = yoink(['tokens', 'build', clone, '--json']);
  assert.equal(JSON.parse(r2.stdout).changed, false);
  assert.equal(fs.readFileSync(file, 'utf8'), first);
  assert.ok(!fs.existsSync(path.join(clone, 'tokens', '.history')), 'an identical rebuild moves nothing aside');
});

test('a structured token cannot end a declaration or the enclosing style tag', () => {
  for (const value of ['12px; color: blue', ['serif', '</style>'], '0}']) {
    assert.throws(() => tokensToCss({ type: { body: { value: { size: value } } } }), /invalid CSS token --type-body-size/);
  }
});
