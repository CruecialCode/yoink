import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  exists, ensureDir, readJson, writeJson, writeText, writeBytes, appendJsonl, readJsonl, sha256File, utcStamp,
} from '../scripts/lib/fsx.mjs';
import { tmpDir } from './_helpers.mjs';

const history = (dir) => (fs.existsSync(path.join(dir, '.history'))
  ? fs.readdirSync(path.join(dir, '.history')).flatMap((s) => fs.readdirSync(path.join(dir, '.history', s)).map((f) => `${s}/${f}`))
  : []);

test('utcStamp is a compact UTC stamp', () => {
  assert.match(utcStamp(), /^\d{8}T\d{6}Z$/);
  assert.equal(utcStamp(new Date('2026-12-09T23:58:01.123Z')), '20261209T235801Z');
});

test('identical bytes do nothing; different bytes move the old file to .history', () => {
  const dir = tmpDir();
  const f = path.join(dir, 'a.json');
  writeJson(f, { v: 1 });
  assert.equal(fs.readFileSync(f, 'utf8'), '{\n  "v": 1\n}\n');
  const mtime = fs.statSync(f).mtimeMs;
  const again = writeJson(f, { v: 1 });
  assert.equal(again.changed, false);
  assert.equal(fs.statSync(f).mtimeMs, mtime);
  assert.deepEqual(history(dir), []);

  const r = writeJson(f, { v: 2 });
  assert.equal(r.changed, true);
  const h = history(dir);
  assert.equal(h.length, 1);
  assert.match(h[0], /^\d{8}T\d{6}Z(-\d+)?\/a\.json$/);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, '.history', h[0]), 'utf8')), { v: 1 });
  assert.deepEqual(readJson(f), { v: 2 });

  writeJson(f, { v: 3 });
  assert.equal(history(dir).length, 2, 'a second change in the same second gets its own stamp folder');
});

test('writeText and writeBytes are versioned too', () => {
  const dir = tmpDir();
  const t = path.join(dir, 'sub', 'n.txt');
  writeText(t, 'one');
  writeText(t, 'one');
  writeText(t, 'two');
  assert.equal(fs.readFileSync(t, 'utf8'), 'two');
  assert.equal(history(path.join(dir, 'sub')).length, 1);
  const b = path.join(dir, 'b.bin');
  writeBytes(b, Buffer.from([1, 2, 3]));
  writeBytes(b, Buffer.from([1, 2, 3]));
  assert.equal(history(dir).length, 0);
  writeBytes(b, Buffer.from([4]));
  assert.equal(history(dir).length, 1);
});

test('readJson fallback, JSONL append and read, sha256, exists, ensureDir', () => {
  const dir = tmpDir();
  assert.deepEqual(readJson(path.join(dir, 'none.json'), { d: 1 }), { d: 1 });
  const l = path.join(dir, 'deep', 'log.jsonl');
  assert.deepEqual(readJsonl(l), []);
  appendJsonl(l, { a: 1 });
  fs.appendFileSync(l, '\n');
  appendJsonl(l, { a: 2 });
  assert.deepEqual(readJsonl(l), [{ a: 1 }, { a: 2 }]);
  const expected = crypto.createHash('sha256').update(fs.readFileSync(l)).digest('hex');
  assert.equal(sha256File(l), expected);
  assert.equal(exists(l), true);
  ensureDir(path.join(dir, 'x', 'y'));
  assert.equal(exists(path.join(dir, 'x', 'y')), true);
});
