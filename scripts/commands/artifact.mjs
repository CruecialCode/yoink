import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { project, neighbors, audit, bundlePath } from '../lib/artifact-graph.mjs';
import { prove, validatePins } from '../lib/artifact-proof.mjs';
import { parseArgs } from '../lib/args.mjs';
import { YoinkError } from '../lib/errors.mjs';
import { writeJson } from '../lib/fsx.mjs';
import { emit } from '../lib/out.mjs';
import { findRun, loadTarget, skillDir } from '../lib/run.mjs';
import { gate } from '../lib/safety.mjs';
import { findSecrets, isForbiddenFile } from '../lib/secrets.mjs';

export const usage = `Y artifact scan PATH [--max-files N] [--max-mib N] [--assets-like TEXT] [--account ID]
Y artifact view ID [--find TEXT] [--kind file|member|bundle|index|asset] [--signature TYPE]
Y artifact refs ID ROW [--find TEXT]
Y artifact path ID FROM_ROW TO_ROW
Y artifact audit ID [--find TEXT] [--issues]
Y artifact diff LEFT RIGHT [--find TEXT]
Y artifact link ID PLAN.json
Y artifact check ID [PATH] [--account ID]
Pass --run D and --json after the subcommand. Page view, refs, path, audit and diff with --limit N --offset N.
Scan a local package without launching it. Link package rows to two contrasting observations
and optional analyzer records. See references/artifacts.md. Scan uses Python 3.9+.`;

const base = 'raw/artifacts/';
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const ref = (id) => base + id + '.json';
const links = (id) => base + id + '.links.json';
const fail = (message, status = 2) => {
  throw new YoinkError(message, status);
};
const integer = (n, lo, hi) => Number.isSafeInteger(n) && n >= lo && n <= hi;
const mib = 1024 * 1024;

// Refuse both symlinked parents and a symlinked leaf. Paths in evidence
// files are untrusted and can name only regular files in this private run.
function local(dir, name, writable = false) {
  if (
    typeof name !== 'string' ||
    name.length > 700 ||
    /[\\:\0-\x1f]/.test(name) ||
    name.split('/').some((p) => ['', '.', '..'].includes(p) || isForbiddenFile(p)) ||
    findSecrets(name).length
  )
    fail('expected a safe, relative evidence file inside the run');
  let p = dir;
  const file = path.join(dir, name);
  for (const part of name.split('/')) {
    p = path.join(p, part);
    const st = fs.lstatSync(p, { throwIfNoEntry: false });
    if (!st && writable) break;
    if (p === file ? !st?.isFile() : !st?.isDirectory()) fail('missing or unsafe evidence file inside the run', 1);
  }
  return file;
}

function read(dir, name, max = 1) {
  const file = local(dir, name);
  if (fs.statSync(file).size > max * mib) fail('evidence exceeds the JSON read budget', 1);
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    fail('invalid JSON in artifact evidence', 1);
  }
}

function save(dir, name, value) {
  const out = local(dir, name, true);
  // Versioned writes relocate an earlier receipt into .history/<date>/.
  // Check both levels before a prior receipt can leave the private run.
  if (fs.existsSync(out)) {
    const history = path.join(path.dirname(out), '.history');
    const st = fs.lstatSync(history, { throwIfNoEntry: false });
    if (st && (!st.isDirectory() || fs.readdirSync(history, { withFileTypes: true }).some((d) => d.isSymbolicLink())))
      fail('unsafe evidence history', 1);
  }
  writeJson(out, value);
}

function validId(id) {
  if (!/^pkg-[0-9a-f]{24}$/.test(id)) fail('use the pkg- ID returned by artifact scan');
}

function load(dir, id) {
  validId(id);
  const data = read(dir, ref(id), 128);
  if (data?.schema !== 1 || id !== 'pkg-' + digest(data).slice(0, 24))
    fail('inventory changed. Scan the original again', 1);
  return data;
}

