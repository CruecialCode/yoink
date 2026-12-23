import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeRun, yoink, ROOT } from './_helpers.mjs';
import { findChrome } from '../scripts/lib/cdp.mjs';
import { tokensToCss } from '../scripts/commands/tokens.mjs';
import { checkCanvas, colorShares, parsePieces, parseRules } from '../scripts/commands/canvas.mjs';

const PIECES = fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'canvas', 'pieces.html'), 'utf8');
const MARKER = '<!-- yoink:pieces -->';

const TOKENS = {
  color: {
    ground: { value: '#fcfcfc', role: 'page background', how: 'measured', evidence: 'x' },
    ink: { value: '#171717', role: 'primary text', how: 'measured', evidence: 'x' },
    'ink-soft': { value: '#6f6f6f', role: 'secondary text', how: 'measured', evidence: 'x' },
    accent: { value: '#0a72ef', role: 'focus', how: 'measured', evidence: 'x', share: 0.02 },
  },
  font: { sans: { value: 'Inter, system-ui, sans-serif', role: 'interface', how: 'measured', evidence: 'x', swap: null } },
  type: {
    body: { value: { size: '14px', line: '20px', weight: 400, tracking: '0' }, role: 'body text', how: 'measured', evidence: 'x' },
    display: { value: { size: '48px', line: '48px', weight: 600, tracking: '-0.03em' }, role: 'hero heading', how: 'measured', evidence: 'x' },
  },
  radius: { control: { value: '6px', role: 'buttons', how: 'measured', evidence: 'x' } },
  space: { 2: { value: '8px', role: 'x', how: 'measured', evidence: 'x' }, 4: { value: '16px', role: 'x', how: 'measured', evidence: 'x' } },
  border: { hairline: { value: '1px solid #ededed', role: 'inputs', how: 'measured', evidence: 'x' } },
  shadow: {},
  motion: {
    enter: { value: { duration: '400ms', easing: 'ease' }, role: 'toast enter', how: 'read-from-code', evidence: 'x' },
    hover: { value: { duration: '150ms', easing: 'ease' }, role: 'hover', how: 'measured', evidence: 'x' },
  },
  sound: {},
};

const RULES = `Feels: calm and precise; light ground, one black action
Rules:
- Ink #171717 / #6f6f6f on #fcfcfc; borders #ededed at 1px
- Body 14/20 at 400; headings 600 at 48/48, tracking -0.03em
- Enter 400ms ease; exit 200ms
Swaps: none
Avoid: second accent colour, text under 13px
`;

function canvasRun() {
  const run = makeRun('name: Zentrix Notes\nslug: zentrix\nkind: web\nurls:\n  - https://zentrix.example\n');
  fs.mkdirSync(path.join(run, 'taste'), { recursive: true });
  fs.writeFileSync(path.join(run, 'taste', 'tokens.json'), JSON.stringify(TOKENS, null, 2) + '\n');
  fs.writeFileSync(path.join(run, 'taste', 'rules.md'), RULES);
  return run;
}

const canvasFile = (run) => path.join(run, 'taste', 'canvas', 'index.html');
const html = (run) => fs.readFileSync(canvasFile(run), 'utf8');

function addPieces(run, pieces = PIECES) {
  const h = html(run);
  fs.writeFileSync(canvasFile(run), h.replace(`${MARKER}\n`, `${MARKER}\n${pieces}`));
}

// A complete canvas with every required piece, written without the CLI.
function fullCanvas() {
  const run = canvasRun();
  assert.equal(yoink(['canvas', 'init', '--run', run]).code, 0);
  addPieces(run);
  return run;
}

