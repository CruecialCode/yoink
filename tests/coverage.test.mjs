import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { FAKE, makeRun, yoink } from './_helpers.mjs';

const privateQuery = key => new URLSearchParams({ [key]: 'PRIVATE' }).toString();

function run() {
  const dir = makeRun('name: Fixture\nslug: fixture\nkind: web\n');
  fs.mkdirSync(path.join(dir, 'raw'), { recursive: true });
  const put = (name, value) => {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const bytes = typeof value === 'string' ? value : JSON.stringify(value);
    fs.writeFileSync(file, bytes);
    return { file: name, sha256: createHash('sha256').update(bytes).digest('hex') };
  };
  const command = (expected, ...args) => {
    const r = yoink([...args, '--run', dir, '--json']);
    assert.equal(r.code, expected, r.stderr + r.stdout.slice(0, 280));
    return r.code === 2 ? r : JSON.parse(r.stdout);
  };
  return { put, command, dir };
}

test('inventory finds custom playback IDs, lazy images, inline media and fragments without retaining query secrets', () => {
  const { put, command } = run();
  const page = { id: 'release', url: 'https://example.test/features#editor', file: 'raw/source.html', images: true };
  put('recon/source-pages.json', { pages: [page] });
  put(page.file, '<section id="editor"><h2>Fix <em>a</em> field</h2><mux-player playback-id="abcDEF"></mux-player>' +
    '<picture><source srcset="/still 1x, /still-2 2x"><img data-src="/no-extension"></picture>' +
    '<video poster="/cover"><source src="/play.mp4?' + privateQuery('token') + '"></video>' +
    '<script>let x = {videoId:"item555", src:"https://video.test/file.m3u8?' + privateQuery('key') + '"}</script>' +
    '<iframe data-src="https://example.test/player?' + privateQuery('id') + '"></iframe>' +
    '<a href="https://youtube.com/watch?v=abc1234&amp;t=5">watch</a><x-player></x-player></section>');
  const scan = command(0, 'coverage', 'scan');
  const labels = scan.pages[0].items.map(i => i.label);
  for (const label of ['editor', 'Fix a field', 'playback-id=abcDEF', 'videoId=item555',
    'https://example.test/no-extension', 'https://example.test/still-2', 'https://example.test/cover',
    'https://example.test/play.mp4', 'https://youtube.com/embed/abc1234', 'https://video.test/file.m3u8']) {
    assert.ok(labels.includes(label), label);
  }
  assert.equal(scan.pages[0].items.filter(i => i.kind === 'unresolved').length, 1);
  assert.doesNotMatch(JSON.stringify(scan), /PRIVATE/);
  put('recon/source-pages.json', { pages: [{ ...page, anchors: ['missing'] }] });
  assert.match(command(1, 'coverage', 'scan').errors.join(), /missing requested fragment/);
});

test('a film requires ordered distinct frames and a matching source, test and native readback', () => {
  const { put, command } = run();
  const file = 'raw/demo.html';
  put('recon/source-pages.json', { pages: [{ id: 'demo', url: 'https://example.test/demo', file }] });
  put(file, '<video src="demo.mov"></video>');
  const [src] = command(0, 'coverage', 'scan').pages;
  const a = { t: 0, ...put('raw/a.png', 'frame A') }, b = { t: 2.5, ...put('raw/b.png', 'frame B') };
  const record = { page_sha256: src.sha256, kind: 'observed', note: 'The outline returns after dismissing help',
    checks: [{ row: 'toggle', expect: 'Closing help restores the pinned outline' }] };
  const review = moments => put('recon/source-review.json', { [src.items[0].id]: record, [src.items[1].id]: { ...record, moments } });
  const check = (code, stage) => command(code, 'coverage', 'check', '--stage', String(stage));
  review([a, { ...a, t: 2.5 }]);
  assert.match(check(1, 1).issues.join(), /timed evidence/);
  review([b, a]);
  check(1, 1);
  review([a, b]);
  check(0, 1);
  put('parity-ledger.json', { rows: [{ id: 'toggle', status: 'open' }] });
  check(0, 7);
  check(1, 8);
  put('parity-ledger.json', { rows: [{ id: 'toggle', status: 'matched', clone: { evidence: ['capture'] } }] });
  assert.equal(check(0, 8).counts.proven, 2);
  put('raw/a.png', 'changed');
  check(1, 1);
  put(file, '<video src="demo.mov"></video> changed');
  assert.match(check(1, 1).issues.join(), /source changed/);
});

test('help traversal superposes roots, nested collections, body links, related links and search with separate evidence states', () => {
  const { put, command } = run();
  const base = 'https://help.example.test/en/';
  const captures = [];
  function page(key, params) {
    const file = 'raw/' + key + '.json';
    if (!captures.includes(file)) captures.push(file);
    put(file, { title: key, when: '2026-06-04', body: 'Help', url: base + key, all: [], ...params });
  }
  page('home', { url: base, all: [['Topics', 'collections/8-topics', 'related']] });
  page('collections/8', { body: '2 articles', all: [['First', '/en/articles/8-a', 'related'], ['Nested', '/en/collections/9', 'related']] });
  page('collections/9', { body: '1 article', all: [['Parent', '/en/collections/8', 'nav'], ['Second', '/en/articles/11', 'related']] });
  page('articles/8', { article: true, all: [['old title', '/en/articles/11-two#one', 'body'], ['outside', '/en-GB/articles/1', 'body']] });
  put('map.xml', '<urlset><url><loc>http://help.example.test/en/articles/8-first</loc></url></urlset>');
  const refresh = () => put('recon/help-pages.json', { roots: [base], sitemaps: ['map.xml'], search: [base + 'articles/20'], captures });
  refresh();
  const scan = code => command(code, 'help-map', 'scan');
  const pending = scan(1);
  assert.equal(pending.frontier.length, 2);
  assert.equal(pending.frontier.find(f => f.key.endsWith('/11')).origins.length, 2);
  assert.match(pending.issues.join(), /lists 2, reached 1/);
  page('articles/11', { article: true, all: [['Related', '/en/articles/22', 'related']] });
  page('articles/20', { article: true });
  page('articles/22', { state: 'gone', reason: 'Rendered article no longer exists' });
  refresh();
  const full = scan(0);
  assert.equal(full.counts.articles, 3);
  assert.deepEqual(full.outside_tree, ['help.example.test/en/articles/20']);
  assert.equal(full.outside_sitemap.length, 2);
  assert.equal(full.gone.length, 1);
  assert.equal(full.pages['help.example.test/en/collections/9'].members.length, 1);
  page('articles/11', { requested: base + 'articles/30', article: true });
  assert.match(scan(1).issues.join(), /wrong route/);
});

