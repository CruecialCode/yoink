import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmpDir } from './_helpers.mjs';
import { scaffold } from '../scripts/commands/scaffold.mjs';
import { lintLayers } from '../scripts/commands/lint-layers.mjs';
import { nativeTables } from '../scripts/lib/zgx.mjs';

test('zgx emits native tables, preserves the host and requires a screen', async () => {
  const root = tmpDir();
  const result = scaffold(root, { stack: 'zgx' });
  assert.equal(result.hints['clone.url'], null);
  assert.equal(result.written.some((rel) => /\.(?:js|mjs|html|css)$/.test(rel)), false);
  assert.equal(fs.existsSync(path.join(root, 'copy/strings.luau')), true);
  const screen = path.join(root, 'screens/home.luau');
  assert.deepEqual((await lintLayers(root)).errors, []);
  fs.writeFileSync(screen, 'return MyModule\n');
  assert.throws(() => scaffold(root, { stack: 'zgx' }), /not empty/);
  scaffold(root, { stack: 'zgx', force: true });
  assert.equal(fs.readFileSync(screen, 'utf8'), 'return MyModule\n');
  fs.unlinkSync(screen);
  assert.match((await lintLayers(root)).errors[0].message, /no native screen/);
});

test('Luau roles keep units and catalogue text cannot break out of a literal', () => {
  const t = nativeTables({ type: { 'body': { value: { size: '16px', weight: 500 } } } }, { 'string': '"é\\\n\r\0--' });
  assert.ok(t['tokens/roles.luau'].includes('["size"] = "16px"'));
  assert.ok(t['tokens/roles.luau'].includes('["weight"] = 500'));
  assert.ok(t['copy/strings.luau'].includes('"\\\"é\\\\\\010\\013\\000--"'));
});

test('a deliberate native fault exercises each layer and a Rust tag can close a seam', async () => {
  const root = tmpDir();
  scaffold(root, { stack: 'zgx' });
  fs.writeFileSync(path.join(root, 'seams.md'), '## Seams\n| id | status |\n|---|---|\n| store | applied |\n');
  fs.writeFileSync(path.join(root, 'yoink.clone.json'), '{"stack":"zgx","names_forbidden":["exampleco"]}');
  const bad = path.join(root, 'components/exampleco.luau');
  const host = path.join(root, 'behavior/adapters/host.rs');
  fs.writeFileSync(bad, [
    'local p = { label = "Buy", color = "#fe23ab", font_size = 10 }',
    'net.request(t("unknown"))',
  ].join('\n'));
  fs.writeFileSync(host, 'const IMAGE: &str = "assets/reference/banner.png";\n');
  const { errors } = await lintLayers(root);
  assert.deepEqual(errors.map((e) => e.rule).sort(), ['L1', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7']);
  fs.unlinkSync(bad);
  fs.writeFileSync(path.join(root, 'components/button.luau'), [
    '-- label = "Not live", fetch(), t("obsolete")',
    '--[=[ gap = 2, title = "Old title" ]=]',
    'local p = { label = t("app.title"), color = role.ink, font_size = type.body }',
    'local data = "http.request(--)"',
    'return p',
  ].join('\n'));
  fs.writeFileSync(host, '// YOINK-SEAM:store\n');
  assert.deepEqual((await lintLayers(root)).errors, []);
});
