// Diff every X.source.<vp>.png against X.clone.<vp>.png in this folder. usage: node pairs.mjs [regex]
import fs from 'node:fs';
import { diffStats, load, px } from './img.mjs';
const re = process.argv[2] ? new RegExp(process.argv[2]) : null;
for (const f of fs.readdirSync('.').filter((n) => /\.source\.[a-z0-9]+\.png$/.test(n) && (!re || re.test(n))).sort()) {
  const g = f.replace('.source.', '.clone.'); if (!fs.existsSync(g)) { console.log(f, 'NO CLONE'); continue; }
  const a = load(f), b = load(g); if (a.width !== b.width || a.height !== b.height) { console.log(f, 'SIZE', a.width, a.height, b.width, b.height); continue; }
  const d = diffStats(a, b, 0); let over2 = 0, ink = 0;
  for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) { const p = px(a, x, y), q = px(b, x, y); if (Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]), Math.abs(p[2] - q[2])) > 2) over2++; if (p[0] < 200) ink++; }
  console.log(f.replace('.source.', '.').padEnd(46), `${a.width}x${a.height}`.padEnd(10), `n0=${String(d.differing).padStart(5)} max=${String(d.maxDelta).padStart(3)} over2=${String(over2).padStart(5)} darkPx=${ink}`);
}
