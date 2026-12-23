import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { parseArgs } from '../lib/args.mjs';
import { emit } from '../lib/out.mjs';
import { skillDir } from '../lib/run.mjs';
import { dirtyPaths, git, gitEnv, stamp, stripCredentials, yoinkVersion } from '../lib/version.mjs';

export const usage = `Y update [--force] [--quiet] [--strict] [--json]     fast-forward this skill from its origin
The same as scripts/yoink-update, which every use of the skill runs first. Fast-forward only, at most
10 seconds, never when tracked files are modified, at most once every 10 minutes unless --force.
It always exits 0 so it never stops a run; --strict exits 1 when an attempted update failed.
Prints the commit it ends on and a reminder to reread changed skill instructions or references.
YOINK_NO_UPDATE=1 turns it off. --quiet prints only when something changed.`;

const CACHE_MS = 10 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 10000;
const MAX_SUBJECTS = 10;
const MAX_DIRTY = 5;
const GROUPS = ['SKILL.md', 'references/', 'scripts/', 'skills/', 'catalog/', 'rubric/', 'templates/', 'other'];
export const REREAD = 'RE-READ SKILL.md: it changed in this update.';

function timeoutMs() {
  const n = Number(process.env.YOINK_UPDATE_TIMEOUT_MS);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_TIMEOUT_MS;
}

// Runs git in its own process group so a timeout can kill it together with the transport helper
// it started (git-remote-https, ssh), which would otherwise outlive it and hold the network.
function gitLimited(dir, args, ms) {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let child;
    try {
      child = spawn('git', ['-C', dir, ...args], {
        env: gitEnv({ GIT_ASKPASS: 'echo' }),
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: true,
      });
    } catch (err) {
      resolve({ code: null, stdout, stderr: err.message, timedOut });
      return;
    }
    const killGroup = () => {
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {}
    };
    const timer = setTimeout(() => {
      timedOut = true;
      killGroup();
    }, ms);
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ code: null, stdout, stderr: err.message, timedOut });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (timedOut) killGroup();
      resolve({ code, stdout, stderr, timedOut });
    });
  });
}

