import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { readJson, writeJson, writeText } from '../lib/fsx.mjs';
import { parseYaml } from '../lib/yaml.mjs';
import { findRun, paths, readTarget, rel, skillDir } from '../lib/run.mjs';
import { emit } from '../lib/out.mjs';
import { STAGES } from '../lib/stages.mjs';
import { differentFamily, familyOf } from '../lib/family.mjs';
import { budgetNumbers, checkIdealize, matchingRow } from './idealize.mjs';
import { acceptedBreaches, restraintTable } from './restraint.mjs';
import { checkIntent } from './intent.mjs';
import * as ledgerMod from './ledger.mjs';
import { checkReason, checkRun } from './check.mjs';

export const usage = `Y rubric compute [--mode spec|parity] [--run D] [--json]   the computed metrics and scores
Y rubric judge <dimension> --score N --evidence TYPE:REF... --judge <model> [--note "…"] [--mode M]
Y rubric report [--mode M]          rubric/report.md (spec: rubric/spec-report.md); exit 1 below the bar
parity (default once a parity round exists) scores a built clone into rubric/scores.json; spec
(no clone yet) scores the spec into rubric/spec-scores.json with each dimension's spec block. The
judge must be a known model family other than clone.built_by (parity) or ruled_by in
intent/intent-map.json (spec). A dimension's score is the lower of its computed and judged scores.`;

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const arr = (v) => (Array.isArray(v) ? v : []);
const MODES = ['parity', 'spec'];
const today = () => new Date().toISOString().slice(0, 10);
const nowIso = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
const ratio = (n, d) => Math.round((n / d) * 1000) / 1000;

export function files(mode) {
  return mode === 'spec'
    ? { scores: 'rubric/spec-scores.json', report: 'rubric/spec-report.md' }
    : { scores: 'rubric/scores.json', report: 'rubric/report.md' };
}

