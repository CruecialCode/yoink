// The learner sees only the pair. FFmpeg applies the original look and the
// learned .cube independently to the very same decoded RGB frames.
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng } from '../../skills/yoink-ui/scripts/lib/png.mjs';

const local = (p) => fileURLToPath(new URL(p, import.meta.url));
const sample = (p) => local('../../assets/color/' + p);
const seen = new Uint8Array(32 ** 3);
const bin = (r, g, b) => (r << 10) + (g << 5) + b;
const { data } = decodePng(readFileSync(sample('before.png')));
for (let i = 0; i < data.length; i += 4) {
  const r = data[i] >> 3,
    g = data[i + 1] >> 3,
    b = data[i + 2] >> 3;
  for (let x = Math.max(0, r - 1); x <= Math.min(31, r + 1); x++)
    for (let y = Math.max(0, g - 1); y <= Math.min(31, g + 1); y++)
      for (let z = Math.max(0, b - 1); z <= Math.min(31, b + 1); z++) seen[bin(x, y, z)] = 1;
}

class Record {
  hist = new Float64Array(256);
  sum = 0;
  count = 0;
  add(v) {
    this.hist[v]++;
    this.sum += v;
    this.count++;
  }
  quantile(q) {
    let n = 0;
    for (let i = 0; i < 256; i++) if ((n += this.hist[i]) >= this.count * q) return i;
  }
  toJSON() {
    if (!this.count) return null;
    return {
      pixels: this.count / 3,
      mean: this.sum / this.count,
      p95: this.quantile(0.95),
      p99: this.quantile(0.99),
      worst: this.quantile(1)
    };
  }
}

async function test(cwd) {
  const learned = JSON.parse(
    execFileSync(
      process.execPath,
      [
        local('../../skills/yoink-design/scripts/learn.mjs'),
        sample('before.png'),
        sample('after.png'),
        'estimate.cube'
      ],
      { cwd, encoding: 'utf8' }
    )
  );
  const original = readFileSync(local('tide.vf'), 'utf8').trim();
  const ramp = Buffer.alloc(32 ** 3 * 3);
  for (let k = 0; k < 32 ** 3; k++) {
    ramp[k * 3] = (k >> 10) * 8 + 4;
    ramp[k * 3 + 1] = ((k >> 5) & 31) * 8 + 4;
    ramp[k * 3 + 2] = (k & 31) * 8 + 4;
  }
  const render = (vf) =>
    execFileSync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-f',
        'rawvideo',
        '-s',
        '256x128',
        '-pix_fmt',
        'rgb24',
        '-i',
        'pipe:0',
        '-vf',
        vf,
        '-f',
        'rawvideo',
        '-pix_fmt',
        'rgb24',
        'pipe:1'
      ],
      { input: ramp, cwd }
    );
  const source = render(original),
    copy = render('lut3d=estimate.cube:interp=trilinear');
  const close = new Record(),
    remote = new Record();
  for (let j = 0; j < ramp.length; j++)
    (seen[Math.floor(j / 3)] ? close : remote).add(Math.abs(source[j] - copy[j]));
  const movie = sample('swim.mp4');
  const graph =
    '[0:v]format=rgb24,split=3[a][b][c];[b]' +
    original +
    '[look];' +
    '[c]lut3d=file=estimate.cube:interp=trilinear,format=rgb24[copy];[a][look][copy]hstack=inputs=3,format=rgb24';
  const child = spawn(
    'ffmpeg',
    ['-v', 'error', '-i', movie, '-filter_complex', graph, '-an', '-f', 'rawvideo', 'pipe:1'],
    { cwd, stdio: ['ignore', 'pipe', 'inherit'] }
  );
  const done = once(child, 'close');
  const width = 1536,
    height = 864,
    span = width * 3,
    frame = Buffer.alloc(span * height * 3);
  const all = new Record(),
    visible = new Record(),
    highlights = new Record(),
    unfamiliar = new Record(),
    unchanged = new Record();
  let copied = 0,
    frames = 0,
    worstFrame = 0,
    worstMean = -1,
    newClips = 0;
  for await (const chunk of child.stdout) {
    for (let j = 0; j < chunk.length;) {
      const n = chunk.copy(frame, copied, j, j + frame.length - copied);
      j += n;
      copied += n;
      if (copied < frame.length) continue;
      const start = visible.sum,
        first = visible.count;
      for (let y = 0; y < height; y++) {
        const row = y * span * 3;
        for (let i = row; i < row + span; i += 3) {
          const r = frame[i],
            g = frame[i + 1],
            b = frame[i + 2],
            light = Math.max(r, g, b);
          const known = seen[bin(r >> 3, g >> 3, b >> 3)];
          for (let c = i; c < i + 3; c++) {
            const target = frame[c + span],
              output = frame[c + span * 2],
              delta = Math.abs(target - output);
            all.add(delta);
            if (light <= 12) continue;
            visible.add(delta);
            unchanged.add(Math.abs(target - frame[c]));
            if (light >= 230) highlights.add(delta);
            if (!known) unfamiliar.add(delta);
            if ((output === 255 && target < 254) || (output === 0 && target > 1)) newClips++;
          }
        }
      }
      const mean = (visible.sum - start) / (visible.count - first);
      if (mean > worstMean) {
        worstFrame = frames;
        worstMean = mean;
      }
      copied = 0;
      frames++;
    }
  }
  if ((await done)[0] !== 0 || frames !== 121 || copied) throw new Error('Incomplete comparison.');
  console.log(
    JSON.stringify(
      {
        poppies: learned.report,
        swatches: { close, remote },
        fish: { frames, all, visible, highlights, unfamiliar, unchanged, worstFrame, worstMean, newClips }
      },
      null,
      2
    )
  );
  if (worstMean > 2 || !highlights.count || visible.quantile(0.95) > 4)
    throw new Error('Transfer missed the tolerance.');
}
const dir = mkdtempSync(join(tmpdir(), 'yoink-look-'));
try {
  await test(dir);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
