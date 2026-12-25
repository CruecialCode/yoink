import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { exists, readJson, writeText } from '../lib/fsx.mjs';
import { findRun, paths, readTarget } from '../lib/run.mjs';
import { emit } from '../lib/out.mjs';
import { loadLedger, readSoul } from './ledger.mjs';
import { readRules } from './intent.mjs';

export const usage = `Y idealize check [--run D] [--json]   every change cites a fix complaint or a slop ruling, names its
                                      rows, touches no protected row, says where each ability lives now,
                                      and the total is within budget
Y idealize render                    write idealize.md from idealize.json
Y idealize status                    planned or applied, and whether its ideal- row is matched, per change
Rules: references/stage-7-spec.md. Taste alone is never a reason.`;

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const arr = (v) => (Array.isArray(v) ? v : []);
const STATUSES = ['planned', 'applied'];
// Rows a person would notice losing. Words, colours, timing and sound can change without taking anything away.
const ABILITIES = new Set(['screen', 'state', 'element', 'interaction', 'data', 'backend']);
const said = (v) => typeof v === 'string' && v.trim() !== '';

function loadPlan(runDir) {
  const file = paths(runDir).idealizeJson;
  if (!exists(file)) throw new YoinkError('no idealize.json: write the idealization plan in stage 7 (a plan with no changes is valid)');
  const plan = readJson(file);
  if (!isMap(plan) || !Array.isArray(plan.changes)) throw new YoinkError('idealize.json must be {"budget": {...}, "changes": [...]}');
  return plan;
}

function budgetOf(runDir, plan) {
  if (isMap(plan.budget) && typeof plan.budget.max_changed_share === 'number') return plan.budget.max_changed_share;
  try {
    return readTarget(runDir).idealize.max_changed_share;
  } catch {
    return 0.15;
  }
}

// Token paths in tokens.json: "color.ground", "space.step-4". An object token also has its keys.
function tokenPaths(tokens) {
  const out = new Set();
  if (!isMap(tokens)) return out;
  for (const [group, names] of Object.entries(tokens)) {
    if (!isMap(names)) continue;
    for (const [name, t] of Object.entries(names)) {
      out.add(`${group}.${name}`);
      if (isMap(t) && isMap(t.value)) for (const k of Object.keys(t.value)) out.add(`${group}.${name}.${k}`);
    }
  }
  return out;
}

// Rows the plan changes, out of the ledger's rows that are not themselves ideal- rows.
export function budgetNumbers(plan, ledger) {
  const rows = arr(ledger?.rows).filter((r) => isMap(r) && typeof r.id === 'string' && !r.id.startsWith('ideal-'));
  const byId = new Map(rows.map((r) => [r.id, r]));
  const named = new Set();
  for (const c of arr(plan.changes)) for (const id of arr(c?.rows)) named.add(id);
  const changed = [...named].filter((id) => byId.has(id));
  const protectedCount = changed.filter((id) => byId.get(id).protected).length;
  return { changed: changed.length, total: rows.length, share: rows.length ? changed.length / rows.length : 0, protected: protectedCount };
}