function scan(dir, source, account, policy) {
  if (!integer(policy.max_files, 1, 100000) || !integer(policy.max_mib, 1, 8192))
    fail('use --max-files 1–100000 and --max-mib 1–8192');
  if (
    policy.assets_like !== undefined &&
    (typeof policy.assets_like !== 'string' ||
      !policy.assets_like.trim() ||
      policy.assets_like.length > 256 ||
      /[\x00-\x1f:]/.test(policy.assets_like) ||
      findSecrets(policy.assets_like).length)
  )
    fail('use a short, non-sensitive asset search term');
  local(dir, 'actions.jsonl', true);
  const entry = gate(dir, loadTarget(dir), {
    stage: 5,
    account,
    instrument: 'yoink-artifact',
    class: 'read',
    action: 'inventory',
    label: 'Inspect local package structure and metadata',
  });
  if (entry.decision !== 'allowed') fail('blocked: ' + entry.reason, 1);
  // A fresh inventory must not include its own outputs or the run's private files.
  let real;
  try {
    real = fs.realpathSync(source);
  } catch {
    fail('cannot access the supplied package');
  }
  if (dir === real || dir.startsWith(real + path.sep) || real === path.parse(real).root)
    fail('put the run outside the distribution being studied');
  const r = spawnSync(
    'python3',
    [
      '-I',
      path.join(skillDir(), 'scripts/lib/artifact.py'),
      source,
      String(policy.max_files),
      String(policy.max_mib),
      policy.assets_like || '',
    ],
    { encoding: 'utf8', maxBuffer: 96 * mib, timeout: 120000 }
  );
  if (r.status !== 0 || r.error)
    fail(
      'cannot inventory this package (' +
        (r.error?.code || 'unreadable, linked or changing input') +
        '). Use a stable regular file or directory and Python 3.9+.'
    );
  const data = JSON.parse(r.stdout);
  // Filter only data-bearing fields. Never include a root path, file contents,
  // parser diagnostics or captured metadata outside the structural allowlist.
  const names = new Set();
  for (const row of data.rows) {
    names.add(row.path);
    for (const k of row.dependencies || []) names.add(k);
    for (const v of Object.values(row.identity || {})) names.add(v);
  }
  const excluded = new Set([...names].filter((name) => findSecrets(name).length));
  if (excluded.size) {
    data.omissions.sensitive_labels = excluded.size;
    const counts = data.coverage;
    counts.source_complete = false;
    const remap = new Map();
    const kept = [];
    for (const row of data.rows) {
      counts.dependencies -= row.dependencies?.length || 0;
      if (excluded.has(row.path) || (row.owner && !remap.has(row.owner))) {
        counts[row.kind === 'index' ? 'indexes' : row.kind + 's']--;
        if (row.sha256) counts.bytes_hashed -= row.size;
        continue;
      }
      if (row.identity)
        for (const [key, value] of Object.entries(row.identity)) {
          if (excluded.has(value)) delete row.identity[key];
        }
      if (row.dependencies) {
        const retained = row.dependencies.filter((x) => !excluded.has(x));
        if (retained.length !== row.dependencies.length) row.incomplete_dependencies = true;
        row.dependencies = retained;
        counts.dependencies += row.dependencies.length;
      }
      if (row.owner) row.owner = remap.get(row.owner);
      remap.set(row.row, kept.length + 1);
      row.row = kept.length + 1;
      kept.push(row);
    }
    data.rows = kept;
  }
  return { data, id: 'pkg-' + digest(data).slice(0, 24) };
}

function brief({ id, data }) {
  const { coverage, omissions, policy } = data;
  return { id, ref: ref(id), policy, coverage, omissions };
}

// Compare occurrences, even in a ZIP with duplicate names. An unchanged
// declaration never proves identical bytes in the referred-to resource.
function occurrences(rows) {
  const output = new Map();
  const seen = new Map();
  for (const item of rows) {
    const { row, owner, ordinal, ...metadata } = item;
    const origin = owner ? rows[owner - 1].path : '';
    const key = JSON.stringify([origin, item.kind, item.path]);
    const n = seen.get(key) || 0;
    seen.set(key, n + 1);
    output.set(key + n, { row, metadata, origin, n });
  }
  return output;
}

function compare(left, right) {
  const a = occurrences(left.rows),
    b = occurrences(right.rows);
  const changes = [],
    counts = {};
  for (const key of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(key),
      y = b.get(key);
    const { metadata, origin, n } = x || y;
    const { kind, path } = metadata;
    let change;
    if (!x) change = left.coverage.source_complete ? 'added' : 'only-right';
    else if (!y) change = right.coverage.source_complete ? 'removed' : 'only-left';
    else if (kind !== 'file')
      change = digest(x.metadata) === digest(y.metadata) ? 'same-declaration' : 'declaration-changed';
    else if (x.metadata.size !== y.metadata.size) change = 'changed';
    else if (!x.metadata.sha256 || !y.metadata.sha256) change = 'unknown';
    else change = x.metadata.sha256 === y.metadata.sha256 ? 'same-bytes' : 'changed';
    counts[change] = (counts[change] || 0) + 1;
    if (!change.startsWith('same-'))
      changes.push({ change, kind, path, origin, occurrence: n, left: x?.row, right: y?.row });
  }
  return { counts, changes };
}

