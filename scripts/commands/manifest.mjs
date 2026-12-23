import fs from 'node:fs';
import path from 'node:path';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { appendJsonl, readJson, readJsonl, sha256File, writeJson } from '../lib/fsx.mjs';
import { findRun, forbiddenNames, loadTarget, rel, sideDir } from '../lib/run.mjs';
import { emit, note } from '../lib/out.mjs';
import { neutralName } from './scaffold.mjs';

export const usage = `Y manifest [--side source|clone] [--run D] [--json]
Y manifest add --kind shot|motion|probe --file F [--screen S --state T | --name N] --viewport V
               [--instrument NAME] [--side source|clone] [--run D] [--json]
Rebuilds manifest.json and copy.json from captures.jsonl: the latest capture per id wins, a
capture whose file is gone is dropped with a warning, PNG sizes are read from the files. Reports
coverage against inventory.json (captured, n/a, blocked, still planned); exits 0 either way.
add registers a capture made by another instrument (cua-driver, REA, ffmpeg), then rebuilds.`;

export function capturesPath(runDir, side) {
  return path.join(sideDir(runDir, side), 'captures.jsonl');
}

function stamp() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function registerCapture(runDir, side, capture) {
  const entry = { ...capture };
  if (!entry.ts) entry.ts = stamp();
  appendJsonl(capturesPath(runDir, side), entry);
  return entry;
}

// Width and height from the IHDR chunk, without decoding: bytes 16 to 24 of any PNG.
export function pngSize(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const head = Buffer.alloc(24);
    const n = fs.readSync(fd, head, 0, 24, 0);
    if (n < 24 || head.readUInt32BE(0) !== 0x89504e47 || head.toString('latin1', 12, 16) !== 'IHDR') return null;
    return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
  } finally {
    fs.closeSync(fd);
  }
}

export function kebabWords(text, max = 5) {
  const words = String(text).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .split(/[^a-z0-9]+/).filter(Boolean).slice(0, max);
  return words.length ? words.join('-') : 'text';
}

// Every distinct visible string across the side's text files, with keys that never change once
// assigned: <first screen seen on>.<kebab of the first five words>, -2, -3… on collision. A key
// never carries the product's name: each forbidden word becomes "product" (as scaffold does), and
// an existing key that carries one is migrated, with the change pushed to `renamed`.
export function buildCopy(runDir, shots, existing, forbidden = [], renamed = []) {
  const keyByText = new Map();
  const used = new Set();
  const old = (existing?.strings || []).filter((s) => s && typeof s.key === 'string' && typeof s.text === 'string');
  for (const s of old) if (neutralName(s.key, forbidden) === s.key) used.add(s.key);
  for (const s of old) {
    if (keyByText.has(s.text)) continue;
    let key = s.key;
    const neutral = neutralName(s.key, forbidden);
    if (neutral !== s.key) {
      key = neutral;
      for (let n = 2; used.has(key); n++) key = `${neutral}-${n}`;
      renamed.push({ from: s.key, to: key });
    }
    keyByText.set(s.text, key);
    used.add(key);
  }
  const byText = new Map();
  for (const shot of shots) {
    if (!shot.text) continue;
    const list = readJson(path.join(runDir, shot.text), null);
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const text = typeof item?.text === 'string' ? item.text.trim() : '';
      if (!text) continue;
      let entry = byText.get(text);
      if (!entry) {
        entry = { key: null, text, role: item.role ?? null, seen_in: [], screen: shot.screen || String(shot.id).split('.')[0] };
        byText.set(text, entry);
      }
      if (!entry.seen_in.includes(shot.id)) entry.seen_in.push(shot.id);
    }
  }
  const strings = [];
  for (const entry of byText.values()) {
    let key = keyByText.get(entry.text);
    if (!key) {
      const base = neutralName(`${kebabWords(entry.screen, 8)}.${kebabWords(entry.text)}`, forbidden);
      key = base;
      for (let n = 2; used.has(key); n++) key = `${base}-${n}`;
      used.add(key);
    }
    strings.push({ key, text: entry.text, role: entry.role, seen_in: entry.seen_in });
  }
  return { strings };
}

