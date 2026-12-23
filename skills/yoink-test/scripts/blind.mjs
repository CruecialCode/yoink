import { createHash, randomInt } from 'node:crypto';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const write = (name, bytes) => writeFileSync(name, bytes, { flag: 'wx', mode: 0o600 });
const json = (object) => JSON.stringify(object, null, 2) + '\n';
const safeExt = (ext) => /^\.[a-z0-9]{1,12}$/.test(ext);

function prepare(original, replica, folder) {
  const ext = extname(original).toLowerCase();
  if (!safeExt(ext) || ext !== extname(replica).toLowerCase())
    throw new Error('Use two exports with the same simple extension.');
  const files = [original, replica].map((path) => {
    const entry = statSync(path);
    if (!entry.isFile() || !entry.size || entry.size > 128 * 1024 ** 2)
      throw new Error('Use nonempty files up to 128 MiB.');
    return readFileSync(path);
  });
  const index = randomInt(2);
  if (index) files.reverse();
  const labels = ['A', 'B'];
  const key = { ext, reference: labels[index], hashes: files.map(digest) };
  mkdirSync(folder, { mode: 0o700 });
  mkdirSync(join(folder, 'view'), { mode: 0o700 });
  labels.forEach((label, i) => write(join(folder, 'view', label + ext), files[i]));
  write(join(folder, 'key.json'), json(key));
  console.log(
    'Show the reviewer only the two files inside view/. File contents and embedded metadata are unchanged.'
  );
  console.log('Keep this key commitment with your test plan:', digest(json(key)));
}

function reveal(folder, decision) {
  const verdict = readFileSync(decision, 'utf8').trim();
  if (!verdict) throw new Error('Record the reviewer’s choice and reason first.');
  const secret = readFileSync(join(folder, 'key.json'), 'utf8');
  const key = JSON.parse(secret);
  const labels = ['A', 'B'];
  if (!safeExt(key.ext) || !labels.includes(key.reference)) throw new Error('Invalid key.');
  for (const [i, label] of labels.entries()) {
    if (digest(readFileSync(join(folder, 'view', label + key.ext))) !== key.hashes[i])
      throw new Error('Specimen changed.');
  }
  const report = json({ verdict, reference: key.reference, commitment: digest(secret) });
  write(join(folder, 'report.json'), report);
  process.stdout.write(report);
}

try {
  const [action, ...args] = process.argv.slice(2);
  if (action === 'prepare' && args.length === 3) prepare(...args);
  else if (action === 'reveal' && args.length === 2) reveal(...args);
  else
    throw new Error(
      'Usage: node blind.mjs prepare reference replica new-folder   OR   node blind.mjs reveal folder verdict.txt'
    );
} catch (error) {
  console.error(error.code === 'EEXIST' ? 'That destination is already in use.' : error.message);
  process.exitCode = 2;
}
