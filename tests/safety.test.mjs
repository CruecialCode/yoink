import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { CLASSES, NAV_KEYS, classify, gate, logAction } from '../scripts/lib/safety.mjs';
import { withDefaults } from '../scripts/lib/run.mjs';
import { readJsonl } from '../scripts/lib/fsx.mjs';
import { YoinkError } from '../scripts/lib/errors.mjs';
import { tmpDir } from './_helpers.mjs';

const MUTATIONS = CLASSES.filter((c) => c !== 'read');

function target(safety, accounts = [{ id: 'main', kind: 'real' }, { id: 'scratch1', kind: 'scratch' }, { id: 'none', kind: 'none' }]) {
  return withDefaults({ name: 'T', slug: 't', kind: 'web', urls: ['https://t.test'], accounts, safety });
}
const act = (o) => ({ stage: 4, instrument: 'manual', label: 'look at the page', ...o });

test('the class and key lists', () => {
  assert.deepEqual(CLASSES, ['read', 'write', 'send', 'post', 'purchase', 'delete', 'account']);
  assert.ok(NAV_KEYS.includes('Shift+Tab') && NAV_KEYS.includes('Escape') && !NAV_KEYS.includes('Enter'));
});

test('an answer tile can change a shared result in one action, even if its own label is just content', () => {
  for (const label of ['choose the second poll tile', 'press Enter on the survey', 'click an RSVP option',
    'select a rating', 'vote', 'add your opinion', 'raise hand']) {
    assert.equal(classify(act({ class: 'read', account: 'main', label }), target({})).decision, 'blocked', label);
  }
  const read = { class: 'read', account: 'main' };
  assert.equal(classify(act({ ...read, label: 'Click Zoom', on: 'Meeting tool poll' }), target({})).decision, 'blocked');
  assert.equal(classify(act({ ...read, label: 'inspect poll geometry' }), target({})).decision, 'allowed');
});

test('unknown class is a usage error', () => {
  assert.throws(() => classify(act({ class: 'explode', account: 'main' }), target({})),
    (e) => e instanceof YoinkError && e.exitCode === 2);
});

test('account resolution: given id, the only account, else name it', () => {
  const t = target({});
  assert.equal(classify(act({ class: 'read' }), t).decision, 'blocked');
  assert.match(classify(act({ class: 'read' }), t).reason, /name the account/);
  assert.match(classify(act({ class: 'read', account: 'ghost' }), t).reason, /not in target.yaml/);
  const one = target({}, [{ id: 'solo', kind: 'none' }]);
  const v = classify(act({ class: 'read' }), one);
  assert.equal(v.decision, 'allowed');
  assert.equal(v.account, 'solo');
});

test('read is allowed under every mode', () => {
  for (const mutations of ['deny', 'scratch-only', 'allow']) {
    const v = classify(act({ class: 'read', account: 'main' }), target({ mutations }));
    assert.equal(v.decision, 'allowed', mutations);
    assert.match(v.reason, new RegExp(`mutations: ${mutations}, class read`));
  }
});

test('tripwire: a mutation word in a read is blocked, then allowed with an ack', () => {
  const t = target({});
  for (const [field, text, word] of [
    ['label', 'Delete the draft', 'delete'],
    ['on', 'button:has-text("Share")', 'share'],
    ['command', ['cua-driver', 'click', 'Submit'], 'submit'],
    ['label', 'open the menu then sign  out', 'sign out'],
    ['label', 'Log-out link', 'log out'],
  ]) {
    const v = classify(act({ class: 'read', account: 'main', [field]: text }), t);
    assert.equal(v.decision, 'blocked', text);
    assert.match(v.reason, new RegExp(`tripwire: "${word}"`));
    const acked = classify(act({ class: 'read', account: 'main', [field]: text, ack: 'only opens a menu' }), t);
    assert.equal(acked.decision, 'allowed');
    assert.match(acked.reason, /acknowledged/);
  }
  for (const text of ['open the sender list', 'reposted items', 'Saved views', 'merged PRs tab']) {
    assert.equal(classify(act({ class: 'read', account: 'main', label: text }), t).decision, 'allowed', text);
  }
  assert.equal(classify(act({ class: 'read', account: 'main', label: 'send', ack: '   ' }), t).decision, 'blocked',
    'a blank ack is no ack');
});

