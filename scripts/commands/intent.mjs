import fs from 'node:fs';
import { GROUPS as TOKEN_GROUPS } from './tokens.mjs';
import path from 'node:path';
import crypto from 'node:crypto';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { exists, readJson, writeJson, writeText } from '../lib/fsx.mjs';
import { findRun, paths, readTarget } from '../lib/run.mjs';
import { emit } from '../lib/out.mjs';
import { differentFamily, familyOf } from '../lib/family.mjs';
import { catalogDir, loadCatalog } from '../lib/slop/catalog.mjs';
import { loadLedger, refProblem } from './ledger.mjs';

export const usage = `Y intent draft [--run D] [--json]    one item per token, rule, motion, slop candidate and loved item
Y intent questions                  the blind question set for the judge: intent/judge-questions.json
Y intent merge                      record intent/judge-answers.json beside the lead's rulings
Y intent soul                       soul.md sections for every soul id in the map; Protect lines from the ledger
Y intent check                      the ruling rules of references/stage-4-intent.md
A catalog hit alone never makes something slop.`;

export const CLASSES = ['human-signal', 'convention', 'slop'];
export const ITEM_KINDS = ['token', 'rule', 'component', 'layout', 'copy', 'motion', 'interaction', 'imagery', 'absence'];
export const HUMAN = ['specific', 'consistent', 'costly', 'defended', 'loved'];
export const SLOP_SUPPORT = ['center', 'inconsistent', 'unmentioned'];
export const EVIDENCE = [...HUMAN, 'catalog', ...SLOP_SUPPORT];
const BEATS_SLOP = ['defended', 'loved', 'consistent'];
const AREA_KIND = { visual: 'component', layout: 'layout', copy: 'copy', motion: 'motion', interaction: 'interaction', imagery: 'imagery', code: 'component' };
const AREA_WORD = { visual: 'the look', layout: 'the layout', copy: 'the copy', motion: 'the motion', interaction: 'the behaviour', imagery: 'the imagery', code: 'the code' };
const KIND_WORD = {
  token: 'value', rule: 'pattern', component: 'component', layout: 'layout', copy: 'wording', motion: 'motion',
  interaction: 'interaction', imagery: 'imagery', absence: 'absence',
};
export const OPTIONS = ['human-signal', 'convention', 'slop'];
const IMAGE = /\.(?:png|jpe?g|webp|gif)$/i;
const MIN_SOUL = 3;
const MAX_SOUL = 15;

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const arr = (v) => (Array.isArray(v) ? v : []);
const kebab = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const clip = (s, n) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

export function loadMap(runDir, { required = false } = {}) {
  const file = paths(runDir).intentMap;
  if (!exists(file)) {
    if (required) throw new YoinkError('no intent/intent-map.json: run Y intent draft first');
    return { ruled_by: null, items: [] };
  }
  const map = readJson(file);
  if (!isMap(map) || !Array.isArray(map.items)) throw new YoinkError('intent/intent-map.json must be {"ruled_by": …, "items": [...]}');
  return map;
}

function newItem(id, kind, subject, extra = {}) {
  return { id, kind, subject, class: null, soul: null, rows: [], evidence: [], slop: null, judge: null, note: '', ...extra };
}

function valueText(v) {
  if (isMap(v)) return Object.entries(v).map(([k, x]) => `${k} ${x}`).join(', ');
  return String(v ?? '');
}

export function readRules(file) {
  if (!exists(file)) return [];
  const out = [];
  let inRules = false;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (/^\s*Rules:\s*$/i.test(line)) {
      inRules = true;
      continue;
    }
    if (!inRules) continue;
    const m = line.match(/^\s*-\s+(.*\S)\s*$/);
    if (m) out.push(m[1]);
    else if (line.trim()) inRules = false;
  }
  return out;
}

function candidatesFile(runDir) {
  return readJson(paths(runDir).slopCandidates, null);
}

function subjectFromCandidate(c) {
  const found = arr(c.hits).flatMap((h) => arr(h.found))[0];
  return found ? `${AREA_WORD[c.area] || 'this'}: ${clip(found, 80)}` : (AREA_WORD[c.area] || 'this part of the page');
}

