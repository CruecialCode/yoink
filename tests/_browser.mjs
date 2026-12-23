// Shared by the browser track's tests: Chrome discovery, the fixture site, a run aimed at it, and a
// check that no Chrome of ours is left running.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { findChrome, PROFILE_PREFIX } from '../scripts/lib/cdp.mjs';
import { start } from './fixtures/site/serve.mjs';
import { makeRun, ROOT, YOINK } from './_helpers.mjs';

export const CHROME = findChrome();
export const NO_CHROME = CHROME ? false : 'Chrome or Chromium is not installed: browser tests skipped';

export { start as startSite };

export function siteTarget(url, { network = 'observe', accounts, mutations = 'deny', cloneUrl } = {}) {
  return [
    'name: Fixture', 'slug: fixture', 'kind: web', 'urls:', `  - ${url}`,
    'accounts:', ...(accounts || ['  - id: none', '    kind: none']),
    'safety:', `  mutations: ${mutations}`, `  network: ${network}`,
    'viewports:',
    '  - id: desktop', '    width: 1024', '    height: 700', '    dpr: 1',
    '  - id: phone', '    width: 390', '    height: 700', '    dpr: 1', '    mobile: true',
    'clone:', '  path: clone', `  url: ${cloneUrl || url}`, '',
  ].join('\n');
}

export function siteRun(url, opts) {
  return makeRun(siteTarget(url, opts));
}

export function writeScenario(runDir, scenario) {
  const dir = path.join(runDir, 'screens', 'scenarios');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${scenario.id}.json`);
  fs.writeFileSync(file, JSON.stringify(scenario, null, 2));
  return file;
}

// Our Chromes carry PROFILE_PREFIX in their --user-data-dir, so this finds exactly ours.
export function leftoverChromes() {
  const r = spawnSync('pgrep', ['-f', PROFILE_PREFIX], { encoding: 'utf8' });
  return r.stdout.split('\n').filter(Boolean);
}

// The fixture server runs in the test's own process, so the CLI must run without blocking it.
export function yoinkAsync(args, { cwd = ROOT, env = {}, timeoutMs = 120000 } = {}) {
  return new Promise((resolve) => {
    const e = { ...process.env, ...env };
    if (!('YOINK_RUN' in env)) delete e.YOINK_RUN;
    const child = spawn(process.execPath, [YOINK, ...args], { cwd, env: e });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    const timer = setTimeout(() => child.kill('SIGTERM'), timeoutMs);
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}
