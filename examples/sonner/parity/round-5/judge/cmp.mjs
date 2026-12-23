// Deep-compare X.source.<vp>.json with X.clone.<vp>.json. usage: node cmp.mjs <tol> <name.vp>...
import fs from 'node:fs';
const [tolS, ...names] = process.argv.slice(2); const tol = Number(tolS);
const norm = (s) => typeof s === 'string' ? s.replace(/\.(source|clone)\./g, '.SIDE.').replace(/data-sonner-toast(er)?|data-toast-(item|list)/g, 'T') : s;
function walk(a, b, p, out) {
  if (typeof a === 'number' && typeof b === 'number') { if (Math.abs(a - b) > tol) out.push(`${p}: ${a} vs ${b}`); return; }
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') { if (norm(a) !== norm(b)) out.push(`${p}: ${JSON.stringify(a)?.slice(0, 140)} vs ${JSON.stringify(b)?.slice(0, 140)}`); return; }
  if (Array.isArray(a) !== Array.isArray(b)) { out.push(`${p}: array vs object`); return; }
  if (Array.isArray(a)) { if (a.length !== b.length) out.push(`${p}.length: ${a.length} vs ${b.length}`); for (let i = 0; i < Math.min(a.length, b.length); i++) walk(a[i], b[i], `${p}[${i}]`, out); return; }
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { if (!(k in a) || !(k in b)) { out.push(`${p}.${k}: only on ${k in a ? 'source' : 'clone'}`); continue; } walk(a[k], b[k], `${p}.${k}`, out); }
}
for (const n of names) {
  const [name, vp] = n.split('.');
  const fa = `${name}.source.${vp}.json`, fb = `${name}.clone.${vp}.json`;
  if (!fs.existsSync(fa) || !fs.existsSync(fb)) { console.log(n, 'MISSING'); continue; }
  const out = []; walk(JSON.parse(fs.readFileSync(fa, 'utf8')), JSON.parse(fs.readFileSync(fb, 'utf8')), '', out);
  console.log(`${n}: ${out.length} differences over ${tol}`); for (const o of out.slice(0, 14)) console.log('   ', o.slice(0, 330));
}
