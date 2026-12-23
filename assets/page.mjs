import { activate } from './notes/bench.mjs';
import { sequence } from './film/sequence.mjs';
import { hearing } from './film/hearing.mjs';
import { desk } from './desk/desk.mjs';
import { library } from './library/library.mjs';

const $ = (selector) => document.querySelector(selector);
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const learned = {};
let updateMark, clearNotice;
function notice(text) {
  clearTimeout(clearNotice);
  $('.notice').textContent = text;
  clearNotice = setTimeout(() => {
    $('.notice').textContent = '';
  }, 6000);
}
function remember(key, value) {
  learned[key] = value;
  updateMark?.();
}

library();
const pieces = desk(quiet, notice);
const ear = hearing(notice);
let openingNote;
let draw;
const links = [...document.querySelectorAll('[data-choose]')];
const chapters = [...document.querySelectorAll('.journey')].map((root) => {
  const room = root.querySelector('.room');
  const name = room.dataset.topic;
  const demo = room.querySelector('.tour');
  const title = room.querySelector('.lab-title');
  const lead = title.querySelector('span'),
    accent = title.querySelector('em');
  const description = room.querySelector('.intro p');
  const summary = [lead.textContent, accent.textContent, description.textContent];
  const label = demo.querySelector('span').textContent;
  const icon = demo.querySelector('use').getAttribute('href');
  function startCopy(first, second, text) {
    lead.textContent = first;
    accent.textContent = second;
    description.textContent = text;
  }
  function stopCopy() {
    startCopy(...summary);
    demo.querySelector('span').textContent = label;
    demo.querySelector('use').setAttribute('href', icon);
  }
  const host = {
    notice,
    demo,
    reduce,
    startCopy,
    stopCopy,
    remember,
    reference(take) {
      openingNote = take.patch;
      ear.reference(take);
    }
  };
  const prelude = room.querySelector('.prelude');
  const panels = [room.querySelector(prelude ? '.intro' : '.theater'), room.querySelector('.desk')];
  const landing = root.querySelector('.landing');
  let lesson,
    loaded = false,
    active = false,
    last = -1;
  async function load() {
    loaded = true;
    room.setAttribute('aria-busy', 'true');
    demo.disabled = true;
    try {
      if (name === 'sound') {
        lesson = activate(host);
        draw = sequence({ hearing: ear, notice, strike: lesson.strike });
      }
      if (name === 'motion') lesson = await import('./movement/lesson.mjs').then((m) => m.activate(host));
      if (name === 'color') lesson = await import('./color/lesson.mjs').then((m) => m.activate(host));
      if (prelude) room.querySelector('.stage').inert = false;
      demo.onclick = () => lesson.perform();
      demo.disabled = lesson.ready === false;
      last = -1;
      if (active) lesson.paint();
      refresh();
    } catch {
      demo.querySelector('span').textContent = 'Retry';
      demo.disabled = false;
      demo.onclick = () => {
        stopCopy();
        load();
      };
    } finally {
      room.removeAttribute('aria-busy');
    }
  }
  function stop() {
    lesson?.stop();
  }
  function update(still, force) {
    const { top, bottom } = root.getBoundingClientRect();
    const visible = bottom > 0 && top < innerHeight;
    if (!loaded && (name === 'sound' || (bottom > 0 && top < innerHeight * 2))) load();
    const progress = still
      ? 1
      : Math.max(0, Math.min(1, -top / Math.max(1, landing.offsetTop * (name === 'sound' ? 0.903 : 0.963))));
    const open = prelude ? progress >= 0.9 : progress === 1;
    const live = open && visible && bottom > innerHeight * 0.16;
    if (prelude && live && !active && !still && last >= 0 && last < 1) lesson?.scrub(1);
    if (live !== active) {
      if (!live) stop();
      else lesson?.paint();
      active = live;
    }
    if (last !== progress || force) {
      const reveal =
        name === 'sound' ? draw(progress, still, force) : Math.max(0, Math.min(1, (progress - 0.8) * 10));
      room.style.setProperty('--reveal', reveal);
      for (const el of panels) el.inert = prelude ? !open : reveal < 0.55;
      if (prelude) {
        prelude.inert = !still && progress > 0.8;
        if (!still && !open) lesson?.scrub(Math.min(1, progress / 0.83));
      }
      last = progress;
    }
    return top <= innerHeight * 0.37 && bottom > innerHeight * 0.37 ? name : null;
  }
  return { update, stop };
});