// -> {map, added}
export function draftMap(runDir) {
  const p = paths(runDir);
  const map = loadMap(runDir);
  const have = new Set(map.items.map((i) => i.id));
  const fresh = [];
  const add = (item) => {
    if (have.has(item.id)) return;
    have.add(item.id);
    fresh.push(item);
  };
  const tokens = readJson(p.tokens, null);
  if (isMap(tokens)) {
    for (const group of TOKEN_GROUPS) {
      for (const [name, t] of Object.entries(isMap(tokens[group]) ? tokens[group] : {})) {
        add(newItem(`token-${group}-${kebab(name)}`, 'token', `${group}.${name} ${clip(valueText(isMap(t) ? t.value : t), 80)}`));
      }
    }
  }
  readRules(p.rules).forEach((r, i) => add(newItem(`rule-${i + 1}`, 'rule', clip(r, 140))));
  const digest = readJson(path.join(p.measure, 'digest.json'), null);
  for (const t of arr(digest?.transition)) {
    const s = `${t.property} ${t.duration_ms}ms ${t.easing}`;
    add(newItem(`motion-${kebab(s)}`, 'motion', `transition ${s}`));
  }
  for (const k of arr(digest?.keyframes)) {
    add(newItem(`motion-${kebab(k.name)}`, 'motion', `animation ${k.name} ${k.duration_ms ?? ''}ms ${k.easing ?? ''}`.replace(/\s+/g, ' ').trim()));
  }
  const cand = candidatesFile(runDir);
  for (const c of arr(cand?.candidates)) {
    add(newItem(`pattern-${c.id}`, AREA_KIND[c.area] || 'component', subjectFromCandidate(c), {
      slop: c.id,
      evidence: [{ type: 'catalog', ref: `intent/slop-candidates.json#${c.id}`, note: '' }],
    }));
  }
  // Entries only a judge can decide never hit; their question still deserves an answer.
  for (const c of arr(cand?.judge_only)) {
    add(newItem(`pattern-${c.id}`, AREA_KIND[c.area] || 'component', AREA_WORD[c.area] || 'this part of the page', { slop: c.id }));
  }
  const voice = readJson(p.voiceJson, null);
  for (const v of arr(voice?.items).filter((x) => isMap(x) && x.kind === 'love' && x.id)) {
    const subject = isMap(v.maps_to) && v.maps_to.note ? v.maps_to.note : v.title;
    add(newItem(`loved-${v.id}`, 'interaction', clip(subject, 120), {
      evidence: [{ type: 'loved', ref: `voice/voice.json#${v.id}`, note: `${v.count ?? '?'} people, score ${v.score ?? '?'}` }],
    }));
  }
  const out = { ruled_by: map.ruled_by ?? null, ...map, items: [...map.items, ...fresh] };
  return { map: out, added: fresh };
}

// ---------------------------------------------------------------------------------------------
// soul.md

