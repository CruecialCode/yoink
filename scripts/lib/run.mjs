import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { YoinkError } from './errors.mjs';
import { parseYaml } from './yaml.mjs';

export const KINDS = ['web', 'electron', 'native-mac', 'mobile'];
export const ACCOUNT_KINDS = ['none', 'scratch', 'real'];
export const MUTATION_MODES = ['deny', 'scratch-only', 'allow'];
export const NETWORK_MODES = ['observe', 'block-writes'];
export const MUTATION_CLASSES = ['write', 'send', 'post', 'purchase', 'delete', 'account'];
export const DEPTH_KEYS = ['team', 'voice', 'taste', 'intent', 'build', 'capture'];
export const DEPTHS = ['skip', 'light', 'full'];
export const DEFAULT_VIEWPORTS = [
  { id: 'desktop', width: 1440, height: 900, dpr: 1 },
  { id: 'phone', width: 390, height: 844, dpr: 2, mobile: true },
];
const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isKebab(s) {
  return typeof s === 'string' && KEBAB.test(s);
}

export function skillDir() {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
}

export function findRun(flagValue, cwd = process.cwd()) {
  const dir = path.resolve(cwd, flagValue || process.env.YOINK_RUN || '.');
  if (fs.existsSync(path.join(dir, 'target.yaml'))) return dir;
  if (fs.existsSync(path.join(dir, 'DECONSTRUCTION.md'))) {
    throw new YoinkError(`no target.yaml in ${dir}. For a study, use Y check --study "${dir}"`, 2);
  }
  if (flagValue) throw new YoinkError(`no target.yaml in --run ${flagValue}`, 2);
  if (process.env.YOINK_RUN) throw new YoinkError(`no target.yaml in $YOINK_RUN (${process.env.YOINK_RUN})`, 2);
  throw new YoinkError('no run: pass --run <dir>, set $YOINK_RUN, or run from a folder with target.yaml', 2);
}

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function mapOr(v) {
  return isMap(v) ? v : {};
}

function listOr(v) {
  if (v === null || v === undefined) return [];
  return v;
}

// Parse target.yaml and fill defaults without validating, for commands (detect, init) that must
// work on a run whose target.yaml is still being filled in.
export function readTarget(runDir) {
  const file = path.join(runDir, 'target.yaml');
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') throw new YoinkError(`no target.yaml in ${runDir}`, 2);
    throw err;
  }
  let raw;
  try {
    raw = parseYaml(text);
  } catch (err) {
    if (err instanceof YoinkError) throw new YoinkError(`target.yaml: ${err.message}`, 2);
    throw err;
  }
  if (!isMap(raw)) throw new YoinkError('target.yaml: the top level must be a map', 2);
  return withDefaults(raw);
}

export function withDefaults(raw) {
  const t = { ...raw };
  t.urls = listOr(t.urls);
  t.repos = listOr(t.repos);
  t.people = listOr(t.people);
  t.app = { path: null, bundle_id: null, ...mapOr(t.app) };
  t.accounts = t.accounts === null || t.accounts === undefined
    ? [{ id: 'none', kind: 'none', note: 'logged out' }]
    : t.accounts;
  const safety = mapOr(t.safety);
  t.safety = {
    ...safety,
    mutations: safety.mutations ?? 'deny',
    allow: listOr(safety.allow),
    allow_accounts: listOr(safety.allow_accounts),
    network: safety.network ?? 'observe',
  };
  t.viewports = t.viewports === null || t.viewports === undefined
    ? DEFAULT_VIEWPORTS.map((v) => ({ ...v }))
    : t.viewports;
  const depth = mapOr(t.depth);
  t.depth = { ...depth };
  for (const k of DEPTH_KEYS) t.depth[k] = depth[k] ?? 'full';
  t.intent = listOr(t.intent);
  const clone = mapOr(t.clone);
  t.clone = { stack: null, url: null, start: null, built_by: null, ...clone, path: clone.path ?? 'clone', build: clone.build ?? true };
  const parity = mapOr(t.parity);
  t.parity = {
    ...parity,
    channel_threshold: parity.channel_threshold ?? 16,
    max_diff_pct: parity.max_diff_pct ?? 1.0,
  };
  const idealize = mapOr(t.idealize);
  t.idealize = { ...idealize, max_changed_share: idealize.max_changed_share ?? 0.15 };
  t.use = t.use ?? 'private';
  return t;
}

