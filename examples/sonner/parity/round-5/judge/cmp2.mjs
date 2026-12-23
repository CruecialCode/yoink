// Deep-compare the source and clone halves inside explore*.json files. usage: node cmp2.mjs <tol> <dir> <file>...
import fs from 'node:fs';
const [tolS, dir, ...files] = process.argv.slice(2); const tol = Number(tolS);
const norm = (s) => typeof s === 'string' ? s.replace(/\.(source|clone)\./g, '.SIDE.').replace(/round-\d/g, 'round-N') : s;
function walk(a, b, p, out) {
  if (typeof a === 'number' && typeof b === 'number') { if (Math.abs(a - b) > tol) out.push(`${p}: ${a} vs ${b}`); return; }
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') { if (norm(a) !== norm(b)) out.push(`${p}: ${JSON.stringify(a)?.slice(0, 150)} vs ${JSON.stringify(b)?.slice(0, 150)}`); return; }
  if (Array.isArray(a)) { if (a.length !== b.length) out.push(`${p}.length: ${a.length} vs ${b.length}`); for (let i = 0; i < Math.min(a.length, b.length); i++) walk(a[i], b[i], `${p}[${i}]`, out); return; }
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { if (!(k in a) || !(k in b)) { out.push(`${p}.${k}: only on ${k in a ? 'source' : 'clone'}`); continue; } walk(a[k], b[k], `${p}.${k}`, out); }
}
for (const f of files) {
  const d = JSON.parse(fs.readFileSync(`${dir}/${f}`, 'utf8'));
  for (const k of Object.keys(d)) { const out = []; walk(d[k].source, d[k].clone, k, out); console.log(`${f} ${k}: ${out.length} differences over ${tol}`); for (const o of out.slice(0, 10)) console.log('   ', o.slice(0, 360)); }
}
