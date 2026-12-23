import fs from 'node:fs';
import path from 'node:path';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { readJson, writeText } from '../lib/fsx.mjs';
import { findRun, readTarget, rel, skillDir } from '../lib/run.mjs';
import { emit } from '../lib/out.mjs';
import { STAGES, reportPath, stage as stageOf } from '../lib/stages.mjs';
import { stamp } from '../lib/version.mjs';

export const usage = `Y report <stage> [--run D] [--json]
Writes reports/stage-N.md from the template, with the run time, the depth from target.yaml, the
Yoink: field (version and commit) and one instruments row per instrument instruments.json lists as
available, Used left blank for you to fill. Never overwrites a report that exists.`;

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function renderReportSkeleton(template, { target, depth, at, yoink, instruments }) {
  const lines = template
    .replace(/<target>/g, target)
    .replace(/<UTC time>/g, at)
    .replace(/<skip \| light \| full>/g, depth)
    .replace(/<version> <commit> <date>/g, yoink)
    .split('\n');
  const i = lines.findIndex((l) => /^\|\s*-{3}/.test(l.trim()));
  if (i !== -1) lines.splice(i + 1, 0, ...instruments.map((name) => `| ${name} |  |  |`));
  return lines.join('\n');
}

export default async function run(ctx) {
  const { flags, positionals } = parseArgs(ctx.argv, { flags: { run: 'string', json: 'boolean' } });
  if (positionals.length !== 1) throw new YoinkError(`usage: Y report <stage>: a number or one of ${STAGES.map((s) => s.id).join(', ')}`, 2);
  let s;
  try {
    s = stageOf(positionals[0]);
  } catch {
    throw new YoinkError(`no stage "${positionals[0]}": one of ${STAGES.map((x) => `${x.n} (${x.id})`).join(', ')}`, 2);
  }
  const runDir = findRun(flags.run, ctx.cwd);
  const out = path.join(runDir, reportPath(s.id));
  const shown = rel(runDir, out);
  if (fs.existsSync(out)) {
    emit(ctx, [`${shown} exists; left as it is`], { path: shown, written: false });
    return 0;
  }
  const tplFile = path.join(skillDir(), 'templates', 'reports', path.basename(reportPath(s.id)));
  if (!fs.existsSync(tplFile)) throw new YoinkError(`no report template at ${rel(skillDir(), tplFile)}`);
  const target = readTarget(runDir);
  const inst = readJson(path.join(runDir, 'instruments.json'), null);
  const instruments = (Array.isArray(inst?.instruments) ? inst.instruments : []).filter((i) => isMap(i) && i.available).map((i) => String(i.name));
  const localInventory = path.join(runDir, 'raw', 'artifacts');
  if (s.id === 'build' && !instruments.includes('yoink-artifact') &&
      fs.lstatSync(path.dirname(localInventory), { throwIfNoEntry: false })?.isDirectory() &&
      fs.lstatSync(localInventory, { throwIfNoEntry: false })?.isDirectory() &&
      fs.readdirSync(localInventory).some((name) => /^pkg-[0-9a-f]{24}\.json$/.test(name))) {
    instruments.push('yoink-artifact');
  }
  const text = renderReportSkeleton(fs.readFileSync(tplFile, 'utf8'), {
    target: target.name || target.slug || path.basename(runDir),
    depth: target.depth?.[s.id] ?? 'full',
    at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    yoink: stamp(),
    instruments,
  });
  writeText(out, text);
  emit(ctx, [shown], { path: shown, written: true, instruments });
  return 0;
}