function coverage(runDir, side, ids) {
  const inv = readJson(path.join(sideDir(runDir, 'source'), 'inventory.json'), { rows: [] });
  const rows = Array.isArray(inv?.rows) ? inv.rows : [];
  const out = { captured: 0, na: 0, blocked: 0, planned: [] };
  const warnings = [];
  for (const row of rows) {
    if (!row || !row.id) continue;
    if (row.status === 'n/a') { out.na++; continue; }
    if (row.status === 'blocked') { out.blocked++; continue; }
    if (ids.has(row.id)) { out.captured++; continue; }
    if (row.status === 'captured' && side === 'source') warnings.push(`inventory row ${row.id} says captured but no capture has that id`);
    out.planned.push(row.id);
  }
  return { coverage: out, warnings };
}

const SHOT_KEYS = ['kind', 'id', 'screen', 'state', 'viewport', 'file', 'url', 'route', 'width', 'height', 'dpr', 'clip', 'text', 'instrument', 'scenario', 'step', 'ts', 'sha256'];

export function buildManifest(runDir, side = 'source', { write = true } = {}) {
  const dir = sideDir(runDir, side);
  const all = readJsonl(capturesPath(runDir, side));
  const latest = new Map();
  for (const c of all) {
    if (!c || !c.id || !c.kind) continue;
    latest.delete(c.id);
    latest.set(c.id, c);
  }
  const warnings = [];
  const shots = [];
  const motion = [];
  const probes = [];
  const viewports = new Set();
  // Captured screen.state pairs, so an inventory row for a state counts on any viewport.
  const ids = new Set();
  for (const c of latest.values()) {
    const abs = c.file ? path.resolve(runDir, c.file) : null;
    if (!abs || !fs.existsSync(abs)) {
      warnings.push(`dropped ${c.id}: ${c.file || 'no file'} is missing`);
      continue;
    }
    const entry = { ...c };
    if (c.viewport) viewports.add(c.viewport);
    if (c.kind === 'shot') {
      const size = pngSize(abs);
      if (!size) {
        warnings.push(`dropped ${c.id}: ${c.file} is not a PNG`);
        continue;
      }
      entry.width = size.width;
      entry.height = size.height;
      entry.sha256 = sha256File(abs);
      if (entry.text && !fs.existsSync(path.resolve(runDir, entry.text))) {
        warnings.push(`${c.id}: text file ${entry.text} is missing`);
        entry.text = null;
      }
      const ordered = {};
      for (const k of SHOT_KEYS) if (k in entry) ordered[k] = entry[k];
      for (const k of Object.keys(entry)) if (!(k in ordered)) ordered[k] = entry[k];
      shots.push(ordered);
      if (c.screen && c.state) ids.add(`${c.screen}.${c.state}`);
    } else if (c.kind === 'motion') {
      motion.push(entry);
      if (c.name) ids.add(c.name);
    } else if (c.kind === 'probe') {
      probes.push(entry);
      if (c.name) ids.add(c.name);
    } else {
      warnings.push(`skipped ${c.id}: unknown kind ${c.kind}`);
      continue;
    }
    ids.add(c.id);
  }
  const cov = coverage(runDir, side, ids);
  warnings.push(...cov.warnings);

  const manifestPath = path.join(dir, 'manifest.json');
  const old = readJson(manifestPath, null);
  const manifest = {
    side, built_at: null, viewports: [...viewports],
    shots, motion, probes,
    coverage: cov.coverage,
  };
  // Keep the old stamp when nothing else changed, so a rebuild is idempotent.
  const same = old && JSON.stringify({ ...old, built_at: null }) === JSON.stringify(manifest);
  manifest.built_at = same ? old.built_at : stamp();

  const copyPath = path.join(dir, 'copy.json');
  let forbidden = [];
  try {
    forbidden = forbiddenNames(loadTarget(runDir));
  } catch { /* no readable target.yaml: nothing to neutralise */ }
  const renamed = [];
  const copy = buildCopy(runDir, shots, readJson(copyPath, null), forbidden, renamed);
  for (const r of renamed) warnings.push(`copy key ${r.from} renamed to ${r.to}: a key never carries the product's name`);
  if (write) {
    writeJson(manifestPath, manifest);
    writeJson(copyPath, copy);
  }
  return { ...manifest, warnings, copy, path: manifestPath, copyPath };
}

