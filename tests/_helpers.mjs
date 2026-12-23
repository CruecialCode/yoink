import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const YOINK = path.join(ROOT, 'scripts', 'yoink.mjs');

// Every temp folder a test makes is removed when its test process exits. Left behind, a full run
// of the suite wrote hundreds of megabytes (runs with screenshots, git clones), and a few dozen
// runs filled the disk.
const made = new Set();
let cleanupArmed = false;
function removeMade() {
  for (const dir of made) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 2 });
    } catch { /* best effort: the OS clears its temp folder eventually */ }
  }
  made.clear();
}

export function tmpDir(prefix = 'yoink-test-') {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  made.add(dir);
  if (!cleanupArmed && !process.env.YOINK_KEEP_TMP) {
    cleanupArmed = true;
    process.on('exit', removeMade);
  }
  return dir;
}

// Git in tests ignores the user's global and system config, so a global core.hooksPath can never
// send a test's hook install outside its temp repo.
const GIT_ISOLATION = { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };

export function yoink(args, { cwd = ROOT, env = {}, input } = {}) {
  const e = { ...process.env, ...GIT_ISOLATION, ...env };
  if (!('YOINK_RUN' in env)) delete e.YOINK_RUN;
  const r = spawnSync(process.execPath, [YOINK, ...args], { cwd, env: e, encoding: 'utf8', input, timeout: 30000 });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

export function git(cwd, ...all) {
  const allowFail = all.includes('--allow-fail');
  const args = all.filter((a) => a !== '--allow-fail');
  const r = spawnSync('git', ['-c', 'user.name=Yoink Test', '-c', 'user.email=test@example.com',
    '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', ...args],
  { cwd, encoding: 'utf8', env: { ...process.env, ...GIT_ISOLATION } });
  if (r.status !== 0 && !allowFail) {
    throw new Error(`git ${args.join(' ')} failed: ${r.stderr}`);
  }
  return r;
}

export function gitRepo() {
  const dir = tmpDir('yoink-git-');
  git(dir, 'init', '-q', '.');
  return dir;
}

// A minimal run with a valid target.yaml, without init (init runs detect, which takes seconds).
export function makeRun(targetYaml) {
  const dir = tmpDir('yoink-run-');
  fs.writeFileSync(path.join(dir, 'target.yaml'), targetYaml);
  return dir;
}

// Fake secrets, assembled at runtime so no committed file holds a secret shape.
const r = (s, n) => s.repeat(n);
export const FAKE = {
  github: () => 'gh' + 'p_' + r('a', 36),
  aws: () => 'AK' + 'IA' + r('B', 16),
  slack: () => 'xo' + 'xb-' + '1234567890' + '-abcdef',
  google: () => 'AI' + 'za' + r('c', 35),
  openai: () => 's' + 'k-' + r('d', 24),
  anthropic: () => 's' + 'k-' + 'ant-' + r('e', 24),
  stripe: () => 's' + 'k_' + 'live_' + r('f', 24),
  jwt: () => 'ey' + 'J' + r('h', 16) + '.' + 'ey' + 'J' + r('i', 16) + '.' + r('j', 16),
  bearer: () => 'Bear' + 'er ' + 'tok' + '3n' + r('K', 16),
  pem: () => '-----BEGIN ' + 'PRIVATE KEY-----\n' + r('M', 40) + '\n-----END ' + 'PRIVATE KEY-----',
  email: () => 'jane.doe' + '@' + 'acme-corp.io',
  cookieValue: () => 'sess' + 'ion=' + 'a1b2c3d4' + r('e', 12),
};
