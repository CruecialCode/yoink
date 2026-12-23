import { comparePixels, sideBySide, sideBySideSize, round, DEFAULT_CHANNEL } from '../../skills/yoink-ui/scripts/lib/pixels.mjs';
export { comparePixels, sideBySide, sideBySideSize };
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { ensureDir, readJson, sha256File, writeBytes, writeJson, writeText } from '../lib/fsx.mjs';
import { findRun, loadTarget, paths, rel, sideDir } from '../lib/run.mjs';
import { emit } from '../lib/out.mjs';
import { decodePng, encodePng } from '../lib/png.mjs';
import { maxDeviation, normalizeEasingText, parseEasing } from '../lib/easing.mjs';
import { analyseMotion } from './motion.mjs';
import { cssVarName, GROUPS as TOKEN_GROUPS } from './tokens.mjs';

export const usage = `Y compare [--round N] [--only ID]... [--channel-threshold 16] [--max-diff-pct 1.0] [--run D] [--json]
Y compare <a.png> <b.png> --out <dir> [--channel-threshold 16] [--max-diff-pct 1.0] [--json]
Pairs source and clone captures by id from screens/manifest.json and clone-screens/manifest.json.
Shots: pixel diff, changed regions, a side-by-side (source, clone, diff). Motion: duration delta,
largest curve deviation, declared easing equality. Probes: deep equality. Copy strings against the
clone's catalogue and captures; tokens against the clone's tokens and their use. Writes
parity/round-N/ (default: the next round) with <id>.side.png, <id>.diff.png, report.json and
report.md. Exit 1 when anything fails or is missing on the clone side.`;

export const DEFAULTS = { channel: DEFAULT_CHANNEL, max_diff_pct: 1.0, timing_ms: 17, timing_pct: 5, curve_dev: 0.05 };

function loadPng(file) {
  let buf;
  try {
    buf = fs.readFileSync(file);
  } catch {
    throw new YoinkError(`no such image: ${file}`, 2);
  }
  try {
    return decodePng(buf);
  } catch (err) {
    throw new YoinkError(`${file}: ${err.message}`);
  }
}

// Decodes, compares and writes the two images; paths in the result are as `show` renders them.
export function pixelResult(id, srcFile, cloneFile, outDir, th, show) {
  const a = loadPng(srcFile);
  const b = loadPng(cloneFile);
  const cmp = comparePixels(a, b, { channel: th.channel });
  const sideFile = path.join(outDir, `${id}.side.png`);
  const diffFile = path.join(outDir, `${id}.diff.png`);
  writeBytes(diffFile, encodePng(cmp.diff));
  writeBytes(sideFile, encodePng(sideBySide(a, b, cmp.diff)));
  return {
    id,
    type: 'pixel',
    pass: cmp.dimensionsEqual && cmp.diffPct <= th.max_diff_pct,
    diff_pct: cmp.diffPct,
    dimensions_equal: cmp.dimensionsEqual,
    source: show(srcFile),
    clone: show(cloneFile),
    side: show(sideFile),
    diff: show(diffFile),
    regions: cmp.regions,
    ...(cmp.dimensionsEqual ? {} : { source_size: [a.width, a.height], clone_size: [b.width, b.height] }),
  };
}

// ---- timing ------------------------------------------------------------------------------

function declaredEasing(file) {
  if (!/\.json$/i.test(file)) return null;
  let doc;
  try {
    doc = readJson(file);
  } catch {
    return null;
  }
  if (!doc || doc.how !== 'trace') return null;
  const list = Array.isArray(doc.declared) ? doc.declared : [];
  const text = list.find((d) => d && d.easing)?.easing ?? doc.easing ?? null;
  return parseEasing(text) ? text : null;
}