function summary(runDir, m) {
  const c = m.coverage;
  return [
    `manifest (${m.side}): ${m.shots.length} shots, ${m.motion.length} motion, ${m.probes.length} probes, ${m.copy.strings.length} strings -> ${rel(runDir, m.path)}`,
    `coverage: ${c.captured} captured, ${c.na} n/a, ${c.blocked} blocked, ${c.planned.length} planned${c.planned.length ? ` (${c.planned.slice(0, 8).join(', ')}${c.planned.length > 8 ? ', …' : ''})` : ''}`,
  ];
}

function jsonOut(runDir, m) {
  return {
    side: m.side, manifest: rel(runDir, m.path), copy: rel(runDir, m.copyPath),
    shots: m.shots.length, motion: m.motion.length, probes: m.probes.length, strings: m.copy.strings.length,
    coverage: m.coverage, warnings: m.warnings,
  };
}

async function add(ctx, flags, runDir) {
  const side = flags.side || 'source';
  const kind = flags.kind;
  if (!['shot', 'motion', 'probe'].includes(kind)) throw new YoinkError('--kind must be shot, motion or probe', 2);
  if (!flags.file) throw new YoinkError('missing --file', 2);
  if (!flags.viewport) throw new YoinkError('missing --viewport', 2);
  const abs = path.resolve(ctx.cwd, flags.file);
  if (!fs.existsSync(abs)) throw new YoinkError(`no file at ${flags.file}`, 2);
  const relPath = rel(runDir, abs);
  if (relPath.startsWith('../') || path.isAbsolute(relPath)) {
    throw new YoinkError(`${flags.file} is outside the run: copy it into ${rel(process.cwd(), sideDir(runDir, side)) || 'the run'} first`, 2);
  }
  const base = { kind, viewport: flags.viewport, file: relPath, instrument: flags.instrument || 'manual' };
  let capture;
  if (kind === 'shot') {
    if (!flags.screen || !flags.state) throw new YoinkError('a shot needs --screen and --state', 2);
    const size = pngSize(abs);
    if (!size) throw new YoinkError(`${flags.file} is not a PNG`, 2);
    capture = {
      kind, id: `${flags.screen}.${flags.state}.${flags.viewport}`, screen: flags.screen, state: flags.state,
      viewport: flags.viewport, file: relPath, url: null, route: null, width: size.width, height: size.height,
      dpr: null, clip: null, text: null, instrument: base.instrument, sha256: sha256File(abs),
    };
  } else {
    if (!flags.name) throw new YoinkError(`a ${kind} needs --name`, 2);
    capture = { kind, id: `${flags.name}.${flags.viewport}`, name: flags.name, ...base };
    if (kind === 'motion') {
      let how = fs.statSync(abs).isDirectory() ? 'frames' : 'video';
      let duration = null;
      let easing = null;
      if (/\.json$/i.test(abs) && fs.statSync(abs).isFile()) {
        const m = readJson(abs, {});
        how = m.how || 'trace';
        duration = typeof m.duration_ms === 'number' ? m.duration_ms : null;
        easing = m.easing ?? m.fit?.named ?? null;
      }
      Object.assign(capture, { how, duration_ms: duration, easing });
    }
  }
  const entry = registerCapture(runDir, side, capture);
  const m = buildManifest(runDir, side);
  for (const w of m.warnings) note(`yoink: warning: ${w}`);
  emit(ctx, [`registered ${entry.kind} ${entry.id}`, ...summary(runDir, m)], { registered: entry, ...jsonOut(runDir, m) });
  return 0;
}

export default async function run(ctx) {
  const { flags, positionals } = parseArgs(ctx.argv, {
    flags: {
      side: 'string', run: 'string', json: 'boolean', kind: 'string', file: 'string', screen: 'string',
      state: 'string', name: 'string', viewport: 'string', instrument: 'string',
    },
  });
  if (flags.side && !['source', 'clone'].includes(flags.side)) throw new YoinkError('--side must be source or clone', 2);
  const runDir = findRun(flags.run, ctx.cwd);
  if (positionals[0] === 'add') return add(ctx, flags, runDir);
  if (positionals.length) throw new YoinkError(`unknown argument "${positionals[0]}" (Y manifest --help)`, 2);
  const m = buildManifest(runDir, flags.side || 'source');
  for (const w of m.warnings) note(`yoink: warning: ${w}`);
  emit(ctx, summary(runDir, m), jsonOut(runDir, m));
  return 0;
}
