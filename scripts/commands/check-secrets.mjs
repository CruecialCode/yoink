import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { emit } from '../lib/out.mjs';
import { forbiddenReason, isBinary, scanText } from '../lib/secrets.mjs';
import { walk } from './scrub.mjs';

export const usage = `Y check-secrets [--staged] [<path>...] [--json]
Fails (exit 1) on any secret shape or forbidden file kind (.har, .pem, .p8, .env, cookie jars,
storage dumps…), printing file:line kind preview. With paths it scans them; with --staged, the
staged content of files being committed; with neither, every file git tracks.
Exemptions: .yoink-secrets-allow at the repo root, one per line: <path-glob> <kind|*> # reason`;

export const ALLOW_FILE = '.yoink-secrets-allow';

function git(args, cwd, { buffer = false } = {}) {
  const r = spawnSync('git', args, { cwd, encoding: buffer ? null : 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.error) throw new YoinkError(`git ${args[0]}: ${r.error.message}`, 2);
  if (r.status !== 0) {
    const msg = (buffer ? r.stderr.toString() : r.stderr).trim();
    throw new YoinkError(`git ${args.join(' ')}: ${msg || `exit ${r.status}`}`, 2);
  }
  return r.stdout;
}

export function repoRoot(cwd) {
  const r = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd, encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
}

export function globToRegExp(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        i++;
        if (glob[i + 1] === '/') {
          i++;
          re += '(?:.*/)?';
        } else re += '.*';
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

export function parseAllowFile(text, file = ALLOW_FILE) {
  const entries = [];
  text.split('\n').forEach((raw, i) => {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) return;
    const m = line.match(/^(\S+)\s+(\S+)\s+#\s*(\S.*)$/);
    if (!m) throw new YoinkError(`${file} line ${i + 1}: expected "<path-glob> <kind> # reason" (the reason is required)`, 2);
    entries.push({ glob: m[1], kind: m[2], reason: m[3].trim(), re: globToRegExp(m[1].replace(/^\.\//, '')) });
  });
  return entries;
}

function loadAllow(root) {
  if (!root) return [];
  const file = path.join(root, ALLOW_FILE);
  if (!fs.existsSync(file)) return [];
  return parseAllowFile(fs.readFileSync(file, 'utf8'));
}

function allowed(entries, relPath, kind) {
  return entries.some((e) => e.re.test(relPath) && (e.kind === '*' || e.kind === kind));
}

// items: [{file (as shown), rel (repo-relative, posix), read: () => Buffer}]
function scan(items, allow) {
  const findings = [];
  for (const item of items) {
    const reason = forbiddenReason(item.file);
    if (reason && !allowed(allow, item.rel, 'forbidden-file')) {
      findings.push({ file: item.file, line: 0, kind: 'forbidden-file', preview: reason });
    }
    let buf;
    try {
      buf = item.read();
    } catch {
      continue;
    }
    if (!buf || isBinary(buf)) continue;
    for (const f of scanText(buf.toString('utf8'), item.file)) {
      if (!allowed(allow, item.rel, f.kind)) findings.push(f);
    }
  }
  return findings;
}

function toPosix(p) {
  return p.split(path.sep).join('/');
}

export function checkPaths(paths, { cwd = process.cwd() } = {}) {
  const root = repoRoot(cwd) || cwd;
  const allow = loadAllow(root);
  const items = paths.flatMap((p) => walk(path.resolve(cwd, p))).map((abs) => ({
    file: path.relative(cwd, abs) || abs,
    rel: toPosix(path.relative(root, abs)),
    read: () => fs.readFileSync(abs),
  }));
  return scan(items, allow);
}

export function checkStaged({ cwd = process.cwd() } = {}) {
  const root = repoRoot(cwd);
  if (!root) throw new YoinkError('--staged needs a git repository', 2);
  const allow = loadAllow(root);
  const names = git(['diff', '--cached', '--name-only', '--diff-filter=ACM', '-z'], root).split('\0').filter(Boolean);
  const items = names.map((rel) => ({
    file: rel,
    rel,
    read: () => git(['show', `:${rel}`], root, { buffer: true }),
  }));
  return scan(items, allow);
}

export function checkTracked({ cwd = process.cwd() } = {}) {
  const root = repoRoot(cwd);
  if (!root) throw new YoinkError('not a git repository: pass paths to check', 2);
  const allow = loadAllow(root);
  const names = git(['ls-files', '-z'], root).split('\0').filter(Boolean);
  const items = names
    .filter((rel) => fs.existsSync(path.join(root, rel)) && fs.statSync(path.join(root, rel)).isFile())
    .map((rel) => ({ file: rel, rel, read: () => fs.readFileSync(path.join(root, rel)) }));
  return scan(items, allow);
}

export default async function run(ctx) {
  const { flags, positionals } = parseArgs(ctx.argv, { flags: { staged: 'boolean', json: 'boolean' } });
  if (flags.staged && positionals.length) throw new YoinkError('give --staged or paths, not both', 2);
  let findings;
  let scope;
  if (flags.staged) {
    findings = checkStaged({ cwd: ctx.cwd });
    scope = 'staged files';
  } else if (positionals.length) {
    findings = checkPaths(positionals, { cwd: ctx.cwd });
    scope = positionals.join(', ');
  } else {
    findings = checkTracked({ cwd: ctx.cwd });
    scope = 'tracked files';
  }
  const lines = findings.map((f) => `${f.file}:${f.line} ${f.kind} ${f.preview}`);
  lines.push(findings.length
    ? `check-secrets: ${findings.length} finding${findings.length === 1 ? '' : 's'} in ${scope}`
    : `check-secrets: clean (${scope})`);
  emit(ctx, lines, { ok: findings.length === 0, findings });
  return findings.length ? 1 : 0;
}
