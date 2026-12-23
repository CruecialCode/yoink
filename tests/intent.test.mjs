import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeRun } from './_helpers.mjs';
import { yoinkAsync } from './_spawn.mjs';
import { buildQuestions, checkIntent, draftMap, questionId, updateSoul } from '../scripts/commands/intent.mjs';
import { loadCatalog } from '../scripts/lib/slop/catalog.mjs';

const TARGET = 'name: Demo\nslug: demo\nkind: web\nurls: [https://demo.test]\n';
const put = (run, rel, v) => {
  const f = path.join(run, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, typeof v === 'string' ? v : JSON.stringify(v, null, 2) + '\n');
};
const read = (run, rel) => JSON.parse(fs.readFileSync(path.join(run, rel), 'utf8'));

const CANDIDATES = {
  scanned_at: '2026-12-10T00:00:00Z', side: 'source', catalog: { entries: 98, version: 'x' }, inputs: {},
  candidates: [
    { id: 'layout-icon-card-row', area: 'layout', severity: 3, name: 'Three icon cards in a row',
      hits: [{ kind: 'test', name: 'icon-card-row', evidence: 'page', found: ['3 cards: "Fast", "Secure", "Simple"'], count: 1 }],
      questions: ['Are these items parallel and specific to this product, or three interchangeable benefits?'], intentional_when: '…' },
    { id: 'interaction-dead-links', area: 'interaction', severity: 3, name: 'Links that go nowhere',
      hits: [{ kind: 'dom', selector: 'a[href="#"]', evidence: 'page', found: ['4 elements match'], count: 4 }], questions: [], intentional_when: '…' },
  ],
  judge_only: [{ id: 'layout-hero-misses-screen', area: 'layout', severity: 2, name: 'A hero that misses its screen', questions: ['At 1280 by 800, is everything inside the first screen?'] }],
  skipped: [], score: { hits: 2, weighted: 6, by_area: { layout: 1, interaction: 1 } },
};

const SOUL = `# Demo: soul
## 1. One ink    soul-one-ink
- Values: #171717 on every action
- Evidence: consistent (digest); defended (team.md)
- Protect:
- Never: a second accent
## 2. The stack    soul-stack
- Values: 3 visible, 14 px apart
- Evidence: loved (voice love-stack); specific (14 px is off the grid)
- Protect: (filled from the ledger in stage 7)
- Never: collapse to a list
## 3. Nothing moves on load    soul-still
- Values: no entrance animation
- Evidence: consistent; costly
- Protect:
- Never: a fade on load
`;

function baseRun() {
  const run = makeRun(TARGET);
  put(run, 'team.md', '# Team\n"We wanted one ink." https://example.org/talk\n');
  put(run, 'taste/tokens.json', { color: { ink: { value: '#171717', role: 'ink', how: 'measured', evidence: 'x' } }, motion: { enter: { value: { duration: '400ms', easing: 'ease' }, role: 'enter', how: 'measured', evidence: 'x' } } });
  put(run, 'taste/rules.md', 'Feels: calm\nRules:\n- Ink #171717 on #fcfcfc\n- Enter 400ms ease\nAvoid: a second accent\n');
  put(run, 'taste/measure/digest.json', { transition: [{ property: 'opacity', duration_ms: 150, easing: 'ease', delay_ms: 0, count: 3 }], keyframes: [{ name: 'spin', duration_ms: 1000, easing: 'linear', iteration: 'infinite', count: 1 }] });
  put(run, 'taste/measure/shots/desktop-01.png', 'png');
  put(run, 'taste/measure/shots/desktop-02.png', 'png');
  put(run, 'taste/measure/shots/desktop-03.png', 'png');
  put(run, 'intent/slop-candidates.json', CANDIDATES);
  put(run, 'voice/voice.json', { items: [{ id: 'love-stack', kind: 'love', title: 'The stack is lovely', count: 11, intensity: 3, score: 33, maps_to: { note: 'the toast pile' } }, { id: 'complaint-x', kind: 'complaint', title: 'x', count: 1, intensity: 1, score: 1 }] });
  return run;
}

const E = (type, ref, note = '') => ({ type, ref, note });
const D = 'taste/measure/digest.json';