// -> [{id, title, line, fields: {values, evidence, protect, never}}] or null when absent.
export function parseSoul(text) {
  if (text === null) return null;
  const out = [];
  let cur = null;
  text.split('\n').forEach((line, i) => {
    const h = line.match(/^#{2,6}\s+(.*?)\s*(soul-[a-z0-9]+(?:-[a-z0-9]+)*)\s*$/);
    if (h) {
      cur = { id: h[2], title: h[1].replace(/^\d+\.\s*/, '').trim(), line: i, fields: {} };
      out.push(cur);
      return;
    }
    if (/^#/.test(line)) {
      cur = null;
      return;
    }
    const f = cur && line.match(/^\s*(?:[-*]\s*)?(Values|Evidence|Protect|Never):\s*(.*)$/i);
    if (f) cur.fields[f[1].toLowerCase()] = f[2].trim();
  });
  return out;
}

function readSoulText(runDir) {
  const f = paths(runDir).soul;
  return exists(f) ? fs.readFileSync(f, 'utf8') : null;
}

function evidenceTypesIn(text) {
  return EVIDENCE.filter((t) => new RegExp(`\\b${t}\\b`, 'i').test(text));
}

// ---------------------------------------------------------------------------------------------
// check

const has = (item, type) => arr(item.evidence).some((e) => isMap(e) && e.type === type);

// -> {errors: [string], warnings: [string]}
export function checkIntent(runDir) {
  const errors = [];
  const warnings = [];
  const map = loadMap(runDir, { required: true });
  const ids = new Set();
  const soulIds = new Set();
  for (const [i, item] of map.items.entries()) {
    const id = isMap(item) && item.id ? item.id : `items[${i}]`;
    const err = (m) => errors.push(`${id}: ${m}`);
    if (!isMap(item)) {
      err('not an object');
      continue;
    }
    if (ids.has(id)) err('duplicate id');
    ids.add(id);
    if (!ITEM_KINDS.includes(item.kind)) err(`kind "${item.kind ?? ''}" is not one of ${ITEM_KINDS.join(', ')}`);
    if (item.class === null || item.class === undefined) err('no class: rule it human-signal, convention or slop');
    else if (!CLASSES.includes(item.class)) err(`class "${item.class}" is not one of ${CLASSES.join(', ')}`);
    for (const [j, e] of arr(item.evidence).entries()) {
      if (!isMap(e) || !EVIDENCE.includes(e.type)) {
        err(`evidence ${j + 1}: type "${isMap(e) ? e.type ?? '' : ''}" is not one of ${EVIDENCE.join(', ')}`);
        continue;
      }
      const problem = refProblem(runDir, e.ref);
      if (problem) err(`evidence ${j + 1} (${e.type}): ref ${problem}`);
    }
    if (item.class === 'human-signal' && !HUMAN.some((t) => has(item, t))) {
      err(`human-signal needs evidence of type ${HUMAN.join(', ')}`);
    }
    if (item.class === 'slop') {
      if (!has(item, 'catalog')) err('slop needs a catalog entry: a default the catalog names');
      const support = SLOP_SUPPORT.filter((t) => has(item, t));
      if (support.length < 2) err(`slop needs two of ${SLOP_SUPPORT.join(', ')} beside the catalog hit; it has ${support.length ? support.join(', ') : 'none'}`);
      const beats = BEATS_SLOP.filter((t) => has(item, t));
      if (beats.length) err(`contradiction: ruled slop but has ${beats.join(' and ')} evidence; human-signal evidence beats any number of catalog hits`);
    }
    if (item.soul !== null && item.soul !== undefined && item.soul !== '') {
      soulIds.add(item.soul);
      if (item.class !== 'human-signal') err(`carries ${item.soul}, so it must be human-signal (it is ${item.class ?? 'unruled'})`);
    }
    if (isMap(item.judge) && item.judge.class && item.class && item.judge.class !== item.class) {
      if (item.class !== 'convention' && !has(item, 'defended') && !has(item, 'loved')) {
        err(`the judge said ${item.judge.class} and the lead ${item.class}: a disagreement is convention unless the item has defended or loved evidence`);
      }
    }
  }

  const cand = candidatesFile(runDir);
  if (!cand) errors.push('no intent/slop-candidates.json: run Y slop scan');
  for (const c of arr(cand?.candidates)) {
    if (!map.items.some((i) => isMap(i) && (i.id === `pattern-${c.id}` || i.slop === c.id))) errors.push(`candidate ${c.id} has no item (pattern-${c.id})`);
  }
  const voice = readJson(paths(runDir).voiceJson, null);
  for (const v of arr(voice?.items).filter((x) => isMap(x) && x.kind === 'love')) {
    if (!map.items.some((i) => isMap(i) && i.id === `loved-${v.id}`)) errors.push(`loved item ${v.id} has no item (loved-${v.id})`);
  }

  const soul = parseSoul(readSoulText(runDir));
  if (!soul) errors.push('no intent/soul.md: run Y intent soul and write the decisions');
  else {
    const headed = new Set(soul.map((d) => d.id));
    for (const s of soulIds) if (!headed.has(s)) errors.push(`${s} is used in the map but has no heading in soul.md`);
    for (const d of soul) {
      if (!soulIds.has(d.id)) errors.push(`soul.md: ${d.id} is not carried by any item in the map`);
      if (!d.fields.values) errors.push(`soul.md: ${d.id} has no Values`);
      const types = evidenceTypesIn(d.fields.evidence || '');
      if (types.length < 2) errors.push(`soul.md: ${d.id} Evidence names ${types.length ? types.join(', ') : 'no evidence type'}; it needs at least two`);
      if (!d.fields.never) errors.push(`soul.md: ${d.id} has no Never line`);
    }
    if (soul.length < MIN_SOUL || soul.length > MAX_SOUL) errors.push(`soul.md has ${soul.length} decisions; it needs ${MIN_SOUL} to ${MAX_SOUL}`);
  }
  if (!map.ruled_by) warnings.push('ruled_by is empty: name the model that ruled, so the judge can be checked against it');
  return { errors, warnings };
}

// ---------------------------------------------------------------------------------------------
// questions

export function questionId(itemId) {
  return `q-${crypto.createHash('sha256').update(String(itemId)).digest('hex').slice(0, 8)}`;
}

// What the questions file may not contain: the word slop, the class names, any catalog id or name,
// and the item's own reasoning (evidence notes and refs that are not images, its note, a judge's).
export function leakTerms(catalogEntries, items) {
  const terms = [];
  for (const e of catalogEntries) {
    if (e.id) terms.push({ text: String(e.id).toLowerCase(), why: 'a catalog id' });
    if (e.name) terms.push({ text: String(e.name).toLowerCase(), why: 'a catalog name' });
  }
  for (const it of items) {
    for (const e of arr(it.evidence)) {
      if (!isMap(e)) continue;
      if (typeof e.note === 'string' && e.note.trim().length >= 12) terms.push({ text: e.note.trim().toLowerCase(), why: `evidence on ${it.id}` });
      if (typeof e.ref === 'string' && e.ref && !IMAGE.test(e.ref.split('#')[0])) terms.push({ text: e.ref.toLowerCase(), why: `an evidence ref on ${it.id}` });
    }
    for (const t of [it.note, isMap(it.judge) ? it.judge.note : null]) {
      if (typeof t === 'string' && t.trim().length >= 12) terms.push({ text: t.trim().toLowerCase(), why: `a note on ${it.id}` });
    }
  }
  return terms;
}

const WORD_LEAKS = [/slop/i, /human-signal/i, /\bconvention(?:al)?\b/i];

export function leaksIn(text, terms) {
  const low = String(text).toLowerCase();
  const out = [];
  for (const re of WORD_LEAKS) if (re.test(low)) out.push(re.source);
  for (const t of terms) if (t.text && low.includes(t.text)) out.push(`${t.why}: ${t.text}`);
  return out;
}

// The file with every options list removed, so only what the judge reads as prose is tested.
export function assertNoLeak(file, terms) {
  const prose = JSON.stringify(arr(file.questions).map(({ options, ...rest }) => rest));
  const leaks = leaksIn(prose, terms);
  if (leaks.length) throw new YoinkError(`judge-questions.json would leak (${leaks.slice(0, 3).join('; ')}): nothing written`);
}

function defaultQuestion(subject) {
  return `Look at ${subject}. Was this designed for this product, is it the standard way, or is it a default nobody chose?`;
}

function desktopSlices(runDir) {
  const dir = path.join(paths(runDir).measure, 'shots');
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return [];
  }
  return names.filter((n) => /^desktop-\d+\.png$/.test(n)).sort().slice(0, 2).map((n) => `taste/measure/shots/${n}`);
}