test('article reviews cover every line and media position, reopen on source change and require a matching row', () => {
  const { put, command } = run();
  const url = 'https://example.test/docs';
  const key = 'example.test/docs/articles/3';
  put('recon/help-pages.json', { roots: [url], captures: ['home', 'page'] });
  put('home', { url, when: 'today', title: 'Docs', body: 'Start', all: [['x', '/docs/articles/3', 'related']] });
  const doc = { url: 'https://' + key, when: 'today', article: true, title: 'Topic', body: 'One\n\nTwo', all: [], media: [['img', '', '/shot']] };
  put('page', doc);
  const src = command(0, 'help-map', 'scan').pages[key];
  put('parity-ledger.json', { rows: [{ id: 'topic', status: 'open' }] });
  const part = { role: 'author', action: 'Close preview', effect: 'view', rows: ['topic'], expect: 'Preview closes without committing changes', lines: [1, 2] };
  const review = change => put('recon/help-review.json', { [key]: { sha256: src.sha256, parts: [{ ...part, ...change }] } });
  const check = (code, stage) => command(code, 'help-map', 'check', '--stage', String(stage));
  review({});
  assert.match(check(1, 7).issues.join(), /uncovered/);
  review({ media: [1], lines: [2, 2] });
  check(1, 7);
  review({ media: [1] });
  check(0, 7);
  check(1, 8);
  put('page', { ...doc, body: 'One\nChanged' });
  assert.match(check(1, 7).issues.join(), /content changed/);
});

test('extensionless image demos require decoding, timed judgments and fresh bytes at the same URL', () => {
  const { put, command } = run();
  const root = 'https://example.test/help';
  const key = 'example.test/help/articles/1';
  const image = 'cdn.example.test/media/4321';
  put('recon/help-pages.json', { roots: [root], renderedArticles: true, captures: ['home', 'page'] });
  put('home', { url: root, when: 'now', title: 'Help', body: 'Index', all: [['Topic', '/help/articles/1', 'body']] });
  put('page', { url: 'https://' + key, article: true, when: 'now', title: 'Topic', heading: 'Topic',
    all: [], body: 'Select an option', closed: 0, details: [], media: [['img', '', 'https://' + image]] });
  const doc = command(0, 'help-map', 'scan').pages[key];
  const check = (code, stage) => command(code, 'help-map', 'check', '--stage', String(stage));
  assert.match(check(1, 1).issues.join(), /decoded image/);
  const { file, sha256 } = put('timing', [{ i: 0, ms: 0, delay: 100 }, { i: 1, ms: 100, delay: 35 }]);
  const asset = { sha256: 'e'.repeat(64), frames: 2, timeline: file, timeline_sha256: sha256 };
  const inventory = overrides => put('recon/help-images.json', { [image]: { ...asset, ...overrides } });
  inventory({ frames: 3 });
  assert.match(check(1, 1).issues.join(), /timeline/);
  inventory({ timeline_sha256: 'f'.repeat(64) });
  check(1, 1);
  inventory({});
  assert.equal(check(0, 1).counts.animations, 1);
  put('parity-ledger.json', { rows: [{ id: 'choice', status: 'matched', clone: { evidence: ['proof'] } }] });
  const part = { role: 'author', action: 'Choose an option', effect: 'view', rows: ['choice'], lines: [1, 1], media: [1], expect: 'Selection changes only the active row' };
  function review(motion) {
    put('recon/help-review.json', { [key]: { sha256: doc.sha256, parts: [{ ...part, motion }] } });
  }
  review([]);
  assert.match(check(1, 7).issues.join(), /interaction review/);
  const record = { position: 1, frames: [0, 1], sha256: asset.sha256 };
  review([{ ...record, frames: [0, 0] }]);
  check(1, 7);
  review([record]);
  check(0, 7);
  assert.equal(check(1, 8).counts.proven, 0);
  inventory({ sha256: 'c'.repeat(64) });
  assert.match(check(1, 7).issues.join(), /stale motion/);
  inventory({ frames: 3, partial: 'Failed on frame two' });
  assert.equal(check(0, 7).counts.limited_images, 1);
  assert.match(check(1, 8).issues.join(), /incomplete image/);
  inventory({ blocked: 'File could not be retrieved' });
  assert.equal(check(0, 1).counts.limited_images, 1);
});

test('rendered article inventories reject early titles and lost disclosure content', () => {
  const { put, command } = run();
  const root = 'https://example.test/en';
  const url = root + '/articles/1';
  put('recon/help-pages.json', { roots: [root], renderedArticles: true, captures: ['home', 'page'] });
  put('home', { url: root, when: 'today', title: 'Home', body: 'Docs', all: [['Topic', url, 'body']] });
  const page = { url, when: 'today', title: 'Versions | Docs', heading: 'Versions', article: true,
    body: 'Versions', all: [], details: [], closed: 0 };
  function scan(code, edit) {
    put('page', { ...page, ...edit });
    return command(code, 'help-map', 'scan');
  }
  assert.match(scan(1, {}).issues.join(), /no rendered content/);
  assert.match(scan(1, { heading: 'Previous topic' }).issues.join(), /disagrees/);
  assert.match(scan(1, { body: 'Ready', closed: 1 }).issues.join(), /unexamined/);
  assert.match(scan(1, { body: 'Ready', details: undefined }).issues.join(), /inventory/);
  const details = [['When?', 'When? On release']];
  assert.match(scan(1, { body: 'When?', details }).issues.join(), /answer missing/);
  assert.match(scan(1, { body: 'When?', details: [['When?', 'When?']] }).issues.join(), /answer missing/);
  const p = scan(0, { body: 'When?\nOn release', details }).pages['example.test/en/articles/1'];
  assert.equal(p.disclosures, 1);
  assert.notEqual(scan(0, { body: 'When?\nOn release' }).pages['example.test/en/articles/1'].sha256, p.sha256);
  scan(0, { media: [['img', '', '/diagram']] });
});

test('never read outside a study through a relative path or symlink', () => {
  const { put, command, dir } = run();
  fs.symlinkSync(path.join(dir, '..'), path.join(dir, 'escape'));
  for (const file of ['../other', 'escape/other', path.join(dir, 'target.yaml')]) {
    put('recon/source-pages.json', { pages: [{ id: 'test', file, url: 'https://example.test/' }] });
    command(2, 'coverage', 'scan');
  }
});

