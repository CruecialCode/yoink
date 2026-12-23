import fs from 'node:fs';
import path from 'node:path';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { emit } from '../lib/out.mjs';
import { globToRegExp } from './check-secrets.mjs';

export const usage = `Y asar <app.asar> --list [--only <glob>]... [--json]
Y asar <app.asar> --extract <dir> [--only <glob>]... [--json]
Reads an Electron archive without Electron and never runs anything from it. --list prints every
file with its size; --extract writes them under <dir> (extract into the run's raw/). Paths that
would escape <dir> are refused; links are listed, never created or followed; files kept in
app.asar.unpacked are noted, not copied. --only takes *, ** and ?, and repeats.`;

// An index larger than this is not a real archive header; it guards against reading gigabytes.
const MAX_HEADER = 256 * 1024 * 1024;

function readAt(fd, position, length) {
  const buf = Buffer.alloc(length);
  let off = 0;
  while (off < length) {
    const n = fs.readSync(fd, buf, off, length - off, position + off);
    if (n === 0) break;
    off += n;
  }
  return off === length ? buf : null;
}

// Layout: a pickle of 4 bytes holding one uint32 (the header pickle's size), then the header
// pickle (uint32 payload size, int32 string length, the JSON index, padding to 4), then the data.
// Offsets in the index count from the end of the header pickle.
export function readArchive(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
  } catch (err) {
    throw new YoinkError(`cannot open ${file}: ${err.code || err.message}`, 2);
  }
  try {
    const size = fs.fstatSync(fd).size;
    const notAsar = (why) => new YoinkError(`${file} is not an ASAR archive: ${why}`);
    const head = readAt(fd, 0, 8);
    if (!head) throw notAsar('shorter than 8 bytes');
    if (head.readUInt32LE(0) !== 4) throw notAsar('bad size pickle');
    const headerSize = head.readUInt32LE(4);
    if (headerSize < 8 || headerSize > MAX_HEADER || 8 + headerSize > size) throw notAsar(`header size ${headerSize} does not fit the file`);
    const header = readAt(fd, 8, headerSize);
    const strLen = header.readInt32LE(4);
    if (strLen < 0 || 8 + strLen > headerSize) throw notAsar('header string does not fit its pickle');
    let index;
    try {
      index = JSON.parse(header.subarray(8, 8 + strLen).toString('utf8'));
    } catch (err) {
      throw notAsar(`header is not JSON (${err.message})`);
    }
    if (!index || typeof index.files !== 'object') throw notAsar('header has no files');
    return { file, size, dataStart: 8 + headerSize, entries: walk(index) };
  } finally {
    fs.closeSync(fd);
  }
}

// A name is one path segment: anything else (.., /, \, NUL, empty) is a crafted entry.
function badName(name) {
  return name === '' || name === '.' || name === '..' || /[/\\\0]/.test(name);
}

function walk(index) {
  const out = [];
  const visit = (node, parts) => {
    for (const name of Object.keys(node.files || {}).sort()) {
      const entry = node.files[name];
      const segs = [...parts, name];
      const p = segs.join('/');
      const unsafe = segs.some(badName);
      if (entry && typeof entry === 'object' && entry.files && typeof entry.files === 'object') {
        if (unsafe) out.push({ path: p, size: 0, unpacked: false, dir: true, unsafe });
        else visit(entry, segs);
        continue;
      }
      if (entry && typeof entry === 'object' && typeof entry.link === 'string') {
        out.push({ path: p, size: 0, unpacked: false, link: entry.link, unsafe });
        continue;
      }
      const e = entry && typeof entry === 'object' ? entry : {};
      out.push({
        path: p,
        size: Number(e.size) || 0,
        unpacked: e.unpacked === true,
        offset: e.offset === undefined ? null : Number(e.offset),
        unsafe,
      });
    }
  };
  visit(index, []);
  return out;
}

function matcher(globs) {
  if (!globs.length) return () => true;
  const res = globs.map(globToRegExp);
  return (p) => res.some((re) => re.test(p));
}

function listing(entries) {
  return entries.map((e) => {
    const item = { path: e.path, size: e.size, unpacked: e.unpacked };
    if (e.link !== undefined) item.link = e.link;
    return item;
  });
}

function insideDir(root, abs) {
  return abs.startsWith(root + path.sep);
}

