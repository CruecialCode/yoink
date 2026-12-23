import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { readJson } from '../lib/fsx.mjs';
import { findRun, loadTarget, paths, rel, skillDir } from '../lib/run.mjs';
import { emit, note } from '../lib/out.mjs';

export const usage = `Y restraint [--clone-url URL] [--fresh] [--run D] [--json]
The noise budget: compares the counts in taste/measure/digest.json (the source) with
parity/measure/digest.json (the clone). A missing digest, --fresh or --clone-url triggers a new
measurement of the clone at --clone-url (default clone.url). A breach is
smaller smallest text, or more text sizes, text styles, colours, bordered elements, pills, shadows
or animations. Breaches listed under "## Accepted breaches" in seams.md (the clone's or the run's)
as "- <metric>: <reason>" are reported as accepted. Exit 1 on any unaccepted breach.`;

// direction: 'min' breaches when the clone is lower, 'max' when it is higher.
export const METRICS = [
  ['min_text_px', 'min'],
  ['text_sizes', 'max'],
  ['text_styles', 'max'],
  ['colors', 'max'],
  ['bordered', 'max'],
  ['pills', 'max'],
  ['shadows', 'max'],
  ['animations', 'max'],
];

const metricKey = (s) => String(s).trim().toLowerCase().replace(/[`*]/g, '').replace(/[\s-]+/g, '_');

// "- text_sizes: the new sidebar needs one more size" under "## Accepted breaches".
export function acceptedBreaches(text) {
  const out = new Map();
  let inSection = false;
  for (const line of String(text || '').split('\n')) {
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      inSection = /^accepted breaches\b/i.test(h[2].trim());
      continue;
    }
    if (!inSection) continue;
    const m = /^\s*[-*]\s+([^:]+?)\s*:\s*(.*)$/.exec(line);
    if (m && !/^\(none\)$/i.test(m[1].trim())) out.set(metricKey(m[1]), m[2].trim());
  }
  return out;
}

export function restraintTable(sourceCounts, cloneCounts, accepted = new Map()) {
  return METRICS.map(([metric, dir]) => {
    const source = sourceCounts?.[metric];
    const clone = cloneCounts?.[metric];
    const row = { metric, source: source ?? null, clone: clone ?? null };
    if (!Number.isFinite(source) || !Number.isFinite(clone)) return { ...row, verdict: 'unknown', reason: 'not measured on both sides' };
    const breach = dir === 'min' ? clone < source : clone > source;
    if (!breach) return { ...row, verdict: 'ok' };
    if (accepted.has(metric)) return { ...row, verdict: 'accepted', reason: accepted.get(metric) };
    return { ...row, verdict: 'breach' };
  });
}

// The clone is measured at the same path and viewport the source digest records.
async function measureClone(runDir, sourceDigest, cloneUrl, outDir) {
  if (!cloneUrl) throw new YoinkError('to measure parity/measure/digest.json, set clone.url in target.yaml or pass --clone-url');
  let url = cloneUrl;
  try {
    const src = new URL(sourceDigest?.meta?.url);
    url = new URL(src.pathname + src.search, cloneUrl).href;
  } catch {
    // the source digest has no usable URL: measure the clone's root
  }
  const res = await fetch(url, { signal: AbortSignal.timeout(3000), redirect: 'manual' }).catch(() => null);
  await res?.body?.cancel();
  if (!res) throw new YoinkError(`the clone does not answer at ${url}: start it (clone.start) or pass --clone-url`);
  if (res.status >= 400) throw new YoinkError(`the clone returned HTTP ${res.status} at ${url}`);
  const args = [path.join(skillDir(), 'scripts', 'yoink.mjs'), 'measure', url, '--side', 'clone', '--out', outDir, '--run', runDir];
  const vp = sourceDigest?.meta?.viewport?.id;
  if (vp) args.push('--viewport', vp);
  const r = spawnSync(process.execPath, args, { stdio: ['ignore', 'ignore', 'inherit'] });
  if (r.status !== 0) throw new YoinkError(`Y measure --side clone failed (exit ${r.status})`);
}

export default async function run(ctx) {
  const { flags } = parseArgs(ctx.argv, { flags: { 'clone-url': 'string', fresh: 'boolean', run: 'string', json: 'boolean' } });
  const runDir = findRun(flags.run, ctx.cwd);
  const target = loadTarget(runDir);
  const P = paths(runDir, target);
  const sourceFile = path.join(P.measure, 'digest.json');
  const source = readJson(sourceFile, null);
  if (!source) throw new YoinkError(`no ${rel(runDir, sourceFile)}: measure the source first (Y measure)`);
  if (!source.counts) throw new YoinkError(`${rel(runDir, sourceFile)} has no counts`);

  const cloneOut = path.join(P.parity, 'measure');
  const cloneFile = path.join(cloneOut, 'digest.json');
  if (!fs.existsSync(cloneFile) || flags['clone-url'] || flags.fresh) {
    await measureClone(runDir, source, flags['clone-url'] ?? target.clone.url, cloneOut);
  } else {
    note('yoink: comparing the saved clone measurement. Use --fresh to measure the current build.');
  }
  const clone = readJson(cloneFile, null);
  if (!clone?.counts) throw new YoinkError(`${rel(runDir, cloneFile)} has no counts`);

  const accepted = new Map();
  for (const file of [path.join(P.clone, 'seams.md'), P.seams]) {
    if (!fs.existsSync(file)) continue;
    for (const [k, v] of acceptedBreaches(fs.readFileSync(file, 'utf8'))) if (!accepted.has(k)) accepted.set(k, v);
  }
  const rows = restraintTable(source.counts, clone.counts, accepted);
  const breaches = rows.filter((r) => r.verdict === 'breach').length;
  const acceptedCount = rows.filter((r) => r.verdict === 'accepted').length;

  const w = [6, 6, 5];
  for (const r of rows) {
    w[0] = Math.max(w[0], r.metric.length);
    w[1] = Math.max(w[1], String(r.source ?? '-').length);
    w[2] = Math.max(w[2], String(r.clone ?? '-').length);
  }
  const line = (a, b, c, d) => `${a.padEnd(w[0])}  ${b.padStart(w[1])}  ${c.padStart(w[2])}  ${d}`;
  const lines = [line('metric', 'source', 'clone', 'verdict')];
  for (const r of rows) {
    lines.push(line(r.metric, String(r.source ?? '-'), String(r.clone ?? '-'), r.verdict + (r.verdict === 'accepted' && r.reason ? `: ${r.reason}` : '')));
  }
  lines.push(breaches ? `${breaches} breach${breaches === 1 ? '' : 'es'}: the clone is noisier than the source`
    : `within budget${acceptedCount ? ` (${acceptedCount} accepted breach${acceptedCount === 1 ? '' : 'es'})` : ''}`);
  emit(ctx, lines, { rows, breaches, accepted: acceptedCount, pass: breaches === 0 });
  return breaches ? 1 : 0;
}
