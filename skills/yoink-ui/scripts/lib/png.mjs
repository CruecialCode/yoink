import zlib from 'node:zlib';
import { YoinkError } from './errors.mjs';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// zlib.crc32 only exists from Node 20.15 and 22.2; the table keeps Node 18 working.
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(buf, start = 0, end = buf.length) {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const DEPTHS = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };

function checkSignature(buf) {
  if (!Buffer.isBuffer(buf)) buf = Buffer.from(buf);
  if (buf.length < 8 || !buf.subarray(0, 8).equals(SIGNATURE)) throw new YoinkError('not a PNG file (bad signature)');
  return buf;
}

export function pngSize(buffer) {
  const buf = checkSignature(buffer);
  if (buf.length < 24 || buf.toString('latin1', 12, 16) !== 'IHDR') throw new YoinkError('PNG has no IHDR chunk');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function readChunks(buf) {
  const chunks = [];
  let pos = 8;
  while (pos < buf.length) {
    if (pos + 12 > buf.length) throw new YoinkError('PNG is truncated');
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    const end = pos + 8 + len;
    if (end + 4 > buf.length) throw new YoinkError(`PNG chunk ${type} is truncated`);
    if (crc32(buf, pos + 4, end) !== buf.readUInt32BE(end)) throw new YoinkError(`PNG chunk ${type} has a bad CRC`);
    chunks.push({ type, data: buf.subarray(pos + 8, end) });
    pos = end + 4;
    if (type === 'IEND') break;
  }
  return chunks;
}

// One loop per filter type: a switch inside the byte loop costs several times more on big shots.
function unfilter(raw, height, stride, bpp) {
  const out = new Uint8Array(height * stride);
  let src = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[src++];
    const row = y * stride;
    const prev = row - stride;
    const first = y === 0;
    if (filter === 0) {
      out.set(raw.subarray(src, src + stride), row);
    } else if (filter === 1) {
      for (let i = 0; i < bpp; i++) out[row + i] = raw[src + i];
      for (let i = bpp; i < stride; i++) out[row + i] = raw[src + i] + out[row + i - bpp];
    } else if (filter === 2) {
      if (first) out.set(raw.subarray(src, src + stride), row);
      else for (let i = 0; i < stride; i++) out[row + i] = raw[src + i] + out[prev + i];
    } else if (filter === 3) {
      for (let i = 0; i < bpp; i++) out[row + i] = raw[src + i] + ((first ? 0 : out[prev + i]) >> 1);
      for (let i = bpp; i < stride; i++) out[row + i] = raw[src + i] + ((out[row + i - bpp] + (first ? 0 : out[prev + i])) >> 1);
    } else if (filter === 4) {
      for (let i = 0; i < bpp; i++) out[row + i] = raw[src + i] + (first ? 0 : out[prev + i]);
      for (let i = bpp; i < stride; i++) {
        const a = out[row + i - bpp];
        const b = first ? 0 : out[prev + i];
        const c = first ? 0 : out[prev + i - bpp];
        const p = a + b - c;
        const pa = p > a ? p - a : a - p;
        const pb = p > b ? p - b : b - p;
        const pc = p > c ? p - c : c - p;
        out[row + i] = raw[src + i] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
      }
    } else {
      throw new YoinkError(`PNG row ${y} has unknown filter ${filter}`);
    }
    src += stride;
  }
  return out;
}

// Reads the sample at index n of a row in the given bit depth, scaled to 0..255 for grey
// (palette indices are returned raw).
function sampleReader(depth, scale) {
  if (depth === 8) return (row, base, n) => row[base + n];
  if (depth === 16) return (row, base, n) => row[base + n * 2];
  const perByte = 8 / depth;
  const mask = (1 << depth) - 1;
  const mul = scale ? 255 / mask : 1;
  return (row, base, n) => {
    const byte = row[base + Math.floor(n / perByte)];
    const shift = 8 - depth * ((n % perByte) + 1);
    return ((byte >> shift) & mask) * mul;
  };
}

