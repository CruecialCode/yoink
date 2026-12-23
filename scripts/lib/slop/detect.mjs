// The detector engine: runs one catalog entry against the inputs. A hit is a candidate, never a
// verdict. A detector whose input is missing is skipped with the reason, never a hit or a miss.

import { compile } from './catalog.mjs';
import { TESTS, TEST_SPECS, copyStrings, digestColors, excerpt, samples, wordCount } from './tests.mjs';
import { LAYOUT_SCRIPT, selectorScript } from './page.mjs';

// inputs: {digest, copy, stylesheet, html, page, layout, refs}. Any may be null. `page` has
// evaluate(expr, {awaitPromise}); `layout` is an analyzeLayout result, used instead of running
// the layout script when present. `refs` are the run-relative paths used as evidence pointers.
const DEFAULT_REFS = {
  digest: 'taste/measure/digest.json', copy: 'screens/copy.json', stylesheet: 'taste/measure/styles.css',
  html: 'taste/measure/dom.html', page: null,
};

const arr = (v) => (Array.isArray(v) ? v : []);

function refs(inputs) {
  return { ...DEFAULT_REFS, ...(inputs.refs || {}) };
}

function pointer(inputs, what) {
  const r = refs(inputs);
  if (what === 'page') return r.page || 'page';
  if (what === 'copy') return r.copy;
  const [key, frag] = what.split('#');
  return frag ? `${r[key] ?? key}#${frag}` : (r[key] ?? key);
}

// One string per digest entry, as slop.md's table renders it, with the element count it carries.
const fmt = (n) => (n === null || n === undefined ? '' : String(n));
export const CSS_RENDER = {
  fonts: (d) => arr(d?.fonts?.families).map((f) => ({ s: fmt(f.family), count: f.count })),
  type: (d) => arr(d?.type).map((t) => ({
    s: `${fmt(t.family)} ${fmt(t.size_px)}px/${t.line_px === null || t.line_px === undefined ? 'normal' : `${t.line_px}px`} ${fmt(t.weight)} ${fmt(t.tracking_em ?? 0)}em ${fmt(t.transform ?? 'none')} ${fmt(t.color)}`,
    count: t.count,
  })),
  colors: (d) => digestColors(d).map((c) => ({ s: c.value, count: c.count })),
  borders: (d) => arr(d?.border).map((b) => ({ s: `${fmt(b.width_px)}px ${fmt(b.style)} ${fmt(b.color)}`, count: b.count })),
  radii: (d) => arr(d?.radius).map((r) => ({ s: `${fmt(r.px)}px`, count: r.count })),
  shadows: (d) => arr(d?.shadow).map((s) => ({ s: fmt(s.value), count: s.count })),
  gradients: (d) => arr(d?.gradient).map((g) => ({ s: fmt(g.value), count: g.count })),
  transitions: (d) => arr(d?.transition).map((t) => ({ s: `${fmt(t.property)} ${fmt(t.duration_ms)}ms ${fmt(t.easing)} ${fmt(t.delay_ms ?? 0)}ms`, count: t.count })),
  keyframes: (d) => arr(d?.keyframes).map((k) => ({ s: fmt(k.name), count: k.count })),
  vars: (d) => arr(d?.vars).map((v) => ({ s: `${fmt(v.name)}: ${fmt(v.value)}`, count: v.count ?? 1 })),
  classes: (d) => arr(d?.classes).map((c) => ({ s: fmt(c.name), count: c.count })),
};

const DIGEST_KEY = {
  fonts: 'fonts', type: 'type', colors: 'color', borders: 'border', radii: 'radius', shadows: 'shadow',
  gradients: 'gradient', transitions: 'transition', keyframes: 'keyframes', vars: 'vars', classes: 'classes',
};

function inScope(s, scope) {
  const tag = String(s.tag ?? '').toLowerCase();
  const role = String(s.role ?? '').toLowerCase();
  const heading = /^h[1-6]$/.test(tag) || role === 'heading';
  const button = tag === 'button' || role === 'button';
  if (!scope || scope === 'all') return true;
  if (scope === 'headings') return heading;
  if (scope === 'buttons') return button;
  return !heading && !button;
}

const count = (n) => (Number.isFinite(Number(n)) ? Number(n) : 1);
const round = (n) => Math.round(n * 1000) / 1000;

