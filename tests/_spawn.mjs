import { spawn } from 'node:child_process';
import { YOINK, ROOT } from './_helpers.mjs';

// The async twin of yoink() in _helpers.mjs, so a describe block with concurrency can run many
// CLI calls at once and keep the suite fast on a loaded machine.
export function yoinkAsync(args, { cwd = ROOT, env = {}, input } = {}) {
  const e = { ...process.env, ...env };
  if (!('YOINK_RUN' in env)) delete e.YOINK_RUN;
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [YOINK, ...args], { cwd, env: e });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d) => { stdout += d; });
    child.stderr.setEncoding('utf8').on('data', (d) => { stderr += d; });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
    child.stdin.end(input ?? '');
  });
}