// A run whose drafted map is fully and correctly ruled, so each rule test breaks one thing.
async function ruledRun() {
  const run = baseRun();
  const { map } = draftMap(run);
  map.ruled_by = 'claude-opus-5-5';
  for (const it of map.items) it.class = 'convention';
  const by = (id) => map.items.find((i) => i.id === id);
  Object.assign(by('token-color-ink'), { class: 'human-signal', soul: 'soul-one-ink', evidence: [E('consistent', `${D}#color`, 'the only ink'), E('defended', 'team.md', 'one ink')] });
  Object.assign(by('loved-love-stack'), { class: 'human-signal', soul: 'soul-stack' });
  Object.assign(by('motion-spin'), { class: 'human-signal', soul: 'soul-still', evidence: [E('consistent', D)] });
  Object.assign(by('pattern-layout-icon-card-row'), {
    class: 'slop',
    evidence: [...by('pattern-layout-icon-card-row').evidence, E('center', 'taste/measure/shots/desktop-02.png', 'stock icons'), E('unmentioned', 'voice/voice.json', 'nobody names it')],
  });
  put(run, 'intent/intent-map.json', map);
  put(run, 'intent/soul.md', SOUL);
  return run;
}

const edit = (run, fn) => {
  const map = read(run, 'intent/intent-map.json');
  fn(map, (id) => map.items.find((i) => i.id === id));
  put(run, 'intent/intent-map.json', map);
};

describe('intent draft', () => {
  test('one item per token, rule, transition, keyframe, candidate, judge-only entry and loved item; rulings kept', async () => {
    const run = baseRun();
    const r = await yoinkAsync(['intent', 'draft', '--run', run, '--json']);
    assert.equal(r.code, 0, r.stderr);
    const map = read(run, 'intent/intent-map.json');
    assert.deepEqual(map.items.map((i) => i.id), [
      'token-color-ink', 'token-motion-enter', 'rule-1', 'rule-2', 'motion-opacity-150ms-ease', 'motion-spin',
      'pattern-layout-icon-card-row', 'pattern-interaction-dead-links', 'pattern-layout-hero-misses-screen', 'loved-love-stack',
    ]);
    assert.ok(map.items.every((i) => i.class === null));
    const card = map.items.find((i) => i.id === 'pattern-layout-icon-card-row');
    assert.equal(card.slop, 'layout-icon-card-row');
    assert.equal(card.kind, 'layout');
    assert.deepEqual(card.evidence, [{ type: 'catalog', ref: 'intent/slop-candidates.json#layout-icon-card-row', note: '' }]);
    const loved = map.items.find((i) => i.id === 'loved-love-stack');
    assert.equal(loved.evidence[0].type, 'loved');
    assert.equal(loved.subject, 'the toast pile');

    map.items[0].class = 'human-signal';
    map.items[0].note = 'kept';
    map.ruled_by = 'claude-opus-5-5';
    put(run, 'intent/intent-map.json', map);
    const again = await yoinkAsync(['intent', 'draft', '--run', run]);
    assert.match(again.stdout, /0 new items/);
    const after = read(run, 'intent/intent-map.json');
    assert.deepEqual(after, map);
  });
});

