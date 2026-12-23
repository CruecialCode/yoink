import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { findRun, rel } from '../lib/run.mjs';
import { emit } from '../lib/out.mjs';
import { crop as cropImage, decodePng } from '../lib/png.mjs';
import { parseCrop } from './motion.mjs';

export const usage = `Y sample <image> [-n 8] [--crop x,y,w,h] [--run D] [--json]
The dominant colours of an image, for tokens inferred from imagery (a hero painting, a photograph):
downsampled to at most 200 px, quantised by median cut in OKLab, near-identical clusters merged.
Prints each colour with its share of the image and a role hint (ground: the largest low-saturation
colour; accent: the most saturated; else tone), and a tokens fragment to paste into
taste/tokens.json with how: "inferred" and the image as evidence. PNG is read directly; other
formats are converted with ffmpeg or macOS sips.`;

const MAX_SIDE = 200;
// OKLab distance under which two clusters are one colour: about a just-noticeable difference.
const MERGE_DISTANCE = 0.03;
// Chroma (OKLab a,b length) under which a colour reads as a grey, tint or near-neutral.
const LOW_CHROMA = 0.04;

// ---------------------------------------------------------------------------------------------
// Box filter: each output pixel is the area-weighted mean of the source pixels it covers. Works
// for any ratio, separably, so a 1440 px slice scales to 1400 or 200 without aliasing.

function weights(src, dst) {
  const scale = src / dst;
  const out = [];
  for (let o = 0; o < dst; o++) {
    const a = o * scale;
    const b = Math.min(src, a + Math.max(scale, 1));
    const list = [];
    for (let i = Math.floor(a); i < Math.ceil(b); i++) {
      const w = Math.min(b, i + 1) - Math.max(a, i);
      if (w > 1e-9) list.push([Math.min(i, src - 1), w]);
    }
    const total = list.reduce((s, [, w]) => s + w, 0);
    out.push(list.map(([i, w]) => [i, w / total]));
  }
  return out;
}

export function scaleBox(img, width, height) {
  width = Math.max(1, Math.round(width));
  height = Math.max(1, Math.round(height));
  if (width === img.width && height === img.height) return img;
  const wx = weights(img.width, width);
  const wy = weights(img.height, height);
  // Premultiplied alpha, so transparent pixels do not darken their neighbours.
  const mid = new Float64Array(width * img.height * 4);
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0; let g = 0; let b = 0; let a = 0;
      for (const [sx, w] of wx[x]) {
        const i = (y * img.width + sx) * 4;
        const al = img.data[i + 3] * w;
        r += img.data[i] * al; g += img.data[i + 1] * al; b += img.data[i + 2] * al; a += al;
      }
      const o = (y * width + x) * 4;
      mid[o] = r; mid[o + 1] = g; mid[o + 2] = b; mid[o + 3] = a;
    }
  }
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0; let g = 0; let b = 0; let a = 0;
      for (const [sy, w] of wy[y]) {
        const i = (sy * width + x) * 4;
        r += mid[i] * w; g += mid[i + 1] * w; b += mid[i + 2] * w; a += mid[i + 3] * w;
      }
      const o = (y * width + x) * 4;
      data[o] = a ? Math.round(r / a) : 0;
      data[o + 1] = a ? Math.round(g / a) : 0;
      data[o + 2] = a ? Math.round(b / a) : 0;
      data[o + 3] = Math.min(255, Math.round(a));
    }
  }
  return { width, height, data };
}

// ---------------------------------------------------------------------------------------------
// OKLab (Björn Ottosson's matrices), from and to 8-bit sRGB.

const toLinear = (c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const fromLinear = (v) => {
  const c = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(c * 255)));
};

export function rgbToOklab(r, g, b) {
  const [lr, lg, lb] = [toLinear(r), toLinear(g), toLinear(b)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}

export function oklabToRgb(L, A, B) {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.2914855480 * B) ** 3;
  return [
    fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s),
  ];
}

