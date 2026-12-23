import fs from 'node:fs';
import { gate } from '../lib/safety.mjs';
import path from 'node:path';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { parseYaml } from '../lib/yaml.mjs';
import { exists, readJson, writeJson } from '../lib/fsx.mjs';
import { findRun, loadTarget, paths, readTarget, rel } from '../lib/run.mjs';
import { emit } from '../lib/out.mjs';
import { stageNumber } from '../lib/stages.mjs';
import { AREAS, MIN_ENTRIES, catalogDir, lintCatalog, loadCatalog, requireCatalog } from '../lib/slop/catalog.mjs';
import { scanCatalog } from '../lib/slop/detect.mjs';
import { openLivePage } from '../lib/slop/page.mjs';
import {
  namesATell, normalise, queueId, readQueue, sentences, serialiseQueue, skeletonEntry, writeCatalogFile,
} from '../lib/slop/queue.mjs';

export const usage = `Y slop scan [--side source|clone] [--url URL] [--no-browser] [--run D] [--json]
Y slop scan --url URL --digest FILE --out FILE [--no-browser]     without a run
Y slop lint                          validate the catalog
Y slop refresh [--from URL|FILE]... [--dry-run]   new tells from sources into the review queue
Y slop queue [list | accept <id> --area A | reject <id> --reason "…"]
Every subcommand takes --catalog DIR (default: the skill's catalog/slop).
A hit is a candidate, never a verdict: stage 4 rules on it with evidence.`;

const FLAGS = {
  run: 'string', json: 'boolean', catalog: 'string', side: 'string', url: 'string', 'no-browser': 'boolean',
  digest: 'string', out: 'string', chrome: 'string', from: 'list', 'dry-run': 'boolean', area: 'string', reason: 'string',
};

const FETCH_MS = 15000;

function readIf(file, how = 'text') {
  if (!file || !exists(file)) return null;
  return how === 'json' ? readJson(file) : fs.readFileSync(file, 'utf8');
}

// ---------------------------------------------------------------------------------------------
// scan

function scanPlan(flags, cwd) {
  const side = flags.side ?? 'source';
  if (side !== 'source' && side !== 'clone') throw new YoinkError(`--side must be source or clone (got "${side}")`, 2);
  if (flags.digest || (flags.url && flags.out && !flags.run && !process.env.YOINK_RUN && !exists(path.join(cwd, 'target.yaml')))) {
    if (!flags.digest) {
      throw new YoinkError('slop scan without a run measures nothing itself: pass --digest <digest.json> (written by Y measure), with styles.css, copy.json and dom.html beside it when you have them', 2);
    }
    if (!flags.out) throw new YoinkError('slop scan --digest needs --out <file> when there is no run', 2);
    const digest = path.resolve(cwd, flags.digest);
    if (!exists(digest)) throw new YoinkError(`no digest at ${flags.digest}`, 2);
    const dir = path.dirname(digest);
    return {
      runDir: null, side, url: flags.url ?? null, viewport: null, out: path.resolve(cwd, flags.out),
      files: {
        digest, stylesheet: path.join(dir, 'styles.css'), html: path.join(dir, 'dom.html'),
        copy: path.join(dir, 'copy.json'),
      },
      show: (p) => p,
    };
  }
  const runDir = findRun(flags.run, cwd);
  const target = readTarget(runDir);
  const p = paths(runDir, target);
  const measure = side === 'clone' ? path.join(runDir, 'parity', 'measure') : p.measure;
  const screensCopy = path.join(runDir, side === 'clone' ? 'clone-screens' : 'screens', 'copy.json');
  const url = flags.url ?? (side === 'clone' ? target.clone?.url : target.urls?.[0]) ?? null;
  const out = flags.out ? path.resolve(cwd, flags.out) : side === 'clone' ? path.join(runDir, 'parity', 'slop-candidates.json') : p.slopCandidates;
  return {
    runDir, side, url, viewport: (target.viewports || [])[0] || null, out, target,
    files: {
      digest: path.join(measure, 'digest.json'), stylesheet: path.join(measure, 'styles.css'),
      html: path.join(measure, 'dom.html'), copy: exists(screensCopy) ? screensCopy : path.join(measure, 'copy.json'),
    },
    show: (f) => rel(runDir, f),
  };
}

