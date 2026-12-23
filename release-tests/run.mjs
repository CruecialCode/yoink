import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export function sandbox(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'yoink lab '));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const file = (name) => join(cwd, name);
  const put = (name, bytes) => writeFileSync(file(name), bytes);
  const run = (skill, cmd, ...args) => {
    const script = fileURLToPath(
      new URL(
        '../skills/' + (skill ? 'yoink-' + skill : 'yoink') + '/scripts/' + cmd + '.mjs',
        import.meta.url
      )
    );
    return spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8', timeout: 30000 });
  };
  return { cwd, file, put, run };
}
