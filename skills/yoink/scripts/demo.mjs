import { readFileSync } from 'node:fs';
import { fit, study, explain } from './flick.mjs';

try {
  const [, , input, ...extra] = process.argv;
  if (extra.length) throw new Error('Usage: node demo.mjs [observations.json]');
  if (input) {
    const matches = fit(JSON.parse(readFileSync(input, 'utf8')));
    console.log(
      JSON.stringify({ candidates: matches.length, rule: matches.length === 1 ? matches[0] : null })
    );
    if (matches.length !== 1) process.exitCode = 1;
  } else {
    const r = study();
    console.log(explain(r));
    if (r.misses || !r.baselineMisses) process.exitCode = 1;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
