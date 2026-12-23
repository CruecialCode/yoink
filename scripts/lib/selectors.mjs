import { YoinkError } from './errors.mjs';

// The in-page library. It is serialised with toString() and evaluated in the page, so it must not
// close over anything in this module. Installed once per document as window.__yoink.
function yoinkPageLib() {
  if (window.__yoink && window.__yoink.v === 1) return window.__yoink;
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'META', 'LINK', 'TITLE']);
  const INTERACTIVE = 'button, a[href], input, select, textarea, summary, label, [role=button], [role=link], [role=tab], '
    + '[role=menuitem], [role=option], [role=checkbox], [role=radio], [role=switch], [tabindex]:not([tabindex="-1"])';
  // Fresh per call: opacity changes while a transition runs.
  let opacityCache = new WeakMap();

  const norm = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();

  function effectiveOpacity(el) {
    if (!el || el.nodeType !== 1) return 1;
    if (opacityCache.has(el)) return opacityCache.get(el);
    const own = Number(getComputedStyle(el).opacity);
    const v = (Number.isFinite(own) ? own : 1) * effectiveOpacity(el.parentElement);
    opacityCache.set(el, v);
    return v;
  }

  function visible(el) {
    if (!el || el.nodeType !== 1) return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') return false;
    return effectiveOpacity(el) > 0;
  }

  function implicitRole(el) {
    const tag = el.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) return 'heading';
    switch (tag) {
      case 'button': return 'button';
      case 'a': return el.hasAttribute('href') ? 'link' : null;
      case 'input': {
        const t = (el.getAttribute('type') || 'text').toLowerCase();
        if (['button', 'submit', 'reset', 'image'].includes(t)) return 'button';
        if (t === 'checkbox') return 'checkbox';
        if (t === 'radio') return 'radio';
        if (t === 'range') return 'slider';
        if (t === 'search') return 'searchbox';
        if (t === 'number') return 'spinbutton';
        if (t === 'hidden') return null;
        return 'textbox';
      }
      case 'select': return el.multiple || Number(el.getAttribute('size')) > 1 ? 'listbox' : 'combobox';
      case 'textarea': return 'textbox';
      case 'img': return el.getAttribute('alt') === '' ? 'presentation' : 'img';
      case 'li': return 'listitem';
      case 'ul': case 'ol': return 'list';
      case 'nav': return 'navigation';
      case 'dialog': return 'dialog';
      case 'p': return 'paragraph';
      case 'main': return 'main';
      default: return null;
    }
  }

  function role(el) {
    const explicit = norm(el.getAttribute && el.getAttribute('role')).split(' ')[0];
    return explicit || implicitRole(el);
  }

  function textOf(el) {
    if (el.tagName === 'INPUT' && /^(button|submit|reset)$/i.test(el.type)) return norm(el.value);
    return norm(el.textContent);
  }

  function name(el) {
    const aria = norm(el.getAttribute('aria-label'));
    if (aria) return aria;
    const by = el.getAttribute('aria-labelledby');
    if (by) {
      const t = norm(by.split(/\s+/).map((id) => {
        const r = document.getElementById(id);
        return r ? r.textContent : '';
      }).join(' '));
      if (t) return t;
    }
    if (el.labels && el.labels.length) {
      const t = norm([...el.labels].map((l) => l.textContent).join(' '));
      if (t) return t;
    }
    const alt = norm(el.getAttribute('alt'));
    if (alt) return alt;
    const title = norm(el.getAttribute('title'));
    if (title) return title;
    const t = textOf(el);
    if (t) return t;
    return norm(el.getAttribute('placeholder'));
  }

  function all() {
    const out = [];
    const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_ELEMENT, {
      acceptNode: (n) => (SKIP.has(n.tagName) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    if (document.body) out.push(document.body);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) out.push(n);
    return out;
  }

  function interactive(el) {
    try {
      return el.matches(INTERACTIVE);
    } catch {
      return false;
    }
  }

  function candidates(sel) {
    if (sel.kind === 'css') {
      try {
        return [...document.querySelectorAll(sel.value)];
      } catch (err) {
        throw new Error(`bad CSS selector ${sel.value}: ${err.message}`);
      }
    }
    if (sel.kind === 'role') {
      return all().filter((el) => role(el) === sel.role && (sel.name == null || name(el) === norm(sel.name)));
    }
    const want = norm(sel.value);
    const test = sel.kind === 'text' ? (t) => t === want : (t) => t.toLowerCase().includes(want.toLowerCase());
    const matches = all().filter((el) => test(textOf(el)));
    const set = new Set(matches);
    const deepest = matches.filter((el) => {
      for (const o of el.querySelectorAll('*')) if (set.has(o)) return false;
      return true;
    });
    // The deepest match is often a span inside the button: lift it to the control it sits in.
    const lifted = deepest.map((el) => {
      const c = el.closest(INTERACTIVE);
      return c && test(textOf(c)) ? c : el;
    });
    const seen = new Set();
    const uniq = lifted.filter((el) => (seen.has(el) ? false : (seen.add(el), true)));
    const inter = uniq.filter(interactive);
    return inter.length ? [...inter, ...uniq.filter((el) => !interactive(el))] : uniq;
  }

  function find(sel, { visibleOnly = true } = {}) {
    opacityCache = new WeakMap();
    for (const el of candidates(sel)) if (!visibleOnly || visible(el)) return el;
    return null;
  }

  const round = (n) => Math.round(n * 100) / 100;

  function describe(el) {
    const r = el.getBoundingClientRect();
    return {
      tag: el.tagName.toLowerCase(),
      role: role(el),
      name: name(el).slice(0, 200),
      text: textOf(el).slice(0, 200),
      x: round(r.left + r.width / 2),
      y: round(r.top + r.height / 2),
      box: { x: round(r.left), y: round(r.top), w: round(r.width), h: round(r.height) },
      page_box: { x: round(r.left + window.scrollX), y: round(r.top + window.scrollY), w: round(r.width), h: round(r.height) },
    };
  }

  function resolve(sel, { scroll = true, visibleOnly = true } = {}) {
    const el = find(sel, { visibleOnly });
    if (!el) return null;
    if (scroll) {
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth || r.bottom > innerHeight || r.right > innerWidth) {
        el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      }
    }
    Y.last = el;
    return describe(el);
  }

  function ownText(el) {
    let s = '';
    for (const n of el.childNodes) if (n.nodeType === 3) s += ` ${n.nodeValue}`;
    return norm(s);
  }

  // The visible text of the page, one entry per element with its own text, in document order.
  // clip: {x, y, w, h} in page coordinates.
  function visibleText(clip) {
    opacityCache = new WeakMap();
    const out = [];
    for (const el of all()) {
      const t = ownText(el);
      if (!t || !visible(el)) continue;
      if (clip) {
        const r = el.getBoundingClientRect();
        const x = r.left + window.scrollX;
        const y = r.top + window.scrollY;
        if (x + r.width <= clip.x || y + r.height <= clip.y || x >= clip.x + clip.w || y >= clip.y + clip.h) continue;
      }
      out.push({ text: t, tag: el.tagName.toLowerCase(), role: role(el) });
    }
    return out;
  }

  function cssPath(el) {
    if (el.id && /^[A-Za-z][\w-]*$/.test(el.id)) return `#${el.id}`;
    const parts = [];
    for (let n = el; n && n.nodeType === 1 && n !== document.documentElement; n = n.parentElement) {
      if (n.id && /^[A-Za-z][\w-]*$/.test(n.id)) {
        parts.unshift(`#${n.id}`);
        break;
      }
      let part = n.tagName.toLowerCase();
      const parent = n.parentElement;
      if (parent) {
        const same = [...parent.children].filter((c) => c.tagName === n.tagName);
        if (same.length > 1) part += `:nth-of-type(${same.indexOf(n) + 1})`;
      }
      parts.unshift(part);
    }
    return parts.join(' > ');
  }

  const Y = { v: 1, norm, visible, role, name, textOf, ownText, find, describe, resolve, visibleText, cssPath, all, interactive, last: null };
  Object.defineProperty(window, '__yoink', { value: Y, configurable: true, enumerable: false, writable: true });
  return Y;
}