function textDetector(d, inputs) {
  if (!inputs.copy) return { skip: 'no copy.json' };
  const strings = copyStrings(inputs.copy).filter((s) => inScope(s, d.scope)).map((s) => s.text);
  const re = compile(d.pattern, d.flags);
  let n = 0;
  const found = [];
  for (const s of strings) {
    for (const m of s.matchAll(re)) {
      n++;
      found.push(excerpt(s, m.index, m[0].length));
      if (m[0] === '') break;
    }
  }
  const hit = { kind: 'text', scope: d.scope || 'all', evidence: pointer(inputs, 'copy'), found: samples(found), count: n };
  if (d.per_1000_words !== undefined) {
    const words = strings.reduce((a, s) => a + wordCount(s), 0);
    const rate = words ? (n / words) * 1000 : 0;
    return n > 0 && rate >= d.per_1000_words ? { hit: { ...hit, rate: Math.round(rate * 10) / 10 } } : { miss: true };
  }
  return n >= (d.min ?? 1) && n > 0 ? { hit } : { miss: true };
}

function cssDetector(d, inputs) {
  if (d.in === 'stylesheet') {
    if (typeof inputs.stylesheet !== 'string') return { skip: 'no styles.css' };
    const re = compile(d.pattern, d.flags);
    let n = 0;
    const found = [];
    for (const m of inputs.stylesheet.matchAll(re)) {
      n++;
      // A long match (a lookahead over the whole sheet) is shown by its end, where the tell is.
      found.push(m[0] === '' ? '(the whole stylesheet)' : m[0].length > 120 ? `…${m[0].slice(-119)}` : m[0]);
      if (n > 10000) break;
    }
    const hit = { kind: 'css', in: 'stylesheet', evidence: pointer(inputs, 'stylesheet'), found: samples(found), count: n };
    return n > 0 && n >= (d.min ?? 1) ? { hit } : { miss: true };
  }
  if (!inputs.digest) return { skip: 'no digest.json' };
  const list = CSS_RENDER[d.in](inputs.digest);
  const re = compile(d.pattern, d.flags, '');
  const matching = list.filter((e) => re.test(e.s));
  const evidence = pointer(inputs, `digest#${DIGEST_KEY[d.in]}`);
  if (d.share_gte !== undefined) {
    const total = list.reduce((a, e) => a + count(e.count), 0);
    const used = matching.reduce((a, e) => a + count(e.count), 0);
    const share = total ? used / total : 0;
    if (!matching.length || share < d.share_gte) return { miss: true };
    return { hit: { kind: 'css', in: d.in, evidence, found: samples(matching.map((e) => e.s)), count: used, share: round(share) } };
  }
  if (!matching.length || matching.length < (d.min ?? 1)) return { miss: true };
  return { hit: { kind: 'css', in: d.in, evidence, found: samples(matching.map((e) => e.s)), count: matching.length } };
}

function htmlDetector(d, inputs) {
  if (typeof inputs.html !== 'string') return { skip: 'no dom.html beside the digest' };
  const re = compile(d.pattern, d.flags);
  let n = 0;
  const found = [];
  for (const m of inputs.html.matchAll(re)) {
    n++;
    found.push(m[0] || excerpt(inputs.html, m.index, 0));
    if (m[0] === '' && n > 10000) break;
  }
  return n > 0 && n >= (d.min ?? 1)
    ? { hit: { kind: 'html', evidence: pointer(inputs, 'html'), found: samples(found), count: n } }
    : { miss: true };
}

async function domDetector(d, inputs) {
  if (!inputs.page) return { skip: inputs.pageWhy || 'no browser' };
  const n = await inputs.page.evaluate(selectorScript(d.selector), { awaitPromise: false });
  if (n && typeof n === 'object' && n.error) return { skip: `selector failed in the page: ${n.error}` };
  const c = Number(n) || 0;
  const min = d.min ?? (d.max === undefined ? 1 : 0);
  const ok = c >= min && (d.max === undefined || c <= d.max);
  if (!ok) return { miss: true };
  const what = `${c} element${c === 1 ? '' : 's'} match${c === 1 ? 'es' : ''}`;
  return { hit: { kind: 'dom', selector: d.selector, evidence: pointer(inputs, 'page'), found: [what], count: c } };
}

const layoutCache = new WeakMap();