export function loadRubric(runDir) {
  const own = path.join(runDir, 'rubric', 'rubric.yaml');
  const file = fs.existsSync(own) ? own : path.join(skillDir(), 'rubric', 'rubric.yaml');
  let r;
  try {
    r = parseYaml(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    throw new YoinkError(`${file}: ${err.message}`);
  }
  if (!isMap(r) || !Array.isArray(r.dimensions)) throw new YoinkError(`${file} has no dimensions list`);
  return { ...r, file };
}

// 0 at floor, 10 at full, linear between; one decimal.
export function scoreMetric(value, { direction, full, floor }) {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const t = direction === 'max' ? (floor - value) / (floor - full) : (value - floor) / (full - floor);
  return Math.round(10 * Math.min(1, Math.max(0, t)) * 10) / 10;
}

export function defaultMode(runDir) {
  try {
    if (readTarget(runDir)?.clone?.build === false) return 'spec';
  } catch {
    // an unreadable target.yaml: fall through to what exists on disk
  }
  return ledgerMod.latestRound(runDir) === null ? 'spec' : 'parity';
}

// ---------------------------------------------------------------------------------------------
// The data every metric reads, loaded once

function gather(runDir, { browser }) {
  const P = paths(runDir);
  let target = null;
  try {
    target = readTarget(runDir);
  } catch {
    // metrics that need it say so
  }
  const saved = ledgerMod.loadLedger(runDir);
  const problems = ledgerMod.verifyLedger(runDir, saved);
  const ledger = ledgerMod.verifiedLedger(runDir, saved, problems);
  const plan = readJson(P.idealizeJson, null);
  const map = readJson(P.intentMap, null);
  const voice = readJson(P.voiceJson, null);
  const budget = typeof plan?.budget?.max_changed_share === 'number' ? plan.budget.max_changed_share : target?.idealize?.max_changed_share ?? 0.15;
  return {
    runDir, P, target, ledgerMod, ledger, problems, plan, map, voice, budget, browser,
    rows: arr(ledger.rows).filter(isMap),
    score: ledgerMod.scoreLedger(ledger),
    changes: arr(plan?.changes).filter(isMap),
    slopItems: arr(map?.items).filter((i) => isMap(i) && i.class === 'slop'),
    complaints: arr(voice?.items).filter((i) => isMap(i) && i.kind === 'complaint'),
    loved: arr(voice?.items).filter((i) => isMap(i) && i.kind === 'love'),
    thin: typeof voice?.thin_signal === 'string' && voice.thin_signal.trim() !== '',
  };
}

const v = (value, why) => (value === null || value === undefined ? { value: null, why } : { value });
function budgetUsed(share, budget) {
  if (share === null) return v(null, 'the ledger has no rows');
  if (budget === 0) return share === 0 ? v(0) : v(null, 'changes exceed the zero budget');
  return v(Math.round((share / budget) * 1000) / 1000);
}

const deferred = (item) => typeof item.deferred === 'string' && checkReason(item.deferred) === null;
const cites = (c, type, ref) => arr(c.cites).some((x) => isMap(x) && x.type === type && x.ref === ref);

function resolvedShare(D, items, type) {
  if (!items.length) return v(1);
  const resolved = items.filter((item) => D.changes.some((change) =>
    change.status === 'applied' && cites(change, type, item.id) && matchingRow(D.ledger, change)?.status === 'matched'));
  return v(ratio(resolved.length, items.length));
}

async function gateFailures(D, before) {
  const idx = STAGES.findIndex((s) => s.id === before);
  const limit = STAGES[idx - (before === 'parity' ? 1 : 0)];
  if (!limit) return v(null, `no stage ${before}`);
  // The review itself is not counted: its scores are what this number feeds.
  const r = await checkRun(D.runDir, { stage: limit.id, browser: D.browser, specReview: false });
  return v(r.failures.length);
}

function cloneDigestCounts(D) {
  const src = readJson(path.join(D.P.measure, 'digest.json'), null);
  const clone = readJson(path.join(D.P.parity, 'measure', 'digest.json'), null);
  return { src: src?.counts ?? null, clone: clone?.counts ?? null };
}

export const METRICS = {
  // parity
  unchanged_hard_matched_share: (D) => v(D.score.parity_hard, 'no unchanged hard rows (pixel, timing, probe, behavior, manual)'),
  protected_matched_share: (D) => {
    const prot = D.rows.filter((r) => r.protected);
    return prot.length ? v(ratio(prot.filter((r) => r.status === 'matched').length, prot.length)) : v(null, 'no protected rows');
  },
  protected_changed_count: (D) => v(D.rows.filter((r) => r.protected && (r.status === 'improved' || (r.status === 'diverged' && !r.user_approved))).length),
  slop_addressed_share: (D) => resolvedShare(D, D.slopItems.filter((i) => !deferred(i)), 'slop'),
  new_slop_candidates: (D) => {
    const clone = readJson(path.join(D.P.parity, 'slop-candidates.json'), null);
    if (!clone) return v(null, 'no parity/slop-candidates.json: run Y slop scan --side clone');
    const src = new Set(arr(readJson(D.P.slopCandidates, null)?.candidates).map((c) => c?.id));
    return v(arr(clone.candidates).filter((c) => c?.id && !src.has(c.id)).length);
  },
  slop_weight_ratio: (D) => {
    const clone = readJson(path.join(D.P.parity, 'slop-candidates.json'), null);
    const src = readJson(D.P.slopCandidates, null);
    if (!clone) return v(null, 'no parity/slop-candidates.json: run Y slop scan --side clone');
    if (!src) return v(null, 'no intent/slop-candidates.json: run Y slop scan');
    const a = Number(src.score?.weighted ?? 0);
    const b = Number(clone.score?.weighted ?? 0);
    if (a === 0) return v(b === 0 ? 1 : b + 1);
    return v(Math.round((b / a) * 1000) / 1000);
  },
  fix_complaints_resolved_share: (D) => resolvedShare(D, D.complaints.filter((c) => c.disposition === 'fix'), 'complaint'),
  loved_intact_share: (D) => {
    if (!D.loved.length) return D.thin ? v(1) : v(null, 'no loved items in voice/voice.json and no thin_signal');
    const byId = new Map(D.rows.map((r) => [r.id, r]));
    const ok = D.loved.filter((l) => {
      const rows = arr(l.maps_to?.rows);
      return rows.length > 0 && rows.every((id) => byId.get(id)?.status === 'matched');
    });
    return v(ratio(ok.length, D.loved.length));
  },
  changed_share_over_budget: (D) => budgetUsed(D.score.improved_share, D.budget),
  restraint_breaches: (D) => {
    const { src, clone } = cloneDigestCounts(D);
    if (!src) return v(null, 'no taste/measure/digest.json counts');
    if (!clone) return v(null, 'no parity/measure/digest.json: run Y restraint to measure the clone');
    const accepted = new Map();
    for (const f of [path.join(D.P.clone, 'seams.md'), D.P.seams]) {
      if (!fs.existsSync(f)) continue;
      for (const [k, x] of acceptedBreaches(fs.readFileSync(f, 'utf8'))) if (!accepted.has(k)) accepted.set(k, x);
    }
    return v(restraintTable(src, clone, accepted).filter((r) => r.verdict === 'breach').length);
  },
  ledger_problems: (D) => v(D.problems.length),
  gate_failures: (D) => gateFailures(D, D.mode === 'spec' ? 'spec' : 'parity'),

  // spec
  ledger_measured_share: (D) => (D.rows.length
    ? v(ratio(D.rows.filter((r) => ['measured', 'read-from-code'].includes(r.source?.how)).length, D.rows.length))
    : v(null, 'the ledger has no rows')),
  manifest_covered_share: (D) => {
    const manifest = readJson(path.join(D.P.screens, 'manifest.json'), null);
    const ids = ['shots', 'motion', 'probes'].flatMap((k) => arr(manifest?.[k]).map((e) => e?.id).filter(Boolean));
    if (!ids.length) {
      const inv = readJson(path.join(D.P.screens, 'inventory.json'), null);
      const captured = arr(inv?.rows).filter((r) => r?.status === 'captured').length;
      return captured ? v(0) : v(1);
    }
    const refs = new Set(D.rows.map((r) => r.check?.ref).filter(Boolean));
    return v(ratio(ids.filter((id) => refs.has(id)).length, ids.length));
  },
  inventory_planned_count: (D) => {
    const inv = readJson(path.join(D.P.screens, 'inventory.json'), null);
    return inv ? v(arr(inv.rows).filter((r) => r?.status === 'planned').length) : v(null, 'no screens/inventory.json');
  },
  soul_protected_share: (D) => {
    const soul = D.ledgerMod.readSoul(D.runDir) || [];
    if (!soul.length) return v(null, 'no decisions in intent/soul.md');
    return v(ratio(soul.filter((d) => D.rows.some((r) => r.protected && r.soul === d.id)).length, soul.length));
  },
  planned_protected_changes: (D) => {
    const prot = new Set(D.rows.filter((r) => r.protected).map((r) => r.id));
    return v(new Set(D.changes.flatMap((c) => arr(c.rows)).filter((id) => prot.has(id))).size);
  },
  intent_problems: (D) => {
    try {
      return v(checkIntent(D.runDir).errors.length);
    } catch (err) {
      if (!(err instanceof YoinkError)) throw err;
      return v(null, err.message);
    }
  },
  slop_planned_share: (D) => {
    if (!D.slopItems.length) return v(1);
    const n = D.slopItems.filter((i) => deferred(i) || D.changes.some((c) => cites(c, 'slop', i.id))).length;
    return v(ratio(n, D.slopItems.length));
  },
  fix_complaints_planned_share: (D) => {
    const fix = D.complaints.filter((c) => c.disposition === 'fix');
    if (!fix.length) return v(1);
    return v(ratio(fix.filter((i) => D.changes.some((c) => cites(c, 'complaint', i.id))).length, fix.length));
  },
  undisposed_complaints: (D) => (D.voice ? v(D.complaints.filter((c) => !c.disposition).length) : v(null, 'no voice/voice.json')),
  loved_mapped_share: (D) => {
    if (!D.loved.length) return D.thin ? v(1) : v(null, 'no loved items in voice/voice.json and no thin_signal');
    const byId = new Map(D.rows.map((r) => [r.id, r]));
    const ok = D.loved.filter((l) => {
      const rows = arr(l.maps_to?.rows);
      return rows.length > 0 && rows.every((id) => byId.has(id) && (byId.get(id).priority === 'P0' || byId.get(id).protected));
    });
    return v(ratio(ok.length, D.loved.length));
  },
  planned_share_over_budget: (D) => {
    if (!D.plan) return v(null, 'no idealize.json');
    return budgetUsed(budgetNumbers(D.plan, D.ledger).share, D.budget);
  },
  idealize_problems: (D) => {
    try {
      return v(checkIdealize(D.runDir).length);
    } catch (err) {
      if (!(err instanceof YoinkError)) throw err;
      return v(null, err.message);
    }
  },
};

// ---------------------------------------------------------------------------------------------
// compute

function dimensionMetrics(d, mode) {
  return mode === 'spec' ? arr(d.spec?.computed) : arr(d.computed);
}

function bar(d, rubric) {
  return Math.max(Number(d.min ?? 0), Number(rubric.pass?.min_every_dimension ?? 0));
}

function overall(out, rubric, mode, ledger, runDir) {
  const failed = [];
  if (mode === 'parity') {
    const gap = ledgerMod.essentialGap(ledger.rows);
    if (gap) failed.push(gap);
  }
  for (const d of out.dimensions) {
    const computed = d.computed?.score;
    const judged = d.judge?.score;
    d.score = Number.isFinite(computed) && Number.isFinite(judged) ? Math.min(computed, judged) : null;
    d.pass = false;
    if (!Number.isFinite(computed)) {
      const missing = arr(d.computed?.metrics).filter((m) => m.value === null).map((m) => `${m.metric} (${m.why})`);
      failed.push(`${d.id}: no computed score${missing.length ? `: ${missing.join('; ')}` : ''}`);
      continue;
    }
    try {
      validateJudge(runDir, mode, d.judge);
      d.pass = d.score >= d.min;
      if (!d.pass) failed.push(`${d.id}: ${d.score} is below the bar of ${d.min}`);
    } catch (err) {
      if (!(err instanceof YoinkError)) throw err;
      failed.push(`${d.id}: ${err.message}`);
    }
  }
  const share = rubric.pass?.ledger_min_share;
  if (mode === 'parity' && Number.isFinite(share) && !(out.ledger_share >= share)) {
    failed.push(`ledger: ${out.ledger_share === null ? 'no rows' : `${(out.ledger_share * 100).toFixed(1)} percent of rows`} matched, improved or diverged; the bar is ${share * 100} percent`);
  }
  out.pass = failed.length === 0;
  out.failed = failed;
  return out;
}

export async function computeScores(runDir, { mode, browser = true, gateFailures } = {}) {
  const rubric = loadRubric(runDir);
  const D = gather(runDir, { browser });
  D.mode = mode;
  const old = readJson(path.join(runDir, files(mode).scores), null);
  const round = ledgerMod.latestRound(runDir);
  const previous = mode === 'spec' || old?.round === round ? arr(old?.dimensions) : [];
  const oldDims = new Map(previous.filter(isMap).map((d) => [d.id, d]));
  const cache = new Map();
  if (gateFailures !== undefined) cache.set('gate_failures', v(gateFailures));
  const dimensions = [];
  for (const d of rubric.dimensions) {
    const metrics = [];
    for (const m of dimensionMetrics(d, mode)) {
      let res = cache.get(m.metric);
      if (!res) {
        const fn = METRICS[m.metric];
        res = fn ? await fn(D) : v(null, `unknown metric ${m.metric}`);
        cache.set(m.metric, res);
      }
      const entry = { metric: m.metric, value: res.value, score: scoreMetric(res.value, m) };
      if (res.value === null) entry.why = res.why;
      metrics.push(entry);
    }
    const scores = metrics.map((m) => m.score);
    const computed = { score: scores.length && scores.every((s) => s !== null) ? Math.min(...scores) : null, metrics };
    dimensions.push({ id: d.id, min: bar(d, rubric), computed, judge: oldDims.get(d.id)?.judge ?? null });
  }
  const out = {
    at: null,
    round,
    rubric_version: rubric.version ?? null,
    ...(mode === 'spec' ? { mode } : {}),
    dimensions,
    ledger_share: D.score.done,
  };
  overall(out, rubric, mode, D.ledger, runDir);
  // A recompute that changes nothing keeps the old time, so the file and its report stay put.
  const current = Boolean(old) && isDeepStrictEqual({ ...old, at: null }, out);
  out.at = current ? old.at : nowIso();
  return { scores: out, rubric, D, current };
}

function writeScores(runDir, mode, scores) {
  const file = path.join(runDir, files(mode).scores);
  writeJson(file, scores);
  return file;
}

// ---------------------------------------------------------------------------------------------
// report

export const scoresDigest = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 16);
const DIGEST_LINE = /^Scores: rubric\/(?:spec-)?scores\.json sha256 ([0-9a-f]{16})\.?\s*$/m;

