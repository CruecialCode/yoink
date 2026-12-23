// A material can ship without ever being used. Keep a question, a competing
// explanation and the observed difference together, pinned to their bytes.
import fs from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { measureCue } from '../../skills/yoink-motion/scripts/cue.mjs';
import { YoinkError } from './errors.mjs';
import { findSecrets } from './secrets.mjs';
import { isKebab } from './run.mjs';
import { pngSize, decodePng } from './png.mjs';

function requireThat(condition, message) {
  if (!condition) throw new YoinkError(message);
}
const mib = 1024 * 1024;
const prose = (s) => typeof s === 'string' && s.trim().length >= 10 && s.length <= 512;
const bounded = (a, n) => Array.isArray(a) && a.length <= n;

function fingerprint(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const hash = createHash('sha256');
    const buffer = Buffer.alloc(mib);
    const initial = fs.fstatSync(fd);
    let bytes = 0;
    while (bytes < initial.size) {
      const n = fs.readSync(fd, buffer, 0, Math.min(buffer.length, initial.size - bytes), null);
      requireThat(n > 0, 'evidence truncated during read');
      hash.update(buffer.subarray(0, n));
      bytes += n;
    }
    requireThat(fs.fstatSync(fd).ctimeMs === initial.ctimeMs, 'evidence changed during read');
    return hash.digest('hex');
  } finally {
    fs.closeSync(fd);
  }
}

// Inspect packet times only. Never ask ffprobe to identify a playlist,
// open a URL or resolve external media references.
function clock(file) {
  const r = spawnSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-protocol_whitelist',
      'file',
      '-f',
      'mov',
      '-enable_drefs',
      '0',
      '-select_streams',
      'v:0',
      '-show_entries',
      'packet=pts_time,duration_time',
      '-of',
      'json',
      '-i',
      file,
    ],
    { encoding: 'utf8', maxBuffer: 24 * mib, timeout: 30000 }
  );
  requireThat(r.status === 0 && !r.stderr, 'need ffprobe and a bounded, local MP4 or MOV with video timestamps');
  const { packets } = JSON.parse(r.stdout);
  requireThat(
    packets?.length && packets.every((p) => Number.isFinite(Number(p.pts_time))),
    'clip is missing presentation timestamps'
  );
  // ffprobe prints microseconds. Use the cue clock at a half-open
  // boundary even when binary floating point would land just below it.
  const times = packets.map((p) => Math.round(Number(p.pts_time) * 1e6) / 1000).sort((a, b) => a - b);
  const end = packets.reduce(
    (n, p) => Math.max(n, (Number(p.pts_time) + (Number(p.duration_time) || 0)) * 1000),
    times.at(-1)
  );
  return { times, end };
}

function rea(record, a, row) {
  requireThat(
    /^ev_[0-9a-f]{64}$/.test(a.evidence_id) &&
      record?.evidence_id === a.evidence_id &&
      typeof record.normalized_result === 'object' &&
      record.normalized_result &&
      typeof record.operation === 'string' &&
      /^[a-z0-9_-]{1,80}$/i.test(record.operation),
    'need a matching, complete REA Evidence record and evidence_id'
  );
  const result = record.normalized_result;
  let tie = 'unbound';
  if (record.operation === 'inspect_plist') {
    const keys = ['CFBundleIdentifier', 'CFBundleVersion', 'CFBundleShortVersionString'];
    const found = keys.filter((k) => row.identity?.[k] !== undefined);
    requireThat(
      found.includes(keys[0]) && found.length >= 2 && found.every((k) => result.value?.[k] === row.identity[k]),
      'plist identity or version differs from the cited Info.plist'
    );
    tie = 'bundle-version';
  } else if (record.subject?.sha256) {
    requireThat(record.subject.sha256 === row.sha256, 'REA subject digest disagrees with the cited file');
    tie = 'file-bytes';
  }
  // Retain the record and its limitations at their original location.
  // Opaque diagnostic text, environment and raw payloads stay out of links.
  return {
    evidence_id: a.evidence_id,
    operation: record.operation,
    tie,
    limitations: Array.isArray(record.limitations) ? record.limitations.length : null,
  };
}

