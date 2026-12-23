import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync, readdirSync, symlinkSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sandbox } from './run.mjs';

const script = fileURLToPath(new URL('../install.mjs', import.meta.url));
function project(t) {
  const { file, cwd } = sandbox(t);
  const install = (agent, ...args) =>
    spawnSync(process.execPath, [script, agent, cwd, ...args], {
      cwd,
      encoding: 'utf8',
      env: { HOME: cwd, PATH: '' }
    });
  return { file, cwd, install };
}
test('an offline install previews, copies, runs the installed skill and repeats without changes', (t) => {
  const { file, cwd, install } = project(t);
  const preview = install('codex');
  assert.equal(preview.status, 0, preview.stderr);
  assert.equal(readdirSync(cwd).length, 0);
  assert.match(preview.stdout, /12/);
  for (const [agent, dir] of [
    ['codex', '.agents'],
    ['claude-code', '.claude']
  ]) {
    const result = install(agent, '--apply');
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /0 of 7569/);
    assert.equal(readdirSync(file(dir + '/skills')).length, 12);
    assert.ok(existsSync(file(dir + '/skills/yoink-ui/scripts/lib/cdp.mjs')));
    const second = install(agent, '--apply');
    assert.equal(second.status, 0, second.stderr);
    assert.match(second.stdout, /12 unchanged/);
  }
});
test('an edited or redirected destination stops all copies before the first write', (t) => {
  const { file, cwd, install } = project(t);
  assert.equal(install('not-an-agent', '--apply').status, 2);
  assert.equal(install('codex', '--yes').status, 2);
  const top = file('.agents/skills');
  mkdirSync(file('.agents/skills/yoink-writing'), { recursive: true });
  const mine = file('.agents/skills/yoink-writing/SKILL.md');
  writeFileSync(mine, 'my version');
  const collision = install('codex', '--apply');
  assert.equal(collision.status, 2);
  assert.match(collision.stderr, /yoink-writing/);
  assert.deepEqual(readdirSync(top), ['yoink-writing']);
  assert.equal(readFileSync(mine, 'utf8'), 'my version');
  if (process.platform !== 'win32') {
    symlinkSync(cwd, file('.claude'), 'dir');
    assert.equal(install('claude-code', '--apply').status, 2);
    assert.ok(!existsSync(file('skills')));
  }
});
test('a core install stands alone and can grow into the full set', (t) => {
  const { file, install } = project(t);
  const preview = install('codex', '--core');
  assert.equal(preview.status, 0, preview.stderr);
  assert.match(preview.stdout, /1 to add, 0 unchanged/);
  assert.ok(!existsSync(file('.agents')));
  const installed = install('codex', '--core', '--apply');
  assert.equal(installed.status, 0, installed.stderr);
  assert.deepEqual(readdirSync(file('.agents/skills')), ['yoink']);
  assert.ok(existsSync(file('.agents/skills/yoink/references/sources.md')));
  assert.match(installed.stdout, /0 of 7569/);
  assert.doesNotMatch(installed.stdout, /yoink-setup/);
  const all = install('codex', '--apply');
  assert.equal(all.status, 0, all.stderr);
  assert.match(all.stdout, /11 to add, 1 unchanged/);
  for (const flag of ['--core', '--apply']) {
    assert.equal(install('codex', flag, flag).status, 2);
  }
});
test('selecting just Yoink keeps the conflict check and leaves companions alone', (t) => {
  const { file, install } = project(t);
  const root = '.claude/skills/';
  mkdirSync(file(root + 'yoink-writing'), { recursive: true });
  const mine = file(root + 'yoink-writing/SKILL.md');
  writeFileSync(mine, 'keep this');
  const result = install('claude-code', '--apply', '--core');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(mine, 'utf8'), 'keep this');
  const core = file(root + 'yoink/SKILL.md');
  writeFileSync(core, 'earlier edition');
  const again = install('claude-code', '--core', '--apply');
  assert.equal(again.status, 2);
  assert.match(again.stderr, /Existing copies differ: yoink/);
  assert.equal(readFileSync(core, 'utf8'), 'earlier edition');
});

test('the linked checkout advertises Yoink once and the offline copy exposes that same portable method', (t) => {
  const source = fileURLToPath(new URL('../', import.meta.url));
  const { file, install } = project(t);
  const fromRoot = (name) => readFileSync(source + name, 'utf8');
  const entries = ['SKILL.md', ...readdirSync(source + 'skills', { recursive: true })
    .filter((name) => name.endsWith('SKILL.md')).map((name) => 'skills/' + name)];
  assert.deepEqual(entries.filter((path) => /^name: yoink$/m.test(fromRoot(path))), ['SKILL.md']);
  const guide = fromRoot('skills/yoink/method.md');
  assert.match(guide, /^name: yoink$/m);
  const result = install('codex', '--core', '--apply');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(file('.agents/skills/yoink/SKILL.md'), 'utf8'), guide);
  assert.ok(!existsSync(file('.agents/skills/yoink/method.md')));
  assert.match(install('codex', '--core', '--apply').stdout, /1 unchanged/);
});
