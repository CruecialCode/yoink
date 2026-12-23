// Contact sheets of the round's *.side.png files, box-filter downscaled, so every pair can be
// looked at whole for "is this the right state, and the same state, on both sides".
// usage: node contact.mjs <desktop|phone> <factor> <perSheet> <cols>
import fs from 'node:fs';
const { decodePng, encodePng, blank } = await import('/Users/cruecial/.yoink/repo/scripts/lib/png.mjs');
const [vp, fS, perS, colsS] = process.argv.slice(2); const f = Number(fS), per = Number(perS), cols = Number(colsS);
const dir = '..';
const skip = process.argv[6] ? new RegExp(process.argv[6]) : null; const files = fs.readdirSync(dir).filter((n) => n.endsWith(`.${vp}.side.png`) && !(skip && skip.test(n))).sort();
function down(im) {
  const w = Math.floor(im.width / f), h = Math.floor(im.height / f); const o = blank(w, h, [255, 255, 255, 255]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let r = 0, g = 0, b = 0; for (let yy = 0; yy < f; yy++) for (let xx = 0; xx < f; xx++) { const i = ((y * f + yy) * im.width + x * f + xx) * 4; r += im.data[i]; g += im.data[i + 1]; b += im.data[i + 2]; } const k = (y * w + x) * 4, n = f * f; o.data[k] = r / n; o.data[k + 1] = g / n; o.data[k + 2] = b / n; o.data[k + 3] = 255; }
  return o;
}
const names = [];
for (let s = 0; s * per < files.length; s++) {
  const part = files.slice(s * per, s * per + per).map((n) => ({ n, im: down(decodePng(fs.readFileSync(`${dir}/${n}`))) }));
  const cw = Math.max(...part.map((p) => p.im.width)) + 8, ch = Math.max(...part.map((p) => p.im.height)) + 8;
  const rows = Math.ceil(part.length / cols);
  const m = blank(cw * cols, ch * rows, [255, 0, 255, 255]);
  part.forEach((p, k) => { const ox = (k % cols) * cw, oy = Math.floor(k / cols) * ch; for (let y = 0; y < p.im.height; y++) for (let x = 0; x < p.im.width; x++) { const i = (y * p.im.width + x) * 4, o = ((oy + y) * m.width + ox + x) * 4; m.data[o] = p.im.data[i]; m.data[o + 1] = p.im.data[i + 1]; m.data[o + 2] = p.im.data[i + 2]; m.data[o + 3] = 255; } });
  const out = `contact.${vp}.${s + 1}.png`; fs.writeFileSync(out, encodePng(m)); names.push([out, m.width, m.height, part.map((p) => p.n.replace(`.${vp}.side.png`, ''))]);
}
for (const n of names) console.log(JSON.stringify(n));
