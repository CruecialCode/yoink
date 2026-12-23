import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseArgs } from '../lib/args.mjs';
import { YoinkError } from '../lib/errors.mjs';
import { emit } from '../lib/out.mjs';
import { findRun } from '../lib/run.mjs';
import { coverage } from './coverage.mjs';

export const usage = 'Y help-split plan --round NAME --code DIR --source PATH... --workers N [--run D] [--json]\n' +
  'Y help-split collect --round NAME --code DIR [--run D] [--json]\n' +
  'Divide local Help text across reviewers. Use one --source per file or folder relative to DIR.\n' +
  'Plan creates a new private recon/code-NAME directory. Collect reads each coverage.tsv.\n' +
  'No agents start and no proof is granted. See references/coverage.md.';

const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const lineBreak = /\r\n|[\n\r\v\f\u001c-\u001e\u0085\u2028\u2029]/u;
const clean = s => s.replaceAll('\u200b', '').normalize('NFKC').replace(/[\s\u001c-\u001f\u0085]+/gu, ' ').trim();
const states = ['wired', 'partial', 'missing', 'uncertain', 'context', 'retired'];
const invalid = message => { throw new YoinkError(message, 2); };

// Accept data only from the supplied trees. Never follow a link into another
// checkout, secret store or capture. The manifest contains hashes, not code.
function local(root, key) {
  if (!key || path.isAbsolute(key) || /[\t\r\n|\\]/u.test(key)) invalid('Expected a local relative path.');
  let file = root;
  for (const part of key.split('/')) {
    if (!part || part === '.' || part === '..') invalid('Unsafe path in the review.');
    file = path.join(file, part);
    if (fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) invalid('Symlink in ' + key);
  }
  return file;
}

function snapshot(root, paths, requireAll = false) {
  const files = Object.create(null);
  const skip = new Set(['.git', 'node_modules', 'target', 'dist', '.cache', '.history', 'vendor']);
  function include(key) {
    const file = local(root, key);
    const stat = fs.statSync(file, { throwIfNoEntry: false });
    if (!stat) return;
    if (stat.isDirectory()) {
      for (const name of fs.readdirSync(file, { withFileTypes: true })) {
        if (name.isSymbolicLink() || name.name.startsWith('.') || skip.has(name.name)) continue;
        if (name.isFile() || name.isDirectory()) include(key + '/' + name.name);
      }
    } else if (stat.isFile() && stat.size <= 4 * 1024 * 1024 && !Object.hasOwn(files, key)) {
      const bytes = fs.readFileSync(file);
      if (bytes.includes(0)) return;
      const text = bytes.toString('utf8');
      const lines = text.split(lineBreak);
      if (lines.at(-1) === '') lines.pop();
      files[key] = { lines: lines.length, sha256: digest(bytes) };
    }
  }
  for (const key of paths) {
    include(key);
    if (requireAll && !Object.hasOwn(files, key) && !Object.keys(files).some(p => p.startsWith(key + '/'))) {
      invalid('Missing or unreadable text source ' + key);
    }
  }
  return files;
}

function articles(index) {
  return Object.entries(index.pages).filter(([, p]) => p.kind === 'article' && p.state === 'available')
    .map(([id, p]) => ({ id, lines: p.lines, media: p.media.length, sha256: p.sha256,
      cost: 1 + p.lines + p.media.length * 4 }))
    .sort((a, b) => b.cost - a.cost || a.id.localeCompare(b.id));
}

function save(file, body) {
  fs.writeFileSync(file, body, { flag: 'wx', mode: 0o600 });
}