// Refuses to write through a symlink that already sits in the destination: each parent must
// resolve inside the destination, and the file itself must not be a link.
function safeTarget(root, relPath) {
  const abs = path.resolve(root, ...relPath.split('/'));
  if (!insideDir(root, abs)) return null;
  let dir = root;
  for (const seg of relPath.split('/').slice(0, -1)) {
    dir = path.join(dir, seg);
    let st = null;
    try {
      st = fs.lstatSync(dir);
    } catch {}
    if (st && !st.isDirectory()) return null;
    if (!st) fs.mkdirSync(dir);
  }
  try {
    if (fs.lstatSync(abs).isSymbolicLink()) return null;
  } catch {}
  return abs;
}

// Any crafted entry anywhere refuses the whole extraction, before a byte is written, whether or
// not --only selects it.
function extract(archive, entries, destArg, cwd) {
  const dest = path.resolve(cwd, destArg);
  const unsafe = archive.entries.filter((e) => e.unsafe);
  if (unsafe.length) {
    throw new YoinkError(`refusing to extract: ${unsafe.length} entr${unsafe.length === 1 ? 'y' : 'ies'} would escape ${destArg}: ${unsafe.map((e) => JSON.stringify(e.path)).join(', ')}`);
  }
  for (const e of entries) {
    if (e.link !== undefined || e.unpacked) continue;
    if (e.offset === null || !Number.isFinite(e.offset) || e.offset < 0 || archive.dataStart + e.offset + e.size > archive.size) {
      throw new YoinkError(`refusing to extract: ${e.path} points outside the archive`);
    }
  }
  fs.mkdirSync(dest, { recursive: true });
  const root = fs.realpathSync(dest);
  const written = [];
  const unpacked = [];
  const links = [];
  const fd = fs.openSync(archive.file, 'r');
  try {
    for (const e of entries) {
      if (e.link !== undefined) {
        links.push({ path: e.path, link: e.link });
        continue;
      }
      if (e.unpacked) {
        unpacked.push(e.path);
        continue;
      }
      const abs = safeTarget(root, e.path);
      if (!abs) throw new YoinkError(`refusing to extract ${e.path}: it would be written outside ${destArg}`);
      const data = e.size ? readAt(fd, archive.dataStart + e.offset, e.size) : Buffer.alloc(0);
      fs.writeFileSync(abs, data, { mode: 0o644 });
      written.push(e.path);
    }
  } finally {
    fs.closeSync(fd);
  }
  return { dir: root, written, unpacked, links };
}

export default async function run(ctx) {
  const { flags, positionals } = parseArgs(ctx.argv, {
    flags: { list: 'boolean', extract: 'string', only: 'list', json: 'boolean' },
  });
  if (positionals.length !== 1) throw new YoinkError('usage: Y asar <app.asar> --list | --extract <dir>', 2);
  if (flags.list === (flags.extract !== undefined)) throw new YoinkError('give exactly one of --list or --extract <dir>', 2);
  const file = path.resolve(ctx.cwd, positionals[0]);
  const archive = readArchive(file);
  const keep = matcher(flags.only);
  const entries = archive.entries.filter((e) => !e.dir && keep(e.path));

  if (flags.list) {
    const items = listing(archive.entries.filter((e) => keep(e.path)));
    const w = Math.max(1, ...items.map((i) => String(i.size).length));
    const lines = items.map((i) => {
      if (i.link !== undefined) return `${'link'.padStart(w)}  ${i.path} -> ${i.link}`;
      return `${String(i.size).padStart(w)}  ${i.path}${i.unpacked ? '  (unpacked: in app.asar.unpacked)' : ''}`;
    });
    lines.push(`${items.length} entr${items.length === 1 ? 'y' : 'ies'}`);
    emit(ctx, lines, items);
    return 0;
  }

  const r = extract(archive, entries, flags.extract, ctx.cwd);
  const lines = [`extracted ${r.written.length} file${r.written.length === 1 ? '' : 's'} into ${r.dir}`];
  if (r.unpacked.length) lines.push(`skipped ${r.unpacked.length} unpacked (they live in app.asar.unpacked, beside the archive): ${r.unpacked.join(', ')}`);
  for (const l of r.links) lines.push(`link not created: ${l.path} -> ${l.link}`);
  emit(ctx, lines, { dir: r.dir, extracted: r.written, unpacked: r.unpacked, links: r.links });
  return 0;
}
