// Per-band detail for a shot pair: x extent, max delta, count of pixels over 2/255.
import { load, px } from './img.mjs';
const RUN = '../../..';
for (const id of process.argv.slice(2)) {
  const a = load(`${RUN}/screens/shots/${id}.png`), b = load(`${RUN}/clone-screens/shots/${id}.png`);
  const rows = new Map();
  for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) { const p = px(a, x, y), q = px(b, x, y); const d = Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]), Math.abs(p[2] - q[2])); if (d > 0) { const r = rows.get(y) || { n: 0, max: 0, x0: x, x1: x, over2: 0 }; r.n++; r.max = Math.max(r.max, d); r.x1 = x; if (d > 2) r.over2++; rows.set(y, r); } }
  const ys = [...rows.keys()].sort((p, q) => p - q); const bands = [];
  for (const y of ys) { const r = rows.get(y); const l = bands[bands.length - 1]; if (l && y - l.y1 <= 3) { l.y1 = y; l.n += r.n; l.max = Math.max(l.max, r.max); l.x0 = Math.min(l.x0, r.x0); l.x1 = Math.max(l.x1, r.x1); l.over2 += r.over2; } else bands.push({ y0: y, y1: y, ...r }); }
  console.log(id, bands.filter((b) => b.max > 2).map((b) => `y${b.y0}-${b.y1} x${b.x0}-${b.x1} n=${b.n} max=${b.max} over2=${b.over2}`).join(' | ') || 'no band over 2/255');
}