export function reportIsCurrent(md, scoresBytes) {
  const m = String(md).match(DIGEST_LINE);
  return Boolean(m && m[1] === scoresDigest(scoresBytes));
}

const fmt = (x) => (x === null || x === undefined ? '-' : String(x));
const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');

function link(e) {
  if (!isMap(e)) return '';
  const href = /^https:\/\//.test(e.ref) ? e.ref : `../${encodeURI(e.ref)}`;
  return `[${e.type}: ${path.posix.basename(String(e.ref).split('#')[0])}](${href})`;
}

export function renderReport(scores, rubric, mode, digest, name) {
  const names = new Map(rubric.dimensions.map((d) => [d.id, d.name || d.id]));
  const passed = scores.dimensions.filter((d) => d.pass).length;
  const L = [];
  if (mode === 'spec') {
    L.push('# Spec review: no clone has been built', '');
    L.push(`${name}. This scores whether the spec would produce a faithful, restrained clone; it proves nothing about a clone.`, '');
  } else {
    L.push(`# Rubric: ${name}`, '');
  }
  const share = scores.ledger_share === null ? 'no ledger rows' : `ledger ${(scores.ledger_share * 100).toFixed(1)} percent done`;
  L.push(`**${scores.pass ? 'PASS' : 'FAIL'}**: ${passed} of ${scores.dimensions.length} dimensions pass${mode === 'parity' ? `; ${share} (bar ${(rubric.pass?.ledger_min_share ?? 0) * 100} percent)` : ''}.`, '');
  L.push('| Dimension | Computed | Judge | Score | Bar | Pass |', '|---|---|---|---|---|---|');
  for (const d of scores.dimensions) {
    L.push(`| ${cell(names.get(d.id))} | ${fmt(d.computed?.score)} | ${fmt(d.judge?.score)} | ${fmt(d.score)} | ${d.min} | ${d.pass ? 'yes' : 'no'} |`);
  }
  L.push('', '## Metrics', '');
  for (const d of scores.dimensions) {
    const parts = d.computed.metrics.map((m) => (m.value === null ? `${m.metric} not computed (${m.why})` : `${m.metric} ${m.value} scores ${m.score}`));
    L.push(`- ${names.get(d.id)}: ${parts.join('; ')}.`);
  }
  L.push('', '## Judge notes', '');
  const judged = scores.dimensions.filter((d) => d.judge);
  if (!judged.length) L.push('No dimension has been judged yet.');
  for (const d of judged) {
    const j = d.judge;
    L.push(`- ${names.get(d.id)}: ${j.score} by ${j.model} (${j.family ?? familyOf(j.model) ?? 'unknown family'}), ${j.at}.${j.note ? ` ${j.note.trim().replace(/\.?$/, '.')}` : ''} Evidence: ${arr(j.evidence).map(link).join(', ')}.`);
  }
  L.push('', '## What failed', '');
  if (!scores.failed.length) L.push('Nothing: every dimension is at or above its bar.');
  for (const f of scores.failed) L.push(`- ${f}`);
  L.push('', `Scores: ${files(mode).scores} sha256 ${digest}.`, '');
  return L.join('\n');
}

