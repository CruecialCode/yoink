// The fixture site: a tiny product with a toast, served on loopback only. `variant: 'drift'` is the
// same site with a different button colour, a 600 ms toast and one changed string: a clone that
// must fail parity.
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { encodePng } from '../../../scripts/lib/png.mjs';

const VARIANTS = {
  source: { accent: '#171717', accentHover: '#333333', toastMs: 400, empty: 'No toasts yet.' },
  drift: { accent: '#2563eb', accentHover: '#1d4ed8', toastMs: 600, empty: 'Nothing here yet.' },
};

function css(v) {
  return `:root {
  --ink: #171717;
  --muted: #6f6f6f;
  --ground: #fcfcfc;
  --line: #ededed;
  --radius: 6px;
}
* { box-sizing: border-box; }
html, body { margin: 0; }
body {
  background: var(--ground);
  color: var(--ink);
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 16px;
  line-height: 24px;
}
main { max-width: 672px; margin: 0 auto; padding: 64px 24px; }
h1 {
  font-size: 32px;
  line-height: 40px;
  font-weight: 600;
  letter-spacing: -0.02em;
  margin: 0 0 16px;
  animation: rise 200ms ease-out both;
}
@keyframes rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
p { margin: 0 0 24px; }
.muted { color: var(--muted); font-size: 13px; line-height: 20px; }
.row { display: flex; gap: 8px; align-items: center; margin-bottom: 24px; }
button {
  font: inherit;
  font-size: 14px;
  line-height: 20px;
  font-weight: 500;
  padding: 8px 16px;
  border-radius: var(--radius);
  cursor: pointer;
}
.primary {
  background: ${v.accent};
  color: #ffffff;
  border: 1px solid ${v.accent};
  transition: background-color 150ms ease, border-color 150ms ease;
}
.primary:hover { background: ${v.accentHover}; border-color: ${v.accentHover}; }
.primary:focus-visible { outline: 2px solid #2563eb; outline-offset: 2px; }
.secondary { background: #ffffff; color: var(--ink); border: 1px solid var(--line); }
.secondary:hover { background: #f5f5f5; }
.danger { background: #ffffff; color: #b91c1c; border: 1px solid #fecaca; }
.icon { width: 16px; height: 16px; }
.toasts { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.toast {
  background: #ffffff;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  padding: 12px 16px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
  opacity: 0;
  transform: translateY(60px);
  transition: transform ${v.toastMs}ms ease, opacity ${v.toastMs}ms ease;
}
.toast.in { opacity: 1; transform: none; }
.empty[hidden] { display: none; }
a { color: var(--ink); }
@media (max-width: 640px) { main { padding: 32px 16px; } h1 { font-size: 24px; line-height: 32px; } }
`;
}

function layout(title, body, v) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="stylesheet" href="/style.css">
</head>
<body>
<main>
${body}
</main>
</body>
</html>
`;
}

function home(v) {
  return layout('Toast fixture', `<h1>Toasts, on time</h1>
<p>A small page with one action. Press the button and a toast slides in.</p>
<div class="row">
  <button class="primary" type="button" id="render"><svg class="icon lucide lucide-bell" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/></svg> Render a toast</button>
  <button class="secondary" type="button" id="clear">Clear</button>
</div>
<p class="muted empty" id="empty">${v.empty}</p>
<ol class="toasts" role="status" id="toasts"></ol>
<p class="muted"><a href="/about">About this page</a></p>
<script>
  const list = document.getElementById('toasts');
  const empty = document.getElementById('empty');
  let n = 0;
  function sync() { empty.hidden = list.children.length > 0; }
  document.getElementById('render').addEventListener('click', () => {
    n += 1;
    const li = document.createElement('li');
    li.className = 'toast';
    li.setAttribute('data-toast', '');
    li.setAttribute('data-toast-source', '');
    li.textContent = 'Toast number ' + n;
    // ?order=newest-first puts each new toast ahead of the older ones, as many toast stacks do.
    const newestFirst = new URLSearchParams(location.search).get('order') === 'newest-first';
    if (newestFirst) list.prepend(li); else list.appendChild(li);
    while (list.children.length > 3) list.removeChild(newestFirst ? list.lastElementChild : list.firstElementChild);
    sync();
    li.getBoundingClientRect();
    requestAnimationFrame(() => li.classList.add('in'));
  });
  document.getElementById('clear').addEventListener('click', () => { list.textContent = ''; sync(); });
  fetch('/api/items?page=1&q=toast').then((r) => r.json()).then((d) => { document.body.dataset.items = String(d.items.length); });
  sync();
