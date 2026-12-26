#!/usr/bin/env node
// Did anything a person could do go missing? Reads one tab separated list, before beside after.
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const usage = `node kept.mjs LIST.tsv [--json]
Columns, in any order:
  can        one thing a person can do, see or be told
  was_seen   how it was found before      now_seen   how it is found now
  was_steps  presses, keys and drags      now_steps  the same, now
  now        where it lives now           proof      a picture, recording or trace of it working
  cut        the owner's own words, when they chose to lose or demote it
  id, group and any other column are carried along.
How it is found, easiest first:
  view   in view, as a control or as a picture you can use
  press  one press behind something that shows what it holds
  point  comes up when the pointer or the focus is on the thing itself
  know   you have to know it: a typed word, a shortcut, a right click, a gesture
  gone   not there
Leave was_seen empty for something new. Exits 0 when nothing is lost, 1 when something is, 2 for a bad file.`;

const EASE = { view: 3, press: 2, point: 2, know: 1, gone: 0 };
const NEED = ['can', 'was_seen', 'was_steps', 'now', 'now_seen', 'now_steps', 'proof', 'cut'];

export function read(text) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) throw new Error('the list is empty');
  const head = lines[0].split('\t').map((h) => h.trim());
  const missing = NEED.filter((n) => !head.includes(n));
  if (missing.length) throw new Error(`no column ${missing.join(', ')}`);
  if (lines.length === 1) throw new Error('the list has headings but no abilities');
  return lines.slice(1).map((l, i) => {
    const cells = l.split('\t');
    if (cells.length > head.length) throw new Error(`line ${i + 2} has ${cells.length} cells, the first line has ${head.length}`);
    return { line: i + 2, ...Object.fromEntries(head.map((h, k) => [h, (cells[k] ?? '').trim()])) };
  });
}

const steps = (row, key) => {
  if (row[key] === '') return null;
  const n = Number(row[key]);
  if (!Number.isFinite(n) || n < 0) throw new Error(`line ${row.line}: ${key} is "${row[key]}", not a number`);
  return n;
};

// One verdict a row: new, cut, lost, open, easier or kept.
export function judge(row) {
  if (!row.can) throw new Error(`line ${row.line}: nothing in "can"`);
  for (const k of ['was_seen', 'now_seen']) {
    if (row[k] && !Object.hasOwn(EASE, row[k])) throw new Error(`line ${row.line}: ${k} is "${row[k]}", not one of ${Object.keys(EASE).join(', ')}`);
  }
  const [was, now] = [EASE[row.was_seen] ?? 0, EASE[row.now_seen] ?? 0];
  const [before, after] = [steps(row, 'was_steps'), steps(row, 'now_steps')];
  const why = [];
  if (now === 0 || !row.now) why.push('has no place now');
  else {
    if (now < was) why.push(`was ${row.was_seen}, now ${row.now_seen}`);
    if (after === null) why.push('steps not counted');
    else if (before !== null && after > before) why.push(`${before} ${before === 1 ? 'step' : 'steps'} became ${after}`);
    if (!row.proof) why.push('not shown to work');
  }
  if (was === 0) return { verdict: why.length ? 'open' : 'new', why };
  if (!why.length) return { verdict: now > was || (before !== null && after < before) ? 'easier' : 'kept', why };
  if (row.cut) return { verdict: 'cut', why };
  // Lost for good, or still to be proven.
  const unproven = why.every((w) => w === 'not shown to work' || w === 'steps not counted');
  return { verdict: unproven ? 'open' : 'lost', why };
}

export function check(text) {
  const rows = read(text).map((r) => ({ ...r, ...judge(r) }));
  const count = Object.fromEntries(['kept', 'easier', 'new', 'cut', 'open', 'lost'].map((v) => [v, rows.filter((r) => r.verdict === v).length]));
  return { ok: count.lost + count.open === 0, total: rows.length, ...count, rows };
}

function main(args) {
  const file = args.find((a) => !a.startsWith('--'));
  if (!file || args.includes('--help')) { console.log(usage); return file ? 0 : 2; }
  let result;
  try { result = check(readFileSync(file, 'utf8')); } catch (e) { console.error(`${file}: ${e.message}`); return 2; }
  if (args.includes('--json')) { console.log(JSON.stringify(result, null, 2)); return result.ok ? 0 : 1; }
  const name = (r) => `${r.id ? `${r.id}  ` : ''}${r.can}`;
  for (const v of ['lost', 'open']) {
    const list = result.rows.filter((r) => r.verdict === v);
    if (!list.length) continue;
    console.log(v === 'lost' ? `Lost, and nobody who owns the work said so (${list.length}):` : `Still to be shown (${list.length}):`);
    for (const r of list) console.log(`  ${name(r)}\n      ${r.why.join('; ')}`);
  }
  const cut = result.rows.filter((r) => r.verdict === 'cut');
  if (cut.length) { console.log(`Chosen by the owner (${cut.length}):`); for (const r of cut) console.log(`  ${name(r)}\n      ${r.cut}`); }
  console.log(`${result.total} abilities: ${result.kept} as before, ${result.easier} easier, ${result.new} new, ${result.cut} chosen by the owner, ${result.open} to be shown, ${result.lost} lost.`);
  return result.ok ? 0 : 1;
}

// Installed skills often sit behind a directory symlink. Older Node versions
// resolve that link for the module URL and keep the original spelling in argv.
const entry = process.argv[1];
if (import.meta.main ?? (entry && existsSync(entry) && import.meta.url === pathToFileURL(realpathSync(entry)).href)) {
  process.exitCode = main(process.argv.slice(2));
}