export function compareTiming(src, clone, th, { sourceEasing = null, cloneEasing = null, bothTraces = false } = {}) {
  const delta = clone.duration_ms - src.duration_ms;
  let dev;
  if (!src.curve.length && !clone.curve.length) dev = 0;
  else if (!src.curve.length || !clone.curve.length) dev = 1;
  else dev = maxDeviation(src.curve, clone.curve);
  const easingEqual = sourceEasing && cloneEasing ? normalizeEasingText(sourceEasing) === normalizeEasingText(cloneEasing) : null;
  const allowed = Math.max(th.timing_ms, (th.timing_pct / 100) * src.duration_ms);
  let pass = Math.abs(delta) <= allowed && dev <= th.curve_dev;
  if (bothTraces && sourceEasing && cloneEasing) pass = pass && easingEqual === true;
  return {
    pass,
    duration_delta_ms: round(delta, 1),
    curve_max_dev: round(dev, 3),
    easing_equal: easingEqual,
    source_duration_ms: src.duration_ms,
    clone_duration_ms: clone.duration_ms,
  };
}

// An interrupted source trace also needs the clone to react to the interruption the same way:
// retarget (a small jump) or restart (a large one).
const JUMP_TOLERANCE = 0.05;

function traceInterrupt(file) {
  if (!/\.json$/i.test(file)) return null;
  try {
    const doc = readJson(file);
    return doc && doc.interrupt && typeof doc.interrupt === 'object' ? doc.interrupt : null;
  } catch {
    return null;
  }
}

export function compareInterrupt(sourceFile, cloneFile, pass) {
  const src = traceInterrupt(sourceFile);
  if (!src || !Number.isFinite(src.jump)) return {};
  const cln = traceInterrupt(cloneFile);
  if (!cln || !Number.isFinite(cln.jump)) return { pass: false, interrupt_jump_delta: null, error: 'the source trace is interrupted and the clone trace is not' };
  const delta = round(cln.jump - src.jump, 3);
  return { pass: pass && Math.abs(delta) <= JUMP_TOLERANCE, interrupt_jump_delta: delta };
}

// ---- probes ------------------------------------------------------------------------------

const isObj = (v) => v !== null && typeof v === 'object';
const childPath = (base, key) => (typeof key === 'number' ? `${base}[${key}]` : base ? `${base}.${key}` : String(key));

export function deepDiff(a, b, base = '', out = [], limit = 20) {
  if (out.length >= limit) return out;
  if (Array.isArray(a) && Array.isArray(b)) {
    for (let i = 0; i < Math.max(a.length, b.length) && out.length < limit; i++) {
      if (i >= a.length || i >= b.length) out.push({ path: childPath(base, i), source: a[i] ?? null, clone: b[i] ?? null });
      else deepDiff(a[i], b[i], childPath(base, i), out, limit);
    }
    return out;
  }
  if (isObj(a) && isObj(b) && !Array.isArray(a) && !Array.isArray(b)) {
    for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
      if (out.length >= limit) break;
      if (!(k in a) || !(k in b)) out.push({ path: childPath(base, k), source: k in a ? a[k] : null, clone: k in b ? b[k] : null });
      else deepDiff(a[k], b[k], childPath(base, k), out, limit);
    }
    return out;
  }
  if (!Object.is(a, b) && JSON.stringify(a) !== JSON.stringify(b)) out.push({ path: base || '(value)', source: a, clone: b });
  return out;
}

function probeValue(file) {
  const doc = readJson(file);
  return isObj(doc) && !Array.isArray(doc) && 'value' in doc ? doc.value : doc;
}

// ---- strings and values -------------------------------------------------------------------

function cloneLayers(cloneDir) {
  const meta = readJson(path.join(cloneDir, 'yoink.clone.json'), {});
  return {
    tokens: 'tokens', components: 'components', copy: 'copy', screens: 'screens',
    ...(isObj(meta?.layers) ? meta.layers : {}),
  };
}

const squash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

function walkText(dir, out = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries.sort((x, y) => x.name.localeCompare(y.name))) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkText(p, out);
    else if (e.isFile() && fs.statSync(p).size < 2_000_000) out.push(fs.readFileSync(p, 'utf8'));
  }
  return out;
}