</script>`, v);
}

function about(v) {
  return layout('About the fixture', `<h1>About</h1>
<p>This page exists so a scenario has somewhere to go and come back from.</p>
<p><a href="/">Back to the toasts</a></p>`, v);
}

// For the safety tests: a button whose words trip the tripwire, and one that writes over the network.
function danger(v) {
  return layout('Danger fixture', `<h1>Settings</h1>
<div class="row">
  <button class="danger" type="button" id="del">Delete</button>
  <button class="secondary" type="button" id="sync">Sync now</button>
</div>
<p class="muted" id="result">idle</p>
<p><input id="name" aria-label="Name" style="font: inherit; padding: 4px 8px"></p>
<div id="pad" style="width: 300px; height: 120px; border: 1px dashed var(--line)">Drag here</div>
<script>
  let down = null;
  const pad = document.getElementById('pad');
  pad.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, moves: 0 }; });
  pad.addEventListener('pointermove', (e) => { if (down) down.moves += 1; });
  addEventListener('pointerup', (e) => {
    if (!down) return;
    document.body.dataset.drag = JSON.stringify({ dx: Math.round(e.clientX - down.x), dy: Math.round(e.clientY - down.y), moves: down.moves });
    down = null;
  });
  document.getElementById('sync').addEventListener('click', () => {
    fetch('/api/items', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'note', done: false, tags: ['a'] }) })
      .then((r) => r.json()).then(() => { document.getElementById('result').textContent = 'synced'; })
      .catch(() => { document.getElementById('result').textContent = 'failed'; });
  });
  document.getElementById('del').addEventListener('click', () => { document.getElementById('result').textContent = 'deleted'; });
</script>`, v);
}

// For traces: a bar whose keyframe animation restarts on every press (an interruption jumps), and
// a stack whose front card stays put while the two behind it fan out.
function motion(v) {
  return layout('Motion fixture', `<style>
  .bar { width: 40px; height: 40px; background: var(--ink); border-radius: var(--radius); }
  .bar.play { animation: slide 1000ms linear both; }
  @keyframes slide { from { transform: translateX(0); } to { transform: translateX(300px); } }
  .stack { list-style: none; margin: 24px 0; padding: 0; position: relative; height: 160px; }
  .stack li { position: absolute; inset: 0 0 auto 0; height: 40px; background: #ffffff; border: 1px solid var(--line);
    border-radius: var(--radius); padding: 8px 16px; transition: transform 300ms ease; }
  .stack.open li:nth-child(2) { transform: translateY(48px); }
  .stack.open li:nth-child(3) { transform: translateY(96px); }
</style>
<h1>Motion</h1>
<div class="row">
  <button class="primary" type="button" id="play">Play</button>
  <button class="secondary" type="button" id="expand">Expand</button>
</div>
<div class="bar" id="bar"></div>
<ul class="stack" id="stack"><li data-card>First card</li><li data-card>Second card</li><li data-card>Third card</li></ul>
<script>
  const bar = document.getElementById('bar');
  document.getElementById('play').addEventListener('click', () => {
    bar.classList.remove('play');
    void bar.offsetWidth;
    bar.classList.add('play');
  });
  document.getElementById('expand').addEventListener('click', () => document.getElementById('stack').classList.toggle('open'));
