import { readFileSync } from 'node:fs';
import { fitSpring, compare } from './spring.mjs';

try {
  const [file, other, ...extra] = process.argv.slice(2);
  if (!file || extra.length) throw new Error('Usage: node recover.mjs measured.json [fresh.json]');
  const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
  /** @type {ReturnType<typeof fitSpring> & {caution?:string, transfer?:ReturnType<typeof compare>}} */
  const result = fitSpring(read(file));
  if (result.relativeRms > 0.03)
    result.caution = 'Large residual. Compare a different motion model before reuse.';
  if (other) {
    const check = read(other);
    if (!Number.isFinite(check.velocity))
      throw new Error('Give an independent launch velocity for the fresh movement.');
    const { samples, target } = check;
    if (
      !Number.isFinite(target) ||
      !Array.isArray(samples) ||
      !samples.length ||
      samples.some(
        (p, i) => !Number.isFinite(p?.ms) || !Number.isFinite(p.x) || (i && p.ms <= samples[i - 1].ms)
      )
    ) {
      throw new Error('Provide ordered measurements of one fresh movement.');
    }
    result.transfer = compare(result.spring, check);
  }
  console.log(JSON.stringify(result));
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
