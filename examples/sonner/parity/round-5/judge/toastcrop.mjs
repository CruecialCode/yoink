// For each toast capture: crop the toaster region from the source and clone shots at native
// resolution, diff them, and write one sheet per viewport (source | clone | diff per row).
import fs from 'node:fs';
const { decodePng, encodePng, blank, crop } = await import('/Users/cruecial/.yoink/repo/scripts/lib/png.mjs');
const RUN = process.argv[2]; const vp = process.argv[3]; const ids = process.argv.slice(4);
const px = (im, x, y) => { const i = (y * im.width + x) * 4; return [im.data[i], im.data[i + 1], im.data[i + 2]]; };
const man = JSON.parse(fs.readFileSync(`${RUN}/parity/round-3/report.json`, 'utf8'));
const rows = [];
for (const id of ids) {
  const a = decodePng(fs.readFileSync(`${RUN}/screens/shots/${id}.${vp}.png`)), b = decodePng(fs.readFileSync(`${RUN}/clone-screens/shots/${id}.${vp}.png`));
  // toaster region: desktop right 400 px column full height is too big; find rows where either image differs from page bg inside the toast column
  const R = vp === 'desktop' ? (id.includes('left') ? { x: 0, w: 400 } : id.includes('center') ? { x: 520, w: 400 } : { x: 1040, w: 400 }) : { x: 0, w: a.width };
  const top = id.includes('pos-top');
  const H = vp === 'desktop' ? 300 : 420;
  const r = { x: R.x, y: top ? 0 : a.height - H, w: R.w, h: H };
  const ca = crop(a, r), cb = crop(b, r);
  let n = 0, max = 0;
  const d = blank(r.w, r.h, [255, 255, 255, 255]);
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
    const p = px(ca, x, y), q = px(cb, x, y); const dd = Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]), Math.abs(p[2] - q[2]));
    const o = (y * r.w + x) * 4;
    if (dd > 0) { n++; if (dd > max) max = dd; d.data[o] = 255; d.data[o + 1] = Math.max(0, 200 - dd * 8); d.data[o + 2] = Math.max(0, 200 - dd * 8); }
    else { const g = 255 - Math.round((255 - p[0]) * 0.2); d.data[o] = g; d.data[o + 1] = g; d.data[o + 2] = g; }
  }
  rows.push({ id, ca, cb, d, n, max, r });
  console.log(id, vp, 'toaster-region differing px', n, 'max delta', max);
}
const per = 4; // captures per sheet
for (let s = 0; s * per < rows.length; s++) {
  const part = rows.slice(s * per, s * per + per);
  const w = part[0].r.w * 3 + 16, h = part.reduce((t, r) => t + r.r.h + 8, 0);
  const m = blank(w, h, [255, 0, 255, 255]);
  let y = 0;
  for (const r of part) {
    [r.ca, r.cb, r.d].forEach((im, k) => { for (let yy = 0; yy < im.height; yy++) for (let xx = 0; xx < im.width; xx++) { const i = (yy * im.width + xx) * 4, o = ((y + yy) * w + k * (im.width + 8) + xx) * 4; m.data[o] = im.data[i]; m.data[o + 1] = im.data[i + 1]; m.data[o + 2] = im.data[i + 2]; m.data[o + 3] = 255; } });
    y += r.r.h + 8;
  }
  fs.writeFileSync(`${RUN}/parity/round-3/judge/toasts.${vp}.${s + 1}.png`, encodePng(m));
}
