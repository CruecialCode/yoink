import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArgs } from '../lib/args.mjs';
import { YoinkError } from '../lib/errors.mjs';
import { writeJson } from '../lib/fsx.mjs';
import { emit } from '../lib/out.mjs';
import { findRun, skillDir } from '../lib/run.mjs';

export const usage = `Y coverage scan|check [--stage 1|7|8] [--run D] [--json]
Read the local HTML in recon/source-pages.json. Scan writes recon/source-index.json.
Check reads the originals again and compares recon/source-review.json with the live ledger.
Requires Python 3. See references/coverage.md. No network requests.`;

export function coverage(dir, action, stage, source = 'pages', extra = []) {
  const file = path.join(skillDir(), 'skills/yoink/scripts', source === 'help' ? 'helpmap.py' : 'coverage.py');
  const r = spawnSync('python3', ['-I', file, action, '--run', dir, '--stage', String(stage), ...extra],
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: 60000 });
  if (r.error || ![0, 1].includes(r.status) || !r.stdout) {
    throw new YoinkError(r.error?.message || r.stderr.trim() || 'coverage failed to read the source pages', 2);
  }
  return JSON.parse(r.stdout);
}

export default function run(ctx) {
  const { flags, positionals } = parseArgs(ctx.argv, { flags: { run: 'string', json: 'boolean', stage: 'number' } });
  const [action] = positionals;
  const stage = flags.stage ?? 7;
  if (positionals.length !== 1 || !['scan', 'check'].includes(action) || ![1, 7, 8].includes(stage)) {
    throw new YoinkError(usage, 2);
  }
  const dir = findRun(flags.run, ctx.cwd);
  const data = coverage(dir, action, stage);
  if (action === 'scan') {
    writeJson(path.join(dir, 'recon/source-index.json'), data);
    const all = data.pages.flatMap(p => p.items);
    emit(ctx, [`${data.pages.length} pages, ${all.length} observations to sort, ${all.filter(x => x.required).length} required`,
      ...data.errors], data);
    return data.errors.length ? 1 : 0;
  }
  emit(ctx, [Object.entries(data.counts).map(([k, n]) => n + ' ' + k).join(', '),
    ...data.issues.slice(0, 15), ...(data.issues.length > 15 ? ['See --json for all gaps.'] : [])], data);
  return data.ok ? 0 : 1;
}