function stringResults(runDir, copy, cloneDir, layers, cloneManifest, keep) {
  if (!copy) return { results: [], note: 'string checks skipped: screens/copy.json does not exist' };
  const catalog = readJson(path.join(cloneDir, layers.copy, 'catalog.json'), null);
  const textFiles = new Map((cloneManifest?.shots || []).filter((s) => s.text).map((s) => [s.id, s.text]));
  const cache = new Map();
  const cloneText = (id) => {
    if (cache.has(id)) return cache.get(id);
    const relFile = textFiles.get(id) || `clone-screens/text/${id}.json`;
    const list = readJson(path.join(runDir, relFile), null);
    const texts = Array.isArray(list) ? list.map((x) => squash(isObj(x) ? x.text : x)).filter(Boolean) : null;
    cache.set(id, texts);
    return texts;
  };
  const results = [];
  for (const s of copy.strings || []) {
    if (!s || !s.key || !keep(s.key)) continue;
    const r = { id: s.key, type: 'string', pass: false };
    if (!catalog) r.reason = `no catalogue at ${layers.copy}/catalog.json in the clone`;
    else if (!(s.key in catalog)) r.reason = 'key missing from the clone catalogue';
    else if (catalog[s.key] !== s.text) r.reason = 'catalogue text differs from the source';
    else {
      const want = squash(s.text);
      const seen = Array.isArray(s.seen_in) ? s.seen_in : [];
      const captured = seen.map(cloneText).filter(Boolean);
      if (!captured.length) r.reason = `no clone text capture for ${seen.join(', ') || 'any screen'}`;
      else if (!captured.some((texts) => texts.some((t) => t === want || t.includes(want)))) {
        r.reason = `not rendered in the clone's ${seen.join(', ')}`;
      } else r.pass = true;
    }
    results.push(r);
  }
  return { results };
}

export function tokenEntries(tokens) {
  const out = [];
  if (!isObj(tokens)) return out;
  const groups = [...TOKEN_GROUPS.filter((g) => g in tokens), ...Object.keys(tokens).filter((g) => !TOKEN_GROUPS.includes(g)).sort()];
  for (const group of groups) {
    if (!isObj(tokens[group]) || Array.isArray(tokens[group])) continue;
    for (const [name, tok] of Object.entries(tokens[group])) {
      if (isObj(tok) && 'value' in tok) out.push({ group, name, token: tok });
    }
  }
  return out;
}

function varNames(group, name, value) {
  if (isObj(value) && !Array.isArray(value)) return Object.keys(value).map((k) => cssVarName(group, name, k));
  return [cssVarName(group, name)];
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function valueResults(source, cloneDir, layers, keep) {
  if (!source) return { results: [], note: 'value checks skipped: taste/tokens.json does not exist' };
  const cloneTokens = readJson(path.join(cloneDir, layers.tokens, 'tokens.json'), null);
  // Where lint-layers looks is where a token may be used: components, screens, and src/ (base
  // styles such as the page ground and the body font live there in a scaffold).
  const used = [...walkText(path.join(cloneDir, layers.components)), ...walkText(path.join(cloneDir, layers.screens)),
    ...walkText(path.join(cloneDir, 'src'))].join('\n');
  const results = [];
  for (const { group, name, token } of tokenEntries(source)) {
    const id = `${group}.${name}`;
    if (!keep(id)) continue;
    const r = { id, type: 'value', pass: false };
    const theirs = cloneTokens?.[group]?.[name];
    if (!cloneTokens) r.reason = `no ${layers.tokens}/tokens.json in the clone`;
    else if (!isObj(theirs) || !('value' in theirs)) r.reason = 'token missing from the clone';
    else if (deepDiff(token.value, theirs.value).length) r.reason = 'clone value differs from the source';
    else if (!varNames(group, name, token.value).some((v) => new RegExp(`${escapeRe(v)}(?![A-Za-z0-9_-])`).test(used))) {
      r.reason = `no component or screen uses --${group}-${name}`;
    } else r.pass = true;
    results.push(r);
  }
  return { results };
}

// ---- the round ---------------------------------------------------------------------------

// Hash only the input to this check. Editing one label leaves other matches intact.
function sourceDigest(value) {
  const json = JSON.stringify(value, (_, v) => isObj(v) && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map((key) => [key, v[key]])) : v);
  return createHash('sha256').update(json).digest('hex');
}

