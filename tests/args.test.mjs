import test from 'node:test';
import assert from 'node:assert/strict';
import { parseArgs } from '../scripts/lib/args.mjs';
import { YoinkError } from '../scripts/lib/errors.mjs';

const spec = { flags: { out: 'string', n: 'number', dry: 'boolean', url: 'list', json: 'boolean' }, alias: { o: 'out' } };

function usageError(fn, re) {
  assert.throws(fn, (err) => err instanceof YoinkError && err.exitCode === 2 && (!re || re.test(err.message)));
}

test('flags, positionals and defaults', () => {
  const r = parseArgs(['a', '--out', 'x', '--n', '3', '--dry', 'b'], spec);
  assert.deepEqual(r, { flags: { out: 'x', n: 3, dry: true, url: [], json: false }, positionals: ['a', 'b'], rest: [] });
});

test('--flag=value, lists repeat, aliases', () => {
  const r = parseArgs(['--out=a=b', '--url', 'u1', '--url=u2', '-o', 'y', '--n=-1.5'], spec);
  assert.equal(r.flags.out, 'y');
  assert.deepEqual(r.flags.url, ['u1', 'u2']);
  assert.equal(r.flags.n, -1.5);
});

test('-- ends option parsing; everything after it is rest', () => {
  const r = parseArgs(['--dry', '--', 'cmd', '--out', 'z', '--'], spec);
  assert.deepEqual(r.rest, ['cmd', '--out', 'z', '--']);
  assert.equal(r.flags.out, undefined);
  assert.deepEqual(r.positionals, []);
});

test('unknown flag, missing value, bad number: exit 2', () => {
  usageError(() => parseArgs(['--nope'], spec), /unknown flag --nope/);
  usageError(() => parseArgs(['-x'], spec), /unknown flag -x/);
  usageError(() => parseArgs(['--out'], spec), /needs a value/);
  usageError(() => parseArgs(['--out', '--dry'], spec), /needs a value/);
  usageError(() => parseArgs(['--n', 'abc'], spec), /number/);
  usageError(() => parseArgs(['--dry=maybe'], spec));
});

test('a negative number is a value, not a flag', () => {
  assert.deepEqual(parseArgs(['-5'], spec).positionals, ['-5']);
});
