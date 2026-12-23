import fs from 'node:fs';
import { parsePieces, checkCanvas } from './canvas.mjs';
import path from 'node:path';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { readJson, writeBytes } from '../lib/fsx.mjs';
import { findRun, loadTarget, paths, rel } from '../lib/run.mjs';
import { emit, note } from '../lib/out.mjs';
import { decodePng, encodePng } from '../lib/png.mjs';
import { findChrome } from '../lib/cdp.mjs';
import { scaleBox } from './sample.mjs';

export const usage = `Y sheet [--out taste/contact-sheet.png] [--run D] [--json]
Composes one PNG, 2,400 px wide on the source's ground colour, so a reader sees the product at a
glance: the first desktop slice (1,400 wide) with the first phone screen beside it; below, the
palette, fonts, type-scale and signature pieces of the canvas (shot first with Chrome when
taste/canvas/shots/ lacks them); below that, the first six hover pairs, rest and hover. Images
and flat colour only, no text. What is missing is left out and listed. The same inputs give the
same bytes.`;

const WIDTH = 2400;
const MARGIN = 48;
const GUTTER = 24;
const INNER = WIDTH - 2 * MARGIN;
const DESKTOP_W = 1400;
const PIECE_MAX_H = 900;
const TILE_H = 160;
const HOVER_PAIRS = 6;

