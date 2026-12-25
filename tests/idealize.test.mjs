import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeRun } from './_helpers.mjs';
import { yoinkAsync } from './_spawn.mjs';
import { budgetNumbers, checkIdealize, renderIdealize } from '../scripts/commands/idealize.mjs';

const TARGET = 'name: Demo\nslug: demo\nkind: web\nurls: [https://demo.test]\nidealize:\n  max_changed_share: 0.2\n';
const put = (run, rel, v) => {
  const f = path.join(run, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, typeof v === 'string' ? v : JSON.stringify(v, null, 2) + '\n');
};

const row = (id, extra = {}) => ({
  id, kind: id.startsWith('token-') ? 'token' : 'element', title: id, priority: 'P1',
  source: { evidence: [{ type: 'digest', ref: 'taste/tokens.json' }], measured: {}, how: 'measured' },
  check: { type: 'manual', ref: null }, status: 'not-started', protected: false, soul: null,
  clone: { evidence: [], measured: {}, result: null }, judge: null, seam: null, change: null, notes: '', ...extra,
});

function change(extra = {}) {
  return {
    id: 'ideal-toast-inset', title: 'Toasts clear the bottom bar on phones',
    cites: [{ type: 'complaint', ref: 'complaint-covers-submit' }],
    rows: ['el-toast-offset'], protects: ['soul-stack'],
    source_value: 'bottom offset 16 px',
    replacement: { value: 'bottom offset 16 px plus the safe-area inset', drawn_from: 'token space.step-4, already used for the desktop offset' },
    kept: 'Toasts open, stack and dismiss as before, above the action bar',
    why: 'The offset ignores the home indicator; 14 people report covered buttons', status: 'planned', ...extra,
  };
}

function setup({ plan, rows } = {}) {
  const run = makeRun(TARGET);
  put(run, 'taste/tokens.json', { space: { 'step-4': { value: '16px', role: 'offset', how: 'measured', evidence: 'x' } }, color: {} });
  put(run, 'taste/rules.md', 'Feels: calm\nRules:\n- Ink #171717\n- Offsets 16px\nAvoid: x\n');
  put(run, 'intent/soul.md', '# Demo: soul\n## 1. The stack    soul-stack\n- Values: 3\n- Evidence: loved; specific\n- Protect:\n- Never: a list\n');
  put(run, 'voice/voice.json', { items: [
    { id: 'complaint-covers-submit', kind: 'complaint', disposition: 'fix', reason: 'defect' },
    { id: 'complaint-price', kind: 'complaint', disposition: 'out-of-scope', reason: 'pricing' },
  ] });
  put(run, 'intent/intent-map.json', { ruled_by: 'claude-opus-5-5', items: [
    { id: 'pattern-layout-icon-card-row', kind: 'layout', class: 'slop' },
    { id: 'token-color-accent', kind: 'token', class: 'human-signal' },
  ] });
  const base = rows ?? [
    ...Array.from({ length: 8 }, (_, i) => row(`el-filler-${i + 1}`)),
    row('el-toast-offset'), row('el-cards'),
    row('el-stack', { protected: true, soul: 'soul-stack', priority: 'P0' }),
    row('ideal-toast-inset', { source: { evidence: [{ type: 'doc', ref: 'idealize.json', note: 'ideal-toast-inset' }], measured: {}, how: 'by-eye' } }),
  ];
  put(run, 'parity-ledger.json', { version: 1, target: 'demo', rows: base });
  put(run, 'idealize.json', plan ?? { budget: { max_changed_share: 0.15 }, changes: [change()] });
  return run;
}

describe('idealize check', () => {
  test('a valid plan passes, through the CLI too', async () => {
    const run = setup();
    assert.deepEqual(checkIdealize(run), []);
    const r = await yoinkAsync(['idealize', 'check', '--run', run]);
    assert.equal(r.code, 0, r.stdout);
    assert.match(r.stdout, /ok, 1 change/);
  });

  test('a plan with no changes is valid', () => {
    assert.deepEqual(checkIdealize(setup({ plan: { budget: { max_changed_share: 0.15 }, changes: [] } })), []);
  });

  test('taking an ability away needs a home for it or the owner\'s words', () => {
    const plan = (extra) => ({ budget: { max_changed_share: 0.15 }, changes: [change(extra)] });
    assert.match(checkIdealize(setup({ plan: plan({ kept: ' ' }) })).join('\n'), /what a person can see or do \(el-toast-offset\)/);
    assert.deepEqual(checkIdealize(setup({ plan: plan({ kept: undefined, user_approved: 'Drop it, I never use it' }) })), []);
  });

  const rules = [
    ['id must start ideal-', { id: 'toast-inset' }, /must start with ideal-/],
    ['missing title and why', { title: '', why: undefined }, /missing title.*|missing why/],
    ['no citation', { cites: [] }, /cites no reason/],
    ['a complaint that is not fix', { cites: [{ type: 'complaint', ref: 'complaint-price' }] }, /disposition is out-of-scope, not fix/],
    ['an unknown complaint', { cites: [{ type: 'complaint', ref: 'complaint-nope' }] }, /not a complaint in voice/],
    ['a slop citation not ruled slop', { cites: [{ type: 'slop', ref: 'token-color-accent' }] }, /ruled human-signal, not slop/],
    ['a taste citation', { cites: [{ type: 'taste', ref: 'it looks nicer' }] }, /only complaint and slop are reasons/],
    ['no rows', { rows: [] }, /names no ledger rows/],
    ['a row not in the ledger', { rows: ['el-ghost'] }, /row el-ghost is not in the ledger/],
    ['a protected row', { rows: ['el-toast-offset', 'el-stack'] }, /row el-stack is protected \(soul-stack\)/],
    ['protects an unknown soul', { protects: ['soul-nope'] }, /protects soul-nope, which is not a decision/],
    ['no drawn_from', { replacement: { value: 'x' } }, /replacement needs drawn_from/],
    ['drawn_from generic taste', { replacement: { value: 'x', drawn_from: 'the 8px grid every good site uses' } }, /names no token .*no rule number .*no soul decision/],
    ['no matching ideal- row', { id: 'ideal-other' }, /no ideal-other row in the ledger/],
  ];
  for (const [label, patch, re] of rules) {
    test(`fails: ${label}`, () => {
      const problems = checkIdealize(setup({ plan: { budget: { max_changed_share: 0.15 }, changes: [change(patch)] } }));
      assert.ok(problems.some((p) => re.test(p)), `${label}: ${JSON.stringify(problems)}`);
    });
  }

  test('drawn_from may name a rule number or a soul decision instead of a token', () => {
    for (const drawn of ['rule 2: offsets are 16px', 'the spacing of soul-stack']) {
      assert.deepEqual(checkIdealize(setup({ plan: { changes: [change({ replacement: { value: 'x', drawn_from: drawn } })] } })), [], drawn);
    }
    const bad = checkIdealize(setup({ plan: { changes: [change({ replacement: { value: 'x', drawn_from: 'rule 9' } })] } }));
    assert.ok(bad.some((p) => /names no token/.test(p)));
  });

  test('a slop citation of an item ruled slop is a reason', () => {
    assert.deepEqual(checkIdealize(setup({ plan: { changes: [change({ cites: [{ type: 'slop', ref: 'pattern-layout-icon-card-row' }] })] } })), []);
  });
});

