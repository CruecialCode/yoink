#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { YoinkError } from './lib/errors.mjs';
import { skillDir } from './lib/run.mjs';

const COMMANDS_DIR = path.join(skillDir(), 'scripts', 'commands');

// No registry: every scripts/commands/<name>.mjs is a command, so new builders only add files.
function commandNames() {
  let files = [];
  try {
    files = fs.readdirSync(COMMANDS_DIR);
  } catch {
    return [];
  }
  return files
    .filter((f) => f.endsWith('.mjs') && !f.startsWith('_') && !f.startsWith('.'))
    .map((f) => f.slice(0, -4))
    .sort();
}

async function load(name) {
  return import(pathToFileURL(path.join(COMMANDS_DIR, `${name}.mjs`)).href);
}

async function listing() {
  const names = commandNames();
  const width = Math.max(8, ...names.map((n) => n.length));
  const lines = ['usage: yoink <command> [args]   (yoink <command> --help for details)', '', 'commands:'];
  for (const name of names) {
    let first = '';
    try {
      const mod = await load(name);
      first = String(mod.usage || '').split('\n').find((l) => l.trim() !== '') || '';
    } catch (err) {
      first = `(failed to load: ${err.message.split('\n')[0]})`;
    }
    lines.push(`  ${name.padEnd(width)}  ${first.trim()}`);
  }
  return lines.join('\n') + '\n';
}

function beforeDashes(argv) {
  const i = argv.indexOf('--');
  return i === -1 ? argv : argv.slice(0, i);
}

async function main(argv) {
  const [command, ...rest] = argv;
  if (!command || command === 'help' || command === '--help' || command === '-h') {
    if (command === 'help' && rest[0]) return main([rest[0], '--help']);
    process.stdout.write(await listing());
    return command ? 0 : 2;
  }
  if (!/^[a-z0-9][a-z0-9-]*$/.test(command) || !commandNames().includes(command)) {
    process.stderr.write(`yoink: unknown command "${command}"\n\n${await listing()}`);
    return 2;
  }
  const mod = await load(command);
  const opts = beforeDashes(rest);
  if (opts.includes('--help') || opts.includes('-h')) {
    process.stdout.write(String(mod.usage || `yoink ${command}`).replace(/\n?$/, '\n'));
    return 0;
  }
  if (typeof mod.default !== 'function') {
    throw new Error(`scripts/commands/${command}.mjs has no default export`);
  }
  const ctx = { argv: rest, cwd: process.cwd(), skillDir: skillDir(), json: opts.includes('--json') };
  const code = await mod.default(ctx);
  return typeof code === 'number' ? code : 0;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (err) {
  if (err instanceof YoinkError) {
    process.stderr.write(`yoink: ${err.message}\n`);
    process.exitCode = err.exitCode ?? 1;
  } else {
    process.stderr.write(`${err && err.stack ? err.stack : err}\n`);
    process.exitCode = 1;
  }
}