function parseHex(v) {
  const m = String(v || '').trim().toLowerCase().match(/^#([0-9a-f]{6})$|^#([0-9a-f]{3})$/);
  if (!m) return null;
  const h = m[1] || [...m[2]].map((c) => c + c).join('');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

// The measured ground first (the first screen's most common pixel colour), then the token.
export function groundColor(digest, tokens) {
  const shares = digest?.color?.ground_shares;
  const fromDigest = Array.isArray(shares) && shares.length ? parseHex(shares[0].value) : null;
  const t = tokens?.color?.ground;
  const fromToken = parseHex(t && typeof t === 'object' ? t.value : t);
  return fromDigest || fromToken || [255, 255, 255];
}

function canvasOf(width, height, rgb) {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = rgb[0]; data[i + 1] = rgb[1]; data[i + 2] = rgb[2]; data[i + 3] = 255;
  }
  return { width, height, data };
}

// Draws img at (x, y), alpha over what is there.
function draw(dst, img, x, y) {
  for (let r = 0; r < img.height; r++) {
    const ty = y + r;
    if (ty < 0 || ty >= dst.height) continue;
    for (let c = 0; c < img.width; c++) {
      const tx = x + c;
      if (tx < 0 || tx >= dst.width) continue;
      const s = (r * img.width + c) * 4;
      const d = (ty * dst.width + tx) * 4;
      const a = img.data[s + 3] / 255;
      if (a >= 1) {
        dst.data[d] = img.data[s]; dst.data[d + 1] = img.data[s + 1]; dst.data[d + 2] = img.data[s + 2];
      } else if (a > 0) {
        for (let k = 0; k < 3; k++) dst.data[d + k] = Math.round(img.data[s + k] * a + dst.data[d + k] * (1 - a));
      }
    }
  }
}

const fitWidth = (img, w) => scaleBox(img, w, (img.height * w) / img.width);
const fitHeight = (img, h) => scaleBox(img, (img.width * h) / img.height, h);

// Rows of images laid left to right at one height, wrapping at the inner width.
function flow(items, height) {
  const rows = [];
  let row = [];
  let x = 0;
  for (const item of items) {
    let img = fitHeight(item, height);
    if (img.width > INNER) img = fitWidth(img, INNER);
    if (row.length && x + GUTTER + img.width > INNER) {
      rows.push(row);
      row = [];
      x = 0;
    }
    const at = row.length ? x + GUTTER : 0;
    row.push({ img, x: at });
    x = at + img.width;
  }
  if (row.length) rows.push(row);
  return rows;
}

// A rest and hover tile side by side, one gutter apart, so a row never splits a pair.
function pairImage([rest, hover], ground) {
  const a = fitHeight(rest, TILE_H);
  const b = fitHeight(hover, TILE_H);
  const img = canvasOf(a.width + GUTTER + b.width, TILE_H, ground);
  draw(img, a, 0, 0);
  draw(img, b, a.width + GUTTER, 0);
  return img;
}

function readPng(file) {
  try {
    return decodePng(fs.readFileSync(file));
  } catch {
    return null;
  }
}

// What the sheet is made of, in order, from the run's files. Missing ones are named.
export async function gatherSheet(runDir, { shootCanvas = true } = {}) {
  const target = loadTarget(runDir);
  const P = paths(runDir, target);
  const missing = [];
  const notes = [];
  const used = [];
  const take = (file, what) => {
    const img = fs.existsSync(file) ? readPng(file) : null;
    if (img) used.push(rel(runDir, file));
    else missing.push(`${what} (${rel(runDir, file)})`);
    return img;
  };
  const vps = target.viewports || [];
  const desktopId = String((vps.find((v) => !v.mobile) || { id: 'desktop' }).id);
  const phoneId = String((vps.find((v) => v.mobile) || { id: 'phone' }).id);
  const shots = path.join(P.measure, 'shots');
  const desktop = take(path.join(shots, `${desktopId}-01.png`), 'the first desktop slice');
  const phone = take(path.join(shots, `${phoneId}-01.png`), 'the first phone screen');

  const canvasFile = path.join(P.canvas, 'index.html');
  const shotDir = path.join(P.canvas, 'shots');
  let pieceIds = { palette: 'palette', fonts: 'fonts', 'type-scale': 'type-scale', signature: null };
  if (fs.existsSync(canvasFile)) {
    const pieces = parsePieces(fs.readFileSync(canvasFile, 'utf8'));
    for (const kind of Object.keys(pieceIds)) {
      const p = pieces.find((x) => x.kind === kind);
      pieceIds[kind] = p ? String(p.id).replace(/[^A-Za-z0-9_-]+/g, '-') : null;
    }
    const want = Object.values(pieceIds).filter(Boolean).map((id) => path.join(shotDir, `${id}.png`));
    if (shootCanvas && want.some((f) => !fs.existsSync(f))) {
      if (findChrome()) {
        await checkCanvas(runDir);
        notes.push('shot the canvas pieces with Y canvas check');
      } else {
        notes.push('the canvas pieces have no shots and Chrome is not installed to take them');
      }
    }
  } else {
    pieceIds = { palette: null, fonts: null, 'type-scale': null, signature: null };
    missing.push(`the canvas (${rel(runDir, canvasFile)})`);
  }
  const pieces = [];
  for (const [kind, id] of Object.entries(pieceIds)) {
    if (!id) {
      if (fs.existsSync(canvasFile)) missing.push(`the ${kind} piece (none on the canvas)`);
      continue;
    }
    const img = take(path.join(shotDir, `${id}.png`), `the ${kind} piece`);
    if (img) pieces.push(img);
  }

  const hoverDir = path.join(P.measure, 'hover');
  const index = readJson(path.join(hoverDir, 'index.json'), null);
  const pairs = [];
  if (!index || !Array.isArray(index.controls)) missing.push(`the hover pairs (${rel(runDir, path.join(hoverDir, 'index.json'))})`);
  else {
    for (const [i, c] of index.controls.slice(0, HOVER_PAIRS).entries()) {
      const rest = take(path.join(hoverDir, String(c.files?.rest ?? `${i + 1}.rest.png`)), `hover pair ${i + 1}, rest`);
      const hover = take(path.join(hoverDir, String(c.files?.hover ?? `${i + 1}.hover.png`)), `hover pair ${i + 1}, hover`);
      if (rest && hover) pairs.push([rest, hover]);
    }
    if (!index.controls.length) missing.push('the hover pairs (index.json lists no controls)');
  }
  const digest = readJson(path.join(P.measure, 'digest.json'), null);
  const tokens = readJson(P.tokens, null);
  return { ground: groundColor(digest, tokens), desktop, phone, pieces, pairs, missing, notes, used };
}

export function composeSheet({ ground, desktop, phone, pieces, pairs }) {
  const blocks = [];
  let y = MARGIN;
  if (desktop || phone) {
    const d = desktop ? fitWidth(desktop, DESKTOP_W) : null;
    const rowH = d ? d.height : Math.min(PIECE_MAX_H, phone.height);
    const p = phone ? fitHeight(phone, rowH) : null;
    const pFit = p && p.width > INNER - DESKTOP_W - GUTTER && d ? fitWidth(p, INNER - DESKTOP_W - GUTTER) : p;
    if (d) blocks.push({ img: d, x: MARGIN, y });
    if (pFit) blocks.push({ img: pFit, x: MARGIN + (d ? DESKTOP_W + GUTTER : 0), y });
    y += Math.max(d ? d.height : 0, pFit ? pFit.height : 0) + GUTTER;
  }
  if (pieces.length) {
    // One row at a shared height that fills the width, unless that would be taller than the cap.
    const ratio = pieces.reduce((s, p) => s + p.width / p.height, 0);
    const h = Math.min(PIECE_MAX_H, Math.floor((INNER - GUTTER * (pieces.length - 1)) / ratio + 1e-9));
    for (const row of flow(pieces, h)) {
      for (const b of row) blocks.push({ img: b.img, x: MARGIN + b.x, y });
      y += Math.max(...row.map((b) => b.img.height)) + GUTTER;
    }
  }
  if (pairs.length) {
    for (const row of flow(pairs.map((p) => pairImage(p, ground)), TILE_H)) {
      for (const b of row) blocks.push({ img: b.img, x: MARGIN + b.x, y });
      y += Math.max(...row.map((b) => b.img.height)) + GUTTER;
    }
  }
  const height = Math.max(2 * MARGIN, y - GUTTER + MARGIN);
  const out = canvasOf(WIDTH, height, ground);
  for (const b of blocks) draw(out, b.img, b.x, b.y);
  return out;
}

export default async function run(ctx) {
  const { flags, positionals } = parseArgs(ctx.argv, { flags: { out: 'string', run: 'string', json: 'boolean' } });
  if (positionals.length) throw new YoinkError(`unknown argument "${positionals[0]}" (Y sheet --help)`, 2);
  const runDir = findRun(flags.run, ctx.cwd);
  const P = paths(runDir, loadTarget(runDir));
  const out = flags.out ? path.resolve(runDir, flags.out) : path.join(P.taste, 'contact-sheet.png');
  const parts = await gatherSheet(runDir);
  if (!parts.desktop && !parts.phone && !parts.pieces.length && !parts.pairs.length) {
    throw new YoinkError(`nothing to put on the sheet: ${parts.missing.join('; ')}. Run Y measure and Y canvas init first`, 1);
  }
  const img = composeSheet(parts);
  writeBytes(out, encodePng(img));
  for (const n of parts.notes) note(`yoink: ${n}`);
  for (const m of parts.missing) note(`yoink: left out: ${m}`);
  emit(ctx, [
    `sheet: ${img.width}x${img.height} -> ${rel(runDir, out)}`,
    `  ${parts.desktop ? 1 : 0} desktop, ${parts.phone ? 1 : 0} phone, ${parts.pieces.length} canvas pieces, ${parts.pairs.length} hover pairs`,
    ...(parts.missing.length ? [`  left out: ${parts.missing.join('; ')}`] : []),
  ], {
    out: rel(runDir, out), width: img.width, height: img.height, ground: `#${parts.ground.map((c) => c.toString(16).padStart(2, '0')).join('')}`,
    used: parts.used, missing: parts.missing, notes: parts.notes,
  });
  return 0;
}