export function matchingRow(ledger, change) {
  return arr(ledger?.rows).find((r) => isMap(r) && typeof r.id === 'string' && r.id.startsWith('ideal-') && (
    r.id === change.id ||
    arr(r.source?.evidence).some((e) => isMap(e) && e.type === 'doc' && (
      (/^idealize\.json(?:#|$)/.test(String(e.ref)) && (String(e.ref).endsWith(`#${change.id}`) || e.note === change.id))))
  ));
}

// -> [string], one per problem.
export function checkIdealize(runDir) {
  const p = paths(runDir);
  const plan = loadPlan(runDir);
  const out = [];
  const ledger = exists(p.ledgerJson) ? loadLedger(runDir) : null;
  if (!ledger) out.push('no parity-ledger.json: a change must name ledger rows');
  const rows = new Map(arr(ledger?.rows).filter(isMap).map((r) => [r.id, r]));
  const voice = readJson(p.voiceJson, null);
  const complaints = new Map(arr(voice?.items).filter((i) => isMap(i) && i.kind === 'complaint').map((i) => [i.id, i]));
  const map = readJson(p.intentMap, null);
  const intentItems = new Map(arr(map?.items).filter(isMap).map((i) => [i.id, i]));
  const soul = readSoul(runDir) || [];
  const soulIds = new Set(soul.map((d) => d.id));
  const tokens = tokenPaths(readJson(p.tokens, null));
  const ruleCount = readRules(p.rules).length;
  const seen = new Set();

  for (const [i, c] of plan.changes.entries()) {
    const id = isMap(c) && typeof c.id === 'string' ? c.id : `changes[${i}]`;
    const err = (m) => out.push(`${id}: ${m}`);
    if (!isMap(c)) {
      err('not an object');
      continue;
    }
    if (seen.has(id)) err('duplicate id');
    seen.add(id);
    if (!/^ideal-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(c.id ?? ''))) err('id must start with ideal- and be kebab-case');
    for (const f of ['title', 'why']) if (typeof c[f] !== 'string' || !c[f].trim()) err(`missing ${f}`);
    if (c.status !== undefined && !STATUSES.includes(c.status)) err(`status "${c.status}" is not planned or applied`);

    if (!arr(c.cites).length) err('cites no reason: a complaint with disposition fix, or an intent item ruled slop. Taste alone is never a reason');
    for (const cite of arr(c.cites)) {
      if (!isMap(cite)) {
        err('a citation is not an object');
        continue;
      }
      if (cite.type === 'complaint') {
        const it = complaints.get(cite.ref);
        if (!it) err(`cites complaint ${cite.ref}, which is not a complaint in voice/voice.json`);
        else if (it.disposition !== 'fix') err(`cites complaint ${cite.ref}, whose disposition is ${it.disposition ?? 'unset'}, not fix`);
      } else if (cite.type === 'slop') {
        const it = intentItems.get(cite.ref);
        if (!it) err(`cites ${cite.ref}, which is not an item in intent/intent-map.json`);
        else if (it.class !== 'slop') err(`cites ${cite.ref}, which is ruled ${it.class ?? 'nothing'}, not slop`);
      } else err(`a citation of type "${cite.type ?? ''}": only complaint and slop are reasons`);
    }

    if (!arr(c.rows).length) err('names no ledger rows');
    for (const r of arr(c.rows)) {
      const row = rows.get(r);
      if (ledger && !row) err(`row ${r} is not in the ledger`);
      else if (row && row.protected) err(`row ${r} is protected (${row.soul}): the idealization plan can never change it`);
    }
    const able = arr(c.rows).filter((r) => ABILITIES.has(rows.get(r)?.kind));
    if (able.length && !said(c.kept) && !said(c.user_approved)) {
      err(`changes what a person can see or do (${able.join(', ')}): say in kept where they do it now, as easy to find and in no more steps, or quote the owner letting it go in user_approved`);
    }
    for (const s of arr(c.protects)) if (!soulIds.has(s)) err(`protects ${s}, which is not a decision in intent/soul.md`);

    const rep = c.replacement;
    if (!isMap(rep) || typeof rep.drawn_from !== 'string' || !rep.drawn_from.trim()) err('replacement needs drawn_from: the token, rule or soul decision it reuses');
    else {
      const text = rep.drawn_from;
      const tokenHit = (text.match(/[a-z][a-z0-9]*\.[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)?/gi) || []).some((t) => tokens.has(t.replace(/[.,;:]+$/, '')));
      const ruleHit = [...text.matchAll(/\brule[\s-]?(\d+)\b/gi)].some((m) => Number(m[1]) >= 1 && Number(m[1]) <= ruleCount);
      const soulHit = (text.match(/soul-[a-z0-9]+(?:-[a-z0-9]+)*/g) || []).some((s) => soulIds.has(s));
      if (!tokenHit && !ruleHit && !soulHit) {
        err(`drawn_from "${text}" names no token in taste/tokens.json, no rule number in taste/rules.md and no soul decision: the replacement must come from the product's own choices`);
      }
    }
    if (ledger && !matchingRow(ledger, c)) err(`no ${c.id && String(c.id).startsWith('ideal-') ? c.id : 'ideal-…'} row in the ledger describing the new behaviour (Y ledger add --id ${c.id ?? 'ideal-…'} --evidence doc:idealize.json:${c.id ?? '<id>'} …)`);
  }

  if (ledger) {
    const b = budgetNumbers(plan, ledger);
    const max = budgetOf(runDir, plan);
    if (b.share > max + 1e-9) out.push(`budget: ${b.changed} of ${b.total} rows is ${(b.share * 100).toFixed(1)} percent, over the ${(max * 100).toFixed(1)} percent budget`);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// render

const pct = (x) => {
  const v = Math.round(x * 1000) / 10;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
};
const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ').trim();
const cites = (c) => arr(c.cites).filter(isMap).map((x) => `${x.type} \`${x.ref}\``).join(', ');

export function renderIdealize(plan, ledger, maxShare) {
  const b = budgetNumbers(plan, ledger);
  const L = ['# Idealization plan', ''];
  L.push(`Budget: ${b.changed} of ${b.total} rows, ${pct(b.share)} percent of a ${pct(maxShare)} percent budget, ${b.protected} protected.`, '');
  const changes = arr(plan.changes).filter(isMap);
  if (!changes.length) {
    L.push('No changes: the clone matches the source everywhere. The source is clean enough as it is.');
    return L.join('\n') + '\n';
  }
  L.push('Every other row matches the source exactly.', '');
  L.push('| Change | Before: the source | After: the clone | Why |', '|---|---|---|---|');
  for (const c of changes) {
    const after = isMap(c.replacement) ? c.replacement.value : '';
    L.push(`| ${cell(c.title)} | ${cell(c.source_value)} | ${cell(after)} | ${cell(c.why)} (${cites(c)}) |`);
  }
  L.push('');
  for (const c of changes) {
    L.push(`## ${c.title}`, '');
    L.push(`\`${c.id}\`, ${c.status ?? 'planned'}.`, '');
    L.push(`- Why: ${cell(c.why)}`);
    L.push(`- Cites: ${cites(c) || 'nothing'}`);
    L.push(`- Rows: ${arr(c.rows).map((r) => `\`${r}\``).join(', ') || 'none'}`);
    L.push(`- Must not touch: ${arr(c.protects).map((r) => `\`${r}\``).join(', ') || 'no soul decision named'}`);
    L.push(`- Before: ${cell(c.source_value) || 'not recorded'}`);
    if (isMap(c.replacement)) {
      L.push(`- After: ${cell(c.replacement.value) || 'not recorded'}`);
      L.push(`- Drawn from: ${cell(c.replacement.drawn_from)}`);
    }
    L.push('');
  }
  return L.join('\n').replace(/\n*$/, '\n');
}

// ---------------------------------------------------------------------------------------------

export default async function run(ctx) {
  const [sub, ...argv] = ctx.argv;
  const { flags } = parseArgs(argv, { flags: { run: 'string', json: 'boolean' } });
  const runDir = findRun(flags.run, ctx.cwd);
  const p = paths(runDir);

  if (sub === 'check') {
    const problems = checkIdealize(runDir);
    const plan = loadPlan(runDir);
    const lines = problems.map((x) => `error: ${x}`);
    lines.push(problems.length ? `idealize.json: ${problems.length} problem${problems.length === 1 ? '' : 's'}` : `idealize.json: ok, ${plan.changes.length} change${plan.changes.length === 1 ? '' : 's'}`);
    emit(ctx, lines, { ok: problems.length === 0, problems });
    return problems.length ? 1 : 0;
  }
  if (sub === 'render') {
    const plan = loadPlan(runDir);
    const ledger = exists(p.ledgerJson) ? loadLedger(runDir) : { rows: [] };
    const r = writeText(p.idealizeMd, renderIdealize(plan, ledger, budgetOf(runDir, plan)));
    emit(ctx, `wrote idealize.md (${r.changed ? 'changed' : 'unchanged'})`, { file: 'idealize.md', changed: r.changed });
    return 0;
  }
  if (sub === 'status') {
    const plan = loadPlan(runDir);
    const ledger = exists(p.ledgerJson) ? loadLedger(runDir) : { rows: [] };
    const rows = new Map(arr(ledger.rows).filter(isMap).map((r) => [r.id, r]));
    const out = arr(plan.changes).filter(isMap).map((c) => {
      const applied = arr(c.rows).length > 0 && arr(c.rows).every((id) => rows.get(id)?.status === 'improved' && rows.get(id)?.change === c.id);
      const ideal = matchingRow(ledger, c);
      return { id: c.id, state: applied ? 'applied' : 'planned', ideal_row: ideal ? ideal.id : null, judged: ideal ? ideal.status === 'matched' : false };
    });
    const lines = out.map((s) => `${s.id}: ${s.state}; ${s.ideal_row ? `${s.ideal_row} ${s.judged ? 'matched' : 'not yet matched'}` : 'no ideal- row'}`);
    if (!out.length) lines.push('no changes planned');
    emit(ctx, lines, { changes: out });
    return 0;
  }
  throw new YoinkError(`idealize: unknown subcommand "${sub ?? ''}"\n${usage}`, 2);
}

