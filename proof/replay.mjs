import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { study } from '../skills/yoink/scripts/flick.mjs';
import { step as fromNotes } from './chart/from-notes.mjs';
import { step as fromSkill } from './chart/with-skill.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const drawer = study();
assert.equal(drawer.misses, 0);
assert.equal(drawer.baselineMisses, 1252);
console.log(
  'Drawer releases:',
  drawer.total,
  '· distance misses',
  drawer.baselineMisses,
  '· fitted misses',
  drawer.misses
);

const expected = JSON.parse(read('./desk/key.json'));
for (const name of ['with-skill', 'without-skill']) {
  const decisions = read('./desk/' + name + '.tsv')
    .trim()
    .split('\n')
    .map((line) => line.split('\t'));
  assert.equal(decisions.length, Object.keys(expected).length);
  assert.deepEqual(Object.fromEntries(decisions), expected);
  console.log('Print desk', name, '· routes correct', decisions.length, 'of', decisions.length);
}

const spans = [0.0019, 0.067, 1.05, 4.9, 17, 92, 311, 705, 1201, 31290, 9999999];
const widths = [
  42, 75, 147, 216, 219, 220, 226, 359, 360, 361, 380, 504, 628, 799, 800, 801, 980, 1034, 1560
];
const labels = [5, 8, 12, 15, 24, 27, 31, 38, 41, 48, 51, 55, 72, 112];
const referenceHash = '3b2c5ba95fe0ce8b1ee4e7dd9b3ce78fe0a0cbbcdc36769e630651b05b745e2a';
const digest = (xs) => createHash('sha256').update(JSON.stringify(xs)).digest('hex');
const actual = [],
  handoff = [],
  notes = [];
const d3 = process.argv.includes('--d3') ? await import('d3-array') : null;
let linearMisses = 0;
for (const s of spans)
  for (const w of widths)
    for (const l of labels) {
      const slots = Math.max(2, Math.floor(w / (l + 12)));
      const ideal = s / slots;
      const unit = 10 ** Math.floor(Math.log10(ideal));
      const linear = [1, 2, 5, 10]
        .map((x) => x * unit)
        .sort((a, b) => Math.abs(a - ideal) - Math.abs(b - ideal))[0];
      const predicted = fromSkill(s, w, l);
      handoff.push(predicted);
      notes.push(fromNotes(s, w, l));
      if (Math.abs(linear / predicted - 1) > 1e-10) linearMisses++;
      if (d3) actual.push(d3.tickStep(0, s, slots));
    }
if (d3)
  assert.equal(digest(actual), referenceHash, 'The installed reference differs from the recorded D3 result.');
assert.equal(digest(notes), referenceHash, 'Raw-notes implementation diverged from the D3 result.');
assert.equal(digest(handoff), referenceHash, 'Transferred implementation diverged from the D3 result.');
assert.equal(linearMisses, 282);
console.log(
  'Chart intervals:',
  handoff.length,
  '· both output sequences match',
  d3 ? 'live D3 and the saved digest' : 'the saved D3 digest'
);
console.log('Nearest by absolute distance missed', linearMisses, 'intervals.');
