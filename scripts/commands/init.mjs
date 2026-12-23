import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { formatScalar, parseYaml } from '../lib/yaml.mjs';
import { ensureDir, writeJson, writeText } from '../lib/fsx.mjs';
import { KINDS, isKebab, readTarget, skillDir, validateTarget, withDefaults } from '../lib/run.mjs';
import { emit } from '../lib/out.mjs';
import { writeInstruments } from './detect.mjs';

export const usage = `Y init <slug> [--name N] [--kind web|electron|native-mac|mobile] [--url U]... [--app /X.app]
             [--repo URL]... [--dir runs] [--json]
Creates <dir>/<slug>/ with a filled target.yaml, an empty ledger, claims, inventory and action
log, the run folders and a self-ignoring .gitignore, then runs detect. On an existing run it
changes nothing and says what is there.`;

const FOLDERS = ['reports', 'voice', 'taste', 'intent', 'api', 'raw', 'screens', 'parity', 'rubric'];

export function titleCase(slug) {
  return slug.split('-').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
}

function withComment(head, original) {
  const m = original.match(/\s#.*$/);
  if (!m) return head;
  const comment = m[0].trimStart();
  const col = m.index + m[0].length - comment.length;
  return head.length < col ? head.padEnd(col) + comment : `${head}  ${comment}`;
}

function topLine(lines, key) {
  const i = lines.findIndex((l) => l.startsWith(`${key}:`));
  if (i === -1) throw new Error(`templates/target.yaml has no top-level "${key}:" line`);
  return i;
}

function setScalar(text, key, value) {
  const lines = text.split('\n');
  const i = topLine(lines, key);
  lines[i] = withComment(`${key}: ${formatScalar(value)}`, lines[i]);
  return lines.join('\n');
}

// Replace a top-level list (inline or block) with the given values, keeping its comment.
function setList(text, key, values) {
  const lines = text.split('\n');
  const i = topLine(lines, key);
  let j = i + 1;
  while (j < lines.length && /^\s+-\s/.test(lines[j])) j++;
  const first = withComment(values.length ? `${key}:` : `${key}: []`, lines[i]);
  const items = values.map((v) => `  - ${formatScalar(v)}`);
  lines.splice(i, j - i, first, ...items);
  return lines.join('\n');
}

function setAppPath(text, appPath) {
  return text.replace(/^(app:\n[ \t]+path:)[ \t]*null([ \t]*#.*)?$/m, (_, head) => `${head} ${formatScalar(appPath)}`);
}

function setBundleId(text, id) {
  return text.replace(/^([ \t]+bundle_id:)[ \t]*null[ \t]*$/m, (_, head) => `${head} ${formatScalar(id)}`);
}

// CFBundleIdentifier from an app bundle's Info.plist. The plist may be XML or binary: plutil reads
// both on macOS; elsewhere only the XML form is understood. Null when it cannot be read.
export function readBundleId(appPath) {
  const plist = path.join(appPath, 'Contents', 'Info.plist');
  if (!fs.existsSync(plist)) return null;
  const ok = (id) => (/^[A-Za-z0-9.-]{3,200}$/.test(id) ? id : null);
  try {
    const xml = fs.readFileSync(plist, 'utf8');
    const m = xml.match(/<key>CFBundleIdentifier<\/key>\s*<string>([^<]+)<\/string>/);
    if (m) return ok(m[1].trim());
  } catch { /* fall through to plutil */ }
  if (process.platform !== 'darwin') return null;
  const r = spawnSync('/usr/bin/plutil', ['-extract', 'CFBundleIdentifier', 'raw', '-o', '-', plist], { encoding: 'utf8', timeout: 5000 });
  return r.status === 0 ? ok(String(r.stdout).trim()) : null;
}

export function renderTarget(template, { slug, name, kind, urls, app, repos }) {
  let text = template;
  text = setScalar(text, 'name', name);
  text = setScalar(text, 'slug', slug);
  text = setScalar(text, 'kind', kind);
  text = setList(text, 'urls', urls);
  text = setList(text, 'repos', repos);
  if (app) {
    text = setAppPath(text, app);
    const id = readBundleId(app);
    if (id) text = setBundleId(text, id);
  }
  return text;
}

function describe(runDir) {
  return fs.readdirSync(runDir).sort().map((f) => {
    const st = fs.statSync(path.join(runDir, f));
    return st.isDirectory() ? `${f}/` : f;
  });
}

export default async function run(ctx) {
  const { flags, positionals } = parseArgs(ctx.argv, {
    flags: {
      name: 'string', kind: 'string', url: 'list', app: 'string', repo: 'list', dir: 'string', json: 'boolean',
    },
  });
  if (positionals.length !== 1) throw new YoinkError('usage: Y init <slug> [--kind K] [--url U]... (see Y init --help)', 2);
  const slug = positionals[0];
  if (!isKebab(slug)) throw new YoinkError(`slug "${slug}" is not kebab-case (lower-case words joined by -)`, 2);
  const kind = flags.kind ?? 'web';
  if (!KINDS.includes(kind)) throw new YoinkError(`--kind must be one of ${KINDS.join(', ')}`, 2);

  const runDir = path.resolve(ctx.cwd, flags.dir ?? 'runs', slug);
  if (fs.existsSync(runDir) && fs.readdirSync(runDir).length > 0) {
    const entries = describe(runDir);
    emit(ctx, [`run already exists: ${runDir} (changed nothing)`, ...entries.map((e) => `  ${e}`)], {
      run: runDir, created: false, entries,
    });
    return 0;
  }

  const skill = ctx.skillDir || skillDir();
  const template = fs.readFileSync(path.join(skill, 'templates', 'target.yaml'), 'utf8');
  const app = flags.app ? path.resolve(ctx.cwd, flags.app) : null;
  const targetText = renderTarget(template, {
    slug,
    name: flags.name ?? titleCase(slug),
    kind,
    urls: flags.url,
    app,
    repos: flags.repo,
  });
  parseYaml(targetText);

  ensureDir(runDir);
  writeText(path.join(runDir, '.gitignore'), fs.readFileSync(path.join(skill, 'templates', 'gitignore-run'), 'utf8'));
  writeText(path.join(runDir, 'target.yaml'), targetText);
  for (const d of FOLDERS) ensureDir(path.join(runDir, d));
  writeText(path.join(runDir, 'actions.jsonl'), '');
  writeJson(path.join(runDir, 'claims.json'), { claims: [] });
  writeJson(path.join(runDir, 'parity-ledger.json'), { version: 1, target: slug, rows: [] });
  writeJson(path.join(runDir, 'screens', 'inventory.json'), { rows: [] });

  const target = readTarget(runDir);
  const { report } = await writeInstruments(runDir, target);
  const problems = validateTarget(withDefaults(target));
  const available = report.instruments.filter((i) => i.available).map((i) => i.name);

  const lines = [
    `created ${runDir}`,
    `instruments: ${available.length ? available.join(', ') : 'none found'}`,
  ];
  if (problems.length) lines.push(`target.yaml still needs: ${problems.join('; ')}`);
  lines.push('Find the official Help center with Y help-map next before studying the product.');
  lines.push('next: fill target.yaml, then run stage 0');
  emit(ctx, lines, { run: runDir, created: true, problems, instruments: available, next: 'fill target.yaml, then run stage 0' });
  return 0;
}
