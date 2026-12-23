import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { ensureDir, sha256File } from '../lib/fsx.mjs';
import { parseScalar } from '../lib/yaml.mjs';
import { findRun, readTarget, paths, rel as relativePath } from '../lib/run.mjs';
import { emit } from '../lib/out.mjs';
import { forbiddenReason, isBinary } from '../lib/secrets.mjs';
import { checkRun, formatResult } from './check.mjs';
import { checkPaths } from './check-secrets.mjs';
import { scrubFile } from './scrub.mjs';

export const usage = `Y promote --to <folder> [--dry-run] [--clone] [--no-browser] [--run D] [--json]
Scrubs and checks a copy of the run before publishing it to <folder>. Choose an absent or
empty folder outside the run, or an unchanged promotion of the same slug. A failed check
leaves the destination untouched. --dry-run lists what would be copied and skipped.
Leaves out raw/, .history/, _rounds/, .gitignore, node_modules/, dist/, assets/reference/,
personas.md, taste/**/styles.css and forbidden file kinds. Blanks account notes in target.yaml.
Includes the clone when inside the run. Use --clone to include an external clone too.`;

// What a run may publish, by top-level name. A trailing / is a folder.
const INCLUDE = [
  'target.yaml', 'instruments.json', 'actions.jsonl', 'reports/', 'team.md', 'claims.json', 'voice/',
  'taste/', 'intent/', 'build.md', 'api/', 'screens/', 'clone-screens/', 'parity-ledger.json',
  'parity-ledger.md', 'plan.md', 'seams.md', 'idealize.json', 'idealize.md', 'parity/', 'rubric/',
];
const NEVER_DIRS = new Set(['raw', '.history', '_rounds', 'node_modules', 'dist', '.git']);

// Why a file is left out, or null when it is copied. relPath is posix, relative to the run (or to
// the clone, prefixed clone/).
export function skipReason(relPath) {
  const parts = relPath.split('/');
  const base = parts[parts.length - 1];
  for (const p of parts.slice(0, -1)) if (NEVER_DIRS.has(p)) return `${p}/ is never promoted`;
  if (/(^|\/)assets\/reference(\/|$)/.test(relPath)) return 'assets/reference/ holds the source\'s own files';
  if (base === '.gitignore') return '.gitignore is never promoted';
  if (base === 'personas.md') return 'a simulated review of named people is working material';
  if (parts[0] === 'taste' && base === 'styles.css') return 'the source\'s stylesheet text stays in the run';
  const forbidden = forbiddenReason(base);
  if (forbidden) return `forbidden file kind: ${forbidden}`;
  return null;
}

const inside = (child, parent) => child === parent || child.startsWith(parent + path.sep);