// ---------------------------------------------------------------------------------------------
// judge

function judgeAgainst(runDir, mode) {
  if (mode === 'spec') {
    const map = readJson(paths(runDir).intentMap, null);
    if (!map?.ruled_by) throw new YoinkError('ruled_by in intent/intent-map.json is unset: name the model that wrote the spec before a judge can be checked against it');
    return { who: map.ruled_by, what: 'ruled_by in intent/intent-map.json' };
  }
  const t = readTarget(runDir);
  if (!t.clone?.built_by) throw new YoinkError('clone.built_by in target.yaml is unset: name the model that built the clone before a judge can be checked against it');
  return { who: t.clone.built_by, what: 'clone.built_by' };
}

export function validateJudge(runDir, mode, entry) {
  if (!entry) throw new YoinkError('no judge score');
  const { score, model: judge, evidence } = entry;
  if (!Number.isFinite(score) || score < 0 || score > 10) throw new YoinkError('--score must be a number from 0 to 10', 2);
  if (!judge) throw new YoinkError('--judge <model> is required', 2);
  if (!arr(evidence).length) throw new YoinkError('at least one --evidence TYPE:REF is required', 2);
  for (const e of evidence) {
    if (!ledgerMod.EVIDENCE_TYPES.includes(e?.type)) throw new YoinkError(`unknown evidence type "${e?.type}"`, 2);
    const p = ledgerMod.refProblem(runDir, e.ref);
    if (p) throw new YoinkError(`evidence ${e.type}:${e.ref}: ${p}`);
  }
  const against = judgeAgainst(runDir, mode);
  if (!familyOf(judge)) throw new YoinkError(`judge "${judge}" is not a model of a known family (scripts/lib/family.mjs): an unknown name cannot be shown to be independent`);
  if (!differentFamily(judge, against.who)) {
    throw new YoinkError(`judge ${judge} is the same family (${familyOf(judge)}) as ${against.what} ${against.who}: a judge must come from another family`);
  }
}

