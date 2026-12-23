import path from 'node:path';
import { YoinkError } from './errors.mjs';
import { appendJsonl } from './fsx.mjs';
import { scrubText } from './secrets.mjs';

export const CLASSES = ['read', 'write', 'send', 'post', 'purchase', 'delete', 'account'];
export const MUTATION_CLASSES = CLASSES.filter((c) => c !== 'read');
export const NAV_KEYS = [
  'Tab', 'Shift+Tab',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Escape', 'PageUp', 'PageDown', 'Home', 'End',
];
export const MUTATION_WORDS = [
  'send', 'post', 'publish', 'delete', 'remove', 'archive', 'pay', 'buy', 'purchase', 'subscribe',
  'upgrade', 'invite', 'share', 'submit', 'confirm', 'save', 'assign', 'merge', 'deploy', 'reset',
  'revoke', 'sign out', 'log out', 'vote', 'upvote', 'downvote', 'cast ballot', 'post anonymously',
  'post as yourself', 'add your opinion', 'react', 'rsvp', 'join session', 'raise hand',
];

const TRIPWIRE = new RegExp(
  `(?<![A-Za-z0-9_])(${MUTATION_WORDS.map((w) => w.replace(/ /g, '[\\s_-]+')).join('|')})(?![A-Za-z0-9_])`,
  'i',
);
const NAV_LOWER = new Map(NAV_KEYS.map((k) => [k.toLowerCase(), k]));

function textOf(v) {
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) return v.map(String).join(' ');
  return String(v);
}

function hasAck(action) {
  return typeof action.ack === 'string' && action.ack.trim() !== '';
}

function keyList(keys) {
  if (keys === null || keys === undefined || keys === '') return [];
  return (Array.isArray(keys) ? keys : [keys]).map(String).filter((k) => k !== '');
}

function resolveAccount(action, target) {
  const accounts = Array.isArray(target.accounts) ? target.accounts : [];
  if (action.account !== undefined && action.account !== null && action.account !== '') {
    const found = accounts.find((a) => String(a.id) === String(action.account));
    if (!found) return { error: `account "${action.account}" is not in target.yaml` };
    return { account: found };
  }
  if (accounts.length === 1) return { account: accounts[0] };
  if (accounts.length === 0) return { error: 'target.yaml has no accounts: name the account' };
  return { error: `${accounts.length} accounts in target.yaml: name the account` };
}

// May this account receive mutations at all? Used by the key rule, which guards a `read` action.
function mayMutate(account, safety) {
  if (safety.mutations === 'scratch-only') return account.kind === 'scratch';
  if (safety.mutations === 'allow') return allowsAccount(account, safety) && (safety.allow || []).length > 0;
  return false;
}

function allowsAccount(account, safety) {
  const ids = (safety.allow_accounts || []).map(String);
  if (ids.length === 0) return account.kind === 'scratch';
  return ids.includes(String(account.id));
}

export function classify(action, target) {
  const cls = action.class;
  if (!CLASSES.includes(cls)) {
    throw new YoinkError(`unknown class "${cls ?? ''}": one of ${CLASSES.join(', ')}`, 2);
  }
  const safety = target.safety || {};
  const mode = safety.mutations || 'deny';
  const decide = (decision, reason, account) => ({ class: cls, decision, reason, account: account ? String(account.id) : (action.account ?? null) });

  const { account, error } = resolveAccount(action, target);
  if (error) return decide('blocked', error, null);
  const acct = `account ${account.id} (${account.kind})`;

  if (cls === 'read') {
    const ack = hasAck(action);
    const text = [textOf(action.label), textOf(action.on), textOf(action.command)].join('\n');
    // An answer can be labelled only with its content. A row, tile, key
    // press or radio change can commit before a second control appears.
    if (/\b(?:activate|choose|pick|click|tap|select|press|toggle)\b/i.test(text)
        && /\b(?:poll|ballot|rating|reaction|survey|rsvp|quiz answer)\b/i.test(text) && !ack) {
      return decide('blocked', 'possible one-step response. Inspect the control without activating it or classify the effect', account);
    }
    const hit = text.match(TRIPWIRE);
    if (hit && !ack) {
      const word = hit[1].toLowerCase().replace(/[\s_-]+/g, ' ');
      return decide('blocked', `tripwire: "${word}" in a read action; give it its real class or an ack`, account);
    }
    const notes = [];
    if (hit) notes.push(`tripwire "${hit[1].toLowerCase()}" acknowledged`);

    if (account.kind === 'real' && !mayMutate(account, safety)) {
      const bad = keyList(action.keys).filter((k) => !NAV_LOWER.has(k.toLowerCase()));
      if (bad.length && !ack) {
        return decide('blocked', `keys: "${bad[0]}" is not a navigation key, and ${acct} may not mutate (mutations: ${mode})`, account);
      }
      if (bad.length) notes.push(`non-navigation key "${bad[0]}" acknowledged`);
    }
    return decide('allowed', [`mutations: ${mode}, class read`, ...notes].join('; '), account);
  }

  if (mode === 'deny') return decide('blocked', `mutations: deny, class ${cls}`, account);
  if (mode === 'scratch-only') {
    if (account.kind === 'scratch') return decide('allowed', `mutations: scratch-only, class ${cls}, ${acct}`, account);
    return decide('blocked', `mutations: scratch-only, class ${cls}, ${acct} is not scratch`, account);
  }
  if (mode === 'allow') {
    const allow = (safety.allow || []).map(String);
    if (!allow.includes(cls)) {
      return decide('blocked', `mutations: allow, class ${cls} is not in safety.allow [${allow.join(', ')}]`, account);
    }
    if (!allowsAccount(account, safety)) {
      const ids = safety.allow_accounts || [];
      const why = ids.length
        ? `is not in safety.allow_accounts [${ids.join(', ')}]`
        : 'is not scratch and safety.allow_accounts is empty';
      return decide('blocked', `mutations: allow, class ${cls}, ${acct} ${why}`, account);
    }
    return decide('allowed', `mutations: allow, class ${cls} in safety.allow, ${acct} permitted`, account);
  }
  return decide('blocked', `safety.mutations "${mode}" is not deny, scratch-only or allow`, account);
}

function stamp() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function logAction(runDir, entry) {
  const logged = { ts: stamp(), ...entry };
  appendJsonl(path.join(runDir, 'actions.jsonl'), logged);
  return logged;
}

// Classify, then log, before the caller does anything. The command is logged scrubbed: a token in
// an argument must not land in the action log.
export function gate(runDir, target, action) {
  const verdict = classify(action, target);
  const keys = keyList(action.keys);
  const command = textOf(action.command);
  const entry = {
    stage: action.stage ?? null,
    instrument: action.instrument ?? null,
    account: verdict.account,
    target: action.target ?? null,
    action: action.action ?? null,
    on: action.on ?? null,
    class: verdict.class,
    decision: verdict.decision,
    reason: verdict.reason,
    label: action.label ?? null,
    ack: hasAck(action) ? action.ack : null,
  };
  if (keys.length) entry.keys = keys;
  if (command) entry.command = scrubText(command).text;
  return logAction(runDir, entry);
}