function page(items, flags) {
  const { limit = 20, offset = 0, find = '', kind, signature } = flags;
  if (!integer(limit, 1, 200) || !integer(offset, 0, 1000000))
    fail('use --limit 1–200 and a non-negative --offset up to 1000000');
  if (kind && !['file', 'member', 'bundle', 'index', 'asset'].includes(kind)) fail('unknown artifact kind');
  const query = find.toLowerCase();
  const filtered = items.filter(
    (r) =>
      (!kind || r.kind === kind) && (!signature || r.signature === signature) && r.path.toLowerCase().includes(query)
  );
  const rows = filtered.slice(offset, offset + limit);
  return {
    total: filtered.length,
    offset,
    next_offset: offset + limit < filtered.length ? offset + limit : null,
    rows,
  };
}

function loadReceipt(dir, id) {
  const name = links(id);
  if (!fs.lstatSync(local(dir, name, true), { throwIfNoEntry: false })) return null;
  const { proof, ...record } = read(dir, name, 2);
  if (record.inventory !== id || proof !== digest(record)) fail('artifact receipt changed', 1);
  return record;
}

async function link(dir, id, data, plan) {
  if (!plan.startsWith('raw/') || plan.startsWith(base)) fail('put the private plan in raw/ outside raw/artifacts/');
  const input = read(dir, plan);
  const result = await prove(
    input,
    id,
    data,
    (name) => local(dir, name),
    (name, max) => read(dir, name, max)
  );
  const receipt = { inventory: id, plan, source: digest(input), ...result };
  const proof = digest(receipt);
  if (Buffer.byteLength(JSON.stringify(receipt, null, 2)) > 2 * mib - 512) fail('split the plan into smaller cases');
  save(dir, links(id), { ...receipt, proof });
  return check(dir, id, data);
}

function check(dir, id, data, record = loadReceipt(dir, id)) {
  const report = { ...brief({ id, data }), paired: 0, open: 0, issues: [] };
  if (!record) return report;
  report.ref = links(id);
  report.proof = digest(record);
  report.issues = validatePins(record, (name) => local(dir, name));
  if (record.source !== digest(read(dir, record.plan))) report.issues.push('plan changed since pairing');
  report.citations = [];
  for (const q of record.questions) {
    report[q.status]++;
    if (q.status === 'paired') report.citations.push({ id: q.id, ref: links(id) + '#' + q.id + '.' + digest(q) });
  }
  return report;
}

// A parity obligation needs an explicit, observable expectation. Catalog
// entries alone (or an open investigation) never become a passing result.
export function verifiedArtifact(dir, id) {
  const data = load(dir, id);
  const record = loadReceipt(dir, id);
  const report = check(dir, id, data, record);
  if (report.issues.length) fail(report.issues.join(', '), 1);
  return { report, questions: record?.questions || [] };
}

export function artifactObligations(dir, id) {
  const { report, questions } = verifiedArtifact(dir, id);
  const rows = [];
  for (const q of questions.filter((q) => q.status === 'paired' && q.expect)) {
    const source = report.citations.find((c) => c.id === q.id);
    rows.push({
      id: 'int-artifact-' + q.id,
      kind: 'interaction',
      title: q.expect,
      source: {
        evidence: [{ type: 'digest', ref: source.ref }],
        measured: { cases: q.observations.length },
        how: q.observations.every((o) => o.kind === 'probe') ? 'measured' : 'by-eye',
      },
      check: { type: 'behavior', ref: null },
    });
  }
  if (!rows.length) fail('give a paired question an explicit expect value before importing', 1);
  return rows;
}

