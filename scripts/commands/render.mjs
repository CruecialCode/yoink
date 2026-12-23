import os from 'node:os';
import path from 'node:path';
import { YoinkError } from '../lib/errors.mjs';
import { parseArgs } from '../lib/args.mjs';
import { ensureDir, writeBytes, writeJson, writeText } from '../lib/fsx.mjs';
import { DEFAULT_VIEWPORTS, findRun, loadTarget, paths, rel } from '../lib/run.mjs';
import { scrubText } from '../lib/secrets.mjs';
import { emit, note } from '../lib/out.mjs';
import { launchChrome, openPage } from '../lib/cdp.mjs';
import { stripUrl } from '../lib/netlog.mjs';
import { DOM_JS, TEXT_LENGTH_JS, THIN_TEXT_CHARS, domText, thinWarning, trackNetwork } from './measure.mjs';

export const usage = `Y render <url> [--out <dir>] [--viewport ID] [--chrome PATH] [--headed] [--run D] [--json]
Loads any page headless and keeps what it renders, for pages you need to read rather than measure
(research pages, case studies, app shells whose fetched HTML is empty). Waits for load, fonts and
a quiet network (at most 10 s), then writes dom.html (the rendered DOM), text.txt (visible text,
one block per line, headings as #), full.png (the full page, at most 12,000 px tall) and
media.json (images, videos, audio and fonts with URL, size and alt, srcset candidates, CSS
backgrounds and <source> URLs, largest first). It clicks nothing and submits nothing. Default
--out: raw/pages/<host>-<path> in the run, or a folder in the OS temp dir without one.`;

const FULL_CAP = 12000;
const QUIET_MS = 500;
const QUIET_CAP_MS = 10000;
const PROBE_MS = 3000;
const PROBE_MAX = 60;

// Visible text, one block per line: text nodes are grouped by their nearest ancestor that is not
// laid out inline, so a paragraph with links in it stays one line.
function textWalk() {
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'SVG']);
  const visible = (el) => {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
    }
    return true;
  };
  const blockOf = (el) => {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const d = getComputedStyle(n).display;
      if (!d.startsWith('inline') && d !== 'contents') return n;
    }
    return document.body;
  };
  const blocks = [];
  const byEl = new Map();
  const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT, {
    acceptNode: (t) => {
      for (let n = t.parentElement; n; n = n.parentElement) if (SKIP.has(n.tagName.toUpperCase())) return NodeFilter.FILTER_REJECT;
      return t.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    },
  });
  const seen = new WeakMap();
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    const parent = t.parentElement;
    let ok = seen.get(parent);
    if (ok === undefined) { ok = visible(parent); seen.set(parent, ok); }
    if (!ok) continue;
    const b = blockOf(parent);
    let entry = byEl.get(b);
    if (!entry) {
      const h = b.closest('h1, h2, h3, h4, h5, h6');
      entry = { level: h ? Number(h.tagName[1]) : 0, parts: [] };
      byEl.set(b, entry);
      blocks.push(entry);
    }
    entry.parts.push(t.nodeValue);
  }
  return blocks.map((b) => {
    const text = b.parts.join('').replace(/\s+/g, ' ').trim();
    return text && b.level ? `${'#'.repeat(b.level)} ${text}` : text;
  }).filter(Boolean);
}

