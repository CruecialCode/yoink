// Measure a transient or a coloured region on the presentation clock.
// Works standalone in the portable motion skill and through Y motion.
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createReadStream, existsSync, statSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { anchorPair } from './anchors.mjs';

const common = ['-v', 'error', '-protocol_whitelist', 'file,pipe', '-f', 'mov'];
const names = ['red', 'green', 'blue'];
const maxFrames = 3600;
const ms = (v) => Math.round(Number(v) * 1e6) / 1000;

function integers(value, count, label) {
  const items = String(value).split(',').map((x) => x.trim());
  if (items.length !== count || items.some((s) => !/^\d+$/.test(s) || !Number.isSafeInteger(Number(s)))) {
    throw new Error(label + ' needs ' + count + ' nonnegative integers.');
  }
  return items.map(Number);
}

function report(samples, threshold) {
  const episodes = [];
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (s.value > samples[peak].value) peak = i;
    if (s.value < threshold) continue;
    if (!i || samples[i - 1].value < threshold) {
      // An absent neighbor is unknown. Never invent a crossing at a cut.
      episodes.push({ first: s.frame, start_ms: [samples[i - 1]?.t_ms ?? null, s.t_ms] });
    }
    const e = episodes.at(-1);
    if (!e.peak || s.value > e.peak.value) e.peak = s;
    e.last = s.frame;
    e.end_ms = [s.t_ms, samples[i + 1]?.t_ms ?? null];
  }
  const middle = (key) => {
    const a = samples.map((s) => s[key]).sort((x, y) => x - y);
    return (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2;
  };
  const summary = { n: samples.length, peak: samples[peak], median: middle('value') };
  if (samples[0].count !== undefined) summary.median_count = middle('count');
  return { summary, threshold, episodes, samples };
}

// Keep the integer numerator for threshold comparisons. Rounding a one-pixel
// difference on a large frame to zero would bury the very cue being measured.
export function sampleCue(rgb, first, channel, gate, region) {
  let count = 0;
  if (channel < 0 && !region) {
    for (let i = 0; i < rgb.length; i++) count += Math.abs(rgb[i] - first[i]);
    return { value: count / (255 * rgb.length) };
  }
  const [minimum, aboveA, aboveB] = gate ?? [];
  const a = channel === 0 ? 1 : 0;
  const b = channel === 2 ? 1 : 2;
  const [x, y, w, h] = region ?? [];
  let sx = 0, sy = 0, left = w, top = h, right = -1, bottom = -1;
  for (let i = 0; i < rgb.length; i += 3) {
    let weight = 1;
    if (channel < 0) {
      weight = Math.abs(rgb[i] - first[i]) + Math.abs(rgb[i + 1] - first[i + 1]) + Math.abs(rgb[i + 2] - first[i + 2]);
      if (!weight) continue;
    } else {
      const v = rgb[i + channel];
      if (v < minimum || v - rgb[i + a] < aboveA || v - rgb[i + b] < aboveB) continue;
    }
    count += weight;
    if (!region) continue;
    const col = (i / 3) % w, row = Math.floor((i / 3) / w);
    sx += col * weight;
    sy += row * weight;
    left = Math.min(left, col);
    right = Math.max(right, col);
    top = Math.min(top, row);
    bottom = Math.max(bottom, row);
  }
  const result = channel < 0 ? { value: count / (255 * rgb.length) } : { count, value: count / (rgb.length / 3) };
  // A moving cue can cover the same number of pixels throughout. Measure it in the original raster, and
  // preserve absence instead of carrying a stale point across the gap.
  if (region) result.region = count ? {
    centroid_px: [x + 0.5 + sx / count, y + 0.5 + sy / count],
    box_px: [x + left, y + top, right - left + 1, bottom - top + 1],
    touches_crop: !left || !top || right === w - 1 || bottom === h - 1,
  } : null;
  return result;
}

function fingerprint(file) {
  const s = statSync(file, { bigint: true });
  if (!s.isFile() || s.size > 1073741824n) throw new Error('Use a local MOV or MP4 under 1 GiB.');
  return [s.dev, s.ino, s.size, s.mtimeNs, s.ctimeNs].join('/');
}

