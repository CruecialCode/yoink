import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { measureCue } from '../../skills/yoink-motion/scripts/cue.mjs';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { readJson, writeJson } from '../lib/fsx.mjs';
import { emit } from '../lib/out.mjs';
import { decodePng, crop as cropImage } from '../lib/png.mjs';
import { fitBezier, formatBezier, maxDeviation, parseEasing } from '../lib/easing.mjs';

export const usage = `Y motion <video | frames-dir | trace.json> [--out FILE] [--fps 60] [--crop x,y,w,h]
         [--threshold 0.01] [--write] [--json]
Y motion <file.mp4> --cue change|red|green|blue [--crop x,y,w,h] [--gate minimum,lead,lead]
         [--from-ms N] [--to-ms N] [--threshold 0.01] [--locate] [--anchors x,y,x,y] [--out FILE] [--json]
A cue uses original presentation times. Measure change from the first selected sample or the
fraction of pixels in a colour range. Each crossing is bracketed by the two observed frames.
--locate adds the centroid and bounds of matching pixels in the original raster.
--anchors measures how far a landmark moves relative to a second one in the same crop.
A drive trace supplies the timing and sampled positions. A
frames folder (with frames.json of {file, t_ms}) or a video (through ffmpeg at --fps) gives the
duration to within one frame and an approximate curve. --crop limits frames and video to a box.
--threshold is the share of the full first-to-last difference that counts as moving. --out writes
the result. Use --write to add curve, fit and approx to a trace file in place.`;

const round = (v, places = 4) => {
  const f = 10 ** places;
  const r = Math.round(v * f) / f;
  return Object.is(r, -0) ? 0 : r;
};

// ---- trace input -------------------------------------------------------------------------

const NUMBER = /^\s*(-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)\s*([a-z%]*)\s*$/i;

export function parseColor(v) {
  const s = String(v).trim().toLowerCase();
  let m = /^#([0-9a-f]{3,8})$/.exec(s);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    const n = (i) => parseInt(h.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
  }
  m = /^rgba?\(([^)]*)\)$/.exec(s);
  if (m) {
    const raw = m[1].split(/[\s,/]+/).filter(Boolean);
    const num = (p, full) => (p.endsWith('%') ? (parseFloat(p) / 100) * full : parseFloat(p));
    const rgb = raw.slice(0, 3).map((p) => num(p, 255));
    const a = raw.length > 3 ? num(raw[3], 1) : 1;
    if (raw.length < 3 || [...rgb, a].some((x) => !Number.isFinite(x))) return null;
    return [...rgb, a];
  }
  if (s === 'transparent') return [0, 0, 0, 0];
  return null;
}

// Computed transforms arrive as matrix() or matrix3d(); split into the parts a person animates.
export function parseTransform(v) {
  const s = String(v).trim().toLowerCase();
  if (s === 'none' || s === '') return { tx: 0, ty: 0, sx: 1, sy: 1, rot: 0 };
  const m = /^matrix(3d)?\(([^)]*)\)$/.exec(s);
  if (!m) return null;
  const n = m[2].split(',').map(Number);
  if (n.some((x) => !Number.isFinite(x))) return null;
  let a, b, c, d, e, f;
  if (m[1]) {
    if (n.length !== 16) return null;
    [a, b, c, d, e, f] = [n[0], n[1], n[4], n[5], n[12], n[13]];
  } else {
    if (n.length !== 6) return null;
    [a, b, c, d, e, f] = n;
  }
  return { tx: e, ty: f, sx: Math.hypot(a, b), sy: Math.hypot(c, d), rot: (Math.atan2(b, a) * 180) / Math.PI };
}

// Each animated property becomes one or more numeric channels; a colour stays a vector so its
// progress is the projection onto the first-to-last colour change.
function channels(prop, values) {
  if (prop === 'transform') {
    const parsed = values.map(parseTransform);
    if (parsed.some((x) => !x)) return [];
    return ['tx', 'ty', 'sx', 'sy', 'rot'].map((k) => ({ name: `transform.${k}`, kind: k, values: parsed.map((p) => p[k]) }));
  }
  const colors = values.map(parseColor);
  if (colors.every(Boolean)) return [{ name: prop, kind: 'color', values: colors }];
  const nums = values.map((x) => NUMBER.exec(String(x)));
  if (nums.every(Boolean)) return [{ name: prop, kind: 'number', values: nums.map((x) => Number(x[1])) }];
  return [];
}