async function layoutOf(inputs) {
  if (inputs.layout) return inputs.layout;
  if (!inputs.page) return null;
  if (!layoutCache.has(inputs.page)) layoutCache.set(inputs.page, inputs.page.evaluate(LAYOUT_SCRIPT, { awaitPromise: true }));
  return layoutCache.get(inputs.page);
}

async function testDetector(d, inputs) {
  const spec = TEST_SPECS[d.name];
  const fn = TESTS[d.name];
  if (!spec || !fn) return { skip: `unknown test ${d.name}` };
  const args = { ...d };
  delete args.kind;
  delete args.name;
  let ctx;
  if (spec.needs === 'page') {
    const layout = await layoutOf(inputs);
    if (!layout) return { skip: inputs.pageWhy || 'no browser' };
    ctx = { layout };
  } else if (spec.needs === 'copy') {
    if (!inputs.copy) return { skip: 'no copy.json' };
    ctx = { copy: inputs.copy };
  } else {
    if (!inputs.digest) return { skip: 'no digest.json' };
    ctx = { digest: inputs.digest };
  }
  const r = fn(args, ctx);
  if (!r) return { miss: true };
  const { evidence, ...rest } = r;
  return { hit: { kind: 'test', name: d.name, evidence: pointer(inputs, evidence || spec.needs), ...rest } };
}

async function runDetector(d, inputs) {
  try {
    switch (d.kind) {
      case 'text': return textDetector(d, inputs);
      case 'css': return cssDetector(d, inputs);
      case 'html': return htmlDetector(d, inputs);
      case 'dom': return await domDetector(d, inputs);
      case 'test': return await testDetector(d, inputs);
      default: return { skip: `unknown detector kind ${d.kind}` };
    }
  } catch (err) {
    return { skip: `detector failed: ${String(err && err.message || err).split('\n')[0]}` };
  }
}

// -> {hits, questions, skipped}. skipped: [reason] for each detector that could not run.
export async function runEntry(entry, inputs) {
  const hits = [];
  const questions = [];
  const skipped = [];
  let machine = 0;
  let missed = 0;
  for (const d of arr(entry.detect)) {
    if (!d || typeof d !== 'object') continue;
    if (d.kind === 'judge') {
      if (typeof d.question === 'string' && d.question.trim()) questions.push(d.question);
      continue;
    }
    machine++;
    const r = await runDetector(d, inputs);
    if (r.hit) hits.push(r.hit);
    else if (r.skip) skipped.push(r.skip);
    else missed++;
  }
  // match: all needs every machine detector to hit; a skipped one counts as not hit.
  if (entry.match === 'all' && (missed > 0 || skipped.length > 0 || hits.length !== machine)) {
    return { hits: [], questions, skipped };
  }
  return { hits, questions, skipped };
}

const unique = (list) => [...new Set(list)];

// Runs every entry. -> the body of slop-candidates.json from `candidates` on.
export async function scanCatalog(entries, inputs) {
  const candidates = [];
  const skipped = [];
  const judgeOnly = [];
  for (const entry of entries) {
    const r = await runEntry(entry, inputs);
    const machine = arr(entry.detect).filter((d) => d && d.kind !== 'judge').length;
    if (r.hits.length) {
      candidates.push({
        id: entry.id, area: entry.area, severity: entry.severity, name: entry.name,
        hits: r.hits, questions: r.questions, intentional_when: entry.intentional_when,
      });
    } else if (r.skipped.length) {
      skipped.push({ id: entry.id, why: unique(r.skipped).join('; ') });
    } else if (machine === 0) {
      judgeOnly.push({ id: entry.id, area: entry.area, severity: entry.severity, name: entry.name, questions: r.questions, intentional_when: entry.intentional_when });
    }
  }
  const bySev = (a, b) => (b.severity ?? 0) - (a.severity ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  candidates.sort(bySev);
  skipped.sort((a, b) => (a.id < b.id ? -1 : 1));
  judgeOnly.sort(bySev);
  const byArea = {};
  for (const c of candidates) byArea[c.area] = (byArea[c.area] || 0) + 1;
  return {
    candidates,
    judge_only: judgeOnly,
    skipped,
    score: { hits: candidates.length, weighted: candidates.reduce((a, c) => a + (Number(c.severity) || 0), 0), by_area: byArea },
  };
}