export async function measureCue(file, {
  cue = 'change', crop, gate, from, to, threshold = 0.01, locate = false, anchors,
} = {}) {
  if (typeof locate !== 'boolean') throw new Error('locate must be a boolean.');
  const points = anchors === undefined ? null : integers(anchors, 4, 'Anchors');
  const channel = names.indexOf(cue);
  if (channel < 0 && cue !== 'change') throw new Error('Choose change, red, green or blue.');
  if (channel < 0 && gate !== undefined) throw new Error('A colour gate needs a colour cue.');
  const limits = channel < 0 ? null : integers(gate ?? '100,32,14', 3, 'Gate');
  if (limits?.some((n) => n > 255)) throw new Error('Gate values must be 0 to 255.');
  if (!(threshold > 0 && threshold <= 1)) throw new Error('Threshold must be above 0 and at most 1.');
  if ((from !== undefined && !Number.isFinite(from)) || (to !== undefined && !Number.isFinite(to))
    || (from !== undefined && to !== undefined && from >= to)) throw new Error('Choose an increasing time range in milliseconds.');

  const source = resolve(file);
  const before = fingerprint(source);
  const digest = createHash('sha256');
  for await (const block of createReadStream(source)) digest.update(block);
  const opts = { encoding: 'utf8', timeout: 45000, maxBuffer: 4 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] };
  let info;
  try {
    info = JSON.parse(execFileSync('ffprobe', [...common, '-select_streams', 'v:0',
      '-read_intervals', '%+#' + (maxFrames + 1), '-show_entries',
      'frame=best_effort_timestamp_time,width,height:stream=width,height', '-of', 'json', source], opts));
  } catch (e) {
    throw new Error(e.code === 'ENOENT' ? 'Install ffprobe to measure video.' : 'Could not inspect the MOV or MP4. Try a shorter clip.');
  }
  const frames = info.frames ?? [], stream = info.streams?.[0];
  if (!stream || !frames.length || frames.length > maxFrames || !(stream.width * stream.height <= 16777216)) {
    throw new Error('Use a single shot with up to 3600 video frames and 16 megapixels per frame.');
  }
  const pts = frames.map((f) => ms(f.best_effort_timestamp_time));
  if (frames.some((f, i) => f.width !== stream.width || f.height !== stream.height ||
    !Number.isFinite(pts[i]) || (i && pts[i] <= pts[i - 1]))) {
    throw new Error('Expected one raster size and increasing presentation timestamps.');
  }
  const start = from === undefined ? 0 : pts.findIndex((t) => t >= from);
  const beyond = to === undefined ? -1 : pts.findIndex((t) => t >= to);
  const end = beyond < 0 ? frames.length : beyond;
  if (start < 0 || end - start < 2) throw new Error('Choose an interval containing at least two video frames.');
  const [x, y, w, h] = crop === undefined ? [0, 0, stream.width, stream.height] : integers(crop, 4, 'Crop');
  if (!w || !h || x + w > stream.width || y + h > stream.height) throw new Error('The crop must fit inside the unrotated video.');
  if ((end - start) * w * h > 720e6) throw new Error('Narrow the crop or time range to 720 million pixels or fewer.');

  // Converting before cropping preserves odd origins and widths on 4:2:0 input.
  const filter = 'trim=start_frame=' + start + ':end_frame=' + end + ',format=rgb24,crop=' + [w, h, x, y].join(':');
  const child = spawn('ffmpeg', [...common, '-nostdin', '-noautorotate', '-i', source,
    '-map', '0:v:0', '-an', '-vf', filter, '-fps_mode', 'passthrough', '-pix_fmt', 'rgb24',
    '-f', 'rawvideo', 'pipe:1'], { stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 });
  const closed = once(child, 'close').catch(() => [null]);
  const region = locate ? [x, y, w, h] : undefined;
  const buffer = Buffer.alloc(w * h * 3), samples = [];
  let used = 0, first, track;
  try {
    for await (const chunk of child.stdout) {
      for (let p = 0; p < chunk.length;) {
        const n = chunk.copy(buffer, used, p, p + buffer.length - used);
        p += n;
        used += n;
        if (used !== buffer.length) continue;
        const frame = start + samples.length;
        if (frame >= end) throw new Error('Unexpected extra video sample.');
        first ??= Buffer.from(buffer);
        if (points) track ??= anchorPair(first, [x, y, w, h], points);
        const sample = { frame, t_ms: pts[frame], ...sampleCue(buffer, first, channel, limits, region) };
        if (track) sample.shift = track(buffer);
        samples.push(sample);
        used = 0;
      }
    }
    const [code] = await closed;
    if (code !== 0 || used || samples.length !== end - start) throw new Error('Check ffmpeg. Could not pair all pixels and timestamps.');
  } finally {
    if (child.exitCode === null) child.kill();
  }
  if (fingerprint(source) !== before) throw new Error('The recording changed while it was being measured.');
  return {
    how: 'cue', cue, gate: limits, clock: 'presentation_ms', sha256: digest.digest('hex'),
    raster: [stream.width, stream.height], crop: [x, y, w, h], window_ms: [from ?? null, to ?? null],
    ...(locate ? { locate } : {}), ...(points ? { anchors: points } : {}), ...report(samples, threshold),
  };
}

if (process.argv[1] && existsSync(process.argv[1]) && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) {
  try {
    const args = process.argv.slice(2);
    let locate = false, anchors;
    while (args.includes('--locate') || args.includes('--anchors')) {
      const i = args.findIndex((s) => s === '--locate' || s === '--anchors');
      if (args[i] === '--locate' && !locate) {
        locate = true;
        args.splice(i, 1);
      } else if (args[i] === '--anchors' && anchors === undefined && args[i + 1]) {
        anchors = args.splice(i, 2)[1];
      } else throw new Error('Use --locate and --anchors x,y,x,y at most once each.');
    }
    const [file, cue, crop, from, to, gate, threshold, ...extra] = args;
    if (!file || !cue || extra.length) throw new Error('Usage: node cue.mjs file.mp4 change|red|green|blue [x,y,w,h [from_ms to_ms [gate [threshold]]]] [--locate] [--anchors x,y,x,y]');
    const num = (s) => s === undefined ? undefined : s.trim() ? Number(s) : NaN;
    console.log(JSON.stringify(await measureCue(file, { cue, crop, locate, anchors, from: num(from), to: num(to), gate, threshold: num(threshold) })));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
