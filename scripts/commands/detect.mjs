import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { parseArgs } from '../lib/args.mjs';
import { findRun, readTarget, paths } from '../lib/run.mjs';
import { readJson, writeJson } from '../lib/fsx.mjs';
import { emit } from '../lib/out.mjs';
import { yoinkVersion } from '../lib/version.mjs';

export const usage = `Y detect [--run D] [--json]     find the instruments and inspect the target app
Writes instruments.json in the run: one entry per instrument (rea, cua-driver, chrome, ffmpeg,
ffprobe, node, python3, gh, playwright) as {name, available, path, version, note}, and what it can
tell about target.yaml's app.path. Without a run it prints the instruments and writes nothing.`;

const PROBE_MS = 5000;

const INSTRUMENTS = [
  { name: 'rea', bins: ['rea'], args: ['--version'] },
  { name: 'cua-driver', bins: ['cua-driver'], args: ['--version'] },
  { name: 'chrome', chrome: true, args: ['--version'] },
  { name: 'ffmpeg', bins: ['ffmpeg'], args: ['-version'] },
  { name: 'ffprobe', bins: ['ffprobe'], args: ['-version'] },
  { name: 'node', bins: ['node'], args: ['--version'] },
  { name: 'python3', bins: ['python3'], args: ['--version'] },
  { name: 'gh', bins: ['gh'], args: ['--version'] },
  { name: 'playwright', npx: true },
];

const CHROME_APPS = [
  'Google Chrome.app/Contents/MacOS/Google Chrome',
  'Chromium.app/Contents/MacOS/Chromium',
  'Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary',
  'Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
];
const CHROME_BINS = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome'];

function isExecutable(p) {
  try {
    const st = fs.statSync(p);
    if (!st.isFile()) return false;
    fs.accessSync(p, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function which(bin, envPath = process.env.PATH || '') {
  for (const dir of envPath.split(path.delimiter)) {
    if (!dir) continue;
    const p = path.join(dir, bin);
    if (isExecutable(p)) return p;
  }
  return null;
}

export function chromeCandidates() {
  const out = [];
  if (process.env.CHROME_PATH) out.push(process.env.CHROME_PATH);
  if (process.platform === 'darwin') {
    for (const root of ['/Applications', path.join(os.homedir(), 'Applications')]) {
      for (const app of CHROME_APPS) out.push(path.join(root, app));
    }
  }
  for (const bin of CHROME_BINS) {
    const p = which(bin);
    if (p) out.push(p);
  }
  return out;
}

// Never throws and never waits longer than PROBE_MS: a hung probe is killed and reported.
function probe(cmd, args, { timeoutMs = PROBE_MS, env } = {}) {
  return new Promise((resolve) => {
    let out = '';
    let done = false;
    let child;
    const finish = (r) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(r);
    };
    try {
      child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], env: env || process.env });
    } catch (err) {
      resolve({ ok: false, error: err.message });
      return;
    }
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {}
      finish({ ok: false, error: `no answer within ${timeoutMs / 1000}s` });
    }, timeoutMs);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('error', (err) => finish({ ok: false, error: err.message }));
    child.on('close', (code) => finish(code === 0 ? { ok: true, out } : { ok: false, error: `exit ${code}`, out }));
  });
}

// Chrome's --version can take seconds on macOS; the bundle's Info.plist answers at once.
function appBundleVersion(binary) {
  const m = binary.match(/^(.*?\.app)\/Contents\/MacOS\//);
  if (!m) return null;
  try {
    const plist = fs.readFileSync(path.join(m[1], 'Contents', 'Info.plist'), 'utf8');
    const v = plist.match(/<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/);
    return v ? v[1].trim() : null;
  } catch {
    return null;
  }
}

// A bin installed by npm is a link into node_modules/<pkg>/; its package.json has the version
// without paying for a Node start-up (rea takes about 5 seconds to answer --version).
function npmPackageVersion(binary) {
  let dir;
  try {
    dir = path.dirname(fs.realpathSync(binary));
  } catch {
    return null;
  }
  for (let i = 0; i < 4 && dir.includes(`${path.sep}node_modules${path.sep}`); i++) {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
      if (pkg.version) return String(pkg.version);
    } catch {}
    dir = path.dirname(dir);
  }
  return null;
}

export function parseVersion(text) {
  const first = String(text || '').split('\n').find((l) => l.trim() !== '') || '';
  const m = first.match(/\d+(?:\.\d+)+(?:[-+.][0-9A-Za-z.-]+)?/) || first.match(/\d+/);
  return m ? m[0] : first.trim() || null;
}

