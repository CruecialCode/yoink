// Judge image helpers: pixel diff stats, zoomed side-by-side crops. Local files only.
// usage:
//   node img.mjs diff a.png b.png                       -> stats + bbox + clusters
//   node img.mjs zoom out.png scale x,y,w,h a.png b.png -> a-crop | b-crop | diff, nearest-neighbour upscaled
//   node img.mjs splitzoom out.png scale x,y,w,h side.png  -> same, for a *.side.png (source left, clone right)
import fs from 'node:fs';
const { decodePng, encodePng, blank, crop } = await import('/Users/cruecial/.yoink/repo/scripts/lib/png.mjs');

export const load = (f) => decodePng(fs.readFileSync(f));
export const px = (im, x, y) => { const i = (y * im.width + x) * 4; return [im.data[i], im.data[i + 1], im.data[i + 2], im.data[i + 3]]; };

export function diffStats(a, b, thr = 0) {
  const w = Math.min(a.width, b.width), h = Math.min(a.height, b.height);
  let n = 0, max = 0, x0 = w, y0 = h, x1 = -1, y1 = -1;
  const rows = new Map();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = px(a, x, y), q = px(b, x, y);
    const d = Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]), Math.abs(p[2] - q[2]));
    if (d > thr) { n++; if (d > max) max = d; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; rows.set(y, (rows.get(y) || 0) + 1); }
  }
  // vertical bands of differing rows
  const ys = [...rows.keys()].sort((p, q) => p - q); const bands = [];
  for (const y of ys) { const l = bands[bands.length - 1]; if (l && y - l[1] <= 3) { l[1] = y; l[2] += rows.get(y); } else bands.push([y, y, rows.get(y)]); }
  return { sizeA: [a.width, a.height], sizeB: [b.width, b.height], differing: n, pct: Math.round((n / (w * h)) * 10000) / 100, maxDelta: max, bbox: n ? [x0, y0, x1 - x0 + 1, y1 - y0 + 1] : null, bands: bands.map(([s, e, c]) => ({ y: s, h: e - s + 1, pixels: c })) };
}

function scaleUp(im, s) {
  const out = blank(im.width * s, im.height * s, [255, 255, 255, 255]);
  for (let y = 0; y < out.height; y++) for (let x = 0; x < out.width; x++) {
    const i = ((Math.floor(y / s)) * im.width + Math.floor(x / s)) * 4, o = (y * out.width + x) * 4;
    out.data[o] = im.data[i]; out.data[o + 1] = im.data[i + 1]; out.data[o + 2] = im.data[i + 2]; out.data[o + 3] = 255;
  }
  return out;
}
function paste(dst, src, ox, oy) {
  for (let y = 0; y < src.height; y++) for (let x = 0; x < src.width; x++) {
    if (ox + x >= dst.width || oy + y >= dst.height) continue;
    const i = (y * src.width + x) * 4, o = ((oy + y) * dst.width + ox + x) * 4;
    dst.data[o] = src.data[i]; dst.data[o + 1] = src.data[i + 1]; dst.data[o + 2] = src.data[i + 2]; dst.data[o + 3] = 255;
  }
}
function diffImage(a, b) {
  const out = blank(a.width, a.height, [255, 255, 255, 255]);
  for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) {
    const p = px(a, x, y), q = px(b, x, y);
    const d = Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]), Math.abs(p[2] - q[2]));
    const o = (y * a.width + x) * 4;
    if (d > 0) { const v = Math.min(255, 60 + d * 6); out.data[o] = 255; out.data[o + 1] = 255 - v; out.data[o + 2] = 255 - v; }
    else { const g = 255 - Math.round((255 - (p[0] + p[1] + p[2]) / 3) * 0.25); out.data[o] = g; out.data[o + 1] = g; out.data[o + 2] = g; }
  }
  return out;
}
export function zoom(out, s, r, a, b) {
  const ca = crop(a, r), cb = crop(b, r);
  const A = scaleUp(ca, s), B = scaleUp(cb, s), D = scaleUp(diffImage(ca, cb), s);
  const gap = 12;
  const m = blank(A.width * 3 + gap * 2, A.height, [255, 0, 255, 255]);
  paste(m, A, 0, 0); paste(m, B, A.width + gap, 0); paste(m, D, (A.width + gap) * 2, 0);
  fs.writeFileSync(out, encodePng(m));
}

const [cmd, ...rest] = process.argv[1].endsWith("img.mjs") ? process.argv.slice(2) : [];
const R = (s) => { const [x, y, w, h] = s.split(',').map(Number); return { x, y, w, h }; };
if (cmd === 'diff') console.log(JSON.stringify(diffStats(load(rest[0]), load(rest[1]), Number(rest[2] || 0))));
if (cmd === 'zoom') zoom(rest[0], Number(rest[1]), R(rest[2]), load(rest[3]), load(rest[4]));
if (cmd === 'splitzoom') {
  const side = load(rest[3]); const half = Math.floor(side.width / 2);
  const a = crop(side, { x: 0, y: 0, w: half, h: side.height }), b = crop(side, { x: side.width - half, y: 0, w: half, h: side.height });
  zoom(rest[0], Number(rest[1]), R(rest[2]), a, b);
}