describe('intent check', { concurrency: true }, () => {
  test('a correctly ruled map passes', async () => {
    const run = await ruledRun();
    assert.deepEqual(checkIntent(run).errors, []);
    const r = await yoinkAsync(['intent', 'check', '--run', run]);
    assert.equal(r.code, 0, r.stdout);
  });

  const rules = [
    ['every item has a class', (m, by) => { by('rule-1').class = null; }, /rule-1: no class/],
    ['human-signal needs human evidence', (m, by) => { by('motion-spin').evidence = [E('catalog', D)]; }, /motion-spin: human-signal needs evidence/],
    ['slop needs a catalog entry', (m, by) => { by('pattern-layout-icon-card-row').evidence.shift(); }, /slop needs a catalog entry/],
    ['slop needs two supporting kinds', (m, by) => { by('pattern-layout-icon-card-row').evidence.pop(); }, /slop needs two of center, inconsistent, unmentioned.*it has center/],
    ['contradiction: slop with loved evidence', (m, by) => { by('pattern-layout-icon-card-row').evidence.push(E('loved', 'voice/voice.json#love-stack')); }, /contradiction: ruled slop but has loved evidence/],
    ['a ref that does not exist', (m, by) => { by('token-color-ink').evidence[0].ref = 'taste/missing.json#x'; }, /taste\/missing\.json#x does not exist in the run/],
    ['a ref that is http', (m, by) => { by('token-color-ink').evidence[0].ref = 'http://example.org'; }, /not https/],
    ['an unknown evidence type', (m, by) => { by('rule-2').evidence = [E('vibes', D)]; }, /type "vibes" is not one of/],
    ['a candidate without an item', (m) => { m.items = m.items.filter((i) => i.id !== 'pattern-interaction-dead-links'); }, /candidate interaction-dead-links has no item/],
    ['a loved item without an item', (m) => { m.items = m.items.filter((i) => i.id !== 'loved-love-stack'); }, /loved item love-stack has no item/],
    ['a soul item that is not human-signal', (m, by) => { by('rule-2').soul = 'soul-one-ink'; }, /rule-2: carries soul-one-ink, so it must be human-signal/],
    ['a soul id without a heading', (m, by) => { by('rule-2').class = 'human-signal'; by('rule-2').evidence = [E('specific', D)]; by('rule-2').soul = 'soul-enter'; }, /soul-enter is used in the map but has no heading/],
    ['a heading not in the map', (m, by) => { by('motion-spin').soul = null; }, /soul\.md: soul-still is not carried by any item/],
    ['judge disagreement must be convention', (m, by) => { by('token-color-ink').evidence = [E('consistent', D)]; by('token-color-ink').judge = { model: 'gpt-5', class: 'slop', confidence: 0.7, note: '', agrees: false }; }, /the judge said slop and the lead human-signal/],
  ];
  for (const [label, fn, re] of rules) {
    test(`fails: ${label}`, async () => {
      const run = await ruledRun();
      edit(run, fn);
      const errors = checkIntent(run).errors;
      assert.ok(errors.some((e) => re.test(e)), `${label}: ${JSON.stringify(errors)}`);
    });
  }

  test('a disagreement is allowed against defended or loved evidence, and when the item is convention', async () => {
    const run = await ruledRun();
    edit(run, (m, by) => {
      by('token-color-ink').judge = { model: 'gpt-5', class: 'slop', confidence: 0.7, note: '', agrees: false };
      by('rule-1').judge = { model: 'gpt-5', class: 'slop', confidence: 0.7, note: '', agrees: false };
    });
    assert.deepEqual(checkIntent(run).errors, []);
  });

  test('soul.md: 3 to 15 decisions, each with Values, two evidence types and Never', async () => {
    const run = await ruledRun();
    put(run, 'intent/soul.md', SOUL.replace('- Evidence: consistent; costly', '- Evidence: costly').replace('- Never: a second accent\n', '').replace('- Values: 3 visible, 14 px apart', '- Values:'));
    const errors = checkIntent(run).errors;
    assert.ok(errors.some((e) => /soul-still Evidence names costly; it needs at least two/.test(e)), JSON.stringify(errors));
    assert.ok(errors.some((e) => /soul-one-ink has no Never line/.test(e)));
    assert.ok(errors.some((e) => /soul-stack has no Values/.test(e)));
    edit(run, (m, by) => { by('motion-spin').soul = null; by('loved-love-stack').soul = null; });
    put(run, 'intent/soul.md', SOUL.split('## 2.')[0]);
    assert.ok(checkIntent(run).errors.some((e) => /soul\.md has 1 decisions; it needs 3 to 15/.test(e)));
    fs.rmSync(path.join(run, 'intent', 'soul.md'));
    assert.ok(checkIntent(run).errors.some((e) => /no intent\/soul\.md/.test(e)));
  });
});

describe('intent questions', { concurrency: true }, () => {
  test('asks unruled items, catalog questions and ask: true items, with shots and three options', async () => {
    const run = baseRun();
    await yoinkAsync(['intent', 'draft', '--run', run]);
    edit(run, (m, by) => {
      for (const i of m.items) i.class = 'convention';
      by('rule-2').class = null;
      by('token-color-ink').ask = true;
      by('token-color-ink').evidence = [E('consistent', 'taste/measure/shots/desktop-03.png#top', 'ink on every button')];
    });
    const r = await yoinkAsync(['intent', 'questions', '--run', run]);
    assert.equal(r.code, 0, r.stderr);
    const file = read(run, 'intent/judge-questions.json');
    const byId = Object.fromEntries(file.questions.map((q) => [q.id, q]));
    assert.deepEqual(Object.keys(byId).sort(), [
      questionId('token-color-ink'), questionId('rule-2'), questionId('pattern-layout-icon-card-row'), questionId('pattern-layout-hero-misses-screen'),
    ].sort());
    assert.equal(byId[questionId('rule-2')].question, 'Look at Enter 400ms ease. Was this designed for this product, is it the standard way, or is it a default nobody chose?');
    assert.equal(byId[questionId('pattern-layout-icon-card-row')].question, CANDIDATES.candidates[0].questions[0]);
    assert.deepEqual(byId[questionId('token-color-ink')].shots, ['taste/measure/shots/desktop-03.png']);
    assert.deepEqual(byId[questionId('rule-2')].shots, ['taste/measure/shots/desktop-01.png', 'taste/measure/shots/desktop-02.png']);
    for (const q of file.questions) {
      assert.deepEqual(q.options, ['human-signal', 'convention', 'slop']);
      assert.deepEqual(Object.keys(q), ['id', 'question', 'shots', 'options']);
    }
  });

  test('leaks nothing, even when the lead wrote the answer into the item', async () => {
    const run = baseRun();
    await yoinkAsync(['intent', 'draft', '--run', run]);
    const catalog = loadCatalog();
    edit(run, (m, by) => {
      const card = by('pattern-layout-icon-card-row');
      card.subject = 'the Three icon cards in a row (layout-icon-card-row), which is obviously slop';
      card.class = null;
      card.note = 'Definitely a stock template, ruled with the catalog';
      card.evidence.push(E('center', 'taste/measure/shots/slop-proof.png', 'stock lucide icon, heading, one line'));
      card.evidence.push(E('unmentioned', 'voice/voice.json', 'no user names the cards anywhere'));
      const ink = by('token-color-ink');
      ink.subject = 'color.ink, which users love: the human-signal of the brand';
      ink.class = 'human-signal';
      ink.ask = true;
      ink.evidence = [E('loved', 'voice/voice.json#love-stack', 'eleven people praise the one ink')];
      ink.judge = { model: 'gpt-5', class: 'human-signal', confidence: 0.9, note: 'a careful single ink everywhere', agrees: true };
      const loved = by('loved-love-stack');
      loved.subject = 'the toast pile, a Pills on everything case';
      const dead = by('pattern-interaction-dead-links');
      dead.class = null;
      dead.subject = 'the footer links, Links that go nowhere';
    });
    const map = read(run, 'intent/intent-map.json');
    const file = buildQuestions(run, map, catalog.entries);
    const text = JSON.stringify(file.questions.map(({ options, ...q }) => q)).toLowerCase();
    assert.ok(file.questions.length >= 4);
    assert.doesNotMatch(text, /slop/);
    assert.doesNotMatch(text, /human-signal|\bconvention\b/);
    for (const e of catalog.entries) {
      assert.ok(!text.includes(e.id.toLowerCase()), `leaks id ${e.id}`);
      assert.ok(!text.includes(e.name.toLowerCase()), `leaks name ${e.name}`);
    }
    for (const leak of ['stock lucide icon', 'no user names the cards', 'eleven people', 'careful single ink', 'definitely a stock', 'voice/voice.json', 'users love', 'love-stack', 'pattern-', 'loved-']) {
      assert.ok(!text.includes(leak), `leaks "${leak}"`);
    }
    assert.ok(file.questions.every((q) => q.options.join() === 'human-signal,convention,slop'));
    // The same holds through the CLI, which asserts before writing.
    put(run, 'intent/intent-map.json', map);
    const r = await yoinkAsync(['intent', 'questions', '--run', run]);
    assert.equal(r.code, 0, r.stderr);
    assert.doesNotMatch(fs.readFileSync(path.join(run, 'intent', 'judge-questions.json'), 'utf8').replace(/"options": \[[^\]]*\]/g, ''), /slop/i);
  });
});

