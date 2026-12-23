import fs from 'node:fs';
import path from 'node:path';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { readJson, readJsonl, writeJson, writeText } from '../lib/fsx.mjs';
import { findRun, loadTarget, paths, rel } from '../lib/run.mjs';
import { emit } from '../lib/out.mjs';

export const usage = `Y api build [--run D] [--json]
Reads every raw/net/*.jsonl that Y drive wrote and writes api/endpoints.json and api/README.md:
the API requests (fetch, XHR, event streams, JSON responses, and every non-GET) grouped by method
and path template, with query names, statuses, content types and merged body shapes. Numeric,
UUID and long hex path segments become :id. Values never appear.`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LONG_HEX = /^[0-9a-f]{16,}$/i;
const API_TYPES = new Set(['XHR', 'Fetch', 'EventSource', 'WebSocket']);

export function pathTemplate(pathname) {
  return String(pathname).split('/').map((seg) => {
    if (seg === '') return seg;
    let s = seg;
    try { s = decodeURIComponent(seg); } catch { /* keep as is */ }
    return /^\d+$/.test(s) || UUID.test(s) || LONG_HEX.test(s) ? ':id' : seg;
  }).join('/');
}

// Two shapes of the same endpoint merged: keys unioned, differing leaf types joined with |.
export function mergeShapes(a, b) {
  if (a === null || a === undefined) return b ?? null;
  if (b === null || b === undefined) return a;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (!a.length) return b;
    if (!b.length) return a;
    return [mergeShapes(a[0], b[0])];
  }
  const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  if (isObj(a) && isObj(b)) {
    const out = {};
    for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
      out[k] = k in a && k in b ? mergeShapes(a[k], b[k]) : (k in a ? a[k] : b[k]);
    }
    return out;
  }
  if (typeof a === 'string' && typeof b === 'string') {
    return [...new Set([...a.split('|'), ...b.split('|')])].sort().join('|');
  }
  return mergeShapes(typeof a === 'string' ? a : (Array.isArray(a) ? 'array' : 'object'), typeof b === 'string' ? b : (Array.isArray(b) ? 'array' : 'object'));
}

function isApi(line) {
  if (API_TYPES.has(line.type)) return true;
  if (/json/i.test(line.mime || '')) return true;
  return !['GET', 'HEAD', 'OPTIONS'].includes(String(line.method || 'GET').toUpperCase());
}

export function buildEndpoints(lines) {
  const groups = new Map();
  for (const line of lines) {
    if (!line || !line.url || !isApi(line)) continue;
    let u;
    try {
      u = new URL(line.url);
    } catch {
      continue;
    }
    const method = String(line.method || 'GET').toUpperCase();
    const tpl = pathTemplate(u.pathname);
    const key = `${method} ${u.origin}${tpl}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        method, origin: u.origin, path: tpl, count: 0, query: new Set(), statuses: new Set(), content_types: new Set(),
        types: new Set(), request_headers: new Set(), scenarios: new Set(), request_shape: null, response_shape: null,
      };
      groups.set(key, g);
    }
    g.count++;
    for (const n of u.searchParams.keys()) g.query.add(n);
    if (line.status !== null && line.status !== undefined) g.statuses.add(line.status);
    if (line.mime) g.content_types.add(line.mime);
    if (line.type) g.types.add(line.type);
    if (line.scenario) g.scenarios.add(line.scenario);
    for (const h of line.request_headers || []) g.request_headers.add(String(h).toLowerCase());
    g.request_shape = mergeShapes(g.request_shape, line.request_shape ?? null);
    g.response_shape = mergeShapes(g.response_shape, line.shape ?? null);
  }
  const sortedList = (s) => [...s].sort((a, b) => (typeof a === 'number' ? a - b : String(a).localeCompare(String(b))));
  return [...groups.values()]
    .map((g) => ({
      method: g.method, path: g.path, origin: g.origin, count: g.count, query: sortedList(g.query),
      statuses: sortedList(g.statuses), content_types: sortedList(g.content_types), types: sortedList(g.types),
      request_headers: sortedList(g.request_headers), request_shape: g.request_shape, response_shape: g.response_shape,
      scenarios: sortedList(g.scenarios),
    }))
    .sort((a, b) => a.origin.localeCompare(b.origin) || a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
}

function readme(endpoints, sources) {
  const lines = ['# API', '', `Built by \`Y api build\` from ${sources.length} network log${sources.length === 1 ? '' : 's'} (${sources.map((s) => `\`${s}\``).join(', ') || 'none'}).`,
    'Shapes only: keys and types, never values. Path segments that are numbers, UUIDs or long hex are `:id`.', ''];
  if (!endpoints.length) {
    lines.push('No API requests were seen: no fetch or XHR, no JSON responses and no writes.', '');
    return lines.join('\n');
  }
  lines.push('| Method | Path | Query | Status | Seen |', '|---|---|---|---|---|');
  for (const e of endpoints) {
    lines.push(`| ${e.method} | \`${e.path}\` | ${e.query.map((q) => `\`${q}\``).join(' ') || ''} | ${e.statuses.join(' ')} | ${e.count} |`);
  }
  lines.push('');
  for (const e of endpoints) {
    lines.push(`## ${e.method} ${e.path}`, '', `Origin ${e.origin}. ${e.content_types.join(', ') || 'no content type'}. Seen ${e.count} time${e.count === 1 ? '' : 's'}${e.scenarios.length ? ` in ${e.scenarios.join(', ')}` : ''}.`, '');
    if (e.request_shape) lines.push('Request body:', '', '```json', JSON.stringify(e.request_shape, null, 2), '```', '');
    if (e.response_shape) lines.push('Response body:', '', '```json', JSON.stringify(e.response_shape, null, 2), '```', '');
  }
  return lines.join('\n');
}

export default async function run(ctx) {
  const { flags, positionals } = parseArgs(ctx.argv, { flags: { run: 'string', json: 'boolean' } });
  if (positionals[0] !== 'build' || positionals.length !== 1) throw new YoinkError('usage: Y api build [--run D]', 2);
  const runDir = findRun(flags.run, ctx.cwd);
  const target = loadTarget(runDir);
  const p = paths(runDir, target);
  const netDir = path.join(p.raw, 'net');
  const files = fs.existsSync(netDir) ? fs.readdirSync(netDir).filter((f) => f.endsWith('.jsonl')).sort() : [];
  const lines = files.flatMap((f) => readJsonl(path.join(netDir, f)));
  const endpoints = buildEndpoints(lines);
  const sources = files.map((f) => rel(runDir, path.join(netDir, f)));
  const file = path.join(p.api, 'endpoints.json');
  const old = readJson(file, null);
  const body = { built_at: null, sources, requests: lines.length, endpoints };
  body.built_at = old && JSON.stringify({ ...old, built_at: null }) === JSON.stringify(body) ? old.built_at : new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  writeJson(file, body);
  writeText(path.join(p.api, 'README.md'), readme(endpoints, sources));
  emit(ctx, [
    `api: ${endpoints.length} endpoint${endpoints.length === 1 ? '' : 's'} from ${lines.length} request${lines.length === 1 ? '' : 's'} in ${files.length} log${files.length === 1 ? '' : 's'} -> ${rel(runDir, file)}`,
    ...endpoints.map((e) => `  ${e.method.padEnd(6)} ${e.path}  ${e.statuses.join(' ')}  x${e.count}`),
  ], { endpoints: endpoints.length, requests: lines.length, file: rel(runDir, file), readme: rel(runDir, path.join(p.api, 'README.md')) });
  return 0;
}