// The browser owns scroll and history. A link targets the exact point where
// that demonstration hands control to the visitor.
let pending = false,
  resizing = true,
  current;
const landings = [...document.querySelectorAll('.landing')];
let pinned = landings.find((anchor) => '#' + anchor.id === location.hash);
let measuredAt;
function scroll() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    const still = reduce.matches || !!navigator.connection?.saveData;
    if (resizing) {
      document.documentElement.classList.toggle('still', still);
      for (const landing of landings) {
        const lead = landing.nextElementSibling.querySelector('.cinema,.prelude');
        landing.style.top = still ? (lead?.offsetHeight || 0) + 'px' : '';
      }
      // Only compensate for a layout change if the reader stayed put.
      // A jump to another chapter may arrive in the same frame as a resize.
      if (
        pinned &&
        (measuredAt === undefined || measuredAt === scrollY) &&
        Math.abs(pinned.getBoundingClientRect().top) > 1
      ) {
        pinned.scrollIntoView({ behavior: 'instant' });
      }
    }
    pinned = landings.find((anchor) => Math.abs(anchor.getBoundingClientRect().top) <= 1);
    measuredAt = scrollY;
    let name;
    for (const chapter of chapters) name = chapter.update(still, resizing) || name;
    if (record(still)) name = 'taste';
    pieces.expose(still);
    if (name !== current) {
      for (const link of links) {
        if (name === link.dataset.choose) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
      }
      current = name;
    }
    resizing = false;
  });
}
function refresh() {
  resizing = true;
  scroll();
}
window.addEventListener('scroll', scroll, { passive: true });
window.addEventListener('resize', refresh);
window.addEventListener('pageshow', refresh);
reduce.addEventListener('change', refresh);
const sizes = new ResizeObserver(refresh);
for (const el of document.querySelectorAll('.room,.cinema,.prelude')) sizes.observe(el);
refresh();

const art = $('#artwork'),
  press = $('.press');
let started = false,
  unfold = -1;
function record(still) {
  const { top, bottom } = art.getBoundingClientRect();
  if (!started && top < innerHeight * 2 && bottom > 0) {
    started = true;
    import('./taste/record.mjs')
      .then((m) => m.record(notice, () => (learned.tone === openingNote ? null : learned.tone)))
      .catch(() => {
        $('#verdict').textContent = 'Covers could not load. Reload to try again.';
      });
  }
  const f = still ? 1 : Math.max(0, Math.min(1, -top / Math.max(1, $('#taste').offsetTop * 0.9)));
  if (unfold !== f) {
    const pose = Math.round(f * 24) / 24;
    const opening = pose * pose * (3 - 2 * pose);
    const angle = Math.max(0, Math.min(180, (opening - 0.3) * 360));
    press.style.setProperty('--open', opening);
    press.style.setProperty('--turn', angle + 'deg');
    press.classList.toggle('turned', angle >= 90);
    press.querySelector('.turntable').inert = f < 0.8;
    press.querySelector('.amend').inert = f < 0.8 && !press.classList.contains('finished');
    unfold = f;
  }
  return top < innerHeight * 0.37 && bottom > innerHeight * 0.37;
}

const markObserver = new IntersectionObserver(
  ([entry]) => {
    if (!entry.isIntersecting) return;
    markObserver.disconnect();
    entry.target.classList.add('loading');
    import('./mark/sign.mjs')
      .then((m) => m.signature(learned))
      .then((fn) => {
        updateMark = fn;
      })
      .catch(() => {
        $('#signed').textContent = 'The keyboard could not load. Reload to try again.';
      });
  },
  { rootMargin: '520px' }
);
markObserver.observe($('.letters'));

function quiet() {
  pieces.stop();
  ear.stop();
  for (const chapter of chapters) chapter.stop();
}
for (const button of document.querySelectorAll('[data-install]')) {
  button.onclick = () => {
    quiet();
    $('#setup').showModal();
  };
}
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.querySelector('.dismiss').onclick = () => dialog.close();
  dialog.addEventListener('click', (e) => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      dialog.close();
  });
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) quiet();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') quiet();
});
