// Contact sheet: rows of (source, clone) image pairs, upscaled. usage: node sheet.mjs out.png scale name1 name2 ...   (files: <name>.source.<vp>.png / <name>.clone.<vp>.png, vp from env VP or desktop)
import fs from 'node:fs';
const { decodePng, encodePng, blank } = await import('/Users/cruecial/.yoink/repo/scripts/lib/png.mjs');
const [out, scaleS, ...names] = process.argv.slice(2); const s = Number(scaleS); const vp = process.env.VP || 'desktop';
const pairs = names.map((n) => ['source', 'clone'].map((side) => decodePng(fs.readFileSync(`${n}.${side}.${vp}.png`))));
const colW = Math.max(...pairs.flat().map((i) => i.width)) * s; const H = pairs.reduce((t, p) => t + Math.max(p[0].height, p[1].height) * s + 10, 0);
const m = blank(colW * 2 + 14, H, [255, 0, 255, 255]);
let y = 0;
for (const p of pairs) { p.forEach((im, k) => { for (let yy = 0; yy < im.height * s; yy++) for (let xx = 0; xx < im.width * s; xx++) { const i = (Math.floor(yy / s) * im.width + Math.floor(xx / s)) * 4, o = ((y + yy) * m.width + k * (colW + 14) + xx) * 4; m.data[o] = im.data[i]; m.data[o + 1] = im.data[i + 1]; m.data[o + 2] = im.data[i + 2]; m.data[o + 3] = 255; } }); y += Math.max(p[0].height, p[1].height) * s + 10; }
fs.writeFileSync(out, encodePng(m));
