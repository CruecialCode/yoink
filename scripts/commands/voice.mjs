import path from 'node:path';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { exists, readJson, writeJson, writeText } from '../lib/fsx.mjs';
import { findRun, paths } from '../lib/run.mjs';
import { emit } from '../lib/out.mjs';

export const usage = `Y voice check [--dispositions] [--run D] [--json]   validate voice/voice.json
Y voice render                      write voice/loved.md and voice/complaints.md from it
Y voice map [--write]               suggest maps_to rows and screens from the ledger and manifest
Shape and rules: references/stage-2-voice.md. Quotes are attributed by link only.`;

const KINDS = ['love', 'complaint'];
const DISPOSITIONS = ['fix', 'keep', 'out-of-scope'];
const MIN_QUOTES = 3;
const MAX_QUOTE_WORDS = 60;
const SHORT_QUOTE_WORDS = 40;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const HANDLE_RE = /(?<![\w.@/])@[A-Za-z0-9_-]{2,}/g;
const CSS_AT_RULES = new Set([
  '@media', '@keyframes', '@font-face', '@supports', '@starting-style',
  '@layer', '@container', '@import', '@property', '@scope', '@charset',
  '@namespace', '@page', '@counter-style', '@font-palette-values',
]);
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;

function hasHandle(text) {
  for (const m of String(text).matchAll(HANDLE_RE)) {
    if (!CSS_AT_RULES.has(m[0].toLowerCase())) return true;
  }
  return false;
}

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const arr = (v) => (Array.isArray(v) ? v : []);
const words = (s) => (String(s).match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
const norm = (s) => String(s).toLowerCase().replace(/\s+/g, ' ').trim();

export function loadVoice(runDir) {
  const file = paths(runDir).voiceJson;
  if (!exists(file)) throw new YoinkError('no voice/voice.json: write it in stage 2 first');
  const v = readJson(file);
  if (!isMap(v)) throw new YoinkError('voice/voice.json must be an object');
  return v;
}

// Every string value except links: attribution is by link only, so a handle or an email address
// anywhere else is a leak.
function strings(value, key, out, where) {
  if (typeof value === 'string') {
    if (key !== 'url' && !/^https:\/\//.test(value)) out.push({ where, text: value });
  } else if (Array.isArray(value)) value.forEach((v, i) => strings(v, key, out, `${where}[${i}]`));
  else if (isMap(value)) for (const [k, v] of Object.entries(value)) strings(v, k, out, where ? `${where}.${k}` : k);
  return out;
}

// -> {errors: [string], warnings: [string]}
export function checkVoice(voice, { dispositions = false } = {}) {
  const errors = [];
  const warnings = [];
  const thin = typeof voice.thin_signal === 'string' && voice.thin_signal.trim() !== '';
  if (!isMap(voice.range) || !DATE.test(String(voice.range.from ?? '')) || !DATE.test(String(voice.range.to ?? ''))) {
    errors.push('range: needs from and to as YYYY-MM-DD');
  }
  if (!arr(voice.searched).length) errors.push('searched: record every place you searched, including the empty ones');
  arr(voice.searched).forEach((s, i) => {
    if (!isMap(s) || !s.source || s.query === undefined || !Number.isInteger(s.found)) errors.push(`searched[${i}]: needs source, query and found`);
  });
  if (!Array.isArray(voice.items)) errors.push('items: must be a list');
  const ids = new Set();
  const quoteSeen = new Map();
  for (const [i, it] of arr(voice.items).entries()) {
    const id = isMap(it) && typeof it.id === 'string' ? it.id : `items[${i}]`;
    const err = (m) => errors.push(`${id}: ${m}`);
    if (!isMap(it)) {
      err('not an object');
      continue;
    }
    if (ids.has(id)) err('duplicate id');
    ids.add(id);
    if (!/^(love|complaint)-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(it.id ?? ''))) err('id must start with love- or complaint- and be kebab-case');
    if (!KINDS.includes(it.kind)) err(`kind "${it.kind ?? ''}" is not love or complaint`);
    else if (typeof it.id === 'string' && !it.id.startsWith(it.kind === 'love' ? 'love-' : 'complaint-')) err(`id does not match kind ${it.kind}`);
    if (typeof it.title !== 'string' || !it.title.trim()) err('missing title');
    if (!(Number.isInteger(it.count) && it.count > 0)) err('count must be a whole number above 0');
    if (![1, 2, 3].includes(it.intensity)) err('intensity must be 1, 2 or 3');
    if (Number.isInteger(it.count) && [1, 2, 3].includes(it.intensity) && it.score !== it.count * it.intensity) {
      err(`score ${it.score ?? 'missing'} is not count × intensity (${it.count * it.intensity})`);
    }
    if (!isMap(it.maps_to) || typeof it.maps_to.note !== 'string' || !it.maps_to.note.trim()) err('maps_to needs a note');
    const quotes = arr(it.quotes);
    if (quotes.length < MIN_QUOTES) {
      const m = `${quotes.length} quote${quotes.length === 1 ? '' : 's'}; an item needs ${MIN_QUOTES} from different people, or it belongs under thin`;
      if (thin) warnings.push(`${id}: ${m}`);
      else err(m);
    }
    quotes.forEach((q, j) => {
      const at = `quote ${j + 1}`;
      if (!isMap(q) || typeof q.text !== 'string' || !q.text.trim()) {
        err(`${at} has no text`);
        return;
      }
      const n = words(q.text);
      if (n > MAX_QUOTE_WORDS) err(`${at} is ${n} words; quote at most ${MAX_QUOTE_WORDS}`);
      else if (n >= SHORT_QUOTE_WORDS) warnings.push(`${id}: ${at} is ${n} words; keep quotes under ${SHORT_QUOTE_WORDS}`);
      if (typeof q.url !== 'string' || !q.url.startsWith('https://')) err(`${at} has no https:// link`);
      if (!DATE.test(String(q.date ?? ''))) err(`${at} needs a date as YYYY-MM-DD`);
      const key = norm(q.text);
      if (quoteSeen.has(key)) err(`${at} repeats a quote already used in ${quoteSeen.get(key)}`);
      else quoteSeen.set(key, id);
    });
    if (dispositions) {
      if (it.kind === 'complaint') {
        if (!DISPOSITIONS.includes(it.disposition)) err(`disposition "${it.disposition ?? 'null'}" is not one of ${DISPOSITIONS.join(', ')}`);
        if (typeof it.reason !== 'string' || !it.reason.trim()) err('a complaint needs a reason for its disposition');
      } else if (it.kind === 'love' && it.disposition !== 'protect') err('a loved item is always protect');
    }
  }
  for (const s of strings(voice, null, [], '')) {
    if (EMAIL.test(s.text)) errors.push(`${s.where}: an email address; attribute by link only`);
    else if (hasHandle(s.text)) errors.push(`${s.where}: an @handle; attribute by link only`);
  }
  if (thin) warnings.push(`thin_signal: ${voice.thin_signal}`);
  return { errors, warnings };
}

// ---------------------------------------------------------------------------------------------
// render

const byScore = (a, b) => (b.score ?? 0) - (a.score ?? 0) || (String(a.id) < String(b.id) ? -1 : 1);

function mapsLine(m) {
  const parts = [];
  if (isMap(m) && arr(m.screens).length) parts.push(`screens ${m.screens.map((x) => `\`${x}\``).join(', ')}`);
  if (isMap(m) && arr(m.rows).length) parts.push(`rows ${m.rows.map((x) => `\`${x}\``).join(', ')}`);
  const note = isMap(m) && typeof m.note === 'string' ? m.note.trim().replace(/\.$/, '') : '';
  if (note) parts.push(note);
  return `Maps to: ${parts.length ? parts.join('; ') : 'nothing yet'}.`;
}

function linkText(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'link';
  }
}

function dateRange(quotes) {
  const dates = arr(quotes).map((q) => q && q.date).filter((d) => DATE.test(String(d))).sort();
  if (!dates.length) return '';
  return dates[0] === dates[dates.length - 1] ? dates[0] : `${dates[0]} to ${dates[dates.length - 1]}`;
}

export function renderVoice(voice, kind) {
  const title = kind === 'love' ? 'Loved' : 'Complaints';
  const items = arr(voice.items).filter((i) => isMap(i) && i.kind === kind).sort(byScore);
  const L = [`# ${title}`, ''];
  const range = isMap(voice.range) ? `${voice.range.from} to ${voice.range.to}` : 'not recorded';
  L.push(`Ranked by score, which is count (distinct people) times intensity (1 in passing, 2 a clear opinion, 3 strong feeling or a consequence). Searched ${range}.`);
  if (typeof voice.thin_signal === 'string' && voice.thin_signal.trim()) L.push('', `Thin signal: ${voice.thin_signal.trim()}`);
  L.push('');
  if (!items.length) L.push(kind === 'love' ? 'Nothing loved was found.' : 'No complaints were found.', '');
  for (const it of items) {
    L.push(`## ${it.title}`, '');
    const span = dateRange(it.quotes);
    L.push(`\`${it.id}\`. Count ${it.count}, intensity ${it.intensity}, score ${it.score}${span ? `. Quotes from ${span}` : ''}.`, '');
    for (const q of arr(it.quotes)) {
      if (!isMap(q)) continue;
      L.push(`> ${String(q.text ?? '').replace(/\s*\n\s*/g, ' ').trim()}`, '');
      L.push(`[${linkText(q.url)}](${q.url}), ${q.date ?? 'undated'}`, '');
    }
    L.push(mapsLine(it.maps_to), '');
    if (kind === 'complaint') {
      L.push(`Disposition: ${it.disposition ?? 'not decided'}${it.reason ? `. ${String(it.reason).trim().replace(/\.$/, '')}.` : '.'}`, '');
    }
  }
  const thin = arr(voice.thin).filter((t) => isMap(t) && (!t.kind || t.kind === kind));
  if (thin.length) {
    L.push('## Thin signals', '', 'Fewer than three quotes: listed, but never a reason for a change.', '');
    for (const t of thin) {
      const qs = arr(t.quotes).filter(isMap);
      L.push(`- ${t.title}${qs.length ? `: ${qs.map((q) => `"${String(q.text ?? '').trim()}" ([${linkText(q.url)}](${q.url}), ${q.date ?? 'undated'})`).join('; ')}` : ''}`);
    }
    L.push('');
  }
  return L.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\n*$/, '\n');
}