const sub = (a, b) => a.map((x, i) => x - b[i]);
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);

function change(ch) {
  const first = ch.values[0];
  const last = ch.values[ch.values.length - 1];
  if (ch.kind === 'color') {
    const d = sub(last.map((x, i) => (i === 3 ? x * 255 : x)), first.map((x, i) => (i === 3 ? x * 255 : x)));
    return Math.max(...d.map(Math.abs)) / 255;
  }
  // Relative to the property's own magnitude, so 60px to 0 and opacity 0 to 1 both read as 1.
  return Math.abs(last - first) / Math.max(Math.abs(first), Math.abs(last), 1e-9);
}

function progressOf(ch) {
  const first = ch.values[0];
  const last = ch.values[ch.values.length - 1];
  if (ch.kind === 'color') {
    const span = sub(last, first);
    const len = dot(span, span);
    return ch.values.map((v) => (len ? dot(sub(v, first), span) / len : 0));
  }
  return ch.values.map((v) => (last === first ? 0 : (v - first) / (last - first)));
}

function declaredFor(trace, prop) {
  const list = Array.isArray(trace.declared) ? trace.declared : [];
  const base = prop.split('.')[0];
  return list.find((d) => d.property === base) || list.find((d) => d.property === 'all') || (list.length === 1 ? list[0] : null);
}

// Equal endpoints cannot supply a direction. Retain the distance from
// rest through each reversal and skip the one-way easing fit.
function returnCurve(samples, distances, threshold, result) {
  const peak = distances.reduce((a, b) => Math.max(a, b), 0);
  if (!peak) return result;
  const moving = (d) => d > peak * threshold;
  const lo = Math.max(0, distances.findIndex(moving) - 1);
  const hi = Math.min(distances.length - 1, distances.findLastIndex(moving) + 1);
  const first = samples[lo].t_ms, last = samples[hi].t_ms;
  if (last <= first) throw new YoinkError('a returning motion needs increasing sample times');
  const curve = samples.slice(lo, hi + 1).map((s, i) => ({
    t: round((s.t_ms - first) / (last - first)), p: round(distances[lo + i] / peak),
  }));
  return { ...result, signal: 'distance-from-start', start_ms: round(first, 1), end_ms: round(last, 1),
    duration_ms: round(last - first, 1), curve, fit: null };
}