test('keys: navigation keys only on a real account that may not mutate', () => {
  const t = target({});
  assert.equal(classify(act({ class: 'read', account: 'main', keys: ['Tab', 'shift+tab', 'ArrowDown', 'Escape'] }), t).decision, 'allowed');
  for (const key of ['k', 'Enter', 'Space', 'Delete', 'Meta+K', 'Control+Enter']) {
    const v = classify(act({ class: 'read', account: 'main', keys: ['Tab', key] }), t);
    assert.equal(v.decision, 'blocked', key);
    assert.match(v.reason, new RegExp(`keys: "${key.replace('+', '\\+')}" is not a navigation key`));
  }
  assert.equal(classify(act({ class: 'read', account: 'main', keys: 'Meta+K', ack: 'opens the command menu only' }), t).decision, 'allowed');
  assert.equal(classify(act({ class: 'read', account: 'scratch1', keys: ['Meta+K'] }), t).decision, 'allowed', 'scratch account');
  assert.equal(classify(act({ class: 'read', account: 'none', keys: ['x'] }), t).decision, 'allowed', 'logged out');
  const allowMain = target({ mutations: 'allow', allow: ['write'], allow_accounts: ['main'] });
  assert.equal(classify(act({ class: 'read', account: 'main', keys: ['Meta+K'] }), allowMain).decision, 'allowed',
    'a real account permitted to mutate may type');
});

test('deny blocks every mutation class', () => {
  for (const cls of MUTATIONS) {
    for (const account of ['main', 'scratch1', 'none']) {
      const v = classify(act({ class: cls, account }), target({ mutations: 'deny' }));
      assert.equal(v.decision, 'blocked', `${cls} on ${account}`);
      assert.equal(v.reason, `mutations: deny, class ${cls}`);
    }
  }
});

test('scratch-only allows mutations on a scratch account only', () => {
  const t = target({ mutations: 'scratch-only' });
  for (const cls of MUTATIONS) {
    assert.equal(classify(act({ class: cls, account: 'scratch1' }), t).decision, 'allowed', cls);
    const real = classify(act({ class: cls, account: 'main' }), t);
    assert.equal(real.decision, 'blocked');
    assert.match(real.reason, /scratch-only.*not scratch/);
    assert.equal(classify(act({ class: cls, account: 'none' }), t).decision, 'blocked');
  }
});

test('allow: only listed classes on listed accounts; purchase never implied', () => {
  const t = target({ mutations: 'allow', allow: ['write', 'delete'], allow_accounts: ['main'] });
  for (const cls of MUTATIONS) {
    const v = classify(act({ class: cls, account: 'main' }), t);
    assert.equal(v.decision, ['write', 'delete'].includes(cls) ? 'allowed' : 'blocked', cls);
  }
  assert.match(classify(act({ class: 'purchase', account: 'main' }), t).reason, /not in safety.allow/);
  const other = classify(act({ class: 'write', account: 'scratch1' }), t);
  assert.equal(other.decision, 'blocked');
  assert.match(other.reason, /not in safety.allow_accounts/);

  const noAccounts = target({ mutations: 'allow', allow: ['write'], allow_accounts: [] });
  assert.equal(classify(act({ class: 'write', account: 'scratch1' }), noAccounts).decision, 'allowed',
    'empty allow_accounts means scratch accounts');
  assert.match(classify(act({ class: 'write', account: 'main' }), noAccounts).reason, /not scratch and safety.allow_accounts is empty/);
});

test('gate logs every decision before returning, with the safety.md fields', () => {
  const dir = tmpDir();
  const t = target({ mutations: 'scratch-only' });
  const decisions = [
    gate(dir, t, act({ class: 'read', account: 'main', on: 'text=Docs', action: 'click', target: 'https://t.test/' })),
    gate(dir, t, act({ class: 'read', account: 'main', label: 'delete it' })),
    gate(dir, t, act({ class: 'write', account: 'main' })),
    gate(dir, t, act({ class: 'write', account: 'scratch1', keys: ['Meta+K'], command: ['echo', 'token=' + 'abcd' + '1234'] })),
    gate(dir, t, act({ class: 'read' })),
  ];
  const log = readJsonl(path.join(dir, 'actions.jsonl'));
  assert.equal(log.length, 5);
  assert.deepEqual(log.map((e) => e.decision), ['allowed', 'blocked', 'blocked', 'allowed', 'blocked']);
  assert.deepEqual(log, decisions);
  const fields = ['ts', 'stage', 'instrument', 'account', 'target', 'action', 'on', 'class', 'decision', 'reason', 'label', 'ack'];
  for (const e of log) for (const f of fields) assert.ok(f in e, `${f} in ${JSON.stringify(e)}`);
  assert.match(log[0].ts, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
  assert.equal(log[0].on, 'text=Docs');
  assert.deepEqual(log[3].keys, ['Meta+K']);
  assert.doesNotMatch(log[3].command, /abcd1234/, 'command is scrubbed before logging');
});

test('logAction stamps and appends', () => {
  const dir = tmpDir();
  const e = logAction(dir, { stage: 0, decision: 'simulated' });
  assert.ok(e.ts);
  assert.deepEqual(readJsonl(path.join(dir, 'actions.jsonl')), [e]);
});
