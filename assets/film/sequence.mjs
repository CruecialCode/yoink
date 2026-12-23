import { onGlass } from './keys.mjs';

const clamp = (n) => Math.max(0, Math.min(1, n));
const mix = (a, b, f) => a + (b - a) * f;
function ramp(t, start, end) {
  const x = clamp((t - start) / (end - start));
  return x * x * (3 - 2 * x);
}

function interpolate(points, t) {
  for (let i = 1; i < points.length; i++) {
    const [to, b] = points[i],
      [from, a] = points[i - 1];
    if (t <= to) return mix(a, b, clamp((t - from) / (to - from)));
  }
  return points.at(-1)[1];
}

// In portrait, follow the pearl through takeoff, release and impact, then
// join the exact bounding box of the live instrument for the last move.
const centres = [
  [0, 0.65],
  [24, 0.646],
  [48, 0.6],
  [56, 0.455],
  [64, 0.316],
  [76, 0.307],
  [100, 0.344],
  [130, 0.406],
  [172, 0.395],
  [188, 0.438],
  [202, 0.46],
  [224, 0.495],
  [264, 0.5],
  [288, 0.425],
  [307, 0.42],
  [335, 0.606],
  [359, 0.535],
  [407, 0.5]
];
// The short holds give each action a resting place under the reader's hand.
const cut = [
  [0, 0],
  [0.055, 8],
  [0.12, 26],
  [0.19, 34],
  [0.25, 52],
  [0.345, 100],
  [0.45, 145],
  [0.52, 179],
  [0.61, 218],
  [0.68, 242],
  [0.745, 267],
  [0.805, 292],
  [0.917, 351],
  [1, 407]
];