export function analyseTrace(trace) {
  const all = (Array.isArray(trace.samples) ? trace.samples : [])
    .filter((s) => s && Number.isFinite(Number(s.t)) && s.values)
    .map((s) => ({ t: Number(s.t), values: s.values }))
    .sort((a, b) => a.t - b.t);
  if (all.length < 2) throw new YoinkError('the trace has fewer than two samples');
  // Normalise from the last frame at the animation start, not the beginning of the
  // gesture. Drive rounds the start to milliseconds and records frames to 0.01 ms.
  const first = Number.isFinite(trace.start_ms) ? all.findLastIndex((s) => s.t <= trace.start_ms + 0.5) : 0;
  const samples = all.slice(Math.max(0, first));
  const props = [...new Set(samples.flatMap((s) => Object.keys(s.values)))];
  let primary = null, returning = null;
  for (const prop of props) {
    if (!samples.every((s) => prop in s.values)) continue;
    for (const ch of channels(prop, samples.map((s) => s.values[prop]))) {
      const c = change(ch);
      if (c > 1e-9 && (!primary || c > primary.change)) primary = { ...ch, prop, change: c };
      if (!primary) {
        const first = ch.values[0];
        const distances = ch.values.map((v) => ch.kind === 'color'
          ? Math.max(...v.map((x, i) => Math.abs(x - first[i]) / (i === 3 ? 1 : 255)))
          : Math.abs(v - first));
        const peak = distances.reduce((a, b) => Math.max(a, b), 0);
        const scale = ch.kind === 'color' ? 1 : ch.values.reduce((a, b) => Math.max(a, Math.abs(b)), 1e-9);
        if (peak > 0 && (!returning || peak / scale > returning.change)) {
          returning = { property: ch.name, distances, change: peak / scale };
        }
      }
    }
  }
  const declared = primary ? declaredFor(trace, primary.prop) : declaredFor(trace, '');
  const result = {
    how: 'trace', fps: null, property: primary ? primary.name : null,
    start_ms: null, end_ms: null, duration_ms: 0, curve: [], fit: null, approx: false,
  };
  if (!primary && returning) {
    result.property = returning.property;
    return returnCurve(samples.map((s) => ({ t_ms: s.t })), returning.distances, 0, result);
  }
  const easing = parseEasing(declared?.easing ?? trace.easing);
  if (easing) result.easing = easing.text;
  if (!primary) return result;

  const p = progressOf(primary);
  const moved = p.findIndex((x) => Math.abs(x) > 1e-6);
  const settled = (() => {
    for (let i = p.length - 1; i >= 0; i--) if (Math.abs(p[i] - 1) > 1e-6) return Math.min(i + 1, p.length - 1);
    return 0;
  })();
  const observedStart = samples[Math.max(0, moved - 1)].t;
  const observedEnd = samples[settled].t;
  // Drive records start_ms from the trigger; the declared duration is exact where there is one.
  const start = Number.isFinite(trace.start_ms) ? trace.start_ms : observedStart;
  let duration;
  if (declared && Number.isFinite(declared.duration_ms) && declared.duration_ms > 0) {
    duration = declared.duration_ms;
  } else if (Number.isFinite(trace.duration_ms) && trace.duration_ms > 0) {
    duration = trace.duration_ms;
  } else {
    duration = observedEnd - start;
  }
  const end = start + duration;
  const curve = [];
  for (let i = 0; i < samples.length; i++) {
    if (samples[i].t < start - 1e-9 || samples[i].t > end + 1e-9) continue;
    curve.push({ t: round(duration > 0 ? (samples[i].t - start) / duration : 1), p: round(p[i]) });
  }
  if (!curve.length || curve[0].t > 0) curve.unshift({ t: 0, p: 0 });
  if (curve[curve.length - 1].t < 1) curve.push({ t: 1, p: 1 });

  Object.assign(result, {
    start_ms: round(start, 1), end_ms: round(end, 1), duration_ms: round(duration, 1), curve, fit: fitBezier(curve),
  });
  if (easing && easing.kind === 'bezier') result.declared_fit_error = round(maxDeviation(result.fit.bezier, easing.bezier), 4);
  return result;
}

// ---- frame input -------------------------------------------------------------------------

// Frames are kept as an RGB sample grid with at most ~65k points, so a long 1440x900 recording
// never needs gigabytes; a moving element 5px wide still crosses the grid.
const MAX_POINTS = 65536;

function sampler(width, height) {
  const stride = Math.max(1, Math.ceil(Math.sqrt((width * height) / MAX_POINTS)));
  const xs = [];
  const ys = [];
  for (let x = 0; x < width; x += stride) xs.push(x);
  for (let y = 0; y < height; y += stride) ys.push(y);
  return { width, height, xs, ys, size: xs.length * ys.length * 3 };
}

function sampleFrame(s, pixels, channelsPerPixel, rowBytes) {
  const out = new Uint8Array(s.size);
  let o = 0;
  for (const y of s.ys) {
    const row = y * rowBytes;
    for (const x of s.xs) {
      const i = row + x * channelsPerPixel;
      out[o++] = pixels[i];
      out[o++] = pixels[i + 1];
      out[o++] = pixels[i + 2];
    }
  }
  return out;
}

function meanAbs(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length;
}

