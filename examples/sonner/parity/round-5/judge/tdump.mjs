// Print frames of one segment of a trace file for both sides. usage: node tdump.mjs <file> <segIndex> <tmax> [tmin]
import fs from 'node:fs';
const [file, si, tmax, tmin] = process.argv.slice(2);
const d = JSON.parse(fs.readFileSync(file, 'utf8'));
for (const side of ['source', 'clone']) {
  const s = d[side].segments[Number(si)]; console.log('==', side, s.name);
  for (const f of s.frames) if (f.t <= Number(tmax) && f.t >= Number(tmin || 0)) console.log('  ', String(Math.round(f.t)).padStart(5), f.ts.map((t) => `${t.text.slice(0, 5)} ${t.l},${t.t} ${t.w}x${t.h} o${t.o} k${t.ko} nb${t.nb}${t.bg === 'rgb(255, 255, 255)' ? '' : ' ' + t.bg}`).join(' | '));
}
