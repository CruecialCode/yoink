// Dragging that starts on a toast's text: does the browser select text, and does the swipe still run?
import { both, delay } from './harness.mjs';
const out = await both('desktop', async (P) => {
  const res = {};
  const st = `(() => { const t = document.querySelector(${JSON.stringify(P.S.toast)}); if (!t) return { present: false }; return { present: true, x: t.style.getPropertyValue('--swipe-amount-x'), y: t.style.getPropertyValue('--swipe-amount-y'), swiping: t.getAttribute('data-swiping'), sel: window.getSelection().toString(), out: t.getAttribute('data-swipe-out') }; })()`;
  const run = async (name, pos, dx, dy, steps, gap) => {
    await P.move(300, 300);
    await P.waitFor(`document.querySelectorAll(${JSON.stringify(P.S.toast)}).length === 0`, 12000);
    await P.ev('(window.getSelection().removeAllRanges(), true)');
    if (pos) { await P.click(pos, `switch the toaster to ${pos}`); await delay(300); await P.move(300, 300); await P.waitFor(`document.querySelectorAll(${JSON.stringify(P.S.toast)}).length === 0`, 12000); }
    await P.click('Render a toast', `render a toast to drag it by its text (${name})`);
    await P.waitFor(`!!document.querySelector(${JSON.stringify(P.S.toast)})`);
    await delay(600);
    const where = await P.ev(`(() => { const t = document.querySelector(${JSON.stringify(P.S.toast)}); const d = t.querySelector('[data-description]'); const r = document.createRange(); r.selectNodeContents(d); const b = r.getBoundingClientRect(); const tb = t.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, blankX: tb.right - 14, blankY: tb.top + 14, us: getComputedStyle(d).userSelect }; })()`);
    const go = async (x0, y0, label) => {
      P.log('drag', P.S.toast, `${name}: drag the toast from ${label} by ${dx},${dy} and hold, then let go`);
      await P.down(x0, y0);
      const trail = [];
      for (let i = 1; i <= steps; i++) { await P.move(x0 + (dx * i) / steps, y0 + (dy * i) / steps, 1); await delay(gap); if (i === 1 || i === Math.ceil(steps / 2) || i === steps) trail.push(await P.ev(st)); }
      await P.up(x0 + dx, y0 + dy); await delay(600);
      return { trail, after: await P.ev(st) };
    };
    const onText = await go(where.x, where.y, 'its description text');
    res[name] = { userSelect: where.us, onText };
  };
  await run('bottom-right, right 60 slow', null, 60, 0, 12, 40);
  await run('bottom-right, right 60 fast', null, 60, 0, 4, 12);
  await run('bottom-right, down 40 slow', null, 0, 40, 8, 40);
  await run('bottom-right, up 40 slow', null, 0, -40, 8, 40);
  await run('top-center, down 40 slow', 'top-center', 0, 40, 8, 40);
  await run('top-center, up 40 slow', null, 0, -40, 8, 40);
  P.save('seldrag', res);
  return res;
});
for (const k of Object.keys(out.source)) { for (const s of ['source', 'clone']) { const r = out[s][k].onText; console.log(k.padEnd(30), s.padEnd(6), 'trail', r.trail.map((t) => `${t.x || '-'}/${t.y || '-'} sel=${JSON.stringify(t.sel)}`).join(' | '), '=> after', r.after.present ? `kept sel=${JSON.stringify(r.after.sel)}` : 'dismissed'); } }
