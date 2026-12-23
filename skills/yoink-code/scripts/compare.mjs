import { readFileSync } from 'node:fs';
import { compare } from './isolate.mjs';

function load(file) {
  return readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line, i) => {
      try {
        return JSON.parse(line);
      } catch {
        throw new Error('Invalid JSON in record ' + (i + 1) + '.');
      }
    });
}
try {
  const [a, b, ...extra] = process.argv.slice(2);
  if (!a || !b || extra.length) throw new Error('Usage: node compare.mjs reference.jsonl replica.jsonl');
  const left = load(a);
  const result = compare(left, load(b));
  console.log(JSON.stringify(result ?? { matched: left.length }, null, 2));
  if (result) process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