export function artifactProblem(dir, reference, cache) {
  if (typeof reference !== 'string' || !reference.startsWith(base)) return null;
  const m = reference.match(/^raw\/artifacts\/(pkg-[0-9a-f]{24})(\.links)?\.json(?:#(.+))?$/);
  if (!m) return 'malformed artifact reference';
  const [, id, linked, fragment] = m;
  if (!cache.has(id)) {
    try {
      cache.set(id, verifiedArtifact(dir, id).report);
    } catch (err) {
      cache.set(id, { error: err.message });
    }
  }
  const report = cache.get(id);
  if (report.error) return report.error;
  if (linked && !report.citations?.some((c) => c.ref === reference)) return 'stale or missing paired artifact citation';
  if (!linked && fragment) return 'cite a whole inventory or one paired question';
  return null;
}

export default async function run(ctx) {
  const [action, ...rest] = ctx.argv;
  const paging = { find: 'string', kind: 'string', offset: 'number', limit: 'number' };
  const actions = {
    scan: { account: 'string', 'max-files': 'number', 'max-mib': 'number', 'assets-like': 'string' },
    check: { account: 'string' },
    audit: { find: 'string', offset: 'number', limit: 'number', issues: 'boolean' },
    view: { ...paging, signature: 'string' },
    refs: paging,
    path: { offset: 'number', limit: 'number' },
    diff: paging,
    link: {},
  };
  if (!Object.hasOwn(actions, action)) fail(usage);
  const args = parseArgs(rest, { flags: { run: 'string', json: 'boolean', ...actions[action] } });
  const { positionals, flags } = args;
  const [id, other, target] = positionals;
  if (
    args.rest.length ||
    !id ||
    (action === 'path' ? positionals.length !== 3 : positionals.length > 2) ||
    (['scan', 'view', 'audit'].includes(action) && other) ||
    (['diff', 'refs', 'link'].includes(action) && !other)
  )
    fail(usage);
  const dir = fs.realpathSync(findRun(flags.run, ctx.cwd));
  if (action === 'scan') {
    const scanned = scan(dir, path.resolve(ctx.cwd, id), flags.account, {
      max_files: flags['max-files'] ?? 50000,
      max_mib: flags['max-mib'] ?? 256,
      assets_like: flags['assets-like'],
    });
    const s = brief(scanned);
    save(dir, s.ref, scanned.data);
    const c = s.coverage;
    emit(
      ctx,
      [
        s.id + '  ' + s.ref,
        c.files +
          ' files, ' +
          c.members +
          ' archive members, ' +
          c.bundles +
          ' bundles, ' +
          c.indexes +
          ' build entries, ' +
          c.assets +
          ' declared assets, ' +
          c.dependencies +
          ' dependency labels',
        c.source_complete
          ? 'Complete within the declared readers.'
          : 'Partial inventory: ' + JSON.stringify(s.omissions),
      ],
      s
    );
    return 0;
  }
  const data = load(dir, id);
  if (action === 'check' || action === 'link') {
    const report = action === 'link' ? await link(dir, id, data, other) : check(dir, id, data);
    if (action === 'check' && other) {
      const current = scan(dir, path.resolve(ctx.cwd, other), flags.account, data.policy);
      report.current = current.id;
      if (current.id !== id) report.issues.push('input has changed within the recorded scope');
    }
    report.ok = !report.issues.length;
    emit(ctx, [id + '  ' + report.paired + ' paired, ' + report.open + ' open', ...report.issues], report);
    return report.ok ? 0 : 1;
  }
  let result = brief({ id, data });
  if (action === 'view') Object.assign(result, page(data.rows.map(project), flags));
  function row(value) {
    if (!integer(Number(value), 1, data.rows.length)) fail('pick a row number from this inventory');
    return data.rows[Number(value) - 1];
  }
  if (action === 'path') {
    const { route, items } = bundlePath(data.rows, row(other), row(target));
    Object.assign(result, { route }, page(items, flags));
  }
  if (action === 'refs') {
    const r = row(other);
    const related =
      loadReceipt(dir, id)
        ?.questions.filter((q) => q.rows.includes(r.row))
        .map((q) => q.id) || [];
    const { related: neighborsOfRow, resolution } = neighbors(data.rows, r);
    Object.assign(result, { subject: project(r), questions: related, resolution }, page(neighborsOfRow, flags));
  }
  if (action === 'audit') {
    const { counts, items } = audit(data.rows, flags.issues);
    Object.assign(result, { counts }, page(items, flags));
  }
  if (action === 'diff') {
    const right = load(dir, other);
    const { counts, changes } = compare(data, right);
    Object.assign(result, { right: brief({ id: other, data: right }), counts }, page(changes, flags));
  }
  emit(
    ctx,
    [
      id + '  ' + (result.coverage.source_complete ? 'scoped' : 'partial') + ' inventory',
      ...(result.right
        ? [result.right.id + (result.right.coverage.source_complete ? '  scoped' : '  partial') + ' inventory']
        : []),
      ...(result.counts ? [JSON.stringify(result.counts)] : []),
      ...(result.route ? ['Build dependencies ' + JSON.stringify(result.route)] : []),
      ...(result.resolution ? ['Dependency labels ' + JSON.stringify(result.resolution)] : []),
      ...result.rows.map((r) => JSON.stringify(r)),
      result.total + ' selected' + (result.next_offset === null ? '' : '  --offset ' + result.next_offset),
    ],
    result
  );
  return 0;
}
