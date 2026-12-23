// Reconnaissance: the toaster's markup and the hero buttons on both sides.
import { both, delay } from './harness.mjs';

const out = await both('desktop', async (P) => {
  const hero = await P.ev(`(() => {
    const pick = (el, pseudo) => { const c = getComputedStyle(el, pseudo); return { backgroundImage: c.backgroundImage, backgroundColor: c.backgroundColor, boxShadow: c.boxShadow, transition: c.transition, opacity: c.opacity, transform: c.transform, borderRadius: c.borderRadius, width: c.width, height: c.height, content: c.content, color: c.color, font: c.font, border: c.border, inset: c.inset, position: c.position }; };
    const gh = [...document.querySelectorAll('a')].find((a) => a.textContent.trim() === 'GitHub');
    const cta = [...document.querySelectorAll('button')].find((a) => a.textContent.trim() === 'Render a toast');
    return { gh: pick(gh), ghAfter: pick(gh, '::after'), ghBefore: pick(gh, '::before'), cta: pick(cta), ghTag: gh.outerHTML.slice(0, 300), ctaTag: cta.outerHTML.slice(0, 300) };
  })()`);
  for (let i = 0; i < 3; i++) { await P.click('Render a toast', 'render a toast to read the stack markup'); await delay(250); }
  await delay(600);
  const dom = await P.ev(`(() => {
    const list = document.querySelector(${JSON.stringify(P.S.list)});
    const strip = (el) => { const c = el.cloneNode(false); return c.outerHTML; };
    return { section: strip(list.parentElement), list: strip(list), toasts: [...document.querySelectorAll(${JSON.stringify(P.S.toast)})].map((t) => ({ html: t.outerHTML.slice(0, 900), rect: t.getBoundingClientRect().toJSON(), after: (() => { const c = getComputedStyle(t, '::after'); return { content: c.content, height: c.height, bottom: c.bottom, top: c.top, left: c.left, width: c.width, position: c.position }; })() })) };
  })()`);
  return { hero, dom };
});
console.log(JSON.stringify(out, null, 1));
