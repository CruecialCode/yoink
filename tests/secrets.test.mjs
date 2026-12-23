import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scanText, scrubText, scrubJson, isForbiddenFile, shapeOf } from '../scripts/lib/secrets.mjs';
import { FAKE, tmpDir, yoink } from './_helpers.mjs';

const CASES = [
  ['authorization', () => 'Authorization: ' + FAKE.bearer()],
  ['authorization', () => 'Proxy-Authorization: Basic ' + 'dXNlcjpw' + 'YXNzd29yZA=='],
  ['cookie', () => 'Cookie: ' + FAKE.cookieValue() + '; theme=dark'],
  ['cookie', () => 'set-cookie: ' + FAKE.cookieValue() + '; Path=/; HttpOnly'],
  ['auth-header', () => 'x-api-key: ' + 'k3y' + 'Z'.repeat(20) + '9'],
  ['auth-header', () => 'X-CSRF-Token: ' + 'c5rf' + 'Q'.repeat(16) + '7'],
  ['bearer', () => 'curl with ' + FAKE.bearer()],
  ['jwt', () => 'id ' + FAKE.jwt()],
  ['private-key', () => FAKE.pem()],
  ['aws-access-key', () => 'aws ' + FAKE.aws()],
  ['github-token', () => 'tok ' + FAKE.github()],
  ['github-token', () => 'tok ' + 'github' + '_pat_' + 'A1'.repeat(15)],
  ['slack-token', () => 'slack ' + FAKE.slack()],
  ['google-api-key', () => 'g ' + FAKE.google()],
  ['openai-key', () => 'o ' + FAKE.openai()],
  ['anthropic-key', () => 'a ' + FAKE.anthropic()],
  ['stripe-key', () => 's ' + FAKE.stripe()],
  ['query-access_token', () => 'GET https://api.test/me?access_token=' + 'zz99' + 'y'.repeat(10) + '&page=2'],
  ['query-sig', () => 'https://cdn.test/a.png?sig=' + 'Ab12Cd34'],
  ['field-password', () => JSON.stringify({ password: 'hunter' + '2' })],
  ['field-client_secret', () => JSON.stringify({ client_secret: 'cs_' + 'w4'.repeat(7) })],
  ['field-api_key', () => 'API_KEY=' + 'abc123' + 'def456ghi'],
  ['field-session_token', () => 'session_token: ' + 'Zx9' + 'q'.repeat(12)],
  ['email', () => 'contact ' + FAKE.email()],
];

test('every secret shape is found, masked, and scrubbed', () => {
  for (const [kind, make] of CASES) {
    const text = `line one\n${make()}\nline three`;
    const found = scanText(text, 'f.txt');
    assert.equal(found.length, 1, `${kind}: ${JSON.stringify(found)}`);
    assert.equal(found[0].kind, kind);
    assert.equal(found[0].file, 'f.txt');
    assert.equal(found[0].line, 2);
    assert.match(found[0].preview, /^.{1,4}…$/);
    const scrubbed = scrubText(text);
    assert.equal(scrubbed.count, 1, kind);
    assert.match(scrubbed.text, new RegExp(`\\[REDACTED:${kind}\\]`));
    assert.deepEqual(scanText(scrubbed.text), [], `${kind} left behind: ${scrubbed.text}`);
    assert.equal(scrubText(scrubbed.text).count, 0, 'scrubbing twice changes nothing');
  }
});

test('the preview never holds the secret', () => {
  const secret = FAKE.github();
  const [f] = scanText(`x ${secret}`);
  assert.equal(f.preview, secret.slice(0, 4) + '…');
  assert.ok(!JSON.stringify(f).includes(secret.slice(4, 20)));
});

test('allowed emails, prose and code are not secrets', () => {
  const clean = [
    'Co-Authored-By: Claude <noreply@anthropic.com>',
    'mail someone@example.com, a@sub.example.org, ops@example.net, git@github.com:org/repo.git',
    'Header values, cookies, tokens and storage values are never written.',
    'The Authorization header carries a Bearer token.',
    'const token = computeToken(); const session = await openSession(id);',
    'auth: required',
    'password: <your password here>',
    'api_key = process.env.OPENAI_API_KEY',
    'see https://example.com/docs?key=value&code=<code>',
    '"tokens": "taste/tokens.json"',
    'Toasts animate with CSS transitions, not keyframes',
    'ask-ten-questions-for-the-team',
  ].join('\n');
  assert.deepEqual(scanText(clean), []);
});

test('isForbiddenFile', () => {
  for (const f of ['net.har', 'k.pem', 'AuthKey_X.p8', 'id.p12', 'c.pfx', 'server.key', 'login.keychain', '.env',
    '.env.local', 'a/b/.env.production', 'cookies.json', 'cookies-main.json', 'storage-state.json',
    'storage-state-admin.json', 'site-session-storage.json', 'local-storage-dump.txt']) {
    assert.equal(isForbiddenFile(f), true, f);
  }
  for (const f of ['.env.example', 'README.md', 'keys.md', 'env.js', 'cookie-banner.json', 'state.json', 'a.json']) {
    assert.equal(isForbiddenFile(f), false, f);
  }
});

