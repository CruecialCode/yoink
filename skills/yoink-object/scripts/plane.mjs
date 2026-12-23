/** @typedef {[number,number]} Point */
/** @returns {Point} */
const minus = ([a, b], [x, y]) => [a - x, b - y];
/** @returns {Point} */
const scale = ([x, y], k) => [x * k, y * k];
const cross = ([a, b], [x, y]) => a * y - b * x;
const length = (v) => Math.hypot(...v);
const distance = (a, b) => length(minus(a, b));
const positive = (x) => Number.isFinite(x) && x > 0 && x <= 100000;
const pair = (p) => Array.isArray(p) && p.length === 2;
const point = (p) => pair(p) && p.every((v) => Number.isFinite(v) && Math.abs(v) < 1e7);
const around = (points, fn) => points.map((p, i) => fn(p, points[(i + 1) % points.length], i));
const round = (v) => +v.toFixed(3);
const roundPoint = (p) => p.map(round);

// Solve a*u + b*v = p in a basis of two image-plane vectors.
function solve(a, b, p) {
  const det = cross(a, b);
  if (!det || Math.abs(det) < 1e-6 * length(a) * length(b))
    throw new Error('The plane is too close to edge-on.');
  return [cross(p, b) / det, cross(a, p) / det];
}

// Map the unit square to a quadrilateral, then solve the inverse at each pixel.
// Coordinates are clockwise in image space, where positive y points down.
export function rectify(corners, mm) {
  if (
    !pair(mm) ||
    !mm.every(positive) ||
    !Array.isArray(corners) ||
    corners.length !== 4 ||
    !corners.every(point)
  )
    throw new Error('Give [width,height] in millimeters and four measured corners.');
  const sides = around(corners, (p, q) => minus(q, p));
  if (around(sides, (a, b) => length(a) < 4 || cross(a, b) <= 0.001 * length(a) * length(b)).some(Boolean))
    throw new Error('Use a clear convex rectangle. Trace the four corners clockwise from top left.');
  const [origin, right, far, left] = corners;
  const [g, h] = solve(minus(right, far), minus(left, far), minus(minus(origin, right), minus(left, far)));
  const a = minus(scale(right, 1 + g), origin);
  const b = minus(scale(left, 1 + h), origin);
  return (p) => {
    if (!point(p)) throw new Error('Use numeric image points in [x,y] pairs.');
    const [u, v] = solve(minus(a, scale(p, g)), minus(b, scale(p, h)), minus(p, origin));
    return [u * mm[0], v * mm[1]];
  };
}

function checkPolygon(points) {
  for (const [i, a] of points.entries()) {
    const b = points[(i + 1) % points.length];
    if (distance(a, b) < 0.01) throw new Error('Use distinct outline points, without repeating the first.');
    for (let j = i + 2; j < points.length; j++) {
      if (i === 0 && j === points.length - 1) continue;
      const c = points[j],
        d = points[(j + 1) % points.length];
      // Two segments are disjoint if a bounding axis or a supporting line separates them.
      if (
        [0, 1].some(
          (k) => Math.max(a[k], b[k]) < Math.min(c[k], d[k]) || Math.max(c[k], d[k]) < Math.min(a[k], b[k])
        )
      )
        continue;
      const side = (x, y, z) => cross(minus(y, x), minus(z, x));
      if (side(a, b, c) * side(a, b, d) <= 0 && side(c, d, a) * side(c, d, b) <= 0)
        throw new Error('The cut path crosses or touches itself.');
    }
  }
}

// Sensitivity, not an error bound. Move just one picked coordinate by one pixel.
function sensitivity(corners, mm, outline, edges) {
  let worst = 0;
  for (const axis of [0, 1])
    for (const step of [-1, 1]) {
      const move = (p) => p.map((v, i) => (i === axis ? v + step : v));
      const base = rectify(corners, mm);
      const cameras = corners.map((p, i) => rectify(corners.with(i, move(p)), mm));
      around(outline, (a, b, i) => {
        const measure = (p, q) => {
          worst = Math.max(worst, Math.abs(distance(p, q) - edges[i]));
        };
        for (const camera of cameras) measure(camera(a), camera(b));
        measure(base(move(a)), base(b));
        measure(base(a), base(move(b)));
      });
    }
  return round(worst);
}

export function pattern({ corners, mm, outline, folds = [], checks = [] }) {
  const project = rectify(corners, mm);
  const onSheet = (p) => {
    const xy = project(p);
    if (xy.some((v, i) => !Number.isFinite(v) || v < -0.00001 || v > mm[i] + 0.00001))
      throw new Error('Keep all points on the measured rectangle.');
    return xy;
  };
  if (
    !Array.isArray(outline) ||
    outline.length < 3 ||
    outline.length > 512 ||
    !Array.isArray(checks) ||
    !Array.isArray(folds) ||
    !folds.every(pair)
  )
    throw new Error('Trace 3–512 cut points and use two points per fold.');
  const cut = outline.map(onSheet);
  checkPolygon(cut);
  const area = Math.abs(around(cut, cross).reduce((sum, n) => sum + n, 0)) / 2;
  if (area < 0.01) throw new Error('The cut path has no measurable area.');
  const evidence = checks.map(({ points, mm: expected, tolerance }) => {
    if (
      !pair(points) ||
      !points.every(point) ||
      !positive(expected) ||
      !positive(tolerance) ||
      points.every((p) => corners.some((c) => distance(p, c) < 1)) ||
      distance(...points) < 1
    )
      throw new Error('Check a separate known span using two points, its mm and a positive tolerance in mm.');
    const measured = distance(...points.map(onSheet));
    const error = Math.abs(measured - expected);
    return {
      expectedMm: expected,
      measuredMm: round(measured),
      errorMm: round(error),
      toleranceMm: tolerance,
      pass: error <= tolerance
    };
  });
  const edges = around(cut, distance);
  return {
    scale: evidence.some((e) => !e.pass) ? 'failed' : evidence.length ? 'checked' : 'unchecked',
    checks: evidence,
    outline: cut.map(roundPoint),
    folds: folds.map((line) => line.map((p) => roundPoint(onSheet(p)))),
    areaMm2: round(area),
    edgesMm: edges.map(round),
    maxEdgeChangeMmForOnePixel: sensitivity(corners, mm, outline, edges)
  };
}