export function planPromotion(runDir, { withClone = false } = {}) {
  const target = readTarget(runDir);
  const files = [];
  const skipped = [];
  const cloneDir = paths(runDir, target).clone;

  function visit(abs, name, top = false) {
    if (abs === cloneDir && (top || name !== 'clone')) return;
    const st = fs.lstatSync(abs);
    const rel = st.isDirectory() ? `${name}/` : name;
    const why = st.isSymbolicLink() ? 'symbolic link' : skipReason(rel.replace(/^clone\//, ''));
    if (why || (top && !INCLUDE.includes(rel))) {
      skipped.push({ rel, why: why || 'not part of what a run publishes' });
    } else if (st.isDirectory()) {
      for (const n of fs.readdirSync(abs).sort()) visit(path.join(abs, n), rel + n);
    } else if (st.isFile()) {
      files.push({ abs, rel, size: st.size, mode: st.mode });
    }
  }

  for (const name of fs.readdirSync(runDir).sort()) visit(path.join(runDir, name), name, true);
  if (cloneDir !== runDir && fs.existsSync(path.join(cloneDir, 'yoink.clone.json'))) {
    const local = inside(cloneDir, runDir);
    const source = relativePath(fs.realpathSync(runDir), fs.realpathSync(cloneDir));
    const why = skipReason(`${source}/`);
    if (why) skipped.push({ rel: 'clone/', why });
    else if (local && source !== relativePath(runDir, cloneDir)) skipped.push({ rel: 'clone/', why: 'symbolic link' });
    else if (local || withClone) visit(cloneDir, 'clone');
    else skipped.push({ rel: 'clone/', why: 'the clone is outside the run. Pass --clone to include it' });
  }
  return { target, files, skipped };
}

// Account notes stay in the run. Clone paths in the copy always point to the local clone/.
export function blankNotes(text) {
  let rootIndent, section;
  return text.split('\n').map((line) => {
    const match = line.match(/^(\s*(?:-\s+)?)("[^"]*"|'[^']*'|[\w-]+)\s*:/);
    if (!match) return line;
    const prefix = match[1];
    const key = parseScalar(match[2]);
    rootIndent ??= prefix.length;
    if (prefix.length === rootIndent) section = key;
    if (section === 'accounts' && key === 'note') return `${prefix}note: ""`;
    if (section === 'clone' && key === 'path') return `${prefix}path: clone`;
    return line;
  }).join('\n');
}

// A matching target.yaml alone says nothing about who owns the rest of the folder.
const RECEIPT = '.yoink-promotion';
function fingerprint(dir, slug, files = []) {
  const hash = createHash('sha256').update(JSON.stringify(slug));
  function visit(folder) {
    for (const name of fs.readdirSync(folder).sort()) {
      if (folder === dir && name === RECEIPT) continue;
      const file = path.join(folder, name);
      const st = fs.lstatSync(file);
      if (!st.isFile() && !st.isDirectory()) throw new YoinkError(`unexpected item in promotion: ${file}`, 2);
      const rel = path.relative(dir, file);
      hash.update(JSON.stringify([rel, st.isFile() ? sha256File(file) : null]));
      if (st.isDirectory()) visit(file);
      else files.push({ rel, size: st.size });
    }
  }
  visit(dir);
  return hash.digest('hex') + '\n';
}

function checkDestination(dest, slug) {
  const st = fs.lstatSync(dest, { throwIfNoEntry: false });
  if (!st) return false;
  if (!st.isDirectory()) throw new YoinkError(`${dest} must be a folder, not a file or symbolic link`, 2);
  if (!fs.readdirSync(dest).length) return true;
  const receipt = path.join(dest, RECEIPT);
  if (!fs.lstatSync(receipt, { throwIfNoEntry: false })?.isFile() ||
      fs.readFileSync(receipt, 'utf8') !== fingerprint(dest, slug)) {
    throw new YoinkError(`${dest} is not a previous promotion of ${slug} or was edited. Choose a new folder.`, 2);
  }
  return true;
}

function publish(staged, dest, slug) {
  const files = [];
  fs.writeFileSync(path.join(staged, RECEIPT), fingerprint(staged, slug, files));
  const previous = `${staged}-previous`;
  const replace = checkDestination(dest, slug);
  if (replace) fs.renameSync(dest, previous);
  try {
    fs.renameSync(staged, dest);
  } catch (err) {
    if (replace) fs.renameSync(previous, dest);
    throw err;
  }
  if (replace) fs.rmSync(previous, { recursive: true });
  return files;
}

function human(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function copyFiles(files, staged) {
  let scrubbed = 0;
  for (const f of files) {
    const out = path.join(staged, f.rel);
    ensureDir(path.dirname(out));
    let data = fs.readFileSync(f.abs);
    if (!isBinary(data)) {
      const raw = data.toString('utf8');
      const text = f.rel === 'target.yaml' ? blankNotes(raw) : raw;
      const clean = scrubFile(out, text, { shapes: false }).text;
      if (clean !== text) scrubbed++;
      if (clean !== raw) data = clean;
    }
    fs.writeFileSync(out, data, { mode: f.mode });
  }
  return scrubbed;
}

export default async function run(ctx) {
  const { flags } = parseArgs(ctx.argv, { flags: { to: 'string', 'dry-run': 'boolean', clone: 'boolean', 'no-browser': 'boolean', run: 'string', json: 'boolean' } });
  if (!flags.to) throw new YoinkError('usage: Y promote --to <folder> [--dry-run] [--clone]', 2);
  const runDir = findRun(flags.run, ctx.cwd);
  const dest = path.resolve(ctx.cwd, flags.to);
  const realRun = fs.realpathSync(runDir);
  const realDestParent = (() => {
    let p = dest;
    while (!fs.existsSync(p)) p = path.dirname(p);
    return path.join(fs.realpathSync(p), path.relative(p, dest));
  })();
  if (inside(realDestParent, realRun)) throw new YoinkError(`--to ${flags.to} is inside the run: promote copies out of the run, never into it`, 2);
  if (inside(realRun, realDestParent)) throw new YoinkError(`--to ${flags.to} contains the run: choose a folder beside it`, 2);

  const plan = planPromotion(runDir, { withClone: flags.clone });
  const slug = plan.target.slug;
  const total = plan.files.reduce((n, f) => n + f.size, 0);

  if (flags['dry-run']) {
    checkDestination(dest, slug);
    const L = [`promote ${slug} -> ${flags.to} (dry run): ${plan.files.length} files, ${human(total)}`, 'copy:'];
    for (const f of plan.files) L.push(`  ${f.rel}`);
    L.push('skip:');
    for (const s of plan.skipped) L.push(`  ${s.rel}  (${s.why})`);
    emit(ctx, L, { to: dest, dry_run: true, files: plan.files.map((f) => f.rel), skipped: plan.skipped, bytes: total });
    return 0;
  }

  const staged = fs.mkdtempSync(path.join(ensureDir(path.dirname(dest)), '.yoink-promote-'));
  try {
    const scrubbed = copyFiles(plan.files, staged);
    const left = checkPaths([staged], { cwd: staged });
    if (left.length) {
      const L = [`Stopped promotion of ${slug}. ${left.length} findings left after scrubbing.`];
      for (const f of left) L.push(`  ${f.file}${f.line ? `:${f.line}` : ''}  ${f.kind}  ${f.preview}`);
      emit(ctx, L, { to: dest, ok: false, findings: left, scrubbed });
      return 1;
    }

    const r = await checkRun(staged, { stage: 'ours', browser: !flags['no-browser'] });
    const check = { ok: r.ok, failures: r.failures, warnings: r.warnings };
    if (!r.ok) {
      emit(ctx, [`Stopped promotion of ${slug}. Destination unchanged.`, ...formatResult(r, flags.to)],
        { to: dest, ok: false, scrubbed, check });
      return 1;
    }

    // Checking a canvas can refresh screenshots and save the old ones as working copies.
    fs.rmSync(path.join(staged, 'taste/canvas/shots/.history'), { recursive: true, force: true });
    const copied = publish(staged, dest, slug);
    const size = copied.reduce((n, f) => n + f.size, 0);
    const largest = copied.sort((a, b) => b.size - a.size).slice(0, 5);
    const L = [`promoted ${slug} -> ${flags.to} (${copied.length} files, ${human(size)}). Scrubbed ${scrubbed} file${scrubbed === 1 ? '' : 's'}. No secret patterns found.`];
    L.push('largest:');
    for (const f of largest) L.push(`  ${human(f.size).padStart(9)}  ${f.rel}`);
    L.push(...formatResult(r, flags.to));
    emit(ctx, L, { to: dest, ok: true, files: copied.length, bytes: size, largest, scrubbed, skipped: plan.skipped, check });
    return 0;
  } finally {
    fs.rmSync(staged, { recursive: true, force: true });
  }
}
