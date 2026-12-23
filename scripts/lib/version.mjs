import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { skillDir } from './run.mjs';

const GIT_MS = 5000;

// Variables that would point git at some other repository than the skill folder, for example when
// Yoink is called from inside another repository's git hook.
const GIT_LOCATION_VARS = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_COMMON_DIR', 'GIT_NAMESPACE', 'GIT_PREFIX'];

export function gitEnv(extra = {}) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', ...extra };
  for (const k of GIT_LOCATION_VARS) delete env[k];
  return env;
}

// `https://user:token@host/x` -> `https://host/x`. Any scheme with a password loses its userinfo;
// http(s) also loses a bare user, because a token alone is often passed as the user name.
// `ssh://git@host` and `git@host:x` keep theirs: that user is not a credential.
export function stripCredentials(text) {
  if (text === null || text === undefined) return text;
  return String(text).replace(/\b([a-z][a-z0-9+.-]*:\/\/)([^\s/@]+)@/gi, (all, scheme, info) => {
    if (info.includes(':') || /^https?:\/\/$/i.test(scheme)) return scheme;
    return all;
  });
}

export function git(dir, args, { timeoutMs = GIT_MS } = {}) {
  try {
    const r = spawnSync('git', ['-C', dir, ...args], {
      encoding: 'utf8', env: gitEnv(), timeout: timeoutMs, stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (r.error || r.status !== 0) return null;
    return r.stdout.replace(/\n$/, '');
  } catch {
    return null;
  }
}

function realpath(p) {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
}

function packageVersion(dir) {
  try {
    return String(JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version || '') || null;
  } catch {
    return null;
  }
}

// A skill copied into a folder that happens to sit inside another repository (a dotfiles repo
// holding ~/.claude, say) is not a checkout of Yoink: only a work tree whose top is the skill
// folder itself counts, so update can never pull someone else's repository.
export function isCheckout(dir) {
  const top = git(dir, ['rev-parse', '--show-toplevel']);
  return top !== null && realpath(top) === realpath(dir);
}

export function dirtyPaths(dir) {
  const out = git(dir, ['--no-optional-locks', 'status', '--porcelain', '--untracked-files=no']);
  if (out === null) return null;
  return out.split('\n').filter((l) => l.trim() !== '').map((l) => l.slice(3));
}

export function yoinkVersion(dir = skillDir()) {
  const v = {
    version: packageVersion(dir), sha: null, short: null, date: null, dirty: null,
    branch: null, origin: null, path: dir, git: false,
  };
  if (!isCheckout(dir)) return v;
  const head = git(dir, ['log', '-1', '--format=%H%n%h%n%cd', '--date=short', '--abbrev=7']);
  if (head === null) return v;
  const [sha, short, date] = head.split('\n');
  const dirty = dirtyPaths(dir);
  return {
    ...v,
    sha: sha || null,
    short: short || null,
    date: date || null,
    dirty: dirty === null ? null : dirty.length > 0,
    branch: git(dir, ['symbolic-ref', '--short', '-q', 'HEAD']) || null,
    origin: stripCredentials(git(dir, ['remote', 'get-url', 'origin'])) || null,
    git: true,
  };
}

export function stamp(v = yoinkVersion()) {
  const version = v.version || '0.0.0';
  if (!v.git || !v.short) return `${version} no-git`;
  return `${version} ${v.short} ${v.date}${v.dirty ? ' +dirty' : ''}`;
}