describe('intent merge', { concurrency: true }, () => {
  async function withAnswers(judge, answers) {
    const run = await ruledRun();
    put(run, 'intent/judge-answers.json', { judge, answers });
    return run;
  }

  test('refuses a judge from the same family as the lead', async () => {
    const run = await withAnswers('claude-sonnet-5-5', [{ id: questionId('rule-1'), class: 'convention', confidence: 0.5, saw: 'x' }]);
    const before = fs.readFileSync(path.join(run, 'intent', 'intent-map.json'), 'utf8');
    const r = await yoinkAsync(['intent', 'merge', '--run', run]);
    assert.equal(r.code, 1);
    assert.match(r.stderr, /not from a different model family .*refused/);
    assert.equal(fs.readFileSync(path.join(run, 'intent', 'intent-map.json'), 'utf8'), before);
  });

  test('refuses when the lead is not named', async () => {
    const run = await withAnswers('gpt-5.2', [{ id: questionId('rule-1'), class: 'convention', confidence: 0.5, saw: 'x' }]);
    edit(run, (m) => { m.ruled_by = null; });
    assert.match((await yoinkAsync(['intent', 'merge', '--run', run])).stderr, /no ruled_by/);
  });

  test('records each answer beside the ruling and prints the disagreements', async () => {
    const run = await withAnswers('gpt-5.2', [
      { id: questionId('rule-1'), class: 'convention', confidence: 0.6, saw: 'Plain ink on near-white.' },
      { id: questionId('pattern-layout-icon-card-row'), class: 'human-signal', confidence: 0.4, saw: 'Three cards with real screenshots.' },
    ]);
    const r = await yoinkAsync(['intent', 'merge', '--run', run]);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /disagree: pattern-layout-icon-card-row: lead slop, judge human-signal \(0\.4\)/);
    assert.match(r.stdout, /merged 2 answers; 1 disagreement/);
    const map = read(run, 'intent/intent-map.json');
    assert.deepEqual(map.items.find((i) => i.id === 'rule-1').judge, { model: 'gpt-5.2', class: 'convention', confidence: 0.6, note: 'Plain ink on near-white.', agrees: true });
    assert.equal(map.items.find((i) => i.id === 'pattern-layout-icon-card-row').judge.agrees, false);
    const check = await yoinkAsync(['intent', 'check', '--run', run]);
    assert.equal(check.code, 1);
    assert.match(check.stdout, /the judge said human-signal and the lead slop/);
  });

  test('a malformed answer merges nothing', async () => {
    const run = await withAnswers('gpt-5.2', [{ id: questionId('rule-1'), class: 'maybe', confidence: 2 }]);
    const r = await yoinkAsync(['intent', 'merge', '--run', run]);
    assert.equal(r.code, 1);
    assert.match(r.stdout, /class "maybe"/);
    assert.match(r.stdout, /confidence must be from 0 to 1/);
  });
});