function probe(record, o) {
  requireThat(
    typeof o.pointer === 'string' &&
      o.pointer.startsWith('/') &&
      !/~(?![01])/.test(o.pointer) &&
      (['string', 'number', 'boolean'].includes(typeof o.equals) || o.equals === null),
    'probe needs a JSON pointer and scalar equals value'
  );
  for (const token of o.pointer.slice(1).split('/')) {
    const key = token.replaceAll('~1', '/').replaceAll('~0', '~');
    requireThat(record && typeof record === 'object' && Object.hasOwn(record, key), 'probe pointer does not resolve');
    record = record[key];
  }
  requireThat(record === o.equals, 'probe observation differs from the recorded value');
}

// A reading qualifies the clip it came from. Recreate the entire trace
// before trusting a scalar. A repeated report still counts as one clip.
async function verifyCue(file, observation, report, timing, seen) {
  requireThat(
    report?.how === 'cue' && report.clock === 'presentation_ms' && report.sha256 === timing.sha256,
    'cue report must come from this exact recording'
  );
  requireThat(
    isDeepStrictEqual(report.window_ms, [timing.from_ms, timing.to_ms]),
    'measure the cited window explicitly with --from-ms and --to-ms'
  );
  requireThat(
    typeof observation.equals === 'number' && Number.isFinite(observation.equals),
    'cite a numeric cue reading with pointer and equals'
  );
  probe(report, observation);
  if (seen.has(observation.ref)) return;
  requireThat(seen.size < 12, 'split the study into at most 12 distinct cue reports per plan');
  let repeated;
  try {
    repeated = await measureCue(file, {
      cue: report.cue,
      crop: report.crop.join(','),
      gate: report.gate?.join(','),
      from: timing.from_ms,
      to: timing.to_ms,
      threshold: report.threshold,
      locate: report.locate,
      anchors: report.anchors?.join(','),
    });
  } catch {
    throw new YoinkError('cannot repeat the cue reading. Check the report, ffmpeg and ffprobe');
  }
  requireThat(
    repeated.samples.length === timing.samples && isDeepStrictEqual(report, repeated),
    'cue report differs from the repeat measurement. Check the clip, clock and decoder'
  );
  seen.add(observation.ref);
}