test('help-split assigns every reachable and search-only article once and keeps evidence separate', () => {
  const { dir, command, put } = run();
  const url = 'https://help.example.test/en/';
  const key = n => 'help.example.test/en/articles/' + n;
  const first = { title: 'Start', when: 'now', article: true, url: url + 'articles/4-name',
    body: 'Choose a\u00a0file.\r\n \nSubmit.\u200b', all: [['Again', '/en/articles/5-again', 'body']],
    media: [['iframe', '', 'https://video.example.test/watch?' + privateQuery('token')]] };
  put('recon/help-pages.json', { roots: [url], captures: ['home', 'first', 'next', 'outside'],
    search: [url + 'articles/6'] });
  put('home', { title: 'Help', when: 'now', body: 'Home', url, all: [['Start', '/en/articles/4', 'body']] });
  put('first', first);
  put('next', { title: 'Again', when: 'now', body: 'Open again.', url: url + 'articles/5', article: true, all: [] });
  put('outside', { title: 'Elsewhere', when: 'now', body: 'Read the notice.', url: url + 'articles/6', article: true, all: [] });
  put('tree/ui/reader', 'open\nchoose\n');
  put('tree/jobs/send', 'submit\n');
  put('tree/ui/.cache/generated', 'ignored');
  const common = ['--code', path.join(dir, 'tree'), '--round', 'alpha'];
  const plan = ['help-split', 'plan', ...common, '--workers', '2', '--source', 'ui', '--source', 'jobs/send'];
  const collect = code => command(code, 'help-split', 'collect', ...common);
  command(2, ...plan, '--source', 'jobs/missing');
  fs.symlinkSync('jobs', path.join(dir, 'tree/indirect'));
  command(2, ...plan, '--source', 'indirect/send');
  const data = command(0, ...plan);
  assert.equal(data.basis, 'static');
  assert.deepEqual([data.articles, data.lines, data.media, data.files], [3, 4, 1, 2]);
  assert.deepEqual(data.owners.map(o => o.articles), [[key(4)], [key(5), key(6)]]);
  const root = 'recon/code-alpha/';
  const text = fs.readFileSync(path.join(dir, root, 'review-1/source.txt'), 'utf8');
  assert.match(text, /1 Choose a file\.\n2 Submit\./);
  assert.doesNotMatch(text, /PRIVATE/);
  command(2, ...plan);
  assert.equal(collect(1).gaps.length, 3);
  const row = [key(4), '1', 'wired', 'reader', 'Choose', 'ui/reader:2', '-', '-'].join('\t');
  const gap = [key(4), '2', 'missing', 'reader', 'Submit', '-', 'No client path to the job', 'P1'].join('\t');
  put(root + 'review-1/coverage.tsv', row + '\n' + row + '\n' + gap.replace('missing', 'partial'));
  put(root + 'review-2/coverage.tsv', [key(5) + '\t1\twired\treader\tReopen\tui/reader:1\t-\t-',
    key(6) + '\t1\tcontext\t-\tNotice\t-\tPolicy text\t-'].join('\n'));
  const bad = collect(1);
  assert.deepEqual(bad.gaps[0].missing, [2]);
  assert.match(bad.issues.join(), /duplicate.*missing code reference/);
  put(root + 'review-1/coverage.tsv', [row, gap.replace('missing', 'retired')].join('\n'));
  assert.match(collect(1).issues.join(), /unexpected priority for retired/);
  put(root + 'review-1/coverage.tsv', [row, gap].join('\n'));
  const result = collect(0);
  assert.equal(result.rows.length, 4);
  assert.equal(result.counts.wired, 2);
  assert.equal(result.counts.missing, 1);
  assert.equal(fs.existsSync(path.join(dir, 'recon/help-review.json')), false);
  put('tree/ui/new', 'changed scope');
  assert.deepEqual(collect(1).recheck, [result.rows.find(r => r.state === 'missing').key]);
  put('tree/ui/reader', 'new\n');
  const changed = collect(1);
  assert.equal(changed.recheck.length, 3);
  assert.deepEqual(changed.changed, ['ui/new', 'ui/reader']);
  fs.unlinkSync(path.join(dir, 'tree/jobs/send'));
  assert.deepEqual(collect(1).changed, ['jobs/send', 'ui/new', 'ui/reader']);
  put(root + 'review-2/source.txt', 'edited outside the original packet');
  put('first', { ...first, body: first.body + '\nRetry.' });
  const stale = collect(1);
  assert.match(stale.issues.join(), /changed or unavailable/);
  assert.match(stale.issues.join(), /source packet changed/);
  assert.equal(stale.recheck.length, 4);
});

test('Help turns source omissions into work on resume, including demos and newly added lines', () => {
  const { put, command, dir } = run();
  const root = 'https://help.example.test/en/';
  const key = 'help.example.test/en/articles/42';
  const article = { url: root + 'articles/42-import', when: 'now', title: 'Import', article: true, all: [],
    body: 'Choose a file.\nSubmit a recording.\nReview it after reopening.',
    media: [['img', '', '/upload.png'], ['iframe', 'Flow', 'https://www.loom.com/embed/ff?' + new URLSearchParams({ secret: 'LEAK' })]] };
  put('recon/help-pages.json', { roots: [root], captures: ['a', 'b', 'c'] });
  put('a', { url: root, when: 'now', title: 'Help', body: 'Help', all: [['Create', 'collections/4', 'body']] });
  put('b', { url: root + 'collections/4-create', when: 'now', title: 'Create', body: '1 article',
    all: [['Upload', '/en/articles/42', 'body']] });
  put('c', article);
  const next = (...args) => command(0, 'help-map', 'next', ...args);
  const q = next('--collection', root + 'collections/4-create');
  assert.equal(q.queue.length, 5);
  assert.equal(q.queue[1].text, 'Submit a recording.');
  assert.equal(q.queue[4].media[0].position, 2);
  assert.doesNotMatch(JSON.stringify(q), /LEAK/);
  assert.equal(command(0, 'status').help.open, 5);
  assert.equal(next('--article', article.url + '#body').queue[1].file, 'c');
  command(2, 'help-map', 'next', '--article', '900');
  const rows = ['file'];
  put('parity-ledger.json', { rows: [{ id: 'file', status: 'matched', clone: { evidence: ['shot'] } }] });
  const record = { lines: [1, 1], rows, media: [1], action: 'Pick a local upload', role: 'author', effect: 'view',
    expect: 'Preview appears before the transfer' };
  put('recon/help-review.json', { [key]: { sha256: q.queue[0].source, parts: [record] } });
  const open = next('--stage', '7', '--article', '42');
  assert.equal(open.queue.length, 3);
  assert.equal(open.queue[0].text, 'Submit a recording.');
  assert.ok(next('--row', 'file').queue.some(item => item.action === record.action));
  put('c', { ...article, body: 'A different first step\n' + article.body });
  const changed = next();
  assert.equal(changed.queue.length, 6);
  assert.match(changed.queue[0].reason, /changed/);
  assert.equal(changed.counts.mapped, 0);
  assert.deepEqual(next('--row', 'file').queue, changed.queue);
  assert.doesNotMatch(yoink(['help-map', 'next', '--run', dir]).stdout, /Submit a recording/);
});

