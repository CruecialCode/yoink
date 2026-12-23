// Every round-4 pixel pair: full-frame diff at threshold 0 and at the round's threshold, band list,
// and a hash of each source shot so a state photographed twice under two names shows up.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { diffStats, load } from './img.mjs';
const RUN = process.argv[2];
const rep = JSON.parse(fs.readFileSync(`${RUN}/parity/round-4/report.json`, 'utf8'));
const items = (rep.results || rep.items || rep.passes || []).filter((r) => r.type === 'pixel');
const ids = items.length ? items.map((r) => r.id) : fs.readdirSync(`${RUN}/parity/round-4`).filter((f) => f.endsWith('.side.png')).map((f) => f.replace('.side.png', ''));
const out = []; const hashes = new Map();
for (const id of ids) {
  const a = `${RUN}/screens/shots/${id}.png`, b = `${RUN}/clone-screens/shots/${id}.png`;
  if (!fs.existsSync(a) || !fs.existsSync(b)) { out.push({ id, missing: true }); continue; }
  const A = load(a), B = load(b);
  const d0 = diffStats(A, B, 0), d16 = diffStats(A, B, 16);
  const h = crypto.createHash('sha1').update(A.data).digest('hex').slice(0, 10);
  const hb = crypto.createHash('sha1').update(B.data).digest('hex').slice(0, 10);
  if (!hashes.has(h)) hashes.set(h, []); hashes.get(h).push(id);
  out.push({ id, size: d0.sizeA, sizeB: d0.sizeB, n0: d0.differing, pct0: d0.pct, max: d0.maxDelta, n16: d16.differing, pct16: d16.pct, bbox: d0.bbox, bands: d0.bands.slice(0, 8), srcHash: h, cloneHash: hb, mtimeS: fs.statSync(a).mtime.toISOString(), mtimeC: fs.statSync(b).mtime.toISOString() });
}
fs.writeFileSync(`${RUN}/parity/round-4/judge/allshots.json`, JSON.stringify({ out, dupSource: [...hashes.values()].filter((v) => v.length > 1) }, null, 1));
for (const o of out) console.log(o.missing ? `${o.id} MISSING` : `${o.id.padEnd(40)} n0=${String(o.n0).padStart(6)} (${o.pct0}%) max=${String(o.max).padStart(3)} n16=${String(o.n16).padStart(5)} bbox=${JSON.stringify(o.bbox)} bands=${o.bands.map((b) => b.y + '+' + b.h + ':' + b.pixels).join(' ')}`);
console.log('duplicate source shots:', JSON.stringify([...hashes.values()].filter((v) => v.length > 1)));
