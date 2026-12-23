import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from '../lib/args.mjs';
import { YoinkError } from '../lib/errors.mjs';
import { readJson, writeJson } from '../lib/fsx.mjs';
import { emit } from '../lib/out.mjs';
import { findRun, readTarget } from '../lib/run.mjs';
import { coverage } from './coverage.mjs';
import { checkReason } from '../lib/reasons.mjs';

export const usage = `Y help-map scan|check [--stage 1|7|8] [--run D] [--json]
Y help-map next [--article KEY]... [--collection KEY]... [--row ID] [--linked] [--all] [--stage 7|8] [--run D] [--json]
Scan writes recon/help-index.json. Check rereads the sources and defaults to stage 8.
Use --stage 1 for discovery or --stage 7 for the specification.
Next lists open actions and demonstrations. Use --json for source text.
Use a URL, canonical key or unique ID. Without an inventory, next starts discovery.
Repeat selectors to combine sources. Add --all to include reviewed material.
Article and collection lookups show neighboring articles. Add --linked to queue them too.
See references/coverage.md. Requires Python 3. No network requests.`;

export function helpTarget(target) {
  return Array.isArray(target?.urls) && target.urls.some(s => {
    try {
      const { hostname, pathname } = new URL(s);
      return /^(help|support|helpcenter|docs|kb|guide|learn|knowledgebase)\./i.test(hostname) ||
        /(?:^|\.)(zendesk\.com|intercom\.help|freshdesk\.com)$/i.test(hostname) ||
        /\/(?:help|help-center|helpcenter|support|docs|documentation|knowledge-base|kb)(?:\/|$)/i.test(pathname);
    } catch { return false; }
  });
}

export const missingHelp = 'Capture the Help pages in recon/help-pages.json and run Y help-map scan.';

// Full software studies must account for official support material even
// when intake only names an app. An unavailable site is still an inventory.
export function discovery(dir, target) {
  if (helpTarget(target)) return { error: missingHelp };
  if (!['web', 'native-mac', 'electron', 'mobile'].includes(target?.kind)) return {};
  let record;
  try {
    record = readJson(path.join(dir, 'recon/help-search.json'), null);
  } catch { /* Report a missing or incomplete search without quoting raw input. */ }
  const entries = [record?.none_found, record?.official, record?.search];
  const normalize = value => typeof value === 'string'
    ? value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim() : '';
  const lines = entries.map(normalize);
  const specific = text => !checkReason(text, { requireLetter: true });
  if (lines.every((line, i) => line.split(' ').length >= 4 && specific(line) && specific(entries[i])) &&
      new Set(lines).size === 3) {
    return { searched: true };
  }
  const message = 'Find the official Help center. Inspect product navigation, support links and public documentation. ' +
    'Run Y help-map next. If none exists, record the searches in recon/help-search.json.';
  return target.depth?.team && target.depth.team !== 'full' ? { warning: message } : { error: message };
}

export function location(item) {
  if (!item) return '';
  const where = item.lines ? ' lines ' + item.lines.join('–') : '';
  const media = item.media ? ' media ' + item.media.map(m => m.position).join(',') : '';
  return (item.article || item.page || item.kind) + where + media;
}

export default function run(ctx) {
  const { flags, positionals, rest } = parseArgs(ctx.argv, { flags: {
    run: 'string', json: 'boolean', stage: 'number', article: 'list', collection: 'list', row: 'string', all: 'boolean', linked: 'boolean',
  } });
  const [action] = positionals;
  const next = action === 'next';
  const stage = flags.stage ?? (action === 'scan' ? 1 : 8);
  const extra = [
    ...flags.article.map(v => '--article=' + v), ...flags.collection.map(v => '--collection=' + v),
    ...(flags.row !== undefined ? ['--row=' + flags.row] : []), ...(flags.all ? ['--all'] : []),
    ...(flags.linked ? ['--linked'] : []),
  ];
  if (positionals.length !== 1 || rest.length || !['scan', 'check', 'next'].includes(action) ||
      (flags.linked && !flags.article.length && !flags.collection.length) ||
      (!next && extra.length) || [...flags.article, ...flags.collection, flags.row ?? 'any'].some(s => !s.trim()) ||
      !(next ? [7, 8] : [1, 7, 8]).includes(stage)) {
    throw new YoinkError(usage, 2);
  }
  const dir = findRun(flags.run, ctx.cwd);
  if (!fs.existsSync(path.join(dir, 'recon/help-pages.json'))) {
    const target = readTarget(dir);
    const state = discovery(dir, target);
    const reason = state.error || state.warning || missingHelp;
    const message = state.searched ? 'Official Help search recorded. Recheck on a new release.' : 'No Help discovery required.';
    if (action === 'check' && !state.error) {
      const warnings = state.warning ? [state.warning] : [];
      emit(ctx, state.warning ? ['Warning · ' + state.warning] : [message],
        { ok: true, stage, searched: !!state.searched, counts: {}, issues: [], warnings });
      return 0;
    }
    if (!next || flags.article.length || flags.collection.length || flags.row !== undefined) throw new YoinkError(reason, 2);
    const queue = !state.error && !state.warning ? [] : [{ kind: 'discovery', reason, searches: [
      'Inspect the product footer, Help menu, official site and support links.',
      'Search for the product name with Help, support, documentation and distinctive feature names.',
      'Check public sitemaps, Help Center collections, search results and embedded lessons.',
    ] }];
    const first = queue[0];
    emit(ctx, first ? [reason, ...first.searches, missingHelp] : [message],
      { stage: 1, queue, open: queue.length, ...state });
    return 0;
  }
  const data = coverage(dir, action, stage, 'help', extra);
  if (action === 'scan') writeJson(path.join(dir, 'recon/help-index.json'), data);
  const lines = ['Whole run · ' + Object.entries(data.counts).map(([k, n]) => n + ' ' + k).join(', ')];
  if (next) {
    lines.push(`Selected sources · ${data.open} open · ${data.queue.length} listed · Y help-map check gates the full run`);
    for (const item of data.queue.slice(0, 8)) {
      const hint = (item.action || '').replace(/[\p{Cc}]/gu, ' ');
      lines.push(`${location(item)} · ${item.reason} · ${hint.slice(0, 156)}`);
    }
    if (data.queue.length > 8) lines.push('Use --json for every item and its source.');
    if (data.followups?.length) {
      lines.push(`Linked articles · ${data.followups.length} · ${flags.linked ? 'available and blocked included' : 'use --linked to add to queue'}`);
      for (const item of data.followups.slice(0, 8)) {
        const label = [item.article, item.state, item.title].filter(Boolean).join(' · ');
        lines.push(label.replace(/[\p{Cc}\p{Cf}]/gu, ' ').slice(0, 192));
      }
      if (data.followups.length > 8) lines.push('Use --json to see all links and their sources.');
    }
    if (!data.queue.length && data.issues.length) lines.push('First run gap · ' + data.issues[0]);
  } else {
    if (data.outside_sitemap) lines.push(data.outside_sitemap.length + ' articles outside the sitemap');
    lines.push(...data.issues.slice(0, 15));
    if (data.issues.length > 15) lines.push('Use --json for all gaps.');
    if (stage >= 7 && data.issues.length) lines.push('Run Y help-map next for source text, media and open actions.');
  }
  for (const warning of data.warnings ?? []) lines.push('Warning · ' + warning);
  emit(ctx, lines, data);
  return !next && data.issues.length ? 1 : 0;
}