async function detectOne(spec) {
  const entry = { name: spec.name, available: false, path: null, version: null, note: '' };
  if (spec.npx) {
    const npx = which('npx');
    if (!npx) {
      entry.note = 'npx not on PATH';
      return entry;
    }
    // Offline: without it npx asks the registry for the latest version even with --no-install.
    const r = await probe(npx, ['--no-install', 'playwright', '--version'], {
      env: { ...process.env, npm_config_offline: 'true', npm_config_update_notifier: 'false' },
    });
    if (r.ok) {
      Object.assign(entry, { available: true, path: 'npx playwright', version: parseVersion(r.out) });
    } else {
      entry.note = `npx --no-install playwright --version: ${r.error}`;
    }
    return entry;
  }
  const candidates = spec.chrome ? chromeCandidates() : spec.bins.map((b) => which(b)).filter(Boolean);
  const found = candidates.find(isExecutable);
  if (!found) {
    entry.note = spec.chrome ? 'no Chrome or Chromium found (set $CHROME_PATH)' : `${spec.bins[0]} not on PATH`;
    return entry;
  }
  entry.path = found;
  const quick = spec.chrome ? appBundleVersion(found) : npmPackageVersion(found);
  if (quick) return { ...entry, available: true, version: quick };
  const r = await probe(found, spec.args);
  entry.available = true;
  if (r.ok) entry.version = parseVersion(r.out);
  else entry.note = `found, but ${spec.args.join(' ')} failed: ${r.error}`;
  return entry;
}

export async function detectInstruments() {
  return Promise.all(INSTRUMENTS.map((s) => detectOne(s).catch((err) => ({
    name: s.name, available: false, path: null, version: null, note: `probe failed: ${err.message}`,
  }))));
}

// Well-known API key variables, for the generation steps in stage 9. Only whether each is set:
// the value is never read (an `in` test on process.env does not touch it), printed, logged or hashed.
export const KEY_VARS = ['OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'XAI_API_KEY', 'X_BEARER_TOKEN',
  'TWITTER_BEARER_TOKEN', 'REPLICATE_API_TOKEN', 'FAL_KEY', 'ELEVENLABS_API_KEY', 'GITHUB_TOKEN'];

export function detectKeys(env = process.env) {
  return KEY_VARS.map((name) => ({ name, set: name in env }));
}

export function inspectApp(appPath) {
  if (!appPath) return { exists: false, runtime: 'unknown', asar: null };
  const exists = fs.existsSync(appPath);
  if (!exists) return { exists: false, runtime: 'unknown', asar: null };
  const contents = path.join(appPath, 'Contents');
  const asar = path.join(contents, 'Resources', 'app.asar');
  const hasAsar = fs.existsSync(asar);
  let runtime = 'unknown';
  if (fs.existsSync(path.join(contents, 'Frameworks', 'Electron Framework.framework')) || hasAsar) runtime = 'electron';
  else if (fs.existsSync(path.join(contents, 'MacOS'))) runtime = 'native';
  return { exists: true, runtime, asar: hasAsar ? asar : null };
}

export function yoinkBlock() {
  const v = yoinkVersion();
  return { version: v.version, sha: v.sha, date: v.date, dirty: v.dirty };
}

// Rewrites instruments.json only when something other than the time changed, so reruns do not
// fill .history with copies that differ by a timestamp.
export async function writeInstruments(runDir, target) {
  const instruments = await detectInstruments();
  const report = {
    detected_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    host: { platform: process.platform, arch: process.arch },
    yoink: yoinkBlock(),
    instruments,
    keys: detectKeys(),
    target: { app: inspectApp(target?.app?.path) },
  };
  const file = paths(runDir).instruments;
  const old = readJson(file, null);
  if (old && JSON.stringify({ ...old, detected_at: null }) === JSON.stringify({ ...report, detected_at: null })) {
    return { report: old, file, changed: false };
  }
  writeJson(file, report);
  return { report, file, changed: true };
}

function human(report, file) {
  const lines = report.instruments.map((i) => {
    const mark = i.available ? 'yes' : 'no ';
    const detail = i.available ? `${i.version ?? '?'}  ${i.path}` : i.note;
    return `  ${mark}  ${i.name.padEnd(10)}  ${detail}${i.available && i.note ? `  (${i.note})` : ''}`;
  });
  const app = report.target?.app;
  if (app && (app.exists || app.asar)) {
    lines.push(`  app: ${app.runtime}${app.asar ? `, asar ${app.asar}` : ''}`);
  }
  if (report.keys) {
    const set = report.keys.filter((k) => k.set).map((k) => k.name);
    lines.push(`  keys set: ${set.length ? set.join(', ') : 'none'}`);
  }
  if (file) lines.push(`wrote ${file}`);
  return ['instruments:', ...lines];
}

export default async function run(ctx) {
  const { flags } = parseArgs(ctx.argv, { flags: { run: 'string', json: 'boolean' } });
  let runDir = null;
  try {
    runDir = findRun(flags.run, ctx.cwd);
  } catch (err) {
    if (flags.run) throw err;
  }
  if (!runDir) {
    const report = {
      detected_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      host: { platform: process.platform, arch: process.arch },
      yoink: yoinkBlock(),
      instruments: await detectInstruments(),
      keys: detectKeys(),
      target: { app: inspectApp(null) },
    };
    emit(ctx, human(report, null), report);
    return 0;
  }
  const target = readTarget(runDir);
  const { report, file } = await writeInstruments(runDir, target);
  emit(ctx, human(report, file), report);
  return 0;
}
