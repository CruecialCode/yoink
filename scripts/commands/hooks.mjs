import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { emit } from '../lib/out.mjs';
import { skillDir } from '../lib/run.mjs';

export const usage = `Y hooks install | status [--json]
install: make "yoink check-secrets --staged" this repository's pre-commit hook. An existing
pre-commit hook that is not Yoink's is left alone: it prints the line to add and exits 1.
status: says whether Yoink's hook is installed.`;

export const MARKER = '# yoink: check-secrets pre-commit hook';

function shQuote(s) {
  return `"${String(s).replace(/(["\\$`])/g, '\\$1')}"`;
}

export function hookCommand(skill = skillDir()) {
  return `node ${shQuote(path.join(skill, 'scripts', 'yoink.mjs'))} check-secrets --staged`;
}

export function hookScript(skill = skillDir()) {
  return `#!/bin/sh\n${MARKER}\nexec ${hookCommand(skill)}\n`;
}

// --git-path follows worktrees and core.hooksPath.
function hookPath(cwd) {
  const r = spawnSync('git', ['rev-parse', '--git-path', 'hooks/pre-commit'], { cwd, encoding: 'utf8' });
  if (r.status !== 0) throw new YoinkError('not a git repository', 2);
  return path.resolve(cwd, r.stdout.trim());
}

function state(file) {
  if (!fs.existsSync(file)) return 'none';
  return fs.readFileSync(file, 'utf8').includes(MARKER) ? 'ours' : 'other';
}

export default async function run(ctx) {
  const { flags, positionals } = parseArgs(ctx.argv, { flags: { json: 'boolean' } });
  const sub = positionals[0];
  if (sub !== 'install' && sub !== 'status') throw new YoinkError('usage: Y hooks install | status', 2);
  const file = hookPath(ctx.cwd);
  const now = state(file);

  if (sub === 'status') {
    const text = {
      ours: `installed: ${file}`,
      other: `not installed: ${file} is another pre-commit hook`,
      none: 'not installed',
    }[now];
    emit(ctx, text, { installed: now === 'ours', hook: file, state: now });
    return 0;
  }

  const skill = ctx.skillDir || skillDir();
  if (now === 'other') {
    emit(ctx, [
      `${file} is another pre-commit hook; left it alone.`,
      'Add this line to it:',
      `  ${hookCommand(skill)} || exit 1`,
    ], { installed: false, hook: file, state: now, add: `${hookCommand(skill)} || exit 1` });
    return 1;
  }
  const script = hookScript(skill);
  const same = now === 'ours' && fs.readFileSync(file, 'utf8') === script;
  if (!same) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, script);
  }
  fs.chmodSync(file, 0o755);
  emit(ctx, same ? `already installed: ${file}` : `installed: ${file}`, { installed: true, hook: file, changed: !same });
  return 0;
}