export function buildQuestions(runDir, map, catalogEntries) {
  const cand = candidatesFile(runDir);
  const catalogQs = new Map();
  for (const c of [...arr(cand?.candidates), ...arr(cand?.judge_only)]) if (arr(c.questions).length) catalogQs.set(c.id, c.questions[0]);
  const terms = leakTerms(catalogEntries, map.items);
  const fallbackShots = desktopSlices(runDir);
  const questions = [];
  for (const item of map.items.filter(isMap)) {
    const fromCatalog = item.slop ? catalogQs.get(item.slop) : undefined;
    if (!(item.class === null || item.class === undefined || fromCatalog || item.ask === true)) continue;
    const tries = [
      fromCatalog,
      item.subject ? defaultQuestion(item.subject) : null,
      defaultQuestion(`the ${KIND_WORD[item.kind] || 'element'} in these screenshots`),
    ].filter(Boolean);
    const question = tries.find((q) => leaksIn(q, terms).length === 0);
    if (!question) throw new YoinkError(`no question for ${item.id} can be asked without leaking`);
    const own = arr(item.evidence).filter((e) => isMap(e) && typeof e.ref === 'string' && IMAGE.test(e.ref.split('#')[0])).map((e) => e.ref.split('#')[0]);
    const shots = (own.length ? [...new Set(own)] : fallbackShots).filter((s) => leaksIn(s, terms).length === 0);
    questions.push({ id: questionId(item.id), question, shots, options: [...OPTIONS] });
  }
  const file = { questions };
  assertNoLeak(file, terms);
  return file;
}

