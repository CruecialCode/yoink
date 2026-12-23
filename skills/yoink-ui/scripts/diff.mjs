import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { decodePng, encodePng, pngSize } from './lib/png.mjs';
import { comparePixels, sideBySide } from './lib/pixels.mjs';

try {
  const [a, b, output, ...extra] = process.argv.slice(2);
  if (!output || extra.length)
    throw new Error('Usage: node diff.mjs reference.png replica.png new-sheet.png');
  const buffers = [a, b].map((file) => {
    const stat = statSync(file);
    if (!stat.isFile() || stat.size > 64 * 1024 ** 2)
      throw new Error('Use regular PNG files up to 64 MiB each.');
    return readFileSync(file);
  });
  const sizes = buffers.map(pngSize);
  const max = (key) => Math.max(...sizes.map((size) => size[key]));
  if ((max('width') + 22) * (max('height') + 32) > 12000000)
    throw new Error('Crop to one matching region under 12 megapixels.');
  const [source, replica] = buffers.map(decodePng);
  const { diff, ...counts } = comparePixels(source, replica, { channel: 0 });
  writeFileSync(output, encodePng(sideBySide(source, replica, diff)), { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify({ sizes, ...counts }));
  if (counts.differing) process.exitCode = 1;
} catch (error) {
  console.error(error.code === 'EEXIST' ? 'Choose an unused output path.' : error.message);
  process.exitCode = 2;
}
