import { execFileSync } from 'node:child_process';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { learn, cube } from './grade.mjs';

function read(file) {
  const info = statSync(file);
  if (!info.isFile() || info.size > 32 * 1024 * 1024) throw new Error('Use a local PNG of up to 32 MB.');
  const input = readFileSync(file);
  if (input.length < 33 || input.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' || input[24] !== 8) {
    throw new Error('Use 8-bit PNG files in the same display color space.');
  }
  const width = input.readUInt32BE(16),
    height = input.readUInt32BE(20);
  if (!width || !height || width * height > 16000000) throw new Error('Use up to 16 megapixels.');
  const data = execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-f',
      'png_pipe',
      '-i',
      'pipe:0',
      '-frames:v',
      '1',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgba',
      'pipe:1'
    ],
    { input, timeout: 20000, maxBuffer: width * height * 4 + 2048 }
  );
  return { data, width, height };
}

try {
  const [before, after, output, ...rest] = process.argv.slice(2);
  if (!output?.endsWith('.cube') || rest.length)
    throw new Error('Usage: node learn.mjs before.png after.png new.cube');
  const result = learn(read(before), read(after));
  writeFileSync(output, cube(result.channels), { flag: 'wx' });
  console.log(JSON.stringify(result, null, 2));
} catch (e) {
  console.error(
    e.code === 'ENOENT' && e.syscall?.includes('spawn') ? 'FFmpeg is required to read PNG files.' : e.message
  );
  process.exitCode = 2;
}
