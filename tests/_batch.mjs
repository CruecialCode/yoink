// One node process that runs many `yoink` commands in turn, as the dispatcher does (load
// scripts/commands/<name>.mjs, call its default export with ctx), so a long pipeline test pays
// node's start-up and module loading once instead of once per command. Results come back over IPC;
// the commands' stdout and stderr are captured in the child, never mixed with the test runner's.
import { fork } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(SELF), '..');

if (process.send && process.argv[2] === '--child') {
  const { YoinkError } = await import(pathToFileURL(path.join(ROOT, 'scripts', 'lib', 'errors.mjs')).href);
  process.on('message', async ({ id, args, cwd }) => {
    let stdout = '';
    let stderr = '';
    const out = process.stdout.write.bind(process.stdout);
    const err = process.stderr.write.bind(process.stderr);
    process.stdout.write = (c) => { stdout += c; return true; };
    process.stderr.write = (c) => { stderr += c; return true; };
    let code;
    try {
      const [name, ...rest] = args;
      const mod = await import(pathToFileURL(path.join(ROOT, 'scripts', 'commands', `${name}.mjs`)).href);
      const ctx = { argv: rest, cwd, skillDir: ROOT, json: rest.includes('--json') };
      const r = await mod.default(ctx);
      code = typeof r === 'number' ? r : 0;
    } catch (e) {
      if (e instanceof YoinkError) {
        stderr += `yoink: ${e.message}\n`;
        code = e.exitCode ?? 1;
      } else {
        stderr += `${e && e.stack ? e.stack : e}\n`;
        code = 1;
      }
    } finally {
      process.stdout.write = out;
      process.stderr.write = err;
    }
    process.send({ id, code, stdout, stderr });
  });
}

export function batch({ env = {}, cwd = ROOT } = {}) {
  const e = { ...process.env, ...env };
  if (!('YOINK_RUN' in env)) delete e.YOINK_RUN;
  const child = fork(SELF, ['--child'], { env: e, cwd, stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
  const waiting = new Map();
  let next = 0;
  child.on('message', (m) => {
    const w = waiting.get(m.id);
    waiting.delete(m.id);
    w?.({ code: m.code, stdout: m.stdout, stderr: m.stderr });
  });
  return {
    run(args, { cwd: c = cwd } = {}) {
      const id = next++;
      return new Promise((resolve) => {
        waiting.set(id, resolve);
        child.send({ id, args, cwd: c });
      });
    },
    close() {
      child.disconnect();
      child.kill();
    },
  };
}
