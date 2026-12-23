import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { GROUPS as TOKEN_GROUPS } from './tokens.mjs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import * as rubric from './rubric.mjs';
import { checkPaths } from './check-secrets.mjs';
import * as ledgerMod from './ledger.mjs';
import * as voiceCheck from './voice.mjs';
import * as intent from './intent.mjs';
import * as canvas from './canvas.mjs';
import { artifactProblem } from './artifact.mjs';
import { coverage } from './coverage.mjs';
import { discovery } from './help-map.mjs';
import { checkReason } from '../lib/reasons.mjs';
import { journeys, journeyCandidates } from './journeys.mjs';
import * as manifest from './manifest.mjs';
import * as ideal from './idealize.mjs';
import * as lint from './lint-layers.mjs';
import * as restraint from './restraint.mjs';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { readJson, readJsonl } from '../lib/fsx.mjs';
import { findRun, forbiddenNames, isKebab, loadTarget, paths, readTarget, rel, skillDir } from '../lib/run.mjs';
import { emit } from '../lib/out.mjs';
import { STAGES, reportPath, stage as stageOf } from '../lib/stages.mjs';
import { classify, CLASSES } from '../lib/safety.mjs';
import { differentFamily, familyOf } from '../lib/family.mjs';

export const usage = `Y check [--run D | <promoted folder>] [--stage N|id] [--json] [--no-browser]
Y check --study DIR [--json]   check sources and Ghost package only
Checks the whole run. Use --stage to check only through a milestone. A spec-only run ends at
stage 7. Exit 1 on failure. --no-browser skips the canvas load and reports that limitation.`;

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const arr = (v) => (Array.isArray(v) ? v : []);
const readText = (p) => {
  try {
    return fs.readFileSync(p, 'utf8');
  } catch {
    return null;
  }
};

// ---------------------------------------------------------------------------------------------
// Reasons

export { STOCK_PHRASES, checkReason } from '../lib/reasons.mjs';

const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// ---------------------------------------------------------------------------------------------
// Markdown