test('an option, screenshot or sibling success cannot prove a Help action on the wrong build or without its readback', () => {
  const { put, command } = run();
  const root = 'https://example.test/help';
  const key = 'example.test/help/articles/1';
  put('recon/help-pages.json', { roots: [root], captures: ['home', 'doc'] });
  put('home', { url: root, when: 'now', title: 'Help', body: 'Index', all: [['Topic', '/help/articles/1', 'body']] });
  put('doc', { url: 'https://' + key, article: true, title: 'Submit', when: 'now', all: [],
    body: 'Send text, or send a recording for review.' });
  const source = command(0, 'help-map', 'scan').pages[key].sha256;
  const check = code => command(code, 'help-map', 'check', '--stage', '8');
  const parts = ['text', 'recording'].map(name => ({ role: 'learner', action: 'Send a ' + name, effect: 'save',
    lines: [1, 1], rows: ['submit'], expect: 'The saved ' + name + ' is pending on reopen' }));
  const write = () => put('recon/help-review.json', { [key]: { sha256: source, parts } });
  write();
  const clone = { evidence: [{ type: 'shot', ref: 'button.png' }] };
  put('button.png', 'button');
  const ledger = () => put('parity-ledger.json', { rows: [{ id: 'submit', status: 'matched', clone }] });
  ledger();
  assert.equal(check(1).counts.proven, 0);
  const queue = command(0, 'help-map', 'next').queue;
  assert.equal(queue.length, 2);
  assert.notEqual(queue[0].case, queue[1].case);
  const manifest = put('candidate', { components: { binary: 'a'.repeat(64), ui: 'b'.repeat(64) } });
  const target = manifest.sha256;
  const receipts = {};
  const update = () => put('recon/help-proof.json', { manifest, target, receipts });
  const record = (i, changes = {}) => {
    const id = queue[i].case;
    const events = ['input', 'result', 'reopen'].map((event, t) => ({
      event, t, actor: 'A', object: 'draft' + i, observed: event + ' for case ' + i,
      ...put('trace' + i + '-' + t, { i, event, t }) }));
    receipts[id] = put('receipt' + i, { case: id, target, passed: true, events, ...changes });
    update();
    return events;
  };
  record(0);
  assert.equal(check(1).counts.executed, 0, 'trace must be linked on the ledger row');
  clone.evidence.push({ type: 'trace', ref: 'receipt0' }, { type: 'trace', ref: 'receipt1' });
  ledger();
  assert.equal(check(1).counts.executed, 1);
  receipts[queue[1].case] = receipts[queue[0].case];
  update();
  assert.equal(check(1).counts.executed, 1);
  const events = record(1, { passed: false });
  assert.equal(check(1).counts.executed, 1);
  record(1, { target: 'b'.repeat(64) });
  assert.equal(check(1).counts.executed, 1);
  record(1, { events: events.slice(0, 2) });
  assert.equal(check(1).counts.executed, 1);
  record(1, { events: events.map((e,i) => i === 2 ? { ...e, object: 'other' } : e) });
  assert.equal(check(1).counts.executed, 1);
  record(1);
  assert.equal(check(0).counts.proven, 1);
  assert.equal(command(0, 'help-map', 'next').queue.length, 0);
  put('trace1-2', 'no longer the same check');
  assert.equal(check(1).counts.executed, 1);
  record(1);
  parts[1].expect = 'Reviewer independently opens the complete recording';
  parts[1].effect = 'share';
  write();
  assert.equal(check(1).counts.executed, 1);
  assert.match(command(0, 'help-map', 'next').queue[0].expect, /Reviewer/);
});


test('explicit Help targets need discovery. Invalid selections and missing table cells stay visible', () => {
  const { put, command } = run();
  const root = 'https://help.example.test/en/';
  put('target.yaml', 'name: Fixture\nslug: fixture\nkind: web\nurls: [' + root + ']\n');
  assert.match(command(0, 'status').help.error, /help-pages/);
  const result = command(1, 'check', '--stage', '1', '--no-browser');
  assert.match(JSON.stringify(result.failures), /help-pages/);
  put('recon/help-pages.json', { roots: [root], captures: ['home', 'doc'] });
  put('home', { url: root, when: 'today', title: 'A', body: 'Index', all: [['Go', 'articles/1', 'body']] });
  put('doc', { url: root + 'articles/1', when: 'today', title: 'B', body: 'Upload', article: true,
    all: [], tables: [[['Upload', 'Only with access']]] });
  assert.match(command(1, 'help-map', 'scan').issues.join(), /table/);
  command(2, 'help-map', 'check', '--article', '1');
  command(2, 'help-map', 'next', '--stage', '1');
  command(2, 'help-map', 'next', '--row', 'absent');
});

test('embedded demos require different pinned moments. Sharing and live provider responses require independent observations', () => {
  const { put, command } = run();
  const root = 'https://help.example.test/';
  const key = 'help.example.test/articles/1';
  put('recon/help-pages.json', { roots: [root], captures: ['home', 'doc'] });
  put('home', { url: root, when: 'today', title: 'A', body: 'Index', all: [['Go', 'articles/1', 'body']] });
  put('doc', { url: 'https://' + key, when: 'today', title: 'Share', body: 'Send an AI summary',
    article: true, all: [], media: [['video', 'Send', '/demo']] });
  put('parity-ledger.json', { rows: [{ id: 'send', status: 'matched', clone: { evidence: [{ type: 'trace', ref: 'trace' }] } }] });
  const sha256 = command(0, 'help-map', 'scan').pages[key].sha256;
  const part = { action: 'Send generated summary', role: 'author', effect: 'share', provider: 'Example',
    rows: ['send'], lines: [1,1], media: [1], expect: 'Reader opens the generated summary' };
  const review = () => put('recon/help-review.json', { [key]: { sha256, parts: [part] } });
  const check = (code, n) => command(code, 'help-map', 'check', '--stage', String(n));
  review();
  check(1, 7);
  part.clips = [{ position: 1, blocked: 'The embedded video has expired' }];
  review();
  check(0, 7);
  assert.match(check(1, 8).issues.join(), /blocked demonstration/);
  const before = { ms: 1, observed: 'Writer presses send', ...put('before', 'press') };
  part.clips = [{ position: 1, moments: [before, { ...before, ms: 200 }] }];
  review();
  check(1, 7);
  part.clips[0].moments[1] = { ms: 500, observed: 'Recipient reads it', ...put('after', 'open') };
  review();
  check(0, 7);
  const id = command(0, 'help-map', 'next').queue[0].case;
  const events = ['input', 'provider', 'receipt', 'reopen'].map((event,t) => ({
    t, event, actor: 'writer', object: 'summary', observed: 'observed ' + event, ...put('item' + t, event) }));
  events[1].provider = 'Example';
  const manifest = put('candidate', { components: { service: 'a'.repeat(64) } });
  const target = manifest.sha256;
  const record = () => put('recon/help-proof.json', {
    manifest, target, receipts: { [id]: put('trace', { target, case: id, passed: true, events }) } });
  record();
  assert.match(check(1, 8).issues.join(), /real response/);
  events[1].live = true;
  record();
  assert.match(check(1, 8).issues.join(), /other participant/);
  events[2].actor = events[3].actor = ' Writer ';
  record();
  assert.match(check(1, 8).issues.join(), /other participant/);
  events[2].actor = events[3].actor = 'reader';
  events[1].actor = 'reader';
  record();
  assert.match(check(1, 8).issues.join(), /requesting participant/);
  events[1].actor = 'writer';
  record();
  assert.equal(check(0, 8).counts.proven, 1);
  put('candidate', 'changed');
  assert.equal(check(1, 8).counts.proven, 0);
  put('candidate', { components: { service: 'a'.repeat(64) } });
  put('after', 'changed');
  assert.equal(command(1, 'help-map', 'check').counts.proven, 0);
});

