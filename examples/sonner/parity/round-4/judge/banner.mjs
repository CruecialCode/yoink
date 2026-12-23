import { both, delay } from './harness.mjs';
for (const vp of ['desktop', 'phone']) {
  const out = await both(vp, async (P) => {
    const info = await P.ev(`(() => { const top = document.elementFromPoint(innerWidth / 2, 18); let n = top; while (n && n.parentElement && n.parentElement !== document.body && n.getBoundingClientRect().width < innerWidth - 2) n = n.parentElement; const b = n.getBoundingClientRect(); return { text: n.innerText.replace(/\\s+/g, ' ').trim(), h: Math.round(b.height * 10) / 10, tag: n.tagName, href: n.getAttribute('href') || (n.querySelector('a') ? n.querySelector('a').getAttribute('href') : null), buttons: [...n.querySelectorAll('button')].map((x) => x.getAttribute('aria-label')), h1Top: Math.round(document.querySelector('h1').getBoundingClientRect().top * 10) / 10 }; })()`);
    info.shot = await P.shot('banner-live', { x: 0, y: 0, w: vp === 'desktop' ? 1440 : 390, h: 60 });
    return info;
  });
  console.log(vp, JSON.stringify(out.source), '\n   ', JSON.stringify(out.clone));
}