function mdLines(text) {
  // Fenced blocks are not headings or prose to the gate.
  let fenced = false;
  return String(text).split('\n').map((l) => {
    if (/^\s*```/.test(l)) {
      fenced = !fenced;
      return '';
    }
    return fenced ? '' : l;
  });
}

const normHeading = (h) => h.replace(/[`*_]/g, '').replace(/[:.\s]+$/, '').trim().toLowerCase();

// [{title, level, body: [lines]}] for every heading of level 2 (and its body up to the next level 1 or 2).
function sections(text, level = 2) {
  const out = [];
  let cur = null;
  for (const line of mdLines(text)) {
    const h = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (h && h[1].length <= level) {
      cur = h[1].length === level ? { title: h[2], key: normHeading(h[2]), body: [] } : null;
      if (cur) out.push(cur);
      continue;
    }
    if (cur) cur.body.push(line);
  }
  return out;
}

function section(text, name) {
  const key = normHeading(name);
  return sections(text).find((s) => s.key === key || s.key.startsWith(`${key} `)) || null;
}

// The "## " headings of the first ```markdown block after the line that matches `after`, in a
// reference file: the reference is the one place a document's headings are written down.
const headingCache = new Map();
export function referenceHeadings(relFile, after) {
  const key = `${relFile}\0${after}`;
  if (headingCache.has(key)) return headingCache.get(key);
  const text = readText(path.join(skillDir(), relFile));
  let out = null;
  if (text !== null) {
    const lines = text.split('\n');
    const start = lines.findIndex((l) => l.includes(after));
    if (start !== -1) {
      let i = start + 1;
      while (i < lines.length && !/^\s*```/.test(lines[i])) i++;
      const found = [];
      for (i += 1; i < lines.length && !/^\s*```/.test(lines[i]); i++) {
        const m = lines[i].match(/^\s*##\s+(.*?)\s*$/);
        if (m) found.push(m[1].split(/\s{2,}/)[0].trim());
      }
      if (found.length) out = found;
    }
  }
  headingCache.set(key, out);
  return out;
}

const REPORT_HEADINGS = () => referenceHeadings('references/formats.md', '## Stage reports');
const TEAM_HEADINGS = () => referenceHeadings('references/stage-1-team.md', 'with these headings');
const BUILD_HEADINGS = () => referenceHeadings('references/stage-5-build.md', 'with these headings');
const PLAN_HEADINGS = () => referenceHeadings('references/stage-7-spec.md', 'Write plan.md');
const SEAMS_HEADINGS = () => referenceHeadings('references/layers.md', '## seams.md');
const SPEC_REVIEW_HEADINGS = () => referenceHeadings('templates/spec-judge-prompt.md', 'rubric/spec-review.md');

// Rows of the first table in a block of lines: [[cell, …]], header and separator dropped.
function tableRows(lines) {
  const rows = [];
  let started = false;
  for (const line of lines) {
    const t = line.trim();
    if (!t.startsWith('|')) {
      if (started) break;
      continue;
    }
    const cells = t.replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim());
    if (!started) {
      started = true;
      continue;
    }
    if (cells.every((c) => /^:?-{2,}:?$/.test(c) || c === '')) continue;
    rows.push(cells);
  }
  return rows;
}

// ---------------------------------------------------------------------------------------------
// Outputs

// A file init writes before the stage runs ({"rows": []}, {"claims": []}) is not the stage's output.
function emptyJson(v) {
  if (v === null || v === undefined) return true;
  if (Array.isArray(v)) return v.length === 0;
  if (isMap(v)) return Object.entries(v).every(([k, x]) => k === 'version' || k === 'target' || emptyJson(x));
  return typeof v === 'string' ? v.trim() === '' : false;
}

function outputState(abs) {
  let st;
  try {
    st = fs.statSync(abs);
  } catch {
    return 'missing';
  }
  if (st.isDirectory()) return fs.readdirSync(abs).length ? 'ok' : 'empty';
  if (st.size === 0) return 'empty';
  if (/\.(json)$/i.test(abs)) {
    try {
      if (emptyJson(JSON.parse(fs.readFileSync(abs, 'utf8')))) return 'empty';
    } catch {
      return 'ok';
    }
  } else if (/\.(md|txt|yaml|yml|html|jsonl)$/i.test(abs) && fs.readFileSync(abs, 'utf8').trim() === '') return 'empty';
  return 'ok';
}

export function stageStarted(dir, s) {
  if (fs.existsSync(path.join(dir, reportPath(s.id)))) return true;
  return s.outputs.some((o) => outputState(path.join(dir, o)) === 'ok');
}

export function outputsPresent(dir, s) {
  return s.outputs.filter((o) => outputState(path.join(dir, o)) === 'ok').length;
}

// Written by a command from other data: placeholder words in them come from the source, not from
// someone leaving a gap.
const MACHINE_OUTPUTS = /^(taste\/measure\/|screens\/manifest\.json$|api\/|intent\/slop-candidates\.json$|parity\/|rubric\/scores\.json$|parity-ledger\.md$|voice\/(loved|complaints)\.md$|idealize\.md$|.*\.png$)/;
const PLACEHOLDERS = [
  [/\bTODO\b/, 'TODO'], [/\bTBD\b/, 'TBD'], [/lorem\s+ipsum/i, 'lorem ipsum'], [/\{\{/, '{{'],
  [/<target>/i, '<target>'], [/<UTC time>/i, '<UTC time>'],
];

function placeholderIn(text) {
  for (const [re, word] of PLACEHOLDERS) if (re.test(text)) return word;
  return null;
}

// ---------------------------------------------------------------------------------------------
// The checker's context

function makeContext(dir, opts) {
  const failures = [];
  const warnings = [];
  const reasonUses = new Map();
  const C = {
    dir,
    browser: opts.browser !== false,
    promoted: !fs.existsSync(path.join(dir, 'raw')) && !selfIgnoring(dir),
    failures,
    warnings,
    stage: null,
    fail(file, reason, stage = C.stage) {
      if (!failures.some((f) => f.stage === stage && f.file === file && f.reason === reason)) failures.push({ stage, file, reason });
    },
    warn(file, reason, stage = C.stage) {
      warnings.push({ stage, file, reason });
    },
    // A reason a rule asks for: checked, and counted so a copied reason shows up.
    reason(file, text, what) {
      const problem = checkReason(text);
      if (problem) C.fail(file, `${what}: ${problem}`);
      const key = String(text ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
      if (!key) return;
      const k = `${file}\0${key}`;
      if (!reasonUses.has(k)) reasonUses.set(k, { file, text: String(text).trim(), n: 0, stage: C.stage });
      reasonUses.get(k).n++;
    },
    finishReasons() {
      for (const u of reasonUses.values()) {
        if (u.n > 3) warnings.push({ stage: u.stage, file: u.file, reason: `the same reason is used word for word on ${u.n} items: "${clip(u.text, 60)}"` });
      }
    },
    abs: (p) => path.join(dir, p),
    exists: (p) => fs.existsSync(path.join(dir, p)),
    json(p, { required = true } = {}) {
      const file = path.join(dir, p);
      if (!fs.existsSync(file)) {
        if (required) C.fail(p, 'missing');
        return null;
      }
      try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
      } catch (err) {
        C.fail(p, `does not parse as JSON: ${err.message}`);
        return null;
      }
    },
    text(p, { required = true } = {}) {
      const t = readText(path.join(dir, p));
      if (t === null && required) C.fail(p, 'missing');
      return t;
    },
  };
  return C;
}

function selfIgnoring(dir) {
  const t = readText(path.join(dir, '.gitignore'));
  return t !== null && t.split('\n').some((l) => l.trim() === '*');
}

// ---------------------------------------------------------------------------------------------
// All stages

function availableInstruments(C) {
  const inst = readJson(C.abs('instruments.json'), null);
  return arr(inst?.instruments).filter((i) => isMap(i) && i.available).map((i) => String(i.name));
}

export function instrumentsTable(text) {
  const sec = section(text, 'Instruments');
  if (!sec) return null;
  const rows = new Map();
  for (const cells of tableRows(sec.body)) {
    if (!cells[0]) continue;
    rows.set(cells[0].replace(/[`*]/g, '').trim().toLowerCase(), { used: (cells[1] ?? '').replace(/[`*]/g, '').trim().toLowerCase(), why: (cells[2] ?? '').trim() });
  }
  return rows;
}

const STAMP = /\bYoink:\s*(\d+\.\d+\.\d+\S*)\s+([0-9a-f]{7,40}|no-git)\b/;

export function reportStamp(text) {
  const second = String(text).split('\n')[1] ?? '';
  const m = second.match(STAMP);
  return m ? `${m[1]} ${m[2]}` : null;
}

function checkReport(C, s) {
  const file = reportPath(s.id);
  const text = C.text(file);
  if (text === null) return null;
  if (!reportStamp(text)) C.fail(file, 'the second line has no "Yoink: <version> <commit|no-git>" field (Y report fills it in)');
  const headings = REPORT_HEADINGS();
  if (!headings) C.warn(file, 'report headings not checked: could not read them from references/formats.md');
  for (const h of headings || []) if (!section(text, h)) C.fail(file, `no "## ${h}" section`);
  const table = instrumentsTable(text);
  if (!table) C.fail(file, 'no instruments table under ## Instruments');
  else {
    // A fresh report has every row blank: that is one thing to fix, so it is one failure.
    const blank = [];
    for (const name of availableInstruments(C)) {
      const row = table.get(name.toLowerCase());
      if (!row) {
        C.fail(file, `the instruments table has no row for ${name}, which instruments.json lists as available`);
        continue;
      }
      if (!row.used && !row.why) {
        blank.push(name);
        continue;
      }
      if (row.used !== 'yes' && row.used !== 'no') C.fail(file, `instrument ${name}: Used is "${row.used}", not yes or no`);
      if (!row.why) C.fail(file, `instrument ${name}: the third cell is empty`);
      else if (row.used === 'no') C.reason(file, row.why, `instrument ${name} not used`);
    }
    if (blank.length) C.fail(file, `the instruments table is not filled in for ${blank.join(', ')}: write yes or no, and what for or why not`);
  }
  const ph = placeholderIn(text);
  if (ph) C.fail(file, `placeholder text "${ph}"`);
  return { text, table };
}

function checkOutputs(C, s) {
  for (const o of s.outputs) {
    const state = outputState(C.abs(o));
    if (state === 'missing') C.fail(o, 'missing');
    else if (state === 'empty') C.fail(o, 'empty');
    else if (!MACHINE_OUTPUTS.test(o) && /\.(md|yaml|yml|html|json)$/i.test(o)) {
      const ph = placeholderIn(readText(C.abs(o)) ?? '');
      if (ph) C.fail(o, `placeholder text "${ph}"`);
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Per stage, keyed by the stage id of scripts/lib/stages.mjs.

const STAGE_CHECKS = {};

STAGE_CHECKS.intake = async (C) => {
  try {
    C.target = loadTarget(C.dir);
  } catch (err) {
    C.fail('target.yaml', err.message.replace(/\n\s*/g, ' '));
  }
};

// recon/RECON.md, when stage 1 wrote one (references/recon.md): its headings, and a Sources row
// for each of the nine SOURCES categories with a link, "Not found:" or "Blocked:".
const RECON_HEADINGS = () => referenceHeadings('references/recon.md', 'With these headings');
const RECON_CATEGORIES = ['careers', 'team-x', 'help', 'api', 'video', 'changelog', 'trust', 'packages', 'bundles'];

function checkRecon(C) {
  const file = 'recon/RECON.md';
  if (!C.exists(file)) return;
  const text = C.text(file);
  if (text === null) return;
  const headings = RECON_HEADINGS();
  if (!headings) C.warn(file, 'headings not checked: could not read them from references/recon.md');
  for (const h of headings || []) if (!section(text, h)) C.fail(file, `no "## ${h}" section`);
  const sources = section(text, 'Sources');
  if (!sources) return;
  const rows = tableRows(sources.body);
  for (const id of RECON_CATEGORIES) {
    const row = rows.find((cells) => cells.some((c) => c.replace(/`/g, '').trim().toLowerCase() === id));
    if (!row) C.fail(file, `## Sources has no "${id}" row: give a link, "Not found:" with the searches tried, or "Blocked:" with the reason`);
    else if (!row.some((c) => /https:\/\//.test(c) || /Not found:|Blocked:/.test(c))) C.fail(file, `## Sources: the "${id}" row has no https:// link, "Not found:" or "Blocked:"`);
  }
}

// <run>/.ghost/, when stage 7 wrote one (references/ghost.md): the shape Ghost cannot check for us.
// `ghost validate` checks the rest.
function checkGhost(C) {
  if (!C.exists('.ghost')) return;
  const manifest = C.text('.ghost/manifest.yml');
  if (manifest !== null && !/^schema:\s*ghost\.package\/v1\s*$/m.test(manifest)) C.fail('.ghost/manifest.yml', 'schema is not ghost.package/v1');
  if (!C.exists('.ghost/brand.md')) C.fail('.ghost/brand.md', 'missing: the cover, with the one "## If no guidance applies" section');
  let fallbacks = 0;
  const nodes = fs.readdirSync(C.abs('.ghost')).filter((f) => f.endsWith('.md') && f !== 'glossary.md').sort();
  for (const f of nodes) {
    const rel = `.ghost/${f}`;
    const text = readText(C.abs(rel)) ?? '';
    const front = text.match(/^---\n([\s\S]*?)\n---/);
    if (!front || !/^for:\s*\S/m.test(front[1])) C.fail(rel, 'no "for:" line in the frontmatter: say when this guidance applies');
    if (text.includes('—')) C.fail(rel, 'contains an em dash: use a colon, a comma or two sentences');
    fallbacks += sections(text).filter((s) => s.key === 'if no guidance applies').length;
  }
  if (fallbacks !== 1) C.fail('.ghost/brand.md', `${fallbacks} "## If no guidance applies" sections across the package; exactly one, in brand.md`);
}

const INTENT_LINES = ['Name', 'Motif', 'Against', 'Hero', 'Never'];

STAGE_CHECKS.team = async (C) => {
  const text = C.text('team.md');
  if (text !== null) {
    const headings = TEAM_HEADINGS();
    if (!headings) C.warn('team.md', 'headings not checked: could not read them from references/stage-1-team.md');
    for (const h of headings || []) if (!section(text, h)) C.fail('team.md', `no "## ${h}" section`);
    const lines = mdLines(text);
    let linked = 0;
    for (let i = 0; i < lines.length; i++) {
      if (!/^\s*>/.test(lines[i]) || (i > 0 && /^\s*>/.test(lines[i - 1]))) continue;
      let end = i;
      while (end + 1 < lines.length && /^\s*>/.test(lines[end + 1])) end++;
      if (/https:\/\//.test(lines.slice(end + 1, end + 3).join('\n'))) linked++;
    }
    const few = lines.find((l) => /^\s*Few quotes:/i.test(l));
    if (linked < 3) {
      if (few) C.reason('team.md', few.replace(/^\s*Few quotes:\s*/i, ''), 'Few quotes');
      else C.fail('team.md', `${linked} blockquote${linked === 1 ? '' : 's'} followed by an https:// link; at least three, or a line starting "Few quotes:" with the reason`);
    }
    const intent = section(text, 'Intent');
    if (intent) {
      for (const name of INTENT_LINES) {
        const line = intent.body.find((l) => new RegExp(`^\\W*${name}\\b`, 'i').test(l.trim()));
        if (!line) C.fail('team.md', `## Intent has no ${name} line`);
        else if (!/https:\/\//.test(line) && !/Not found:/.test(line)) C.fail('team.md', `## Intent: the ${name} line has neither an https:// link nor "Not found:"`);
      }
    }
    const credits = section(text, 'Design credits');
    if (credits && !credits.body.some((l) => /https:\/\//.test(l) || /Not found:/.test(l))) {
      C.fail('team.md', '## Design credits has neither a link nor "Not found:" with the searches tried');
    }
  }
  const claims = C.json('claims.json');
  if (claims !== null) {
    if (arr(claims.claims).length === 0) {
      if (typeof claims.none_found === 'string') C.reason('claims.json', claims.none_found, 'none_found');
      else C.fail('claims.json', 'no claims, and no "none_found": "<reason>"');
    }
  }
  checkRecon(C);
};

STAGE_CHECKS.voice = async (C) => {
  const voice = C.json('voice/voice.json');
  if (!voice) return;
  const r = voiceCheck.checkVoice(voice);
  for (const e of r.errors) C.fail('voice/voice.json', e);
  for (const w of r.warnings) C.warn('voice/voice.json', w);
  if (voice.thin_signal !== undefined) C.reason('voice/voice.json', voice.thin_signal, 'thin_signal');
  for (const [file, kind] of [['voice/loved.md', 'love'], ['voice/complaints.md', 'complaint']]) {
    const t = readText(C.abs(file));
    if (t !== null && t !== voiceCheck.renderVoice(voice, kind)) C.fail(file, 'out of date with voice/voice.json: run Y voice render');
  }
};

const TOKEN_HOWS = ['measured', 'read-from-code', 'by-eye', 'inferred'];
const IMAGE = /\.(png|jpe?g|webp|gif|avif|tiff?|heic)$/i;

function tokenName(name, forbidden) {
  const words = String(name).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  for (const f of forbidden) {
    const fw = String(f).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    for (let i = 0; i + fw.length <= words.length; i++) if (fw.every((w, j) => words[i + j] === w)) return f;
  }
  return null;
}

STAGE_CHECKS.taste = async (C) => {
  const tokens = C.json('taste/tokens.json');
  if (tokens) {
    const target = C.target ?? safeTarget(C.dir);
    const forbidden = target ? forbiddenNames(target) : [];
    let colours = 0;
    for (const g of Object.keys(tokens)) if (!TOKEN_GROUPS.includes(g)) C.fail('taste/tokens.json', `group "${g}" is not one of ${TOKEN_GROUPS.join(', ')}`);
    for (const g of TOKEN_GROUPS) {
      const group = tokens[g];
      if (group === undefined) continue;
      if (!isMap(group)) {
        C.fail('taste/tokens.json', `${g} must be an object of tokens`);
        continue;
      }
      for (const [name, t] of Object.entries(group)) {
        const id = `${g}.${name}`;
        if (!isKebab(name)) C.fail('taste/tokens.json', `${id}: the name is not kebab-case`);
        const hit = tokenName(name, forbidden);
        if (hit) C.fail('taste/tokens.json', `${id}: the name contains "${hit}", a word of the source's name; name tokens by role`);
        if (!isMap(t)) {
          C.fail('taste/tokens.json', `${id}: not an object with value, role, how and evidence`);
          continue;
        }
        if (g === 'color') colours++;
        if (!TOKEN_HOWS.includes(t.how)) C.fail('taste/tokens.json', `${id}: how "${t.how ?? ''}" is not one of ${TOKEN_HOWS.join(', ')}`);
        if (t.how === 'inferred') {
          const ev = String(t.evidence ?? '').split('#')[0];
          if (!IMAGE.test(ev) || !C.exists(ev)) C.fail('taste/tokens.json', `${id}: an inferred token needs an image in the run as its evidence (got "${t.evidence ?? ''}")`);
        }
      }
    }
    if (colours < 4) C.fail('taste/tokens.json', `${colours} colour token${colours === 1 ? '' : 's'}; at least four`);
  }

  const rules = C.text('taste/rules.md');
  if (rules !== null) {
    const list = intent.readRules(C.abs('taste/rules.md'));
    if (list.length < 3 || list.length > 8) C.fail('taste/rules.md', `${list.length} rules under "Rules:"; 3 to 8`);
    list.forEach((r, i) => {
      if (r.length > 140) C.fail('taste/rules.md', `rule ${i + 1} is ${r.length} characters; at most 140`);
      if (!/\d/.test(r)) C.fail('taste/rules.md', `rule ${i + 1} has no number: "${clip(r, 60)}"`);
    });
    for (const k of ['Feels', 'Avoid']) if (!new RegExp(`^\\s*${k}:\\s*\\S`, 'm').test(rules)) C.fail('taste/rules.md', `no "${k}:" line`);
  }

  if (C.exists('taste/canvas/index.html')) {
    const r = await canvas.checkCanvas(C.dir, { browser: C.browser });
    for (const e of r.errors) C.fail('taste/canvas/index.html', e);
    for (const w of r.warnings) C.warn('taste/canvas/index.html', w);
  }

  const summary = C.text('taste/summary.md');
  if (summary !== null) {
    const numbered = mdLines(summary).filter((l) => /^\s*\d+[.)]\s+\S/.test(l)).map((l) => l.trim());
    if (numbered.length !== 3) C.fail('taste/summary.md', `${numbered.length} numbered lines; exactly three`);
    numbered.forEach((l, i) => {
      if (l.length > 200) C.fail('taste/summary.md', `line ${i + 1} is ${l.length} characters; at most 200`);
    });
    if (numbered[1] !== undefined && !/\d/.test(numbered[1].replace(/^\s*\d+[.)]\s+/, ''))) C.fail('taste/summary.md', 'the second line carries no number');
  }
  if (C.exists('taste/measure/styles.css') && !C.exists('taste/measure/css.json')) {
    C.fail('taste/measure/css.json', 'missing while taste/measure/styles.css exists: run Y css');
  }
};

STAGE_CHECKS.intent = async (C) => {
  try {
    const r = intent.checkIntent(C.dir);
    for (const e of r.errors) C.fail('intent/intent-map.json', e);
    for (const w of r.warnings) C.warn('intent/intent-map.json', w);
  } catch (err) {
    if (!(err instanceof YoinkError)) throw err;
    C.fail('intent/intent-map.json', err.message);
  }
  if (!C.exists('intent/slop-candidates.json')) C.fail('intent/slop-candidates.json', 'missing: run Y slop scan');
  const map = readJson(C.abs('intent/intent-map.json'), null);
  for (const item of arr(map?.items).filter((i) => isMap(i) && i.deferred !== undefined && i.deferred !== null)) {
    C.reason('intent/intent-map.json', item.deferred, `${item.id}: deferred`);
  }
};

const VERDICTS = ['verified', 'refuted', 'partly', 'unverifiable'];

STAGE_CHECKS.build = async (C) => {
  const text = C.text('build.md');
  if (text !== null) {
    const headings = BUILD_HEADINGS();
    if (!headings) C.warn('build.md', 'headings not checked: could not read them from references/stage-5-build.md');
    for (const h of headings || []) {
      const sec = section(text, h);
      if (!sec) C.fail('build.md', `no "## ${h}" section`);
      else if (!sec.body.some((l) => l.trim() !== '')) C.fail('build.md', `## ${h} is empty: fill it, or write "none" and the reason`);
    }
  }
  C.json('api/endpoints.json');
  const claims = readJson(C.abs('claims.json'), null);
  const artifacts = new Map();
  for (const c of arr(claims?.claims)) {
    const id = isMap(c) && c.id ? c.id : '(a claim)';
    if (!isMap(c) || !VERDICTS.includes(c.verdict)) {
      C.fail('claims.json', `${id}: verdict "${isMap(c) ? c.verdict ?? 'null' : ''}" is not one of ${VERDICTS.join(', ')}`);
      continue;
    }
    if (c.verdict === 'unverifiable') continue;
    if (!arr(c.evidence).length) C.fail('claims.json', `${id}: ${c.verdict} without evidence`);
    for (const e of arr(c.evidence)) {
      const problem = isMap(e) ? ledgerMod.refProblem(C.dir, e.ref) : null;
      if (!isMap(e)) C.fail('claims.json', `${id}: an evidence entry is not {type, ref, note}`);
      else if (problem) C.fail('claims.json', `${id}: evidence ${problem}`);
      else if (!C.promoted && e.type === 'digest') {
        const gap = artifactProblem(C.dir, e.ref, artifacts);
        if (gap) C.fail('claims.json', `${id}: ${gap}`);
      }
    }
  }
  const file = reportPath('build');
  const table = C.reportTables.get('build');
  if (table) {
    const rea = table.get('rea');
    const own = table.get('yoink-artifact');
    if (own?.used === 'yes') {
      const ids = new Set(own.why.match(/\bpkg-[a-f0-9]{24}\b/g));
      if (!ids.size) C.fail(file, 'cite the pkg- ID used by yoink-artifact');
      if (!C.promoted) for (const id of ids) {
        const gap = artifactProblem(C.dir, `raw/artifacts/${id}.json`, artifacts);
        if (gap) C.fail(file, `${id}: ${gap}`);
      }
    } else if (!rea) C.fail(file, 'no rea row or yoink-artifact inventory: explain the instrument used');
    if (rea && rea.used !== 'yes') C.reason(file, rea.why, 'rea not used');
  }
};

// The tripwire saw the label and what the element says; re-judge with the same text.
export function rejudgeActions(entries, target) {
  const out = [];
  entries.forEach((e, i) => {
    if (!isMap(e) || e.decision !== 'allowed' || e.account === 'clone') return;
    const el = isMap(e.element) ? e.element : null;
    const seen = el ? `${el.role || ''} "${el.name ?? ''}" ${el.text ?? ''}` : '';
    if (!CLASSES.includes(e.class)) {
      out.push({ line: i + 1, entry: e, reason: `class "${e.class ?? ''}" is not one of ${CLASSES.join(', ')}` });
      return;
    }
    const v = classify({
      class: e.class, account: e.account, label: [e.label, seen].filter(Boolean).join(' | '),
      on: e.on, keys: e.keys, ack: e.ack, command: e.command,
    }, target);
    if (v.decision !== 'allowed') out.push({ line: i + 1, entry: e, reason: v.reason });
  });
  return out;
}

STAGE_CHECKS.capture = async (C) => {
  const inv = C.json('screens/inventory.json');
  for (const [i, r] of arr(inv?.rows).entries()) {
    const id = isMap(r) && r.id ? r.id : `rows[${i}]`;
    if (!isMap(r)) continue;
    if (r.status === 'planned') C.fail('screens/inventory.json', `${id} is still planned`);
    if (r.status === 'n/a' || r.status === 'blocked') C.reason('screens/inventory.json', r.reason, `${id} (${r.status})`);
    if (r.kind === 'interaction' || r.kind === 'motion') {
      const term = String(r.term ?? '').trim();
      if (!term) C.fail('screens/inventory.json', `${id}: a ${r.kind} row needs a term describing the behaviour`);
      if (r.status === 'captured' && !(typeof r.value === 'string' && /\d/.test(r.value)) && typeof r.value !== 'number') {
        C.fail('screens/inventory.json', `${id}: captured, but its value "${r.value ?? ''}" has no measured number`);
      }
    }
  }

  const manifestFile = 'screens/manifest.json';
  const onDisk = C.json(manifestFile);
  if (onDisk) {
    const built = manifest.buildManifest(C.dir, 'source', { write: false });
    for (const w of built.warnings) if (/^dropped /.test(w)) C.fail(manifestFile, w);
    const pick = (m) => JSON.stringify({ shots: m.shots, motion: m.motion, probes: m.probes, coverage: m.coverage });
    if (pick(built) !== pick(onDisk)) C.fail(manifestFile, 'does not match captures.jsonl and the files on disk: run Y manifest');
  }
  for (const m of arr(onDisk?.motion)) {
    if (!Number.isFinite(m?.duration_ms)) C.fail(manifestFile, `motion ${m?.id ?? '?'} has no measured duration_ms`);
  }

  const actionsFile = 'actions.jsonl';
  let entries = [];
  try {
    entries = readJsonl(C.abs(actionsFile));
  } catch (err) {
    C.fail(actionsFile, err.message);
  }
  if (!entries.length) C.fail(actionsFile, 'empty: every action against the target is logged before it runs');
  const target = C.target ?? safeTarget(C.dir);
  if (target) {
    for (const bad of rejudgeActions(entries, target)) {
      C.fail(actionsFile, `line ${bad.line}: ${bad.entry.action ?? 'an action'} ${bad.entry.on ? `on ${bad.entry.on} ` : ''}(${bad.entry.class}) was allowed, but target.yaml blocks it now: ${bad.reason}`);
    }
  }
};

function safeTarget(dir) {
  try {
    return readTarget(dir);
  } catch {
    return null;
  }
}

STAGE_CHECKS.spec = async (C) => {
  let ledger;
  try {
    ledger = ledgerMod.loadLedger(C.dir);
  } catch (err) {
    C.fail('parity-ledger.json', err.message);
  }
  if (ledger) {
    const problems = ledgerMod.verifyLedger(C.dir, ledger);
    C.verified = ledgerMod.verifiedLedger(C.dir, ledger, problems);
    for (const p of problems) C.fail('parity-ledger.json', `${p.id ? `${p.id}: ` : ''}${p.problem}`);
    const manifest = readJson(C.abs('screens/manifest.json'), null);
    const refs = new Set(arr(ledger.rows).map((r) => r?.check?.ref).filter(Boolean));
    for (const kind of ['shots', 'motion', 'probes']) {
      for (const e of arr(manifest?.[kind])) {
        if (e?.id && !refs.has(e.id)) C.fail('parity-ledger.json', `${kind === 'shots' ? 'shot' : kind === 'motion' ? 'motion entry' : 'probe'} ${e.id} is not the check.ref of any row`);
      }
    }
  }

  const vj = readJson(C.abs('voice/voice.json'), null);
  if (vj) {
    for (const e of voiceCheck.checkVoice(vj, { dispositions: true }).errors) C.fail('voice/voice.json', e);
    for (const it of arr(vj.items).filter((x) => isMap(x) && x.kind === 'complaint' && x.disposition)) {
      C.reason('voice/voice.json', it.reason, `${it.id}: disposition ${it.disposition}`);
    }
  } else C.fail('voice/voice.json', 'missing: complaints need dispositions in stage 7');

  if (C.exists('idealize.json')) {
    try {
      for (const p of ideal.checkIdealize(C.dir)) C.fail('idealize.json', p);
      const plan = readJson(C.abs('idealize.json'));
      for (const c of arr(plan?.changes).filter(isMap)) if (typeof c.why === 'string') C.reason('idealize.json', c.why, `${c.id}: why`);
      if (ledger) {
        const max = typeof plan?.budget?.max_changed_share === 'number' ? plan.budget.max_changed_share : (C.target ?? safeTarget(C.dir))?.idealize?.max_changed_share ?? 0.15;
        const md = readText(C.abs('idealize.md'));
        if (md !== null && md !== ideal.renderIdealize(plan, ledger, max)) C.fail('idealize.md', 'out of date with idealize.json: run Y idealize render');
      }
    } catch (err) {
      if (!(err instanceof YoinkError)) throw err;
      C.fail('idealize.json', err.message);
    }
  }

  for (const [file, headings, from] of [['plan.md', PLAN_HEADINGS(), 'references/stage-7-spec.md'], ['seams.md', SEAMS_HEADINGS(), 'references/layers.md']]) {
    const text = readText(C.abs(file));
    if (text === null) continue;
    if (!headings) C.warn(file, `headings not checked: could not read them from ${from}`);
    for (const h of headings || []) if (!section(text, h)) C.fail(file, `no "## ${h}" section`);
  }
  await acceptedBreachReasons(C);

  const target = C.target ?? safeTarget(C.dir);
  const cloneDir = paths(C.dir, target ?? undefined).clone;
  if (target?.clone?.build !== false && fs.existsSync(cloneDir)) {
    if (!fs.existsSync(path.join(cloneDir, 'yoink.clone.json'))) {
      C.fail(relOrAbs(C.dir, cloneDir), 'the clone folder has no yoink.clone.json: scaffold it with Y scaffold');
    } else {
      const r = await lint.lintLayers(cloneDir, { publicUse: target?.use === 'public' });
      const where = (f) => relOrAbs(C.dir, path.join(cloneDir, f));
      for (const e of r.errors) C.fail(`${where(e.file)}${e.line ? `:${e.line}` : ''}`, `${e.rule} ${e.message}`);
      for (const a of r.allows) C.reason(where(a.file), a.reason, `yoink-allow on line ${a.line}`);
    }
  }

  // The spec review. A run that stops here (clone.build: false) must have one. A run that goes on
  // to build may have computed spec scores along the way without ever asking a judge: that is
  // not a failure, so it is checked only once a judge has scored something.
  if (C.specReview !== false) {
    const scores = C.json('rubric/spec-scores.json', { required: false });
    const judged = arr(scores?.dimensions).some((d) => Number.isFinite(d?.judge?.score));
    if (target?.clone?.build === false) {
      if (!scores) C.fail('rubric/spec-scores.json', 'missing: this run stops at the spec (clone.build: false), so it ends with the spec review: Y rubric compute --mode spec, then a judge from another family');
      else await specReview(C, scores, true);
    } else if (judged) await specReview(C, scores, false);
  }
  checkGhost(C);
};

function relOrAbs(dir, abs) {
  const r = rel(dir, abs);
  return r.startsWith('../') ? abs : r;
}

async function acceptedBreachReasons(C) {
  const t = readText(C.abs('seams.md'));
  if (t === null) return;
  for (const [metric, reason] of restraint.acceptedBreaches(t)) C.reason('seams.md', reason, `accepted breach ${metric}`);
}

async function checkGrades(C, mode, saved) {
  const file = rubric.files(mode).scores;
  // Reuse the checks that just ran. Don't count the same upstream failure twice.
  if (C.failures.length) {
    if (saved.pass !== true) C.fail(file, 'the saved review did not pass');
    return;
  }
  try {
    const { scores, current } = await rubric.computeScores(C.dir, { mode, gateFailures: C.failures.length });
    for (const reason of scores.failed) C.fail(file, reason);
    if (scores.pass && !current) {
      C.fail(file, `scores are out of date. Run Y rubric report --mode ${mode}`);
    }
  } catch (err) {
    if (!(err instanceof YoinkError)) throw err;
    C.fail(file, err.message);
  }
}

async function specReview(C, scores, required) {
  if (required) await checkGrades(C, 'spec', scores);
  else {
    for (const d of rubric.loadRubric(C.dir).dimensions) {
      const got = arr(scores.dimensions).find((x) => x?.id === d.id);
      if (!Number.isFinite(got?.computed?.score)) C.fail('rubric/spec-scores.json', `${d.id}: no computed score`);
      try {
        rubric.validateJudge(C.dir, 'spec', got?.judge);
      } catch (err) {
        if (!(err instanceof YoinkError)) throw err;
        C.fail('rubric/spec-scores.json', `${d.id}: ${err.message}`);
      }
    }
  }
  const text = C.text('rubric/spec-review.md');
  if (text === null && required) C.fail('rubric/spec-review.md', 'missing: the judge writes it (templates/spec-judge-prompt.md)');
  if (text !== null) {
    const headings = SPEC_REVIEW_HEADINGS();
    for (const h of headings || []) if (!section(text, h)) C.fail('rubric/spec-review.md', `no "## ${h}" section`);
  }
}

STAGE_CHECKS.parity = async (C) => {
  const target = C.target ?? safeTarget(C.dir);
  const round = ledgerMod.latestRound(C.dir);
  if (round === null) C.fail('parity/', 'no parity/round-N/report.json: run Y compare');
  const score = C.json('parity/score.json');
  const rows = C.verified?.rows || [];
  const gap = ledgerMod.essentialGap(rows);
  if (gap) C.fail('parity-ledger.json', gap);
  const now = ledgerMod.scoreLedger({ rows });
  if (score !== null) {
    const { round: saved, at: _a, ...rest } = score;
    if (saved !== round) C.fail('parity/score.json', `expected round ${round}: run Y ledger score`);
    if (!isDeepStrictEqual(rest, now)) C.fail('parity/score.json', 'does not match the ledger now: run Y ledger score');
  }
  if (round !== null) {
    const dirRel = `parity/round-${round}`;
    const judge = C.text(`${dirRel}/judge.md`);
    if (judge !== null) {
      const m = judge.match(/^\s*Judge:\s*([^,.\n]+?)\s*(?:[,.]|$)/m);
      const builtBy = target?.clone?.built_by;
      if (!m) C.fail(`${dirRel}/judge.md`, 'no "Judge: <model>, <family>." line');
      else if (!builtBy) C.fail('target.yaml', 'clone.built_by is unset, so the judge cannot be checked against the builder');
      else if (!familyOf(m[1])) C.fail(`${dirRel}/judge.md`, `judge "${m[1]}" is a model of unknown family; name a model scripts/lib/family.mjs knows`);
      else if (!differentFamily(m[1], builtBy)) C.fail(`${dirRel}/judge.md`, `judge ${m[1]} is the same family (${familyOf(m[1])}) as the builder ${builtBy}`);
    }
    const report = readJson(C.abs(`${dirRel}/report.json`), null);
    if (report?.thresholds?.loosened) {
      const r8 = readText(C.abs(reportPath('parity'))) ?? '';
      if (!/loosen/i.test(r8)) C.fail(reportPath('parity'), `round ${round} was compared with loosened thresholds and the report does not say so`);
    }
  }

  const scores = C.json('rubric/scores.json');
  if (scores !== null) {
    if (!arr(scores.dimensions).length) C.fail('rubric/scores.json', 'missing dimensions');
    if (round !== null && scores.round !== round) C.fail('rubric/scores.json', `review round ${round} before delivering`);
    await checkGrades(C, 'parity', scores);
    const md = C.text('rubric/report.md');
    if (md !== null && !rubric.reportIsCurrent(md, fs.readFileSync(C.abs('rubric/scores.json')))) C.fail('rubric/report.md', 'not current with rubric/scores.json: run Y rubric report');
  }
};

STAGE_CHECKS.ours = async (C) => {
  if (!C.exists(reportPath('ours'))) return;
  const text = readText(C.abs('seams.md'));
  if (text !== null) {
    for (const row of lint.parseSeams(text)) {
      const status = String(row.status ?? '').trim();
      if (/^applied$/i.test(status)) continue;
      const m = status.match(/^deferred\b[\s:,-]*(.*)$/i);
      if (m) C.reason('seams.md', m[1], `seam ${row.id} deferred`);
      else C.fail('seams.md', `seam ${row.id} is "${status || 'blank'}": applied, or "deferred: <reason>"`);
    }
  }
  const source = readJson(C.abs('taste/measure/digest.json'), null);
  const clone = readJson(C.abs('parity/measure/digest.json'), null);
  if (!source?.counts || !clone?.counts) {
    C.warn('parity/measure/digest.json', 'restraint not checked: no clone digest (run Y restraint)');
    return;
  }
  const accepted = new Map();
  const target = C.target ?? safeTarget(C.dir);
  for (const f of [path.join(paths(C.dir, target ?? undefined).clone, 'seams.md'), C.abs('seams.md')]) {
    const t = readText(f);
    if (t !== null) for (const [k, v] of restraint.acceptedBreaches(t)) if (!accepted.has(k)) accepted.set(k, v);
  }
  for (const r of restraint.restraintTable(source.counts, clone.counts, accepted)) {
    if (r.verdict === 'breach') C.fail('seams.md', `restraint: ${r.metric} is ${r.clone} on the clone against ${r.source} on the source, and no accepted breach names it`);
  }
};

// ---------------------------------------------------------------------------------------------
// Secrets, over the whole folder

// Private runs skip the general capture store. Evidence referenced by a
// replay is part of the report even if it lives under that directory.
function proofArtifacts(dir) {
  const root = fs.realpathSync(dir);
  const files = new Set();
  const item = file => {
    if (typeof file !== 'string' || !file || path.isAbsolute(file)) return;
    try {
      const absolute = fs.realpathSync(path.resolve(root, file));
      if (!absolute.startsWith(root + path.sep) || !fs.statSync(absolute).isFile()) return;
      if (['raw', '.history', 'node_modules', '.git'].includes(path.relative(root, absolute).split(path.sep)[0])) {
        files.add(absolute);
      }
      return absolute;
    } catch { return undefined; }
  };
  const read = file => {
    const local = item(file);
    try { return local && readJson(local, null); } catch { return null; }
  };
  const proof = read('recon/help-proof.json');
  item(proof?.manifest?.file);
  if (isMap(proof?.receipts)) {
    for (const pin of Object.values(proof.receipts)) {
      for (const event of arr(read(pin?.file)?.events)) item(event?.file);
    }
  }
  return [...files];
}

async function checkSecrets(C) {
  const skip = new Set(['.history', 'node_modules', '.git', ...(C.promoted ? [] : ['raw'])]);
  const entries = fs.readdirSync(C.dir).filter((n) => !skip.has(n)).map((n) => path.join(C.dir, n));
  if (!C.promoted) entries.push(...proofArtifacts(C.dir));
  if (!entries.length) return;
  for (const f of checkPaths(entries, { cwd: C.dir })) {
    C.fail(f.file, `${f.kind}${f.line ? ` on line ${f.line}` : ''}: ${f.preview}`, 'secrets');
  }
}

// ---------------------------------------------------------------------------------------------
// The run

function resolveLimit(stage) {
  if (stage === undefined || stage === null || stage === '') return null;
  try {
    return stageOf(stage);
  } catch {
    throw new YoinkError(`--stage ${stage} is not a stage: one of ${STAGES.map((s) => `${s.n} (${s.id})`).join(', ')}`, 2);
  }
}

export async function checkRun(dir, { stage = null, browser = true, specReview = true, helpSummary = false } = {}) {
  const runDir = path.resolve(dir);
  if (!fs.existsSync(path.join(runDir, 'target.yaml'))) throw new YoinkError(`no target.yaml in ${dir}`, 2);
  const limit = resolveLimit(stage);
  const C = makeContext(runDir, { browser });
  C.specReview = specReview;
  C.reportTables = new Map();
  // A run that stops at the spec has no parity stage and nothing to make ours.
  const target = safeTarget(runDir);
  const specOnly = target?.clone?.build === false;
  const notInRun = (s) => specOnly && (s.id === 'parity' || s.id === 'ours');
  let reports, help;
  if (helpSummary && !C.promoted && C.exists('recon/help-pages.json')) {
    const stage = !specOnly && stageStarted(runDir, STAGES.find(s => s.n === 8)) ? 8 : 7;
    try {
      reports = coverage(runDir, 'status', stage, 'help');
      help = reports[stage];
    } catch (err) { help = { error: err.message }; }
  }
  const stages = [];
  for (const s of STAGES) {
    if (limit && s.n > limit.n) break;
    const started = stageStarted(runDir, s);
    const checked = !notInRun(s) && (!s.optional || started);
    const before = C.failures.length;
    if (checked && !started && !limit) {
      C.fail(null, 'not started', s.id);
    } else if (checked) {
      C.stage = s.id;
      checkOutputs(C, s);
      const rep = checkReport(C, s);
      if (rep?.table) C.reportTables.set(s.id, rep.table);
      if (STAGE_CHECKS[s.id]) await STAGE_CHECKS[s.id](C);
      // A public archive is optional. Once supplied, a source-category link
      // cannot stand in for its unreviewed modes, player states or outcomes.
      if (!C.promoted && [7, 8].includes(s.n) && C.exists('parity-ledger.json')) {
        try {
          if (C.exists('recon/journeys.json')) {
            const result = journeys(runDir, s.n);
            if (!result.ok) C.fail('recon/journeys.json',
              `${result.issues.length} gaps. ${result.issues[0]}. Run Y journeys check --stage ${s.n}.`);
            if (result.counts.blocked) C.warn('recon/journeys.json', `${result.counts.blocked} source journeys remain blocked`);
          } else {
            const candidates = journeyCandidates(readJson(C.abs('parity-ledger.json')).rows);
            if (candidates.length) C.warn('recon/journeys.json',
              `${candidates.length} possible shared outcomes have no replay plan. Run Y journeys scan.`);
          }
        } catch (err) { C.fail('recon/journeys.json', err.message); }
      }
      if (!C.promoted && [1, 7, 8].includes(s.n) && C.exists('recon/source-pages.json')) {
        try {
          const result = coverage(runDir, 'check', s.n);
          if (!result.ok) C.fail('recon/source-review.json',
            `${result.issues.length} gaps. ${result.issues[0]}. Run Y coverage check --stage ${s.n}.`);
          if (result.counts.blocked) C.warn('recon/source-review.json', `${result.counts.blocked} blocked observations remain unverified`);
        } catch (err) { C.fail('recon/source-pages.json', err.message); }
      }
      if (!C.promoted && [1, 7, 8].includes(s.n) && !C.exists('recon/help-pages.json')) {
        const search = discovery(runDir, target);
        if (search.error) C.fail('recon/help-pages.json', search.error);
        if (search.warning) C.warn('recon/help-search.json', search.warning);
      }
      if (!C.promoted && [1, 7, 8].includes(s.n) && C.exists('recon/help-pages.json')) {
        try {
          if (help?.error) throw new Error(help.error);
          const result = reports?.[s.n] ?? coverage(runDir, 'check', s.n, 'help');
          if (!result.ok) C.fail('recon/help-pages.json',
            `${result.issues.length} gaps. ${result.issues[0]}. Run Y help-map check --stage ${s.n}.`);
          for (const [field, label] of Object.entries({ blocked: 'inaccessible pages', blocked_demos: 'blocked demos',
            limited_images: 'incomplete images', excluded: 'excluded articles' })) {
            if (result.counts[field]) C.warn('recon/help-pages.json', `${result.counts[field]} ${label}`);
          }
          for (const message of result.warnings ?? []) C.warn('recon/help-pages.json', message);
        } catch (err) { C.fail('recon/help-pages.json', err.message); }
      }
    }
    stages.push({ n: s.n, id: s.id, started, checked, ok: checked ? C.failures.length === before : null, in_run: !notInRun(s) });
  }
  C.stage = 'secrets';
  await checkSecrets(C);
  C.finishReasons();
  return { ok: C.failures.length === 0, failures: C.failures, warnings: C.warnings, stages, promoted: C.promoted,
    ...(help ? { help } : {}) };
}

// ---------------------------------------------------------------------------------------------
// The command

const GROUP_AT = 4;

export function formatResult(r, label) {
  const byStage = new Map(STAGES.map((s) => [s.id, s]));
  const name = (id) => (byStage.has(id) ? `${byStage.get(id).n} ${id}` : id ?? 'run');
  const width = Math.max(...[...STAGES.map((s) => `${s.n} ${s.id}`), 'secrets'].map((s) => s.length));
  const L = [];
  const checked = r.stages.filter((s) => s.checked);
  L.push(`check ${label}: ${checked.length ? `stages ${checked.map((s) => s.n).join(', ')}` : 'no stage has started'}${r.promoted ? ' (promoted folder)' : ''}`);
  const order = [...STAGES.map((s) => s.id), 'secrets'];
  const sorted = [...r.failures].sort((a, b) => order.indexOf(a.stage) - order.indexOf(b.stage));
  // "<id>: <reason>" repeated for many items reads as one line with the ids; --json keeps them all.
  const groups = new Map();
  for (const f of sorted) {
    const m = f.reason.match(/^([a-z0-9][a-z0-9._-]*): (.+)$/i);
    const key = m ? `${f.stage}\0${f.file}\0${m[2]}` : `${f.stage}\0${f.file}\0\0${f.reason}`;
    if (!groups.has(key)) groups.set(key, { f, reason: m ? m[2] : f.reason, ids: [] });
    if (m) groups.get(key).ids.push(m[1]);
  }
  for (const g of groups.values()) {
    const { f } = g;
    let reason = f.reason;
    if (g.ids.length >= GROUP_AT) reason = `${g.reason} (${g.ids.length} items: ${g.ids.slice(0, 3).join(', ')}, and ${g.ids.length - 3} more)`;
    const lines = g.ids.length >= GROUP_AT || g.ids.length === 0 ? [reason] : g.ids.map((id) => `${id}: ${g.reason}`);
    for (const line of lines) L.push(`${name(f.stage).padEnd(width)}  ${f.file ? `${f.file}: ` : ''}${line}`);
  }
  if (r.warnings.length) {
    L.push('warnings:');
    for (const w of [...r.warnings].sort((a, b) => order.indexOf(a.stage) - order.indexOf(b.stage))) {
      L.push(`${name(w.stage).padEnd(width)}  ${w.file ? `${w.file}: ` : ''}${w.reason}`);
    }
  }
  const failedStages = new Set(r.failures.map((f) => f.stage));
  L.push(r.ok
    ? `ok: ${checked.length} stage${checked.length === 1 ? '' : 's'} pass, ${r.warnings.length} warning${r.warnings.length === 1 ? '' : 's'}`
    : `FAIL: ${r.failures.length} failure${r.failures.length === 1 ? '' : 's'} in ${failedStages.size} of ${checked.length + (failedStages.has('secrets') ? 1 : 0)} checked, ${r.warnings.length} warning${r.warnings.length === 1 ? '' : 's'}`);
  return L;
}

function checkStudy(dir) {
  const failures = [];
  const file = (name) => path.join(dir, name);
  const answer = readText(file('DECONSTRUCTION.md')) || '';
  const sources = answer.includes('RECON.md') ? answer + '\n' + (readText(file('RECON.md')) || '') : answer;
  const local = [...sources.matchAll(/\]\(([^)#]+)(?:#[^)]*)?\)/g)].some(([, ref]) => {
    if (/^https?:/i.test(ref) || ledgerMod.refProblem(dir, ref)) return false;
    const relative = path.relative(fs.realpathSync(dir), fs.realpathSync(file(ref)));
    return !/^(?:\.\.|\.ghost(?!\/materials\/)|DECONSTRUCTION\.md$|RECON\.md$)/i.test(relative);
  });
  if (!local && !/https?:\/\/[\w-]+(?:\.[\w-]+)+|\b[a-f0-9]{40}\b/i.test(sources)) {
    failures.push('DECONSTRUCTION.md needs a source URL, commit or link to evidence, directly or via RECON.md.');
  }
  if (!readText(file('.ghost/brand.md'))?.trim() || !readText(file('.ghost/manifest.yml'))?.trim()) {
    failures.push('Missing .ghost/brand.md or .ghost/manifest.yml. See examples/hover-gap.');
  } else {
    const result = spawnSync('ghost', ['validate', '--package', '.ghost', '--format', 'json'], { cwd: dir, timeout: 15000 });
    if (result.error?.code === 'ENOENT') failures.push('Ghost CLI unavailable. Put ghost on PATH.');
    else if (result.status !== 0) failures.push('Ghost validation failed. Run ghost validate --package .ghost in the study folder.');
  }
  const files = ['DECONSTRUCTION.md', 'RECON.md', '.ghost'].filter((name) => fs.existsSync(file(name)));
  for (const f of checkPaths(files, { cwd: dir })) failures.push(`${f.file}:${f.line} ${f.kind}`);
  const actions = readJsonl(file('actions.jsonl'));
  if (actions.length) {
    for (const bad of rejudgeActions(actions, readTarget(dir))) failures.push(`actions.jsonl:${bad.line} blocked by target.yaml`);
  }
  return failures;
}

export default async function run(ctx) {
  const { flags, positionals } = parseArgs(ctx.argv, { flags: { run: 'string', study: 'string', stage: 'string', json: 'boolean', 'no-browser': 'boolean' } });
  if (flags.study !== undefined) {
    if (!flags.study || flags.run || flags.stage || positionals.length || flags['no-browser']) throw new YoinkError('use --study DIR alone or with --json', 2);
    const failures = checkStudy(path.resolve(ctx.cwd, flags.study));
    const scope = 'Study only. Checks source pointers, Ghost validation and text scans. Facts and clone parity are unverified.';
    const ok = failures.length === 0;
    emit(ctx, [ok ? 'OK. ' + scope : 'FAIL. ' + scope, ...failures], { ok, scope, failures });
    return ok ? 0 : 1;
  }
  if (positionals.length > 1) throw new YoinkError('usage: Y check [--run D | <promoted folder>] [--stage N]', 2);
  const dir = positionals[0] ? path.resolve(ctx.cwd, positionals[0]) : findRun(flags.run, ctx.cwd);
  const r = await checkRun(dir, { stage: flags.stage ?? null, browser: !flags['no-browser'] });
  const label = rel(ctx.cwd, dir) || '.';
  emit(ctx, formatResult(r, label.startsWith('../') ? dir : label), {
    ok: r.ok, failures: r.failures, warnings: r.warnings,
    stages: r.stages.map((s) => ({ n: s.n, id: s.id, started: s.started, ok: s.ok })),
  });
  return r.ok ? 0 : 1;
}

export const _internal = { sections, section, tableRows, outputState, emptyJson };
