// Entry point for `node --test tests/` on Node 21 and later, which read the argument as a file
// pattern and resolve the folder to this file. Node 18 and 20 search the folder for *.test.mjs
// themselves and never load this file. It runs every test file in the folder, so new test files
// need no registration.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
for (const f of fs.readdirSync(dir).filter((n) => /\.test\.mjs$/.test(n)).sort()) {
  await import(pathToFileURL(path.join(dir, f)).href);
}
