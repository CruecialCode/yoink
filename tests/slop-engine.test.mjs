// The slop engine in-process: catalog lint, every detector kind, every named test, the layout
// analyser and the separation of a generated page from a crafted one against the real catalog.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, tmpDir } from './_helpers.mjs';
import { AREAS, lintCatalog, loadCatalog } from '../scripts/lib/slop/catalog.mjs';
import { CSS_RENDER, runEntry, scanCatalog } from '../scripts/lib/slop/detect.mjs';
import { TESTS, TEST_SPECS } from '../scripts/lib/slop/tests.mjs';
import { analyzeLayout } from '../scripts/lib/slop/page.mjs';

const FIX = path.join(ROOT, 'tests', 'fixtures', 'slop-page');
const readFix = (name) => fs.readFileSync(path.join(FIX, name), 'utf8');
const fixture = (n) => ({
  digest: JSON.parse(readFix(`${n}.digest.json`)),
  copy: JSON.parse(readFix(`${n}.copy.json`)),
  stylesheet: readFix(`${n}.css`),
  html: readFix(`${n}.dom.html`),
  live: JSON.parse(readFix(`${n}.live.json`)),
});

// A page stand-in that answers selector counts from a table, as page.evaluate would.
function fakePage(counts) {
  return {
    async evaluate(expr) {
      const m = expr.match(/querySelectorAll\((".*?")\)\.length/);
      if (!m) throw new Error('unexpected script');
      const sel = JSON.parse(m[1]);
      if (counts[sel] === 'error') return { error: 'bad selector' };
      return counts[sel] ?? 0;
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Catalog lint

const GOOD = `entries:
  - id: visual-sample
    name: A sample tell
    looks_like: "Something you can see"
    collapses_to: "A default"
    severity: 2
    intentional_when: "When it is the brand"
    detect:
      - kind: text
        pattern: '\\bseamless\\b'
        flags: i
        min: 1
      - kind: judge
        question: "Is it chosen?"
    sources:
      - https://example.org/post
`;

function tempCatalog(visual = GOOD, extra = {}) {
  const dir = tmpDir('yoink-cat-');
  for (const a of AREAS) fs.writeFileSync(path.join(dir, `${a}.yaml`), a === 'visual' ? visual : (extra[a] ?? 'entries: []\n'));
  return dir;
}

const lintOf = (yaml) => lintCatalog(loadCatalog(tempCatalog(yaml))).map((p) => p.problem);

describe('catalog lint', () => {
  test('the real catalog lints clean and has at least 60 entries', () => {
    const cat = loadCatalog();
    assert.deepEqual(lintCatalog(cat), []);
    assert.ok(cat.entries.length >= 60, `${cat.entries.length} entries`);
    assert.deepEqual(Object.keys(cat.areas), AREAS);
    assert.match(cat.version, /^[0-9a-f]{12}$/);
  });

  test('a valid minimal entry passes', () => {
    assert.deepEqual(lintOf(GOOD), []);
  });

  const broken = [
    ['missing field', GOOD.replace('    collapses_to: "A default"\n', ''), /missing collapses_to/],
    ['no intentional_when', GOOD.replace('    intentional_when: "When it is the brand"\n', ''), /missing intentional_when/],
    ['id not prefixed by area', GOOD.replace('id: visual-sample', 'id: copy-sample'), /does not start with its file's area/],
    ['no source', GOOD.replace('    sources:\n      - https://example.org/post\n', ''), /missing sources/],
    ['http source', GOOD.replace('https://example.org/post', 'http://example.org/post'), /not an https:\/\/ link/],
    ['severity out of range', GOOD.replace('severity: 2', 'severity: 4'), /severity "4" is not 1, 2 or 3/],
    ['unknown kind', GOOD.replace('kind: text', 'kind: vibes'), /unknown detector kind "vibes"/],
    ['pattern that does not compile', GOOD.replace("'\\bseamless\\b'", "'(unclosed'"), /does not compile/],
    ['unknown detector argument', GOOD.replace('        min: 1\n', '        min: 1\n        colour: red\n'), /unknown argument "colour"/],
    ['bad scope', GOOD.replace('        flags: i\n', '        flags: i\n        scope: footers\n'), /scope "footers"/],
    ['TODO left in a field', GOOD.replace('name: A sample tell', 'name: TODO'), /name still says TODO/],
    ['bad match', GOOD.replace('    severity: 2\n', '    severity: 2\n    match: most\n'), /match "most"/],
    ['name too long', GOOD.replace('name: A sample tell', `name: ${'x'.repeat(61)}`), /keep it under 60/],
    ['unknown field', GOOD.replace('    severity: 2\n', '    severity: 2\n    colour: red\n'), /unknown field "colour"/],
  ];
  for (const [label, yaml, re] of broken) {
    test(`fails: ${label}`, () => {
      const problems = lintOf(yaml);
      assert.ok(problems.some((p) => re.test(p)), `${label}: ${JSON.stringify(problems)}`);
    });
  }

  test('fails: duplicate id across files', () => {
    const dir = tempCatalog(GOOD, { layout: GOOD.replace(/visual-sample/, 'visual-sample') });
    const problems = lintCatalog(loadCatalog(dir)).map((p) => `${p.file} ${p.problem}`);
    assert.ok(problems.some((p) => /duplicate id/.test(p)), JSON.stringify(problems));
  });

  const testDetector = (body) => GOOD.replace(/      - kind: text\n(?:        .*\n)+?(?=      - kind: judge)/, body);
  test('fails: unknown test name, unknown test argument, missing required argument, bad library', () => {
    assert.ok(lintOf(testDetector('      - kind: test\n        name: vibe-check\n')).some((p) => /unknown test name "vibe-check"/.test(p)));
    assert.ok(lintOf(testDetector('      - kind: test\n        name: pill-count\n        min: 3\n        max: 9\n')).some((p) => /unknown argument "max"/.test(p)));
    assert.ok(lintOf(testDetector('      - kind: test\n        name: accent-hue\n        from: 235\n        min_sat: 0.6\n')).some((p) => /missing the argument "to"/.test(p)));
    assert.ok(lintOf(testDetector('      - kind: test\n        name: icon-library\n        library: bootstrap\n        share_gte: 0.9\n')).some((p) => /library must be one of/.test(p)));
    assert.ok(lintOf(testDetector('      - kind: test\n        name: word-list\n        words: [a]\n')).some((p) => /exactly one of per_1000_words, min/.test(p)));
    assert.ok(lintOf(testDetector('      - kind: test\n        name: eyebrow-headings\n        share_gte: 1.5\n')).some((p) => /share from 0 to 1/.test(p)));
    assert.deepEqual(lintOf(testDetector('      - kind: test\n        name: centered-hero\n')), []);
  });

  test('a file that does not parse is a problem, not a crash', () => {
    const problems = lintOf('entries:\n  - id: "unterminated\n');
    assert.ok(problems.some((p) => /yaml line/.test(p)), JSON.stringify(problems));
  });
});

// ---------------------------------------------------------------------------------------------
// Detector kinds

const entry = (detect, extra = {}) => ({ id: 'visual-x', area: 'visual', severity: 2, name: 'X', detect, ...extra });

const COPY = {
  strings: [
    { text: 'Seamless sync for teams', tag: 'h1', role: 'heading' },
    { text: 'Get started', tag: 'a', role: 'button' },
    { text: 'Learn more', tag: 'button', role: 'button' },
    { text: 'It is seamless and fast. Seamless again.', tag: 'p', role: 'text' },
  ],
};

describe('detector kinds', () => {
  test('text: scope selects headings, buttons or the rest; min counts matches across strings', async () => {
    const run = async (d) => (await runEntry(entry([{ kind: 'text', ...d }]), { copy: COPY })).hits;
    assert.equal((await run({ pattern: 'seamless', flags: 'i', scope: 'headings' }))[0].count, 1);
    assert.equal((await run({ pattern: 'seamless', flags: 'i', scope: 'body' }))[0].count, 2);
    assert.equal((await run({ pattern: 'seamless', flags: 'i' }))[0].count, 3);
    assert.equal((await run({ pattern: 'seamless', flags: 'i', min: 4 })).length, 0);
    assert.equal((await run({ pattern: '^(?:get started|learn more)$', flags: 'im', scope: 'buttons', min: 2 }))[0].count, 2);
    assert.equal((await run({ pattern: 'seamless', scope: 'headings' })).length, 0, 'case-sensitive without the i flag');
    const hit = (await run({ pattern: 'seamless', flags: 'i' }))[0];
    assert.equal(hit.evidence, 'screens/copy.json');
    assert.ok(hit.found.length <= 5 && hit.found.every((f) => f.length <= 120));
  });

  test('text: ^ and $ apply to each string, and per_1000_words compares a rate', async () => {
    const r = await runEntry(entry([{ kind: 'text', pattern: '^Learn more$', flags: 'm' }]), { copy: COPY });
    assert.equal(r.hits[0].count, 1);
    // 3 matches in 15 words is 200 per 1,000.
    const over = await runEntry(entry([{ kind: 'text', pattern: 'seamless', flags: 'i', per_1000_words: 199 }]), { copy: COPY });
    const under = await runEntry(entry([{ kind: 'text', pattern: 'seamless', flags: 'i', per_1000_words: 201 }]), { copy: COPY });
    assert.equal(over.hits.length, 1);
    assert.equal(under.hits.length, 0);
  });

  test('css: min counts distinct entries, share_gte sums counts over the whole list', async () => {
    const digest = { color: { text: [{ value: '#0f172a', count: 60 }, { value: '#6366f1', count: 10 }], fill: [{ value: '#ffffff', count: 30 }], border: [] } };
    const one = await runEntry(entry([{ kind: 'css', in: 'colors', pattern: '#(?:0f172a|ffffff)', min: 2 }]), { digest });
    assert.equal(one.hits[0].count, 2);
    assert.equal(one.hits[0].evidence, 'taste/measure/digest.json#color');
    const share = await runEntry(entry([{ kind: 'css', in: 'colors', pattern: '#0f172a', share_gte: 0.6 }]), { digest });
    assert.equal(share.hits[0].share, 0.6);
    const less = await runEntry(entry([{ kind: 'css', in: 'colors', pattern: '#0f172a', share_gte: 0.61 }]), { digest });
    assert.equal(less.hits.length, 0);
  });

  test('css: in stylesheet runs over the raw text and min counts matches', async () => {
    const stylesheet = 'a { transition: all 1s } b { transition: all 2s } c { transition-property: all; }';
    const hit = await runEntry(entry([{ kind: 'css', in: 'stylesheet', pattern: 'transition(?:-property)?:\\s*all\\b', min: 3 }]), { stylesheet });
    assert.equal(hit.hits[0].count, 3);
    assert.equal(hit.hits[0].evidence, 'taste/measure/styles.css');
    const lookahead = await runEntry(entry([{ kind: 'css', in: 'stylesheet', pattern: '(?<![\\s\\S])(?![\\s\\S]*prefers-reduced-motion)[\\s\\S]*?@keyframes\\s', min: 1 }]), { stylesheet: '@keyframes spin { to { rotate: 1turn } }' });
    assert.equal(lookahead.hits[0].count, 1);
    const guarded = await runEntry(entry([{ kind: 'css', in: 'stylesheet', pattern: '(?<![\\s\\S])(?![\\s\\S]*prefers-reduced-motion)[\\s\\S]*?@keyframes\\s', min: 1 }]), { stylesheet: '@keyframes spin {} @media (prefers-reduced-motion: reduce) {}' });
    assert.equal(guarded.hits.length, 0);
  });

  test('css: each digest list renders as slop.md says', () => {
    const d = {
      fonts: { families: [{ family: 'Inter', count: 3 }] },
      type: [{ family: 'Inter', size_px: 14, line_px: 20, weight: 400, tracking_em: 0, transform: 'none', color: '#171717', count: 9 }],
      color: { text: [{ value: '#171717', count: 2 }], fill: [{ value: '#171717', count: 1 }], border: [{ value: '#ededed', count: 1 }] },
      border: [{ width_px: 1, style: 'solid', color: '#ededed', count: 4 }],
      radius: [{ px: 8, count: 2 }, { px: 9999, count: 1 }],
      shadow: [{ value: '0 4px 12px rgba(0, 0, 0, 0.1)', count: 1 }],
      gradient: [{ value: 'linear-gradient(90deg, #6366f1, #a855f7)', count: 1 }],
      transition: [{ property: 'opacity', duration_ms: 150, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', delay_ms: 0, count: 2 }],
      keyframes: [{ name: 'pulse', count: 1 }],
      vars: [{ name: '--radius', value: '0.5rem' }],
      classes: [{ name: 'rounded-lg', count: 5 }],
    };
    const s = (k) => CSS_RENDER[k](d).map((e) => e.s);
    assert.deepEqual(s('fonts'), ['Inter']);
    assert.deepEqual(s('type'), ['Inter 14px/20px 400 0em none #171717']);
    assert.deepEqual(CSS_RENDER.colors(d), [{ s: '#171717', count: 3 }, { s: '#ededed', count: 1 }]);
    assert.deepEqual(s('borders'), ['1px solid #ededed']);
    assert.deepEqual(s('radii'), ['8px', '9999px']);
    assert.deepEqual(s('shadows'), ['0 4px 12px rgba(0, 0, 0, 0.1)']);
    assert.deepEqual(s('gradients'), ['linear-gradient(90deg, #6366f1, #a855f7)']);
    assert.deepEqual(s('transitions'), ['opacity 150ms cubic-bezier(0.4, 0, 0.2, 1) 0ms']);
    assert.deepEqual(s('keyframes'), ['pulse']);
    assert.deepEqual(s('vars'), ['--radius: 0.5rem']);
    assert.deepEqual(s('classes'), ['rounded-lg']);
  });

  test('html: the pattern over dom.html, skipped when the file is absent', async () => {
    const d = [{ kind: 'html', pattern: '<meta name="generator" content="[^"]*"', min: 1 }];
    const hit = await runEntry(entry(d), { html: '<html><meta name="generator" content="Lovable"></html>' });
    assert.equal(hit.hits[0].count, 1);
    const skip = await runEntry(entry(d), { html: null });
    assert.deepEqual(skip, { hits: [], questions: [], skipped: ['no dom.html beside the digest'] });
  });

  test('dom: counts from the page with min and max; skipped without a page', async () => {
    const page = fakePage({ 'a[href="#"]': 4, main: 0, 'p:has(': 'error' });
    assert.equal((await runEntry(entry([{ kind: 'dom', selector: 'a[href="#"]', min: 3 }]), { page })).hits[0].count, 4);
    assert.equal((await runEntry(entry([{ kind: 'dom', selector: 'a[href="#"]', min: 5 }]), { page })).hits.length, 0);
    assert.equal((await runEntry(entry([{ kind: 'dom', selector: 'main', max: 0 }]), { page })).hits.length, 1, 'max alone: a hit at or under max');
    assert.equal((await runEntry(entry([{ kind: 'dom', selector: 'a[href="#"]', max: 0 }]), { page })).hits.length, 0);
    assert.match((await runEntry(entry([{ kind: 'dom', selector: 'p:has(' }]), { page })).skipped[0], /selector failed/);
    const none = await runEntry(entry([{ kind: 'dom', selector: 'main' }]), { pageWhy: 'no browser (--no-browser)' });
    assert.deepEqual(none.skipped, ['no browser (--no-browser)']);
  });

  test('test: runs the named test; page tests skip without a page', async () => {
    const hit = await runEntry(entry([{ kind: 'test', name: 'pill-count', min: 2 }]), { digest: { counts: { pills: 3 } } });
    assert.equal(hit.hits[0].name, 'pill-count');
    assert.equal(hit.hits[0].evidence, 'taste/measure/digest.json#counts');
    const skip = await runEntry(entry([{ kind: 'test', name: 'icon-card-row', min: 1 }]), { digest: {} });
    assert.deepEqual(skip.skipped, ['no browser']);
    const noDigest = await runEntry(entry([{ kind: 'test', name: 'pill-count', min: 2 }]), {});
    assert.deepEqual(noDigest.skipped, ['no digest.json']);
  });

  test('judge: never hits, its question is collected', async () => {
    const r = await runEntry(entry([{ kind: 'judge', question: 'Chosen?' }]), { digest: {} });
    assert.deepEqual(r, { hits: [], questions: ['Chosen?'], skipped: [] });
  });

  test('match: all needs every machine detector; a skipped one counts as not hit', async () => {
    const detect = [
      { kind: 'test', name: 'pill-count', min: 1 },
      { kind: 'css', in: 'colors', pattern: '#f4f1ea', min: 1 },
      { kind: 'judge', question: 'q' },
    ];
    const digest = { counts: { pills: 2 }, color: { text: [{ value: '#f4f1ea', count: 1 }] } };
    assert.equal((await runEntry(entry(detect, { match: 'all' }), { digest })).hits.length, 2);
    const miss = await runEntry(entry(detect, { match: 'all' }), { digest: { ...digest, color: { text: [] } } });
    assert.equal(miss.hits.length, 0);
    const withDom = [...detect, { kind: 'dom', selector: 'x' }];
    const skipped = await runEntry(entry(withDom, { match: 'all' }), { digest, pageWhy: 'no browser' });
    assert.equal(skipped.hits.length, 0);
    assert.deepEqual(skipped.skipped, ['no browser']);
    const anyMode = await runEntry(entry(withDom), { digest, pageWhy: 'no browser' });
    assert.equal(anyMode.hits.length, 2);
    const s = await scanCatalog([entry(withDom, { match: 'all' })], { digest, pageWhy: 'no browser' });
    assert.deepEqual(s.skipped, [{ id: 'visual-x', why: 'no browser' }]);
  });
});

// ---------------------------------------------------------------------------------------------
// Named tests: each fires on a minimal positive and stays quiet on a negative

const words = (n, w = 'word') => Array.from({ length: n }, () => w).join(' ');
const copyOf = (...texts) => ({ strings: texts.map((t) => ({ text: t, tag: 'p', role: 'text' })) });

const CASES = {
  'accent-hue': [{ from: 235, to: 280, min_sat: 0.6 },
    { digest: { color: { text: [{ value: '#6366f1', count: 9 }, { value: '#111111', count: 50 }] } } },
    { digest: { color: { text: [{ value: '#0b6e69', count: 9 }, { value: '#6366f1', count: 2 }] } } }],
  'gradient-hue': [{ from: 235, to: 290, min: 1 },
    { digest: { gradient: [{ value: 'linear-gradient(90deg, #6366f1, #a855f7)', stops: ['#6366f1', '#a855f7'], count: 1 }] } },
    { digest: { gradient: [{ value: 'linear-gradient(#0b6e69, #0f766e)', count: 1 }] } }],
  'font-default': [{ families: ['Inter', 'Arial'], share_gte: 0.95 },
    { digest: { fonts: { families: [{ family: 'Inter', share: 0.97, count: 97 }, { family: 'Mono', share: 0.03, count: 3 }] } } },
    { digest: { fonts: { families: [{ family: 'Iowan Old Style', share: 0.8, count: 40 }, { family: 'Inter', share: 0.2, count: 10 }] } } }],
  'radius-uniform': [{ min_px: 12, share_gte: 0.8 },
    { digest: { radius: [{ px: 16, count: 9 }, { px: 4, count: 1 }] } },
    { digest: { radius: [{ px: 16, count: 5 }, { px: 4, count: 5 }] } }],
  'text-min-below': [{ px: 11 }, { digest: { counts: { min_text_px: 10 } } }, { digest: { counts: { min_text_px: 13 } } }],
  'grey-small-text': [{ max_px: 13, share_gte: 0.35 },
    { digest: { type: [{ size_px: 12, color: '#94a3b8', count: 5 }, { size_px: 16, color: '#0f172a', count: 5 }], color: { ground_shares: [{ value: '#0f172a', share: 0.9 }] } } },
    { digest: { type: [{ size_px: 12, color: '#94a3b8', count: 1 }, { size_px: 16, color: '#0f172a', count: 9 }], color: { ground_shares: [{ value: '#0f172a', share: 0.9 }] } } }],
  'boxed-containers': [{ min: 3 }, { layout: { boxedContainers: ['div.card 300x200', 'div.card 300x200', 'div.card 300x200'] } }, { layout: { boxedContainers: ['div.card 300x200'] } }],
  'pill-count': [{ min: 12 }, { digest: { counts: { pills: 12 } } }, { digest: { counts: { pills: 11 } } }],
  'dark-glow': [{ min: 2 },
    { digest: { color: { ground_shares: [{ value: '#09090b', share: 0.9 }] }, shadow: [{ value: '0 0 40px rgba(99, 102, 241, 0.6)', count: 1 }], gradient: [{ value: 'radial-gradient(circle, #a855f7, transparent)', count: 1 }] } },
    { digest: { color: { ground_shares: [{ value: '#ffffff', share: 0.9 }] }, shadow: [{ value: '0 0 40px rgba(99, 102, 241, 0.6)', count: 3 }] } }],
  'em-dash-rate': [{ per_1000_words: 15 }, { copy: copyOf(`${words(48)} — and — more`) }, { copy: copyOf(`${words(200)} — once`) }],
  'triplet-rate': [{ per_1000_words: 8 }, { copy: copyOf('Fast, simple, and secure.', words(50)) }, { copy: copyOf('Fast and simple.', words(50)) }],
  'not-x-but-y': [{ min: 2 },
    { copy: copyOf("It's not just a tool, it's a platform.", 'Not a feature. A platform.') },
    { copy: copyOf('This is not ready yet.', 'Nothing here, but soon.') }],
  'word-list': [{ words: ['seamless', 'cutting-edge'], per_1000_words: 20 },
    { copy: copyOf(`Seamless and cutting-edge ${words(40)}`) },
    { copy: copyOf(`Seamlessly ${words(40)} edge cutting`) }],
  'icon-library': [{ library: 'lucide', share_gte: 0.95 },
    { digest: { icons: { svg_count: 10, libraries: [{ name: 'lucide', count: 10 }] } } },
    { digest: { icons: { svg_count: 10, libraries: [{ name: 'lucide', count: 5 }] } } }],
  'infinite-pulse': [{ min: 2 },
    { digest: { keyframes: [{ name: 'pulse', iteration: 'infinite', count: 2 }] } },
    { digest: { keyframes: [{ name: 'pulse', iteration: '1', count: 5 }, { name: 'spin', iteration: 'infinite', count: 3 }] } }],
  'uniform-fade': [{ share_gte: 0.8 },
    { digest: { keyframes: [{ name: 'fade-up', duration_ms: 600, easing: 'ease', count: 9, rule: '@keyframes fade-up { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; } }' }] } },
    { digest: { keyframes: [{ name: 'fade', duration_ms: 600, easing: 'ease', count: 9, rule: '@keyframes fade { 0% { opacity: 0; } 100% { opacity: 1; } }' }] } }],
  'eyebrow-headings': [{ share_gte: 0.6 }, { layout: { eyebrows: { headings: 5, with: 4, samples: ['"Features" above "X"'] } } }, { layout: { eyebrows: { headings: 5, with: 1, samples: [] } } }],
  'icon-card-row': [{ min: 1 }, { layout: { iconCardRows: ['3 cards'] } }, { layout: { iconCardRows: [] } }],
  'cards-in-cards': [{ min: 3 }, { layout: { nestedCards: ['a', 'b', 'c'] } }, { layout: { nestedCards: ['a', 'b'] } }],
  'centered-hero': [{}, { layout: { centeredHero: { fires: true, why: 'centred' } } }, { layout: { centeredHero: { fires: false, why: 'left' } } }],
  'accent-word': [{}, { layout: { accentWords: ['"AI" in "Write with AI"'] } }, { layout: { accentWords: [] } }],
  'emoji-icons': [{ min: 3 }, { layout: { emojiIcons: ['a', 'b', 'c'] } }, { layout: { emojiIcons: ['a'] } }],
  'cta-repeat': [{ min: 3 }, { layout: { ctas: [{ text: 'get started', sections: 4 }] } }, { layout: { ctas: [{ text: 'get started', sections: 2 }] } }],
  'counter-jump': [{}, { layout: { counters: ['0 -> 812'] } }, { layout: { counters: [] } }],
  'dead-control': [{ min: 3 }, { layout: { deadControls: ['a', 'b', 'c'] } }, { layout: { deadControls: ['a'] } }],
};

describe('named tests', () => {
  test('every named test in slop.md has a case here', () => {
    assert.deepEqual(Object.keys(CASES).sort(), Object.keys(TEST_SPECS).sort());
    assert.deepEqual(Object.keys(TESTS).sort(), Object.keys(TEST_SPECS).sort());
  });
  for (const [name, [args, positive, negative]] of Object.entries(CASES)) {
    test(`${name}: hits on a positive, quiet on a negative`, () => {
      const hit = TESTS[name](args, positive);
      assert.ok(hit, `${name} should hit`);
      assert.ok(Array.isArray(hit.found) && hit.found.length >= 1 && hit.found.length <= 5);
      assert.ok(Number.isFinite(hit.count));
      assert.equal(TESTS[name](args, negative), null, `${name} should stay quiet`);
    });
  }
});

// ---------------------------------------------------------------------------------------------
// The layout analyser, on hand-made snapshots

let next = 0;
const node = (p, tag, extra = {}) => ({ i: next++, p, tag, cls: '', role: '', href: null, action: null, own: '', t: '', x: 0, y: 0, w: 100, h: 20, fs: 16, fw: 400, color: 'rgb(15, 23, 42)', ta: 'start', bd: false, sh: false, icon: false, btn: false, input: false, sec: -1, ...extra });

describe('layout analyser', () => {
  test('a generated hero and feature row', () => {
    next = 0;
    const nodes = [];
    const add = (...a) => {
      const n = node(...a);
      nodes.push(n);
      return n;
    };
    const body = add(-1, 'body', { w: 1440, h: 3000 });
    const hero = add(body.i, 'section', { w: 1440, h: 700, sec: -1 });
    const badge = add(hero.i, 'span', { own: 'New', t: 'New', fs: 12, y: 100, h: 20 });
    const h1 = add(hero.i, 'h1', { own: 'Write with', t: 'Write with AI today', ta: 'center', fs: 60, fw: 700, y: 130, h: 70, w: 900 });
    add(h1.i, 'span', { own: 'AI', t: 'AI', color: 'rgb(99, 102, 241)', y: 130 });
    add(hero.i, 'p', { own: 'A short line of copy here', t: 'A short line of copy here', y: 220 });
    add(hero.i, 'a', { own: 'Get started', t: 'Get started', btn: true, href: '#', y: 300, sec: hero.i });
    const feat = add(body.i, 'section', { y: 900, h: 600, w: 1440 });
    const h2 = add(feat.i, 'h2', { own: 'Features', t: 'Features', y: 900, fs: 36 });
    void h2;
    const grid = add(feat.i, 'div', { y: 1000, w: 1200, h: 300 });
    for (let k = 0; k < 3; k++) {
      const card = add(grid.i, 'div', { x: k * 400, y: 1000, w: 380, h: 300, bd: true });
      add(card.i, 'svg', { icon: true, y: 1010, w: 24, h: 24 });
      add(card.i, 'h3', { own: `Feature ${k}`, t: `Feature ${k}`, y: 1050, fw: 600 });
      add(card.i, 'p', { own: 'One line of vague benefit copy', t: 'One line of vague benefit copy', y: 1080 });
      add(card.i, 'div', { y: 1120, w: 300, h: 60, bd: true });
    }
    const ul = add(body.i, 'ul', { y: 1600 });
    add(ul.i, 'li', { own: '✅ Unlimited docs', t: '✅ Unlimited docs', y: 1600 });
    add(body.i, 'a', { own: 'Get started', t: 'Get started', btn: true, href: '#', y: 1700, sec: feat.i });
    add(body.i, 'p', { own: '0', t: '0', num: { before: '0', after: '812', changed: true }, tab: false, y: 1800 });

    const r = analyzeLayout({ vw: 1440, vh: 900, nodes });
    assert.equal(r.eyebrows.with, 1);
    assert.match(r.eyebrows.samples[0], /"New" above "Write with AI today"/);
    assert.equal(r.iconCardRows.length, 1);
    assert.equal(r.nestedCards.length, 3);
    assert.equal(r.centeredHero.fires, true, r.centeredHero.why);
    assert.equal(r.accentWords.length, 1);
    assert.equal(r.emojiIcons.length, 1);
    assert.deepEqual(r.ctas[0], { text: 'get started', sections: 2 });
    assert.equal(r.counters.length, 1);
    assert.equal(r.deadControls.length, 2);
    void badge;
  });

  test('a left-aligned headline in a centred column is not a centred hero', () => {
    next = 0;
    const body = node(-1, 'body', { w: 1440, h: 2000 });
    const col = node(body.i, 'div', { x: 360, w: 720, h: 600 });
    const h1 = node(col.i, 'h1', { own: 'Tide times for 412 stations', t: 'Tide times for 412 stations', x: 384, w: 560, y: 80, ta: 'start' });
    const a = node(col.i, 'a', { own: 'Download', t: 'Download', btn: true, href: '/download', y: 300 });
    const r = analyzeLayout({ vw: 1440, vh: 900, nodes: [body, col, h1, a] });
    assert.equal(r.centeredHero.fires, false);
    assert.deepEqual(r.deadControls, []);
  });
});

// ---------------------------------------------------------------------------------------------
// Separation, against the real catalog

describe('separation: generated against crafted', () => {
  const catalog = loadCatalog();
  const inputsOf = (f, withPage) => ({
    digest: f.digest, copy: f.copy, stylesheet: f.stylesheet, html: f.html,
    ...(withPage ? { page: fakePage(f.live.dom), layout: f.live.layout } : { pageWhy: 'no browser (--no-browser)' }),
  });

  for (const withPage of [false, true]) {
    const label = withPage ? 'with the recorded live page' : 'without a browser';
    test(`${label}: many candidates on the generated page, two or fewer on the crafted one`, async () => {
      const gen = await scanCatalog(catalog.entries, inputsOf(fixture('generated'), withPage));
      const craft = await scanCatalog(catalog.entries, inputsOf(fixture('crafted'), withPage));
      const ids = (r) => r.candidates.map((c) => c.id);
      assert.ok(gen.candidates.length >= 20, `generated: ${gen.candidates.length} ${ids(gen)}`);
      assert.ok(craft.candidates.length <= 2, `crafted: ${ids(craft)}`);
      assert.ok(gen.score.weighted >= 5 * Math.max(1, craft.score.weighted), `weighted ${gen.score.weighted} against ${craft.score.weighted}`);
      for (const must of ['visual-indigo-gradient', 'copy-launch-buzzwords', 'copy-not-x-but-y', 'visual-default-sans']) {
        assert.ok(ids(gen).includes(must), `generated misses ${must}`);
      }
      if (withPage) {
        for (const must of ['layout-icon-card-row', 'layout-centered-hero', 'interaction-dead-links', 'imagery-emoji-icons', 'layout-cards-in-cards']) {
          assert.ok(ids(gen).includes(must), `generated misses ${must}`);
        }
        assert.equal(gen.skipped.length, 0);
      } else {
        assert.ok(gen.skipped.some((s) => s.id === 'layout-icon-card-row' && /no browser/.test(s.why)));
      }
      const sorted = [...gen.candidates].sort((a, b) => b.severity - a.severity || (a.id < b.id ? -1 : 1));
      assert.deepEqual(ids(gen), sorted.map((c) => c.id), "sorted by severity then id");
      for (const c of gen.candidates) {
        for (const h of c.hits) {
          assert.ok(h.evidence, `${c.id} hit has evidence`);
          assert.ok(h.found.length <= 5 && h.found.every((s) => s.length <= 120), `${c.id} samples`);
        }
      }
    });
  }
});

// ---------------------------------------------------------------------------------------------
// refresh's sentence finder

describe('refresh sentences', async () => {
  const { sentences, namesATell, queueId } = await import('../scripts/lib/slop/queue.mjs');
  test('markup, markdown lists and table cells become sentences; separator rows and short cells go', () => {
    const md = '# Gates\n| Gate | Tier | The tell |\n|---|---|---|\n| 74 | Reflex | The stock swatch: a framework default palette as a token. |\n- **Bold** item that names a default look.\n<p>One. Two sentences here.</p>';
    assert.deepEqual(sentences(md), ['Gates', 'The stock swatch: a framework default palette as a token.', 'Bold item that names a default look.', 'One.', 'Two sentences here.']);
  });
  test('a tell needs a cue and 20 to 400 characters; ids are stable', () => {
    assert.equal(namesATell('The biggest giveaway is the glow.'), true);
    assert.equal(namesATell('Slop.'), false);
    assert.equal(namesATell('A long sentence about the weather and nothing else.'), false);
    assert.equal(namesATell('Set a sensible default for every form field on the page.'), false, 'a weak cue alone is not a tell');
    assert.equal(namesATell('The default look of every AI landing page is a centred hero.'), true, 'a weak cue with a maker word is');
    assert.equal(namesATell(`A default ${'x'.repeat(400)}`), false);
    assert.equal(queueId('The  Default look!'), queueId('the default look'));
  });
});
