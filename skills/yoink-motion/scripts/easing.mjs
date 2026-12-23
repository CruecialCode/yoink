// Cubic-bezier timing functions as CSS defines them: P0 = (0,0), P3 = (1,1), and the two control
// points given. Progress at a time fraction t means solving x(s) = t for s, then taking y(s).

export const NAMED = {
  linear: [0, 0, 1, 1],
  ease: [0.25, 0.1, 0.25, 1],
  'ease-in': [0.42, 0, 1, 1],
  'ease-out': [0, 0, 0.58, 1],
  'ease-in-out': [0.42, 0, 0.58, 1],
};

const coord = (p1, p2, s) => {
  const u = 1 - s;
  return 3 * u * u * s * p1 + 3 * u * s * s * p2 + s * s * s;
};
const slope = (p1, p2, s) => {
  const u = 1 - s;
  return 3 * u * u * p1 + 6 * u * s * (p2 - p1) + 3 * s * s * (1 - p2);
};

export function bezierAt(x1, y1, x2, y2, t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  if (x1 === y1 && x2 === y2) return t;
  let s = t;
  for (let i = 0; i < 8; i++) {
    const err = coord(x1, x2, s) - t;
    if (Math.abs(err) < 1e-7) return coord(y1, y2, s);
    const d = slope(x1, x2, s);
    if (Math.abs(d) < 1e-6) break;
    s -= err / d;
  }
  // Newton stalls where the x slope is flat (x1 or x2 at 0 or 1); x(s) is monotonic on [0,1]
  // for x1, x2 in [0,1], so bisection always finishes.
  let lo = 0;
  let hi = 1;
  s = t;
  for (let i = 0; i < 60; i++) {
    const x = coord(x1, x2, s);
    if (Math.abs(x - t) < 1e-7) break;
    if (x < t) lo = s;
    else hi = s;
    s = (lo + hi) / 2;
  }
  return coord(y1, y2, s);
}

const curveAt = (b, t) => bezierAt(b[0], b[1], b[2], b[3], t);

export function normalizeEasingText(text) {
  return String(text ?? '').replace(/\s+/g, '').toLowerCase();
}

// -> {kind: 'bezier', bezier, named, text} | {kind: 'other', text} | null for nothing given.
export function parseEasing(input) {
  if (input === null || input === undefined) return null;
  const text = String(input).trim();
  if (!text) return null;
  const key = text.toLowerCase();
  if (NAMED[key]) return { kind: 'bezier', bezier: [...NAMED[key]], named: key, text };
  const m = /^cubic-bezier\(\s*([^,]+),\s*([^,]+),\s*([^,]+),\s*([^,)]+)\)$/i.exec(text);
  if (m) {
    const b = m.slice(1).map(Number);
    if (b.every(Number.isFinite) && b[0] >= 0 && b[0] <= 1 && b[2] >= 0 && b[2] <= 1) {
      const named = Object.keys(NAMED).find((n) => NAMED[n].every((v, i) => Math.abs(v - b[i]) < 1e-9)) || null;
      return { kind: 'bezier', bezier: b, named, text };
    }
  }
  return { kind: 'other', text };
}

export function formatBezier(b) {
  return `cubic-bezier(${b.map((v) => round(v, 3)).join(', ')})`;
}

function round(v, places) {
  const f = 10 ** places;
  const r = Math.round(v * f) / f;
  return Object.is(r, -0) ? 0 : r;
}

function sorted(points) {
  return points
    .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.p))
    .slice()
    .sort((a, b) => a.t - b.t);
}

export function resample(points, n) {
  const pts = sorted(points);
  if (!pts.length || n < 1) return [];
  const out = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : i / (n - 1);
    let p;
    if (t <= pts[0].t) p = pts[0].p;
    else if (t >= pts[pts.length - 1].t) p = pts[pts.length - 1].p;
    else {
      while (j < pts.length - 2 && pts[j + 1].t < t) j++;
      const a = pts[j];
      const b = pts[j + 1];
      p = b.t === a.t ? b.p : a.p + ((b.p - a.p) * (t - a.t)) / (b.t - a.t);
    }
    out.push({ t, p });
  }
  return out;
}

// Accepts point lists or bezier control-point arrays on either side.
export function maxDeviation(a, b) {
  const sample = (x) => (isBezier(x)
    ? Array.from({ length: 21 }, (_, i) => ({ t: i / 20, p: curveAt(x, i / 20) }))
    : resample(x, 21));
  const ra = sample(a);
  const rb = sample(b);
  if (!ra.length || !rb.length) return null;
  let max = 0;
  for (let i = 0; i < 21; i++) max = Math.max(max, Math.abs(ra[i].p - rb[i].p));
  return max;
}