export function decodePng(buffer) {
  const buf = checkSignature(buffer);
  const chunks = readChunks(buf);
  if (!chunks.length || chunks[0].type !== 'IHDR') throw new YoinkError('PNG has no IHDR chunk');
  const h = chunks[0].data;
  const width = h.readUInt32BE(0);
  const height = h.readUInt32BE(4);
  const depth = h[8];
  const colorType = h[9];
  const interlace = h[12];
  if (!(colorType in CHANNELS)) throw new YoinkError(`PNG colour type ${colorType} is not valid`);
  if (!DEPTHS[colorType].includes(depth)) throw new YoinkError(`PNG bit depth ${depth} is not valid for colour type ${colorType}`);
  if (interlace !== 0) throw new YoinkError('interlaced PNGs are not supported: re-save the image without interlacing');
  if (width === 0 || height === 0) throw new YoinkError('PNG has zero width or height');

  let palette = null;
  let trns = null;
  const idat = [];
  for (const c of chunks) {
    if (c.type === 'PLTE') palette = c.data;
    else if (c.type === 'tRNS') trns = c.data;
    else if (c.type === 'IDAT') idat.push(c.data);
  }
  if (!idat.length) throw new YoinkError('PNG has no image data');
  if (colorType === 3 && !palette) throw new YoinkError('palette PNG has no PLTE chunk');

  const channels = CHANNELS[colorType];
  const bitsPerPixel = channels * depth;
  const stride = Math.ceil((width * bitsPerPixel) / 8);
  const bpp = Math.max(1, bitsPerPixel >> 3);
  let raw;
  try {
    raw = zlib.inflateSync(Buffer.concat(idat), { maxOutputLength: (stride + 1) * height });
  } catch (err) {
    throw new YoinkError(`PNG image data does not inflate: ${err.message}`);
  }
  if (raw.length < height * (stride + 1)) throw new YoinkError('PNG image data is shorter than the image');
  const px = unfilter(raw, height, stride, bpp);

  const data = new Uint8Array(width * height * 4);
  const get = sampleReader(depth, colorType === 0);
  // tRNS for grey and RGB names one colour, in the image's own bit depth, as fully transparent.
  let key = null;
  if (trns && colorType === 0 && trns.length >= 2) key = [trns.readUInt16BE(0)];
  if (trns && colorType === 2 && trns.length >= 6) key = [trns.readUInt16BE(0), trns.readUInt16BE(2), trns.readUInt16BE(4)];
  const rawSample = depth === 16
    ? (row, base, n) => (row[base + n * 2] << 8) | row[base + n * 2 + 1]
    : sampleReader(depth, false);

  if (depth === 8 && colorType === 6) return { width, height, data: px };
  if (depth === 8 && colorType === 2 && !key) {
    for (let i = 0, j = 0; i < data.length; i += 4, j += 3) {
      data[i] = px[j];
      data[i + 1] = px[j + 1];
      data[i + 2] = px[j + 2];
      data[i + 3] = 255;
    }
    return { width, height, data };
  }
  let o = 0;
  for (let y = 0; y < height; y++) {
    const base = y * stride;
    for (let x = 0; x < width; x++) {
      const n = x * channels;
      switch (colorType) {
        case 0: {
          const g = get(px, base, n);
          data[o] = data[o + 1] = data[o + 2] = g;
          data[o + 3] = key && rawSample(px, base, n) === key[0] ? 0 : 255;
          break;
        }
        case 2:
          data[o] = get(px, base, n);
          data[o + 1] = get(px, base, n + 1);
          data[o + 2] = get(px, base, n + 2);
          data[o + 3] = key && rawSample(px, base, n) === key[0] && rawSample(px, base, n + 1) === key[1]
            && rawSample(px, base, n + 2) === key[2] ? 0 : 255;
          break;
        case 3: {
          const i = get(px, base, n);
          if (i * 3 + 2 >= palette.length) throw new YoinkError(`PNG palette index ${i} is out of range`);
          data[o] = palette[i * 3];
          data[o + 1] = palette[i * 3 + 1];
          data[o + 2] = palette[i * 3 + 2];
          data[o + 3] = trns && i < trns.length ? trns[i] : 255;
          break;
        }
        case 4: {
          const g = get(px, base, n);
          data[o] = data[o + 1] = data[o + 2] = g;
          data[o + 3] = get(px, base, n + 1);
          break;
        }
        default:
          data[o] = get(px, base, n);
          data[o + 1] = get(px, base, n + 1);
          data[o + 2] = get(px, base, n + 2);
          data[o + 3] = get(px, base, n + 3);
      }
      o += 4;
    }
  }
  return { width, height, data };
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  data.copy ? data.copy(out, 8) : out.set(data, 8);
  out.writeUInt32BE(crc32(out, 4, 8 + data.length), 8 + data.length);
  return out;
}

