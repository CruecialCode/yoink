// The slop catalog: loading and linting. Schema: references/slop.md.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseYaml } from '../yaml.mjs';
import { YoinkError } from '../errors.mjs';
import { skillDir } from '../run.mjs';
import { LIBRARIES, TEST_SPECS } from './tests.mjs';

export const AREAS = ['visual', 'layout', 'copy', 'motion', 'interaction', 'imagery', 'code'];
export const KINDS = ['text', 'css', 'html', 'dom', 'test', 'judge'];
export const SCOPES = ['all', 'headings', 'buttons', 'body'];
export const CSS_LISTS = ['fonts', 'type', 'colors', 'borders', 'radii', 'shadows', 'gradients', 'transitions', 'keyframes', 'vars', 'classes', 'stylesheet'];
export const MIN_ENTRIES = 60;

const ENTRY_FIELDS = ['id', 'name', 'looks_like', 'collapses_to', 'severity', 'intentional_when', 'detect', 'match', 'sources'];
const REQUIRED = ['id', 'name', 'looks_like', 'collapses_to', 'severity', 'intentional_when', 'detect', 'sources'];
const DETECTOR_FIELDS = {
  text: ['pattern', 'flags', 'scope', 'min', 'per_1000_words'],
  css: ['in', 'pattern', 'flags', 'min', 'share_gte'],
  html: ['pattern', 'flags', 'min'],
  dom: ['selector', 'min', 'max'],
  judge: ['question'],
};

export function catalogDir(flag) {
  return flag ? path.resolve(flag) : path.join(skillDir(), 'catalog', 'slop');
}

// -> {entries, areas, problems, version, dir}. Each entry carries its `area` and `file`.
// A file that does not parse is a problem, not a crash, so lint can report every file.
export function loadCatalog(dir = catalogDir()) {
  const entries = [];
  const areas = {};
  const problems = [];
  const hash = crypto.createHash('sha256');
  for (const area of AREAS) {
    const file = path.join(dir, `${area}.yaml`);
    let text;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch {
      problems.push({ file: `${area}.yaml`, id: null, problem: 'file is missing' });
      areas[area] = 0;
      continue;
    }
    hash.update(`${area}\n${text}`);
    let doc;
    try {
      doc = parseYaml(text);
    } catch (err) {
      problems.push({ file: `${area}.yaml`, id: null, problem: err.message });
      areas[area] = 0;
      continue;
    }
    const list = doc && Array.isArray(doc.entries) ? doc.entries : null;
    if (!list) {
      problems.push({ file: `${area}.yaml`, id: null, problem: 'no "entries:" list' });
      areas[area] = 0;
      continue;
    }
    areas[area] = list.length;
    for (const e of list) entries.push({ ...(e && typeof e === 'object' ? e : { id: null }), area, file: `${area}.yaml` });
  }
  return { entries, areas, problems, version: hash.digest('hex').slice(0, 12), dir };
}

export function compileFlags(flags) {
  const f = String(flags ?? '');
  if (!/^[imsu]*$/.test(f) || new Set(f).size !== f.length) throw new Error(`flags "${f}" must be letters from i, m, s, u, each once`);
  return f;
}