function fakeHar() {
  return {
    log: {
      version: '1.2',
      creator: { name: 'test', version: '1' },
      entries: [{
        startedDateTime: '2026-12-09T23:58:01Z',
        request: {
          method: 'POST',
          url: 'https://api.acme.test/v1/items?access_token=' + 'q1w2e3r4t5y6' + '&page=2',
          headers: [
            { name: 'Authorization', value: FAKE.bearer() },
            { name: 'Cookie', value: FAKE.cookieValue() },
            { name: 'X-CSRF-Token', value: 'abc' },
            { name: 'Accept', value: 'application/json' },
          ],
          cookies: [{ name: 'sid', value: 'c00k1e' + 'v'.repeat(10) }],
          queryString: [{ name: 'access_token', value: 'q1w2e3r4t5y6' }, { name: 'page', value: '2' }],
          postData: {
            mimeType: 'application/json',
            text: JSON.stringify({ title: 'Buy milk', owner: FAKE.email(), password: 'pw' + '12345', tags: ['a', 'b'], n: 3 }),
          },
        },
        response: {
          status: 200,
          headers: [{ name: 'Set-Cookie', value: FAKE.cookieValue() + '; HttpOnly' }, { name: 'Content-Type', value: 'application/json' }],
          cookies: [{ name: 'sid', value: 'c00k1e' + 'v'.repeat(10) }],
          content: {
            mimeType: 'application/json',
            text: JSON.stringify({ items: [{ id: 1, name: 'x', done: false, meta: null }, { id: 2 }], token: FAKE.jwt() }),
          },
        },
      }],
    },
  };
}

const SECRETS = () => [FAKE.bearer().split(' ')[1], FAKE.cookieValue(), 'q1w2e3r4t5y6', 'c00k1e', FAKE.email(),
  'pw12345', FAKE.jwt()];