function duplicates(list) {
  const seen = new Set();
  const dup = new Set();
  for (const item of list) {
    if (!isMap(item) || item.id === undefined || item.id === null) continue;
    const id = String(item.id);
    if (seen.has(id)) dup.add(id);
    seen.add(id);
  }
  return [...dup];
}

export function validateTarget(target) {
  const p = [];
  const t = target || {};
  if (typeof t.name !== 'string' || t.name.trim() === '') p.push('name is missing');
  if (!isKebab(t.slug)) p.push(`slug "${t.slug ?? ''}" is not kebab-case`);
  if (!KINDS.includes(t.kind)) p.push(`kind "${t.kind ?? ''}" is not one of ${KINDS.join(', ')}`);

  if (!Array.isArray(t.urls)) p.push('urls must be a list');
  else if (t.kind === 'web' && t.urls.filter((u) => typeof u === 'string' && u.trim()).length === 0) {
    p.push('a web target needs at least one url in urls');
  }
  if ((t.kind === 'electron' || t.kind === 'native-mac') && !(isMap(t.app) && typeof t.app.path === 'string' && t.app.path.trim())) {
    p.push(`a ${t.kind} target needs app.path`);
  }

  if (!Array.isArray(t.accounts)) p.push('accounts must be a list');
  else {
    t.accounts.forEach((a, i) => {
      if (!isMap(a) || a.id === undefined || a.id === null || String(a.id) === '') {
        p.push(`accounts[${i}] has no id`);
        return;
      }
      if (!ACCOUNT_KINDS.includes(a.kind)) {
        p.push(`account ${a.id}: kind "${a.kind ?? ''}" is not one of ${ACCOUNT_KINDS.join(', ')}`);
      }
    });
    for (const id of duplicates(t.accounts)) p.push(`duplicate account id "${id}"`);
  }

  const s = isMap(t.safety) ? t.safety : {};
  if (!MUTATION_MODES.includes(s.mutations)) {
    p.push(`safety.mutations "${s.mutations ?? ''}" is not one of ${MUTATION_MODES.join(', ')}`);
  }
  if (!Array.isArray(s.allow)) p.push('safety.allow must be a list');
  else {
    for (const c of s.allow) {
      if (!MUTATION_CLASSES.includes(c)) p.push(`safety.allow entry "${c}" is not a mutation class (${MUTATION_CLASSES.join(', ')})`);
    }
  }
  if (!Array.isArray(s.allow_accounts)) p.push('safety.allow_accounts must be a list');
  else if (Array.isArray(t.accounts)) {
    const ids = new Set(t.accounts.filter(isMap).map((a) => String(a.id)));
    for (const id of s.allow_accounts) {
      if (!ids.has(String(id))) p.push(`safety.allow_accounts entry "${id}" is not an account id`);
    }
  }
  if (!NETWORK_MODES.includes(s.network)) {
    p.push(`safety.network "${s.network ?? ''}" is not one of ${NETWORK_MODES.join(', ')}`);
  }

  if (!Array.isArray(t.viewports)) p.push('viewports must be a list');
  else {
    t.viewports.forEach((v, i) => {
      const label = isMap(v) && v.id ? `viewport ${v.id}` : `viewports[${i}]`;
      if (!isMap(v) || v.id === undefined || v.id === null || v.id === '') p.push(`${label} has no id`);
      for (const k of ['width', 'height']) {
        if (!isMap(v) || !Number.isInteger(v[k]) || v[k] <= 0) p.push(`${label} needs a positive integer ${k}`);
      }
    });
    for (const id of duplicates(t.viewports)) p.push(`duplicate viewport id "${id}"`);
  }

  if (isMap(t.depth)) {
    for (const k of DEPTH_KEYS) {
      if (!DEPTHS.includes(t.depth[k])) p.push(`depth.${k} "${t.depth[k] ?? ''}" is not one of ${DEPTHS.join(', ')}`);
    }
  }

  if (!Array.isArray(t.intent)) p.push('intent must be a list');
  else {
    t.intent.forEach((e, i) => {
      if (!isMap(e) || !e.id) p.push(`intent[${i}] has no id`);
    });
    for (const id of duplicates(t.intent)) p.push(`duplicate intent id "${id}"`);
  }

  if (t.use !== 'private' && t.use !== 'public') p.push(`use "${t.use ?? ''}" is not private or public`);
  return p;
}

