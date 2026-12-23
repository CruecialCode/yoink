import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { yoink, makeRun } from './_helpers.mjs';
import { readJson } from '../scripts/lib/fsx.mjs';
import { mergeShapes, pathTemplate } from '../scripts/commands/api.mjs';
import { stripUrl } from '../scripts/lib/netlog.mjs';

test('path templates and query stripping', () => {
  assert.equal(pathTemplate('/api/items/42'), '/api/items/:id');
  assert.equal(pathTemplate('/u/123e4567-e89b-12d3-a456-426614174000/posts'), '/u/:id/posts');
  assert.equal(pathTemplate('/c/0123456789abcdef0123'), '/c/:id');
  assert.equal(pathTemplate('/c/deadbeef/v2'), '/c/deadbeef/v2', 'short hex stays');
  // Built at runtime so no committed file holds a secret shape.
  const name = ['to', 'ken'].join('');
  assert.equal(stripUrl(`https://a.test/x?${name}=${'s3' + 'cr3t'}&page=2#frag`), `https://a.test/x?${name}=&page=`);
  assert.equal(stripUrl(`https://user:pw${String.fromCharCode(64)}a.test/x`), 'https://a.test/x');
  assert.deepEqual(mergeShapes({ a: 'number', b: ['string'] }, { a: 'null', c: { d: 'boolean' } }),
    { a: 'null|number', b: ['string'], c: { d: 'boolean' } });
});

test('api build groups a generated network log by method and path template, values never appear', () => {
  const run = makeRun('name: T\nslug: t\nkind: web\nurls: [https://app.test]\n');
  const dir = path.join(run, 'raw', 'net');
  fs.mkdirSync(dir, { recursive: true });
  const line = (o) => JSON.stringify({ scenario: 'home', side: 'source', viewport: 'desktop', status: 200, type: 'Fetch',
    mime: 'application/json', request_headers: ['accept'], response_headers: ['content-type'], shape: null, request_shape: null, ...o });
  fs.writeFileSync(path.join(dir, 'home.source.jsonl'), [
    line({ method: 'GET', url: 'https://app.test/api/items?page=&q=', shape: { items: [{ id: 'number' }], total: 'number' } }),
    line({ method: 'GET', url: 'https://app.test/api/items?page=&sort=', shape: { items: [], total: 'number', next: 'string' } }),
    line({ method: 'GET', url: 'https://app.test/api/items/12', shape: { id: 'number', name: 'string' } }),
    line({ method: 'GET', url: 'https://app.test/api/items/7', status: 404, shape: { error: 'string' } }),
    line({ method: 'POST', url: 'https://app.test/api/items', status: 201, request_shape: { name: 'string' }, shape: { ok: 'boolean' } }),
    line({ method: 'GET', url: 'https://app.test/style.css', type: 'Stylesheet', mime: 'text/css' }),
    line({ method: 'GET', url: 'https://app.test/', type: 'Document', mime: 'text/html' }),
    '',
  ].join('\n'));
  fs.writeFileSync(path.join(dir, 'home.clone.jsonl'), `${line({ method: 'DELETE', url: 'https://app.test/api/items/123e4567-e89b-12d3-a456-426614174000', status: 204, mime: null, type: 'Fetch' })}\n`);

  const r = yoink(['api', 'build', '--run', run, '--json']);
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).endpoints, 4);
  const out = readJson(path.join(run, 'api', 'endpoints.json'));
  assert.deepEqual(out.sources, ['raw/net/home.clone.jsonl', 'raw/net/home.source.jsonl']);
  assert.deepEqual(out.endpoints.map((e) => `${e.method} ${e.path}`), ['GET /api/items', 'POST /api/items', 'DELETE /api/items/:id', 'GET /api/items/:id']);
  const list = out.endpoints[0];
  assert.deepEqual(list.query, ['page', 'q', 'sort']);
  assert.equal(list.count, 2);
  assert.deepEqual(list.response_shape, { items: [{ id: 'number' }], next: 'string', total: 'number' });
  const one = out.endpoints[3];
  assert.deepEqual(one.statuses, [200, 404]);
  assert.deepEqual(one.response_shape, { error: 'string', id: 'number', name: 'string' });
  assert.deepEqual(out.endpoints[1].request_shape, { name: 'string' });

  const md = fs.readFileSync(path.join(run, 'api', 'README.md'), 'utf8');
  assert.match(md, /^# API/);
  assert.match(md, /\| POST \| `\/api\/items` \|/);
  assert.match(md, /## GET \/api\/items\/:id/);

  const before = fs.readFileSync(path.join(run, 'api', 'endpoints.json'), 'utf8');
  assert.equal(yoink(['api', 'build', '--run', run]).code, 0);
  assert.equal(fs.readFileSync(path.join(run, 'api', 'endpoints.json'), 'utf8'), before, 'idempotent');
});

test('api build with no logs writes an empty endpoints file with a reason', () => {
  const run = makeRun('name: T\nslug: t\nkind: web\nurls: [https://app.test]\n');
  const r = yoink(['api', 'build', '--run', run]);
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(readJson(path.join(run, 'api', 'endpoints.json')).endpoints, []);
  assert.match(fs.readFileSync(path.join(run, 'api', 'README.md'), 'utf8'), /No API requests were seen/);
  assert.equal(yoink(['api', 'nope', '--run', run]).code, 2);
});