export const PAGE_LIB = `(${yoinkPageLib.toString()})()`;

// An expression that installs the library and evaluates `body` with it bound to Y.
export function withLib(body) {
  return `(() => { const Y = ${PAGE_LIB}; return (${body}); })()`;
}

const ROLE_RE = /^([a-z]+)\s*(?:\[\s*name\s*=\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")\s*\])?$/i;

export function parseSelector(selector) {
  const s = String(selector ?? '').trim();
  if (!s) throw new YoinkError('empty selector');
  if (s.startsWith('text~=')) return { kind: 'textContains', value: s.slice(6) };
  if (s.startsWith('text=')) return { kind: 'text', value: s.slice(5) };
  if (s.startsWith('role=')) {
    const m = s.slice(5).trim().match(ROLE_RE);
    if (!m) throw new YoinkError(`bad role selector ${s}: expected role=<role>[name='…']`);
    const nm = m[2] ?? m[3];
    return { kind: 'role', role: m[1].toLowerCase(), name: nm === undefined ? null : nm.replace(/\\(.)/g, '$1') };
  }
  if (s.startsWith('css=')) return { kind: 'css', value: s.slice(4) };
  return { kind: 'css', value: s };
}

// @alias -> the selector for this side. An alias is a string (both sides) or {source, clone}.
export function expandAlias(selector, aliases = {}, side = 'source') {
  const s = String(selector ?? '').trim();
  if (!s.startsWith('@')) return s;
  const key = s.slice(1);
  const a = aliases && aliases[key];
  if (a === undefined) throw new YoinkError(`unknown alias ${s}: add it to the scenario's aliases`);
  const v = typeof a === 'string' ? a : a && a[side];
  if (!v) throw new YoinkError(`alias ${s} has no selector for the ${side} side`);
  if (String(v).startsWith('@')) throw new YoinkError(`alias ${s} points at another alias`);
  return String(v);
}

export function compile(selector, aliases, side) {
  return parseSelector(expandAlias(selector, aliases, side));
}

// -> {tag, role, name, text, x, y, box, page_box}; throws naming the selector when nothing visible
// matches.
export async function resolve(page, selector, aliases = {}, side = 'source', { scroll = true, visibleOnly = true } = {}) {
  const sel = compile(selector, aliases, side);
  const found = await page.evaluate(withLib(`Y.resolve(${JSON.stringify(sel)}, ${JSON.stringify({ scroll, visibleOnly })})`));
  if (!found) throw new YoinkError(`no ${visibleOnly ? 'visible ' : ''}element matches ${selector}`);
  return found;
}

// Like resolve, but null instead of throwing, and no scrolling.
export async function query(page, selector, aliases = {}, side = 'source', { visibleOnly = true } = {}) {
  const sel = compile(selector, aliases, side);
  return page.evaluate(withLib(`Y.resolve(${JSON.stringify(sel)}, ${JSON.stringify({ scroll: false, visibleOnly })})`));
}
