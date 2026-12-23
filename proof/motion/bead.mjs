// Produce an encoded clip from the platform's 60 Hz positions. No fit or
// JS spring values enter this file. Requires macOS, SwiftUI and FFmpeg.
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const path = JSON.parse(
  execFileSync('xcrun', ['swift', fileURLToPath(new URL('./record.swift', import.meta.url)), '--bead'], {
    encoding: 'utf8'
  })
);
const w = 640,
  h = 224;
const raw = Buffer.alloc(w * h * 3 * path.length);
const clamp = (x) => Math.min(1, Math.max(0, x));
const lobe = (x, s) => Math.exp((-x * x) / (s * s));
function shade(i, j, bead) {
  const x = i - bead,
    y = j - h / 2;
  const d = Math.hypot(x, y);
  const track = Math.hypot(Math.max(0, Math.abs(i - w / 2) - 249), y);
  const beam = lobe(track - 42, 1.32);
  const pool = lobe(d, 65);
  let v = 6 + 12 * lobe(track, 55) + 29 * beam;
  if (track < 42) v = 7 + 0.16 * (y + 42) + 41 * lobe(y - 38, 3) * lobe(x, 175);
  const back = [v + 50 * pool, v * 0.93 + 12 * pool, v * 1.3 + 184 * pool];
  if (d > 29) return back;
  const z = Math.sqrt(Math.max(0, 1 - (d / 29) ** 2));
  const shine =
    113 * lobe(y + 14 + 0.03 * x, 0.074 * x + 6) * lobe(x + 8, 23) + 74 * lobe(x + 15, 6) * lobe(y, 25);
  const reflection = 95 * Math.exp(-Math.abs(d - 27) / 2.6);
  const tone = 188 - 3.4 * y + z * 26 + x * 0.28;
  const a = clamp(29 - d);
  return [tone + shine + reflection, tone * 0.93 + shine + reflection, 228 + shine + reflection].map(
    (n, i) => back[i] * (1 - a) + a * n
  );
}
let p = 0;
for (const bead of path)
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      for (const n of shade(i, j, bead)) raw[p++] = Math.round(255 * clamp(n / 255));
    }
const job = spawnSync(
  'ffmpeg',
  [
    '-v',
    'error',
    '-n',
    '-f',
    'rawvideo',
    '-s',
    w + 'x' + h,
    '-pix_fmt',
    'rgb24',
    '-r',
    '60',
    '-i',
    '-',
    '-an',
    '-pix_fmt',
    'yuv420p',
    '-vcodec',
    'libx264',
    // The browser visits each sample separately. Bound each seek to six frames.
    '-g',
    '6',
    '-bf',
    '0',
    '-crf',
    '12',
    '-movflags',
    '+faststart',
    process.argv[2] || 'bead.mp4'
  ],
  { input: raw }
);
if (job.status !== 0) throw new Error(String(job.stderr || job.error));