function plan(base, out, index, code, paths, count) {
  const docs = articles(index);
  if (!docs.length) invalid('No available articles. Start with Y help-map next.');
  const files = snapshot(code, paths, true);
  if (!Object.keys(files).length) invalid('No text files under the selected source paths.');
  const owners = Array.from({ length: Math.min(count, docs.length) }, (_, i) =>
    ({ name: 'review-' + (i + 1), cost: 0, articles: [] }));
  for (const doc of docs) {
    const owner = owners.reduce((a, b) => a.cost <= b.cost ? a : b);
    owner.articles.push(doc);
    owner.cost += doc.cost;
  }
  if (fs.existsSync(out)) invalid('That round already exists. Collect it or choose a new name.');
  fs.mkdirSync(out, { mode: 0o700 });
  for (const owner of owners) {
    const folder = path.join(out, owner.name);
    fs.mkdirSync(folder, { mode: 0o700 });
    const packets = owner.articles.map(doc => {
      const p = index.pages[doc.id];
      const bytes = fs.readFileSync(local(base, p.file));
      if (digest(bytes) !== p.evidence_sha256) invalid('Source changed while splitting ' + doc.id);
      const page = JSON.parse(bytes);
      const text = page.body.split(lineBreak).map(clean).filter(Boolean);
      if (text.length !== doc.lines) invalid('Line count mismatch in ' + doc.id);
      return ['# ' + doc.id, clean(page.title), doc.media + ' media references reserved for later review.',
        ...text.map((line, i) => (i + 1) + ' ' + line)].join('\n');
    });
    save(path.join(folder, 'source.txt'), packets.join('\n\n') + '\n');
    owner.packet = digest(fs.readFileSync(path.join(folder, 'source.txt')));
  }
  const manifest = { format: 1, paths, files, owners };
  save(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  return { basis: 'static', directory: out, files: Object.keys(files).length, articles: docs.length,
    lines: docs.reduce((n, d) => n + d.lines, 0), media: docs.reduce((n, d) => n + d.media, 0),
    owners: owners.map(o => ({ name: o.name, articles: o.articles.map(d => d.id) })),
    discoveryIssues: index.issues, blocked: index.blocked, gone: index.gone, issues: [] };
}

function spans(value, max) {
  const lines = new Set();
  if (!max && value === '-') return lines;
  for (const piece of value.split(',')) {
    if (!/^[1-9]\d*(?:-[1-9]\d*)?$/.test(piece.trim())) throw Error('invalid line range');
    const [start, end = start] = piece.trim().split('-').map(Number);
    if (end > max || end < start) throw Error('line outside article');
    for (let n = start; n <= end; n++) lines.add(n);
  }
  return lines;
}

function collect(out, index, code) {
  const manifest = JSON.parse(fs.readFileSync(local(out, 'manifest.json'), 'utf8'));
  if (manifest.format !== 1) invalid('Unknown review manifest.');
  const current = snapshot(code, manifest.paths);
  const old = manifest.files;
  const changed = new Set([...Object.keys(old), ...Object.keys(current)]
    .filter(key => old[key]?.sha256 !== current[key]?.sha256));
  const live = new Map(articles(index).map(a => [a.id, a]));
  const issues = [], gaps = [], rows = [];
  const seen = new Set();
  const actions = new Set();
  const counts = Object.fromEntries(states.map(s => [s, 0]));
  for (const owner of manifest.owners) {
    if (!/^review-[1-9]\d*$/.test(owner.name)) invalid('Invalid reviewer folder.');
    const dir = local(out, owner.name);
    const packet = fs.readFileSync(local(dir, 'source.txt'));
    const changedPacket = digest(packet) !== owner.packet;
    if (changedPacket) issues.push(owner.name + ' source packet changed');
    const docs = new Map();
    for (const a of owner.articles) {
      if (seen.has(a.id)) invalid('Duplicate owner for ' + a.id);
      seen.add(a.id);
      const stale = live.get(a.id)?.sha256 !== a.sha256;
      if (stale) issues.push(a.id + ' changed or unavailable');
      docs.set(a.id, { ...a, stale, covered: new Set(), entries: 0 });
    }
    const table = local(dir, 'coverage.tsv');
    const lines = fs.existsSync(table) ? fs.readFileSync(table, 'utf8').split(/\r?\n/) : [];
    for (const [n, line] of lines.entries()) {
      if (!line.trim() || line.startsWith('#')) continue;
      try {
        const fields = line.split('\t').map(s => s.trim());
        if (fields.length !== 8 || fields.some(s => !s)) throw Error('expected eight fields');
        const [id, source, state, actor, action, refs, reason, priority] = fields;
        const doc = docs.get(id);
        if (!doc) throw Error('article outside this assignment');
        const numbers = spans(source, doc.lines);
        if (!states.includes(state) || !['P0', 'P1', 'P2', '-'].includes(priority)) throw Error('state or priority');
        const context = state === 'context' || state === 'retired';
        if (action === '-' || (!context && actor === '-')) throw Error('missing actor or action');
        if (state !== 'wired' && reason === '-') throw Error('missing rationale');
        if (context && priority !== '-') throw Error('unexpected priority for ' + state);
        if (!context && state !== 'wired' && priority === '-') throw Error('missing priority');
        const anchors = refs === '-' ? [] : refs.split('|');
        if (!anchors.length && ['wired', 'partial'].includes(state)) throw Error('missing code reference');
        const drift = [];
        for (const anchor of anchors) {
          const match = /^(.+):([1-9]\d*)$/.exec(anchor);
          if (!match || !Object.hasOwn(old, match[1]) || Number(match[2]) > old[match[1]].lines) {
            throw Error('invalid code reference');
          }
          if (changed.has(match[1])) drift.push(match[1]);
        }
        const key = digest(JSON.stringify([id, doc.sha256, [...numbers].sort((a,b) => a-b), actor, action]));
        if (actions.has(key)) throw Error('duplicate or conflicting action');
        actions.add(key);
        for (const i of numbers) doc.covered.add(i);
        doc.entries++;
        const recheck = changedPacket || doc.stale || drift.length > 0 ||
          (changed.size > 0 && (state === 'missing' || state === 'uncertain'));
        rows.push({ key, owner: owner.name, article: id, source, state, actor, action, refs, reason, priority, drift, recheck });
        counts[state]++;
      } catch (e) {
        issues.push(owner.name + '/coverage.tsv line ' + (n + 1) + ' · ' + e.message);
      }
    }
    for (const doc of docs.values()) {
      if (doc.entries && doc.lines === doc.covered.size) continue;
      const missing = Array.from({ length: doc.lines }, (_, i) => i + 1).filter(n => !doc.covered.has(n));
      gaps.push({ article: doc.id, owner: owner.name, missing });
    }
  }
  for (const id of live.keys()) if (!seen.has(id)) issues.push('New article ' + id);
  const recheck = rows.filter(r => r.recheck).map(r => r.key);
  return { basis: 'static', articles: seen.size, counts, issues, gaps, changed: [...changed].sort(), recheck,
    discoveryIssues: index.issues, blocked: index.blocked, gone: index.gone, rows };
}

export default function run(ctx) {
  const { flags: f, positionals, rest } = parseArgs(ctx.argv, { flags: {
    round: 'string', run: 'string', code: 'string', source: 'list', workers: 'number', json: 'boolean',
  } });
  const [mode] = positionals;
  if (rest.length || positionals.length !== 1 || !['plan', 'collect'].includes(mode) || !f.code ||
      !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(f.round ?? '') ||
      (mode === 'plan' ? !f.source.length || !Number.isSafeInteger(f.workers) || f.workers < 1 :
        f.source.length || f.workers !== undefined)) invalid(usage);
  const base = fs.realpathSync(findRun(f.run, ctx.cwd));
  const code = fs.realpathSync(path.resolve(ctx.cwd, f.code));
  const out = local(base, 'recon/code-' + f.round);
  const index = coverage(base, 'scan', 1, 'help');
  const data = mode === 'plan' ? plan(base, out, index, code, f.source, f.workers) : collect(out, index, code);
  const summary = mode === 'plan' ?
    [data.owners.length + ' packets in ' + out, data.lines + ' lines, ' + data.media + ' separate media references'] :
    [Object.entries(data.counts).map(([k, n]) => n + ' ' + k).join(', '),
      data.gaps.length + ' incomplete articles, ' + data.recheck.length + ' entries to recheck, ' +
      data.changed.length + ' changed source files', ...data.issues.slice(0, 10)];
  emit(ctx, ['Source only · ' + data.articles + ' articles', ...summary,
    data.discoveryIssues.length + ' discovery issues, ' + data.blocked.length + ' blocked, ' + data.gone.length + ' gone'], data);
  return data.issues.length || data.gaps?.length || data.recheck?.length || data.changed?.length || data.discoveryIssues.length ? 1 : 0;
}
