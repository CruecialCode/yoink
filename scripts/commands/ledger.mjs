import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { appendJsonl, exists, readJson, readJsonl, writeJson, writeText } from '../lib/fsx.mjs';
import { findRun, isKebab, paths, readTarget, rel } from '../lib/run.mjs';
import { emit } from '../lib/out.mjs';
import { differentFamily, familyOf } from '../lib/family.mjs';
import { artifactObligations, artifactProblem } from './artifact.mjs';
import { comparisonSources } from './compare.mjs';

export const usage = `Y ledger <subcommand> [--run D] [--json]
  add --kind K --id ID --title T [--screen S] [--priority P0|P1|P2]
      --evidence TYPE:REF[:note]... [--measured k=v]... --how measured|read-from-code|by-eye
      [--check TYPE[:ref]] [--note N]
  add --from-json <file|->                     an array of rows, or of partial rows
  import --from manifest|motion|probes|copy|tokens|api|soul|rea|artifact [<file-or-ID>]
  set <id> --status not-started|built|matched|improved|diverged [--evidence TYPE:REF]...
      [--judge MODEL] [--change ID] [--seam ID] [--user-approved "<their words>"] [--note N]
  protect <id> --soul <soul id>                mark a row as carrying a soul decision
  sync [--round N] [--allow-loosened]          apply a compare report to the rows it covers
  score                                        write parity/score.json, append parity/history.jsonl
  render                                       write parity-ledger.md from parity-ledger.json
  verify                                       exit 1 with one line per problem
  list [--status S] [--kind K] [--priority P] [--protected]
The status rules are in references/ledger.md: matched needs proof, improved needs a change in
idealize.json naming the row, diverged needs a seam in target.yaml intent and seams.md.`;

export const KINDS = ['screen', 'state', 'element', 'interaction', 'motion', 'sound', 'copy', 'data', 'backend', 'token'];
export const PREFIX = {
  screen: 'scr-', state: 'state-', element: 'el-', interaction: 'int-', motion: 'motion-',
  sound: 'sound-', copy: 'copy-', data: 'data-', backend: 'backend-', token: 'token-',
};
const IDEAL_PREFIX = 'ideal-';
export const CHECK_TYPES = ['pixel', 'timing', 'probe', 'string', 'value', 'behavior', 'manual'];
export const MACHINE_CHECKS = ['pixel', 'timing', 'probe', 'string', 'value'];
const HARD_CHECKS = ['pixel', 'timing', 'probe', 'behavior', 'manual'];
export const EVIDENCE_TYPES = ['shot', 'trace', 'clip', 'probe', 'digest', 'code', 'rea', 'net', 'quote', 'doc'];
export const HOWS = ['measured', 'read-from-code', 'by-eye'];
export const STATUSES = ['not-started', 'built', 'matched', 'improved', 'diverged'];
export const PRIORITIES = ['P0', 'P1', 'P2'];
const TOP_MISSES = 15;
const LONG_COPY = 120;

const KIND_TITLES = {
  screen: 'Screens', state: 'States', element: 'Elements', interaction: 'Interactions', motion: 'Motion',
  sound: 'Sound', copy: 'Copy', data: 'Data', backend: 'Backend', token: 'Tokens',
};

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isMachine = (row) => MACHINE_CHECKS.includes(row?.check?.type);
const today = () => new Date().toISOString().slice(0, 10);
const nowIso = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

