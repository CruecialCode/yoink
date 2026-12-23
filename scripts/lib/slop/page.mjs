// The live page. One injected script collects a small snapshot of the visible elements and
// analyses it in the page, returning one structured result for every layout test at once.
// `analyzeLayout` is pure and self-contained (it is serialised into the page), so it is tested in
// node on hand-made snapshots; `collectPage` needs a real DOM.

import { findChrome, launchChrome, openPage } from '../cdp.mjs';

// Runs in the page. Returns {vw, vh, nodes: [...]}; a node's `p` is its nearest collected
// ancestor and `sec` its nearest section-like ancestor (section, header, footer, nav, aside,
// article). Inside an <svg> nothing is collected but the svg itself.
export async function collectPage() {
  const MAX = 5000;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const nodes = [];
  const index = new Map();
  const numeric = [];
  const ICON_CLASS = /(?:^|\s)(?:fa|fas|far|fab|fa-[\w-]+|lucide|lucide-[\w-]+|icon|icon-[\w-]+|bi|bi-[\w-]+|ti|ti-[\w-]+|ph|ph-[\w-]+|material-icons|material-symbols[\w-]*|heroicon[\w-]*|feather|feather-[\w-]+)(?:\s|$)/;
  const NUM = /^\s*[$€£]?\d[\d.,]*\s*(?:%|\+|[kKmMbBxX]\+?)?\s*$/;
  const visibleColor = (c) => c && c !== 'transparent' && !/rgba\([^)]*,\s*0\)$/.test(c);
  const stack = [document.body];
  while (stack.length && nodes.length < MAX) {
    const el = stack.pop();
    const tag = el.tagName.toLowerCase();
    const cs = getComputedStyle(el);
    if (cs.display === 'none') continue;
    const r = el.getBoundingClientRect();
    const shown = cs.visibility !== 'hidden' && (r.width > 0 || r.height > 0);
    let p = -1;
    for (let a = el.parentElement; a; a = a.parentElement) {
      if (index.has(a)) {
        p = index.get(a);
        break;
      }
    }
    if (shown) {
      const cls = typeof el.className === 'string' ? el.className : (el.getAttribute('class') || '');
      const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').replace(/\s+/g, ' ').trim();
      const full = (el.textContent || '').replace(/\s+/g, ' ').trim();
      const bw = ['Top', 'Right', 'Bottom', 'Left'].some((s) => parseFloat(cs[`border${s}Width`]) >= 1 && cs[`border${s}Style`] !== 'none' && visibleColor(cs[`border${s}Color`]));
      const secEl = el.parentElement ? el.parentElement.closest('section, header, footer, nav, aside, article') : null;
      const bg = visibleColor(cs.backgroundColor) ? cs.backgroundColor : '';
      const node = {
        i: nodes.length, p, tag, cls: cls.slice(0, 200), role: el.getAttribute('role') || '',
        href: tag === 'a' ? el.getAttribute('href') : null,
        action: tag === 'form' ? el.getAttribute('action') : null,
        own: own.slice(0, 160), t: full.length <= 400 ? full.slice(0, 160) : '',
        x: Math.round(r.left), y: Math.round(r.top + window.scrollY), w: Math.round(r.width), h: Math.round(r.height),
        fs: parseFloat(cs.fontSize) || 0, fw: parseInt(cs.fontWeight, 10) || 400, ff: cs.fontFamily.split(',')[0].replace(/["']/g, '').trim(),
        fst: cs.fontStyle, color: cs.color, ta: cs.textAlign, bg,
        grad: /gradient/.test(cs.backgroundImage) ? cs.backgroundImage.slice(0, 120) : '',
        clip: cs.webkitBackgroundClip === 'text' || cs.backgroundClip === 'text',
        bd: bw, sh: cs.boxShadow !== 'none', rad: parseFloat(cs.borderTopLeftRadius) || 0,
        icon: tag === 'svg' || ((tag === 'i' || tag === 'span') && ICON_CLASS.test(cls)) || (tag === 'img' && r.width <= 64 && r.height <= 64),
        btn: tag === 'button' || el.getAttribute('role') === 'button' || (tag === 'input' && /^(submit|button)$/i.test(el.type)) ||
          (tag === 'a' && (bg !== '' || bw) && r.height >= 24 && r.height <= 80 && r.width < 480),
        input: tag === 'input' || tag === 'textarea' || tag === 'select',
        sec: -1, secEl,
      };
      index.set(el, node.i);
      nodes.push(node);
      if (NUM.test(own) && own !== '') {
        numeric.push({ node, el, before: own });
        node.counter = el.hasAttribute('data-count') || el.hasAttribute('data-target') || el.hasAttribute('data-to') || /count-?up|counter/i.test(cls);
        node.tab = /tabular-nums/.test(cs.fontVariantNumeric);
      }
    }
    if (tag === 'svg') continue;
    for (let c = el.lastElementChild; c; c = c.previousElementSibling) stack.push(c);
  }
  for (const n of nodes) {
    n.sec = n.secEl && index.has(n.secEl) ? index.get(n.secEl) : -1;
    delete n.secEl;
  }
  // Animated numbers change between two reads; a count-up runs for about a second.
  if (numeric.length) {
    await new Promise((resolve) => setTimeout(resolve, 600));
    for (const { node, el, before } of numeric) {
      const after = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').replace(/\s+/g, ' ').trim();
      node.num = { before, after, changed: after !== before };
    }
  }
  return { vw, vh, nodes };
}

// Pure: snapshot -> {eyebrows, iconCardRows, nestedCards, centeredHero, accentWords, emojiIcons,
// ctas, counters, deadControls}. Self-contained: it runs in the page too.
export function analyzeLayout(snap) {
  const nodes = (snap && snap.nodes) || [];
  const vh = (snap && snap.vh) || 900;
  const kids = new Map();
  for (const n of nodes) {
    if (!kids.has(n.p)) kids.set(n.p, []);
    kids.get(n.p).push(n);
  }
  const children = (n) => kids.get(n.i) || [];
  const byIndex = (i) => nodes[i];
  const descendants = (n) => {
    const out = [];
    const st = [...children(n)];
    while (st.length) {
      const d = st.pop();
      out.push(d);
      st.push(...children(d));
    }
    return out;
  };
  const ancestors = (n) => {
    const out = [];
    for (let a = byIndex(n.p); a; a = byIndex(a.p)) out.push(a);
    return out;
  };
  const words = (s) => (String(s || '').match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
  const isHeading = (n) => /^h[1-6]$/.test(n.tag) || n.role === 'heading';
  const text = (n) => n.t || n.own || '';
  const short = (s) => String(s).replace(/\s+/g, ' ').trim().slice(0, 80);
  const rgb = (c) => {
    const m = String(c || '').match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?/);
    if (!m) return null;
    const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    return { r: +m[1], g: +m[2], b: +m[3], a };
  };
  const sat = (c) => {
    const [r, g, b] = [c.r / 255, c.g / 255, c.b / 255];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    return max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
  };
  const EMOJI = /\p{Extended_Pictographic}/u;
  const LEADING_EMOJI = /^\s*\p{Extended_Pictographic}/u;
  const ONLY_EMOJI = /^\s*(?:\p{Extended_Pictographic}️?‍?)+\s*$/u;

  // 1. Eyebrows: a short, small line ending just above a section heading, as its previous
  // sibling. Only h1 and h2 count: card and list titles (h3 and below) rarely carry one, and
  // counting them hides a page where every section does.
  const headings = nodes.filter((n) => /^h[12]$/.test(n.tag) && text(n));
  const eyebrows = { headings: headings.length, with: 0, samples: [] };
  for (const h of headings) {
    const sibs = kids.get(h.p) || [];
    const prev = sibs[sibs.indexOf(h) - 1];
    if (!prev || isHeading(prev)) continue;
    const t = text(prev);
    const gap = h.y - (prev.y + prev.h);
    if (t && words(t) <= 5 && t.length <= 40 && prev.fs > 0 && prev.fs <= Math.max(14, h.fs * 0.6) && gap >= -2 && gap <= 40) {
      eyebrows.with++;
      eyebrows.samples.push(`"${short(t)}" above "${short(text(h))}"`);
    }
  }

  // 2. Icon card rows: three or four siblings on one line, equal widths, each an icon above a
  // heading and a line of text.
  const iconCardRows = [];
  const cardParts = (c) => {
    const d = [c, ...descendants(c)];
    const icon = d.find((x) => x.icon || (x.own && ONLY_EMOJI.test(x.own)));
    const head = d.find((x) => (isHeading(x) || (x.fw >= 600 && words(text(x)) <= 8 && words(text(x)) >= 1)) && x !== icon);
    const body = d.find((x) => x !== head && words(x.own) >= 4);
    return icon && head && body && icon.y <= head.y ? head : null;
  };
  for (const [, sibs] of kids) {
    if (sibs.length < 3) continue;
    const rows = [];
    for (const s of sibs) {
      const row = rows.find((r) => Math.abs(r[0].y - s.y) <= 8);
      if (row) row.push(s);
      else rows.push([s]);
    }
    for (const row of rows) {
      if (row.length < 3 || row.length > 4) continue;
      const widths = row.map((r) => r.w);
      if (Math.min(...widths) < 120 || Math.max(...widths) > Math.min(...widths) * 1.1) continue;
      const heads = row.map(cardParts);
      if (heads.every(Boolean)) iconCardRows.push(`${row.length} cards: ${heads.map((h) => `"${short(text(h))}"`).join(', ')}`);
    }
  }

  // 3. Cards in cards: a bordered or shadowed box whose nearest boxed ancestor is another box.
  const NOT_BOX = /^(input|textarea|select|button|a|img|svg|hr|video|canvas|iframe|span|code|kbd)$/;
  const isBox = (n) => (n.bd || n.sh) && n.w >= 48 && n.h >= 32 && !NOT_BOX.test(n.tag);
  const nestedCards = [];
  for (const n of nodes) {
    if (!isBox(n)) continue;
    const outer = ancestors(n).find(isBox);
    if (outer) nestedCards.push(`${n.tag}.${short(n.cls).split(' ')[0] || ''} inside ${outer.tag}.${short(outer.cls).split(' ')[0] || ''}`);
  }

  // 4. Centred hero: the first screen's h1 is centred, with at most two lines of text, one or two
  // buttons, no input and nothing large to look at.
  let centeredHero = { fires: false, why: 'no h1 on the first screen' };
  const h1 = nodes.find((n) => n.tag === 'h1' && n.y < vh);
  if (h1) {
    let hero = byIndex(h1.p);
    while (hero && byIndex(hero.p) && byIndex(hero.p).tag !== 'body' && byIndex(hero.p).h <= vh * 1.2 && byIndex(hero.p).tag !== 'main') hero = byIndex(hero.p);
    const inside = hero ? descendants(hero).filter((d) => d.y < vh) : [];
    // Text alignment, not the box: a left-aligned headline in a centred narrow column is not this.
    const centred = h1.ta === 'center' || (h1.ta === '-webkit-center');
    const paras = inside.filter((d) => d.tag === 'p' && words(text(d)) >= 3).length;
    const buttons = inside.filter((d) => d.btn).length;
    const media = inside.filter((d) => /^(img|video|canvas|svg|picture|iframe)$/.test(d.tag) && d.w >= 240 && d.h >= 160).length;
    const inputs = inside.filter((d) => d.input).length;
    const fires = centred && paras <= 2 && buttons >= 1 && buttons <= 2 && media === 0 && inputs === 0;
    centeredHero = {
      fires,
      why: `h1 "${short(text(h1))}" ${centred ? 'centred' : 'not centred'}, ${paras} paragraph(s), ${buttons} button(s), ${media} large image(s), ${inputs} input(s)`,
    };
  }

  // 5. Accent word: a headline with exactly one inline child picked out by colour or gradient.
  const accentWords = [];
  for (const h of nodes.filter((n) => n.tag === 'h1' || n.tag === 'h2')) {
    const hc = rgb(h.color);
    const accented = descendants(h).filter((d) => {
      if (!/^(span|em|strong|mark|i|b)$/.test(d.tag) || !text(d)) return false;
      if (d.clip && d.grad) return true;
      const c = rgb(d.color);
      if (!c || !hc) return false;
      const differs = Math.abs(c.r - hc.r) + Math.abs(c.g - hc.g) + Math.abs(c.b - hc.b) > 60;
      return differs && sat(c) >= 0.35;
    });
    if (accented.length === 1) accentWords.push(`"${short(text(accented[0]))}" in "${short(text(h))}"`);
  }

  // 6. Emoji where an icon would sit: leading a heading or a list item, inside a button, or alone.
  const emojiIcons = [];
  const seen = new Set();
  for (const n of nodes) {
    const t = text(n);
    if (!t || !EMOJI.test(t)) continue;
    let where = '';
    if (isHeading(n) && LEADING_EMOJI.test(t)) where = 'heading';
    else if (n.tag === 'li' && LEADING_EMOJI.test(t)) where = 'list item';
    else if (n.btn) where = 'button';
    else if (n.own && ONLY_EMOJI.test(n.own)) where = 'icon slot';
    if (!where) continue;
    // A heading and the span that holds its emoji are one use.
    const key = ancestors(n).find((a) => seen.has(a.i));
    if (key) continue;
    seen.add(n.i);
    emojiIcons.push(`${where}: "${short(t)}"`);
  }

  // 7. The same call to action in several sections.
  const ctaMap = new Map();
  for (const n of nodes.filter((x) => x.btn)) {
    const label = text(n).toLowerCase().replace(/[→›»>]+/g, '').replace(/\s+/g, ' ').trim();
    if (!label) continue;
    if (!ctaMap.has(label)) ctaMap.set(label, new Set());
    ctaMap.get(label).add(n.sec);
  }
  const ctas = [...ctaMap].map(([t, s]) => ({ text: t, sections: s.size })).sort((a, b) => b.sections - a.sections || (a.text < b.text ? -1 : 1));

  // 8. Numbers that animate without tabular figures.
  const counters = nodes
    .filter((n) => n.num && (n.num.changed || n.counter) && !n.tab)
    .map((n) => `${n.num.before} -> ${n.num.after}${n.counter ? ' (counter)' : ''}`);

  // 9. Dead controls: links to "#", empty or javascript: links, forms that post to "#".
  const deadControls = [];
  for (const n of nodes) {
    if (n.tag === 'a' && n.href !== null && (n.href.trim() === '#' || n.href.trim() === '' || /^javascript:/i.test(n.href.trim()))) {
      deadControls.push(`link "${short(text(n)) || '(no text)'}" -> "${n.href}"`);
    }
    if (n.tag === 'form' && n.action !== null && (n.action.trim() === '#' || /^javascript:/i.test(n.action.trim()))) {
      deadControls.push(`form -> "${n.action}"`);
    }
  }

  // 10. Boxed containers: a group of content in its own bordered, rounded box. Controls, code
  // blocks and table cells are not counted: a button or a ruled table is not a card.
  const BOX_TAGS = new Set(['div', 'section', 'article', 'li', 'aside', 'figure', 'details', 'a']);
  const inside = (n, tags) => ancestors(n).some((a) => tags.has(a.tag));
  const CODE_TAGS = new Set(['pre', 'code', 'table']);
  const boxedContainers = nodes.filter((n) => BOX_TAGS.has(n.tag) && n.bd && n.rad > 0 && !n.btn && !n.input &&
    n.w >= 160 && n.h >= 80 && children(n).length > 0 && !inside(n, CODE_TAGS) && !children(n).some((c) => c.tag === 'pre' || c.tag === 'code' || c.tag === 'table'))
    .map((n) => `${n.tag}.${short(n.cls).split(' ')[0] || ''} ${n.w}x${n.h}`);

  return { eyebrows, iconCardRows, nestedCards, centeredHero, accentWords, emojiIcons, ctas, counters, deadControls, boxedContainers };
}

export const LAYOUT_SCRIPT = `(async () => {
  const collectPage = ${collectPage.toString()};
  const analyzeLayout = ${analyzeLayout.toString()};
  return analyzeLayout(await collectPage());
})()`;

// Waits for load, fonts and 500 ms without a new resource, capped at 10 seconds.
export const SETTLE_SCRIPT = `(async () => {
  if (document.readyState !== 'complete') await new Promise((r) => addEventListener('load', r, { once: true }));
  try { await document.fonts.ready; } catch {}
  const start = Date.now();
  let n = performance.getEntriesByType('resource').length;
  let quietSince = Date.now();
  while (Date.now() - start < 10000) {
    await new Promise((r) => setTimeout(r, 100));
    const m = performance.getEntriesByType('resource').length;
    if (m !== n) { n = m; quietSince = Date.now(); }
    else if (Date.now() - quietSince >= 500) break;
  }
  return true;
})()`;

export function selectorScript(selector) {
  return `(() => { try { return document.querySelectorAll(${JSON.stringify(selector)}).length; } catch (e) { return { error: String(e && e.message || e) }; } })()`;
}

export async function openLivePage({ url, viewport, chrome }) {
  const exe = findChrome(chrome);
  if (!exe) return { skip: 'no browser: Chrome was not found' };
  let browser;
  try {
    browser = await launchChrome({ headed: false, chrome: exe });
    const vp = viewport || { width: 1440, height: 900, dpr: 1 };
    const page = await openPage(browser, { width: vp.width, height: vp.height, dpr: vp.dpr || 1, mobile: Boolean(vp.mobile), url });
    await page.evaluate(SETTLE_SCRIPT, { awaitPromise: true });
    return {
      page,
      async close() {
        try { await page.close(); } catch {}
        await browser.close();
      },
    };
  } catch (err) {
    if (browser) {
      try { await browser.close(); } catch {}
    }
    return { skip: `no browser: ${String(err && err.message || err).split('\n')[0]}` };
  }
}
