import { cpSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const hosts = { codex: '.agents', 'claude-code': '.claude' };
const root = fileURLToPath(new URL('./skills/', import.meta.url));
const entry = (file) => lstatSync(file, { throwIfNoEntry: false });

// A host scanning this checkout must only discover the private launcher as
// "yoink". A standalone copy exposes the same portable text as its own entry.
const coreDir = join(root, 'yoink');
const installedName = (dir, file) => dir === coreDir && file === 'method.md' ? 'SKILL.md' : file;

function hasGuide(dir) {
  const skill = entry(join(dir, 'SKILL.md'));
  const method = dir === coreDir && entry(join(dir, 'method.md'));
  return !(skill && method) && (skill || method)?.isFile();
}

// Walk the release once. Never follow a link, merge a partial skill or replace
// a different file, even in one of the final folders.
function inspect(source, target) {
  const from = entry(source),
    to = entry(target);
  if (from.isFile())
    return Boolean(
      to?.isFile() && from.size === to.size && readFileSync(source).equals(readFileSync(target))
    );
  if (!from.isDirectory()) throw new Error('Use an extracted release without links.');
  const files = readdirSync(source);
  return (
    Boolean(to?.isDirectory() && files.length === readdirSync(target).length) &&
    files.every((file) => inspect(join(source, file), join(target, installedName(source, file))))
  );
}
function ensureFolder(dir) {
  const before = entry(dir);
  if (before && !before.isDirectory())
    throw new Error('Choose a project with ordinary folders for its skills. No links are followed.');
}

async function main() {
  const [host, project, ...flags] = process.argv.slice(2);
  const core = flags.includes('--core');
  const apply = flags.includes('--apply');
  const invalid = flags.some((flag) => !['--core', '--apply'].includes(flag));
  if (!Object.hasOwn(hosts, host) || !project || invalid || new Set(flags).size !== flags.length) {
    throw new Error('Usage: node install.mjs codex|claude-code PROJECT [--core] [--apply]');
  }
  const base = realpathSync(project);
  if (!entry(base).isDirectory()) throw new Error('Choose an existing project folder.');
  const dir = join(base, hosts[host], 'skills');
  for (const path of [root, join(base, hosts[host]), dir]) ensureFolder(path);
  const names = readdirSync(root)
    .filter((name) => /^yoink(?:-[a-z]+)?$/.test(name))
    .sort();
  if (names.length !== 12 || !names.includes('yoink')) throw new Error('Use the full Yoink release.');
  const selected = core ? ['yoink'] : names;
  const pending = [],
    conflicts = [];
  for (const name of selected) {
    const from = join(root, name),
      to = join(dir, name);
    if (
      !entry(from).isDirectory() ||
      !hasGuide(from) ||
      readdirSync(from, { recursive: true, withFileTypes: true }).some((f) => !f.isDirectory() && !f.isFile())
    ) {
      throw new Error('Incomplete skill or linked content in ' + name + '. Use the extracted release.');
    }
    if (!entry(to)) pending.push(name);
    else if (!inspect(from, to)) conflicts.push(name);
  }
  if (conflicts.length)
    throw new Error(
      'No files changed. Existing copies differ: ' + conflicts.join(', ') +
        '. See the upgrade steps in skills/yoink-setup/references/install.md.'
    );
  console.log(dir);
  console.log(pending.length + ' to add, ' + (selected.length - pending.length) + ' unchanged.');
  if (!apply) {
    console.log('Preview only. Append --apply to install and run the drawer example.');
    return;
  }
  if (pending.length) mkdirSync(dir, { recursive: true });
  for (const name of pending) {
    const target = join(dir, name);
    mkdirSync(target);
    const from = join(root, name);
    for (const file of readdirSync(from)) {
      cpSync(join(from, file), join(target, installedName(from, file)), {
        recursive: true, force: false, errorOnExist: true
      });
    }
    if (!inspect(from, target)) throw new Error('Check the copy of ' + name + '.');
  }
  console.log('Installed files verified. Running the project copy.');
  const { study, explain } = await import(pathToFileURL(join(dir, 'yoink', 'scripts', 'flick.mjs')).href);
  const result = study();
  console.log(explain(result));
  if (result.misses || !result.baselineMisses) throw new Error('The controlled example failed.');
  console.log(core
    ? 'Open a new agent session in the project and ask Yoink to study a reference.'
    : 'Open a new agent session in the project and ask it to use yoink-setup.');
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 2;
});