test('canvas init writes the board with the token block, header and three generated pieces', () => {
  const run = canvasRun();
  const r = yoink(['canvas', 'init', '--run', run]);
  assert.equal(r.code, 0, r.stderr);
  const h = html(run);
  assert.ok(fs.existsSync(path.join(run, 'taste', 'canvas', 'canvas.js')));
  assert.ok(h.includes(`<style id="yoink-tokens">\n${tokensToCss(TOKENS)}`));
  assert.match(h, /<style id="yoink-tokens">\n[\s\S]*--color-ground: #fcfcfc;[\s\S]*--type-display-size: 48px;[\s\S]*--yoink-ground: var\(--color-ground\);/);
  assert.match(h, /<p class="board-name">Zentrix Notes<\/p>/);
  assert.match(h, /<p class="board-feels">calm and precise; light ground, one black action<\/p>/);
  assert.match(h, /<li>Enter 400ms ease; exit 200ms<\/li>/);
  assert.match(h, /<b>Avoid<\/b><span>second accent colour, text under 13px<\/span>/);
  assert.doesNotMatch(h, /<b>Swaps<\/b>/);
  const pieces = parsePieces(h);
  assert.deepEqual(pieces.map((p) => [p.id, p.kind, p.generated, p.shadow]), [
    ['palette', 'palette', true, true], ['fonts', 'fonts', true, true], ['type-scale', 'type-scale', true, true],
  ]);
  // Largest type first, labelled role, weight, size/line, tracking.
  const scale = pieces[2].body;
  assert.ok(scale.indexOf('type.display') < scale.indexOf('type.body'));
  assert.match(scale, /hero heading, 600, 48\/48, -0\.03em/);
  assert.match(scale, /font-size: var\(--type-display-size\)/);
  assert.match(pieces[1].body, /data-family="Inter"/);
  assert.match(pieces[0].body, /#0a72ef/);

  const again = yoink(['canvas', 'init', '--run', run]);
  assert.equal(again.code, 1);
  assert.match(again.stderr, /exists/);
});

test('canvas build keeps authored pieces byte for byte and regenerates the rest', () => {
  const run = fullCanvas();
  const before = html(run);
  const authored = before.slice(before.indexOf(MARKER));
  assert.ok(authored.includes('id="toast-stack"'));

  const tokens = JSON.parse(JSON.stringify(TOKENS));
  tokens.color.ground.value = '#f4f1ea';
  tokens.color.line = { value: '#e2ded5', role: 'hairlines', how: 'measured', evidence: 'x' };
  tokens.type.small = { value: { size: '13px', line: '18px', weight: 500, tracking: '0' }, role: 'labels', how: 'measured', evidence: 'x' };
  fs.writeFileSync(path.join(run, 'taste', 'tokens.json'), JSON.stringify(tokens, null, 2) + '\n');
  fs.writeFileSync(path.join(run, 'taste', 'rules.md'), RULES.replace('Avoid: second accent colour', 'Avoid: any accent colour'));

  const r = yoink(['canvas', 'build', '--run', run]);
  assert.equal(r.code, 0, r.stderr);
  const after = html(run);
  assert.equal(after.slice(after.indexOf(MARKER)), authored);
  assert.equal(after.slice(0, after.indexOf('<style id="yoink-tokens">')), before.slice(0, before.indexOf('<style id="yoink-tokens">')));
  assert.match(after, /--color-ground: #f4f1ea;/);
  assert.doesNotMatch(after, /--color-ground: #fcfcfc;/);
  assert.match(after, /color\.line/);
  assert.match(after, /type\.small/);
  assert.match(after, /Avoid<\/b><span>any accent colour/);
  assert.equal(parsePieces(after).filter((p) => p.generated).length, 3);
  assert.ok(fs.readdirSync(path.join(run, 'taste', 'canvas', '.history')).length >= 1);

  const twice = yoink(['canvas', 'build', '--run', run]);
  assert.match(twice.stdout, /unchanged/);
  assert.equal(html(run), after);
});

test('checkCanvas: a complete canvas has no errors', async () => {
  const run = fullCanvas();
  const r = await checkCanvas(run, { browser: false });
  assert.deepEqual(r.errors, []);
  assert.ok(r.warnings.some((w) => /headless load not checked/.test(w)));
});

test('checkCanvas catches every listed error', async () => {
  const run = fullCanvas();
  const full = html(run);
  const errorsFor = async (text) => {
    fs.writeFileSync(canvasFile(run), text);
    return (await checkCanvas(run, { browser: false })).errors;
  };
  const without = (id) => {
    const p = parsePieces(full).find((x) => x.id === id);
    return full.slice(0, p.start) + full.slice(p.end);
  };

  assert.ok((await errorsFor(without('palette'))).includes('no palette piece'));
  assert.ok((await errorsFor(without('fonts'))).includes('no fonts piece'));
  assert.ok((await errorsFor(without('type-scale'))).includes('no type-scale piece'));
  assert.ok((await errorsFor(without('toast-stack'))).some((e) => /0 signature pieces/.test(e)));
  assert.ok((await errorsFor(without('text-field'))).some((e) => /1 element piece; at least two/.test(e)));
  assert.ok((await errorsFor(without('settings-row'))).some((e) => /0 application pieces/.test(e)));
  assert.ok((await errorsFor(full.replace(`${MARKER}\n`, `${MARKER}\n${PIECES.slice(0, PIECES.indexOf('<section class="piece" id="primary-action"')).replace('id="toast-stack"', 'id="toast-stack-2"')}`))).some((e) => /2 signature pieces/.test(e)));

  const noMotion = without('toast-enter');
  assert.ok((await errorsFor(noMotion)).some((e) => /no motion piece/.test(e)));
  assert.deepEqual(await errorsFor(noMotion.replace('<html lang="en">', '<html lang="en" data-no-motion="a static reference page">')), []);
  assert.ok((await errorsFor(noMotion.replace('<html lang="en">', '<html lang="en" data-no-motion="">'))).some((e) => /needs a reason/.test(e)));

  assert.ok((await errorsFor(full.replace('id="text-field"', 'id="primary-action"'))).includes('duplicate piece id "primary-action"'));

  for (const word of ['TODO', 'TBD', 'Lorem ipsum', 'placeholder', '{{name}}']) {
    const errs = await errorsFor(full.replace('<span>Position</span>', `<span>${word}</span>`));
    assert.ok(errs.some((e) => /placeholder text/.test(e)), word);
  }
  // CSS ::placeholder and the placeholder attribute name are not placeholder text.
  assert.deepEqual(await errorsFor(full.replace('input.error {', 'input::placeholder { color: var(--color-ink-soft); }\n      input.error {').replace('value="Rest"', 'value="Rest" placeholder="Name"')), []);

  const plain = '<section class="piece" id="plain" data-kind="element" data-name="Plain" data-w="420">\n  <template shadowrootmode="open">\n    <style>:host { display: block; color: #111; }</style>\n    <p>Hi</p>\n  </template>\n</section>\n';
  assert.ok((await errorsFor(full.replace(`${MARKER}\n`, `${MARKER}\n${plain}`))).includes('piece "plain" uses no token variable'));

  const moving = full.replace('@media (prefers-reduced-motion: reduce) { .toast { animation: none; } }', '');
  assert.ok((await errorsFor(moving)).includes('piece "toast-enter" animates but has no prefers-reduced-motion rule'));
  const unfocused = full.replace('button:focus-visible, button.focus {', 'button.focus {');
  assert.ok((await errorsFor(unfocused)).includes('piece "primary-action" has an interactive element but no :focus-visible rule'));

  fs.writeFileSync(canvasFile(run), full.replace('</head>', '<link rel="stylesheet" href="https://cdn.example.com/x.css">\n<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter">\n</head>')
    .replace('<span>Position</span>', '<span>Position</span><img src="https://cdn.example.com/a.png" alt="">'));
  const r = await checkCanvas(run, { browser: false });
  assert.deepEqual(r.errors, []);
  assert.ok(r.warnings.includes('remote stylesheet: https://cdn.example.com/x.css'));
  assert.ok(r.warnings.includes('remote image: https://cdn.example.com/a.png'));
  assert.ok(!r.warnings.some((w) => /googleapis/.test(w)));

  fs.rmSync(canvasFile(run));
  assert.deepEqual((await checkCanvas(run, { browser: false })).errors, ['taste/canvas/index.html is missing']);
});

test('canvas check command: exit 1 with errors, --json shape', () => {
  const run = canvasRun();
  assert.equal(yoink(['canvas', 'init', '--run', run]).code, 0);
  const r = yoink(['canvas', 'check', '--run', run, '--no-browser', '--json']);
  assert.equal(r.code, 1);
  const j = JSON.parse(r.stdout);
  assert.equal(j.ok, false);
  assert.ok(j.errors.some((e) => /signature/.test(e)));
  assert.deepEqual(j.shots, []);
  assert.equal(yoink(['canvas', 'nope', '--run', run]).code, 2);
});

test('palette shares: the token share, else the digest ground shares and counts, else equal', () => {
  const c = (value, share) => ({ value, share });
  assert.deepEqual(colorShares([c('#fff'), c('#000')], null), [0.5, 0.5]);
  assert.deepEqual(colorShares([c('#fff', 3), c('#000', 1)], null), [0.75, 0.25]);
  const digest = { color: { ground_shares: [{ value: '#FFFFFF', share: 0.8 }], text: [{ value: '#000', count: 30 }], fill: [{ value: '#00f', count: 10 }] } };
  const s = colorShares([c('#ffffff'), c('#000'), c('#00f')], digest);
  assert.ok(Math.abs(s[0] - 0.8) < 1e-9 && Math.abs(s[1] - 0.15) < 1e-9 && Math.abs(s[2] - 0.05) < 1e-9, JSON.stringify(s));
  assert.deepEqual(parseRules(RULES).rules.length, 3);
  assert.equal(parseRules(RULES).swaps, 'none');
});

test('a missing Chrome installation leaves the static checks available', async (t) => {
  const run = fullCanvas();
  const access = fs.accessSync;
  t.mock.method(fs, 'accessSync', (file, mode) => {
    if (mode === fs.constants.X_OK) throw new Error('no executable found');
    return access(file, mode);
  });
  const r = await checkCanvas(run);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.shots, []);
  assert.ok(r.warnings.includes('headless load not checked: no Chrome or Chromium found'));
});

test('headless load: no console errors and one shot per piece', async (t) => {
  if (!findChrome()) {
    t.skip('no Chrome or Chromium on this machine');
    return;
  }
  const run = fullCanvas();
  let r = await checkCanvas(run);
  assert.deepEqual(r.errors, []);
  assert.ok(!r.warnings.some((w) => /headless load (not checked|incomplete)/.test(w)), r.warnings.join('\n'));
  const ids = parsePieces(html(run)).map((p) => p.id);
  assert.deepEqual(r.shots.map((s) => path.basename(s, '.png')).sort(), [...ids].sort());
  for (const s of r.shots) assert.deepEqual([...fs.readFileSync(s).subarray(1, 4)], [0x50, 0x4e, 0x47]);

  fs.writeFileSync(canvasFile(run), html(run).replace('</body>', '<script>throw new Error("boom")</script>\n</body>'));
  r = await checkCanvas(run);
  assert.ok(r.errors.some((e) => /boom/.test(e)), r.errors.join('\n'));
});

test('a font specimen whose token has a swap, or whose clone slot has a match, is labelled "match"', () => {
  const run = canvasRun();
  const tokens = JSON.parse(JSON.stringify(TOKENS));
  tokens.font.display = { value: '"Instrument Serif", serif', role: 'headlines', how: 'by-eye', evidence: 'x', swap: 'Instrument Serif' };
  tokens.font.mono = { value: '"JetBrains Mono", monospace', role: 'code', how: 'measured', evidence: 'x' };
  fs.writeFileSync(path.join(run, 'taste', 'tokens.json'), JSON.stringify(tokens, null, 2) + '\n');
  fs.mkdirSync(path.join(run, 'clone', 'assets'), { recursive: true });
  fs.writeFileSync(path.join(run, 'clone', 'assets', 'slots.json'), JSON.stringify({ slots: [
    { id: 'font-mono', kind: 'font', license: 'commercial', match: { name: 'JetBrains Mono', license: 'open:OFL-1.1', note: 'match' } },
  ] }));
  assert.equal(yoink(['canvas', 'init', '--run', run]).code, 0);
  const fonts = parsePieces(html(run)).find((p) => p.id === 'fonts').body;
  const block = (name) => fonts.slice(fonts.indexOf(`font.${name}`), fonts.indexOf('</ol>', fonts.indexOf(`font.${name}`)));
  assert.doesNotMatch(block('sans'), /class="match"/);
  assert.match(block('display'), /Instrument Serif&quot;, serif <span class="match">match<\/span>|Instrument Serif", serif <span class="match">match<\/span>/);
  assert.match(block('mono'), /<span class="match">match<\/span>/);
});
