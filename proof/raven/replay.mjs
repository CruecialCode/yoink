import assert from 'node:assert/strict';

// Speculative design study. Millimetres, +x toward the bill, +y out to the
// visible side, +z up. The three context volumes are approximations.
const brain = [14, 0, 3],
  radii = [15, 18.2, 13],
  primary = [36.6, 14.3, 0];
/** @type {[string,number[],number,number[]][]} */
const options = [
  ['above', [36.6, 14.3, 12.1], 5.3, [0.38, 0.82, 0.43]],
  ['behind', [24.4, 18.1, 6.2], 4.2, [-0.35, 0.87, 0.39]],
  ['forward', [48.4, 13.5, 4.4], 3.9, [0.86, 0.56, -0.21]],
  ['high temple', [25.9, 20.8, 8.2], 3.7, [-0.38, 0.82, 0.45]]
];
const offset = (p, q) => p.map((x, i) => x - q[i]);
const unit = (p) => p.map((x) => x / Math.hypot(...p));
const dot = (p, q) => p.reduce((sum, x, i) => sum + x * q[i], 0);
const deg = Math.PI / 180;
const round = (n) => Math.round(n * 100) / 100;

function space(center) {
  // The nearest point on the ellipsoid, via its normal. All test centres are outside it.
  const p = offset(center, brain),
    r2 = radii.map((x) => x * x);
  const point = (t) => p.map((x, i) => (x * r2[i]) / (r2[i] + t));
  const shell = (t) => point(t).reduce((sum, x, i) => sum + (x * x) / r2[i], 0);
  let lo = 0,
    hi = 10000;
  assert.ok(shell(lo) >= 1 && shell(hi) < 1);
  for (let i = 0; i < 60; i++) {
    const t = (lo + hi) / 2;
    if (shell(t) > 1) lo = t;
    else hi = t;
  }
  return Math.hypot(...offset(p, point(lo)));
}

function towardSky(pitch, axis) {
  const [x, y, z] = unit([-0.45, 0.65, 0.65]); // rear quarter of the sky
  const a = -pitch * deg,
    cos = Math.cos(a),
    sin = Math.sin(a);
  const relative = [x * cos + z * sin, y, -x * sin + z * cos];
  return Math.acos(dot(unit(axis), relative)) / deg;
}
const trials = options.map(([name, center, r, axis]) => {
  const main = Math.hypot(...offset(primary, center)) - 7.6 - r;
  const braincase = space(center) - r;
  const angles = [0, 18, 32, 45, 60].map((p) => towardSky(p, axis));
  return {
    name,
    mainGapMM: round(main),
    brainGapMM: round(braincase),
    fits: Math.min(main, braincase) > 0,
    skyDegrees: angles.map(round)
  };
});
assert.deepEqual(
  trials.filter((t) => t.fits).map((t) => t.name),
  ['forward', 'high temple']
);
assert.ok(trials[2].skyDegrees.every((a) => a > 90) && trials[3].skyDegrees.every((a) => a < 40));
console.log(JSON.stringify(trials, null, 2));
