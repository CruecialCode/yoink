import { addMode } from './play.mjs';
import { spectrum } from './wave.mjs';

const round = (n) => Math.round(n * 1e6) / 1e6;

// A long window resolves pitches. A short one catches the metal in the attack.
function peaks(input, rate, start, seconds) {
  const count = Math.min(input.length - start, Math.ceil(seconds * rate));
  const size = 2 ** Math.ceil(Math.log2(count * 3));
  const power = spectrum(size, count, (i) => input[start + i]);
  const found = [];
  for (let i = Math.ceil((35 * size) / rate); i < size * 0.477; i++) {
    if (power[i] <= power[i - 1] || power[i] < power[i + 1]) continue;
    const [a, b, c] = [i - 1, i, i + 1].map((j) => Math.log(power[j] + 1e-24));
    const offset = (a - c) / (2 * (a - 2 * b + c)) || 0;
    found.push({ hz: round(((i + offset) * rate) / size), level: (4 * Math.sqrt(power[i])) / count });
  }
  return found.sort((a, b) => b.level - a.level);
}

function resonances(input, rate) {
  let peak = 0;
  for (const s of input) {
    if (!Number.isFinite(s)) throw new Error('Audio contains invalid samples.');
    peak = Math.max(peak, Math.abs(s));
  }
  if (peak < 0.00001) throw new Error('Silent input. Try a louder isolated note.');
  const onset = input.findIndex((s) => Math.abs(s) > peak * 0.025);
  if (input.length - onset < rate * 0.055) throw new Error('Too little audio after the attack.');
  const body = peaks(input, rate, onset, 0.25);
  const attack = peaks(input, rate, onset, 0.048);
  if (!body.length || body[0].level < 0.035 * peak) {
    throw new Error('No clear ringing tone. Try a single sustained note.');
  }
  const selected = [];
  for (const list of [body, attack]) {
    for (const p of list) {
      if (p.level < list[0].level * 0.012 || selected.length >= 12) break;
      if (selected.every((q) => Math.abs(p.hz - q.hz) > 87)) selected.push(p);
      if (list === body && selected.length === 8) break;
    }
  }
  return { selected, onset: input.findIndex((s) => Math.abs(s) >= peak * 0.0002), peak };
}

// Drop envelope points whose neighbors already predict both gains.
function simplify(points, tolerance) {
  const keep = new Set([0, points.length - 1]);
  const queue = [[0, points.length - 1]];
  while (queue.length) {
    const [lo, hi] = queue.pop();
    const [start, a, b] = points[lo],
      [end, c, d] = points[hi];
    let maximum = tolerance ** 2,
      split;
    for (let k = lo + 1; k < hi; k++) {
      const [time, x, y] = points[k];
      const u = (time - start) / (end - start);
      const error = (x - a - u * (c - a)) ** 2 + (y - b - u * (d - b)) ** 2;
      if (error > maximum) {
        maximum = error;
        split = k;
      }
    }
    if (split !== undefined) {
      keep.add(split);
      queue.push([lo, split], [split, hi]);
    }
  }
  return points.filter((_, i) => keep.has(i));
}

// Demodulate each resonance with two orthogonal oscillators. Changes in
// their relative gains preserve slow beats and small pitch fluctuations.
function trace(input, rate, onset, hz, peak) {
  const points = onset ? [[round((onset - 1) / rate), 0, 0]] : [];
  const omega = (2 * Math.PI * hz) / rate;
  const dc = Math.cos(omega),
    ds = Math.sin(omega);
  for (let i = onset; ;) {
    const age = (i - onset) / rate;
    const width = age < 0.012 ? 0.004 : age < 0.06 ? 0.008 : age < 0.24 ? 0.016 : 0.027;
    const radius = Math.round(rate * Math.max(1.58 / hz, width));
    const start = Math.max(0, i - radius),
      end = Math.min(i + radius, input.length);
    let c = Math.cos(omega * start),
      s = Math.sin(omega * start);
    let x = 0,
      y = 0,
      sum = 0;
    for (let j = start; j < end; j++) {
      const w = 1 - Math.abs(i - j) / radius;
      x += input[j] * c * w;
      y += input[j] * s * w;
      sum += w;
      const prevC = c;
      c = c * dc - s * ds;
      s = s * dc + prevC * ds;
    }
    points.push([round(i / rate), round((2 * x) / sum), round((2 * y) / sum)]);
    if (i === input.length) break;
    const hop = age < 0.014 ? 0.00075 : age < 0.06 ? 0.002 : age < 0.35 ? 0.007 : 0.018;
    i = Math.min(input.length, i + Math.round(hop * rate));
  }
  return simplify(points, peak * 0.0018);
}

export function analyze(input, rate) {
  if (
    !Number.isInteger(rate) ||
    rate < 8000 ||
    rate > 192000 ||
    !(input instanceof Float32Array) ||
    input.length < rate * 0.08 ||
    input.length > 8 * rate
  )
    throw new Error('Choose a note from 80 ms to 8 seconds long at 8–192 kHz.');
  const { selected, onset, peak } = resonances(input, rate);
  const modes = [];
  const rest = input.slice(),
    tone = new Float32Array(input.length);
  for (const { hz } of selected) {
    // Fit only what the previous tones left behind. A close neighbor can
    // otherwise copy the same attack twice. Keep a mode only if it cuts residual energy by 2%.
    const mode = { hz, points: trace(rest, rate, onset, hz, peak) };
    tone.fill(0);
    addMode(tone, mode, rate);
    let before = 0,
      after = 0;
    for (let i = 0; i < input.length; i++) {
      before += rest[i] ** 2;
      after += (rest[i] - tone[i]) ** 2;
    }
    if (modes.length && after >= 0.98 * before) continue;
    modes.push(mode);
    for (let i = 0; i < input.length; i++) rest[i] -= tone[i];
  }
  return { version: 1, duration: input.length / rate, modes };
}

export function errorRatio(source, replica) {
  if (source.length !== replica.length) throw new Error('Compare equal lengths.');
  let power = 0,
    error = 0;
  for (let i = 0; i < source.length; i++) {
    power += source[i] ** 2;
    error += (source[i] - replica[i]) ** 2;
  }
  if (!power) throw new Error('Silent input.');
  return error / power;
}