// Per-row adaptive filtering: each row takes the filter whose output has the smallest sum of
// absolute signed bytes, the heuristic the PNG specification recommends. All five candidates are
// written in one pass and the winner copied, so no row is filtered twice.
export function encodePng({ width, height, data }) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new YoinkError(`cannot encode a ${width}x${height} image`);
  }
  if (!data || data.length !== width * height * 4) throw new YoinkError('image data is not width * height * 4 bytes');
  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  const f1 = new Uint8Array(stride);
  const f2 = new Uint8Array(stride);
  const f3 = new Uint8Array(stride);
  const f4 = new Uint8Array(stride);
  const zero = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const row = y * stride;
    const cur = data.subarray(row, row + stride);
    const up = y > 0 ? data.subarray(row - stride, row) : zero;
    let s0 = 0;
    let s1 = 0;
    let s2 = 0;
    let s3 = 0;
    let s4 = 0;
    for (let i = 0; i < stride; i++) {
      const x = cur[i];
      const b = up[i];
      let a = 0;
      let c = 0;
      if (i >= 4) {
        a = cur[i - 4];
        c = up[i - 4];
      }
      const p = a + b - c;
      const pa = p > a ? p - a : a - p;
      const pb = p > b ? p - b : b - p;
      const pc = p > c ? p - c : c - p;
      const v1 = (x - a) & 255;
      const v2 = (x - b) & 255;
      const v3 = (x - ((a + b) >> 1)) & 255;
      const v4 = (x - (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      f1[i] = v1;
      f2[i] = v2;
      f3[i] = v3;
      f4[i] = v4;
      s0 += x < 128 ? x : 256 - x;
      s1 += v1 < 128 ? v1 : 256 - v1;
      s2 += v2 < 128 ? v2 : 256 - v2;
      s3 += v3 < 128 ? v3 : 256 - v3;
      s4 += v4 < 128 ? v4 : 256 - v4;
    }
    let f = 0;
    let best = s0;
    if (s1 < best) { f = 1; best = s1; }
    if (s2 < best) { f = 2; best = s2; }
    if (s3 < best) { f = 3; best = s3; }
    if (s4 < best) f = 4;
    const o = y * (stride + 1);
    raw[o] = f;
    raw.set(f === 0 ? cur : f === 1 ? f1 : f === 2 ? f2 : f === 3 ? f3 : f4, o + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    SIGNATURE,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export function blank(width, height, rgba = [0, 0, 0, 0]) {
  const data = new Uint8Array(width * height * 4);
  if (rgba.some((v) => v !== 0)) {
    for (let i = 0; i < data.length; i += 4) {
      data[i] = rgba[0];
      data[i + 1] = rgba[1];
      data[i + 2] = rgba[2];
      data[i + 3] = rgba[3];
    }
  }
  return { width, height, data };
}

export function crop(image, { x, y, w, h }) {
  const nums = [x, y, w, h];
  if (nums.some((n) => !Number.isInteger(n)) || x < 0 || y < 0 || w <= 0 || h <= 0) {
    throw new YoinkError(`crop ${nums.join(',')} must be whole numbers x,y >= 0 and w,h > 0`);
  }
  if (x + w > image.width || y + h > image.height) {
    throw new YoinkError(`crop ${nums.join(',')} falls outside the ${image.width}x${image.height} image`);
  }
  const data = new Uint8Array(w * h * 4);
  for (let r = 0; r < h; r++) {
    const from = ((y + r) * image.width + x) * 4;
    data.set(image.data.subarray(from, from + w * 4), r * w * 4);
  }
  return { width: w, height: h, data };
}
