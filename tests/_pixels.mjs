// Shared builders for the pixels track's tests: images in memory, hand-made PNGs of any colour
// type, synthetic traces and frame folders.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { crc32, encodePng } from '../scripts/lib/png.mjs';
import { bezierAt } from '../scripts/lib/easing.mjs';

export function solid(width, height, rgba = [255, 255, 255, 255]) {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set(rgba, i);
  return { width, height, data };
}

export function fillRect(img, x, y, w, h, rgba) {
  for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) img.data.set(rgba, (r * img.width + c) * 4);
  return img;
}

export function writePng(file, img) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, encodePng(img));
  return file;
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  Buffer.from(data).copy(out, 8);
  out.writeUInt32BE(crc32(out, 4, 8 + data.length), 8 + data.length);
  return out;
}

const paeth = (a, b, c) => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

// A PNG written independently of encodePng: rows are raw scanline bytes, filtered with
// filters(y) (0 by default) and deflated with zlib directly.
export function handPng({ width, height, colorType, depth, rows, plte, trns, filters = () => 0, interlace = 0 }) {
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  const bpp = Math.max(1, (channels * depth) >> 3);
  const stride = Math.ceil((width * channels * depth) / 8);
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    const f = filters(y);
    const cur = rows[y];
    const prev = y > 0 ? rows[y - 1] : new Uint8Array(stride);
    raw[y * (stride + 1)] = f;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      const pred = [0, a, b, (a + b) >> 1, paeth(a, b, c)][f];
      raw[y * (stride + 1) + 1 + i] = (cur[i] - pred) & 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = depth;
  ihdr[9] = colorType;
  ihdr[12] = interlace;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    ...(plte ? [chunk('PLTE', Buffer.from(plte))] : []),
    ...(trns ? [chunk('tRNS', Buffer.from(trns))] : []),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export function pixel(img, x, y) {
  const o = (y * img.width + x) * 4;
  return Array.from(img.data.slice(o, o + 4));
}

// A trace as Y drive writes it: transform translateY from `from` to 0, sampled every frame.
export function makeTrace({ name = 'toast-enter', duration = 400, bezier = [0.25, 0.1, 0.25, 1], easing = 'ease', from = 60,
  step = 1000 / 60, declared = true, lead = 50, tail = 50 } = {}) {
  const samples = [];
  for (let t = -lead; t <= duration + tail + 1e-9; t += step) {
    const tt = Math.round(t * 1000) / 1000;
    const p = tt <= 0 ? 0 : tt >= duration ? 1 : bezierAt(...bezier, tt / duration);
    const y = from * (1 - p);
    samples.push({ t: tt, values: { opacity: String(Math.min(1, 0.5 + p / 2)), transform: `matrix(1, 0, 0, 1, 0, ${y})` } });
  }
  const trace = {
    how: 'trace', name, viewport: 'desktop', selector: '[data-toast]',
    declared: declared ? [{ property: 'transform', type: 'CSSTransition', duration_ms: duration, delay_ms: 0, easing }] : [],
    samples, start_ms: 0, end_ms: duration, duration_ms: duration, easing: declared ? easing : null,
  };
  return trace;
}

// A square moving across a white frame: still for `lead` frames, moving for `moving` frames, then
// still to the end. Returns the folder.
export function makeFrames(dir, { total = 40, lead = 10, moving = 20, fps = 60, width = 120, height = 40, size = 16, travel = 80 } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const list = [];
  for (let i = 0; i < total; i++) {
    const k = Math.min(Math.max(i - lead, 0), moving);
    const x = Math.round((travel * k) / moving);
    const img = fillRect(solid(width, height), x, 12, size, size, [0, 0, 0, 255]);
    const file = `${String(i + 1).padStart(4, '0')}.png`;
    writePng(path.join(dir, file), img);
    list.push({ file, t_ms: Math.round(((i * 1000) / fps) * 1000) / 1000 });
  }
  fs.writeFileSync(path.join(dir, 'frames.json'), JSON.stringify(list, null, 2) + '\n');
  return dir;
}

export function writeJsonFile(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
  return file;
}
