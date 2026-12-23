import { STAGES } from '../lib/stages.mjs';
import { spawn } from 'node:child_process';
import { constants as osConstants } from 'node:os';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { findRun, loadTarget } from '../lib/run.mjs';
import { CLASSES, classify, gate } from '../lib/safety.mjs';
import { emit, note } from '../lib/out.mjs';

export const usage = `Y act --stage N --class <class> --label "<what, on what, why>" [--instrument cua-driver|rea|manual]
       [--account ID] [--target "<app, window or url>"] [--keys K]... [--ack "<reason>"]
       [--dry-run] [--run D] [--json] [-- <command...>]
Classifies an action against target.yaml, appends it to actions.jsonl, and only then runs the
command after --. Blocked: exit 1, nothing runs. With no command it records an action about to be
taken through another tool: proceed only on exit 0. --keys feeds the key rule (repeat it per key
or chord, e.g. --keys Tab --keys Meta+K). --dry-run classifies without logging or running.
Classes: ${CLASSES.join(', ')}.`;

function runCommand(argv) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(argv[0], argv.slice(1), { stdio: 'inherit' });
    } catch (err) {
      reject(err);
      return;
    }
    child.on('error', (err) => {
      if (err.code === 'ENOENT') reject(new YoinkError(`command not found: ${argv[0]}`, 127));
      else reject(err);
    });
    child.on('close', (code, signal) => {
      if (signal) resolve(128 + (osConstants.signals[signal] || 0));
      else resolve(code ?? 1);
    });
  });
}

export default async function run(ctx) {
  const { flags, positionals, rest } = parseArgs(ctx.argv, {
    flags: {
      stage: 'string', class: 'string', label: 'string', instrument: 'string', account: 'string',
      target: 'string', ack: 'string', keys: 'list', 'dry-run': 'boolean', run: 'string', json: 'boolean',
    },
  });
  if (positionals.length) {
    throw new YoinkError(`unexpected argument "${positionals[0]}": put the command after --`, 2);
  }
  const missing = ['stage', 'class', 'label'].filter((f) => flags[f] === undefined || flags[f] === '');
  if (missing.length) throw new YoinkError(`missing ${missing.map((f) => `--${f}`).join(', ')}`, 2);
  const known = STAGES.find((s) => String(s.n) === String(flags.stage) || s.id === flags.stage);
  if (!known) {
    throw new YoinkError(`--stage must be a stage number (0 to ${STAGES.length - 1}) or id (${STAGES.map((s) => s.id).join(', ')})`, 2);
  }
  flags.stage = known.n;
  if (!CLASSES.includes(flags.class)) {
    throw new YoinkError(`--class must be one of ${CLASSES.join(', ')}`, 2);
  }

  const runDir = findRun(flags.run, ctx.cwd);
  const target = loadTarget(runDir);
  const action = {
    stage: flags.stage,
    instrument: flags.instrument ?? 'manual',
    account: flags.account ?? null,
    target: flags.target ?? null,
    action: rest.length ? 'command' : 'external',
    on: null,
    class: flags.class,
    label: flags.label,
    keys: flags.keys,
    command: rest.length ? rest : null,
    ack: flags.ack ?? null,
  };

  if (flags['dry-run']) {
    const v = classify(action, target);
    emit(ctx, `${v.decision} (dry run, not logged): ${v.reason}`, { ...v, dry_run: true });
    return v.decision === 'allowed' ? 0 : 1;
  }

  const entry = gate(runDir, target, action);
  if (entry.decision !== 'allowed') {
    if (ctx.json) emit(ctx, null, entry);
    note(`yoink: blocked: ${entry.reason}`);
    return 1;
  }
  if (!rest.length) {
    emit(ctx, `allowed: ${entry.reason}`, entry);
    return 0;
  }
  if (!ctx.json) note(`yoink: allowed: ${entry.reason}`);
  return runCommand(rest);
}
