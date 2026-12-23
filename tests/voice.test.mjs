import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeRun } from './_helpers.mjs';
import { yoinkAsync } from './_spawn.mjs';
import { checkVoice, proposeMaps, renderVoice } from '../scripts/commands/voice.mjs';

const TARGET = 'name: Demo\nslug: demo\nkind: web\nurls: [https://demo.test]\n';
const q = (text, n = 1) => ({ text, url: `https://news.ycombinator.com/item?id=${1000 + n}`, date: `2025-0${n}-0${n}` });

function voice() {
  return {
    range: { from: '2024-01-01', to: '2026-12-01' },
    searched: [{ source: 'github', query: 'sort:reactions-+1-desc', found: 12 }, { source: 'hn', query: '"demo"', found: 0 }],
    items: [
      {
        id: 'love-swipe', kind: 'love', title: 'Swipe to dismiss feels physical', count: 9, intensity: 3, score: 27,
        quotes: [q('The swipe is the best part.', 1), q('Flicking toasts away is so satisfying.', 2), q('I show people the swipe.', 3)],
        maps_to: { screens: [], rows: [], note: 'the toast drag and release' }, disposition: 'protect', reason: '',
      },
      {
        id: 'complaint-covers-submit', kind: 'complaint', title: 'Toasts cover the submit button on phones', count: 4, intensity: 2, score: 8,
        quotes: [q('It sits right on my button.', 4), q('Cannot tap submit while it shows.', 5), q('Covers the bottom bar on iPhone.', 6)],
        maps_to: { screens: ['home'], rows: ['state-home-toast-open-phone'], note: 'bottom offset on phones' }, disposition: 'fix', reason: 'A defect; no protected row',
      },
    ],
    thin: [{ title: 'Wants sounds', quotes: [q('A sound would be nice.', 7)] }],
  };
}

const errorsOf = (v, opts) => checkVoice(v, opts).errors;
const has = (list, re) => list.some((e) => re.test(e));

describe('voice check', () => {
  test('a valid file passes, with and without --dispositions', () => {
    assert.deepEqual(checkVoice(voice()), { errors: [], warnings: [] });
    assert.deepEqual(errorsOf(voice(), { dispositions: true }), []);
  });

  const rules = [
    ['duplicate id', (v) => { v.items[1].id = 'love-swipe'; v.items[1].kind = 'love'; }, /love-swipe: duplicate id/],
    ['id prefix', (v) => { v.items[0].id = 'swipe'; }, /must start with love- or complaint-/],
    ['id not matching kind', (v) => { v.items[0].id = 'complaint-swipe'; }, /does not match kind love/],
    ['quote over 60 words', (v) => { v.items[0].quotes[0].text = Array(61).fill('word').join(' '); }, /quote 1 is 61 words/],
    ['quote used twice', (v) => { v.items[1].quotes[0].text = 'The swipe is the best part.'; }, /repeats a quote already used in love-swipe/],
    ['@handle anywhere', (v) => { v.items[0].maps_to.note = 'as @someone said'; }, /@handle/],
    ['email anywhere', (v) => { v.thin[0].title = `from ${'jane'}@${'example'}.org`; }, /email address/],
    ['score not count × intensity', (v) => { v.items[0].score = 26; }, /score 26 is not count × intensity \(27\)/],
    ['missing range', (v) => { delete v.range; }, /^range:/],
    ['empty searched', (v) => { v.searched = []; }, /^searched:/],
    ['fewer than three quotes', (v) => { v.items[0].quotes.pop(); }, /love-swipe: 2 quotes/],
    ['quote without an https link', (v) => { v.items[0].quotes[1].url = 'http://x.test/a'; }, /quote 2 has no https:\/\/ link/],
    ['missing count and intensity', (v) => { delete v.items[0].count; v.items[0].intensity = 5; }, /count must be|intensity must be/],
    ['missing maps_to note', (v) => { v.items[0].maps_to.note = ''; }, /maps_to needs a note/],
  ];
  for (const [label, mutate, re] of rules) {
    test(`fails: ${label}`, () => {
      const v = voice();
      mutate(v);
      const errors = errorsOf(v);
      assert.ok(has(errors, re), `${label}: ${JSON.stringify(errors)}`);
    });
  }

  test('a handle inside a link is attribution, not a leak', () => {
    const v = voice();
    v.items[0].quotes[0].url = 'https://medium.com/@writer/a-post';
    assert.deepEqual(errorsOf(v), []);
  });

  test('thin_signal turns the three-quote rule into a warning', () => {
    const v = voice();
    v.items[0].quotes.pop();
    v.thin_signal = 'eleven users in total; searched four places';
    const r = checkVoice(v);
    assert.deepEqual(r.errors, []);
    assert.ok(has(r.warnings, /love-swipe: 2 quotes/));
  });

  test('--dispositions: every complaint fix, keep or out-of-scope with a reason; every loved item protect', () => {
    const v = voice();
    v.items[1].disposition = null;
    v.items[0].disposition = null;
    const errors = errorsOf(v, { dispositions: true });
    assert.ok(has(errors, /complaint-covers-submit: disposition "null"/));
    assert.ok(has(errors, /love-swipe: a loved item is always protect/));
    const w = voice();
    w.items[1].reason = '';
    assert.ok(has(errorsOf(w, { dispositions: true }), /needs a reason/));
  });
});

