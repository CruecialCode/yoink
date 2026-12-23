// x is the open portion of the track. Signed speed is positive towards open.
function release(width, x, velocity) {
  if (![width, x, velocity].every(Number.isFinite) || width <= 0 || x < 0 || x > width)
    throw new RangeError('Supply a positive width, a position on the track and signed px/s.');
  const projected = (x * 1000 + velocity * 120) / 1000;
  return { width, x, velocity, projected, open: projected >= width / 2 };
}

// Gesture sampling is a design choice. The source supplies instantaneous velocities.
function signedSpeed(samples) {
  const last = samples.at(-1);
  const first = samples.find((p) => last.t - p.t <= 70);
  const dt = last.t - first.t;
  if (dt < 1) return 0;
  return ((last.x - first.x) * 1000) / dt;
}
if (typeof module !== 'undefined') module.exports = { release, signedSpeed };