test('software intake needs discovery without a user-supplied Help URL, even after resuming', () => {
  const { put, command } = run();
  const reset = url => put('target.yaml', 'name: Fixture\nslug: fixture\nkind: web\nurls: [' + url + ']\n');
  reset('https://app.example.test');
  const check = () => command(1,'check','--stage','1','--no-browser').failures.some(f => f.file === 'recon/help-pages.json');
  assert.equal(check(), true);
  assert.match(command(0, 'status').help.error, /official Help/);
  assert.equal(command(0, 'help-map', 'next').queue[0].kind, 'discovery');
  put('recon/help-search.json', { none_found: 'No.' });
  assert.equal(check(), true);
  put('recon/help-search.json', { official: 'Inspected the product menu and website',
    search: 'Searched for the app name plus documentation', none_found: 'Only third party reviews surfaced' });
  assert.equal(check(), false);
  for (const url of ['docs.example.test/a', 'example.test/docs', 'example.test/support', 'kb.example.test/',
    'intercom.help/acme/en/', 'group.zendesk.com/hc']) {
    reset('https://' + url);
    assert.match(command(0, 'status').help.error, /help-pages/);
  }
});

test('Help tables use whole cells in source order including repeats, and accept a media-only page', () => {
  const { put, command } = run();
  const root = 'https://example.test/help';
  put('recon/help-pages.json', { roots: [root], captures: ['doc'] });
  const page = { url: root, when: 'today', title: 'A', kind: 'article', all: [] };
  const scan = code => command(code,'help-map','scan');
  for (const body of ['Note Editor 5', 'Edit No 5', 'No Edit 50', 'No Edit 5']) {
    put('doc', { ...page, body, tables: [[['No', 'Edit'], ['5', '5']]] });
    assert.match(scan(1).issues.join(), /table/);
  }
  put('doc', { ...page, body: 'No\tEdit\n5\t5', tables: [[['No','Edit'],['5','5','']]] });
  scan(0);
  for (const [body,cell] of [['No',123], ['Empty',''], ['A_B','_B'], ['A_B','A_']]) {
    put('doc', { ...page, body, tables: [[[cell]]] });
    scan(1);
  }
  put('doc', { ...page, body: '', media: [['img', 'example', '/img']] });
  const key = 'example.test/help';
  const sha256 = scan(0).pages[key].sha256;
  const part = { kind: 'context', expect: 'Decorative image without product controls', lines: [], media: [1] };
  const disposition = exclude => put('recon/help-review.json', { [key]: { sha256, parts: [part], exclude } });
  disposition('x');
  command(1,'help-map','check','--stage','7');
  disposition('Decorative article featuring no product controls');
  assert.equal(command(0,'help-map','check','--stage','7').counts.excluded, 1);
});

test('discovery queue keeps blocked children, accepts combined selectors and treats focus only as order', () => {
  const { put, command, dir } = run();
  const root = 'https://example.test/en/';
  const cfg = { roots: [root], captures: ['home', 'group', 'a', 'b','c'] };
  put('recon/help-pages.json', { ...cfg, focus: ['3', 'example.test/en/articles/2-old', null, 'missing'] });
  const page = { when: 'now', title: 'A', body: 'Choose the current item', all: [] };
  put('home', { ...page, url: root, all: [['go', 'collections/10', 'body'], ['other','articles/3','related']] });
  put('group', { ...page, url: root + 'collections/10', body: '2 articles', all: [
    ['go','/en/articles/1','body'],['go','/en/articles/2','body']] });
  put('a', { ...page, article: true, url: root + 'articles/1', state:'blocked', reason:'Support requires a paid seat' });
  put('b', { ...page, article: true, url: root + 'articles/2' });
  put('c', { ...page, article: true, url: root + 'articles/3' });
  const next = (...args) => command(0, 'help-map', 'next', '--stage', '7', ...args);
  const result = next('--article','2','--article','3','--collection','10','--collection',root+'collections/10');
  assert.deepEqual(result.queue.map(i => (i.page || i.article).split('/').at(-1)), ['3','2','1']);
  assert.equal(result.queue.at(-1).reason, 'source blocked');
  assert.equal(result.warnings.length, 2);
  assert.doesNotMatch(result.issues.join(),/focus/);
  assert.equal(next('--collection','10').open, 2);
  assert.deepEqual(next('--article','2-old'), next('--article','2'));
  assert.match(command(2,'help-map','next','--article','404').stderr,/unknown or ambiguous article/);
  command(2,'help-map','next','--article','');
  command(2,'help-map','next','--collection',' ');
  assert.equal(command(0, 'status').help.stage, 7);
  assert.doesNotMatch(yoink(['status','--run',dir]).stdout, /actions replayed/);
});

test('selected articles reveal one hop of requirements even after review without changing global checks', () => {
  const { put, command, dir } = run();
  const root = 'https://example.test/en/';
  const key = n => 'example.test/en/articles/' + n;
  const link = (n, location = 'body') => ['Details', '/en/articles/' + n, location];
  const page = { when: 'now', title: 'A', body: 'Choose the current item', all: [] };
  put('recon/help-pages.json', { roots: [root], captures: ['home','1','2','3','4','5','6','7'], focus: ['2'] });
  put('home', { ...page, url: root, all: [link(1),link(3),link(7)] });
  const article = (n, all, props) => put(String(n), { ...page, article: true, url: root + 'articles/' + n, all, ...props });
  article(1, [link(2,'related'),link(2),link(4),link(5),link(8),link(6,'nav')]);
  article(2, [link(1),link(6)], { title: 'Next day digest' });
  article(3, [link(1)]);
  article(4, [], { state: 'blocked', reason: 'Sign in as an administrator' });
  article(5, [], { state: 'gone', reason: 'Retired by the product owner' });
  article(6, []);
  article(7, [link(1,'related')]);
  const { pages } = command(1,'help-map','scan');
  const next = (...args) => command(0,'help-map','next','--stage','7',...args);
  const base = next('--article','1');
  assert.equal(base.open, 1);
  assert.deepEqual(base.followups.map(l => l.article), [2,4,5,8,3].map(key));
  assert.deepEqual(base.followups.map(l => l.state), ['available','blocked','gone','uncaptured','available']);
  assert.equal(base.followups[0].title, 'Next day digest');
  assert.deepEqual(base.followups[0].links.map(l => [l.direction,l.location,l.position]), [
    ['outgoing','related',1],['outgoing','body',2],['incoming','body',1]]);
  const full = next('--article','1','--linked');
  assert.deepEqual(full.queue.map(i => i.article || i.page), [1,2,3,4].map(key));
  assert.deepEqual(full.counts, base.counts);
  assert.deepEqual(full.issues, base.issues);
  assert.ok(!next('--article','1','--article','2').followups.some(i => i.article === key(2)));
  command(2,'help-map','next','--linked');
  command(2,'help-map','check','--linked','--article','1');
  put('recon/help-review.json', { [key(1)]: { sha256: pages[key(1)].sha256,
    exclude: 'Decorative heading without an interactive control',
    parts: [{ kind:'context', lines:[1,1], expect:'Heading with no product controls' }] } });
  const done = next('--article','1');
  assert.equal(done.open, 0);
  assert.deepEqual(done.followups, base.followups);
  assert.match(yoink(['help-map','next','--article','1','--run',dir]).stdout,/Next day digest/);
});

