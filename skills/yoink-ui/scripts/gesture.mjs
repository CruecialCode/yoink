// Compare a reversible preview with a committed change. Values are human annotations.
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';

function check(ok, reason) {
  if (!ok) throw new Error(reason);
}

function read(path, limit) {
  const stat = statSync(path);
  check(stat.isFile() && stat.size > 0 && stat.size <= limit, 'Expected a nonempty, bounded local file');
  return readFileSync(path);
}

function inspect(root, row, label) {
  check(typeof row.file === 'string' && row.file && !isAbsolute(row.file), label + ' needs a relative image path');
  const file = realpathSync(resolve(root, row.file));
  const path = relative(root, file);
  check(!isAbsolute(path) && path.split(sep)[0] !== '..', label + ' points outside the study');
  const b = read(file, 32 * 1024 * 1024);
  const header = b.subarray(0, 8).toString('hex');
  check(header === '89504e470d0a1a0a' || header.startsWith('ffd8ff'), label + ' needs PNG or JPEG evidence');
  const {dev, ino} = statSync(file, {bigint: true});
  return {hash: createHash('sha256').update(b).digest('hex'), fileId: dev + '/' + ino};
}

function pair(file) {
  const root = dirname(realpathSync(file));
  const study = JSON.parse(read(file, 1024 * 1024).toString('utf8'));
  check(typeof study?.field === 'string' && study.field.trim(), 'Name the state field you checked');
  const reserve = study.commit?.length === 4;
  const phases = reserve ? ['before', 'held', 'reserved', 'after'] : ['before', 'held', 'after'];
  const images = new Map();
  for (const branch of ['commit', 'cancel']) {
    const rows = study[branch];
    check(Array.isArray(rows) && rows.length === phases.length, branch + ' needs ' + phases.join(', '));
    const files = new Set();
    let end = -1;
    for (const [i, phase] of phases.entries()) {
      const row = rows[i];
      const label = branch + '.' + phase;
      check(row?.phase === phase, 'Expected ' + label);
      check(Number.isFinite(row.value) || (typeof row.value === 'string' && row.value.trim()), label + ' needs a value');
      check(typeof row.value === typeof study.commit[0].value, label + ' changed value type');
      const ms = row.ms;
      check(Array.isArray(ms) && ms.length === 2 && ms.every(Number.isFinite) &&
        ms[0] >= 0 && ms[1] >= ms[0], label + ' needs a capture interval in ms');
      check(ms[0] > end, label + ' overlaps or precedes the last capture');
      end = ms[1];
      const {hash, fileId} = inspect(root, row, label);
      check(!files.has(fileId), label + ' duplicates a capture within the same path');
      files.add(fileId);
      const prior = images.get(hash);
      // Only equivalent resting states can share a frame.
      const resting = phase === 'before' || phase === 'after';
      check(!prior || (resting && prior.resting && prior.value === row.value), label + ' duplicates other evidence');
      images.set(hash, { resting, value: row.value });
    }
    const baseline = study.commit[0].value;
    check(rows[0].value === baseline, 'Different baseline across the pair');
    check(rows[1].value === baseline, branch + ' changed the field while held');
    check((rows.at(-1).value !== baseline) === (branch === 'commit'), 'Unexpected ' + branch + ' outcome');
    if (reserve) check(rows[2].value === study.commit.at(-1).value, branch + ' reservation differs from committed value');
  }
  return {
    field: study.field, before: study.commit[0].value, after: study.commit.at(-1).value,
    changeWindowMs: [study.commit[1].ms[0], study.commit[2].ms[1]],
    ...(reserve && {
      reserved: study.commit[2].value,
      restoreWindowMs: [study.cancel[2].ms[0], study.cancel[3].ms[1]]
    }),
    scope: 'Visible values only. Check the images and intervals by eye. A visible change cannot prove durable commitment.'
  };
}

try {
  const [file, ...extra] = process.argv.slice(2);
  check(file && !extra.length, 'Usage: node gesture.mjs pair.json');
  console.log(JSON.stringify(pair(file), null, 2));
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
