import { parseArgs } from '../lib/args.mjs';
import { emit } from '../lib/out.mjs';
import { stamp, yoinkVersion } from '../lib/version.mjs';

export const usage = `Y version [--json]     which Yoink is running
Prints the version, commit, commit date, folder, origin, branch, whether tracked files are
modified, and whether auto-update is on (off when not a git checkout, YOINK_NO_UPDATE is set, or
there are local changes).`;

export function autoUpdate(v) {
  if (!v.git) return { on: false, reason: 'not a git checkout' };
  if (process.env.YOINK_NO_UPDATE === '1') return { on: false, reason: 'YOINK_NO_UPDATE' };
  if (v.dirty) return { on: false, reason: 'local changes' };
  return { on: true, reason: null };
}

export default async function run(ctx) {
  parseArgs(ctx.argv, { flags: { json: 'boolean' } });
  const v = yoinkVersion(ctx.skillDir);
  const auto = autoUpdate(v);
  const head = v.git ? `yoink ${v.version} (${v.short}, ${v.date})` : `yoink ${v.version} (no-git)`;
  emit(ctx, [
    head,
    `path: ${v.path}`,
    `origin: ${v.origin ?? 'none'}`,
    `branch: ${v.branch ?? (v.git ? 'detached' : 'none')}`,
    `dirty: ${v.git ? (v.dirty ? 'yes' : 'no') : 'n/a'}`,
    `auto-update: ${auto.on ? 'on' : `off (${auto.reason})`}`,
  ], { ...v, stamp: stamp(v), auto_update: auto });
  return 0;
}