// Prefer git's first "fatal:"/"error:" line: it names the cause ("'…' does not appear to be a git
// repository"); the lines after it are generic ("Could not read from remote repository.") or
// advice ("and the repository exists.") that says nothing on its own.
export function gitProblem(stderr) {
  const lines = String(stderr || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const fatal = lines.find((l) => /^(fatal|error):/i.test(l));
  const line = fatal || lines[lines.length - 1] || 'git failed';
  return stripCredentials(line);
}

export function groupChanged(files) {
  const groups = {};
  for (const f of files) {
    const g = f === 'SKILL.md' ? 'SKILL.md' : GROUPS.find((p) => p.endsWith('/') && f.startsWith(p)) || 'other';
    (groups[g] ||= []).push(f);
  }
  return Object.fromEntries(GROUPS.filter((g) => groups[g]).map((g) => [g, groups[g]]));
}

function cacheFile(dir) {
  const gitDir = git(dir, ['rev-parse', '--absolute-git-dir']);
  return gitDir ? path.join(gitDir, 'yoink-last-update') : null;
}

function cacheAgeMs(file) {
  try {
    const age = Date.now() - fs.statSync(file).mtimeMs;
    return age >= 0 ? age : null;
  } catch {
    return null;
  }
}

function touch(file) {
  if (!file) return;
  try {
    fs.writeFileSync(file, new Date().toISOString() + '\n');
  } catch {}
}

// The sha a run's stage reports were written with, from their "Yoink: <version> <short> <date>"
// field; the earliest stage that has one is when the run started.
function runStartSha() {
  const runDir = process.env.YOINK_RUN;
  if (!runDir) return null;
  let names;
  try {
    names = fs.readdirSync(path.join(runDir, 'reports'));
  } catch {
    return null;
  }
  const reports = names
    .map((n) => ({ n, m: n.match(/^stage-(\d+)\.md$/) }))
    .filter((x) => x.m)
    .sort((a, b) => Number(a.m[1]) - Number(b.m[1]));
  for (const { n } of reports) {
    let text;
    try {
      text = fs.readFileSync(path.join(runDir, 'reports', n), 'utf8');
    } catch {
      continue;
    }
    const m = text.match(/Yoink:\s*\S+\s+([0-9a-f]{7,40})\b/);
    if (m) return m[1];
  }
  return null;
}

function result(reason, before, after, extra = {}) {
  return {
    before: before?.sha ?? null,
    after: after?.sha ?? null,
    updated: false,
    reason,
    commits: [],
    changed: {},
    reread: false,
    stamp: stamp(after || before),
    ...extra,
  };
}

const MERGE_LIMIT_MS = 60000;

async function pull(dir) {
  // fetch, then a local fast-forward: the same as `git pull --ff-only --no-rebase`, but the short
  // limit applies to the network half only. The merge is local and cannot hang on a server; it
  // gets a long limit of its own so a slow, loaded machine never has it killed halfway through
  // writing files, which would leave index.lock behind and block every later update.
  // core.hooksPath=/dev/null: nothing runs during an update, not even a local post-merge hook.
  const limit = timeoutMs();
  const noHooks = ['-c', 'core.hooksPath=/dev/null'];
  const fetch = await gitLimited(dir, [...noHooks, 'fetch', '--quiet', '--no-recurse-submodules'], limit);
  if (fetch.timedOut) return { ok: false, offline: true };
  if (fetch.code !== 0) return { ok: false, problem: gitProblem(fetch.stderr) };
  const merge = await gitLimited(dir, [...noHooks, 'merge', '--ff-only', '--quiet', '--no-stat', '@{upstream}'], MERGE_LIMIT_MS);
  if (merge.timedOut) return { ok: false, offline: true };
  if (merge.code !== 0) return { ok: false, problem: gitProblem(merge.stderr) };
  return { ok: true };
}

export async function update(dir = skillDir(), { force = false } = {}) {
  const v = yoinkVersion(dir);
  const s = stamp(v);
  if (process.env.YOINK_NO_UPDATE === '1') {
    return { ...result('disabled', v, v), lines: [`yoink ${s}: auto-update off (YOINK_NO_UPDATE)`] };
  }
  if (!v.git) {
    return { ...result('not-git', v, v), lines: [`yoink ${s}: not a git checkout: no auto-update (installed copy)`] };
  }
  const cache = cacheFile(dir);
  const age = cache ? cacheAgeMs(cache) : null;
  if (!force && age !== null && age < CACHE_MS) {
    const min = Math.floor(age / 60000);
    return { ...result('cached', v, v), lines: [`yoink ${s}: checked ${min} min ago`] };
  }
  const dirty = dirtyPaths(dir) || [];
  if (dirty.length) {
    const lines = [`yoink ${s}: local changes: not updating`];
    for (const p of dirty.slice(0, MAX_DIRTY)) lines.push(`  ${p}`);
    if (dirty.length > MAX_DIRTY) lines.push(`  … and ${dirty.length - MAX_DIRTY} more`);
    return { ...result('local-changes', v, v, { detail: dirty }), lines };
  }

  const r = await pull(dir);
  touch(cache);
  if (!r.ok && r.offline) {
    return { ...result('offline', v, v), failed: true, lines: [`yoink: offline or slow: staying on ${s}`] };
  }
  if (!r.ok) {
    return { ...result('failed', v, v, { detail: r.problem }), failed: true, lines: [`yoink: could not update (${r.problem}): staying on ${s}`] };
  }

  const after = yoinkVersion(dir);
  const s2 = stamp(after);
  if (after.sha === v.sha) {
    return { ...result('up-to-date', v, after), lines: [`yoink ${s2}: up to date (origin ${after.origin || 'unknown'})`] };
  }
  const range = `${v.sha}..${after.sha}`;
  const count = Number(git(dir, ['rev-list', '--count', range])) || 0;
  const log = git(dir, ['log', `--max-count=${MAX_SUBJECTS}`, '--format=%h%x09%s', '--abbrev=7', range]) || '';
  const commits = log.split('\n').filter(Boolean).map((l) => {
    const [sha, ...subject] = l.split('\t');
    return { sha, subject: subject.join('\t') };
  });
  const files = (git(dir, ['diff', '--name-only', '--no-renames', v.sha, after.sha]) || '').split('\n').filter(Boolean);
  const changed = groupChanged(files);
  const reread = Boolean(changed['SKILL.md'] || changed['references/'] ||
    changed['skills/']?.some((name) => name === 'skills/yoink/method.md' ||
      /^skills\/[^/]+\/(SKILL\.md$|references\/)/.test(name)));

  const lines = [
    `yoink ${s2}: updated ${v.short} -> ${after.short}, ${count} commit${count === 1 ? '' : 's'}`,
    ...commits.map((c) => `  ${c.sha} ${c.subject}`),
  ];
  if (count > commits.length) lines.push(`  … and ${count - commits.length} more`);
  lines.push('changed:');
  for (const [g, list] of Object.entries(changed)) {
    if (g === 'SKILL.md') {
      lines.push('  SKILL.md');
      continue;
    }
    const names = list.slice(0, 5).map((f) => (g === 'other' ? f : f.slice(g.length)));
    const more = list.length > 5 ? `, … ${list.length - 5} more` : '';
    lines.push(`  ${g} (${list.length}): ${names.join(', ')}${more}`);
  }
  const started = runStartSha();
  if (started && !after.sha.startsWith(started)) {
    lines.push(`This run was started on ${started.slice(0, 7)}; later stages will record ${after.short}.`);
  }
  if (reread) lines.push(REREAD);
  return {
    ...result('updated', v, after, { updated: true, commits, count, changed, reread }),
    lines,
  };
}

export default async function run(ctx) {
  const { flags } = parseArgs(ctx.argv, {
    flags: { force: 'boolean', quiet: 'boolean', strict: 'boolean', json: 'boolean' },
  });
  const r = await update(ctx.skillDir, { force: flags.force });
  const { lines, failed, ...json } = r;
  if (ctx.json || !flags.quiet || r.updated) emit(ctx, lines, json);
  return flags.strict && failed ? 1 : 0;
}