export async function recordJudge(runDir, { mode, dimension, score, evidence, judge, note, browser = true }) {
  const rubric = loadRubric(runDir);
  if (!rubric.dimensions.some((d) => d.id === dimension)) {
    throw new YoinkError(`no dimension "${dimension}" in the rubric: one of ${rubric.dimensions.map((d) => d.id).join(', ')}`, 2);
  }
  const entry = { score, model: judge, family: familyOf(judge), evidence: evidence.map(ledgerMod.parseEvidence), note: note ?? '', at: today() };
  validateJudge(runDir, mode, entry);
  const file = path.join(runDir, files(mode).scores);
  let scores = readJson(file, null);
  if (!scores || (mode === 'parity' && scores.round !== ledgerMod.latestRound(runDir))) {
    scores = (await computeScores(runDir, { mode, browser })).scores;
  }
  const dim = scores.dimensions.find((d) => d.id === dimension);
  if (!dim) throw new YoinkError(`${rel(runDir, file)} has no dimension ${dimension}: run Y rubric compute`);
  const previous = dim.judge ? { ...dim.judge } : null;
  const history = previous ? [...arr(previous.history), (({ history: _h, ...rest }) => rest)(previous)] : [];
  dim.judge = entry;
  if (history.length) dim.judge.history = history;
  overall(scores, rubric, mode, ledgerMod.verifiedLedger(runDir), runDir);
  scores.at = nowIso();
  writeScores(runDir, mode, scores);
  return { dim, file };
}