// frames: [{t_ms, sample}] in time order.
export function analyseFrameSamples(frames, { threshold = 0.01, fps = null } = {}) {
  if (frames.length < 2) throw new YoinkError('need at least two frames to measure motion');
  const first = frames[0].sample;
  const last = frames[frames.length - 1].sample;
  const d0 = frames.map((f) => meanAbs(f.sample, first));
  const d1 = frames.map((f) => meanAbs(f.sample, last));
  const range = d0[d0.length - 1];
  if (!fps) {
    const gaps = frames.slice(1).map((f, i) => f.t_ms - frames[i].t_ms).filter((g) => g > 0).sort((a, b) => a - b);
    fps = gaps.length ? round(1000 / gaps[Math.floor(gaps.length / 2)], 2) : null;
  }
  const result = { how: 'frames', fps, start_ms: null, end_ms: null, duration_ms: 0, curve: [], fit: null, approx: true };
  if (range <= 0) return returnCurve(frames, d0, threshold, result);
  const limit = threshold * range;
  const moving = d0.findIndex((d) => d > limit);
  let settled = d1.length - 1;
  while (settled > 0 && d1[settled - 1] <= limit) settled--;
  // The motion began after the last frame still at rest, so time it from that frame: a motion
  // spanning 20 frame intervals then measures 20 intervals, not 19.
  const startIdx = Math.max(0, moving - 1);
  const endIdx = Math.max(settled, startIdx);
  const start = frames[startIdx].t_ms;
  const end = frames[endIdx].t_ms;
  const duration = end - start;
  const curve = [];
  for (let i = startIdx; i <= endIdx; i++) {
    const sum = d0[i] + d1[i];
    curve.push({ t: round(duration > 0 ? (frames[i].t_ms - start) / duration : 1), p: round(sum > 0 ? d0[i] / sum : 0) });
  }
  return { ...result, start_ms: round(start, 1), end_ms: round(end, 1), duration_ms: round(duration, 1), curve, fit: fitBezier(curve) };
}

export function parseCrop(text) {
  if (text === undefined || text === null || text === '') return null;
  const n = String(text).split(',').map((x) => Number(x.trim()));
  if (n.length !== 4 || n.some((x) => !Number.isInteger(x) || x < 0) || n[2] === 0 || n[3] === 0) {
    throw new YoinkError(`--crop must be x,y,w,h in whole pixels (got "${text}")`, 2);
  }
  return { x: n[0], y: n[1], w: n[2], h: n[3] };
}

function readFramesList(file) {
  const list = readJson(file);
  const frames = Array.isArray(list) ? list : list?.frames;
  if (!Array.isArray(frames) || !frames.length) throw new YoinkError(`${file} lists no frames`);
  return frames.map((f, i) => {
    if (!f || typeof f.file !== 'string' || !Number.isFinite(Number(f.t_ms))) {
      throw new YoinkError(`${file}: frame ${i + 1} needs file and t_ms`);
    }
    return { file: f.file, t_ms: Number(f.t_ms) };
  });
}

export function analyseFramesDir(dir, { crop = null, threshold = 0.01, fps = null } = {}) {
  const listFile = path.join(dir, 'frames.json');
  if (!fs.existsSync(listFile)) throw new YoinkError(`no frames.json in ${dir}`);
  const list = readFramesList(listFile).sort((a, b) => a.t_ms - b.t_ms);
  let s = null;
  const frames = list.map((f) => {
    const p = path.resolve(dir, f.file);
    if (!fs.existsSync(p)) throw new YoinkError(`frame ${f.file} listed in frames.json is missing`);
    let img = decodePng(fs.readFileSync(p));
    if (crop) img = cropImage(img, crop);
    if (!s) s = sampler(img.width, img.height);
    else if (img.width !== s.width || img.height !== s.height) throw new YoinkError(`frame ${f.file} is ${img.width}x${img.height}, the first frame is ${s.width}x${s.height}`);
    return { t_ms: f.t_ms, sample: sampleFrame(s, img.data, 4, img.width * 4) };
  });
  return analyseFrameSamples(frames, { threshold, fps });
}

// ---- video input -------------------------------------------------------------------------

function tool(name) {
  const r = spawnSync(name, ['-version'], { encoding: 'utf8' });
  if (r.error) throw new YoinkError(`${name} is not installed or not on PATH: video input to motion needs ffmpeg and ffprobe (or pass a frames folder)`);
}