export function sequence({ hearing, notice, strike }) {
  const $ = (s) => document.querySelector(s);
  const cinema = $('.cinema'),
    shot = $('.shot'),
    base = $('.instrument'),
    movie = $('#film');
  const scenes = [...document.querySelectorAll('.scene')];
  const shade = $('.shade'),
    title = $('.opening'),
    sound = $('#ambience');
  const match = onGlass(shot, strike);
  const spans = [
    [26, 53],
    [68, 165],
    [202, 294]
  ];
  // These exposures follow the bird's action, then the keys' speed across the screen.
  // In the final 108 frames a key center must still hit that key when detail arrives.
  // prettier-ignore
  const poses = [
    15, 31, 52, 72, 96, 120, 137, 153, 172, 190, 207, 226, 242, 254, 272, 289,
    300, 314, 322, 326, 331, 334, 339, 342, 347, 352, 357, 364, 371, 378, 391, 407
  ];
  const sheet = new Image();
  sheet.className = 'poses';
  sheet.alt = '';
  sheet.hidden = true;
  sheet.fetchPriority = 'high';
  movie.before(sheet);
  let wanted = 0,
    decoded = -1,
    displayed = 0,
    failed = false,
    primed = false,
    compact;
  function show(force = false) {
    if (compact || cinema.hidden) return;
    const nearest =
      sheet.complete && sheet.naturalWidth
        ? poses.reduce((best, n) => (Math.abs(n - wanted) < Math.abs(best - wanted) ? n : best), 0)
        : 0;
    const tolerance = nearest >= 300 ? 1 : Math.abs(nearest - wanted) + 4;
    // Once a pose is on screen, wait for the matching frame. A late frame from
    // the previous scroll position would make the bird step backwards.
    const video =
      wanted > 0 &&
      !failed &&
      decoded >= 0 &&
      (decoded === wanted || (sheet.hidden && Math.abs(decoded - wanted) <= tolerance));
    const n = video ? decoded : nearest;
    movie.hidden = !video;
    sheet.hidden = video || !n;
    if (!sheet.hidden) {
      const i = poses.indexOf(n);
      sheet.style.transform = 'translate(' + (i % 4) * -25 + '%, ' + Math.floor(i / 4) * (-100 / 8) + '%)';
    }
    if (force || n !== displayed) match(n);
    displayed = n;
  }
  sheet.onload = sheet.onerror = () => {
    show();
    seek();
  };
  function seek() {
    if (compact || cinema.hidden || !sheet.complete || movie.seeking || wanted === decoded) return;
    if (failed) return;
    if (!movie.src) {
      const small = innerWidth < 1024 || navigator.connection?.effectiveType === '3g';
      movie.preload = 'auto';
      movie.src = new URL(small ? 'compact.mp4' : 'score.mp4', import.meta.url).href;
      return;
    }
    if (!movie.readyState || !movie.paused || !wanted) return;
    // A paused iPhone video can stay at metadata forever. Ask once for a
    // muted frame behind the still, then give control back to the scroll.
    if (movie.readyState < 2) {
      if (primed) return;
      primed = true;
      movie.play().then(() => {
        movie.pause();
        seek();
      }, seek);
      return;
    }
    movie.currentTime = (wanted + 0.25) / 24;
  }
  movie.onloadedmetadata = movie.onloadeddata = seek;
  movie.onseeked = () => {
    decoded = Math.floor(movie.currentTime * 24);
    show();
    seek();
  };
  movie.onerror = () => {
    failed = true;
    show();
    if (sheet.complete && !sheet.naturalWidth && !cinema.hidden)
      notice('The moving image could not load. The examples still work.');
  };

  function frame(n) {
    const w = cinema.clientWidth,
      h = cinema.clientHeight;
    const tall = w <= 900 && h > w;
    const dolly = ramp(n, 296, 400);
    const lift = ramp(n, 12, 60);
    const initial = shot.offsetWidth;
    const width = tall ? mix(initial, ((h * 16) / 9) * 0.78, lift) : initial;
    const target = tall ? interpolate(centres, n) : 0.5;
    const x = Math.min(0, Math.max(w - width, w * 0.5 - width * target));
    const y = (h - (width * 9) / 16) * (tall ? mix(0.41, -0.12, lift) : 0.42);
    const bounds = base.getBoundingClientRect(),
      origin = cinema.getBoundingClientRect();
    const scale = mix(width, bounds.width, dolly) / initial;
    shot.style.transform =
      'translate3d(' +
      mix(x, bounds.left - origin.left, dolly) +
      'px,' +
      mix(y, bounds.top - origin.top, dolly) +
      'px,0) scale(' +
      scale +
      ')';
    const exchange = ramp(n, 399, 406);
    shot.style.opacity = String(1 - exchange);
    base.parentElement.style.opacity = String(exchange);
    shot.style.setProperty('--edge', 9 * dolly + '%');
    shade.style.opacity = String(1 - dolly);
    shade.style.setProperty('--side', ramp(n, 48, 79) * (1 - ramp(n, 165, 196)));
    title.inert = n >= 15;
    sound.inert = n >= 357;
    for (const [i, scene] of scenes.entries()) {
      const [a, b] = spans[i];
      const outside = n < a || n > b;
      if (scene.inert !== outside) scene.inert = outside;
    }
  }

  function draw(progress, still, force) {
    if (still) {
      if (compact !== true) {
        cinema.hidden = false;
        movie.hidden = sheet.hidden = true;
        displayed = 0;
        match(0);
        title.inert = false;
        for (const scene of scenes) scene.inert = false;
        base.parentElement.style.removeProperty('opacity');
        shot.removeAttribute('style');
        shade.removeAttribute('style');
        cinema.removeAttribute('style');
        compact = true;
      }
      return 1;
    }
    compact = false;
    if (progress >= 1) {
      if (!cinema.hidden) {
        cinema.hidden = true;
        base.parentElement.style.removeProperty('opacity');
        hearing.stop();
      }
      return 1;
    }
    const n = Math.round(interpolate(cut, progress));
    if (!cinema.hidden && !force && wanted === n && movie.src) return ramp(n, 371, 401);
    cinema.hidden = false;
    if (!sheet.src) sheet.src = new URL('poses.avif', import.meta.url).href;
    frame(n);
    if (wanted !== n) hearing.follow(n / 24);
    wanted = n;
    show(force);
    seek();
    return ramp(n, 371, 401);
  }
  return draw;
}