// Every media URL the page refers to, with what the page knows of its size. Candidates the page
// did not load (other srcset widths, CSS backgrounds below the fold) are loaded once, read only,
// for their natural size, so the list can be sorted largest first.
async function mediaWalk(opts) {
  const abs = (u) => { try { return new URL(u, document.baseURI).href; } catch { return null; } };
  const out = { images: new Map(), videos: new Map(), audio: new Map(), fonts: new Map() };
  const add = (kind, url, info = {}) => {
    const u = abs(url);
    if (!u || /^data:|^blob:|^javascript:/i.test(u)) return;
    const prev = out[kind].get(u) || { url: u, width: null, height: null, alt: null };
    for (const [k, v] of Object.entries(info)) if (v !== null && v !== undefined && v !== '' && (prev[k] === null || prev[k] === undefined)) prev[k] = v;
    out[kind].set(u, prev);
  };
  const srcset = (value) => String(value || '').split(/,\s+(?=\S)/).map((c) => {
    const [url, d] = c.trim().split(/\s+/);
    const w = d && /^\d+w$/.test(d) ? Number(d.slice(0, -1)) : null;
    return { url, w };
  }).filter((c) => c.url);

  for (const img of document.querySelectorAll('img')) {
    const alt = img.getAttribute('alt');
    if (img.currentSrc) add('images', img.currentSrc, { width: img.naturalWidth || null, height: img.naturalHeight || null, alt });
    if (img.getAttribute('src')) add('images', img.getAttribute('src'), { alt });
    for (const c of srcset(img.getAttribute('srcset'))) add('images', c.url, { width: c.w, alt });
  }
  for (const s of document.querySelectorAll('picture source')) {
    const alt = s.parentElement?.querySelector('img')?.getAttribute('alt') ?? null;
    for (const c of srcset(s.getAttribute('srcset'))) add('images', c.url, { width: c.w, alt });
  }
  for (const el of document.querySelectorAll('*')) {
    const bg = getComputedStyle(el).backgroundImage;
    if (!bg || bg === 'none') continue;
    for (const m of bg.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/g)) add('images', m[2], { alt: el.getAttribute('aria-label') || null });
  }
  for (const v of document.querySelectorAll('video')) {
    const alt = v.getAttribute('aria-label') || v.getAttribute('title');
    const size = { width: v.videoWidth || Number(v.getAttribute('width')) || null, height: v.videoHeight || Number(v.getAttribute('height')) || null, alt };
    if (v.currentSrc || v.getAttribute('src')) add('videos', v.currentSrc || v.getAttribute('src'), size);
    for (const s of v.querySelectorAll('source')) if (s.getAttribute('src')) add('videos', s.getAttribute('src'), size);
    if (v.getAttribute('poster')) add('images', v.getAttribute('poster'), { alt });
  }
  for (const a of document.querySelectorAll('audio')) {
    const alt = a.getAttribute('aria-label') || a.getAttribute('title');
    if (a.currentSrc || a.getAttribute('src')) add('audio', a.currentSrc || a.getAttribute('src'), { alt });
    for (const s of a.querySelectorAll('source')) if (s.getAttribute('src')) add('audio', s.getAttribute('src'), { alt });
  }
  for (const sheet of document.styleSheets) {
    let rules;
    try { rules = sheet.cssRules; } catch { continue; }
    for (const r of rules) {
      if (r.type !== CSSRule.FONT_FACE_RULE) continue;
      const family = r.style.getPropertyValue('font-family').replace(/^["']|["']$/g, '').trim();
      for (const m of r.style.getPropertyValue('src').matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/g)) {
        const u = m[2];
        try { add('fonts', new URL(u, sheet.href || document.baseURI).href, { family }); } catch { /* bad url */ }
      }
    }
  }
  for (const e of performance.getEntriesByType('resource')) {
    if (/\.(woff2?|ttf|otf|eot)(\?|#|$)/i.test(e.name)) add('fonts', e.name);
  }

  const probe = [...out.images.values()].filter((i) => i.height === null).slice(0, opts.max);
  await Promise.race([
    Promise.all(probe.map((i) => new Promise((resolve) => {
      const im = new Image();
      im.onload = () => { if (!i.width) i.width = im.naturalWidth; if (i.width === im.naturalWidth) i.height = im.naturalHeight; resolve(); };
      im.onerror = () => resolve();
      im.src = i.url;
    }))),
    new Promise((r) => setTimeout(r, opts.ms)),
  ]);
  const largest = (a, b) => ((b.width || 0) * (b.height || b.width || 0)) - ((a.width || 0) * (a.height || a.width || 0));
  return {
    images: [...out.images.values()].sort(largest),
    videos: [...out.videos.values()].sort(largest),
    audio: [...out.audio.values()],
    fonts: [...out.fonts.values()].map(({ url, family }) => ({ url, ...(family ? { family } : {}) })),
  };
}

const call = (fn, arg) => `(${fn.toString()})(${arg === undefined ? '' : JSON.stringify(arg)})`;

export function pageFolderName(url) {
  const u = new URL(url);
  const words = (s) => String(s).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const host = [...words(u.hostname.replace(/^www\./, '')), ...(u.port ? [u.port] : [])].join('-');
  const p = words(decodeURIComponent(u.pathname)).slice(0, 8).join('-');
  return p ? `${host}-${p}` : host;
}

export async function renderPage(url, { out, viewport, chrome, headed } = {}) {
  const vp = viewport || DEFAULT_VIEWPORTS[0];
  ensureDir(out);
  const warnings = [];
  const browser = await launchChrome({ headed, chrome });
  try {
    const page = await openPage(browser, { width: vp.width, height: vp.height, dpr: vp.dpr ?? 1, mobile: !!vp.mobile });
    const net = trackNetwork(page);
    await page.goto(url);
    await page.evaluate(`(async () => {
      if (document.readyState !== 'complete') await new Promise((r) => addEventListener('load', r, { once: true }));
      await document.fonts.ready;
      return true;
    })()`, { awaitPromise: true });
    if (!await net.quiet(QUIET_MS, QUIET_CAP_MS)) warnings.push(`the network never went quiet for ${QUIET_MS} ms within ${QUIET_CAP_MS / 1000} s`);
    await page.evaluate('document.fonts.ready.then(() => true)', { awaitPromise: true });

    const files = {};
    files.dom = path.join(out, 'dom.html');
    writeText(files.dom, domText(await page.evaluate(DOM_JS)));
    const lines = await page.evaluate(call(textWalk));
    files.text = path.join(out, 'text.txt');
    writeText(files.text, lines.map((l) => scrubText(l).text).join('\n') + (lines.length ? '\n' : ''));
    const chars = await page.evaluate(TEXT_LENGTH_JS);
    if (chars < THIN_TEXT_CHARS) warnings.push(thinWarning(chars));
    files.full = path.join(out, 'full.png');
    writeBytes(files.full, await page.screenshot({ full: true, maxHeight: FULL_CAP }));
    const media = await page.evaluate(call(mediaWalk, { max: PROBE_MAX, ms: PROBE_MS }), { awaitPromise: true });
    for (const list of Object.values(media)) for (const m of list) m.url = stripUrl(m.url);
    files.media = path.join(out, 'media.json');
    writeJson(files.media, media);
    const title = scrubText(await page.evaluate('document.title')).text;
    const finalUrl = stripUrl(await page.evaluate('location.href'));
    await page.close();
    return { url: finalUrl, title, out, files, chars, lines: lines.length, media, warnings, viewport: vp };
  } finally {
    await browser.close();
  }
}

export default async function run(ctx) {
  const { flags, positionals } = parseArgs(ctx.argv, {
    flags: { out: 'string', viewport: 'string', chrome: 'string', headed: 'boolean', run: 'string', json: 'boolean' },
  });
  if (positionals.length !== 1) throw new YoinkError('usage: Y render <url> [--out DIR] (Y render --help)', 2);
  const url = positionals[0];
  if (!/^https?:\/\//.test(url) && !/^file:\/\//.test(url)) throw new YoinkError(`${url} is not an http(s) URL`, 2);
  let runDir = null;
  try {
    runDir = findRun(flags.run, ctx.cwd);
  } catch (err) {
    if (flags.run) throw err;
  }
  const target = runDir ? loadTarget(runDir) : null;
  const viewports = target ? target.viewports : DEFAULT_VIEWPORTS;
  let viewport = viewports[0];
  if (flags.viewport) {
    viewport = viewports.find((v) => String(v.id) === flags.viewport);
    if (!viewport) throw new YoinkError(`viewport "${flags.viewport}" is not defined${target ? ' in target.yaml' : ''}`, 2);
  }
  const name = pageFolderName(url);
  let out;
  if (flags.out) out = path.resolve(runDir || ctx.cwd, flags.out);
  else if (runDir) out = path.join(paths(runDir, target).raw, 'pages', name);
  else out = path.join(os.tmpdir(), 'yoink-render', name);

  const r = await renderPage(url, { out, viewport, chrome: flags.chrome, headed: flags.headed });
  for (const w of r.warnings) note(`yoink: warning: ${w}`);
  const show = (f) => (runDir ? rel(runDir, f) : f);
  const counts = Object.fromEntries(Object.entries(r.media).map(([k, v]) => [k, v.length]));
  emit(ctx, [
    `rendered ${r.url} (${viewport.id} ${viewport.width}x${viewport.height}) -> ${show(out)}`,
    `  ${r.lines} text blocks, ${r.chars} characters; ${counts.images} images, ${counts.videos} videos, ${counts.audio} audio, ${counts.fonts} fonts`,
  ], {
    url: r.url, title: r.title, out: show(out), viewport: viewport.id, chars: r.chars, blocks: r.lines, media: counts,
    files: Object.fromEntries(Object.entries(r.files).map(([k, f]) => [k, show(f)])), warnings: r.warnings,
  });
  return 0;
}