function probeSize(file) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height',
    '-of', 'json', file], { encoding: 'utf8' });
  if (r.status !== 0) throw new YoinkError(`ffprobe could not read ${file}: ${(r.stderr || '').trim().split('\n')[0]}`);
  const stream = JSON.parse(r.stdout).streams?.[0];
  if (!stream?.width || !stream?.height) throw new YoinkError(`${file} has no video stream`);
  return { width: stream.width, height: stream.height };
}

export async function analyseVideo(file, { fps = 60, crop = null, threshold = 0.01 } = {}) {
  tool('ffmpeg');
  tool('ffprobe');
  let { width, height } = probeSize(file);
  let vf = `fps=${fps}`;
  if (crop) {
    if (crop.x + crop.w > width || crop.y + crop.h > height) {
      throw new YoinkError(`crop ${crop.x},${crop.y},${crop.w},${crop.h} falls outside the ${width}x${height} video`);
    }
    // A subsampled source can silently round an odd crop and move the
    // boundary between adjacent raw frames. Crop in full-resolution RGB.
    vf += `,format=rgb24,crop=${crop.w}:${crop.h}:${crop.x}:${crop.y}`;
    width = crop.w;
    height = crop.h;
  }
  const s = sampler(width, height);
  const frameBytes = width * height * 3;
  const frames = [];
  await new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', ['-v', 'error', '-nostdin', '-noautorotate', '-i', file, '-map', '0:v:0', '-vf', vf, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
      { stdio: ['ignore', 'pipe', 'pipe'] });
    let pending = Buffer.alloc(0);
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
      while (pending.length >= frameBytes) {
        frames.push({ t_ms: (frames.length * 1000) / fps, sample: sampleFrame(s, pending, 3, width * 3) });
        pending = pending.subarray(frameBytes);
      }
    });
    child.stderr.on('data', (c) => { stderr += c; });
    child.on('error', (err) => reject(new YoinkError(`ffmpeg failed to start: ${err.message}`)));
    child.on('close', (code) => {
      if (code !== 0) reject(new YoinkError(`ffmpeg could not decode ${file}: ${stderr.trim().split('\n')[0] || `exit ${code}`}`));
      else if (pending.length) reject(new YoinkError('incomplete RGB frame from ffmpeg'));
      else resolve();
    });
  });
  return analyseFrameSamples(frames, { threshold, fps });
}

// ---- dispatch ----------------------------------------------------------------------------

// Any motion evidence: a trace file, a frames folder, a frames.json, an already analysed frames
// result, or a video.
export async function analyseMotion(file, opts = {}) {
  let st;
  try {
    st = fs.statSync(file);
  } catch {
    throw new YoinkError(`no such file or folder: ${file}`, 2);
  }
  if (st.isDirectory()) return analyseFramesDir(file, opts);
  if (/\.json$/i.test(file)) {
    const doc = readJson(file);
    if (Array.isArray(doc)) return analyseFramesDir(path.dirname(file), opts);
    if (doc?.how === 'cue') throw new YoinkError('Use cue readings as observations, not positional timing traces.');
    if (doc?.signal === 'distance-from-start' && ['frames', 'trace'].includes(doc.how) &&
        Array.isArray(doc.curve) && Number.isFinite(doc.duration_ms)) return { ...doc, fit: null };
    if (doc && (doc.how === 'trace' || Array.isArray(doc.samples))) return analyseTrace(doc);
    if (doc && doc.how === 'frames' && Array.isArray(doc.curve) && Number.isFinite(doc.duration_ms)) {
      return { how: 'frames', fps: doc.fps ?? null, start_ms: doc.start_ms ?? null, end_ms: doc.end_ms ?? null,
        duration_ms: doc.duration_ms, curve: doc.curve, fit: doc.fit ?? (doc.curve.length ? fitBezier(doc.curve) : null), approx: true };
    }
    if (doc && Array.isArray(doc.frames)) return analyseFramesDir(path.dirname(file), opts);
    throw new YoinkError(`${file} is neither a trace nor a frames file`);
  }
  return analyseVideo(file, opts);
}