async function scan(ctx, flags) {
  const plan = scanPlan(flags, ctx.cwd);
  const catalog = requireCatalog(catalogDir(flags.catalog));
  if (catalog.problems.length) {
    throw new YoinkError(`the catalog does not load: ${catalog.problems[0].file}: ${catalog.problems[0].problem} (run Y slop lint)`);
  }
  const f = plan.files;
  const inputs = {
    digest: readIf(f.digest, 'json'),
    copy: readIf(f.copy, 'json'),
    stylesheet: readIf(f.stylesheet),
    html: readIf(f.html),
    page: null,
    refs: {
      digest: plan.show(f.digest), copy: plan.show(f.copy), stylesheet: plan.show(f.stylesheet), html: plan.show(f.html),
      page: plan.url,
    },
  };
  if (!inputs.digest && !inputs.copy && inputs.stylesheet === null) {
    throw new YoinkError(`nothing to scan: no ${plan.show(f.digest)}, copy or styles.css. Run Y measure first`);
  }

  let live = null;
  if (flags['no-browser']) inputs.pageWhy = 'no browser (--no-browser)';
  else if (!plan.url) inputs.pageWhy = 'no page URL';
  else {
    if (plan.runDir && plan.target) {
      const logged = gate(plan.runDir, loadTarget(plan.runDir), {
        stage: stageNumber('intent'), instrument: 'yoink-slop', class: 'read', label: `slop scan: load ${plan.url} and count selectors`, target: plan.url, on: plan.url,
      });
      if (logged.decision === 'blocked') throw new YoinkError(`blocked: ${logged.reason}`);
    }
    live = await openLivePage({ url: plan.url, viewport: plan.viewport, chrome: flags.chrome });
    if (live.skip) inputs.pageWhy = live.skip;
    else inputs.page = live.page;
  }

  let body;
  try {
    body = await scanCatalog(catalog.entries, inputs);
  } finally {
    if (live && live.close) await live.close();
  }

  const result = {
    scanned_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    side: plan.side,
    catalog: { entries: catalog.entries.length, version: catalog.version },
    inputs: {
      digest: inputs.digest ? inputs.refs.digest : null,
      copy: inputs.copy ? inputs.refs.copy : null,
      stylesheet: inputs.stylesheet !== null ? inputs.refs.stylesheet : null,
      html: inputs.html !== null ? inputs.refs.html : null,
      page: inputs.page ? plan.url : null,
    },
    ...body,
  };
  writeJson(plan.out, result);
  const lines = result.candidates.map((c) => {
    const what = c.hits.map((h) => (h.kind === 'test' ? h.name : h.kind === 'css' ? `css ${h.in}` : h.kind === 'text' ? `text ${h.scope}` : h.kind)).join(', ');
    return `${c.severity}  ${c.id}  (${what})`;
  });
  lines.push(`${result.candidates.length} candidates, weighted ${result.score.weighted}; ${result.skipped.length} skipped${inputs.page ? '' : ` (${inputs.pageWhy})`}; ${result.judge_only.length} for the judge alone. Wrote ${plan.show(plan.out)}`);
  emit(ctx, lines, result);
  return 0;
}

// ---------------------------------------------------------------------------------------------
// lint

function lint(ctx, flags) {
  const catalog = requireCatalog(catalogDir(flags.catalog));
  const problems = lintCatalog(catalog);
  const total = catalog.entries.length;
  if (total < MIN_ENTRIES) problems.push({ file: null, id: null, problem: `${total} entries; the catalog needs at least ${MIN_ENTRIES}` });
  const lines = problems.map((p) => `${p.file ?? 'catalog'}${p.id ? ` ${p.id}` : ''}: ${p.problem}`);
  lines.push(`${total} entries: ${AREAS.map((a) => `${a} ${catalog.areas[a] ?? 0}`).join(', ')}. ${problems.length ? `${problems.length} problem${problems.length === 1 ? '' : 's'}` : 'ok'}`);
  emit(ctx, lines, { ok: problems.length === 0, entries: total, areas: catalog.areas, version: catalog.version, problems });
  return problems.length ? 1 : 0;
}

// ---------------------------------------------------------------------------------------------
// refresh

