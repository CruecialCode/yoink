// The review queue: candidate tells found in sources, waiting for a person. Never read by the scan.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseYaml } from '../yaml.mjs';
import { YoinkError } from '../errors.mjs';

// A sentence names a tell when it carries a strong cue, or a weak one together with a word for
// who made the thing. "default" and "generic" alone appear in every design article and matched
// hundreds of sentences on a first run; "the default look of every AI landing page" is a tell.
export const STRONG_CUES = [/\bgiveaways?\b/i, /\btells?\b/i, /\bscreams?\b/i, /\bhallmarks?\b/i, /\bslop\b/i,
  /\bai[- ]generated\b/i, /\bvibe[- ]cod(?:ed|ing)\b/i];
export const WEAK_CUES = [/\bdefaults?\b/i, /\bgeneric\b/i, /\bclich[eé]s?\b/i, /\bevery\b/i, /\balways\b/i];
export const MAKER_CUES = [/\bAI\b/, /\bLLMs?\b/, /\bmodels?\b/i, /\bgenerated\b/i, /\bchatgpt\b/i, /\bagents?\b/i];
export const CUES = [...STRONG_CUES, ...WEAK_CUES];
export const MIN_SENTENCE = 20;
export const MAX_SENTENCE = 400;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…' };

export function stripMarkup(text) {
  return String(text)
    .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/?(?:p|div|li|ul|ol|h[1-6]|br|tr|td|th|section|article|header|footer|blockquote|pre)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
      if (e[0] === '#') {
        const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : m;
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    // Markdown tables: the separator row goes; each cell long enough to say something is its own line.
    .replace(/^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*:?-*:?\s*$/gm, '')
    .replace(/^\s*\|(.*)\|\s*$/gm, (m, cells) => cells.split('|').map((c) => c.trim()).filter((c) => c.length >= MIN_SENTENCE).join('\n'))
    // Markdown marks that are not words.
    .replace(/^\s{0,3}(?:#{1,6}\s+|[-*+]\s+|\d+\.\s+|>\s*)/gm, '')
    .replace(/[*_`]{1,3}/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
}

export function sentences(text) {
  const out = [];
  for (const block of stripMarkup(text).split(/\n\s*\n|\n(?=\s*\S)/)) {
    const flat = block.replace(/\s+/g, ' ').trim();
    if (!flat) continue;
    for (const s of flat.split(/(?<=[.!?])\s+(?=["“‘(]?[A-Z0-9])/)) out.push(s.trim());
  }
  return out;
}

export function normalise(s) {
  return String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function namesATell(s) {
  if (s.length < MIN_SENTENCE || s.length > MAX_SENTENCE) return false;
  if (STRONG_CUES.some((re) => re.test(s))) return true;
  return WEAK_CUES.some((re) => re.test(s)) && MAKER_CUES.some((re) => re.test(s));
}

export function queueId(excerpt) {
  return `q-${crypto.createHash('sha256').update(normalise(excerpt)).digest('hex').slice(0, 8)}`;
}

export function readQueue(dir) {
  const file = path.join(dir, 'queue.yaml');
  if (!fs.existsSync(file)) return [];
  const doc = parseYaml(fs.readFileSync(file, 'utf8'));
  const list = doc && Array.isArray(doc.queue) ? doc.queue : null;
  if (!list) throw new YoinkError(`${file}: expected "queue:" with a list`);
  return list;
}

// Quote a scalar when it would not read back as the same plain string: it contains ": " or " #",
// starts with a special character or a quote, or looks like a number, boolean or null.
export function yamlScalar(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  const s = String(v);
  const special = s === '' || s !== s.trim() || /^[-?:,[\]{}#&*!|>'"%@`~]/.test(s) || /:\s|:$|\s#|["'\n\r\t]/.test(s) ||
    /^(?:null|true|false|~|yes|no|on|off)$/i.test(s) || /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(s);
  return special ? JSON.stringify(s) : s;
}

const QUEUE_KEYS = ['id', 'source', 'excerpt', 'found_at', 'status', 'area', 'entry', 'reason'];

export function serialiseQueue(items) {
  if (!items.length) return 'queue: []\n';
  const lines = ['queue:'];
  for (const it of items) {
    const keys = [...QUEUE_KEYS.filter((k) => it[k] !== undefined && it[k] !== null), ...Object.keys(it).filter((k) => !QUEUE_KEYS.includes(k) && it[k] !== undefined && it[k] !== null)];
    keys.forEach((k, i) => lines.push(`${i === 0 ? '  - ' : '    '}${k}: ${yamlScalar(it[k])}`));
  }
  return lines.join('\n') + '\n';
}

// Atomic write without .history: the catalog lives in git, which keeps its history.
export function writeCatalogFile(file, text) {
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

export function skeletonEntry({ area, hash, excerpt, source }) {
  return [
    '',
    `  - id: ${area}-todo-${hash}`,
    '    name: TODO',
    `    looks_like: ${yamlScalar(excerpt)}`,
    '    collapses_to: TODO',
    '    severity: TODO',
    '    intentional_when: TODO',
    '    detect:',
    '      - kind: judge',
    '        question: TODO',
    '    sources:',
    `      - ${yamlScalar(source)}`,
    '',
  ].join('\n');
}