export function describeFit(fit) {
  if (!fit) return 'none';
  const curve = fit.named || formatBezier(fit.bezier);
  return `${curve} (error ${fit.error}${fit.overshoot ? `, overshoot ${fit.overshoot}` : ''})`;
}

export default async function run(ctx) {
  const { flags, positionals } = parseArgs(ctx.argv, {
    flags: { out: 'string', fps: 'number', crop: 'string', cue: 'string', gate: 'string',
      'from-ms': 'number', 'to-ms': 'number', threshold: 'number', locate: 'boolean', anchors: 'string', write: 'boolean', json: 'boolean' },
  });
  if (positionals.length !== 1) throw new YoinkError('usage: Y motion <video | frames-dir | trace.json> [--out FILE]', 2);
  if (flags.fps !== undefined && !(flags.fps > 0)) throw new YoinkError('--fps must be a positive number', 2);
  const threshold = flags.threshold ?? 0.01;
  if (!(threshold > 0 && (flags.cue === undefined ? threshold < 1 : threshold <= 1))) throw new YoinkError('--threshold must be between 0 and 1', 2);
  const file = path.resolve(ctx.cwd, positionals[0]);
  if (flags.cue !== undefined) {
    if (flags.fps !== undefined || flags.write) throw new YoinkError('--cue uses presentation time and a separate output. Omit --fps and --write.', 2);
    const out = flags.out ? path.resolve(ctx.cwd, flags.out) : null;
    if (out && fs.existsSync(out)) throw new YoinkError('Choose a new file for the cue report.', 2);
    let report;
    try {
      report = await measureCue(file, { cue: flags.cue, crop: flags.crop, gate: flags.gate,
        from: flags['from-ms'], to: flags['to-ms'], threshold, locate: flags.locate, anchors: flags.anchors });
    } catch (err) { throw new YoinkError(err.message, 2); }
    if (out) {
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, JSON.stringify(report, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    }
    const { n, peak, median } = report.summary;
    emit(ctx, [
      `${n} frames on the presentation clock. Peak ${round(peak.value, 6)} at ${peak.t_ms} ms. Median ${round(median, 6)}.`,
      ...(peak.region ? [`Peak centroid (${peak.region.centroid_px.map((v) => round(v, 2)).join(', ')}) px.`] : []),
      ...(report.anchors ? [`Both anchors matched in ${report.samples.filter((s) => s.shift.relative_px).length} of ${n} samples.`] : []),
      `${report.episodes.length} ${report.episodes.length === 1 ? 'interval' : 'intervals'} at or above ${threshold}. Use --json for brackets and samples.`,
    ], report);
    return 0;
  }
  if (flags.locate || [flags.anchors, flags.gate, flags['from-ms'], flags['to-ms']].some((v) => v !== undefined)) {
    throw new YoinkError('--anchors, --locate, --gate, --from-ms and --to-ms require --cue.', 2);
  }
  const crop = parseCrop(flags.crop);

  const isTraceFile = /\.json$/i.test(file) && fs.existsSync(file) && fs.statSync(file).isFile();
  const result = await analyseMotion(file, { fps: flags.fps, crop, threshold });

  if (flags.write) {
    if (!isTraceFile || result.how !== 'trace') throw new YoinkError('--write only applies to a trace file', 2);
    const doc = readJson(file);
    writeJson(file, { ...doc, curve: result.curve, fit: result.fit, approx: false });
  }
  if (flags.out) writeJson(path.resolve(ctx.cwd, flags.out), result);

  const lines = [
    `${result.how}: duration ${result.duration_ms} ms, start ${result.start_ms ?? '-'} ms, end ${result.end_ms ?? '-'} ms`,
    `fit: ${describeFit(result.fit)}${result.easing ? `; declared ${result.easing}` : ''}`
      + (result.declared_fit_error !== undefined ? ` (fit deviates ${result.declared_fit_error})` : ''),
    result.approx ? `approximate: yes, from frames at ${result.fps ?? '?'} fps (to within one frame)` : 'approximate: no, exact from the trace',
  ];
  if (result.signal) lines.push('Returned to rest. The curve shows distance from the first sample.');
  if (!result.curve.length) lines.push('no motion found');
  emit(ctx, lines, result);
  return 0;
}