// ---------------------------------------------------------------------------------------------
// map

const STOP = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'when', 'into', 'over', 'feels', 'feel', 'very', 'they', 'their', 'there', 'about', 'what', 'have', 'just', 'like', 'only', 'more', 'less', 'than', 'then', 'your', 'some']);

export function keywords(text) {
  return [...new Set(String(text ?? '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !STOP.has(w)))];
}

function stem(w) {
  return w.replace(/(?:ing|ed|es|s)$/, '');
}

function overlap(a, b) {
  const sb = new Set(b.map(stem));
  return a.map(stem).filter((w) => sb.has(w));
}

export function proposeMaps(voice, { manifest, ledger, inventory }) {
  const screens = new Set();
  for (const s of arr(manifest?.shots)) {
    if (s.screen) screens.add(String(s.screen));
    if (s.screen && s.state) screens.add(`${s.screen}.${s.state}`);
  }
  for (const r of arr(inventory?.rows)) {
    if (r.screen) screens.add(String(r.screen));
    if (r.id) screens.add(String(r.id));
  }
  for (const m of [...arr(manifest?.motion), ...arr(manifest?.probes)]) if (m.name) screens.add(String(m.name));
  const rows = arr(ledger?.rows).filter((r) => isMap(r) && r.id);
  const out = [];
  for (const it of arr(voice.items).filter(isMap)) {
    const kw = keywords(`${it.title ?? ''} ${it.maps_to?.note ?? ''}`);
    const sc = [...screens].filter((s) => overlap(kw, s.split(/[^a-z0-9]+/i).map((w) => w.toLowerCase())).length >= 1).sort();
    const rw = rows
      .map((r) => ({ id: r.id, hits: overlap(kw, keywords(`${r.title ?? ''} ${r.id}`)).length }))
      .filter((r) => r.hits >= 2)
      .sort((a, b) => b.hits - a.hits || (a.id < b.id ? -1 : 1))
      .map((r) => r.id);
    out.push({ id: it.id, screens: sc, rows: rw });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------

export default async function run(ctx) {
  const [sub, ...argv] = ctx.argv;
  const { flags } = parseArgs(argv, { flags: { run: 'string', json: 'boolean', dispositions: 'boolean', write: 'boolean' } });
  const runDir = findRun(flags.run, ctx.cwd);
  const p = paths(runDir);
  if (sub === 'check') {
    const voice = loadVoice(runDir);
    const { errors, warnings } = checkVoice(voice, { dispositions: flags.dispositions });
    const lines = [...errors.map((e) => `error: ${e}`), ...warnings.map((w) => `warning: ${w}`)];
    const n = arr(voice.items).length;
    lines.push(errors.length ? `voice.json: ${errors.length} problem${errors.length === 1 ? '' : 's'}` : `voice.json: ok, ${n} item${n === 1 ? '' : 's'}`);
    emit(ctx, lines, { ok: errors.length === 0, errors, warnings });
    return errors.length ? 1 : 0;
  }
  if (sub === 'render') {
    const voice = loadVoice(runDir);
    const loved = writeText(p.loved, renderVoice(voice, 'love'));
    const complaints = writeText(p.complaints, renderVoice(voice, 'complaint'));
    const changed = [loved, complaints].filter((r) => r.changed).length;
    emit(ctx, `wrote voice/loved.md and voice/complaints.md (${changed ? `${changed} changed` : 'unchanged'})`, { loved: 'voice/loved.md', complaints: 'voice/complaints.md', changed });
    return 0;
  }
  if (sub === 'map') {
    const voice = loadVoice(runDir);
    const proposals = proposeMaps(voice, {
      manifest: readJson(path.join(p.screens, 'manifest.json'), null),
      inventory: readJson(path.join(p.screens, 'inventory.json'), null),
      ledger: readJson(p.ledgerJson, null),
    });
    const lines = proposals.map((m) => `${m.id}: screens [${m.screens.join(', ')}] rows [${m.rows.join(', ')}]`);
    if (flags.write) {
      for (const m of proposals) {
        const it = voice.items.find((i) => i.id === m.id);
        it.maps_to = isMap(it.maps_to) ? it.maps_to : { screens: [], rows: [], note: '' };
        it.maps_to.screens = [...new Set([...arr(it.maps_to.screens), ...m.screens])];
        it.maps_to.rows = [...new Set([...arr(it.maps_to.rows), ...m.rows])];
      }
      writeJson(p.voiceJson, voice);
      lines.push('wrote the proposals into voice/voice.json (merged with what was there)');
    } else lines.push('proposals only: run with --write to merge them into voice/voice.json');
    emit(ctx, lines, { proposals, written: flags.write });
    return 0;
  }
  throw new YoinkError(`voice: unknown subcommand "${sub ?? ''}"\n${usage}`, 2);
}