export function compile(pattern, flags, extra = 'g') {
  return new RegExp(String(pattern), compileFlags(flags) + extra);
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

function argProblem(name, type, value) {
  if (type === 'number' && !isNum(value)) return `${name} must be a number`;
  if (type === 'share' && !(isNum(value) && value >= 0 && value <= 1)) return `${name} must be a share from 0 to 1`;
  if (type === 'count' && !(Number.isInteger(value) && value >= 0)) return `${name} must be a whole number`;
  if (type === 'list' && !(Array.isArray(value) && value.length && value.every((v) => typeof v === 'string' && v.trim()))) return `${name} must be a non-empty list of words`;
  if (type === 'library' && !LIBRARIES.includes(value)) return `${name} must be one of ${LIBRARIES.join(', ')}`;
  return null;
}

function detectorProblems(d, where) {
  const p = [];
  if (!d || typeof d !== 'object' || Array.isArray(d)) return [`${where}: not a map`];
  if (!KINDS.includes(d.kind)) return [`${where}: unknown detector kind "${d.kind ?? ''}"`];
  if (d.kind === 'test') {
    const spec = TEST_SPECS[d.name];
    if (!spec) return [`${where}: unknown test name "${d.name ?? ''}"`];
    for (const k of Object.keys(d)) {
      if (k !== 'kind' && k !== 'name' && !(k in spec.args)) p.push(`${where}: test ${d.name} has an unknown argument "${k}"`);
    }
    const oneOf = spec.oneOf || [];
    for (const [k, type] of Object.entries(spec.args)) {
      if (d[k] === undefined || d[k] === null) {
        if (!oneOf.includes(k)) p.push(`${where}: test ${d.name} is missing the argument "${k}"`);
        continue;
      }
      const bad = argProblem(k, type, d[k]);
      if (bad) p.push(`${where}: test ${d.name}: ${bad}`);
    }
    if (oneOf.length) {
      const given = oneOf.filter((k) => d[k] !== undefined && d[k] !== null);
      if (given.length !== 1) p.push(`${where}: test ${d.name} needs exactly one of ${oneOf.join(', ')}`);
    }
    if (d.name === 'accent-hue' || d.name === 'gradient-hue') {
      for (const k of ['from', 'to']) if (isNum(d[k]) && (d[k] < 0 || d[k] > 360)) p.push(`${where}: ${k} must be a hue from 0 to 360`);
    }
    return p;
  }
  for (const k of Object.keys(d)) {
    if (k !== 'kind' && !DETECTOR_FIELDS[d.kind].includes(k)) p.push(`${where}: ${d.kind} detector has an unknown argument "${k}"`);
  }
  if (d.kind === 'judge') {
    if (typeof d.question !== 'string' || !d.question.trim()) p.push(`${where}: judge detector needs a question`);
    return p;
  }
  if (d.kind === 'dom') {
    if (typeof d.selector !== 'string' || !d.selector.trim()) p.push(`${where}: dom detector needs a selector`);
    for (const k of ['min', 'max']) if (d[k] !== undefined && argProblem(k, 'count', d[k])) p.push(`${where}: ${argProblem(k, 'count', d[k])}`);
    if (isNum(d.min) && isNum(d.max) && d.min > d.max) p.push(`${where}: min is above max`);
    return p;
  }
  if (typeof d.pattern !== 'string' || d.pattern === '') p.push(`${where}: ${d.kind} detector needs a pattern`);
  else {
    try {
      compile(d.pattern, d.flags);
    } catch (err) {
      p.push(`${where}: pattern does not compile: ${err.message}`);
    }
  }
  if (d.kind === 'text') {
    if (d.scope !== undefined && !SCOPES.includes(d.scope)) p.push(`${where}: scope "${d.scope}" is not one of ${SCOPES.join(', ')}`);
    if (d.min !== undefined && d.per_1000_words !== undefined) p.push(`${where}: give min or per_1000_words, not both`);
    if (d.per_1000_words !== undefined && argProblem('per_1000_words', 'number', d.per_1000_words)) p.push(`${where}: per_1000_words must be a number`);
  }
  if (d.kind === 'css') {
    if (!CSS_LISTS.includes(d.in)) p.push(`${where}: in "${d.in ?? ''}" is not one of ${CSS_LISTS.join(', ')}`);
    if (d.min !== undefined && d.share_gte !== undefined) p.push(`${where}: give min or share_gte, not both`);
    if (d.in === 'stylesheet' && d.share_gte !== undefined) p.push(`${where}: share_gte has no meaning for in: stylesheet; use min`);
    if (d.share_gte !== undefined && argProblem('share_gte', 'share', d.share_gte)) p.push(`${where}: share_gte must be a share from 0 to 1`);
  }
  if (d.min !== undefined && argProblem('min', 'count', d.min)) p.push(`${where}: min must be a whole number`);
  return p;
}

const TODO = /^\s*TODO\b/;

// Every violation of slop.md, as {file, id, problem}.
export function lintCatalog(catalog) {
  const out = [...catalog.problems];
  const seen = new Map();
  for (const e of catalog.entries) {
    const id = typeof e.id === 'string' ? e.id : null;
    const add = (problem) => out.push({ file: e.file, id, problem });
    for (const f of REQUIRED) {
      if (e[f] === undefined || e[f] === null || e[f] === '' || (Array.isArray(e[f]) && !e[f].length)) add(`missing ${f}`);
    }
    for (const k of Object.keys(e)) if (!ENTRY_FIELDS.includes(k) && k !== 'area' && k !== 'file') add(`unknown field "${k}"`);
    for (const f of ['name', 'looks_like', 'collapses_to', 'intentional_when']) {
      if (e[f] !== undefined && e[f] !== null && typeof e[f] !== 'string') add(`${f} must be a string`);
      else if (typeof e[f] === 'string' && TODO.test(e[f])) add(`${f} still says TODO`);
    }
    if (id) {
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(id)) add('id is not kebab-case <area>-<name>');
      if (!id.startsWith(`${e.area}-`)) add(`id does not start with its file's area "${e.area}-"`);
      if (seen.has(id)) add(`duplicate id (also in ${seen.get(id)})`);
      seen.set(id, e.file);
    }
    if (typeof e.name === 'string' && e.name.length >= 60) add(`name is ${e.name.length} characters; keep it under 60`);
    if (e.severity !== undefined && e.severity !== null && ![1, 2, 3].includes(e.severity)) add(`severity "${e.severity}" is not 1, 2 or 3`);
    if (e.match !== undefined && e.match !== 'any' && e.match !== 'all') add(`match "${e.match}" is not any or all`);
    if (e.sources !== undefined && e.sources !== null) {
      if (!Array.isArray(e.sources)) add('sources must be a list');
      else for (const s of e.sources) if (typeof s !== 'string' || !s.startsWith('https://')) add(`source "${s}" is not an https:// link`);
    }
    if (e.detect !== undefined && e.detect !== null) {
      if (!Array.isArray(e.detect)) add('detect must be a list');
      else {
        e.detect.forEach((d, i) => {
          for (const problem of detectorProblems(d, `detect[${i}]`)) add(problem);
          if (d && d.kind === 'judge' && typeof d.question === 'string' && TODO.test(d.question)) add(`detect[${i}]: question still says TODO`);
        });
        if (e.match === 'all' && !e.detect.some((d) => d && d.kind !== 'judge')) add('match: all needs at least one detector that is not a judge');
      }
    }
  }
  return out;
}

export function requireCatalog(dir) {
  if (!fs.existsSync(dir)) throw new YoinkError(`no catalog at ${dir}`, 2);
  return loadCatalog(dir);
}
