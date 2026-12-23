import fs from 'node:fs';
import path from 'node:path';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { emit } from '../lib/out.mjs';
import { findSecrets, isBinary, lineAt, mask, scanText, scrubJson, scrubText } from '../lib/secrets.mjs';

export const usage = `Y scrub <path>... [--write] [--shapes] [--json]
Finds secrets in text, JSON and HAR files (folders are walked; .git, node_modules and .history are
skipped, binary files too) and prints file:line kind preview, exiting 1 if any. With --write it
redacts them in place and exits 0: JSON and HAR by structure (cookies dropped, sensitive headers,
query and fields redacted), other text by pattern. --shapes replaces JSON request and response
bodies in a HAR with their shape: the same keys, each value replaced by its type.`;

export const SKIP_DIRS = new Set(['.git', 'node_modules', '.history']);

export function walk(p, out = []) {
  let st;
  try {
    st = fs.lstatSync(p);
  } catch {
    throw new YoinkError(`no such file or folder: ${p}`, 2);
  }
  if (st.isSymbolicLink()) return out;
  if (st.isDirectory()) {
    for (const name of fs.readdirSync(p).sort()) {
      if (SKIP_DIRS.has(name)) continue;
      walk(path.join(p, name), out);
    }
  } else if (st.isFile()) {
    out.push(p);
  }
  return out;
}

function isJsonFile(file) {
  return /\.(json|har)$/i.test(file);
}

function lineOf(text, starts, value) {
  const needles = [JSON.stringify(String(value)).slice(1, -1), String(value)];
  for (const n of needles) {
    const at = n ? text.indexOf(n) : -1;
    if (at >= 0) return lineAt(starts, at);
  }
  return 1;
}

function lineStarts(text) {
  const s = [0];
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) s.push(i + 1);
  return s;
}

// What a write would change, and the new text. JSON goes through scrubJson so key-name rules and
// HAR structure apply; JSON that does not parse falls back to text patterns.
export function scrubFile(file, text, { shapes }) {
  if (isJsonFile(file)) {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = undefined;
    }
    if (parsed !== undefined) {
      const starts = lineStarts(text);
      const findings = [];
      const scrubbed = scrubJson(parsed, {
        shapes,
        onRedact: (kind, value) => findings.push({ file, line: lineOf(text, starts, value), kind, preview: mask(value) }),
      });
      const out = JSON.stringify(scrubbed, null, 2) + '\n';
      return { findings, text: findings.length || (shapes && out !== text) ? out : text };
    }
  }
  if (/\.jsonl$/i.test(file)) {
    const findings = [];
    const lines = text.split('\n').map((line, i) => {
      if (line.trim() === '') return line;
      let parsed;
      try {
        parsed = JSON.parse(line);
      } catch {
        for (const f of scanText(line, file)) findings.push({ ...f, line: i + 1 });
        return scrubText(line).text;
      }
      let hit = false;
      const scrubbed = scrubJson(parsed, {
        shapes,
        onRedact: (kind, value) => {
          hit = true;
          findings.push({ file, line: i + 1, kind, preview: mask(value) });
        },
      });
      return hit ? JSON.stringify(scrubbed) : line;
    });
    return { findings, text: lines.join('\n') };
  }
  return { findings: scanText(text, file), text: findSecrets(text).length ? scrubText(text).text : text };
}

export default async function run(ctx) {
  const { flags, positionals } = parseArgs(ctx.argv, {
    flags: { write: 'boolean', shapes: 'boolean', json: 'boolean' },
  });
  if (!positionals.length) throw new YoinkError('usage: Y scrub <path>... [--write] [--shapes]', 2);
  const files = positionals.flatMap((p) => walk(path.resolve(ctx.cwd, p)));

  const findings = [];
  const written = [];
  for (const file of files) {
    const buf = fs.readFileSync(file);
    if (isBinary(buf)) continue;
    const text = buf.toString('utf8');
    const shown = path.relative(ctx.cwd, file) || file;
    const r = scrubFile(shown, text, { shapes: flags.shapes });
    findings.push(...r.findings);
    // In place, not versioned: a .history copy would keep the very secret being removed.
    if (flags.write && r.text !== text) {
      fs.writeFileSync(file, r.text);
      written.push(shown);
    }
  }

  const lines = findings.map((f) => `${f.file}:${f.line} ${f.kind} ${f.preview}`);
  if (flags.write) {
    lines.push(`scrubbed ${findings.length} secret${findings.length === 1 ? '' : 's'} in ${written.length} file${written.length === 1 ? '' : 's'}`);
    emit(ctx, lines, { findings, written });
    return 0;
  }
  if (!findings.length) lines.push(`no secrets in ${files.length} file${files.length === 1 ? '' : 's'}`);
  emit(ctx, lines, { findings });
  return findings.length ? 1 : 0;
}
