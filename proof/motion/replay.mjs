import { readFileSync } from 'node:fs';
import { fitSpring, compare } from '../../skills/yoink-motion/scripts/spring.mjs';
const practice = JSON.parse(readFileSync(new URL('./practice.json', import.meta.url), 'utf8'));
const { spring } = fitSpring(practice);
console.log('Practice samples', practice.samples.length, spring);
const transfer = JSON.parse(readFileSync(new URL('./transfer.json', import.meta.url), 'utf8'));
for (const trace of transfer) {
  const maxError = (t) => Math.round(1000 * compare(spring, t).maxError) / 1000;
  console.log(
    trace.samples.length,
    'samples. Worst error',
    maxError(trace),
    'points. Resetting velocity',
    maxError({ ...trace, velocity: 0 }),
    'points.'
  );
}
