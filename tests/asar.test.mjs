import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmpDir } from './_helpers.mjs';
import { yoinkAsync as yoink } from './_spawn.mjs';

// Writes the ASAR format by hand: a 4-byte pickle holding the header pickle's size, the header
// pickle (payload size, string length, JSON, padding to 4), then file data at the index offsets.
function packIndex(index, blobs) {
  const json = Buffer.from(JSON.stringify(index), 'utf8');
  const padded = Math.ceil(json.length / 4) * 4;
  const header = Buffer.alloc(8 + padded);
  header.writeUInt32LE(4 + padded, 0);
  header.writeInt32LE(json.length, 4);
  json.copy(header, 8);
  const size = Buffer.alloc(8);
  size.writeUInt32LE(4, 0);
  size.writeUInt32LE(header.length, 4);
  return Buffer.concat([size, header, ...blobs]);
}

// files: {'a/b.js': 'text' | {unpacked: true, size} | {link: 'x'}}
function pack(files) {
  const index = { files: {} };
  const blobs = [];
  let offset = 0;
  for (const [p, v] of Object.entries(files)) {
    const parts = p.split('/');
    let node = index;
    for (const dir of parts.slice(0, -1)) {
      node.files[dir] ??= { files: {} };
      node = node.files[dir];
    }
    const name = parts.at(-1);
    if (typeof v === 'string') {
      const b = Buffer.from(v, 'utf8');
      node.files[name] = { size: b.length, offset: String(offset) };
      blobs.push(b);
      offset += b.length;
    } else node.files[name] = v;
  }
  return packIndex(index, blobs);
}

function writeArchive(buf) {
  const dir = tmpDir('yoink-asar-');
  const file = path.join(dir, 'app.asar');
  fs.writeFileSync(file, buf);
  return { dir, file };
}

const FILES = {
  'package.json': '{"name":"demo","main":"main.js"}',
  'main.js': 'console.log("never run")\n',
  'styles/app.css': ':root { --ground: #fcfcfc; }\n',
  'styles/deep/more.css': 'body { margin: 0 }\n',
  'native/addon.node': { size: 1024, unpacked: true },
  'entry.js': { link: 'main.js' },
};

