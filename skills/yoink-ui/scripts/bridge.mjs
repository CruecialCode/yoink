// A disposable stack with three different gaps. No Sonner dependency or network requests.
import assert from 'node:assert/strict';
import { delay, launchChrome, openPage } from './lib/cdp.mjs';

const browser = await launchChrome();
try {
  const page = await openPage(browser, {
    width: 1440,
    height: 900,
    url: 'data:text/html,<!doctype html><body></body>'
  });
  await page.evaluate(`
    document.body.innerHTML = \`<style>
      main { display: grid; gap: var(--gap); width: 220px; pointer-events: none }
      section { position: relative; height: 40px; pointer-events: auto }
      main:not(:hover) section:not(:first-child) { display: none }
      main:hover section:not(:last-child)::after {
        content: ''; position: absolute; inset: 100% 0 auto; height: var(--bridge, var(--gap))
      }
    </style><main><section style="z-index:3">One</section><section style="z-index:2"><button>Action</button></section><section>Three</section></main>\`;
    window.stack = document.querySelector('main');
    document.querySelector('button').onclick = () => window.clicks++;
    true
  `);
  const mouse = (type, y) =>
    page.send('Input.dispatchMouseEvent', {
      type,
      x: 25,
      y,
      button: type === 'mouseMoved' ? 'none' : 'left',
      clickCount: 1
    });
  const move = (y) => mouse('mouseMoved', y);
  const expanded = () => page.evaluate('stack.lastChild.offsetHeight > 0');

  /** @type {[number,number|'auto'][]} */
  const attempts = [
    [6, 'auto'],
    [14, 'auto'],
    [24, 'auto'],
    [14, 0],
    [24, 14],
    [6, 14]
  ];
  for (const [gap, bridge] of attempts) {
    await page.evaluate(
      `stack.style.cssText = "--gap:${gap}px;${bridge === 'auto' ? '' : `--bridge:${bridge}px`}"; window.clicks = 0`
    );
    const enter = async () => {
      await move(20);
      assert.ok(await expanded());
    };
    await enter();
    const [one, two, three] = await page.evaluate(
      '[...stack.children].map(el => el.getBoundingClientRect().toJSON())'
    );
    const path = [one, two].flatMap((card) => Array.from({ length: gap }, (_, i) => card.bottom + i));
    let held = 0;
    for (const down of [true, false]) {
      await enter();
      if (!down) await move(three.top + 5);
      for (const [i, y] of (down ? path : [...path].reverse()).entries()) {
        await move(y);
        if (i % gap === Math.floor(gap / 2)) await delay(350);
        if (!(await expanded())) break;
        held++;
      }
      await move(three.bottom);
      assert.equal(await expanded(), false);
    }
    const shouldHold = bridge === 'auto' || bridge >= gap;
    assert.equal(held === path.length * 2, shouldHold);
    console.log(
      `Gap ${gap}px, bridge ${bridge}. Held at ${held}/${path.length * 2} planned positions. Closed on exit.`
    );
    if (shouldHold) {
      await enter();
      const y = await page.evaluate('document.querySelector("button").getBoundingClientRect().top + 4');
      await move(y);
      await mouse('mousePressed', y);
      await mouse('mouseReleased', y);
      const clicks = await page.evaluate('window.clicks');
      assert.equal(clicks, bridge === 'auto' ? 1 : 0);
      console.log(`Button received ${clicks} click(s).`);
    }
  }
} finally {
  await browser.close();
}