describe('voice render', () => {
  test('is stable, ranks by score and renders quotes as blockquotes with link and date', () => {
    const v = voice();
    v.items.push({ ...v.items[0], id: 'love-stack', title: 'The stack', count: 10, score: 30, quotes: [q('Stacked toasts look great.', 8), q('Love the pile.', 9), q('The stack is clever.', 1)] });
    const a = renderVoice(v, 'love');
    assert.equal(renderVoice(JSON.parse(JSON.stringify(v)), 'love'), a);
    assert.ok(a.indexOf('## The stack') < a.indexOf('## Swipe to dismiss'), 'higher score first');
    assert.match(a, /`love-swipe`\. Count 9, intensity 3, score 27\. Quotes from 2025-01-01 to 2025-03-03\./);
    assert.match(a, /> The swipe is the best part\.\n\n\[news\.ycombinator\.com\]\(https:\/\/news\.ycombinator\.com\/item\?id=1001\), 2025-01-01/);
    assert.match(a, /Maps to: the toast drag and release\./);
    assert.match(a, /## Thin signals/);
    const c = renderVoice(v, 'complaint');
    assert.match(c, /^# Complaints/);
    assert.match(c, /Maps to: screens `home`; rows `state-home-toast-open-phone`; bottom offset on phones\./);
    assert.match(c, /Disposition: fix\. A defect; no protected row\./);
    assert.doesNotMatch(a + c, /—/);
  });

  test('through the CLI: writes both files and is idempotent', async () => {
    const run = makeRun(TARGET);
    fs.mkdirSync(path.join(run, 'voice'));
    fs.writeFileSync(path.join(run, 'voice', 'voice.json'), JSON.stringify(voice()));
    const r1 = await yoinkAsync(['voice', 'render', '--run', run]);
    assert.equal(r1.code, 0, r1.stderr);
    const loved = fs.readFileSync(path.join(run, 'voice', 'loved.md'), 'utf8');
    const r2 = await yoinkAsync(['voice', 'render', '--run', run]);
    assert.match(r2.stdout, /unchanged/);
    assert.equal(fs.readFileSync(path.join(run, 'voice', 'loved.md'), 'utf8'), loved);
    assert.equal(fs.existsSync(path.join(run, 'voice', '.history')), false);
    const check = await yoinkAsync(['voice', 'check', '--run', run]);
    assert.equal(check.code, 0);
    const v = voice();
    v.items[0].score = 1;
    fs.writeFileSync(path.join(run, 'voice', 'voice.json'), JSON.stringify(v));
    const bad = await yoinkAsync(['voice', 'check', '--run', run]);
    assert.equal(bad.code, 1);
    assert.match(bad.stdout, /error: love-swipe: score 1 is not count × intensity/);
  });
});

describe('voice map', () => {
  test('proposes screens and rows by shared words, and writes them only with --write', async () => {
    const v = voice();
    const manifest = { shots: [{ screen: 'home', state: 'toast-open' }, { screen: 'settings', state: 'default' }], motion: [{ name: 'toast-swipe' }] };
    const ledger = { rows: [{ id: 'int-toast-swipe-dismiss', title: 'Swipe a toast to dismiss it' }, { id: 'el-header', title: 'Header logo' }] };
    const p = proposeMaps(v, { manifest, ledger });
    const swipe = p.find((x) => x.id === 'love-swipe');
    assert.ok(swipe.screens.includes('toast-swipe') && swipe.screens.includes('home.toast-open'), JSON.stringify(swipe));
    assert.deepEqual(swipe.rows, ['int-toast-swipe-dismiss']);

    const run = makeRun(TARGET);
    fs.mkdirSync(path.join(run, 'voice'));
    fs.mkdirSync(path.join(run, 'screens'));
    fs.writeFileSync(path.join(run, 'voice', 'voice.json'), JSON.stringify(v));
    fs.writeFileSync(path.join(run, 'screens', 'manifest.json'), JSON.stringify(manifest));
    fs.writeFileSync(path.join(run, 'parity-ledger.json'), JSON.stringify({ version: 1, target: 'demo', rows: ledger.rows }));
    const dry = await yoinkAsync(['voice', 'map', '--run', run]);
    assert.match(dry.stdout, /love-swipe: screens \[.*toast-swipe.*\] rows \[int-toast-swipe-dismiss\]/);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(run, 'voice', 'voice.json'), 'utf8')), v);
    await yoinkAsync(['voice', 'map', '--write', '--run', run]);
    const after = JSON.parse(fs.readFileSync(path.join(run, 'voice', 'voice.json'), 'utf8'));
    assert.deepEqual(after.items[0].maps_to.rows, ['int-toast-swipe-dismiss']);
    assert.ok(after.items[1].maps_to.rows.includes('state-home-toast-open-phone'), 'existing mappings kept');
  });
});