// ---------------------------------------------------------------------------------------------
// merge

export function mergeAnswers(map, answers) {
  const problems = [];
  if (!isMap(answers) || !Array.isArray(answers.answers)) throw new YoinkError('intent/judge-answers.json must be {"judge": "<model>", "answers": [...]}');
  if (!answers.judge) throw new YoinkError('judge-answers.json names no judge model');
  if (!map.ruled_by) throw new YoinkError('intent-map.json has no ruled_by: name the lead model before merging a judge');
  if (!differentFamily(answers.judge, map.ruled_by)) {
    throw new YoinkError(`the judge ${answers.judge} (${familyOf(answers.judge) ?? 'unknown family'}) is not from a different model family than the lead ${map.ruled_by} (${familyOf(map.ruled_by) ?? 'unknown family'}): refused`);
  }
  const byQ = new Map(map.items.filter(isMap).map((i) => [questionId(i.id), i]));
  const recorded = [];
  const disagreements = [];
  for (const a of answers.answers) {
    if (!isMap(a)) {
      problems.push('an answer is not an object');
      continue;
    }
    const item = byQ.get(a.id);
    if (!item) {
      problems.push(`answer ${a.id}: no item asks this question`);
      continue;
    }
    if (!OPTIONS.includes(a.class)) problems.push(`answer ${a.id}: class "${a.class}" is not one of ${OPTIONS.join(', ')}`);
    if (!(typeof a.confidence === 'number' && a.confidence >= 0 && a.confidence <= 1)) problems.push(`answer ${a.id}: confidence must be from 0 to 1`);
    recorded.push([item, a]);
  }
  if (problems.length) return { problems, recorded: [], disagreements: [] };
  for (const [item, a] of recorded) {
    const agrees = item.class ? a.class === item.class : null;
    item.judge = { model: answers.judge, class: a.class, confidence: a.confidence, note: typeof a.saw === 'string' ? a.saw : '', agrees };
    if (agrees === false) disagreements.push({ id: item.id, lead: item.class, judge: a.class, confidence: a.confidence });
  }
  return { problems, recorded: recorded.map(([i]) => i.id), disagreements };
}

// ---------------------------------------------------------------------------------------------
// soul