async function readSource(src, cwd) {
  if (/^https?:\/\//i.test(src)) {
    const res = await fetch(src, { signal: AbortSignal.timeout(FETCH_MS), redirect: 'follow' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
  }
  return fs.readFileSync(path.resolve(cwd, src), 'utf8');
}

async function refresh(ctx, flags) {
  const dir = catalogDir(flags.catalog);
  const catalog = requireCatalog(dir);
  const sourcesFile = path.join(dir, 'sources.yaml');
  const listed = exists(sourcesFile) ? (parseYaml(fs.readFileSync(sourcesFile, 'utf8')).sources || []) : [];
  const sources = [...listed.map((s) => (typeof s === 'string' ? s : s && s.url)).filter(Boolean), ...flags.from];
  const queue = readQueue(dir);
  const known = new Set(queue.map((q) => normalise(q.excerpt ?? '')));
  const ids = new Set(queue.map((q) => q.id));
  const quoted = catalog.entries.map((e) => normalise(e.looks_like ?? '')).filter(Boolean);
  const added = [];
  const failed = [];
  const today = new Date().toISOString().slice(0, 10);
  for (const src of sources) {
    let text;
    try {
      text = await readSource(src, ctx.cwd);
    } catch (err) {
      failed.push({ source: src, why: String(err && err.message || err).split('\n')[0] });
      continue;
    }
    for (const s of sentences(text)) {
      if (!namesATell(s)) continue;
      const n = normalise(s);
      if (!n || known.has(n) || quoted.some((q) => q.includes(n))) continue;
      const id = queueId(s);
      if (ids.has(id)) continue;
      known.add(n);
      ids.add(id);
      added.push({ id, source: src, excerpt: s, found_at: today, status: 'pending' });
    }
  }
  if (added.length && !flags['dry-run']) writeCatalogFile(path.join(dir, 'queue.yaml'), serialiseQueue([...queue, ...added]));
  const lines = [
    ...failed.map((f) => `skipped ${f.source}: ${f.why}`),
    ...added.map((a) => `${a.id}  ${a.excerpt.slice(0, 100)}`),
    `${sources.length} sources read, ${failed.length} failed; ${added.length} new candidate${added.length === 1 ? '' : 's'}${flags['dry-run'] ? ' (dry run: nothing written)' : added.length ? ' appended to queue.yaml' : ''}`,
  ];
  emit(ctx, lines, { sources: sources.length, failed, added, dry_run: flags['dry-run'] });
  return 0;
}

// ---------------------------------------------------------------------------------------------
// queue

function queueCmd(ctx, flags, args) {
  const dir = catalogDir(flags.catalog);
  const [action = 'list', id] = args;
  const queue = readQueue(dir);
  if (action === 'list') {
    const pending = queue.filter((q) => q.status === 'pending');
    emit(ctx, pending.length ? pending.map((q) => `${q.id}  ${q.source}\n    ${q.excerpt}`) : 'the queue has nothing pending', { pending });
    return 0;
  }
  if (action !== 'accept' && action !== 'reject') throw new YoinkError(`slop queue: unknown action "${action}" (list, accept, reject)`, 2);
  if (!id) throw new YoinkError(`slop queue ${action} needs a queue id`, 2);
  const item = queue.find((q) => q.id === id);
  if (!item) throw new YoinkError(`no queue item "${id}"`, 2);
  if (item.status !== 'pending') throw new YoinkError(`${id} is already ${item.status}`);
  if (action === 'reject') {
    if (!flags.reason || !flags.reason.trim()) throw new YoinkError('slop queue reject needs --reason "<why>"', 2);
    item.status = 'rejected';
    item.reason = flags.reason.trim();
    writeCatalogFile(path.join(dir, 'queue.yaml'), serialiseQueue(queue));
    emit(ctx, `${id} rejected`, { id, status: 'rejected' });
    return 0;
  }
  const area = flags.area;
  if (!AREAS.includes(area)) throw new YoinkError(`slop queue accept needs --area, one of ${AREAS.join(', ')}`, 2);
  const hash = id.replace(/^q-/, '');
  const entryId = `${area}-todo-${hash}`;
  const file = path.join(dir, `${area}.yaml`);
  const text = fs.readFileSync(file, 'utf8');
  if (text.includes(`id: ${entryId}`)) throw new YoinkError(`${entryId} is already in ${area}.yaml`);
  writeCatalogFile(file, text.replace(/\n*$/, '\n') + skeletonEntry({ area, hash, excerpt: item.excerpt, source: item.source }).replace(/^\n/, '\n'));
  item.status = 'accepted';
  item.area = area;
  item.entry = entryId;
  writeCatalogFile(path.join(dir, 'queue.yaml'), serialiseQueue(queue));
  emit(ctx, [`${id} accepted as ${entryId} in ${area}.yaml.`, 'Write its name, collapses_to, severity, intentional_when and detectors: Y slop lint fails until you do.'], { id, entry: entryId, area });
  return 0;
}

export default async function run(ctx) {
  const [sub, ...argv] = ctx.argv;
  const { flags, positionals } = parseArgs(argv, { flags: FLAGS });
  switch (sub) {
    case 'scan': return scan(ctx, flags);
    case 'lint': return lint(ctx, flags);
    case 'refresh': return refresh(ctx, flags);
    case 'queue': return queueCmd(ctx, flags, positionals);
    default:
      throw new YoinkError(`slop: unknown subcommand "${sub ?? ''}"\n${usage}`, 2);
  }
}

export { loadCatalog };
