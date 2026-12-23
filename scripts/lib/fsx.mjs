import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { YoinkError } from './errors.mjs';

export function exists(p) {
  return fs.existsSync(p);
}

export function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
  return p;
}

export function readJson(p, fallback) {
  let text;
  try {
    text = fs.readFileSync(p, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT' && arguments.length > 1) return fallback;
    if (err.code === 'ENOENT') throw new YoinkError(`missing file: ${p}`);
    throw err;
  }
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new YoinkError(`bad JSON in ${p}: ${err.message}`);
  }
}

export function utcStamp(date = new Date()) {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z').replace(/[-:]/g, '');
}

// Two versions of one file moved aside within the same second get -2, -3… stamp folders.
function historyPath(dir, name) {
  const base = path.join(dir, '.history', utcStamp());
  let candidate = base;
  for (let n = 2; fs.existsSync(path.join(candidate, name)); n++) candidate = `${base}-${n}`;
  return path.join(candidate, name);
}

// Versioned: different bytes move the old file to <dir>/.history/<stamp>/<name> first;
// identical bytes leave everything untouched, so reruns are idempotent.
function writeVersioned(p, buffer) {
  const dir = path.dirname(p);
  let old = null;
  try {
    old = fs.readFileSync(p);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  if (old && old.equals(buffer)) return { path: p, changed: false, history: null };
  ensureDir(dir);
  let history = null;
  if (old) {
    history = historyPath(dir, path.basename(p));
    ensureDir(path.dirname(history));
    fs.renameSync(p, history);
  }
  const tmp = `${p}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, buffer);
  fs.renameSync(tmp, p);
  return { path: p, changed: true, history };
}

export function writeJson(p, value) {
  return writeVersioned(p, Buffer.from(JSON.stringify(value, null, 2) + '\n', 'utf8'));
}

export function writeText(p, text) {
  return writeVersioned(p, Buffer.from(String(text), 'utf8'));
}

export function writeBytes(p, buffer) {
  return writeVersioned(p, Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer));
}

export function appendJsonl(p, obj) {
  ensureDir(path.dirname(p));
  fs.appendFileSync(p, JSON.stringify(obj) + '\n');
  return obj;
}

export function readJsonl(p) {
  let text;
  try {
    text = fs.readFileSync(p, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
  const out = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() === '') continue;
    try {
      out.push(JSON.parse(lines[i]));
    } catch (err) {
      throw new YoinkError(`bad JSON on line ${i + 1} of ${p}: ${err.message}`);
    }
  }
  return out;
}

export function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}