function single() {
  const { put, command, dir } = run();
  const key = 'example.test/docs';
  const doc = { url: 'https://' + key, when: 'today', title: 'A', kind: 'article', all: [], body: 'Choose the item' };
  put('recon/help-pages.json', { roots: [doc.url], captures: ['doc'] });
  const row = { id: 'choose', status:'matched', source: { evidence: [{type:'doc',ref:'doc'}] },
    clone: { evidence: [{type:'trace',ref:'./raw/trace'}] } };
  const part = { role:'writer', action:'Choose the item', expect:'Only one item selected after reopen', effect:'save',
    lines:[1,1], rows:[row.id] };
  const ledger = (...rows) => put('parity-ledger.json', { rows: [row, ...rows] });
  ledger();
  const review = (parts = [part], exclude) => {
    put('doc', doc);
    const sha256 = command(0,'help-map','scan').pages[key].sha256;
    put('recon/help-review.json', { [key]: { sha256, parts, exclude } });
  };
  const next = (...args) => command(0,'help-map','next',...args);
  const check = (code, n = 8) => command(code,'help-map','check','--stage',String(n));
  return { put, command, dir, part, row, ledger, doc, review, next, check };
}

test('malformed review, demo and motion data stays open with an actionable reason, including context', () => {
  const { put, review, doc, part, check, next } = single();
  for (const bad of [null, [null], [{ ...part, expect:123 }], [{ ...part,effect:[] }], [{ ...part,role:null }],
    [{ ...part, rows:[{}] }], [{...part,motion:[{frames:[1]}]}], [{...part,clips:null}]]) {
    review(bad);
    assert.equal(check(1,7).counts.mapped,0);
    assert.match(next('--stage','7').queue[0].reason,/invalid|list|unlinked/);
  }
  review([part,part]);
  assert.match(check(1,7).issues.join(),/duplicate action/);
  doc.media = [['iframe','Watch','/video']];
  const context = { lines:[1,1], kind:'context', media:[1], expect:'A company history without controls' };
  for (const clips of [[], [4], [null], [{position:1, blocked:'x'}], [{position:1, blocked:1}],
    [{position:1, blocked:'The video is no longer available',moments:[]}],
    [{position:2, blocked:'The video is no longer available'}]]) {
    review([{...context,clips}], 'The company describes its founding story');
    assert.equal(check(1,7).counts.excluded ?? 0,0);
  }
  review([{...context,clips:[{position:1,blocked:'The video is no longer available'}]}],
    'The company describes its founding story');
  assert.equal(check(0,7).counts.blocked_demos,1);
  assert.equal(check(1).counts.excluded ?? 0,0);
  put('recon/help-review.json', 42);
  assert.match(check(1,7).issues.join(),/JSON object/);
});


test('actions bind distinct ordered transitions, live service names and a real manifest across each effect', () => {
  const { put, review, part, check, next, row, ledger } = single();
  const manifest = put('manifest', { components: { build: 'd'.repeat(64) }, providers: { generate: 'expected' } });
  const target = manifest.sha256;
  const save = (id, events, candidate = manifest) => put('recon/help-proof.json', { manifest:candidate,
    target:candidate.sha256, receipts:{ [id]: put('raw/trace',{case:id, target:candidate.sha256, passed:true, events}) } });
  for (const [effect, order] of Object.entries({
    view:['input','result'], save:['input','result','reopen'], deny:['input','refusal','unchanged'],
    revoke:['input','revoked','refusal','unchanged'], session:['input','result','end'],
    job:['input','accepted','provider','result','reopen'],
  })) {
    part.effect = effect;
    if (effect === 'job') part.provider = 'generate';
    review();
    const { queue } = next('--all');
    const id = queue[0].case;
    const events = order.map((event,t) => ({ event, t, actor:event === 'revoked' ? 'owner' : 'user', object:'item',
      observed:'observed ' + event, ...put('raw/event' + t, event) }));
    if (effect === 'job') Object.assign(events[2], { live:true, provider:'expected' });
    save(id,events);
    assert.equal(check(0).counts.proven,1);
    save(id,events.map((e,i) => i === 1 ? {...e,t:0} : e));
    assert.match(check(1).issues.join(),/order/);
    save(id,events.slice(0,-1));
    assert.match(check(1).issues.join(),/record/);
    const same = events.map((e,i) => i === 1 ? {...e,file:events[0].file,sha256:events[0].sha256} : e);
    save(id,same);
    assert.match(check(1).issues.join(),/independently/);
    if (effect === 'deny') {
      save(id, events.map((e,i)=>i===2?{...e,file:events[0].file,sha256:events[0].sha256}:e));
      check(0);
    }
    if (effect === 'revoke') {
      save(id, events.map(e=>({...e,actor:'user'})));
      assert.match(check(1).issues.join(),/revocation/);
      part.provider = 'generate';
      review();
      const response = { event:'provider', t:2, actor:'user', object:'item', observed:'access denied',
        ...put('raw/post-revoke','response'), live:true, provider:'expected' };
      const followup = events.map((e,i) => i < 2 ? e : {...e,t:i+1});
      followup.splice(2,0,response);
      const key = next('--all').queue[0].case;
      save(key, followup);
      check(0);
      save(key, [events[0],{...response,t:1},{...events[1],t:2},...followup.slice(3)]);
      assert.match(check(1).issues.join(),/revoked → provider/);
      delete part.provider;
    }
    if (effect !== 'job') continue;
    save(id,events.map((e,i) => i === 4 ? {...e,file:events[3].file,sha256:events[3].sha256} : e));
    assert.match(check(1).issues.join(),/independently/);
    save(id,events.map((e,i)=>i===2?{...e,provider:'generate'}:e));
    assert.match(check(1).issues.join(),/required provider/);
    for (const input of ['x',{}, {components:{}}, {components:{service:'x'}}]) {
      save(id,events,put('invalid',input));
      assert.match(check(1).issues.join(),/manifest/);
    }
    for (const proof of [{target,receipts:{}},{manifest,target,receipts:null},{manifest,target:'0'.repeat(64),receipts:{}}]) {
      put('recon/help-proof.json',proof);
      assert.match(check(1).issues.join(),/manifest/);
    }
    row.status='improved'; row.change='ideal-better';
    save(id,events);
    ledger();
    check(1);
    ledger({...row,id:'ideal-better',status:'matched'});
    check(0);
    assert.equal(next('--all','--row','choose').queue[0].reason,'checked');
  }
});

