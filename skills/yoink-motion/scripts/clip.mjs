import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { statSync } from 'node:fs';
import { tracker, movement } from './track.mjs';

async function measure(file, x, y) {
  const source = resolve(file);
  if (!statSync(source).isFile()) throw new Error('Choose a local video file.');
  const common = ['-v', 'error', '-protocol_whitelist', 'file,pipe', '-f', 'mov'];
  const info = JSON.parse(
    execFileSync(
      'ffprobe',
      [
        ...common,
        '-select_streams',
        'v:0',
        '-read_intervals',
        '%+8.1',
        '-show_entries',
        'stream=width,height,duration:frame=best_effort_timestamp_time',
        '-of',
        'json',
        source
      ],
      { encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'pipe'] }
    )
  );
  const stream = info.streams[0],
    times = info.frames.map((f) => Number(f.best_effort_timestamp_time));
  if (
    !stream ||
    !times.length ||
    Number(stream.duration) > 8 ||
    times.length > 480 ||
    times.some((t, i) => !Number.isFinite(t) || (i && t <= times[i - 1]))
  ) {
    throw new Error('Trim a single move to eight seconds and 480 timestamped frames or fewer.');
  }
  const scale = Math.min(1, 640 / Math.max(stream.width, stream.height));
  const width = Math.round(stream.width * scale),
    height = Math.round(stream.height * scale);
  const child = spawn(
    'ffmpeg',
    [
      ...common,
      '-noautorotate',
      '-i',
      source,
      '-map',
      '0:v:0',
      '-an',
      '-vf',
      'scale=' + width + ':' + height,
      '-frames:v',
      String(times.length),
      '-fps_mode',
      'passthrough',
      '-pix_fmt',
      'rgba',
      '-f',
      'rawvideo',
      'pipe:1'
    ],
    { stdio: ['ignore', 'pipe', 'inherit'], timeout: 30000 }
  );
  const closed = once(child, 'close');
  const data = Buffer.alloc(width * height * 4),
    points = [];
  let copied = 0,
    locate;
  try {
    for await (const chunk of child.stdout) {
      for (let i = 0; i < chunk.length;) {
        const n = chunk.copy(data, copied, i, i + data.length - copied);
        i += n;
        copied += n;
        if (copied !== data.length) continue;
        const frame = { data, width, height };
        locate ??= tracker(frame, { x: (x * width) / stream.width, y: (y * height) / stream.height });
        points.push({ ms: (times[points.length] - times[0]) * 1000, ...locate(frame) });
        copied = 0;
      }
    }
    const [code] = await closed;
    if (code !== 0 || copied || points.length !== times.length)
      throw new Error('Could not decode all frames.');
  } finally {
    if (child.exitCode === null) child.kill();
  }
  const trace = movement(points);
  const units = trace.axis === 'x' ? stream.width / width : stream.height / height;
  trace.target *= units;
  for (const sample of trace.samples) sample.x *= units;
  return trace;
}

try {
  const [file, x, y, ...extra] = process.argv.slice(2);
  if (!file || extra.length || ![x, y].every((s) => s?.trim() && Number.isFinite(Number(s)))) {
    throw new Error(
      'Usage: node clip.mjs local.mp4 x y   (a distinctive point on the first unrotated frame)'
    );
  }
  console.log(JSON.stringify(await measure(file, Number(x), Number(y))));
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