describe('intent soul', { concurrency: true }, () => {
  test('adds a skeleton per new soul id, fills Protect from the ledger, and keeps every hand-written line', () => {
    const map = { items: [{ id: 'a', soul: 'soul-one-ink', subject: 'color.ink' }, { id: 'b', soul: 'soul-stack', subject: 'stack' }, { id: 'c', soul: 'soul-new-thing', subject: 'the new thing' }] };
    const ledger = { rows: [{ id: 'token-color-ink', soul: 'soul-one-ink' }, { id: 'el-button', soul: 'soul-one-ink' }, { id: 'motion-stack', soul: 'soul-stack' }] };
    const r = updateSoul(SOUL, map, ledger, 'Demo');
    assert.deepEqual(r.added, ['soul-new-thing']);
    const lines = r.text.split('\n');
    assert.ok(lines.includes('- Protect: `el-button`, `token-color-ink`'));
    assert.ok(lines.includes('- Protect: `motion-stack`'));
    assert.ok(lines.includes('## 4. the new thing    soul-new-thing'));
    const handWritten = SOUL.split('\n').filter((l) => !/^- Protect:/.test(l));
    for (const l of handWritten) assert.ok(lines.includes(l), `lost: ${l}`);
    assert.ok(lines.includes('- Protect:'), 'soul-still has no ledger rows: its Protect line is left as written');
    assert.equal(updateSoul(r.text, map, ledger, 'Demo').text, r.text, 'idempotent');
  });

  test('through the CLI with a real ledger', async () => {
    const run = await ruledRun();
    put(run, 'parity-ledger.json', { version: 1, target: 'demo', rows: [
      { id: 'token-color-ink', kind: 'token', title: 'Ink', priority: 'P0', source: { evidence: [{ type: 'digest', ref: D }], measured: {}, how: 'measured' }, check: { type: 'value', ref: 'color.ink' }, status: 'not-started', protected: true, soul: 'soul-one-ink', clone: { evidence: [], measured: {}, result: null }, judge: null, seam: null, change: null, notes: '' },
    ] });
    const r = await yoinkAsync(['intent', 'soul', '--run', run]);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /0 sections added, 1 Protect line/);
    const text = fs.readFileSync(path.join(run, 'intent', 'soul.md'), 'utf8');
    assert.match(text, /## 1\. One ink    soul-one-ink\n- Values: #171717 on every action\n- Evidence: consistent \(digest\); defended \(team\.md\)\n- Protect: `token-color-ink`\n- Never: a second accent\n/);
    assert.match(text, /- Protect: \(filled from the ledger in stage 7\)/);
  });
});