test('Help pins cannot leave the run and a trace in private raw evidence still gets a secret check', () => {
  const { put, review, part, check, next, doc, dir, command } = single();
  const sibling = fs.mkdtempSync(path.join(path.dirname(dir),'help-test-'));
  try {
    fs.symlinkSync(sibling, path.join(dir,'escape'));
    const external = value => {
      const pin = put('escape/other', value);
      return [pin, {...pin,file:path.relative(dir,path.join(sibling,'other'))}, {...pin,file:path.join(sibling,'other')}];
    };
    doc.media = [['video','Watch','/video']];
    part.media = [1];
    const last = {ms:2, observed:'Window opened', ...put('raw/after','opened')};
    for (const pin of external('closed')) {
      part.clips = [{position:1,moments:[{ms:1,observed:'Before click',...pin},last]}];
      review();
      assert.match(check(1,7).issues.join(),/frame/);
    }
    delete doc.media; delete part.clips; delete part.media;
    review();
    const id = next().queue[0].case;
    const components = { build:'1'.repeat(64) };
    const manifest=put('raw/build',{components});
    const target = manifest.sha256;
    const events = ['input','result','reopen'].map((event,t) => ({ event, t, actor:'person', object:'card',
      observed:'observed ' + event, ...put('raw/event' + t,event) }));
    const trace = { case:id, target, passed:true, events };
    const proof = (pin, m = manifest) => put('recon/help-proof.json',{manifest:m,target,receipts:{[id]:pin}});
    const receipt = put('raw/trace',trace);
    for (const pin of external({components})) {
      proof(receipt,pin);
      assert.match(check(1).issues.join(),/manifest/);
    }
    for (const pin of external(trace)) {
      proof(pin);
      assert.match(check(1).issues.join(),/evidence/);
    }
    for (const pin of external('reopen')) {
      proof(put('raw/trace',{...trace,events:[events[0],events[1],{...events[2],...pin}]}));
      assert.match(check(1).issues.join(),/evidence/);
    }
    Object.assign(events[2], put('raw/event2','private ' + FAKE.github()));
    proof(put('raw/trace',trace));
    const result = command(1,'check','--stage','1','--no-browser');
    assert.ok(result.failures.some(f=>f.stage === 'secrets' && f.file === 'raw/event2'));
  } finally { fs.rmSync(sibling,{recursive:true,force:true}); }
});


test('pin each illustrated control to a local still and retain observations on resume', () => {
  const { put, command, dir, part, doc, review, next, check } = single();
  doc.media = [['img','Button','/button']];
  const asset = put('raw/display.png','source');
  put('recon/help-images.json', {'example.test/button':{ frames:1,sha256:asset.sha256 }});
  const still = {position:1, source_sha256:asset.sha256, ...put('raw/crop.png','crop'), observed:'A small upload control'};
  const change = stills => review([{...part,media:[1],stills}]);
  for (const invalid of [null, [], [null], [still,still], [{...still, position:2}], [{...still, observed:' '}],
    [{...still,source_sha256:'a'.repeat(64)}], [{...still,file:'raw/missing'}]]) {
    change(invalid);
    assert.match(check(1,7).issues.join(),/still/);
  }
  change([still]);
  assert.equal(check(0,7).counts.mapped,1);
  assert.deepEqual(next('--all','--stage','7').queue[0].stills,[still]);
  put('raw/crop.png','changed');
  assert.match(check(1).issues.join(),/still/);
  const other = run();
  const outside = other.put('raw/crop.png','crop');
  fs.unlinkSync(path.join(dir,still.file));
  fs.symlinkSync(path.join(other.dir,outside.file),path.join(dir,still.file));
  assert.match(check(1,7).issues.join(),/still/);
  assert.match(next('--row',part.rows[0]).queue[0].reason,/still/);
});

test('Help searches must be specific, distinct and accepted by all discovery commands', () => {
  const { put, command } = run();
  const record = (official,search,none_found) => put('recon/help-search.json',{official,search,none_found});
  record('not applicable not needed','not applicable not required','not applicable out of scope');
  assert.equal(command(0,'help-map','next').open,1);
  record('App menu footer help','app menu  footer help','APP MENU, footer help.');
  assert.equal(command(0,'help-map','next').open,1);
  record('1 2 3 4','5 6 7 8','9 10 11 12');
  assert.equal(command(0,'help-map','next').open,1);
  record('none 1 2 3','nil 4 5 6','todo 7 8 9');
  assert.equal(command(0,'help-map','next').open,1);
  assert.equal(command(0,'help-map','next','--all').open,1);
  record('this 1 2 3','a 4 5 6','the 7 8 9');
  assert.equal(command(0,'help-map','next').open,1);
  record('Checked the official navigation and legal footer','Searched in-product and public support pages',
    'Only independent forum threads surfaced');
  for (const stage of [1,7,8]) {
    const r=command(0,'help-map','check','--stage',String(stage));
    assert.ok(r.ok && r.searched);
    assert.equal(r.stage, stage);
  }
  assert.equal(command(0,'help-map','next').open,0);
  command(2,'help-map','scan');
  assert.equal(command(0,'help-map','next','--all').open,0);
  command(2,'help-map','next','--row','absent');
  put('target.yaml','name: Fixture\nslug: fixture\nkind: object\n');
  assert.deepEqual(command(0,'help-map','next').queue,[]);
  assert.deepEqual(command(0,'help-map','next','--all').queue,[]);
  for (const stage of [1,7,8]) {
    const result = command(0,'help-map','check','--stage',String(stage));
    assert.ok(result.ok && !result.searched && !result.issues.length);
  }
});

test('invalid context cannot substitute for the requested action and empty proof needs a manifest', () => {
  const { put, part, review, next, check } = single();
  review([part,{lines:[1,1],kind:'context',expect:'Missing'}]);
  assert.equal(next('--row','choose','--stage','7').open,0);
  put('recon/help-proof.json',{});
  assert.match(check(1).issues.join(),/manifest/);
});

test('lighter software studies warn consistently and still suggest discovery', () => {
  const { put, command } = run();
  put('target.yaml','name: Fixture\nslug: fixture\nkind: web\ndepth:\n  team: light\n');
  const report = command(0,'help-map','check');
  assert.ok(report.ok && !report.issues.length && report.warnings.length === 1);
  const result = command(0,'help-map','next','--all');
  assert.equal(result.queue[0].reason,report.warnings[0]);
  command(2,'help-map','next','--all','--article','missing');
});

