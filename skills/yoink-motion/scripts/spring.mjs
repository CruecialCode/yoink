// Solve x'' + 2*zeta*omega*x' + omega^2*(x-target) = 0.
// Time in seconds. Velocity uses the same distance unit as x, per second.
function basis(omega, zeta, t) {
  const decay = omega * zeta;
  if (Math.abs(1 - zeta) < 1e-9) {
    const f = Math.exp(-omega * t);
    return [f, t * f];
  }
  if (zeta < 1) {
    const w = omega * Math.sqrt(1 - zeta * zeta);
    const f = Math.exp(-decay * t);
    return [f * Math.cos(w * t), (f * Math.sin(w * t)) / w];
  }
  // Difference of exponentials stays finite even for long pauses.
  const w = omega * Math.sqrt(zeta * zeta - 1);
  const a = Math.exp((-decay + w) * t),
    b = Math.exp((-decay - w) * t);
  return [(a + b) / 2, (a - b) / (2 * w)];
}

export function at({ response, dampingRatio }, { x, target, velocity = 0 }, seconds) {
  const omega = (2 * Math.PI) / response;
  const [c, s] = basis(omega, dampingRatio, seconds);
  const d = omega * dampingRatio * s;
  return {
    x: target + (x - target) * (c + d) + velocity * s,
    velocity: -(x - target) * omega * omega * s + velocity * (c - d)
  };
}

export function compare(spring, { target, samples, velocity }) {
  const begin = samples[0];
  let maxError = 0,
    worstAt = begin.ms,
    sum = 0;
  for (const { ms, x } of samples) {
    const actual = at(spring, { x: begin.x, target, velocity }, (ms - begin.ms) / 1000);
    const error = Math.abs(x - actual.x);
    sum += error ** 2;
    if (error > maxError) {
      maxError = error;
      worstAt = ms;
    }
  }
  return { maxError, worstAt, rms: Math.sqrt(sum / samples.length) };
}

// Search the two observable ratios. A heavier object and an equally
// stronger spring can yield the same path. Mass alone cannot be recovered.
export function fitSpring(trace) {
  const { samples, target, velocity } = trace;
  if (
    !Number.isFinite(target) ||
    (velocity !== undefined && !Number.isFinite(velocity)) ||
    !Array.isArray(samples) ||
    samples.length < 9 ||
    samples.length > 2400 ||
    samples.some(
      (p, i) => !Number.isFinite(p?.ms) || !Number.isFinite(p.x) || (i && p.ms <= samples[i - 1].ms)
    )
  ) {
    throw new Error('Use a target and 9–2400 ordered {ms, x} samples. Include velocity when known.');
  }
  const start = samples[0],
    offset = start.x - target;
  const values = samples.map((p) => p.x);
  const range = Math.max(...values) - Math.min(...values);
  if (!range || !Number.isFinite(range)) throw new Error('This trace has no measurable excursion.');
  const times = samples.map((p) => (p.ms - start.ms) / 1000);
  let best = { response: 0, dampingRatio: 0, velocity: 0, error: Infinity };
  function tryFit(response, dampingRatio) {
    if (response < 0.05 || response > 4 || dampingRatio < 0.02 || dampingRatio > 4) return;
    const w = (2 * Math.PI) / response;
    let error = 0,
      product = 0,
      energy = 0;
    for (let i = 1; i < samples.length; i++) {
      const [c, s] = basis(w, dampingRatio, times[i]);
      const diff = values[i] - target - offset * (c + w * dampingRatio * s);
      // For fixed coefficients the unknown release speed is a linear fit.
      if (velocity === undefined) {
        error += diff * diff;
        product += diff * s;
        energy += s * s;
      } else {
        error += (diff - velocity * s) ** 2;
      }
    }
    if (velocity === undefined && energy === 0) return;
    const speed = velocity ?? product / energy;
    if (velocity === undefined) error -= speed * product;
    if (!Number.isFinite(error) || error >= best.error) return;
    best = { response, dampingRatio, velocity: speed, error };
  }
  for (let r = 0.05; r <= 4; r *= 1.095) {
    for (let d = 0.02; d < 4; d *= 1.145) tryFit(r, d);
  }
  if (!Number.isFinite(best.error)) throw new Error('Check time and distance units.');
  for (let step = 0.1, n = 0; step > 1e-7 && n < 180; n++) {
    const last = best;
    for (const i of [-1, 0, 1])
      for (const j of [-1, 0, 1]) {
        tryFit(last.response * (1 + i * step), last.dampingRatio * (1 + j * step));
      }
    if (last === best) step /= 2;
  }
  const spring = { response: best.response, dampingRatio: best.dampingRatio };
  const fit = compare(spring, { target, samples, velocity: best.velocity });
  return { spring, velocity: best.velocity, ...fit, relativeRms: fit.rms / range };
}