</script>`, v);
}

// An app shell: the served HTML is an empty root; after load a script fetches the content as JSON
// and fills the root with text, a srcset image, a picture, a CSS background and a video source.
const SHELL_HTML = `<h1>Studio notes</h1>
<h2>How the work was made</h2>
<p>Every screen in this case study was drawn by hand first, then rebuilt in code by the same two people, so the type and the spacing never drifted apart between the sketch and the product.</p>
<h3>Credits</h3>
<p>Design and build by a small studio of two.</p>
<img alt="Hero" width="200" height="100" src="/img/hero-200x100.png" srcset="/img/hero-200x100.png 1x, /img/hero-400x200.png 2x">
<picture><source srcset="/img/wide-600x200.png" media="(min-width: 800px)"><img alt="Wide" src="/img/wide-300x100.png"></picture>
<div class="hero"></div>
<video width="160" height="90"><source src="/media/clip.mp4" type="video/mp4"></video>`;

function shell(v) {
  return layout('Shell fixture', `<style>
  .hero { width: 320px; height: 120px; background-image: url('/img/bg-320x120.png'); background-size: cover; }
</style>
<div id="app"></div>
<script>
  addEventListener('load', () => setTimeout(() => {
    fetch('/api/shell').then((r) => r.json()).then((d) => { document.getElementById('app').innerHTML = d.html; });
  }, 50));
</script>`, v);
}

// Almost no text, set in build-time alias families: the thin-page warning and font stacks that
// need their declaration to be read.
function thin(v) {
  return layout('Thin fixture', `<p style="font-family: __Inter_a1b2c3, __Inter_Fallback_a1b2c3">Sign in</p>
