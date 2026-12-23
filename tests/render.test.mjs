import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { readJson } from '../scripts/lib/fsx.mjs';
import { decodePng } from '../scripts/lib/png.mjs';
import { pageFolderName } from '../scripts/commands/render.mjs';
import { NO_CHROME, startSite, siteRun, yoinkAsync } from './_browser.mjs';
import { tmpDir } from './_helpers.mjs';

const CHILD_TMP = tmpDir('yoink-cli-tmp-');
const ENV = { TMPDIR: CHILD_TMP };
const ours = () => spawnSync('pgrep', ['-f', CHILD_TMP], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean);
test.after(() => fs.rmSync(CHILD_TMP, { recursive: true, force: true }));

test('page folder names: host and path as kebab', () => {
  assert.equal(pageFolderName('https://www.studio.example/work/Case-Study_2?x=1'), 'studio-example-work-case-study-2');
  assert.equal(pageFolderName('http://127.0.0.1:4173/'), '127-0-0-1-4173');
});

test('render on the fixture', { skip: NO_CHROME, concurrency: true }, async (t) => {
  const site = await startSite();
  try {
    await Promise.all([
      t.test('an app shell: the fetched HTML lacks the text, the rendered files have it, media largest first', async () => {
        const fetched = await (await fetch(`${site.url}/shell`)).text();
        assert.ok(!fetched.includes('Studio notes'), 'the content arrives by script after load');
        const run = siteRun(site.url);
        const r = await yoinkAsync(['render', `${site.url}/shell?ref=abc123`, '--run', run, '--json'], { env: ENV });
        assert.equal(r.code, 0, r.stderr);
        const out = JSON.parse(r.stdout);
        assert.equal(out.out, `raw/pages/${pageFolderName(site.url)}-shell`);
        assert.deepEqual(out.warnings, []);
        const dir = path.join(run, out.out);
        const text = fs.readFileSync(path.join(dir, 'text.txt'), 'utf8').split('\n');
        assert.deepEqual(text.slice(0, 4), ['# Studio notes', '## How the work was made',
          'Every screen in this case study was drawn by hand first, then rebuilt in code by the same two people, so the type and the spacing never drifted apart between the sketch and the product.',
          '### Credits']);
        const dom = fs.readFileSync(path.join(dir, 'dom.html'), 'utf8');
        assert.match(dom, /^<!doctype html>/);
        assert.match(dom, /<h1>Studio notes<\/h1>/);
        const png = decodePng(fs.readFileSync(path.join(dir, 'full.png')));
        assert.equal(png.width, 1024);
        const media = readJson(path.join(dir, 'media.json'));
        assert.deepEqual(Object.keys(media), ['images', 'videos', 'audio', 'fonts']);
        const urls = media.images.map((i) => i.url.replace(site.url, ''));
        for (const u of ['/img/hero-400x200.png', '/img/hero-200x100.png', '/img/wide-600x200.png', '/img/wide-300x100.png', '/img/bg-320x120.png']) {
          assert.ok(urls.includes(u), `${u} in ${urls}`);
        }
        assert.equal(urls[0], '/img/wide-600x200.png', 'largest first');
        const hero2x = media.images.find((i) => i.url.endsWith('hero-400x200.png'));
        assert.deepEqual([hero2x.width, hero2x.height, hero2x.alt], [400, 200, 'Hero'], 'a srcset candidate the page did not load, sized');
        assert.deepEqual(media.videos.map((v) => [v.url.replace(site.url, ''), v.width, v.height]), [['/media/clip.mp4', 160, 90]]);
        assert.ok(!JSON.stringify(out).includes('abc123') && !dom.includes('abc123'), 'no query value written');
      }),
    ]);
  } finally {
    await site.close();
  }
});

test('render: bad usage', async () => {
  assert.equal((await yoinkAsync(['render'], { env: ENV })).code, 2);
  assert.equal((await yoinkAsync(['render', 'ftp://x'], { env: ENV })).code, 2);
});

test('no Chrome started by the render tests is left running', { skip: NO_CHROME }, () => {
  assert.deepEqual(ours(), []);
});