export async function prove(plan, id, inventory, fileFor, read) {
  requireThat(
    plan?.inventory === id && bounded(plan.questions, 64) && plan.questions.length,
    'use this inventory ID and 1–64 questions in the plan'
  );
  requireThat(!findSecrets(JSON.stringify(plan)).length, 'remove private values from the study plan');
  const files = new Map(),
    clocks = new Map(),
    readings = new Set(),
    questions = [],
    seen = new Set();
  let remaining = 1024 * mib;
  function pin(name) {
    if (files.has(name)) return files.get(name);
    requireThat(
      typeof name === 'string' && /^(raw|screens)\//.test(name) && !name.startsWith('raw/artifacts/'),
      'put the original evidence in raw/ or screens/'
    );
    const file = fileFor(name);
    const size = fs.statSync(file).size;
    requireThat(
      size > 0 && size <= remaining && files.size < 128,
      'need nonempty evidence within 128 files and 1 GiB per plan'
    );
    remaining -= size;
    const item = { ref: name, sha256: fingerprint(file) };
    files.set(name, item);
    return item;
  }
  for (const q of plan.questions) {
    requireThat(isKebab(q?.id) && !seen.has(q.id) && q.id.length <= 80, 'give each question a unique kebab-case ID');
    seen.add(q.id);
    for (const key of ['question', 'declared', 'unknown', 'next']) requireThat(prose(q[key]), q.id + ' needs ' + key);
    requireThat(
      bounded(q.rows, 40) &&
        q.rows.length &&
        new Set(q.rows).size === q.rows.length &&
        q.rows.every((r) => Number.isInteger(r) && inventory.rows[r - 1]?.row === r),
      q.id + ' must cite 1–40 distinct rows in this inventory'
    );
    const analyses = [],
      observations = [];
    requireThat(bounded(q.analyses ?? [], 12), q.id + ' has too many analysis records');
    for (const a of q.analyses || []) {
      requireThat(
        a?.kind === 'rea' && q.rows.includes(a.row) && prose(a.limit),
        'cite the REA row and its most relevant limitation'
      );
      const { sha256 } = pin(a.ref);
      analyses.push({
        row: a.row,
        ref: a.ref,
        sha256,
        limit: a.limit,
        ...rea(read(a.ref, 16), a, inventory.rows[a.row - 1]),
      });
    }
    const base = {
      id: q.id,
      rows: q.rows,
      question: q.question,
      declared: q.declared,
      unknown: q.unknown,
      next: q.next,
      analyses,
    };
    if (q.status === 'open') {
      requireThat(!q.observations?.length && !q.inference, 'use paired status to record an interpretation');
      questions.push({ ...base, status: 'open' });
      continue;
    }
    requireThat(
      q.status === 'paired' &&
        prose(q.inference) &&
        prose(q.alternative) &&
        q.inference.trim() !== q.alternative.trim() &&
        bounded(q.observations, 12) &&
        q.observations.length >= 2,
      q.id + ' needs two explanations and at least two observed cases, or leave it open'
    );
    for (const number of q.rows) {
      const row = inventory.rows[number - 1];
      const owner = row.owner ? inventory.rows[row.owner - 1] : row;
      requireThat(owner.sha256, q.id + ' cites an unread file. Increase the read budget or leave it open');
    }
    if (q.expect !== undefined) {
      requireThat(prose(q.expect) && !/[\r\n]/.test(q.expect), q.id + ' needs a one-line behavioral expectation');
      base.expect = q.expect;
    }
    const cases = new Set();
    for (const o of q.observations) {
      requireThat(isKebab(o?.case) && !cases.has(o.case) && prose(o.note), 'name each distinct observed case');
      cases.add(o.case);
      const { sha256 } = pin(o.ref);
      const record = { case: o.case, kind: o.kind, note: o.note, ref: o.ref, sha256 };
      requireThat(o.cue === undefined || o.kind === 'clip', 'only a clip can carry a cue reading');
      if (o.kind === 'clip') {
        const [from, to] = [o.from_ms, o.to_ms];
        if (!clocks.has(sha256)) clocks.set(sha256, clock(fileFor(o.ref)));
        const { times, end } = clocks.get(sha256);
        requireThat(
          Number.isFinite(from) &&
            Number.isFinite(to) &&
            from >= times[0] - 0.001 &&
            to > from &&
            to <= end + 0.001 &&
            times.some((t) => t >= from && t < to),
          'empty or out-of-range clip interval'
        );
        Object.assign(record, { from_ms: from, to_ms: to, samples: times.filter((t) => t >= from && t < to).length });
        if (o.cue !== undefined) {
          const item = pin(o.cue?.ref);
          const doc = read(item.ref, 8);
          await verifyCue(fileFor(o.ref), o.cue, doc, record, readings);
          record.cue = {
            ...item, pointer: o.cue.pointer, value: o.cue.equals,
            channel: doc.cue, crop: doc.crop, gate: doc.gate,
          };
        }
      } else if (o.kind === 'shot') {
        const image = fileFor(o.ref);
        requireThat(fs.statSync(image).size <= 64 * mib, 'PNG exceeds 64 MiB');
        const bytes = fs.readFileSync(image);
        const size = pngSize(bytes);
        requireThat(size.width * size.height <= 16 * 1024 * 1024, 'PNG exceeds 16 megapixels');
        const pixels = createHash('sha256').update(decodePng(bytes).data).digest('hex');
        requireThat(
          !observations.some((p) => p.pixels === pixels && p.width === size.width && p.height === size.height),
          're-encoded copies of the same pixels cannot count twice'
        );
        Object.assign(record, size, { pixels });
      } else if (o.kind === 'probe') {
        const doc = read(o.ref, 8);
        requireThat(
          doc?.how !== 'cue' || doc.clock !== 'presentation_ms',
          'attach a cue report to its source clip so the same observation cannot count twice'
        );
        probe(doc, o);
        record.pointer = o.pointer;
      } else requireThat(false, 'use clip, shot or probe evidence');
      for (const prior of observations.filter((p) => p.sha256 === sha256))
        requireThat(
          prior.kind === o.kind &&
            ((o.kind === 'probe' && prior.pointer !== record.pointer) ||
              (o.kind === 'clip' && (record.from_ms >= prior.to_ms || prior.from_ms >= record.to_ms))),
          'the same observation cannot count twice'
        );
      observations.push(record);
    }
    questions.push({ ...base, status: 'paired', observations, inference: q.inference, alternative: q.alternative });
  }
  return { questions, files: [...files.values()] };
}

export function validatePins(record, fileFor) {
  const issues = [];
  let remaining = 1024 * mib;
  requireThat(bounded(record.files, 128), 'too many evidence files');
  for (const item of record.files) {
    try {
      const file = fileFor(item.ref);
      remaining -= fs.statSync(file).size;
      if (remaining < 0 || fingerprint(file) !== item.sha256) issues.push('evidence changed since pairing');
    } catch {
      issues.push('missing or unsafe paired evidence');
    }
  }
  return issues;
}