test('scrubJson on a HAR: cookies dropped, headers, query and bodies redacted', () => {
  const har = fakeHar();
  const out = scrubJson(har);
  const text = JSON.stringify(out);
  for (const s of SECRETS()) assert.ok(!text.includes(s), `left behind: ${s.slice(0, 6)}`);
  const req = out.log.entries[0].request;
  assert.deepEqual(req.cookies, []);
  assert.deepEqual(out.log.entries[0].response.cookies, []);
  assert.equal(req.headers[3].value, 'application/json');
  assert.equal(req.headers[2].value, '[REDACTED:auth-header]', 'sensitive header names redact at any length');
  assert.equal(req.queryString[1].value, '2');
  assert.match(req.url, /access_token=\[REDACTED/);
  assert.equal(JSON.parse(req.postData.text).title, 'Buy milk');
  assert.equal(har.log.entries[0].request.cookies.length, 1, 'input is not mutated');
});

test('scrubJson with shapes replaces JSON bodies by their shape', () => {
  const out = scrubJson(fakeHar(), { shapes: true });
  const e = out.log.entries[0];
  assert.deepEqual(JSON.parse(e.request.postData.text),
    { title: 'string', owner: 'string', password: 'string', tags: ['string'], n: 'number' });
  assert.deepEqual(JSON.parse(e.response.content.text),
    { items: [{ id: 'number', name: 'string', done: 'boolean', meta: 'null' }], token: 'string' });
  assert.deepEqual(shapeOf([]), []);
});

test('scrubJson on plain JSON redacts by key name and by value', () => {
  const out = scrubJson({
    user: { password: 'shortpw', apiKey: 'k'.repeat(4), authMode: 'oauth', author: 'Jane Smith', note: 'call ' + FAKE.github() },
    list: [{ session: 'abc' }, { sessionid: 'abc' }],
    count: 3,
  });
  assert.equal(out.user.password, '[REDACTED:field-password]');
  assert.equal(out.user.apiKey, '[REDACTED:field-apikey]', 'an exact name redacts at any length');
  assert.equal(out.user.authMode, 'oauth', 'a broad name needs 12 characters');
  assert.equal(out.user.author, 'Jane Smith');
  assert.equal(out.user.note, 'call [REDACTED:github-token]');
  assert.equal(out.list[0].session, 'abc', 'a short session label is public');
  assert.equal(out.list[1].sessionid, '[REDACTED:field-sessionid]');
  assert.equal(out.count, 3);
});

test('Y scrub reports, then --write leaves no secret behind', () => {
  const dir = tmpDir();
  const harFile = path.join(dir, 'raw', 'net.har');
  fs.mkdirSync(path.dirname(harFile));
  fs.writeFileSync(harFile, JSON.stringify(fakeHar(), null, 2));
  const txt = path.join(dir, 'notes.txt');
  fs.writeFileSync(txt, `ok line\nkey ${FAKE.openai()}\n${FAKE.pem()}\nmail ${FAKE.email()}\n`);
  const bin = path.join(dir, 'shot.png');
  fs.writeFileSync(bin, Buffer.concat([Buffer.from([0x89, 0x50, 0, 0]), Buffer.from(FAKE.github())]));
  fs.mkdirSync(path.join(dir, '.git'));
  fs.writeFileSync(path.join(dir, '.git', 'x'), FAKE.github());

  let r = yoink(['scrub', dir]);
  assert.equal(r.code, 1);
  assert.match(r.stdout, /notes\.txt:2 openai-key s/);
  assert.match(r.stdout, /notes\.txt:3 private-key/);
  assert.match(r.stdout, /net\.har:\d+ authorization/);
  for (const s of SECRETS()) assert.ok(!r.stdout.includes(s), 'report holds no secret');
  assert.doesNotMatch(r.stdout, /shot\.png|\.git/);

  r = yoink(['scrub', dir, '--write', '--shapes']);
  assert.equal(r.code, 0, r.stderr);
  const har = fs.readFileSync(harFile, 'utf8');
  const notes = fs.readFileSync(txt, 'utf8');
  for (const s of [...SECRETS(), FAKE.openai(), 'MMMMMMMM']) {
    assert.ok(!har.includes(s) && !notes.includes(s), `left behind: ${s.slice(0, 6)}`);
  }
  assert.match(notes, /^ok line\nkey \[REDACTED:openai-key\]\n\[REDACTED:private-key\]\nmail \[REDACTED:email\]\n$/);
  const parsed = JSON.parse(har);
  assert.equal(parsed.log.entries[0].response.content.text, JSON.stringify({ items: [{ id: 'number', name: 'string', done: 'boolean', meta: 'null' }], token: 'string' }));
  assert.ok(!fs.existsSync(path.join(dir, '.history')), 'a scrub keeps no copy of what it removed');
  assert.ok(fs.readFileSync(bin).includes(Buffer.from(FAKE.github())), 'binary files are skipped');

  r = yoink(['scrub', dir]);
  assert.equal(r.code, 0, r.stdout);
  assert.equal(yoink(['scrub', path.join(dir, 'missing')]).code, 2);
});

test('Y scrub handles JSONL line by line', () => {
  const dir = tmpDir();
  const f = path.join(dir, 'net.jsonl');
  fs.writeFileSync(f, JSON.stringify({ url: '/a', cookie: FAKE.cookieValue() }) + '\n' + JSON.stringify({ url: '/b' }) + '\n');
  const r = yoink(['scrub', f, '--json']);
  assert.equal(r.code, 1);
  assert.deepEqual(JSON.parse(r.stdout).findings.map((x) => [x.line, x.kind]), [[1, 'cookie']]);
  assert.equal(yoink(['scrub', f, '--write']).code, 0);
  const lines = fs.readFileSync(f, 'utf8').split('\n');
  assert.deepEqual(JSON.parse(lines[0]), { url: '/a', cookie: '[REDACTED:cookie]' });
  assert.equal(lines[1], JSON.stringify({ url: '/b' }));
});

test('a short public session label is not a secret; a long random session value is', async () => {
  const { scanText } = await import('../scripts/lib/secrets.mjs');
  assert.deepEqual(scanText(`cua-driver call click '{"pid":844,"session":"yoink"}'\n`, 'x.md'), []);
  const long = 'a9' + 'f3c1'.repeat(8) + 'Zq7';
  assert.equal(scanText(`{"session":"${long}"}\n`, 'x.json').length, 1);
});

test('design tokens and authors are not secrets; a real token under the same key still is', async () => {
  const { scanText, scrubJson } = await import('../scripts/lib/secrets.mjs');
  const clean = JSON.stringify({ token: '--radius-panel', other: { token: 'color.ground' }, author: 'claude-opus-5-5', authors: ['gemini-4-neon-preview'] }, null, 2);
  assert.deepEqual(scanText(clean, 'digest.json'), []);
  const out = scrubJson(JSON.parse(clean));
  assert.equal(out.token, '--radius-panel');
  assert.equal(out.author, 'claude-opus-5-5');
  const real = 'tk' + '9f3a'.repeat(6) + 'Qz';
  assert.equal(scanText(JSON.stringify({ token: real }), 'x.json').length, 1);
  assert.equal(scanText(JSON.stringify({ token: 'ab' + 'cd' + '1234' }), 'x.json').length, 1, 'a short token with digits is still a token');
  assert.equal(scanText(JSON.stringify({ auth_token: real }), 'x.json').length, 1);
  assert.equal(scanText(JSON.stringify({ authorization: 'Bearer ' + real }), 'x.json').length, 1);
});