<p><code style="font-family: Mono, ui-monospace, monospace">v1</code></p>`, v);
}

function png(name) {
  const m = name.match(/-(\d+)x(\d+)\.png$/);
  const width = m ? Math.min(2000, Number(m[1])) : 1;
  const height = m ? Math.min(2000, Number(m[2])) : 1;
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set([200, 120, 40, 255], i);
  return encodePng({ width, height, data });
}

// Hand-written built CSS for Y css: an @import of the font faces, a brand prefix, a framework
// prefix and preflight comment, light and dark pairs, and comments and strings holding braces.
const BRAND_CSS = `/*! tailwindcss v3.4.1 | MIT License | https://tailwindcss.com */
@import url("/css/fonts.css");
/* a comment with { braces } and ; semicolons */
:root {
  --acme-color-ink: #171717;
  --acme-color-ground: #FFF;
  --acme-color-line: rgb(237 237 237);
  --acme-space-1: 4px;
  --tw-ring-offset-width: 0px;
  --tw-ring-color: rgb(59 130 246 / 0.5);
  --tw-shadow: 0 0 #0000;
  --duration-fast: 150ms;
  --ease-out: cubic-bezier(.2, 0, 0, 1);
}
[data-theme=dark] { --acme-color-ground: #0b0b0c; --acme-color-ink: #fafafa; }
@media (prefers-color-scheme: dark) { :root { --acme-color-line: #222; } }
body { font-family: "Acme Sans", system-ui, sans-serif; color: var(--acme-color-ink); background: #ffffff; }
h1 { font-family: 'Acme Display', serif; color: #171717; }
.quote::before { content: "{ not a block; }"; color: #171717; }
.btn { transition: background-color 150ms ease, transform .2s cubic-bezier(.2,0,0,1) 50ms; background: url(/img/a;b.png); }
@supports (display: grid) { .grid { display: grid; color: rgba(0, 0, 0, 0.5); } }
@keyframes spin { from { transform: rotate(0) } to { transform: rotate(360deg) } }
.spin { animation: spin 1s linear infinite; }
`;

const FONTS_CSS = `@font-face { font-family: "Acme Sans"; font-weight: 400; src: url("../fonts/acme-sans.woff2") format("woff2"), url(../fonts/acme-sans.woff) format("woff"); }
@font-face { font-family: "Acme Display"; font-style: italic; font-weight: 700; src: url('/fonts/acme-display.woff2') format('woff2'); }
`;

function brand(v) {
  return layout('Brand fixture', `<style>.x { color: #6f6f6f; }</style>
<link rel="stylesheet" href="/css/brand.css?v=3">
<h1>Brand</h1>`, v);
}

const ITEMS = { items: [{ id: 1, name: 'First', done: false }, { id: 2, name: 'Second', done: true }], total: 2 };

function send(res, status, type, body) {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(body);
}

export const SHEETS = { brand: BRAND_CSS, fonts: FONTS_CSS };

export function start({ port = 0, variant = 'source', host = '127.0.0.1' } = {}) {
  const v = VARIANTS[variant];
  if (!v) throw new Error(`unknown fixture variant ${variant}`);
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://fixture');
    const p = url.pathname;
    if (req.method === 'GET' && p === '/') return send(res, 200, 'text/html; charset=utf-8', home(v));
    if (req.method === 'GET' && p === '/about') return send(res, 200, 'text/html; charset=utf-8', about(v));
    if (req.method === 'GET' && p === '/danger') return send(res, 200, 'text/html; charset=utf-8', danger(v));
    if (req.method === 'GET' && p === '/motion') return send(res, 200, 'text/html; charset=utf-8', motion(v));
    if (req.method === 'GET' && p === '/shell') return send(res, 200, 'text/html; charset=utf-8', shell(v));
    if (req.method === 'GET' && p === '/api/shell') return send(res, 200, 'application/json', JSON.stringify({ html: SHELL_HTML }));
    if (req.method === 'GET' && p === '/brand') return send(res, 200, 'text/html; charset=utf-8', brand(v));
    if (req.method === 'GET' && p === '/css/brand.css') return send(res, 200, 'text/css; charset=utf-8', BRAND_CSS);
    if (req.method === 'GET' && p === '/css/fonts.css') return send(res, 200, 'text/css; charset=utf-8', FONTS_CSS);
    if (req.method === 'GET' && p === '/thin') return send(res, 200, 'text/html; charset=utf-8', thin(v));
    if (req.method === 'GET' && /^\/img\/[\w-]+\.png$/.test(p)) return send(res, 200, 'image/png', png(p));
    if (req.method === 'GET' && p === '/style.css') return send(res, 200, 'text/css; charset=utf-8', css(v));
    if (req.method === 'GET' && p === '/api/items') return send(res, 200, 'application/json', JSON.stringify(ITEMS));
    if (req.method === 'GET' && /^\/api\/items\/\d+$/.test(p)) {
      const id = Number(p.split('/').pop());
      return send(res, 200, 'application/json', JSON.stringify(ITEMS.items.find((i) => i.id === id) || { id, name: null }));
    }
    if (req.method === 'POST' && p === '/api/items') {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        let body;
        try {
          body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        } catch {
          return send(res, 400, 'application/json', '{"error":"bad json"}');
        }
        return send(res, 201, 'application/json', JSON.stringify({ ok: true, item: { id: 3, ...body } }));
      });
      return undefined;
    }
    if (p === '/favicon.ico') return send(res, 204, 'image/x-icon', '');
    return send(res, 404, 'text/plain; charset=utf-8', 'not found');
  });
  const sockets = new Set();
  server.on('connection', (s) => {
    sockets.add(s);
    s.on('close', () => sockets.delete(s));
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      const { port: actual } = server.address();
      resolve({
        url: `http://${host}:${actual}`,
        port: actual,
        close: () => new Promise((r) => {
          for (const s of sockets) s.destroy();
          server.close(() => r());
        }),
      });
    });
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const variant = process.argv.includes('--drift') ? 'drift' : 'source';
  const portArg = process.argv.find((a) => /^--port=\d+$/.test(a));
  const s = await start({ port: portArg ? Number(portArg.split('=')[1]) : 4173, variant });
  process.stdout.write(`fixture (${variant}) on ${s.url}\n`);
}