export function kebab(s) {
  return String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

// ---------------------------------------------------------------------------------------------
// Parsing flag values

// TYPE:REF[:note]. A URL ref runs to the next ":" followed by whitespace, so it keeps its colons.
export function parseEvidence(spec) {
  const s = String(spec);
  const i = s.indexOf(':');
  if (i <= 0) throw new YoinkError(`evidence "${s}" is not TYPE:REF[:note]`, 2);
  const type = s.slice(0, i);
  const rest = s.slice(i + 1);
  let ref = rest;
  let noteText = null;
  if (/^https?:\/\//.test(rest)) {
    const m = rest.search(/:\s/);
    if (m !== -1) {
      ref = rest.slice(0, m);
      noteText = rest.slice(m + 1).trim();
    }
  } else {
    const j = rest.indexOf(':');
    if (j !== -1) {
      ref = rest.slice(0, j);
      noteText = rest.slice(j + 1).trim();
    }
  }
  const ev = { type, ref };
  if (noteText) ev.note = noteText;
  return ev;
}

export function parseValue(v) {
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (v === 'null') return null;
  if (/^-?(?:\d+|\d*\.\d+)(?:e[-+]?\d+)?$/i.test(v)) return Number(v);
  return v;
}

function parseMeasured(list) {
  const out = {};
  for (const kv of list) {
    const i = kv.indexOf('=');
    if (i <= 0) throw new YoinkError(`--measured "${kv}" is not k=v`, 2);
    out[kv.slice(0, i)] = parseValue(kv.slice(i + 1));
  }
  return out;
}

function parseCheck(spec) {
  const s = String(spec);
  const i = s.indexOf(':');
  return i === -1 ? { type: s, ref: null } : { type: s.slice(0, i), ref: s.slice(i + 1) || null };
}

function defaultCheck(kind) {
  return { type: ['interaction', 'data', 'backend'].includes(kind) ? 'behavior' : 'manual', ref: null };
}

// ---------------------------------------------------------------------------------------------
// Rows: defaults, schema, evidence

const ROW_KEYS = ['id', 'kind', 'title', 'screen', 'priority', 'source', 'check', 'status', 'protected', 'soul',
  'clone', 'judge', 'seam', 'change', 'user_approved', 'notes'];

// Fill defaults and fix the key order, so a row reads the same however it was written. Unknown
// keys are kept, after the known ones.
export function completeRow(input) {
  const r = { ...input };
  if (!isMap(r.source)) {
    r.source = { evidence: r.evidence, measured: r.measured, how: r.how };
    delete r.evidence;
    delete r.measured;
    delete r.how;
  }
  const evidence = (r.source.evidence ?? []).map((e) => (typeof e === 'string' ? parseEvidence(e) : e));
  const check = typeof r.check === 'string' ? parseCheck(r.check) : r.check;
  const row = {
    id: r.id,
    kind: r.kind,
    title: r.title,
    screen: r.screen ?? null,
    priority: r.priority ?? 'P1',
    source: { ...r.source, evidence, measured: r.source.measured ?? {}, how: r.source.how },
    check: check ? { type: check.type, ref: check.ref ?? null } : defaultCheck(r.kind),
    status: r.status ?? 'not-started',
    protected: r.protected ?? false,
    soul: r.soul ?? null,
    clone: { evidence: [], measured: {}, result: null, ...(isMap(r.clone) ? r.clone : {}) },
    judge: r.judge ?? null,
    seam: r.seam ?? null,
    change: r.change ?? null,
  };
  if (r.user_approved !== undefined && r.user_approved !== null) row.user_approved = r.user_approved;
  row.notes = r.notes ?? '';
  for (const [k, v] of Object.entries(r)) if (!ROW_KEYS.includes(k) && !(k in row)) row[k] = v;
  return row;
}

function evidenceShapeProblems(list, where) {
  const p = [];
  if (!Array.isArray(list)) return [`${where} must be a list`];
  list.forEach((e, i) => {
    if (!isMap(e)) {
      p.push(`${where}[${i}] is not an object`);
      return;
    }
    if (!EVIDENCE_TYPES.includes(e.type)) p.push(`${where}[${i}] type "${e.type ?? ''}" is not one of ${EVIDENCE_TYPES.join(', ')}`);
    if (typeof e.ref !== 'string' || e.ref === '') p.push(`${where}[${i}] has no ref`);
  });
  return p;
}

// Schema only: no file system. Every write runs this over the whole file.
export function rowProblems(row) {
  if (!isMap(row)) return ['row is not an object'];
  const p = [];
  if (!KINDS.includes(row.kind)) p.push(`kind "${row.kind ?? ''}" is not one of ${KINDS.join(', ')}`);
  if (!isKebab(row.id)) p.push(`id "${row.id ?? ''}" is not kebab-case`);
  else if (KINDS.includes(row.kind) && !row.id.startsWith(PREFIX[row.kind]) && !row.id.startsWith(IDEAL_PREFIX)) {
    p.push(`id "${row.id}" must start with ${PREFIX[row.kind]} (kind ${row.kind}) or ${IDEAL_PREFIX}`);
  }
  if (typeof row.title !== 'string' || row.title.trim() === '') p.push('title is missing');
  if (!PRIORITIES.includes(row.priority)) p.push(`priority "${row.priority ?? ''}" is not one of ${PRIORITIES.join(', ')}`);
  if (!isMap(row.source)) p.push('source is missing');
  else {
    if (!Array.isArray(row.source.evidence) || row.source.evidence.length === 0) p.push('no source evidence');
    else p.push(...evidenceShapeProblems(row.source.evidence, 'source.evidence'));
    if (!HOWS.includes(row.source.how)) p.push(`source.how "${row.source.how ?? ''}" is not one of ${HOWS.join(', ')}`);
    if (!isMap(row.source.measured)) p.push('source.measured must be an object');
  }
  if (!isMap(row.check)) p.push('check is missing');
  else {
    if (!CHECK_TYPES.includes(row.check.type)) p.push(`check.type "${row.check.type ?? ''}" is not one of ${CHECK_TYPES.join(', ')}`);
    if (MACHINE_CHECKS.includes(row.check.type) && (typeof row.check.ref !== 'string' || row.check.ref === '')) {
      p.push(`a ${row.check.type} check needs a ref`);
    }
  }
  if (!STATUSES.includes(row.status)) p.push(`status "${row.status ?? ''}" is not one of ${STATUSES.join(', ')}`);
  if (typeof row.protected !== 'boolean') p.push('protected must be true or false');
  if (row.protected && !(typeof row.soul === 'string' && row.soul.startsWith('soul-'))) p.push('a protected row needs its soul id');
  if (!isMap(row.clone)) p.push('clone is missing');
  else p.push(...evidenceShapeProblems(row.clone.evidence, 'clone.evidence'));
  if (row.status === 'improved') {
    if (!row.change) p.push('improved without a change');
    if (row.protected) p.push('improved, but the row is protected');
  }
  if (row.status === 'diverged') {
    if (!row.seam) p.push('diverged without a seam');
    if (row.protected && !row.user_approved) p.push('diverged on a protected row without the user\'s approval');
  }
  if (row.status === 'matched' && !isMachine(row) && CHECK_TYPES.includes(row.check?.type)) {
    if (!isMap(row.judge) || !row.judge.model) p.push('matched by judgement without a judge');
    if (!isMap(row.clone) || !Array.isArray(row.clone.evidence) || row.clone.evidence.length === 0) {
      p.push('matched by judgement without clone evidence');
    }
  }
  if (typeof row.notes !== 'string') p.push('notes must be a string');
  return p;
}

export function ledgerProblems(ledger) {
  const out = [];
  if (!isMap(ledger) || !Array.isArray(ledger.rows)) return [{ id: null, problem: 'parity-ledger.json has no rows list' }];
  const seen = new Set();
  for (const row of ledger.rows) {
    const id = isMap(row) && typeof row.id === 'string' ? row.id : null;
    if (id && seen.has(id)) out.push({ id, problem: 'duplicate id' });
    if (id) seen.add(id);
    for (const problem of rowProblems(row)) out.push({ id, problem });
  }
  return out;
}

const PROMOTE_OMITTED = /^(?:raw\/|taste\/(?:.*\/)?styles\.css$|(?:.*\/)?personas\.md$)/;

function isPromotedDir(runDir) {
  return !fs.existsSync(path.join(runDir, 'raw')) && !fs.existsSync(path.join(runDir, '.gitignore'));
}

// null when the ref is fine. A #fragment is ignored for the existence check.
export function refProblem(runDir, ref) {
  if (typeof ref !== 'string' || ref === '') return 'has no ref';
  if (ref.startsWith('https://')) return null;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(ref)) return `${ref} is a URL but not https://`;
  const file = ref.split('#')[0];
  if (!file || path.isAbsolute(file)) return `${ref} is neither an https:// URL nor a file in the run`;
  const abs = path.resolve(runDir, file);
  if (abs !== runDir && !abs.startsWith(runDir + path.sep)) return `${ref} is outside the run`;
  const stat = fs.statSync(abs, { throwIfNoEntry: false });
  if (!stat) {
    const posix = file.replace(/\\/g, '/').replace(/^\.\//, '');
    if (isPromotedDir(runDir) && PROMOTE_OMITTED.test(posix)) return null;
    return `${ref} does not exist in the run`;
  }
  if (!stat.isFile()) return `${ref} is not a file`;
  return null;
}

function evidenceFileProblems(runDir, list, where, cache = new Map()) {
  const p = [];
  for (const e of Array.isArray(list) ? list : []) {
    const problem = isMap(e) ? refProblem(runDir, e.ref) : null;
    if (problem) p.push(`${where} ${problem}`);
    else if (e?.type === 'digest' && !isPromotedDir(runDir)) {
      const gap = artifactProblem(runDir, e.ref, cache);
      if (gap) p.push(`${where} ${gap}`);
    }
  }
  return p;
}

const hasLocalFile = (list) => Array.isArray(list) && list.some((e) => typeof e?.ref === 'string' && !e.ref.startsWith('https://'));

const kindRank = (k) => (KINDS.includes(k) ? KINDS.indexOf(k) : KINDS.length);

export function sortRows(rows) {
  return [...rows].sort((a, b) => kindRank(a.kind) - kindRank(b.kind) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

// ---------------------------------------------------------------------------------------------
// Files

function targetSlug(runDir) {
  try {
    return readTarget(runDir).slug ?? path.basename(runDir);
  } catch {
    return path.basename(runDir);
  }
}

export function loadLedger(runDir) {
  const ledger = readJson(paths(runDir).ledgerJson, null);
  if (ledger === null) return { version: 1, target: targetSlug(runDir), rows: [] };
  if (!isMap(ledger) || !Array.isArray(ledger.rows)) throw new YoinkError('parity-ledger.json must be {"version": 1, "target": …, "rows": [...]}');
  return ledger;
}

export function saveLedger(runDir, ledger) {
  const out = { version: 1, target: ledger.target ?? targetSlug(runDir), rows: sortRows(ledger.rows) };
  const problems = ledgerProblems(out);
  if (problems.length) {
    const lines = problems.slice(0, 20).map((p) => `  ${p.id ?? '(ledger)'}: ${p.problem}`);
    if (problems.length > 20) lines.push(`  … and ${problems.length - 20} more`);
    throw new YoinkError(`the ledger would not be valid, nothing written:\n${lines.join('\n')}`);
  }
  writeJson(paths(runDir).ledgerJson, out);
  // The markdown is a view of the JSON: every write refreshes it, so it can never go stale and
  // nobody has to remember to render after a sync.
  writeText(paths(runDir).ledgerMd, renderLedger(out));
  return out;
}

function findRow(ledger, id) {
  const row = ledger.rows.find((r) => r.id === id);
  if (!row) throw new YoinkError(`no row "${id}" in the ledger`);
  return row;
}

function appendNote(row, text) {
  const line = `${today()} ${text}`;
  row.notes = row.notes ? `${row.notes}\n${line}` : line;
}

// Soul decisions from intent/soul.md: headings that end with the id, and their Protect: lines.
export function readSoul(runDir) {
  const file = paths(runDir).soul;
  if (!exists(file)) return null;
  const decisions = [];
  let cur = null;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const h = line.match(/^#{2,6}\s+(?:(.*?)\s+)?(soul-[a-z0-9]+(?:-[a-z0-9]+)*)\s*$/);
    if (h) {
      cur = { id: h[2], title: (h[1] ?? '').replace(/^\d+\.\s*/, ''), protect: [] };
      decisions.push(cur);
      continue;
    }
    if (/^#/.test(line)) {
      cur = null;
      continue;
    }
    const p = line.match(/^\s*(?:[-*]\s*)?Protect:\s*(.*)$/i);
    if (p && cur) cur.protect.push(...rowIdsIn(p[1]));
  }
  return decisions;
}

function rowIdsIn(text) {
  const prefixes = Object.values(PREFIX);
  return (text.match(/[a-z0-9]+(?:-[a-z0-9]+)+/g) || []).filter((w) => prefixes.some((p) => w.startsWith(p)));
}

// The ids in the first column headed "id" of the tables under a "Seams" heading. A file with no
// such heading counts every table.
export function readSeamIds(file) {
  if (!exists(file)) return null;
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const anyHeading = lines.some((l) => /^#{1,6}\s.*\bseams?\b/i.test(l));
  const ids = new Set();
  let section = !anyHeading;
  let idCol = null;
  for (const line of lines) {
    if (/^#{1,6}\s/.test(line)) {
      section = !anyHeading || /\bseams?\b/i.test(line);
      idCol = null;
      continue;
    }
    if (!/^\s*\|/.test(line)) {
      idCol = null;
      continue;
    }
    if (!section) continue;
    const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
    if (idCol === null) {
      idCol = cells.findIndex((c) => c.toLowerCase() === 'id');
      continue;
    }
    if (idCol < 0 || cells.every((c) => /^:?-+:?$/.test(c))) continue;
    const id = (cells[idCol] || '').replace(/`/g, '').trim();
    if (id) ids.add(id);
  }
  return ids;
}

function seamPlaces(runDir, target) {
  const p = paths(runDir, target);
  const intent = new Set((target.intent || []).filter(isMap).map((e) => String(e.id)));
  const run = readSeamIds(p.seams);
  const clone = readSeamIds(path.join(p.clone, 'seams.md'));
  const seams = new Set([...(run || []), ...(clone || [])]);
  return { intent, seams, seamsFile: run !== null || clone !== null };
}

function readIdealize(runDir) {
  const data = readJson(paths(runDir).idealizeJson, null);
  return data && Array.isArray(data.changes) ? data.changes : null;
}

export function latestRound(runDir) {
  const dir = paths(runDir).parity;
  let best = null;
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return null;
  }
  for (const name of names) {
    const m = name.match(/^round-(\d+)$/);
    if (m && exists(path.join(dir, name, 'report.json'))) best = Math.max(best ?? 0, Number(m[1]));
  }
  return best;
}

function readReport(runDir, n) {
  const file = path.join(paths(runDir).parity, `round-${n}`, 'report.json');
  const report = readJson(file, null);
  if (!report) throw new YoinkError(`no ${rel(runDir, file)}`);
  if (!Array.isArray(report.results)) throw new YoinkError(`${rel(runDir, file)} has no results list`);
  return report;
}

const resultFor = (report, row) => report.results.find((r) => r.id === row.check.ref && r.type === row.check.type);

function judgeProblem(judge, builder) {
  if (!judge) return 'give --judge <model>: a model from a different family than the one that built the clone';
  if (!builder) return 'target.yaml clone.built_by is not set: set it to the model that built the clone, so the judge can be checked';
  if (!differentFamily(judge, builder)) {
    return `judge ${judge} (${familyOf(judge) ?? 'unknown family'}) is not from a different family than the builder ${builder} (${familyOf(builder) ?? 'unknown family'})`;
  }
  return null;
}

function sourceProblem(sources, row, result) {
  const { type, ref } = row.check;
  const hash = sources.hash(type, ref);
  if (!hash) return `source missing for ${ref}`;
  const entry = sources.entries.get(`${type}:${ref}`);
  const measured = row.source?.measured || {};
  for (const key of ['text', 'value']) {
    if (key in entry && key in measured && !isDeepStrictEqual(entry[key], measured[key])) {
      return `source changed for ${ref}, re-import before comparing`;
    }
  }
  // Older ledgers can retain an existing evidence-backed match. A bare pass from
  // an old report cannot grant a new match after the source has changed.
  if (!result?.source_sha256 && !row.clone?.result?.source_sha256 && row.status === 'matched' && row.clone?.evidence?.length) return null;
  if (hash !== result?.source_sha256) return `source changed or unrecorded for ${ref}, run Y compare again`;
  return null;
}

// ---------------------------------------------------------------------------------------------
// Score

const ratio = (n, d) => (d === 0 ? null : Math.round((n / d) * 1000) / 1000);

function tally(rows) {
  const c = { rows: rows.length, matched: 0, built: 0, not_started: 0, improved: 0, diverged: 0 };
  for (const r of rows) {
    if (r.status === 'not-started') c.not_started++;
    else if (c[r.status] !== undefined) c[r.status]++;
  }
  return c;
}

const parityOf = (c) => ratio(c.matched, c.rows - c.improved - c.diverged);

// No amount of matching copy can settle an untested core interaction.
export function essentialGap(rows) {
  const essential = rows.filter((r) => r.priority === 'P0' || r.protected);
  if (!essential.length) return 'No essential rows defined. Mark the key outcomes P0.';
  const open = essential.filter((r) => r.status !== 'matched' && !(r.status === 'diverged' && r.user_approved));
  if (!open.length) return null;
  const examples = open.slice(0, 3).map((r) => r.id).join(', ');
  return `${open.length} essential ${open.length === 1 ? 'item' : 'items'} unverified out of ${essential.length} (${examples}${open.length > 3 ? ', …' : ''})`;
}

function missRank(r) {
  return [r.protected ? 0 : 1, PRIORITIES.indexOf(r.priority), r.status === 'not-started' ? 1 : 0, kindRank(r.kind)];
}

export function topMisses(rows, limit = TOP_MISSES) {
  return rows
    .filter((r) => r.status === 'not-started' || r.status === 'built')
    .sort((a, b) => {
      const ka = missRank(a);
      const kb = missRank(b);
      for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i];
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    })
    .slice(0, limit)
    .map((r) => ({ id: r.id, title: r.title, priority: r.priority, protected: Boolean(r.protected), status: r.status }));
}

// parity: matched over the unchanged rows. protected.parity is matched over all protected rows,
// because a protected row is never meant to change: a changed one counts against it.
export function scoreLedger(ledger) {
  const rows = ledger.rows || [];
  const c = tally(rows);
  const hard = tally(rows.filter((r) => HARD_CHECKS.includes(r.check?.type)));
  const prot = tally(rows.filter((r) => r.protected));
  const by = (key, order) => {
    const out = {};
    for (const k of order) {
      const t = tally(rows.filter((r) => r[key] === k));
      if (t.rows) out[k] = { rows: t.rows, matched: t.matched, parity: parityOf(t) };
    }
    return out;
  };
  return {
    rows: c.rows,
    matched: c.matched,
    built: c.built,
    not_started: c.not_started,
    improved: c.improved,
    diverged: c.diverged,
    parity: parityOf(c),
    parity_hard: parityOf(hard),
    done: ratio(c.matched + c.improved + c.diverged, c.rows),
    changed: ratio(c.improved + c.diverged, c.rows),
    improved_share: ratio(c.improved, c.rows),
    protected: {
      rows: prot.rows,
      matched: prot.matched,
      changed: prot.improved + prot.diverged,
      parity: ratio(prot.matched, prot.rows),
    },
    by_kind: by('kind', KINDS),
    by_priority: by('priority', PRIORITIES),
    top_misses: topMisses(rows),
  };
}

// ---------------------------------------------------------------------------------------------
// Render

const pct = (x) => (x === null || x === undefined ? 'n/a' : `${(x * 100).toFixed(1)}%`);

function cell(s) {
  return String(s ?? '').replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');
}

function short(v, max = 40) {
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

// One level of an object value is spelled out (a type or motion token), and a token's lone
// "value" key is dropped: `duration 400ms, easing ease` reads better than JSON.
function measuredShort(m) {
  if (!isMap(m)) return '';
  const one = (v) => (isMap(v) ? Object.entries(v).map(([k, x]) => `${k} ${short(x, 24)}`).join(', ') : short(v));
  const entries = Object.entries(m);
  if (entries.length === 1 && entries[0][0] === 'value') return one(entries[0][1]);
  return entries.map(([k, v]) => `${k} ${one(v)}`).join('; ');
}

function link(e) {
  if (!isMap(e) || !e.ref) return '';
  const label = e.ref.startsWith('https://') ? e.type : `${e.type}: ${path.posix.basename(e.ref.split('#')[0])}${e.ref.includes('#') ? `#${e.ref.split('#').slice(1).join('#')}` : ''}`;
  const href = e.ref.startsWith('https://') ? e.ref : encodeURI(e.ref);
  return `[${label.replace(/[[\]]/g, '')}](${href.replace(/[()]/g, (c) => encodeURIComponent(c))})`;
}

function statusCell(r) {
  const parts = [r.status];
  if (r.status === 'improved' && r.change) parts[0] += ` (${r.change})`;
  if (r.status === 'diverged' && r.seam) parts[0] += ` (seam ${r.seam}${r.user_approved ? ', user approved' : ''})`;
  if (r.status === 'matched' && isMap(r.judge) && r.judge.model) parts[0] += ` (judge ${r.judge.model})`;
  if (r.protected) parts.push(`protected: ${r.soul}`);
  return parts.join(', ');
}

function checkCell(c) {
  if (!isMap(c)) return '';
  return c.ref ? `${c.type} \`${c.ref}\`` : c.type;
}

export function renderLedger(ledger) {
  const rows = sortRows(ledger.rows || []);
  const s = scoreLedger({ rows });
  const L = [];
  L.push(`# Parity ledger: ${ledger.target ?? ''}`.trimEnd());
  L.push('');
  L.push('Generated from `parity-ledger.json` by `Y ledger render`. Do not edit this file: change the');
  L.push('ledger with `Y ledger` and render again.');
  L.push('');
  L.push('## Score');
  L.push('');
  L.push('| Measure | Score | Counts |');
  L.push('|---|---|---|');
  const unchanged = s.rows - s.improved - s.diverged;
  const hardRows = rows.filter((r) => HARD_CHECKS.includes(r.check?.type));
  const hard = tally(hardRows);
  L.push(`| Parity | ${pct(s.parity)} | ${s.matched} of ${unchanged} unchanged rows matched |`);
  L.push(`| Hard rows | ${pct(s.parity_hard)} | ${hard.matched} of ${hard.rows - hard.improved - hard.diverged} pixel, timing, probe, behaviour and manual rows matched |`);
  L.push(`| Done | ${pct(s.done)} | ${s.matched + s.improved + s.diverged} of ${s.rows} rows settled |`);
  L.push(`| Changed | ${pct(s.changed)} | ${s.improved} improved, ${s.diverged} diverged |`);
  L.push(`| Protected | ${pct(s.protected.parity)} | ${s.protected.matched} of ${s.protected.rows} matched, ${s.protected.changed} changed |`);
  L.push('');
  L.push(`Status: ${s.matched} matched, ${s.built} built, ${s.not_started} not started, ${s.improved} improved, ${s.diverged} diverged.`);
  L.push('');
  if (rows.length) {
    L.push('| Kind | Rows | Matched | Parity |');
    L.push('|---|---|---|---|');
    for (const [k, v] of Object.entries(s.by_kind)) L.push(`| ${k} | ${v.rows} | ${v.matched} | ${pct(v.parity)} |`);
    L.push('');
    L.push('| Priority | Rows | Matched | Parity |');
    L.push('|---|---|---|---|');
    for (const [k, v] of Object.entries(s.by_priority)) L.push(`| ${k} | ${v.rows} | ${v.matched} | ${pct(v.parity)} |`);
    L.push('');
  }
  if (s.top_misses.length) {
    L.push('## Top misses');
    L.push('');
    for (const m of s.top_misses) {
      L.push(`- ${m.priority}${m.protected ? ', protected' : ''}, ${m.status}: \`${m.id}\` ${cell(m.title)}`);
    }
    L.push('');
  }
  if (!rows.length) {
    L.push('The ledger has no rows yet. Fill it with `Y ledger import` and `Y ledger add`.');
    L.push('');
  }
  for (const kind of KINDS) {
    const group = rows.filter((r) => r.kind === kind);
    if (!group.length) continue;
    L.push(`## ${KIND_TITLES[kind]} (${group.length})`);
    L.push('');
    L.push('| ID | Title | P | Status | Check | Measured | Source | Clone |');
    L.push('|---|---|---|---|---|---|---|---|');
    for (const r of group) {
      const how = r.source?.how && r.source.how !== 'measured' ? `(${r.source.how})` : '';
      const measured = [measuredShort(r.source?.measured), how].filter(Boolean).join(' ');
      L.push(`| \`${r.id}\` | ${cell(r.title)} | ${r.priority} | ${cell(statusCell(r))} | ${cell(checkCell(r.check))} | ${cell(measured)} | ${(r.source?.evidence || []).map(link).join(', ')} | ${(r.clone?.evidence || []).map(link).join(', ')} |`);
    }
    L.push('');
  }
  const noted = rows.filter((r) => r.notes);
  if (noted.length) {
    L.push('## Notes');
    L.push('');
    for (const r of noted) {
      for (const line of r.notes.split('\n')) if (line.trim()) L.push(`- \`${r.id}\`: ${line.trim()}`);
    }
    L.push('');
  }
  return L.join('\n');
}

// ---------------------------------------------------------------------------------------------
// Verify

export function verifyLedger(runDir, ledger) {
  const out = [...ledgerProblems(ledger)];
  const rows = Array.isArray(ledger?.rows) ? ledger.rows.filter(isMap) : [];
  let target = null;
  try {
    target = readTarget(runDir);
  } catch (err) {
    out.push({ id: null, problem: `target.yaml: ${err.message}` });
  }
  const round = latestRound(runDir);
  let report = null;
  if (round !== null) {
    try {
      report = readReport(runDir, round);
    } catch (err) {
      out.push({ id: null, problem: err.message });
    }
  }
  const changes = readIdealize(runDir);
  const places = target ? seamPlaces(runDir, target) : null;
  const sources = report ? comparisonSources(runDir) : null;
  const artifacts = new Map();

  for (const r of rows) {
    const id = r.id ?? null;
    for (const problem of evidenceFileProblems(runDir, r.source?.evidence, 'source evidence', artifacts)) out.push({ id, problem });
    if (r.status === 'matched') {
      for (const problem of evidenceFileProblems(runDir, r.clone?.evidence, 'clone evidence')) out.push({ id, problem });
      if (!hasLocalFile(r.clone?.evidence)) out.push({ id, problem: 'matched without a clone evidence file' });
      if (isMachine(r)) {
        if (!report) out.push({ id, problem: 'matched, but there is no parity/round-N/report.json' });
        else {
          const res = resultFor(report, r);
          if (!res) out.push({ id, problem: `matched, but round ${round} has no ${r.check.type} result for ${r.check.ref}` });
          else if (res.pass !== true) out.push({ id, problem: `matched, but round ${round} fails ${r.check.ref}` });
          else {
            const problem = sourceProblem(sources, r, res);
            if (problem) out.push({ id, problem });
          }
        }
      } else {
        const problem = judgeProblem(r.judge?.model, target?.clone?.built_by);
        if (problem) out.push({ id, problem });
      }
    }
    if (r.status === 'improved' && r.change) {
      const ch = changes?.find((c) => c.id === r.change);
      if (!ch) out.push({ id, problem: `improved by change ${r.change}, which is not in idealize.json` });
      else if (!(ch.rows || []).includes(r.id)) out.push({ id, problem: `improved by change ${r.change}, which no longer names this row` });
    }
    if (r.status === 'diverged' && r.seam && places) {
      if (!places.intent.has(r.seam)) out.push({ id, problem: `diverged on seam ${r.seam}, which is not in target.yaml intent` });
      if (!places.seams.has(r.seam)) out.push({ id, problem: `diverged on seam ${r.seam}, which is not in the seams table of seams.md` });
    }
  }

  const soul = readSoul(runDir);
  if (soul) {
    for (const d of soul) {
      if (!rows.some((r) => r.protected && r.soul === d.id)) out.push({ id: d.id, problem: 'soul decision with no protected row' });
    }
    const known = new Set(soul.map((d) => d.id));
    for (const r of rows) {
      if (r.protected && r.soul && !known.has(r.soul)) out.push({ id: r.id, problem: `protected for ${r.soul}, which is not in intent/soul.md` });
    }
  }

  const mdFile = paths(runDir).ledgerMd;
  if (!exists(mdFile)) out.push({ id: null, problem: 'parity-ledger.md is missing: run Y ledger render' });
  else if (fs.readFileSync(mdFile, 'utf8') !== renderLedger(ledger)) {
    out.push({ id: null, problem: 'parity-ledger.md is stale: run Y ledger render' });
  }
  return out;
}

// Scoring is read-only. Show unverified matches as open without changing the
// saved ledger or hiding the original problems from verify.
export function verifiedLedger(runDir, ledger = loadLedger(runDir), problems = verifyLedger(runDir, ledger)) {
  const invalid = new Set(problems.map((p) => p.id));
  const rows = ledger.rows.filter(isMap).map((r) => r.status === 'matched' && invalid.has(r.id) ? { ...r, status: 'built' } : r);
  return { ...ledger, rows };
}

// ---------------------------------------------------------------------------------------------
// Imports. Each returns fresh rows; merge() keeps what a person or a later stage decided.

function requireFile(runDir, file, hint) {
  if (!exists(file)) throw new YoinkError(`no ${rel(runDir, file)}: ${hint}`);
  return readJson(file);
}

function firstViewport(runDir, manifest) {
  try {
    const v = readTarget(runDir).viewports?.[0];
    if (v?.id) return String(v.id);
  } catch {}
  const m = manifest?.viewports?.[0];
  return m ? String(isMap(m) ? m.id : m) : null;
}

function fromManifest(runDir) {
  const manifest = requireFile(runDir, path.join(paths(runDir).screens, 'manifest.json'), 'run Y manifest first');
  const first = firstViewport(runDir, manifest);
  return (manifest.shots || []).map((s) => {
    const isDefault = s.state === 'default';
    const measured = {};
    if (s.width !== undefined && s.width !== null) measured.width = s.width;
    if (s.height !== undefined && s.height !== null) measured.height = s.height;
    return {
      id: kebab(isDefault ? `scr-${s.screen}-${s.viewport}` : `state-${s.screen}-${s.state}-${s.viewport}`),
      kind: isDefault ? 'screen' : 'state',
      title: isDefault ? `${s.screen} screen, ${s.viewport}` : `${s.screen}: ${s.state}, ${s.viewport}`,
      screen: s.screen ?? null,
      priority: isDefault && s.viewport === first ? 'P0' : 'P1',
      source: { evidence: [{ type: 'shot', ref: s.file }], measured, how: 'measured' },
      check: { type: 'pixel', ref: `${s.screen}.${s.state}.${s.viewport}` },
    };
  });
}

function motionEvidenceType(m) {
  if (m.how === 'trace' || /\.trace\.json$/.test(m.file || '')) return 'trace';
  return 'clip';
}

function fromMotion(runDir) {
  const manifest = requireFile(runDir, path.join(paths(runDir).screens, 'manifest.json'), 'run Y manifest first');
  return (manifest.motion || []).map((m) => {
    const measured = {};
    if (m.duration_ms !== undefined) measured.duration_ms = m.duration_ms;
    if (m.easing !== undefined) measured.easing = m.easing;
    const timing = [m.duration_ms !== undefined ? `${m.duration_ms} ms` : null, m.easing].filter(Boolean).join(', ');
    return {
      id: kebab(`motion-${m.name}-${m.viewport}`),
      kind: 'motion',
      title: `${m.name}, ${m.viewport}${timing ? `: ${timing}` : ''}`,
      priority: 'P0',
      source: { evidence: [{ type: motionEvidenceType(m), ref: m.file }], measured, how: 'measured' },
      check: { type: 'timing', ref: `${m.name}.${m.viewport}` },
    };
  });
}

function fromProbes(runDir) {
  const manifest = requireFile(runDir, path.join(paths(runDir).screens, 'manifest.json'), 'run Y manifest first');
  return (manifest.probes || []).map((p) => ({
    id: kebab(`data-${p.name}-${p.viewport}`),
    kind: 'data',
    title: `${p.name}, ${p.viewport}`,
    priority: 'P1',
    source: { evidence: [{ type: 'probe', ref: p.file }], measured: {}, how: 'measured' },
    check: { type: 'probe', ref: `${p.name}.${p.viewport}` },
  }));
}

function fromCopy(runDir) {
  const copy = requireFile(runDir, path.join(paths(runDir).screens, 'copy.json'), 'run Y manifest first');
  return (copy.strings || []).filter((s) => s && s.key).map((s) => {
    const text = String(s.text ?? '');
    const seen = Array.isArray(s.seen_in) && s.seen_in.length ? String(s.seen_in[0]).split('.')[0] : null;
    return {
      id: kebab(`copy-${s.key}`),
      kind: 'copy',
      title: `"${short(text, 60)}"`,
      screen: seen,
      priority: text.length > LONG_COPY ? 'P2' : 'P1',
      source: { evidence: [{ type: 'doc', ref: 'screens/copy.json' }], measured: { text }, how: 'measured' },
      check: { type: 'string', ref: s.key },
    };
  });
}

function tokenEvidence(runDir, token) {
  const ptr = typeof token.evidence === 'string' ? token.evidence : null;
  if (ptr && !refProblem(runDir, ptr)) {
    let type = 'doc';
    if (/digest\.json/.test(ptr)) type = 'digest';
    else if (ptr.startsWith('https://') || token.how === 'read-from-code') type = 'code';
    else if (/\.png(#|$)/.test(ptr)) type = 'shot';
    return { type, ref: ptr };
  }
  return { type: 'digest', ref: 'taste/tokens.json' };
}

function fromTokens(runDir) {
  const tokens = requireFile(runDir, paths(runDir).tokens, 'write taste/tokens.json in stage 3 first');
  const rows = [];
  for (const [group, entries] of Object.entries(tokens)) {
    if (!isMap(entries)) continue;
    for (const [name, token] of Object.entries(entries)) {
      if (!isMap(token) || !('value' in token)) continue;
      rows.push({
        id: kebab(`token-${group}-${name}`),
        kind: 'token',
        title: `${group}.${name}${token.role ? `: ${token.role}` : ''}`,
        priority: 'P1',
        source: { evidence: [tokenEvidence(runDir, token)], measured: { value: token.value }, how: HOWS.includes(token.how) ? token.how : 'measured' },
        check: { type: 'value', ref: `${group}.${name}` },
      });
    }
  }
  return rows;
}

function fromApi(runDir) {
  const data = requireFile(runDir, path.join(paths(runDir).api, 'endpoints.json'), 'run Y api build first');
  const list = Array.isArray(data) ? data : Array.isArray(data?.endpoints) ? data.endpoints : null;
  if (!list) throw new YoinkError(`api/endpoints.json has no endpoints list (keys: ${Object.keys(data || {}).join(', ') || 'none'})`);
  const rows = [];
  for (const e of list) {
    if (!isMap(e)) continue;
    const method = String(e.method ?? 'GET').toUpperCase();
    const p = e.path ?? e.template ?? e.path_template ?? e.route ?? e.url;
    if (!p) continue;
    rows.push({
      id: kebab(`backend-${method}-${p}`),
      kind: 'backend',
      title: `${method} ${p}`,
      priority: 'P1',
      source: { evidence: [{ type: 'net', ref: 'api/endpoints.json' }], measured: {}, how: 'measured' },
      check: { type: 'behavior', ref: `${method} ${p}` },
    });
  }
  return rows;
}

const REA_PATHS = [['obligations'], ['ledger', 'obligations'], ['page', 'obligations'], ['items'], ['ledger', 'items'], ['result', 'obligations']];

function findObligations(obj) {
  if (!isMap(obj)) return null;
  for (const p of REA_PATHS) {
    let v = obj;
    for (const k of p) v = isMap(v) ? v[k] : undefined;
    if (Array.isArray(v)) return v;
  }
  return null;
}

function reaKind(ob) {
  const words = [ob.kind, ob.category, ob.type].filter((x) => typeof x === 'string').join(' ').toLowerCase();
  if (/\bscreen\b/.test(words)) return 'screen';
  if (/\binteraction\b/.test(words)) return 'interaction';
  if (/\bdata\b/.test(words)) return 'data';
  return 'backend';
}

function fromRea(runDir, file, cwd) {
  if (!file) throw new YoinkError('usage: Y ledger import --from rea <evidence.json>', 2);
  const abs = path.resolve(cwd, file);
  // Compare real paths: on macOS /tmp is /private/tmp, and cwd and --run may each use either.
  const real = (p) => {
    try {
      return fs.realpathSync(p);
    } catch {
      return p;
    }
  };
  const relRef = rel(real(runDir), real(abs));
  if (relRef.startsWith('../') || path.isAbsolute(relRef)) {
    throw new YoinkError(`${file} is outside the run: copy it into raw/rea/ first, so the rows can cite it`);
  }
  const data = readJson(abs);
  const nr = isMap(data) ? data.normalized_result ?? data.normalizedResult : null;
  const list = findObligations(nr) ?? findObligations(data);
  if (!list) {
    const keys = isMap(data) ? Object.keys(data) : [];
    const nrKeys = isMap(nr) ? Object.keys(nr).map((k) => `normalized_result.${k}`) : [];
    throw new YoinkError(`no obligations array in ${file}; top-level keys seen: ${[...keys, ...nrKeys].join(', ') || 'none'}`);
  }
  const evidenceId = data.evidence_id ?? data.evidenceId ?? nr?.evidence_id ?? data.id ?? null;
  const rows = [];
  for (const ob of list) {
    if (!isMap(ob)) continue;
    const name = ob.id ?? ob.title ?? ob.description;
    if (!name || !kebab(name)) continue;
    const kind = reaKind(ob);
    const ev = { type: 'rea', ref: relRef };
    if (evidenceId) ev.note = String(evidenceId);
    rows.push({
      id: kebab(`${PREFIX[kind]}rea-${name}`),
      kind,
      title: short(String(ob.title ?? ob.description ?? ob.id), 120),
      priority: PRIORITIES.includes(ob.priority) ? ob.priority : 'P1',
      source: { evidence: [ev], measured: {}, how: 'read-from-code' },
      check: { type: 'behavior', ref: null },
    });
  }
  return rows;
}

function reopen(row, reason) {
  row.status = 'built';
  row.clone.result = null;
  row.clone.evidence = [];
  appendNote(row, reason);
}

function merge(ledger, fresh, source, runDir) {
  const ids = new Set();
  for (const r of fresh) {
    if (ids.has(r.id)) throw new YoinkError(`import --from ${source}: two entries make the id ${r.id}; rename one at the source`);
    ids.add(r.id);
  }
  const byId = new Map(ledger.rows.map((r) => [r.id, r]));
  const counts = { added: 0, refreshed: 0, unchanged: 0, reopened: [] };
  const type = { manifest: 'pixel', motion: 'timing', probes: 'probe', copy: 'string', tokens: 'value' }[source];
  if (type) {
    const sources = comparisonSources(runDir);
    for (const row of ledger.rows) {
      if (row.status !== 'matched' || row.check.type !== type) continue;
      const problem = sourceProblem(sources, row, row.clone.result);
      if (!problem) continue;
      reopen(row, problem);
      counts.reopened.push(row.id);
    }
  }
  for (const r of fresh) {
    const old = byId.get(r.id);
    if (!old) {
      ledger.rows.push(completeRow(r));
      counts.added++;
      continue;
    }
    const source2 = { ...old.source, evidence: r.source.evidence, measured: r.source.measured, how: r.source.how };
    if (isDeepStrictEqual(source2, old.source)) counts.unchanged++;
    else {
      if (source === 'copy' && old.title === `"${short(old.source.measured.text ?? '', 60)}"`) old.title = r.title;
      if (source === 'artifact') {
        old.title = r.title;
        if (old.status === 'matched') {
          reopen(old, 'artifact observation changed');
          old.judge = null;
          counts.reopened.push(old.id);
        }
      }
      old.source = source2;
      counts.refreshed++;
    }
  }
  return counts;
}

function importSoul(runDir, ledger) {
  const decisions = readSoul(runDir);
  if (!decisions) throw new YoinkError('no intent/soul.md: write it in stage 4 first');
  const map = readJson(paths(runDir).intentMap, null);
  const known = new Set(decisions.map((d) => d.id));
  const warnings = [];
  const wanted = [];
  for (const d of decisions) for (const id of d.protect) wanted.push([id, d.id]);
  for (const item of Array.isArray(map?.items) ? map.items : []) {
    if (!isMap(item) || !item.soul) continue;
    if (!known.has(item.soul)) {
      warnings.push(`intent map item ${item.id} names ${item.soul}, which is not in intent/soul.md`);
      continue;
    }
    for (const id of Array.isArray(item.rows) ? item.rows : []) wanted.push([id, item.soul]);
    if (item.kind === 'token' && typeof item.id === 'string' && item.id.startsWith(PREFIX.token)) wanted.push([item.id, item.soul]);
  }
  const byId = new Map(ledger.rows.map((r) => [r.id, r]));
  const counts = { added: 0, refreshed: 0, unchanged: 0 };
  const touched = new Set();
  for (const [id, soulId] of wanted) {
    const row = byId.get(id);
    if (!row) {
      warnings.push(`${soulId} names row ${id}, which is not in the ledger`);
      continue;
    }
    if (row.protected && row.soul && row.soul !== soulId) {
      if (!touched.has(`${id}>${soulId}`)) warnings.push(`${id} already carries ${row.soul}; not moved to ${soulId}`);
      touched.add(`${id}>${soulId}`);
      continue;
    }
    if (row.status === 'improved') {
      warnings.push(`${id} is improved by ${row.change}; a soul row cannot be: take it out of the idealization plan`);
      continue;
    }
    if (row.status === 'diverged' && !row.user_approved) {
      warnings.push(`${id} is diverged on seam ${row.seam} without the user's approval; not protected`);
      continue;
    }
    if (touched.has(id)) continue;
    touched.add(id);
    if (row.protected && row.soul === soulId && row.priority === 'P0') counts.unchanged++;
    else {
      row.protected = true;
      row.soul = soulId;
      row.priority = 'P0';
      counts.refreshed++;
    }
  }
  const missing = decisions.filter((d) => !ledger.rows.some((r) => r.protected && r.soul === d.id)).map((d) => d.id);
  return { counts, warnings, missing };
}

// ---------------------------------------------------------------------------------------------
// Subcommands

const COMMON = { run: 'string', json: 'boolean' };

function addFromFlags(flags) {
  const missing = ['kind', 'id', 'title', 'how'].filter((f) => !flags[f]);
  if (!flags.evidence.length) missing.push('evidence');
  if (missing.length) throw new YoinkError(`ledger add: missing ${missing.map((f) => `--${f}`).join(', ')}`, 2);
  const row = {
    id: flags.id,
    kind: flags.kind,
    title: flags.title,
    screen: flags.screen ?? null,
    priority: flags.priority ?? 'P1',
    source: { evidence: flags.evidence.map(parseEvidence), measured: parseMeasured(flags.measured), how: flags.how },
  };
  if (flags.check) row.check = parseCheck(flags.check);
  if (flags.note) row.notes = `${today()} ${flags.note}`;
  return [row];
}

function readJsonInput(spec, cwd) {
  let text;
  try {
    text = spec === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(path.resolve(cwd, spec), 'utf8');
  } catch (err) {
    throw new YoinkError(`cannot read ${spec}: ${err.code || err.message}`, 2);
  }
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new YoinkError(`bad JSON in ${spec}: ${err.message}`, 2);
  }
}

async function cmdAdd(ctx, argv) {
  const { flags, positionals } = parseArgs(argv, {
    flags: {
      ...COMMON, kind: 'string', id: 'string', title: 'string', screen: 'string', priority: 'string',
      evidence: 'list', measured: 'list', how: 'string', check: 'string', note: 'string', 'from-json': 'string',
    },
  });
  if (positionals.length) throw new YoinkError(`ledger add: unexpected argument "${positionals[0]}"`, 2);
  const runDir = findRun(flags.run, ctx.cwd);
  let inputs;
  if (flags['from-json'] !== undefined) {
    const data = readJsonInput(flags['from-json'], ctx.cwd);
    inputs = Array.isArray(data) ? data : Array.isArray(data?.rows) ? data.rows : null;
    if (!inputs) throw new YoinkError('--from-json needs an array of rows', 2);
  } else inputs = addFromFlags(flags);

  const ledger = loadLedger(runDir);
  const ids = new Set(ledger.rows.map((r) => r.id));
  const soul = readSoul(runDir);
  const soulIds = new Set((soul || []).map((d) => d.id));
  const problems = [];
  const rows = [];
  inputs.forEach((input, i) => {
    const label = isMap(input) && input.id ? input.id : `row ${i + 1}`;
    if (!isMap(input)) {
      problems.push(`${label}: not an object`);
      return;
    }
    let row;
    try {
      row = completeRow(input);
    } catch (err) {
      problems.push(`${label}: ${err.message}`);
      return;
    }
    const p = rowProblems(row);
    if (ids.has(row.id)) p.push('duplicate id: already in the ledger or earlier in this input');
    if (!['not-started', 'built'].includes(row.status)) {
      p.push(`status ${row.status} cannot be added: add it as not-started or built, then use Y ledger set or sync`);
    }
    for (const k of ['judge', 'seam', 'change', 'user_approved']) if (row[k] !== null && row[k] !== undefined) p.push(`${k} is set by Y ledger set, not by add`);
    if (row.clone.result !== null) p.push('clone.result is set by Y ledger sync, not by add');
    if (row.protected && !soulIds.has(row.soul)) p.push(`protected for ${row.soul}, which is not a decision in intent/soul.md`);
    p.push(...evidenceFileProblems(runDir, row.source.evidence, 'source evidence'));
    p.push(...evidenceFileProblems(runDir, row.clone.evidence, 'clone evidence'));
    for (const x of p) problems.push(`${label}: ${x}`);
    if (row.id) ids.add(row.id);
    rows.push(row);
  });
  if (problems.length) throw new YoinkError(`ledger add refused, nothing written:\n  ${problems.join('\n  ')}`);
  ledger.rows.push(...rows);
  saveLedger(runDir, ledger);
  emit(ctx, `added ${rows.length} row${rows.length === 1 ? '' : 's'}: ${rows.map((r) => r.id).join(', ')}`, { added: rows.map((r) => r.id) });
  return 0;
}

const IMPORTS = {
  manifest: fromManifest, motion: fromMotion, probes: fromProbes, copy: fromCopy, tokens: fromTokens, api: fromApi,
};

async function cmdImport(ctx, argv) {
  const { flags, positionals } = parseArgs(argv, { flags: { ...COMMON, from: 'string' } });
  const source = flags.from;
  const valid = [...Object.keys(IMPORTS), 'soul', 'rea', 'artifact'];
  if (!valid.includes(source)) throw new YoinkError(`ledger import --from must be one of ${valid.join(', ')}`, 2);
  if (positionals.length > (['rea', 'artifact'].includes(source) ? 1 : 0)) throw new YoinkError(`ledger import: unexpected argument "${positionals.at(-1)}"`, 2);
  const runDir = findRun(flags.run, ctx.cwd);
  const ledger = loadLedger(runDir);

  if (source === 'soul') {
    const { counts, warnings, missing } = importSoul(runDir, ledger);
    saveLedger(runDir, ledger);
    const lines = [`soul: ${counts.refreshed} rows newly protected, ${counts.unchanged} already protected`];
    for (const w of warnings) lines.push(`warning: ${w}`);
    for (const m of missing) lines.push(`error: ${m} has no protected row: add one, then Y ledger protect <id> --soul ${m}`);
    emit(ctx, lines, { source, ...counts, warnings, missing });
    return missing.length ? 1 : 0;
  }

  const fresh = source === 'rea' ? fromRea(runDir, positionals[0], ctx.cwd)
    : source === 'artifact' ? artifactObligations(runDir, positionals[0]) : IMPORTS[source](runDir);
  const counts = merge(ledger, fresh, source, runDir);
  saveLedger(runDir, ledger);
  const missingFiles = [];
  for (const r of fresh) {
    for (const e of r.source.evidence) if (refProblem(runDir, e.ref)) missingFiles.push(`${r.id}: ${refProblem(runDir, e.ref)}`);
  }
  const lines = [`${source}: ${counts.added} added, ${counts.refreshed} refreshed, ${counts.unchanged} left alone`];
  for (const id of counts.reopened) lines.push(`  ${id}: source changed or missing, match reopened`);
  for (const m of missingFiles) lines.push(`warning: ${m}`);
  emit(ctx, lines, { source, ...counts, missing_evidence: missingFiles });
  return 0;
}

function splitSides(row, given) {
  const srcRefs = new Set(row.source.evidence.map((e) => e.ref));
  const source = [];
  const clone = [];
  for (const e of given) {
    if (srcRefs.has(e.ref)) continue;
    if (e.ref.startsWith('screens/')) source.push(e);
    else clone.push(e);
  }
  return { source, clone };
}

function addUnique(list, items) {
  const refs = new Set(list.map((e) => `${e.type}:${e.ref}`));
  for (const e of items) if (!refs.has(`${e.type}:${e.ref}`)) list.push(e);
}

async function cmdSet(ctx, argv) {
  const { flags, positionals } = parseArgs(argv, {
    flags: {
      ...COMMON, status: 'string', evidence: 'list', judge: 'string', change: 'string', seam: 'string',
      'user-approved': 'string', note: 'string',
    },
  });
  if (positionals.length !== 1) throw new YoinkError('usage: Y ledger set <id> --status S [...]', 2);
  const status = flags.status;
  if (status === undefined && !flags.note) throw new YoinkError('ledger set: give --status (or --note alone)', 2);
  if (status !== undefined && !STATUSES.includes(status)) throw new YoinkError(`--status must be one of ${STATUSES.join(', ')}`, 2);
  const misplaced = [
    ['judge', 'matched'], ['change', 'improved'], ['seam', 'diverged'], ['user-approved', 'diverged'],
  ].filter(([f, s]) => flags[f] !== undefined && status !== s);
  if (misplaced.length) {
    throw new YoinkError(misplaced.map(([f, s]) => `--${f} only goes with --status ${s}`).join('; '), 2);
  }
  if (flags.evidence.length && (status === undefined || status === 'not-started')) {
    throw new YoinkError('--evidence needs --status built, matched, improved or diverged', 2);
  }

  const runDir = findRun(flags.run, ctx.cwd);
  const target = readTarget(runDir);
  const ledger = loadLedger(runDir);
  const row = findRow(ledger, positionals[0]);
  const id = row.id;
  const from = row.status;
  const given = flags.evidence.map(parseEvidence);
  const bad = [...evidenceShapeProblems(given, '--evidence'), ...evidenceFileProblems(runDir, given, '--evidence')];
  if (bad.length) throw new YoinkError(`${id}: ${bad.join('; ')}`);

  if (status === 'matched') {
    if (isMachine(row)) {
      throw new YoinkError(`${id} has a ${row.check.type} check: it is matched only by a passing compare result. Run Y compare, then Y ledger sync`);
    }
    const sides = splitSides(row, given);
    const p = evidenceFileProblems(runDir, row.source.evidence, 'source evidence');
    if (!row.source.evidence.length) p.push('the row has no source evidence');
    if (!hasLocalFile(sides.clone)) p.push('give at least one --evidence from the clone (a local shot, trace, clip or probe file)');
    const problem = judgeProblem(flags.judge, target.clone.built_by);
    if (problem) p.push(problem);
    if (p.length) throw new YoinkError(`${id} cannot be matched: ${p.join('; ')}`);
    addUnique(row.source.evidence, sides.source);
    addUnique(row.clone.evidence, sides.clone);
    row.judge = { model: flags.judge, at: nowIso() };
  } else if (status === 'improved') {
    if (!flags.change) throw new YoinkError(`${id}: improved needs --change <id>, a change in idealize.json that names this row`);
    if (row.protected) throw new YoinkError(`${id} is protected (${row.soul}): the idealization plan can never change it`);
    const changes = readIdealize(runDir);
    if (!changes) throw new YoinkError(`${id}: no idealize.json with a changes list`);
    const ch = changes.find((c) => c.id === flags.change);
    if (!ch) throw new YoinkError(`${id}: change ${flags.change} is not in idealize.json`);
    if (!(ch.rows || []).includes(id)) throw new YoinkError(`${id}: change ${flags.change} does not name this row in its rows`);
    row.change = flags.change;
  } else if (status === 'diverged') {
    if (!flags.seam) throw new YoinkError(`${id}: diverged needs --seam <id>, a seam in target.yaml intent and in seams.md`);
    const places = seamPlaces(runDir, target);
    const p = [];
    if (!places.intent.has(flags.seam)) p.push(`seam ${flags.seam} is not in target.yaml intent`);
    if (!places.seams.has(flags.seam)) p.push(`seam ${flags.seam} is not in the seams table of seams.md${places.seamsFile ? '' : ' (there is no seams.md)'}`);
    if (p.length) throw new YoinkError(`${id}: ${p.join('; ')}`);
    if (row.protected && !flags['user-approved']) {
      throw new YoinkError(`${id} is protected (${row.soul}): diverging it needs --user-approved "<the user's own words>"`);
    }
    row.seam = flags.seam;
    if (flags['user-approved']) {
      row.user_approved = flags['user-approved'];
      appendNote(row, `user approved diverging on seam ${flags.seam}: "${flags['user-approved']}"`);
    }
  }

  if (status !== undefined) {
    if (status !== 'matched') {
      if (given.length) addUnique(row.clone.evidence, splitSides(row, given).clone);
      row.judge = null;
    }
    if (status !== 'improved') row.change = null;
    if (status !== 'diverged') row.seam = null;
    row.status = status;
  }
  if (flags.note) appendNote(row, flags.note);
  saveLedger(runDir, ledger);
  emit(ctx, status === undefined ? `${id}: note added` : `${id}: ${from} -> ${status}`, { id, from, to: row.status, row });
  return 0;
}

async function cmdProtect(ctx, argv) {
  const { flags, positionals } = parseArgs(argv, { flags: { ...COMMON, soul: 'string' } });
  if (positionals.length !== 1 || !flags.soul) throw new YoinkError('usage: Y ledger protect <id> --soul <soul id>', 2);
  const runDir = findRun(flags.run, ctx.cwd);
  const soul = readSoul(runDir);
  if (!soul) throw new YoinkError('no intent/soul.md: write it in stage 4 first');
  if (!soul.some((d) => d.id === flags.soul)) {
    throw new YoinkError(`${flags.soul} is not a decision in intent/soul.md (known: ${soul.map((d) => d.id).join(', ') || 'none'})`);
  }
  const ledger = loadLedger(runDir);
  const row = findRow(ledger, positionals[0]);
  if (row.status === 'improved') throw new YoinkError(`${row.id} is improved by ${row.change}: take it out of the idealization plan before protecting it`);
  if (row.status === 'diverged' && !row.user_approved) throw new YoinkError(`${row.id} is diverged on seam ${row.seam} without the user's approval`);
  row.protected = true;
  row.soul = flags.soul;
  row.priority = 'P0';
  saveLedger(runDir, ledger);
  emit(ctx, `${row.id}: protected for ${flags.soul}`, { id: row.id, soul: flags.soul });
  return 0;
}

function cloneEvidenceFor(runDir, n, row, result) {
  const reportRef = { type: 'doc', ref: `parity/round-${n}/report.json#${row.check.ref}` };
  const ok = (e) => e && !refProblem(runDir, e.ref);
  const clone = readJson(path.join(paths(runDir).cloneScreens, 'manifest.json'), null);
  let e = null;
  if (row.check.type === 'pixel') {
    e = { type: 'shot', ref: typeof result.side === 'string' ? result.side : `parity/round-${n}/${row.check.ref}.side.png` };
  } else if (row.check.type === 'timing') {
    const m = (clone?.motion || []).find((x) => x.id === row.check.ref);
    const file = typeof result.clone === 'string' ? result.clone : m?.file;
    if (file) e = { type: m ? motionEvidenceType(m) : /\.trace\.json$/.test(file) ? 'trace' : 'clip', ref: file };
  } else if (row.check.type === 'probe') {
    const m = (clone?.probes || []).find((x) => x.id === row.check.ref);
    const file = typeof result.clone === 'string' ? result.clone : m?.file;
    if (file) e = { type: 'probe', ref: file };
  }
  return ok(e) ? [e] : [reportRef];
}

async function cmdSync(ctx, argv) {
  const { flags, positionals } = parseArgs(argv, { flags: { ...COMMON, round: 'number', 'allow-loosened': 'boolean' } });
  if (positionals.length) throw new YoinkError(`ledger sync: unexpected argument "${positionals[0]}"`, 2);
  const runDir = findRun(flags.run, ctx.cwd);
  const n = flags.round ?? latestRound(runDir);
  if (n === null || n === undefined) throw new YoinkError('no parity/round-N/report.json: run Y compare first');
  const report = readReport(runDir, n);
  const loosened = report.thresholds?.loosened === true || report.loosened === true;
  if (loosened && !flags['allow-loosened']) {
    throw new YoinkError(`round ${n} was compared with loosened thresholds: refusing. Re-run Y compare at the defaults, or pass --allow-loosened (it is noted on every row)`);
  }
  const missingClone = new Set((report.missing?.clone || []).map((m) => (isMap(m) ? m.id : m)));
  const ledger = loadLedger(runDir);
  const moved = [];
  const sources = comparisonSources(runDir);
  const stale = [];
  let touched = 0;
  for (const row of ledger.rows) {
    if (!isMachine(row) || row.status === 'improved' || row.status === 'diverged') continue;
    const from = row.status;
    const res = resultFor(report, row);
    const problem = (res?.pass === true || (!res && from === 'matched')) && sourceProblem(sources, row, res ?? row.clone.result);
    if (problem) {
      stale.push(`${row.id}: ${problem}`);
      if (from === 'matched' && (!res || sourceProblem(sources, row, row.clone.result))) reopen(row, problem);
    } else if (res) {
      touched++;
      row.clone.evidence = cloneEvidenceFor(runDir, n, row, res);
      row.clone.result = res;
      if (res.pass === true) row.status = 'matched';
      else {
        row.status = 'built';
        if (from === 'matched') appendNote(row, `regressed in round ${n}`);
      }
      if (loosened) appendNote(row, `round ${n} was compared with loosened thresholds`);
    } else if (missingClone.has(row.check.ref)) {
      touched++;
      row.status = 'not-started';
      if (from === 'matched' || from === 'built') appendNote(row, `missing from the clone in round ${n}`);
    }
    if (row.status !== from) moved.push({ id: row.id, from, to: row.status });
  }
  saveLedger(runDir, ledger);
  const lines = [`round ${n}: ${touched} rows checked, ${moved.length} moved`];
  for (const m of moved) lines.push(`  ${m.id}: ${m.from} -> ${m.to}`);
  for (const warning of stale) lines.push(`  skipped ${warning}`);
  emit(ctx, lines, { round: n, checked: touched, moved, loosened, stale });
  return 0;
}

const NUMBER_KEYS = ['rows', 'matched', 'built', 'not_started', 'improved', 'diverged', 'parity', 'parity_hard', 'done',
  'changed', 'improved_share', 'protected'];

function historyLine(score) {
  const line = { round: score.round, at: score.at };
  for (const k of NUMBER_KEYS) line[k] = score[k];
  return line;
}

const withoutAt = (o) => JSON.stringify({ ...o, at: undefined });

async function cmdScore(ctx, argv) {
  const { flags, positionals } = parseArgs(argv, { flags: COMMON });
  if (positionals.length) throw new YoinkError(`ledger score: unexpected argument "${positionals[0]}"`, 2);
  const runDir = findRun(flags.run, ctx.cwd);
  const ledger = verifiedLedger(runDir);
  const p = paths(runDir);
  const scoreFile = path.join(p.parity, 'score.json');
  const historyFile = path.join(p.parity, 'history.jsonl');
  let score = { round: latestRound(runDir), at: nowIso(), ...scoreLedger(ledger) };
  // Keep the old time when nothing changed, so a repeat run leaves score.json byte-identical.
  const old = readJson(scoreFile, null);
  if (old && withoutAt(old) === withoutAt(score)) score = { ...score, at: old.at };
  const written = writeJson(scoreFile, score);
  const last = readJsonl(historyFile).at(-1);
  const line = historyLine(score);
  const appended = !last || withoutAt(last) !== withoutAt(line);
  if (appended) appendJsonl(historyFile, line);

  let budget = null;
  try {
    budget = readTarget(runDir).idealize.max_changed_share;
  } catch {}
  const unchanged = score.rows - score.improved - score.diverged;
  const hardRows = ledger.rows.filter((r) => HARD_CHECKS.includes(r.check?.type));
  const hard = tally(hardRows);
  const fmt = (o) => Object.entries(o).map(([k, v]) => `${k} ${v.matched}/${v.rows} ${pct(v.parity)}`).join(', ');
  const lines = [
    `parity ${pct(score.parity)}: ${score.matched} of ${unchanged} unchanged rows matched (${score.rows} rows; ${score.improved} improved, ${score.diverged} diverged)`,
    `hard rows ${pct(score.parity_hard)}: ${hard.matched} of ${hard.rows - hard.improved - hard.diverged}`,
    `done ${pct(score.done)}; changed ${pct(score.changed)}; improved ${pct(score.improved_share)}${budget !== null ? ` (budget ${pct(budget)})` : ''}`,
    `protected: ${score.protected.matched} of ${score.protected.rows} matched, ${score.protected.changed} changed`,
  ];
  const gap = essentialGap(ledger.rows);
  if (gap) lines.unshift(`Incomplete — ${gap}`);
  if (Object.keys(score.by_kind).length) lines.push(`by kind: ${fmt(score.by_kind)}`);
  if (Object.keys(score.by_priority).length) lines.push(`by priority: ${fmt(score.by_priority)}`);
  if (score.top_misses.length) {
    lines.push('top misses:');
    const w = Math.max(...score.top_misses.map((m) => m.id.length));
    for (const m of score.top_misses) {
      lines.push(`  ${m.priority}  ${(m.protected ? 'protected' : '').padEnd(9)}  ${m.status.padEnd(11)}  ${m.id.padEnd(w)}  ${m.title}`);
    }
  }
  lines.push(`${written.changed ? 'wrote' : 'unchanged:'} ${rel(runDir, scoreFile)}${appended ? `, appended ${rel(runDir, historyFile)}` : ''}`);
  emit(ctx, lines, { ...score, essential_gap: gap, history_appended: appended });
  return 0;
}

async function cmdRender(ctx, argv) {
  const { flags, positionals } = parseArgs(argv, { flags: COMMON });
  if (positionals.length) throw new YoinkError(`ledger render: unexpected argument "${positionals[0]}"`, 2);
  const runDir = findRun(flags.run, ctx.cwd);
  const ledger = loadLedger(runDir);
  const file = paths(runDir).ledgerMd;
  const r = writeText(file, renderLedger(ledger));
  emit(ctx, `${r.changed ? 'wrote' : 'unchanged:'} ${rel(runDir, file)} (${ledger.rows.length} rows)`, { file: rel(runDir, file), changed: r.changed, rows: ledger.rows.length });
  return 0;
}

async function cmdVerify(ctx, argv) {
  const { flags, positionals } = parseArgs(argv, { flags: COMMON });
  if (positionals.length) throw new YoinkError(`ledger verify: unexpected argument "${positionals[0]}"`, 2);
  const runDir = findRun(flags.run, ctx.cwd);
  const ledger = loadLedger(runDir);
  const problems = verifyLedger(runDir, ledger);
  if (ctx.json) emit(ctx, null, { ok: problems.length === 0, problems });
  else if (problems.length) {
    process.stdout.write(problems.map((p) => `${p.id ?? '(ledger)'}: ${p.problem}`).join('\n') + '\n');
  } else emit(ctx, `ledger verifies: ${ledger.rows.length} rows`);
  return problems.length ? 1 : 0;
}

async function cmdList(ctx, argv) {
  const { flags, positionals } = parseArgs(argv, {
    flags: { ...COMMON, status: 'string', kind: 'string', priority: 'string', protected: 'boolean' },
  });
  if (positionals.length) throw new YoinkError(`ledger list: unexpected argument "${positionals[0]}"`, 2);
  if (flags.status && !STATUSES.includes(flags.status)) throw new YoinkError(`--status must be one of ${STATUSES.join(', ')}`, 2);
  if (flags.kind && !KINDS.includes(flags.kind)) throw new YoinkError(`--kind must be one of ${KINDS.join(', ')}`, 2);
  if (flags.priority && !PRIORITIES.includes(flags.priority)) throw new YoinkError(`--priority must be one of ${PRIORITIES.join(', ')}`, 2);
  const runDir = findRun(flags.run, ctx.cwd);
  const rows = sortRows(loadLedger(runDir).rows).filter((r) => (!flags.status || r.status === flags.status)
    && (!flags.kind || r.kind === flags.kind)
    && (!flags.priority || r.priority === flags.priority)
    && (!flags.protected || r.protected));
  if (ctx.json) {
    emit(ctx, null, rows);
    return 0;
  }
  if (!rows.length) {
    emit(ctx, 'no rows');
    return 0;
  }
  const w = Math.max(...rows.map((r) => r.id.length));
  const lines = rows.map((r) => `${r.id.padEnd(w)}  ${r.priority}  ${r.status.padEnd(11)}  ${(r.check?.type ?? '').padEnd(8)}  ${r.protected ? `[${r.soul}] ` : ''}${r.title}`);
  lines.push(`${rows.length} row${rows.length === 1 ? '' : 's'}`);
  emit(ctx, lines);
  return 0;
}

const SUBCOMMANDS = {
  add: cmdAdd, import: cmdImport, set: cmdSet, protect: cmdProtect, sync: cmdSync, score: cmdScore,
  render: cmdRender, verify: cmdVerify, list: cmdList,
};

export default async function run(ctx) {
  const [sub, ...argv] = ctx.argv;
  const fn = SUBCOMMANDS[sub];
  if (!fn) {
    throw new YoinkError(`${sub ? `unknown ledger subcommand "${sub}"` : 'missing subcommand'}: one of ${Object.keys(SUBCOMMANDS).join(', ')}`, 2);
  }
  return fn(ctx, argv);
}