export function comparisonSources(runDir) {
  const manifest = readJson(path.join(sideDir(runDir, 'source'), 'manifest.json'), null);
  const copy = readJson(path.join(runDir, 'screens', 'copy.json'), null);
  const tokens = readJson(path.join(runDir, 'taste', 'tokens.json'), null);
  const entries = new Map();
  for (const [kind, type] of [['shots', 'pixel'], ['motion', 'timing'], ['probes', 'probe']]) {
    for (const item of manifest?.[kind] || []) entries.set(`${type}:${item.id}`, { file: item.file });
  }
  for (const s of copy?.strings || []) {
    if (s?.key) entries.set(`string:${s.key}`, { text: s.text, seen_in: Array.isArray(s.seen_in) ? [...s.seen_in].sort() : [] });
  }
  for (const { group, name, token } of tokenEntries(tokens)) entries.set(`value:${group}.${name}`, { value: token.value });
  function hash(type, id) {
    const entry = entries.get(`${type}:${id}`);
    if (!entry) return null;
    if (!('file' in entry)) return sourceDigest(entry);
    const file = entry.file && path.resolve(runDir, entry.file);
    if (!file || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return null;
    if (type !== 'timing' || path.basename(file) !== 'frames.json') return sha256File(file);
    const list = readJson(file);
    const frames = Array.isArray(list) ? list : list.frames;
    if (!Array.isArray(frames)) return sha256File(file);
    const images = frames.map((frame) => path.resolve(path.dirname(file), frame.file));
    if (!images.every((f) => fs.statSync(f, { throwIfNoEntry: false })?.isFile())) return null;
    return sourceDigest([list, ...images.map(sha256File)]);
  }
  return { manifest, copy, tokens, entries, hash };
}

export function thresholds(target, flags) {
  const p = target?.parity || {};
  const pick = (flag, key) => {
    const v = flag ?? p[key];
    return v === undefined || v === null ? DEFAULTS[key === 'channel_threshold' ? 'channel' : key] : Number(v);
  };
  const th = {
    channel: pick(flags['channel-threshold'], 'channel_threshold'),
    max_diff_pct: pick(flags['max-diff-pct'], 'max_diff_pct'),
    timing_ms: pick(undefined, 'timing_ms'),
    timing_pct: pick(undefined, 'timing_pct'),
    curve_dev: pick(undefined, 'curve_dev'),
  };
  for (const [k, v] of Object.entries(th)) {
    if (!Number.isFinite(v) || v < 0) throw new YoinkError(`threshold ${k} must be a number of at least 0 (got ${v})`, 2);
  }
  th.loosened = th.channel > DEFAULTS.channel || th.max_diff_pct > DEFAULTS.max_diff_pct || th.timing_ms > DEFAULTS.timing_ms
    || th.timing_pct > DEFAULTS.timing_pct || th.curve_dev > DEFAULTS.curve_dev;
  return th;
}

function nextRound(parityDir) {
  let max = 0;
  try {
    for (const name of fs.readdirSync(parityDir)) {
      const m = /^round-(\d+)$/.exec(name);
      if (m) max = Math.max(max, Number(m[1]));
    }
  } catch {
    // no parity folder yet: round 1
  }
  return max + 1;
}

const byId = (list) => new Map((Array.isArray(list) ? list : []).filter((e) => e && e.id).map((e) => [e.id, e]));

function failNumber(r) {
  switch (r.type) {
    case 'pixel': return r.error ? r.error : `${r.diff_pct}%${r.dimensions_equal ? '' : ', sizes differ'}`;
    case 'timing': return r.error ? r.error : `${r.duration_delta_ms} ms, dev ${r.curve_max_dev}${r.easing_equal === false ? ', easing differs' : ''}${r.interrupt_jump_delta != null ? `, interrupt jump ${r.interrupt_jump_delta}` : ''}`;
    case 'probe': return r.error ? r.error : `${(r.diffs || []).length} diff${(r.diffs || []).length === 1 ? '' : 's'}${r.diffs?.[0] ? ` (${r.diffs[0].path})` : ''}`;
    default: return r.reason || '';
  }
}

const cell = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

export function renderReport(report) {
  const { summary, thresholds: th } = report;
  const lines = [
    `# Parity round ${report.round}`,
    '',
    `${report.at}. ${summary.pass} passed, ${summary.fail} failed, ${summary.missing} missing on the clone.`,
    `Thresholds: channel ${th.channel}, ${th.max_diff_pct}% pixels, ${th.timing_ms} ms or ${th.timing_pct}% timing, `
      + `${th.curve_dev} curve deviation.${th.loosened ? ' **Loosened beyond the defaults.**' : ''}`,
    '',
  ];
  const table = (title, rows) => {
    lines.push(`## ${title}`, '');
    if (!rows.length) {
      lines.push('(none)', '');
      return;
    }
    lines.push('| id | type | result | side-by-side |', '|---|---|---|---|');
    for (const r of rows) lines.push(`| ${cell(r.id)} | ${r.type} | ${cell(failNumber(r))} | ${r.side ? cell(r.side) : ''} |`);
    lines.push('');
  };
  table('Failures', report.results.filter((r) => !r.pass));
  if (report.missing.clone.length || report.missing.source.length) {
    lines.push('## Missing', '');
    if (report.missing.clone.length) lines.push(`On the clone: ${report.missing.clone.join(', ')}`);
    if (report.missing.source.length) lines.push(`Only on the clone: ${report.missing.source.join(', ')}`);
    lines.push('');
  }
  table('Passes', report.results.filter((r) => r.pass));
  if (report.notes?.length) lines.push('## Notes', '', ...report.notes.map((n) => `- ${n}`), '');
  return lines.join('\n');
}

async function runRound(ctx, flags) {
  const runDir = findRun(flags.run, ctx.cwd);
  const target = loadTarget(runDir);
  const th = thresholds(target, flags);
  const P = paths(runDir, target);
  const sources = comparisonSources(runDir);
  const srcManifest = sources.manifest;
  if (!srcManifest) throw new YoinkError('no screens/manifest.json: capture the source and run Y manifest first');
  const cloneManifest = readJson(path.join(sideDir(runDir, 'clone'), 'manifest.json'), null);

  let round = flags.round ?? nextRound(P.parity);
  if (!Number.isInteger(round) || round < 1) throw new YoinkError('--round must be a whole number of at least 1', 2);
  const outDir = ensureDir(path.join(P.parity, `round-${round}`));
  const only = new Set(flags.only);
  const keep = (id) => !only.size || only.has(id);
  const abs = (f) => path.resolve(runDir, f);
  const show = (f) => rel(runDir, f);

  const results = [];
  const missing = { clone: [], source: [] };
  const notes = [];
  if (!cloneManifest) notes.push('no clone-screens/manifest.json: every capture is missing on the clone');

  for (const kind of ['shots', 'motion', 'probes']) {
    const src = byId(srcManifest[kind]);
    const cln = byId(cloneManifest?.[kind]);
    for (const id of cln.keys()) if (!src.has(id) && keep(id)) missing.source.push(id);
    for (const [id, s] of src) {
      if (!keep(id)) continue;
      const c = cln.get(id);
      if (!c || !c.file || !fs.existsSync(abs(c.file))) {
        missing.clone.push(id);
        continue;
      }
      if (!s.file || !fs.existsSync(abs(s.file))) {
        results.push({ id, type: kind === 'shots' ? 'pixel' : kind === 'motion' ? 'timing' : 'probe', pass: false, error: `source file ${s.file} is missing` });
        continue;
      }
      try {
        if (kind === 'shots') {
          results.push(pixelResult(id, abs(s.file), abs(c.file), outDir, th, show));
        } else if (kind === 'motion') {
          const [a, b] = await Promise.all([analyseMotion(abs(s.file)), analyseMotion(abs(c.file))]);
          const sourceEasing = declaredEasing(abs(s.file));
          const cloneEasing = declaredEasing(abs(c.file));
          const t = compareTiming(a, b, th, { sourceEasing, cloneEasing, bothTraces: a.how === 'trace' && b.how === 'trace' });
          Object.assign(t, compareInterrupt(abs(s.file), abs(c.file), t.pass));
          results.push({ id, type: 'timing', ...t, source: show(abs(s.file)), clone: show(abs(c.file)) });
        } else {
          const diffs = deepDiff(probeValue(abs(s.file)), probeValue(abs(c.file)));
          results.push({ id, type: 'probe', pass: diffs.length === 0, diffs });
        }
      } catch (err) {
        if (!(err instanceof YoinkError)) throw err;
        results.push({ id, type: kind === 'shots' ? 'pixel' : kind === 'motion' ? 'timing' : 'probe', pass: false, error: err.message });
      }
    }
  }

  const cloneDir = P.clone;
  if (!fs.existsSync(cloneDir)) {
    notes.push(`string and value checks skipped: the clone folder ${show(cloneDir)} does not exist`);
  } else {
    const layers = cloneLayers(cloneDir);
    for (const part of [stringResults(runDir, sources.copy, cloneDir, layers, cloneManifest, keep), valueResults(sources.tokens, cloneDir, layers, keep)]) {
      results.push(...part.results);
      if (part.note) notes.push(part.note);
    }
  }
  if (th.loosened) notes.push('thresholds are looser than the defaults: this round cannot certify parity');

  for (const r of results) if (r.pass) r.source_sha256 = sources.hash(r.type, r.id);
  const pass = results.filter((r) => r.pass).length;
  const report = {
    round,
    at: new Date().toISOString(),
    thresholds: { channel: th.channel, max_diff_pct: th.max_diff_pct, timing_ms: th.timing_ms, timing_pct: th.timing_pct, curve_dev: th.curve_dev, loosened: th.loosened },
    results,
    missing,
    summary: { pass, fail: results.length - pass, missing: missing.clone.length },
    ...(notes.length ? { notes } : {}),
  };
  writeJson(path.join(outDir, 'report.json'), report);
  writeText(path.join(outDir, 'report.md'), renderReport(report));

  const failed = results.filter((r) => !r.pass);
  const lines = [`round ${round}: ${pass} passed, ${failed.length} failed, ${missing.clone.length} missing on the clone`
    + `${th.loosened ? ' (loosened thresholds)' : ''}`];
  for (const r of failed.slice(0, 20)) lines.push(`  fail ${r.type} ${r.id}: ${failNumber(r)}`);
  if (failed.length > 20) lines.push(`  … ${failed.length - 20} more`);
  if (missing.clone.length) lines.push(`  missing on the clone: ${missing.clone.slice(0, 10).join(', ')}${missing.clone.length > 10 ? ', …' : ''}`);
  for (const n of notes) lines.push(`  note: ${n}`);
  lines.push(`report: ${show(path.join(outDir, 'report.md'))}`);
  emit(ctx, lines, report);
  return failed.length || missing.clone.length ? 1 : 0;
}

function runPair(ctx, flags, a, b) {
  if (!flags.out) throw new YoinkError('two-file mode needs --out <dir>', 2);
  const th = thresholds(null, flags);
  const outDir = ensureDir(path.resolve(ctx.cwd, flags.out));
  const id = path.basename(a).replace(/\.png$/i, '');
  const show = (f) => path.relative(ctx.cwd, f).split(path.sep).join('/') || f;
  const r = pixelResult(id, path.resolve(ctx.cwd, a), path.resolve(ctx.cwd, b), outDir, th, show);
  const result = { ...r, thresholds: { channel: th.channel, max_diff_pct: th.max_diff_pct, loosened: th.loosened } };
  const lines = [
    `${r.pass ? 'pass' : 'fail'}: ${r.diff_pct}% of pixels differ${r.dimensions_equal ? '' : ` (sizes differ: ${r.source_size.join('x')} vs ${r.clone_size.join('x')})`}`,
    ...r.regions.map((g) => `  region ${g.x},${g.y} ${g.w}x${g.h}: ${g.pixels} px`),
    `side-by-side: ${r.side}`,
    `diff: ${r.diff}`,
  ];
  emit(ctx, lines, result);
  return r.pass ? 0 : 1;
}

export default async function run(ctx) {
  const { flags, positionals } = parseArgs(ctx.argv, {
    flags: {
      round: 'number', only: 'list', 'channel-threshold': 'number', 'max-diff-pct': 'number',
      out: 'string', run: 'string', json: 'boolean',
    },
  });
  if (positionals.length === 2) return runPair(ctx, flags, positionals[0], positionals[1]);
  if (positionals.length) throw new YoinkError('usage: Y compare [--round N] … or Y compare <a.png> <b.png> --out <dir>', 2);
  return runRound(ctx, flags);
}
