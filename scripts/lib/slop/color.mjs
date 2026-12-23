// Colour maths for the named tests: one parser, HSL, relative luminance and contrast.

const NAMED = {
  black: [0, 0, 0], white: [255, 255, 255], transparent: [0, 0, 0, 0],
  red: [255, 0, 0], green: [0, 128, 0], blue: [0, 0, 255], gray: [128, 128, 128], grey: [128, 128, 128],
};

function channel(v) {
  const s = String(v).trim();
  if (s.endsWith('%')) return Math.round((parseFloat(s) / 100) * 255);
  return Math.round(parseFloat(s));
}

function alphaOf(v) {
  if (v === undefined) return 1;
  const s = String(v).trim();
  return s.endsWith('%') ? parseFloat(s) / 100 : parseFloat(s);
}

// -> {r, g, b, a} or null. Accepts #rgb, #rgba, #rrggbb, #rrggbbaa, rgb()/rgba() in comma or
// space syntax, and a few names. Anything else (oklch, var()) is null: the digest stores hex.
export function parseColor(text) {
  if (text === null || text === undefined) return null;
  const s = String(text).trim().toLowerCase();
  if (NAMED[s]) {
    const [r, g, b, a = 1] = NAMED[s];
    return { r, g, b, a };
  }
  let m = s.match(/^#([0-9a-f]{3,8})$/);
  if (m) {
    const h = m[1];
    if (h.length === 3 || h.length === 4) {
      const [r, g, b] = [0, 1, 2].map((i) => parseInt(h[i] + h[i], 16));
      const a = h.length === 4 ? parseInt(h[3] + h[3], 16) / 255 : 1;
      return { r, g, b, a };
    }
    if (h.length === 6 || h.length === 8) {
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
      const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
      return { r, g, b, a };
    }
    return null;
  }
  m = s.match(/^rgba?\(\s*([^)]*)\)$/);
  if (m) {
    const parts = m[1].includes(',')
      ? m[1].split(',').map((p) => p.trim())
      : m[1].replace(/\s*\/\s*/, ' / ').split(/\s+/).filter((p) => p !== '/');
    if (parts.length < 3) return null;
    const [r, g, b] = parts.slice(0, 3).map(channel);
    if (![r, g, b].every(Number.isFinite)) return null;
    const a = alphaOf(parts[3]);
    return { r, g, b, a: Number.isFinite(a) ? a : 1 };
  }
  return null;
}

// Every colour written inside a CSS value, such as a gradient or a shadow.
export function colorsIn(text) {
  const out = [];
  const re = /#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi;
  for (const m of String(text ?? '').matchAll(re)) {
    const c = parseColor(m[0]);
    if (c) out.push({ text: m[0], ...c });
  }
  return out;
}

// -> {h: 0..360, s: 0..1, l: 0..1}
export function toHsl({ r, g, b }) {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h;
  if (max === R) h = ((G - B) / d) % 6;
  else if (max === G) h = (B - R) / d + 2;
  else h = (R - G) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return { h, s: Math.min(1, s), l };
}

// A range may wrap past 360 (from 340 to 20).
export function hueIn(h, from, to) {
  return from <= to ? h >= from && h <= to : h >= from || h <= to;
}

export function luminance({ r, g, b }) {
  const lin = (v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

// A colour that reads as a hue rather than a tint, a shade or a grey. Very light and very dark
// values have high HSL saturation without looking coloured, so they are left out.
export function isSaturated(c, minSat) {
  if (!c || c.a < 0.5) return false;
  const { s, l } = toHsl(c);
  return s >= minSat && l >= 0.12 && l <= 0.88;
}