// ---------------------------------------------------------------------------------------------
// The command

function resolveMode(runDir, flag) {
  if (flag === undefined || flag === null) return defaultMode(runDir);
  if (!MODES.includes(flag)) throw new YoinkError('--mode must be spec or parity', 2);
  return flag;
}

function computeLines(runDir, mode, scores, file) {
  const L = [`rubric (${mode}): wrote ${rel(runDir, file)}`];
  for (const d of scores.dimensions) {
    const metrics = d.computed.metrics.map((m) => `${m.metric} ${m.value === null ? 'null' : m.value}`).join(', ');
    L.push(`  ${d.id.padEnd(12)} computed ${fmt(d.computed.score).padStart(4)}  judge ${fmt(d.judge?.score).padStart(4)}  (${metrics})`);
  }
  return L;
}

export default async function run(ctx) {
  const { flags, positionals } = parseArgs(ctx.argv, {
    flags: { mode: 'string', score: 'number', evidence: 'list', judge: 'string', note: 'string', run: 'string', json: 'boolean', 'no-browser': 'boolean' },
  });
  const sub = positionals[0];
  if (!['compute', 'judge', 'report'].includes(sub)) throw new YoinkError('usage: Y rubric compute | judge <dimension> … | report [--mode spec|parity]', 2);
  const runDir = findRun(flags.run, ctx.cwd);
  const mode = resolveMode(runDir, flags.mode);
  const browser = !flags['no-browser'];

  if (sub === 'compute') {
    if (positionals.length !== 1) throw new YoinkError('usage: Y rubric compute [--mode spec|parity]', 2);
    const { scores } = await computeScores(runDir, { mode, browser });
    const file = writeScores(runDir, mode, scores);
    emit(ctx, computeLines(runDir, mode, scores, file), { mode, file: rel(runDir, file), ...scores });
    return 0;
  }

  if (sub === 'judge') {
    if (positionals.length !== 2) throw new YoinkError('usage: Y rubric judge <dimension> --score N --evidence TYPE:REF... --judge <model>', 2);
    const { dim, file } = await recordJudge(runDir, {
      mode, dimension: positionals[1], score: flags.score, evidence: flags.evidence || [], judge: flags.judge, note: flags.note, browser,
    });
    emit(ctx, [`${dim.id}: judge ${dim.judge.score} by ${dim.judge.model} (${dim.judge.family}); computed ${fmt(dim.computed?.score)}; score ${fmt(dim.score)} -> ${rel(runDir, file)}`], { mode, dimension: dim });
    return 0;
  }

  if (positionals.length !== 1) throw new YoinkError('usage: Y rubric report [--mode spec|parity]', 2);
  const { scores, rubric } = await computeScores(runDir, { mode, browser });
  const file = writeScores(runDir, mode, scores);
  let name = 'run';
  try {
    name = readTarget(runDir).name || name;
  } catch {
    // the name is only a title
  }
  const md = renderReport(scores, rubric, mode, scoresDigest(fs.readFileSync(file)), name);
  const out = path.join(runDir, files(mode).report);
  writeText(out, md);
  const lines = [`${scores.pass ? 'PASS' : 'FAIL'}: ${scores.dimensions.filter((d) => d.pass).length} of ${scores.dimensions.length} dimensions pass -> ${rel(runDir, out)}`];
  for (const f of scores.failed) lines.push(`  ${f}`);
  emit(ctx, lines, { mode, pass: scores.pass, failed: scores.failed, report: rel(runDir, out), scores: rel(runDir, file) });
  return scores.pass ? 0 : 1;
}

