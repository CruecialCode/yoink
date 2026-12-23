// The taste canvas board: lays the pieces out, labels them, plays and pauses their motion, and
// shows one piece alone with ?piece=<id>. No dependencies; opens from disk.
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  var DEFAULT_W = 420;
  var MAX_W = 960;
  var GENERIC = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-serif|ui-sans-serif|ui-monospace|ui-rounded|emoji|math|fangsong|-apple-system|blinkmacsystemfont)$/i;

  // Browsers without declarative shadow DOM leave the <template> in place: attach it by hand.
  function attachShadows(scope) {
    var templates = scope.querySelectorAll('template[shadowrootmode], template[shadowroot]');
    for (var i = 0; i < templates.length; i++) {
      var tpl = templates[i];
      var host = tpl.parentNode;
      if (!host || host.nodeType !== 1 || host.shadowRoot) continue;
      var mode = tpl.getAttribute('shadowrootmode') || tpl.getAttribute('shadowroot') || 'open';
      var shadow = host.attachShadow({ mode: mode === 'closed' ? 'closed' : 'open' });
      shadow.appendChild(tpl.content);
      host.removeChild(tpl);
      attachShadows(shadow);
    }
  }

  // Any CSS colour to [r, g, b, a] through a 1x1 canvas, so oklch(), hsl() and names all work.
  function rgba(color) {
    var c = doc.createElement('canvas');
    c.width = c.height = 1;
    var ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#010203';
    ctx.fillStyle = color;
    if (ctx.fillStyle === '#010203' && !/^#010203$/i.test(color)) return null;
    ctx.fillRect(0, 0, 1, 1);
    var d = ctx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  }

  function luminance(rgb) {
    var ch = rgb.slice(0, 3).map(function (v) {
      v = (v * rgb[3] + 255 * (1 - rgb[3])) / 255;
      return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  }

  // Light or dark board by the source's ground. 0.179 is where black and white text have equal
  // contrast against the ground.
  function setGround() {
    var value = getComputedStyle(root).getPropertyValue('--yoink-ground').trim();
    var rgb = value ? rgba(value) : null;
    root.setAttribute('data-ground', rgb && luminance(rgb) < 0.179 ? 'dark' : 'light');
  }

  function widthOf(piece) {
    var w = parseInt(piece.getAttribute('data-w'), 10);
    if (!isFinite(w) || w <= 0) w = DEFAULT_W;
    return Math.max(120, Math.min(MAX_W, w));
  }

  function copyText(text, done) {
    function fallback() {
      var area = doc.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      doc.body.appendChild(area);
      area.select();
      var ok = false;
      try { ok = doc.execCommand('copy'); } catch (e) { ok = false; }
      doc.body.removeChild(area);
      done(ok);
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { done(true); }, fallback);
        return;
      }
    } catch (e) { /* fall through to the textarea */ }
    fallback();
  }

  function el(tag, cls, text) {
    var node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function label(piece) {
    var name = piece.getAttribute('data-name') || piece.id || 'piece';
    var cap = el('figcaption', 'slot-label');
    var button = el('button', 'slot-name', name);
    button.type = 'button';
    button.title = 'Copy the name';
    var meta = el('span', 'slot-meta', (piece.getAttribute('data-kind') || 'piece') + (piece.id ? '  #' + piece.id : ''));
    var note = el('span', 'slot-note', '');
    var timer = null;
    button.addEventListener('click', function () {
      copyText(name, function (ok) {
        note.textContent = ok ? 'copied' : 'select and copy';
        clearTimeout(timer);
        timer = setTimeout(function () { note.textContent = ''; }, 1400);
      });
    });
    cap.appendChild(button);
    cap.appendChild(meta);
    cap.appendChild(note);
    return cap;
  }

  function layout(pieces, solo) {
    pieces.forEach(function (piece) {
      var slot = el('figure', 'slot');
      slot.style.width = widthOf(piece) + 'px';
      if (solo && piece.id === solo) slot.className += ' is-solo';
      piece.parentNode.insertBefore(slot, piece);
      slot.appendChild(label(piece));
      slot.appendChild(piece);
    });
  }

  function controls(pieces) {
    var head = doc.querySelector('.board-head');
    if (!head) return;
    var box = el('div', 'board-controls');
    var count = el('span', '', pieces.length + (pieces.length === 1 ? ' piece' : ' pieces'));
    var play = el('button', 'board-play', 'Pause');
    play.type = 'button';
    play.setAttribute('aria-pressed', 'false');
    play.addEventListener('click', function () {
      var paused = play.getAttribute('aria-pressed') !== 'true';
      root.style.setProperty('--yoink-play', paused ? 'paused' : 'running');
      play.setAttribute('aria-pressed', paused ? 'true' : 'false');
      play.textContent = paused ? 'Play' : 'Pause';
    });
    box.appendChild(count);
    box.appendChild(play);
    head.appendChild(box);
  }

  // A face is present when text set in it measures differently from every generic fallback.
  function hasFace(name) {
    var c = doc.createElement('canvas').getContext('2d');
    if (!c) return true;
    var sample = 'mmmmmmmmmlli10WQ@#&gyAa';
    return ['monospace', 'serif', 'sans-serif'].some(function (generic) {
      c.font = '72px ' + generic;
      var base = c.measureText(sample).width;
      c.font = '72px "' + name.replace(/"/g, '') + '", ' + generic;
      return c.measureText(sample).width !== base;
    });
  }

  function checkFonts(pieces) {
    pieces.forEach(function (piece) {
      if (piece.getAttribute('data-kind') !== 'fonts' || !piece.shadowRoot) return;
      var families = piece.shadowRoot.querySelectorAll('[data-family]');
      for (var i = 0; i < families.length; i++) {
        var node = families[i];
        var face = node.getAttribute('data-family');
        var status = node.querySelector('.status');
        if (!face || GENERIC.test(face) || !status) continue;
        if (hasFace(face)) {
          status.textContent = face + ' is installed here';
        } else {
          node.setAttribute('data-missing', '');
          status.textContent = face + ' is not installed here: shown in the next face of the stack';
        }
      }
    });
  }

  function init() {
    attachShadows(doc);
    setGround();
    var pieces = Array.prototype.slice.call(doc.querySelectorAll('section.piece'));
    var solo = null;
    try { solo = new URLSearchParams(location.search).get('piece'); } catch (e) { solo = null; }
    var name = doc.querySelector('.board-name');
    if (name && name.textContent.trim()) doc.title = name.textContent.trim() + ' · taste';

    if (solo) {
      root.classList.add('solo');
      var found = pieces.some(function (p) { return p.id === solo; });
      if (!found) {
        var main = doc.querySelector('.board') || doc.body;
        var msg = el('p', 'board-missing', 'No piece has the id “' + solo + '”.');
        main.parentNode.insertBefore(msg, main);
        root.classList.remove('solo');
      }
    }
    layout(pieces, solo);
    if (!solo) controls(pieces);
    checkFonts(pieces);
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init);
  else init();
})();