export function loadTarget(runDir) {
  const target = readTarget(runDir);
  const problems = validateTarget(target);
  if (problems.length) {
    throw new YoinkError(`target.yaml has ${problems.length} problem${problems.length === 1 ? '' : 's'}:\n  - ${problems.join('\n  - ')}`, 2);
  }
  return target;
}

export function rel(runDir, absPath) {
  return path.relative(runDir, absPath).split(path.sep).join('/');
}

function clonePath(runDir, target) {
  let p = target?.clone?.path;
  if (!target) {
    try {
      p = readTarget(runDir).clone.path;
    } catch {
      p = 'clone';
    }
  }
  return path.resolve(runDir, p || 'clone');
}

// The clone path comes from target.yaml; pass the loaded target to avoid reading it again.
export function paths(runDir, target) {
  const r = (...p) => path.join(runDir, ...p);
  return {
    target: r('target.yaml'),
    instruments: r('instruments.json'),
    actions: r('actions.jsonl'),
    reports: r('reports'),
    team: r('team.md'),
    claims: r('claims.json'),
    voice: r('voice'),
    voiceJson: r('voice', 'voice.json'),
    loved: r('voice', 'loved.md'),
    complaints: r('voice', 'complaints.md'),
    taste: r('taste'),
    measure: r('taste', 'measure'),
    tokens: r('taste', 'tokens.json'),
    rules: r('taste', 'rules.md'),
    canvas: r('taste', 'canvas'),
    intent: r('intent'),
    slopCandidates: r('intent', 'slop-candidates.json'),
    intentMap: r('intent', 'intent-map.json'),
    soul: r('intent', 'soul.md'),
    build: r('build.md'),
    api: r('api'),
    raw: r('raw'),
    screens: r('screens'),
    cloneScreens: r('clone-screens'),
    ledgerJson: r('parity-ledger.json'),
    ledgerMd: r('parity-ledger.md'),
    plan: r('plan.md'),
    seams: r('seams.md'),
    idealizeJson: r('idealize.json'),
    idealizeMd: r('idealize.md'),
    parity: r('parity'),
    rubric: r('rubric'),
    rubricScores: r('rubric', 'scores.json'),
    clone: clonePath(runDir, target),
  };
}

export function sideDir(runDir, side = 'source') {
  if (side === 'source') return path.join(runDir, 'screens');
  if (side === 'clone') return path.join(runDir, 'clone-screens');
  throw new YoinkError(`--side must be source or clone (got "${side}")`, 2);
}

const MIN_WORD = 4;

function words(s) {
  return String(s ?? '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= MIN_WORD);
}

export function forbiddenNames(target) {
  // An explicit list in target.yaml wins: the derived default also catches ordinary words in a
  // product's name ("notes", "mail"), and only a person can say which words are the brand's own.
  if (Array.isArray(target?.names_forbidden)) {
    return [...new Set(target.names_forbidden.map((w) => String(w).trim().toLowerCase()).filter(Boolean))].sort();
  }
  return derivedForbiddenNames(target);
}

export function derivedForbiddenNames(target) {
  const out = new Set();
  if (target?.slug) {
    out.add(String(target.slug).toLowerCase());
    for (const w of words(target.slug)) out.add(w);
  }
  for (const w of words(target?.name)) out.add(w);
  for (const u of target?.urls || []) {
    let host;
    try {
      host = new URL(String(u)).hostname.toLowerCase();
    } catch {
      continue;
    }
    const labels = host.split('.');
    if (labels.length > 1) labels.pop();
    for (const label of labels) {
      if (label === 'www') continue;
      if (label.length >= MIN_WORD) out.add(label);
      for (const w of words(label)) out.add(w);
    }
  }
  return [...out].sort();
}
