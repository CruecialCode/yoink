export const DEFAULT_CHANNEL = 16;
const CELL = 16;
const GUTTER = 16;
const MAX_REGIONS = 10;

export const round = (v, places) => {
  const f = 10 ** places;
  return Math.round(v * f) / f;
};

// ---- pixels ------------------------------------------------------------------------------

// The union canvas holds both images from the top-left; area only one side covers differs.
export function comparePixels(a, b, { channel = DEFAULT_CHANNEL } = {}) {
  const W = Math.max(a.width, b.width);
  const H = Math.max(a.height, b.height);
  const dimensionsEqual = a.width === b.width && a.height === b.height;
  const diffData = new Uint8Array(W * H * 4);
  const cols = Math.ceil(W / CELL);
  const rows = Math.ceil(H / CELL);
  const cellCount = new Uint32Array(cols * rows);
  const cellBox = new Int32Array(cols * rows * 4).fill(-1);
  let differing = 0;
  const ad = a.data;
  const bd = b.data;

  for (let y = 0; y < H; y++) {
    const inA = y < a.height;
    const inB = y < b.height;
    const cy = (y / CELL) | 0;
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      const hasA = inA && x < a.width;
      const hasB = inB && x < b.width;
      let diff = !(hasA && hasB);
      let bi = 0;
      if (hasB) bi = (y * b.width + x) * 4;
      if (!diff) {
        const ai = (y * a.width + x) * 4;
        diff = Math.abs(ad[ai] - bd[bi]) > channel || Math.abs(ad[ai + 1] - bd[bi + 1]) > channel
          || Math.abs(ad[ai + 2] - bd[bi + 2]) > channel || Math.abs(ad[ai + 3] - bd[bi + 3]) > channel;
      }
      if (diff) {
        differing++;
        diffData[o] = 255;
        diffData[o + 1] = 0;
        diffData[o + 2] = 255;
        diffData[o + 3] = 255;
        const c = cy * cols + ((x / CELL) | 0);
        const k = c * 4;
        if (cellCount[c]++ === 0) {
          cellBox[k] = x;
          cellBox[k + 1] = y;
          cellBox[k + 2] = x;
          cellBox[k + 3] = y;
        } else {
          if (x < cellBox[k]) cellBox[k] = x;
          if (x > cellBox[k + 2]) cellBox[k + 2] = x;
          cellBox[k + 3] = y;
        }
      } else {
        // The clone in greyscale at half contrast, composited over white, so magenta stands out.
        const alpha = bd[bi + 3] / 255;
        const lum = 0.299 * bd[bi] + 0.587 * bd[bi + 1] + 0.114 * bd[bi + 2];
        const g = 64 + (lum * alpha + 255 * (1 - alpha)) / 2;
        diffData[o] = g;
        diffData[o + 1] = g;
        diffData[o + 2] = g;
        diffData[o + 3] = 255;
      }
    }
  }
  const total = W * H;
  const diffPct = total ? round((100 * differing) / total, 2) : 0;
  return {
    width: W,
    height: H,
    dimensionsEqual,
    differing,
    diffPct,
    regions: mergeCells(cols, rows, cellCount, cellBox),
    diff: { width: W, height: H, data: diffData },
  };
}

// Cells that touch, diagonals included, become one region boxed tightly around its pixels.
function mergeCells(cols, rows, count, box) {
  const seen = new Uint8Array(cols * rows);
  const regions = [];
  for (let start = 0; start < count.length; start++) {
    if (!count[start] || seen[start]) continue;
    const stack = [start];
    seen[start] = 1;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -1;
    let y1 = -1;
    let pixels = 0;
    while (stack.length) {
      const c = stack.pop();
      const k = c * 4;
      pixels += count[c];
      x0 = Math.min(x0, box[k]);
      y0 = Math.min(y0, box[k + 1]);
      x1 = Math.max(x1, box[k + 2]);
      y1 = Math.max(y1, box[k + 3]);
      const cx = c % cols;
      const cy = (c / cols) | 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
          const n = ny * cols + nx;
          if (count[n] && !seen[n]) {
            seen[n] = 1;
            stack.push(n);
          }
        }
      }
    }
    regions.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, pixels });
  }
  regions.sort((p, q) => q.pixels - p.pixels || q.w * q.h - p.w * p.h || p.y - q.y || p.x - q.x);
  return regions.slice(0, MAX_REGIONS);
}

export function sideBySideSize(a, b, diff) {
  return {
    width: GUTTER * 4 + a.width + b.width + diff.width,
    height: GUTTER * 2 + Math.max(a.height, b.height, diff.height),
  };
}

// Source, clone and diff in a row, with 16px gutters around and between them on #808080.
export function sideBySide(a, b, diff) {
  const { width, height } = sideBySideSize(a, b, diff);
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 128;
    data[i + 1] = 128;
    data[i + 2] = 128;
    data[i + 3] = 255;
  }
  let left = GUTTER;
  for (const img of [a, b, diff]) {
    for (let y = 0; y < img.height; y++) {
      let o = ((GUTTER + y) * width + left) * 4;
      let s = y * img.width * 4;
      for (let x = 0; x < img.width; x++, o += 4, s += 4) {
        const al = img.data[s + 3];
        if (al === 255) {
          data[o] = img.data[s];
          data[o + 1] = img.data[s + 1];
          data[o + 2] = img.data[s + 2];
        } else {
          const f = al / 255;
          data[o] = img.data[s] * f + 128 * (1 - f);
          data[o + 1] = img.data[s + 1] * f + 128 * (1 - f);
          data[o + 2] = img.data[s + 2] * f + 128 * (1 - f);
        }
      }
    }
    left += img.width + GUTTER;
  }
  return { width, height, data };
}