describe('asar', { concurrency: true }, () => {
  test('asar --list prints every file with its size; --json gives path, size, unpacked', async () => {
    const { file } = writeArchive(pack(FILES));
    let r = await yoink(['asar', file, '--list']);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /\b32 {2}package\.json/);
    assert.match(r.stdout, /styles\/deep\/more\.css/);
    assert.match(r.stdout, /native\/addon\.node {2}\(unpacked/);
    assert.match(r.stdout, /entry\.js -> main\.js/);
    r = await yoink(['asar', file, '--list', '--json']);
    assert.equal(r.code, 0, r.stderr);
    const items = JSON.parse(r.stdout);
    const byPath = Object.fromEntries(items.map((i) => [i.path, i]));
    assert.deepEqual(byPath['styles/app.css'], { path: 'styles/app.css', size: 29, unpacked: false });
    assert.equal(byPath['native/addon.node'].unpacked, true);
    assert.equal(byPath['entry.js'].link, 'main.js');
    assert.equal(items.length, 6);
  });

  test('asar --extract writes the files, skips unpacked ones, lists links without creating them', async () => {
    const { dir, file } = writeArchive(pack(FILES));
    const out = path.join(dir, 'raw', 'asar');
    const r = await yoink(['asar', file, '--extract', out, '--json']);
    assert.equal(r.code, 0, r.stderr);
    const res = JSON.parse(r.stdout);
    assert.deepEqual(res.extracted.sort(), ['main.js', 'package.json', 'styles/app.css', 'styles/deep/more.css']);
    assert.deepEqual(res.unpacked, ['native/addon.node']);
    assert.deepEqual(res.links, [{ path: 'entry.js', link: 'main.js' }]);
    assert.equal(fs.readFileSync(path.join(out, 'styles', 'deep', 'more.css'), 'utf8'), 'body { margin: 0 }\n');
    assert.equal(fs.readFileSync(path.join(out, 'main.js'), 'utf8'), 'console.log("never run")\n');
    assert.equal(fs.existsSync(path.join(out, 'native', 'addon.node')), false);
    assert.equal(fs.existsSync(path.join(out, 'entry.js')), false);
    assert.equal(fs.statSync(path.join(out, 'main.js')).mode & 0o111, 0, 'nothing is made executable');
    // A second extraction over the first is fine.
    assert.equal((await yoink(['asar', file, '--extract', out])).code, 0);
  });

  test('asar --only filters with *, ** and ?', async () => {
    const { dir, file } = writeArchive(pack(FILES));
    const out = path.join(dir, 'only');
    let r = await yoink(['asar', file, '--extract', out, '--only', 'styles/**', '--json']);
    assert.equal(r.code, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout).extracted.sort(), ['styles/app.css', 'styles/deep/more.css']);
    r = await yoink(['asar', file, '--list', '--json', '--only', '*.js?n', '--only', 'styles/*.css']);
    assert.deepEqual(JSON.parse(r.stdout).map((i) => i.path).sort(), ['package.json', 'styles/app.css']);
  });

  test('asar refuses a crafted ../ entry and an absolute path, writing nothing', async () => {
    for (const evil of [
      { files: { '..': { files: { 'escaped.txt': { size: 2, offset: '0' } } } } },
      { files: { 'a': { files: { '../../escaped.txt': { size: 2, offset: '0' } } } } },
      { files: { '/tmp/escaped.txt': { size: 2, offset: '0' } } },
      { files: { 'ok.txt': { size: 2, offset: '0' }, '..\\escaped.txt': { size: 2, offset: '0' } } },
    ]) {
      const { dir, file } = writeArchive(packIndex(evil, [Buffer.from('hi')]));
      const out = path.join(dir, 'x', 'out');
      const r = await yoink(['asar', file, '--extract', out]);
      assert.equal(r.code, 1, JSON.stringify(evil));
      assert.match(r.stderr, /refusing to extract/);
      assert.equal(fs.existsSync(out), false, 'nothing written');
      assert.equal(fs.existsSync(path.join(dir, 'x', 'escaped.txt')), false);
      assert.equal(fs.existsSync(path.join(dir, 'escaped.txt')), false);
      // Listing is still allowed: it only reads.
      assert.equal((await yoink(['asar', file, '--list'])).code, 0);
    }
  });

  test('asar refuses to write through a symlink already in the destination', async () => {
    const { dir, file } = writeArchive(pack({ 'styles/app.css': 'x' }));
    const out = path.join(dir, 'out');
    const elsewhere = path.join(dir, 'elsewhere');
    fs.mkdirSync(out);
    fs.mkdirSync(elsewhere);
    fs.symlinkSync(elsewhere, path.join(out, 'styles'));
    const r = await yoink(['asar', file, '--extract', out]);
    assert.equal(r.code, 1);
    assert.match(r.stderr, /outside/);
    assert.deepEqual(fs.readdirSync(elsewhere), []);
  });

  test('asar rejects a file that is not an archive, an entry outside the data, and bad usage', async () => {
    const dir = tmpDir();
    const junk = path.join(dir, 'junk.asar');
    fs.writeFileSync(junk, 'not an archive at all');
    let r = await yoink(['asar', junk, '--list']);
    assert.equal(r.code, 1);
    assert.match(r.stderr, /not an ASAR archive/);
    const { file } = writeArchive(packIndex({ files: { 'big.bin': { size: 999, offset: '0' } } }, [Buffer.from('hi')]));
    r = await yoink(['asar', file, '--extract', path.join(dir, 'o')]);
    assert.equal(r.code, 1);
    assert.match(r.stderr, /outside the archive/);
    assert.equal((await yoink(['asar', file])).code, 2);
    assert.equal((await yoink(['asar', file, '--list', '--extract', dir])).code, 2);
    assert.equal((await yoink(['asar', '--list'])).code, 2);
  });
});
