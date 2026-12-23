import test from 'node:test';
import assert from 'node:assert/strict';
import { launchChrome, openPage } from '../scripts/lib/cdp.mjs';
import { parseSelector, expandAlias, resolve, query } from '../scripts/lib/selectors.mjs';
import { parseChord } from '../scripts/lib/keys.mjs';
import { NO_CHROME } from './_browser.mjs';

const PAGE = `<!doctype html><html><body style="margin:0;font:16px sans-serif">
<h1 id="title">Settings</h1>
<button id="b1"><span>Save draft</span></button>
<div id="ghost" style="visibility:hidden">Save draft</div>
<p id="p1">Press <b>Save draft</b> when you are done.</p>
<div style="opacity:0"><button id="hidden-btn">Invisible</button></div>
<button id="b2" aria-label="Close dialog">×</button>
<span id="lab">Your email</span><input id="i1" aria-labelledby="lab">
<label for="i2">Full name</label><input id="i2">
<label>Wrapped <input id="i3" type="checkbox"></label>
<img id="img1" alt="A cat" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="10" height="10">
<a id="a1" href="#x" title="Go home">⌂</a>
<div role="button" id="custom" tabindex="0">Custom control</div>
<ul><li id="li1">First item</li><li id="li2">Second   item</li></ul>
<nav id="nav1">Links</nav>
<div style="display:none"><button id="none-btn">Gone</button></div>
<div class="card" data-k="x">Card</div>
<div style="height:2000px"></div>
<button id="far">Far below</button>
</body></html>`;

test('selector strings parse into their forms', () => {
  assert.deepEqual(parseSelector('text=Save'), { kind: 'text', value: 'Save' });
  assert.deepEqual(parseSelector('text~=sav'), { kind: 'textContains', value: 'sav' });
  assert.deepEqual(parseSelector("role=button[name='Render a toast']"), { kind: 'role', role: 'button', name: 'Render a toast' });
  assert.deepEqual(parseSelector('role=button[name="It\\"s"]'), { kind: 'role', role: 'button', name: 'It"s' });
  assert.deepEqual(parseSelector('role=heading'), { kind: 'role', role: 'heading', name: null });
  assert.deepEqual(parseSelector('css=.a > b'), { kind: 'css', value: '.a > b' });
  assert.deepEqual(parseSelector('#x'), { kind: 'css', value: '#x' });
  assert.throws(() => parseSelector('role=button[nam=x]'), /bad role selector/);
  assert.equal(expandAlias('@t', { t: { source: '.s', clone: '.c' } }, 'clone'), '.c');
  assert.equal(expandAlias('@t', { t: '.both' }, 'source'), '.both');
  assert.throws(() => expandAlias('@nope', {}, 'source'), /unknown alias @nope/);
  assert.throws(() => expandAlias('@t', { t: { source: '.s' } }, 'clone'), /no selector for the clone side/);
});

test('key chords map to key, code and virtual key code', () => {
  const k = parseChord('Meta+K');
  assert.equal(k.modifiers, 4);
  assert.deepEqual([k.key.key, k.key.code, k.key.keyCode, k.key.text], ['k', 'KeyK', 75, undefined]);
  const s = parseChord('Shift+Tab');
  assert.deepEqual([s.modifiers, s.key.key, s.key.keyCode], [8, 'Tab', 9]);
  assert.equal(parseChord('Enter').key.text, '\r');
  assert.deepEqual([parseChord('Space').key.code, parseChord('7').key.code, parseChord('ArrowDown').key.keyCode], ['Space', 'Digit7', 40]);
  assert.deepEqual([parseChord('Control+Alt+Delete').modifiers, parseChord('Control+Alt+Delete').key.keyCode], [3, 46]);
  assert.throws(() => parseChord('Hyper+K'), /not a modifier/);
});

test('every selector form resolves in a real page', { skip: NO_CHROME }, async () => {
  const browser = await launchChrome();
  try {
    const page = await openPage(browser, { width: 800, height: 600, url: `data:text/html,${encodeURIComponent(PAGE)}` });
    const r = async (sel) => {
      const d = await resolve(page, sel, { card: { source: '.card', clone: '[data-k]' } }, 'source');
      return { ...d, id: await page.evaluate('window.__yoink.last.id') };
    };

    // text= lifts a span to its button, skips the hidden div and the paragraph's partial text.
    let d = await r('text=Save draft');
    assert.equal(d.id, 'b1');
    assert.equal(d.tag, 'button');
    assert.equal(d.name, 'Save draft');
    assert.ok(d.x > 0 && d.y > 0 && d.box.w > 0);
    assert.equal((await r('text=Second item')).id, 'li2', 'whitespace collapses');
    assert.equal((await r('text~=when you are')).id, 'p1');
    assert.equal((await r('text~=custom CONTROL')).id, 'custom', 'contains is case-insensitive');

    assert.equal((await r("role=button[name='Close dialog']")).id, 'b2', 'aria-label');
    assert.equal((await r("role=textbox[name='Your email']")).id, 'i1', 'aria-labelledby');
    assert.equal((await r("role=textbox[name='Full name']")).id, 'i2', 'label for');
    assert.equal((await r("role=checkbox[name='Wrapped']")).id, 'i3', 'wrapping label');
    assert.equal((await r("role=img[name='A cat']")).id, 'img1', 'alt');
    assert.equal((await r("role=link[name='Go home']")).id, 'a1', 'title');
    assert.equal((await r("role=button[name='Custom control']")).id, 'custom', 'explicit role');
    assert.equal((await r("role=heading[name='Settings']")).id, 'title');
    assert.equal((await r('role=listitem')).id, 'li1');
    assert.equal((await r('role=navigation')).id, 'nav1');
    assert.equal((await r('css=#title')).id, 'title');
    assert.equal((await r('#lab')).id, 'lab', 'css is the default');
    assert.equal((await r('@card')).id, '', 'alias, source side');

    await assert.rejects(resolve(page, 'text=Invisible'), /no visible element matches text=Invisible/, 'opacity 0');
    await assert.rejects(resolve(page, '#none-btn'), /no visible element matches #none-btn/, 'display none');
    await assert.rejects(resolve(page, '#ghost'), /no visible element/, 'visibility hidden');
    assert.ok(await query(page, '#hidden-btn', {}, 'source', { visibleOnly: false }), 'found when visibility is not required');

    const far = await resolve(page, 'text=Far below');
    assert.ok(far.y > 0 && far.y < 600, 'scrolled into view before acting');
    assert.ok(far.page_box.y > 2000);
    await page.close();
  } finally {
    await browser.close();
  }
});