describe('idealize budget', () => {
  test('changed rows over the ledger rows that are not ideal- rows, against the plan budget or target.yaml', async () => {
    const run = setup();
    const ledger = JSON.parse(fs.readFileSync(path.join(run, 'parity-ledger.json'), 'utf8'));
    assert.deepEqual(budgetNumbers({ changes: [change()] }, ledger), { changed: 1, total: 11, share: 1 / 11, protected: 0 });
    // Two rows of 11 is 18.2 percent: over 15, under the 20 in target.yaml when the plan names no budget.
    const two = { changes: [change({ rows: ['el-toast-offset', 'el-cards'] })] };
    put(run, 'idealize.json', { budget: { max_changed_share: 0.15 }, ...two });
    assert.ok(checkIdealize(run).some((p) => p === 'budget: 2 of 11 rows is 18.2 percent, over the 15.0 percent budget'), JSON.stringify(checkIdealize(run)));
    put(run, 'idealize.json', two);
    assert.deepEqual(checkIdealize(run), []);
    const r = await yoinkAsync(['idealize', 'check', '--run', run]);
    assert.equal(r.code, 0);
  });
});

describe('idealize render and status', () => {
  test('render is deterministic: the budget line, the table, one section per change', async () => {
    const run = setup();
    const r1 = await yoinkAsync(['idealize', 'render', '--run', run]);
    assert.equal(r1.code, 0, r1.stderr);
    const md = fs.readFileSync(path.join(run, 'idealize.md'), 'utf8');
    assert.match(md, /^# Idealization plan\n\nBudget: 1 of 11 rows, 9\.1 percent of a 15 percent budget, 0 protected\.\n/);
    assert.match(md, /\| Change \| Before: the source \| After: the clone \| Why \|\n\|---\|---\|---\|---\|\n\| Toasts clear the bottom bar on phones \| bottom offset 16 px \| bottom offset 16 px plus the safe-area inset \| The offset ignores the home indicator; 14 people report covered buttons \(complaint `complaint-covers-submit`\) \|/);
    assert.match(md, /## Toasts clear the bottom bar on phones\n\n`ideal-toast-inset`, planned\.\n\n- Why: /);
    assert.match(md, /- Drawn from: token space\.step-4, already used for the desktop offset/);
    const r2 = await yoinkAsync(['idealize', 'render', '--run', run]);
    assert.match(r2.stdout, /unchanged/);
    assert.equal(fs.readFileSync(path.join(run, 'idealize.md'), 'utf8'), md);
    const ledger = JSON.parse(fs.readFileSync(path.join(run, 'parity-ledger.json'), 'utf8'));
    assert.equal(renderIdealize({ changes: [] }, ledger, 0.15), '# Idealization plan\n\nBudget: 0 of 11 rows, 0 percent of a 15 percent budget, 0 protected.\n\nNo changes: the clone matches the source everywhere. The source is clean enough as it is.\n');
  });

  test('status: planned until every row is improved by the change; the ideal- row matched or not', async () => {
    const run = setup();
    let r = await yoinkAsync(['idealize', 'status', '--run', run, '--json']);
    assert.deepEqual(JSON.parse(r.stdout).changes, [{ id: 'ideal-toast-inset', state: 'planned', ideal_row: 'ideal-toast-inset', judged: false }]);
    const ledger = JSON.parse(fs.readFileSync(path.join(run, 'parity-ledger.json'), 'utf8'));
    Object.assign(ledger.rows.find((x) => x.id === 'el-toast-offset'), { status: 'improved', change: 'ideal-toast-inset' });
    put(run, 'parity-ledger.json', ledger);
    r = await yoinkAsync(['idealize', 'status', '--run', run]);
    assert.match(r.stdout, /ideal-toast-inset: applied; ideal-toast-inset not yet matched/);
  });
});
