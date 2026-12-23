import { readFileSync } from 'node:fs';
import { bezierAt, fitBezier, formatBezier } from './easing.mjs';

try {
  const [file, ...extra] = process.argv.slice(2);
  if (!file || extra.length) throw new Error('Usage: node fit.mjs trace.json');
  const points = JSON.parse(readFileSync(file, 'utf8'));
  if (
    !Array.isArray(points) ||
    points.length < 9 ||
    points.some((p, i) => !Number.isFinite(p?.ms) || !Number.isFinite(p.x) || (i && p.ms <= points[i - 1].ms))
  ) {
    throw new Error('Provide at least 9 {ms, x} samples in strictly increasing time order.');
  }
  const start = points[0],
    end = points.at(-1);
  const durationMs = end.ms - start.ms,
    distance = end.x - start.x;
  if (!distance || ![durationMs, distance].every(Number.isFinite))
    throw new Error('Choose one leg with distinct endpoints.');
  const train = [],
    held = [];
  for (const [i, { ms, x }] of points.entries()) {
    const t = (ms - start.ms) / durationMs,
      p = (x - start.x) / distance;
    if (!Number.isFinite(t) || !Number.isFinite(p)) throw new Error('Check the units of this trace.');
    (i % 2 && i !== points.length - 1 ? held : train).push({ ms, x, t, p });
  }
  const { named, bezier } = fitBezier(train);
  const error = ({ t, x }) => Math.abs(start.x + distance * bezierAt(...bezier, t) - x);
  const worst = held.reduce((a, b) => (error(a) < error(b) ? b : a));
  const maxHeldOutError = error(worst);
  if (!Number.isFinite(maxHeldOutError)) throw new Error('Trace is out of range.');
  console.log(
    JSON.stringify({
      css: named || formatBezier(bezier),
      durationMs,
      distance,
      trained: train.length,
      heldOut: held.length,
      maxHeldOutError,
      worstAtMs: worst.ms
    })
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