test('an answer requires the deciding material in the answering participant’s view before input', () => {
  const { put, part, review, next, check } = single();
  Object.assign(part, { role:'reader', action:'Identify the illustration', provider:'tutor',
    before:'The page with the diagram is visible to the reader' });
  review();
  const [item] = next().queue;
  assert.equal(item.before,part.before);
  const manifest = put('manifest', { components:{build:'4'.repeat(64)}, providers:{tutor:'live tutor'} });
  const target = manifest.sha256;
  const save = events => put('recon/help-proof.json',{ manifest, target, receipts:{
    [item.case]:put('raw/trace',{case:item.case, target, passed:true, events}) } });
  const trace = ['before','input','provider','result','reopen'].map((event,t)=>({
    event,t,actor:'A',role:'reader',object:'page',observed:'observed '+event,...put('raw/step-'+t,event) }));
  Object.assign(trace[2],{provider:'live tutor',live:true});
  save(trace.slice(1));
  assert.match(check(1).issues.join(),/before → input → provider/);
  for (const wrong of [{actor:'B'}, {role:'author'}, {role:null}, {object:'next page'},
                       {t:2}, {sha256:trace[1].sha256,file:trace[1].file}]) {
    save([{...trace[0],...wrong},...trace.slice(1)]);
    assert.equal(check(1).counts.executed,0);
  }
  save(trace.map(e=>e.event==='input'?{...e,role:'author'}:e));
  assert.match(check(1).issues.join(),/role/);
  save(trace);
  assert.equal(check(0).counts.proven,1);
  review([{...part,before:'The next diagram is visible instead'}]);
  assert.notEqual(next().queue[0].case,item.case);
  assert.equal(check(1).counts.executed,0);
  for (const before of [null, [], '']) {
    review([{...part,before}]);
    assert.equal(check(1,7).counts.mapped,0);
  }
});

test('replay distinguishes a fresh live result from selecting an earlier prepared response', () => {
  const { put, part, review, next, check } = single();
  const manifest = put('manifest', { components:{app:'4'.repeat(64)}, providers:{coach:'live coach'} });
  const target = manifest.sha256;
  const answer = 'b'.repeat(64);
  const source = { provider:'live coach', live:true, request_sha256:'a'.repeat(64), response_sha256:answer };
  function replay(events, evidence=source) {
    const id = next().queue[0].case;
    const observed = events.map((e,t)=>({ t, actor:'reader', role:part.role, object:'course', observed:'checked '+e.event,
      ...put('raw/step-'+t,e.event === 'provider' ? evidence : e.event), ...e }));
    put('recon/help-proof.json', {manifest,target,receipts:{[id]:put('raw/trace',{case:id,target,passed:true,events:observed})}});
  }
  const input={event:'input',response_sha256:answer};
  const provider={event:'provider',provider:'live coach',live:true};
  const result={event:'result',response_sha256:answer,additional_calls:0};
  const end={event:'reopen'};
  Object.assign(part,{provider:'coach',provider_use:'prepared'});
  review();
  assert.equal(next().queue[0].provider_use,'prepared');
  replay([input,provider,result,end]);
  assert.match(check(1).issues.join(),/provider → input/);
  for (const event of [{...result,additional_calls:1},{...result,additional_calls:false},{...result,response_sha256:'e'.repeat(64)}]) {
    replay([provider,input,event,end]);
    assert.equal(check(1).counts.executed,0);
  }
  replay([provider,input,result,end]);
  assert.equal(check(0).counts.proven,1);
  part.provider_use='fresh';
  part.before='Reader can see the full diagram';
  part.verified_media=true;
  review();
  const before={event:'before',media_sha256:'c'.repeat(64)};
  const trace=[before,input,provider,result,end];
  const reviewed={...source,media_sha256:before.media_sha256, verification:{
    live:true,accepted:true,media_sha256:before.media_sha256,request_sha256:'d'.repeat(64),response_sha256:answer}};
  for (const invalid of [{media_sha256:'f'.repeat(64)},{accepted:false},{request_sha256:source.request_sha256},
                         {response_sha256:'e'.repeat(64)},{live:false}]) {
    replay(trace,{...reviewed,verification:{...reviewed.verification,...invalid}});
    assert.match(check(1).issues.join(),/separate verification/);
  }
  replay(trace,reviewed);
  assert.equal(check(0).counts.proven,1);
  for(const invalid of [{provider_use:'maybe'},{verified_media:false},{before:null},{provider:null}]) {
    review([{...part,...invalid}]);
    assert.equal(check(1,7).counts.mapped,0);
  }
});
test('generated media must reach the reopened file in the requested stream', () => {
  const { put, part, review, next, check } = single();
  const manifest = put('manifest', { components:{app:'4'.repeat(64)}, providers:{speech:'server'} });
  const target=manifest.sha256, approved='a'.repeat(64), response='b'.repeat(64), asset='c'.repeat(64);
  Object.assign(part,{provider:'speech',provider_use:'fresh',output_media:'audio',effect:'job'});
  review();
  assert.equal(next().queue[0].output_media,'audio');
  const src={provider:'server',live:true,request_sha256:'1'.repeat(64),approved_sha256:approved,
    output_media:'audio',response_sha256:response};
  const delivery={stream:'audio',source_sha256:response,asset_sha256:asset,decoded_sha256:'d'.repeat(64),
    duration_ms:4200,verified:true};
  function replay(change={}, recorded={}, reopened=asset) {
    const id=next().queue[0].case;
    const trace=[{event:'input',approved_sha256:approved},{event:'accepted'},
      {event:'provider',provider:'server',live:true},{event:'result',response_sha256:response,asset_sha256:asset},
      {event:'reopen',asset_sha256:reopened,delivery:put('raw/delivery',{...delivery,...change})}];
    const events=trace.map((e,t)=>({t,actor:'A',role:part.role,object:'lesson',observed:'checked '+e.event,
      ...put('raw/step-'+t,e.event==='provider'?{...src,...recorded}:e.event),...e}));
    put('recon/help-proof.json',{manifest,target,receipts:{[id]:put('raw/trace',{case:id,target,passed:true,events})}});
  }
  for (const edit of [{stream:'video'},{source_sha256:asset},{asset_sha256:response},{decoded_sha256:''},
                       {duration_ms:true},{duration_ms:0},{verified:false}]) {
    replay(edit);
    assert.match(check(1).issues.join(),/decoded, reopened/);
  }
  for (const edit of [{output_media:'text'},{approved_sha256:asset}]) {
    replay({},edit);
    assert.equal(check(1).counts.executed,0);
  }
  replay({},{},response);
  assert.equal(check(1).counts.executed,0);
  replay();
  assert.equal(check(0).counts.proven,1);
  for (const invalid of [{output_media:'other'},{output_media:false},{provider_use:null},{effect:'view'}]) {
    review([{...part,...invalid}]);
    assert.equal(check(1,7).counts.mapped,0);
  }
});
