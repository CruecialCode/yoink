// One mixer and one piecewise-linear tone curve per output channel.
// All values in the model use encoded display RGB, 0–1. No hidden color conversion.
const clip = (x) => Math.max(0, Math.min(1, x));
const dot = (m, a, b, c) => m[0] * a + m[1] * b + m[2] * c;

function samples(before, after) {
  const { width, height } = before;
  if (
    width !== after.width ||
    height !== after.height ||
    ![width, height].every((n) => Number.isSafeInteger(n) && n > 0) ||
    [before, after].some((im) => im.data.length !== 4 * width * height)
  ) {
    throw new Error('Use two aligned images of exactly the same size.');
  }
  const a = before.data,
    b = after.data,
    fit = [],
    select = [],
    test = [];
  const lo = new Array(6).fill(255),
    hi = new Array(6).fill(0);
  // Reserve whole tiles. Jitter the sample in each stratum to avoid periodic textures.
  const count = Math.min(width * height, 48000),
    stride = (width * height) / count;
  for (let i = 0; i < count; i++) {
    const pixel = Math.floor((i + ((i * 0.61803398875) % 1)) * stride);
    const k = pixel * 4;
    if (a[k + 3] !== 255 || b[k + 3] !== 255) continue;
    const x = Math.floor(((pixel % width) * 16) / width),
      y = Math.floor((Math.floor(pixel / width) * 16) / height);
    const tile = (x * 7 + y * 11 + x * y * 3) % 17;
    const target = tile < 3 ? test : tile < 6 ? select : fit;
    const rgb = [a[k], a[k + 1], a[k + 2], b[k], b[k + 1], b[k + 2]];
    for (let j = 0; j < 6; j++) {
      target.push(rgb[j] / 255);
      if (target !== fit) continue;
      lo[j] = Math.min(lo[j], rgb[j]);
      hi[j] = Math.max(hi[j], rgb[j]);
    }
  }
  if (
    Math.min(fit.length, select.length, test.length) < 6 * 64 ||
    [0, 3].some((k) => [0, 1, 2].every((j) => hi[k + j] - lo[k + j] < 24))
  ) {
    throw new Error(
      'Too little variation. Use a larger, opaque pair with shadows, highlights and several colors.'
    );
  }
  return [fit, select, test].map((v) => Float64Array.from(v));
}

function predict({ mix, offset, curve }, r, g, b) {
  const last = curve.length - 1;
  const x = clip(dot(mix, r, g, b) + offset) * last;
  const i = Math.min(last - 1, Math.floor(x));
  return clip(curve[i] + (curve[i + 1] - curve[i]) * (x - i));
}

function loss(rows, c, model, absolute = false) {
  let error = 0;
  for (let i = 0; i < rows.length; i += 6) {
    const diff = predict(model, rows[i], rows[i + 1], rows[i + 2]) - rows[i + 3 + c];
    error += absolute ? Math.abs(diff) : diff * diff;
  }
  return error / (rows.length / 6);
}

// At a fixed mixer setting each sample lies between two adjacent knots.
// Solve this narrow system directly. A light smoothness penalty bridges empty bins.
function tune(rows, c, direction, steps) {
  const norm = direction.reduce((a, v) => a + Math.abs(v), 0);
  const mix = direction.map((v) => v / norm);
  const offset = -mix.reduce((a, v) => a + Math.min(v, 0), 0);
  const d = new Float64Array(steps + 1),
    edge = new Float64Array(steps),
    y = new Float64Array(steps + 1);
  for (let i = 0; i < rows.length; i += 6) {
    const x = clip(dot(mix, rows[i], rows[i + 1], rows[i + 2]) + offset) * steps;
    const j = Math.min(steps - 1, Math.floor(x)),
      f = x - j,
      value = rows[i + 3 + c];
    d[j] += (1 - f) ** 2;
    d[j + 1] += f * f;
    edge[j] += (1 - f) * f;
    y[j] += (1 - f) * value;
    y[j + 1] += f * value;
  }
  const smooth = steps === 1 ? 1e-8 : 0.12;
  for (let i = 0; i < steps; i++) {
    d[i] += smooth;
    d[i + 1] += smooth;
    edge[i] -= smooth;
    const factor = edge[i] / d[i];
    d[i + 1] -= edge[i] * factor;
    y[i + 1] -= y[i] * factor;
  }
  y[steps] /= d[steps];
  for (let i = steps - 1; i >= 0; i--) y[i] = (y[i] - edge[i] * y[i + 1]) / d[i];
  const model = { mix, offset, curve: [...y] };
  return { model, loss: loss(rows, c, model) };
}