function isBezier(x) {
  return Array.isArray(x) && x.length === 4 && x.every((v) => typeof v === 'number');
}

function rms(b, pts) {
  let sum = 0;
  for (const { t, p } of pts) {
    const d = curveAt(b, t) - p;
    sum += d * d;
  }
  return Math.sqrt(sum / pts.length);
}

const X_GRID = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1];
const Y_GRID = [-0.6, -0.3, 0, 0.2, 0.4, 0.6, 0.8, 1, 1.3, 1.6];
const clampX = (v) => Math.min(1, Math.max(0, v));
const clampY = (v) => Math.min(3, Math.max(-2, v));

// Coordinate refinement: move one control-point coordinate at a time while it helps, halving the
// step when no move does. Starting from several of the best grid cells avoids a local valley.
function refine(start, pts) {
  let best = start.slice();
  let err = rms(best, pts);
  let step = 0.05;
  while (step > 1e-4) {
    let improved = false;
    for (let k = 0; k < 4; k++) {
      for (const dir of [1, -1]) {
        const c = best.slice();
        c[k] = k % 2 === 0 ? clampX(c[k] + dir * step) : clampY(c[k] + dir * step);
        const e = rms(c, pts);
        if (e < err - 1e-12) {
          best = c;
          err = e;
          improved = true;
        }
      }
    }
    if (!improved) step /= 2;
  }
  return { bezier: best, error: err };
}

export function fitBezier(points) {
  let pts = sorted(points);
  if (pts.length < 2) return { bezier: [...NAMED.linear], named: 'linear', error: 0, overshoot: 0 };
  let overshoot = 0;
  for (const { p } of pts) overshoot = Math.max(overshoot, p - 1, -p);
  if (pts.length > 64) pts = resample(pts, 64);

  const coarse = Array.from({ length: 21 }, (_, i) => i / 20);
  const coarsePts = resample(pts, 21);
  // Keep only the four best grid cells: storing every cell costs more in garbage than in maths.
  const top = [];
  const s = new Float64Array(21);
  for (const x1 of X_GRID) {
    for (const x2 of X_GRID) {
      // y values depend only on the parameter s, so solve s once per sample time.
      for (let i = 0; i < 21; i++) s[i] = solveS(x1, x2, coarse[i]);
      for (const y1 of Y_GRID) {
        for (const y2 of Y_GRID) {
          let sum = 0;
          for (let i = 0; i < 21; i++) {
            const d = coord(y1, y2, s[i]) - coarsePts[i].p;
            sum += d * d;
          }
          if (top.length < 4 || sum < top[top.length - 1][0]) {
            top.push([sum, x1, y1, x2, y2]);
            top.sort((a, b) => a[0] - b[0]);
            if (top.length > 4) top.pop();
          }
        }
      }
    }
  }
  // Refine only the three most promising starts among the named curves and the best grid cells.
  const starts = [...Object.values(NAMED), ...top.map((r) => r.slice(1))]
    .map((b) => ({ b, e: rms(b, pts) }))
    .sort((a, b) => a.e - b.e)
    .slice(0, 3);
  let best = null;
  for (const start of starts) {
    const r = refine(start.b, pts);
    if (!best || r.error < best.error) best = r;
    if (best.error < 1e-5) break;
  }

  // Report a named curve when it is within 0.01 RMS of the fitted one, with its own control
  // points and its own error against the samples: "ease" reads better than five decimals.
  let named = null;
  let closest = Infinity;
  for (const [name, b] of Object.entries(NAMED)) {
    let sum = 0;
    for (const t of coarse) {
      const d = curveAt(b, t) - curveAt(best.bezier, t);
      sum += d * d;
    }
    const d = Math.sqrt(sum / coarse.length);
    if (d <= 0.01 && d < closest) {
      named = name;
      closest = d;
    }
  }
  const bezier = named ? [...NAMED[named]] : best.bezier.map((v) => round(v, 3));
  return {
    bezier,
    named,
    error: round(named ? rms(bezier, pts) : best.error, 4),
    overshoot: round(Math.max(0, overshoot), 4),
  };
}

function solveS(x1, x2, t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  let lo = 0;
  let hi = 1;
  let s = t;
  for (let i = 0; i < 40; i++) {
    const x = coord(x1, x2, s);
    if (Math.abs(x - t) < 1e-6) break;
    if (x < t) lo = s;
    else hi = s;
    s = (lo + hi) / 2;
  }
  return s;
}