// Adds a section per missing soul id and rewrites only the Protect: line of each section, from the
// ledger rows that carry its id. Every other line is left exactly as written.
export function updateSoul(text, map, ledger, title) {
  const lines = text === null ? [`# ${title}: soul`, ''] : text.split('\n');
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  const used = [];
  for (const i of map.items.filter(isMap)) if (i.soul && !used.includes(i.soul)) used.push(i.soul);
  const present = parseSoul(lines.join('\n')).map((d) => d.id);
  let n = parseSoul(lines.join('\n')).length;
  const added = [];
  for (const id of used) {
    if (present.includes(id)) continue;
    n++;
    const item = map.items.find((i) => isMap(i) && i.soul === id);
    const head = clip(item?.subject || id.replace(/^soul-/, '').replace(/-/g, ' '), 70);
    lines.push(`## ${n}. ${head}    ${id}`, '- Values:', '- Evidence:', '- Protect:', '- Never:');
    added.push(id);
  }
  const rowsFor = (id) => arr(ledger?.rows).filter((r) => isMap(r) && r.soul === id).map((r) => r.id).sort();
  const updated = [];
  let cur = null;
  let sawProtect = false;
  const out = [];
  const closeSection = () => {
    if (cur && !sawProtect && rowsFor(cur).length) {
      // Insert before trailing blank lines of the section.
      let at = out.length;
      while (at > 0 && out[at - 1].trim() === '') at--;
      out.splice(at, 0, `- Protect: ${rowsFor(cur).map((r) => `\`${r}\``).join(', ')}`);
      updated.push(cur);
    }
  };
  for (const line of lines) {
    const h = line.match(/^#{2,6}\s+.*?(soul-[a-z0-9]+(?:-[a-z0-9]+)*)\s*$/);
    if (h || /^#/.test(line)) {
      closeSection();
      cur = h ? h[1] : null;
      sawProtect = false;
      out.push(line);
      continue;
    }
    const p = cur && line.match(/^(\s*(?:[-*]\s*)?)Protect:(.*)$/i);
    if (p) {
      sawProtect = true;
      const rows = rowsFor(cur);
      if (rows.length) {
        const next = `${p[1]}Protect: ${rows.map((r) => `\`${r}\``).join(', ')}`;
        if (next !== line) updated.push(cur);
        out.push(next);
        continue;
      }
    }
    out.push(line);
  }
  closeSection();
  return { text: out.join('\n') + '\n', added, updated: [...new Set(updated)] };
}

// ---------------------------------------------------------------------------------------------

export default async function run(ctx) {
  const [sub, ...argv] = ctx.argv;
  const { flags } = parseArgs(argv, { flags: { run: 'string', json: 'boolean', catalog: 'string' } });
  const runDir = findRun(flags.run, ctx.cwd);
  const p = paths(runDir);

  if (sub === 'draft') {
    const { map, added } = draftMap(runDir);
    writeJson(p.intentMap, map);
    const counts = {};
    for (const i of added) counts[i.kind] = (counts[i.kind] || 0) + 1;
    const summary = Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(', ');
    emit(ctx, `intent-map.json: ${added.length} new item${added.length === 1 ? '' : 's'}${summary ? ` (${summary})` : ''}, ${map.items.length} in all. Existing rulings untouched.`, { added: added.map((i) => i.id), items: map.items.length });
    return 0;
  }

  if (sub === 'check') {
    const { errors, warnings } = checkIntent(runDir);
    const lines = [...errors.map((e) => `error: ${e}`), ...warnings.map((w) => `warning: ${w}`)];
    lines.push(errors.length ? `intent: ${errors.length} problem${errors.length === 1 ? '' : 's'}` : 'intent: ok');
    emit(ctx, lines, { ok: errors.length === 0, errors, warnings });
    return errors.length ? 1 : 0;
  }

  if (sub === 'questions') {
    const map = loadMap(runDir, { required: true });
    const catalog = loadCatalog(catalogDir(flags.catalog));
    const file = buildQuestions(runDir, map, catalog.entries);
    writeJson(path.join(p.intent, 'judge-questions.json'), file);
    emit(ctx, `intent/judge-questions.json: ${file.questions.length} question${file.questions.length === 1 ? '' : 's'}. Start the judge with templates/intent-judge-prompt.md and that file only.`, file);
    return 0;
  }

  if (sub === 'merge') {
    const map = loadMap(runDir, { required: true });
    const file = path.join(p.intent, 'judge-answers.json');
    if (!exists(file)) throw new YoinkError('no intent/judge-answers.json: the judge writes it from judge-questions.json');
    const r = mergeAnswers(map, readJson(file));
    if (r.problems.length) {
      emit(ctx, [...r.problems.map((x) => `error: ${x}`), 'nothing merged'], { ok: false, problems: r.problems });
      return 1;
    }
    writeJson(p.intentMap, map);
    const lines = r.disagreements.map((d) => `disagree: ${d.id}: lead ${d.lead}, judge ${d.judge} (${d.confidence})`);
    lines.push(`merged ${r.recorded.length} answer${r.recorded.length === 1 ? '' : 's'}; ${r.disagreements.length} disagreement${r.disagreements.length === 1 ? '' : 's'}${r.disagreements.length ? ': each is convention unless it has defended or loved evidence' : ''}`);
    emit(ctx, lines, { ok: true, merged: r.recorded, disagreements: r.disagreements });
    return 0;
  }

  if (sub === 'soul') {
    const map = loadMap(runDir, { required: true });
    const ledger = exists(p.ledgerJson) ? loadLedger(runDir) : { rows: [] };
    let title = path.basename(runDir);
    try {
      title = readTarget(runDir).name || title;
    } catch {}
    const r = updateSoul(readSoulText(runDir), map, ledger, title);
    writeText(p.soul, r.text);
    emit(ctx, `intent/soul.md: ${r.added.length} section${r.added.length === 1 ? '' : 's'} added, ${r.updated.length} Protect line${r.updated.length === 1 ? '' : 's'} filled from the ledger`, r);
    return 0;
  }

  throw new YoinkError(`intent: unknown subcommand "${sub ?? ''}"\n${usage}`, 2);
}