const hex = ([r, g, b]) => `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;

// ---------------------------------------------------------------------------------------------
// Median cut on the OKLab points: split the box with the most spread (range times population)
// along its widest axis at the median until there are several boxes per colour asked for, refine, then merge clusters whose
// means are closer than MERGE_DISTANCE. Over-splitting first keeps a small, distinct accent from being
// averaged into a large neighbour.

export function dominantColors(img, n = 8) {
  const pts = [];
  for (let i = 0; i < img.data.length; i += 4) {
    if (img.data[i + 3] < 128) continue;
    pts.push(rgbToOklab(img.data[i], img.data[i + 1], img.data[i + 2]));
  }
  if (!pts.length) return [];
  const spread = (box) => {
    let best = { axis: 0, range: -1 };
    for (let a = 0; a < 3; a++) {
      let lo = Infinity; let hi = -Infinity;
      for (const p of box) { if (p[a] < lo) lo = p[a]; if (p[a] > hi) hi = p[a]; }
      if (hi - lo > best.range) best = { axis: a, range: hi - lo };
    }
    return best;
  };
  let boxes = [pts];
  const target = Math.max(n * 3, 12);
  while (boxes.length < target) {
    let pick = -1;
    let pickSpread = null;
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].length < 2) continue;
      const s = spread(boxes[i]);
      s.score = s.range * boxes[i].length;
      if (s.range > MERGE_DISTANCE / 2 && (!pickSpread || s.score > pickSpread.score)) { pick = i; pickSpread = s; }
    }
    if (pick === -1) break;
    const ax = pickSpread.axis;
    const box = boxes[pick].slice().sort((p, q) => p[ax] - q[ax]);
    // Cut at the median value, never through a run of equal values: a flat colour stays whole.
    const median = box[box.length >> 1][ax];
    let cut = box.findIndex((p) => p[ax] > median);
    if (cut === -1) cut = box.findIndex((p) => p[ax] >= median);
    boxes.splice(pick, 1, box.slice(0, cut), box.slice(cut));
  }
  let clusters = boxes.map((box) => {
    const mean = [0, 1, 2].map((a) => box.reduce((s, p) => s + p[a], 0) / box.length);
    return { lab: mean, count: box.length };
  });
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  // A median split can cut through one colour and leave a box straddling two, whose mean is a
  // colour the image does not have: a few rounds of nearest-mean reassignment settle that.
  for (let round = 0; round < 4; round++) {
    const sums = clusters.map(() => [0, 0, 0, 0]);
    for (const p of pts) {
      let bi = 0;
      let bd = Infinity;
      for (let i = 0; i < clusters.length; i++) {
        const d = dist(p, clusters[i].lab);
        if (d < bd) { bd = d; bi = i; }
      }
      const s = sums[bi];
      s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++;
    }
    clusters = sums.filter((s) => s[3]).map((s) => ({ lab: [s[0] / s[3], s[1] / s[3], s[2] / s[3]], count: s[3] }));
  }
  for (;;) {
    let best = null;
    for (let i = 0; i < clusters.length; i++) {
      for (let j = i + 1; j < clusters.length; j++) {
        const d = dist(clusters[i].lab, clusters[j].lab);
        if (d < MERGE_DISTANCE && (!best || d < best.d)) best = { i, j, d };
      }
    }
    if (!best) break;
    const a = clusters[best.i];
    const b = clusters[best.j];
    const count = a.count + b.count;
    a.lab = [0, 1, 2].map((k) => (a.lab[k] * a.count + b.lab[k] * b.count) / count);
    a.count = count;
    clusters.splice(best.j, 1);
  }
  clusters.sort((a, b) => b.count - a.count);
  clusters = clusters.slice(0, n);
  const total = pts.length;
  const out = clusters.map((c) => ({
    value: hex(oklabToRgb(...c.lab)), share: Math.round((c.count / total) * 1000) / 1000,
    role_hint: 'tone', chroma: Math.hypot(c.lab[1], c.lab[2]),
  }));
  const ground = out.find((c) => c.chroma < LOW_CHROMA);
  if (ground) ground.role_hint = 'ground';
  const accent = out.filter((c) => c !== ground && c.chroma >= LOW_CHROMA).sort((a, b) => b.chroma - a.chroma)[0];
  if (accent) accent.role_hint = 'accent';
  return out.map(({ chroma, ...c }) => c);
}

// ---------------------------------------------------------------------------------------------

function isPng(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const b = Buffer.alloc(8);
    fs.readSync(fd, b, 0, 8, 0);
    return b.readUInt32BE(0) === 0x89504e47;
  } finally {
    fs.closeSync(fd);
  }
}

// Any image the host can decode, as PNG: ffmpeg first, then macOS sips, in a temp folder.
export function readImage(file) {
  if (isPng(file)) return decodePng(fs.readFileSync(file));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yoink-sample-'));
  try {
    const out = path.join(dir, 'image.png');
    const tries = [
      ['ffmpeg', ['-v', 'error', '-nostdin', '-y', '-i', file, '-frames:v', '1', out]],
      ['sips', ['-s', 'format', 'png', file, '--out', out]],
    ];
    let ran = false;
    for (const [bin, args] of tries) {
      const r = spawnSync(bin, args, { encoding: 'utf8', timeout: 60000 });
      if (r.error && r.error.code === 'ENOENT') continue;
      ran = true;
      if (r.status === 0 && fs.existsSync(out)) return decodePng(fs.readFileSync(out));
    }
    if (!ran) throw new YoinkError(`${path.basename(file)} is not a PNG, and neither ffmpeg nor sips is installed to convert it: install ffmpeg, or convert it to PNG first`, 1);
    throw new YoinkError(`could not read ${path.basename(file)} as an image (ffmpeg and sips both failed)`, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export function sampleImage(file, { n = 8, crop = null } = {}) {
  let img = readImage(file);
  if (crop) img = cropImage(img, crop);
  const long = Math.max(img.width, img.height);
  if (long > MAX_SIDE) img = scaleBox(img, (img.width * MAX_SIDE) / long, (img.height * MAX_SIDE) / long);
  return dominantColors(img, n);
}

export function tokensFragment(colors, evidence) {
  const color = {};
  let tone = 0;
  for (const c of colors) {
    const name = c.role_hint === 'tone' ? `image-tone-${++tone}` : `image-${c.role_hint}`;
    color[name] = { value: c.value, role: `${c.role_hint === 'tone' ? 'a tone' : `the ${c.role_hint}`} of the image, ${c.share < 0.01 ? 'under 1' : Math.round(c.share * 100)}% of it`, how: 'inferred', evidence };
  }
  return { color };
}

export default async function run(ctx) {
  const { flags, positionals } = parseArgs(ctx.argv, {
    flags: { count: 'number', crop: 'string', run: 'string', json: 'boolean' }, alias: { n: 'count' },
  });
  if (positionals.length !== 1) throw new YoinkError('usage: Y sample <image> [-n 8] [--crop x,y,w,h] (Y sample --help)', 2);
  const n = flags.count ?? 8;
  if (!Number.isInteger(n) || n < 1 || n > 32) throw new YoinkError('-n must be a whole number from 1 to 32', 2);
  const crop = parseCrop(flags.crop);
  const file = path.resolve(ctx.cwd, positionals[0]);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) throw new YoinkError(`no image at ${positionals[0]}`, 2);
  let runDir = null;
  try {
    runDir = findRun(flags.run, ctx.cwd);
  } catch (err) {
    if (flags.run) throw err;
  }
  const shown = runDir && !path.relative(runDir, file).startsWith('..') ? rel(runDir, file) : positionals[0];
  const evidence = crop ? `${shown}#crop=${crop.x},${crop.y},${crop.w},${crop.h}` : shown;
  const colors = sampleImage(file, { n, crop });
  const tokens = tokensFragment(colors, evidence);
  emit(ctx, [
    `${shown}${crop ? ` (crop ${crop.x},${crop.y},${crop.w},${crop.h})` : ''}: ${colors.length} colours`,
    '  value      share  role',
    ...colors.map((c) => `  ${c.value}  ${(c.share * 100).toFixed(1).padStart(5)}%  ${c.role_hint}`),
    '',
    'tokens fragment (taste/tokens.json, color group):',
    JSON.stringify(tokens, null, 2),
  ], { image: evidence, crop, colors, tokens });
  return 0;
}
