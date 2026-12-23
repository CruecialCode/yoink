import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { readJson, writeJson } from '../lib/fsx.mjs';
import { findRun, loadTarget, paths } from '../lib/run.mjs';
import { gate } from '../lib/safety.mjs';
import { stageNumber } from '../lib/stages.mjs';
import { emit, note } from '../lib/out.mjs';
import { CHROME_FLAGS, PROFILE_PREFIX, delay, httpJson, makeProfile, requireChrome } from '../lib/cdp.mjs';
import { stripUrl } from '../lib/netlog.mjs';

export const usage = `Y chrome start <url> [--port 9377] [--headed] [--chrome PATH] [--run D] [--json]
Y chrome stop [--run D] [--json]
start runs Chrome on a temporary profile with a loopback debugging port, detached so it outlives
the command, and prints {endpoint, target_id, pid} for instruments that attach (rea
analyze-web-bundle <endpoint> <target_id>, Y drive --attach, Y measure --attach). State is kept in
raw/chrome.json (or the OS temp folder without a run). stop kills that Chrome, after checking the
pid still belongs to it, and deletes the profile.`;

const DEFAULT_PORT = 9377;

function statePath(runDir, target) {
  if (runDir) return path.join(paths(runDir, target).raw, 'chrome.json');
  return path.join(os.tmpdir(), 'yoink-chrome-state.json');
}

function portFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.listen(port, '127.0.0.1', () => srv.close(() => resolve(true)));
  });
}

function commandOf(pid) {
  const r = spawnSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
}

// Ours only when the process is alive and its command line names our profile.
export function isOurChrome(state) {
  if (!state || !state.pid || !state.profile) return false;
  const cmd = commandOf(state.pid);
  return !!cmd && cmd.includes(`--user-data-dir=${state.profile}`);
}

async function start(ctx, flags, positionals) {
  if (positionals.length !== 1) throw new YoinkError('usage: Y chrome start <url> [--port 9377] [--headed]', 2);
  const url = positionals[0];
  if (!/^https?:\/\//.test(url)) throw new YoinkError(`${url} is not an http(s) URL`, 2);
  const port = flags.port ?? DEFAULT_PORT;
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new YoinkError('--port must be a port number', 2);

  let runDir = null;
  try {
    runDir = findRun(flags.run, ctx.cwd);
  } catch (err) {
    if (flags.run) throw err;
  }
  const target = runDir ? loadTarget(runDir) : null;
  const file = statePath(runDir, target);
  const old = readJson(file, null);
  if (old && isOurChrome(old)) {
    throw new YoinkError(`Chrome is already running for this ${runDir ? 'run' : 'machine'} (pid ${old.pid}, ${old.endpoint}): Y chrome stop first`);
  }
  if (!(await portFree(port))) throw new YoinkError(`port ${port} is in use: pass --port with a free one`);
  const exe = requireChrome(flags.chrome);

  if (runDir) {
    const acct = target.accounts.find((a) => a.kind === 'none') || target.accounts[0];
    const entry = gate(runDir, target, {
      stage: stageNumber('build'), instrument: 'yoink-chrome', account: acct ? acct.id : null, target: stripUrl(url),
      action: 'navigate', on: null, class: 'read', label: 'open the page in a debuggable Chrome for bundle analysis',
    });
    if (entry.decision !== 'allowed') {
      note(`yoink: blocked: ${entry.reason}`);
      return 1;
    }
  }

  const profile = makeProfile();
  const args = [
    `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, '--remote-debugging-address=127.0.0.1',
    ...(flags.headed ? [] : ['--headless=new']), ...CHROME_FLAGS, url,
  ];
  const child = spawn(exe, args, { stdio: 'ignore', detached: true });
  child.unref();
  const endpoint = `http://127.0.0.1:${port}`;
  let version = null;
  const until = Date.now() + 20000;
  while (Date.now() < until) {
    try {
      version = await httpJson(`${endpoint}/json/version`, { timeoutMs: 1000 });
      break;
    } catch {
      if (child.exitCode !== null) break;
      await delay(150);
    }
  }
  if (!version) {
    try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ }
    fs.rmSync(profile, { recursive: true, force: true });
    throw new YoinkError(`Chrome did not open its debugging port ${port} within 20 seconds`);
  }
  let targetId = null;
  for (let i = 0; i < 40 && !targetId; i++) {
    const list = await httpJson(`${endpoint}/json/list`).catch(() => []);
    const page = list.find((t) => t.type === 'page' && t.url && !t.url.startsWith('about:')) || list.find((t) => t.type === 'page');
    if (page && page.url && !page.url.startsWith('about:')) targetId = page.id;
    else await delay(150);
  }
  const state = {
    pid: child.pid, port, endpoint, target_id: targetId, profile, url: stripUrl(url), browser: version.Browser,
    headed: !!flags.headed, started_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
  };
  writeJson(file, state);
  const out = { endpoint, target_id: targetId, pid: child.pid };
  emit(ctx, [JSON.stringify(out), `state: ${file}`, 'stop it with: Y chrome stop'], out);
  return 0;
}

async function stop(ctx, flags) {
  let runDir = null;
  try {
    runDir = findRun(flags.run, ctx.cwd);
  } catch (err) {
    if (flags.run) throw err;
  }
  const target = runDir ? loadTarget(runDir) : null;
  const file = statePath(runDir, target);
  const state = readJson(file, null);
  if (!state) {
    emit(ctx, 'no Chrome started by yoink chrome start here', { stopped: false, reason: 'no state' });
    return 0;
  }
  let stopped = false;
  if (isOurChrome(state)) {
    try { process.kill(-state.pid, 'SIGTERM'); } catch { try { process.kill(state.pid, 'SIGTERM'); } catch { /* gone */ } }
    for (let i = 0; i < 40 && isOurChrome(state); i++) await delay(100);
    if (isOurChrome(state)) {
      try { process.kill(-state.pid, 'SIGKILL'); } catch { try { process.kill(state.pid, 'SIGKILL'); } catch { /* gone */ } }
      for (let i = 0; i < 20 && isOurChrome(state); i++) await delay(100);
    }
    stopped = true;
  } else if (state.pid && commandOf(state.pid)) {
    note(`yoink: warning: pid ${state.pid} is no longer this Chrome; left it alone`);
  }
  if (state.profile && path.basename(state.profile).startsWith(PROFILE_PREFIX) && fs.existsSync(state.profile)) {
    fs.rmSync(state.profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
  fs.rmSync(file, { force: true });
  emit(ctx, stopped ? `stopped Chrome ${state.pid} and removed its profile` : 'Chrome was not running; removed its state and profile',
    { stopped, pid: state.pid, profile_removed: !fs.existsSync(state.profile || '') });
  return 0;
}

export default async function run(ctx) {
  const { flags, positionals } = parseArgs(ctx.argv, {
    flags: { port: 'number', headed: 'boolean', chrome: 'string', run: 'string', json: 'boolean' },
  });
  const [sub, ...rest] = positionals;
  if (sub === 'start') return start(ctx, flags, rest);
  if (sub === 'stop') {
    if (rest.length) throw new YoinkError('usage: Y chrome stop', 2);
    return stop(ctx, flags);
  }
  throw new YoinkError('usage: Y chrome start <url> | Y chrome stop (Y chrome --help)', 2);
}