// Start each output from each primary, then follow the best measured improvement.
// Keep the straight line if extra knots save less than a tenth of a code value.
function estimate(fit, select, c) {
  const primary = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1]
  ];
  let chosen = { mix: primary[c], offset: 0, curve: [0, 1] };
  let best = loss(select, c, chosen, true);
  function consider(model) {
    const miss = loss(select, c, model, true);
    if ((best - miss) * 255 > 0.1) {
      chosen = model;
      best = miss;
    }
  }
  for (const steps of [1, 32]) {
    if (best * 255 <= 0.12) break;
    const trials = [...primary, chosen.mix].map((m) => tune(fit, c, m, steps));
    for (const { model } of trials) consider(model);
    if (best * 255 <= 0.12) break;
    let point = trials.sort((a, b) => a.loss - b.loss)[0];
    for (let delta = 0.5; delta > 0.00006; delta /= 2) {
      for (let pass = 0; pass < 5; pass++) {
        const start = point;
        for (let k = 0; k < 3; k++)
          for (const sign of [-1, 1]) {
            const direction = start.model.mix.slice();
            direction[k] += delta * sign;
            const candidate = tune(fit, c, direction, steps);
            if (candidate.loss < point.loss) point = candidate;
          }
        if (start === point) break;
      }
    }
    consider(point.model);
  }
  return chosen;
}

export function color(channels, rgb) {
  const r = rgb[0] / 255,
    g = rgb[1] / 255,
    b = rgb[2] / 255;
  return channels.map((model) => Math.round(255 * predict(model, r, g, b)));
}

export function learn(before, after) {
  const [fit, select, test] = samples(before, after);
  const channels = [0, 1, 2].map((c) => estimate(fit, select, c));
  const errors = [];
  let unchanged = 0;
  for (let i = 0; i < test.length; i += 6)
    for (let j = 0; j < 3; j++) {
      const value = predict(channels[j], test[i], test[i + 1], test[i + 2]);
      errors.push(Math.abs(Math.round(255 * value) - Math.round(255 * test[i + 3 + j])));
      unchanged += Math.abs(test[i + j] - test[i + 3 + j]) * 255;
    }
  errors.sort((a, b) => a - b);
  const report = {
    fit: fit.length / 6,
    select: select.length / 6,
    test: test.length / 6,
    unchanged: unchanged / errors.length,
    mean: errors.reduce((sum, e) => sum + e, 0) / errors.length,
    p95: errors[Math.ceil(0.95 * errors.length) - 1],
    worst: errors.at(-1)
  };
  if (report.mean > 6 || report.p95 > 20 || (report.mean > 2 && report.mean > 0.7 * report.unchanged)) {
    throw new Error('One global look does not explain this pair. Check alignment, masks and local edits.');
  }
  return { channels, report };
}

export const size = 33;
export function table(channels) {
  const values = new Float32Array(size ** 3 * 3);
  let i = 0;
  for (let b = 0; b < size; b++)
    for (let g = 0; g < size; g++)
      for (let r = 0; r < size; r++) {
        for (const model of channels)
          values[i++] = predict(model, r / (size - 1), g / (size - 1), b / (size - 1));
      }
  return values;
}

export function cube(channels) {
  const lines = ['TITLE "Yoink"', 'LUT_3D_SIZE ' + size];
  const values = table(channels);
  for (let i = 0; i < values.length; i += 3) {
    lines.push([values[i], values[i + 1], values[i + 2]].map((x) => x.toFixed(7)).join(' '));
  }
  return lines.join('\n') + '\n';
}
