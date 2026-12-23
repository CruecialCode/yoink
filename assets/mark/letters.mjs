// Orthographic studio artwork. Each letter and its shadow have independent
// plates. A vertical lift translates both along their projected light rays.
const origin = [104, 547, 892, 1240, 1750];
const row = [
  [0.035, 0.251],
  [0.251, 0.446],
  [0.446, 0.527],
  [0.527, 0.742],
  [0.742, 0.975]
];
const stack = [
  [0.08, 0.49],
  [0.49, 0.92],
  [0.03, 0.2],
  [0.2, 0.57],
  [0.57, 0.97]
];

export async function letters(host, images, { color, at, keyboard, play: synthesize }) {
  const [tops, shadows] = await Promise.all(
    images.map(async (url) => {
      const im = new Image();
      im.src = url;
      await im.decode();
      return im;
    })
  );
  const piano = keyboard(synthesize);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const out = host.querySelector('canvas');
  const ctx = out.getContext('2d');
  const compact = matchMedia('(max-width: 580px) and (max-aspect-ratio: 4/5)');
  const keys = Array.from({ length: 5 }, () => ({ x: 0, velocity: 0, target: 0, start: 0, flash: -1e5 }));
  let patch,
    spring,
    palette,
    animation,
    hover = -1;
  const painted = document.createElement('canvas'),
    reflected = document.createElement('canvas');
  function grade(sheet, source) {
    sheet.width = source.naturalWidth;
    sheet.height = source.naturalHeight / 2;
    const brush = sheet.getContext('2d', { willReadFrequently: true });
    brush.drawImage(source, 0, -sheet.height);
    const layer = brush.getImageData(0, 0, sheet.width, sheet.height),
      d = layer.data;
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      // The white substrate is unlit paper. Recolor only transmitted light.
      const strength = sheet === painted ? 1 : Math.min(1, (255 - Math.min(d[i], d[i + 1], d[i + 2])) / 97);
      if (strength <= 0.02) continue;
      const rgb = color(palette, d.subarray(i, i + 3));
      for (let j = 0; j < 3; j++) d[i + j] += (rgb[j] - d[i + j]) * strength;
    }
    brush.putImageData(layer, 0, 0);
  }

  function set(options) {
    if (options.tone !== patch) {
      patch = options.tone;
      piano.set(patch);
    }
    spring = options.spring;
    if (options.channels !== palette) {
      palette = options.channels;
      grade(painted, tops);
      grade(reflected, shadows);
    }
    render();
  }

  function position(key, now) {
    if (reduce.matches || !key.start) return { x: key.target, velocity: 0 };
    return at(spring, key, Math.max(0, (now - key.start) / 1000));
  }
  function render(now = performance.now()) {
    cancelAnimationFrame(animation);
    let moving = false;
    const states = keys.map((key, i) => {
      const p = position(key, now),
        age = now - key.flash;
      const tint = Math.max(0, Math.min(1, (1240 - age) / 490));
      if (
        age < 1240 ||
        (now - key.start < 8000 && (Math.abs(key.target - p.x) > 0.0005 || Math.abs(p.velocity) > 0.005))
      )
        moving = true;
      const z = Math.max(-0.23, Math.min(1.58, p.x));
      return { lift: z * 66, glow: i === hover ? 0.84 : 0, tint };
    });
    const align = (i) => {
      if (!compact.matches) return;
      ctx.setTransform(1, 0, 0, 1, i < 2 ? 105 : -978, i < 2 ? -142 : 695);
    };
    ctx.resetTransform();
    ctx.fillStyle = '#f4ece1';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.globalCompositeOperation = 'multiply';
    states.forEach(({ lift, glow, tint }, i) => {
      align(i);
      const x = Math.round((origin[i] + 256) / 2.36 - 180) * 2.36;
      const shade = (source, row, amount) => {
        if (amount <= 0.001) return;
        ctx.globalAlpha = amount * Math.min(1, 1 - (0.17 * lift) / 75);
        ctx.drawImage(source, 360 * i, row * 450, 360, 450, x + lift * 0.61, lift * 1.28, 360 * 2.36, 1062);
      };
      shade(shadows, 0, (1 - glow) * (1 - tint));
      shade(shadows, 1, glow * (1 - tint));
      shade(reflected, 0, tint);
    });
    ctx.globalCompositeOperation = 'source-over';
    function cap(i, top, source, row, opacity) {
      if (opacity < 0.002) return;
      ctx.globalAlpha = opacity;
      ctx.drawImage(source, i * 512, row * 600, 512, 600, origin[i], top, 512, 600);
    }
    // A lifted Y can cross the O at the shoulder.
    const order = [0, 1, 2, 3, 4].sort((a, b) => states[a].lift - states[b].lift);
    for (const i of order) {
      align(i);
      const { lift, glow, tint } = states[i];
      cap(i, 180 - lift, tops, 0, 1);
      cap(i, 180 - lift, tops, 1, glow);
      cap(i, 180 - lift, painted, 0, tint);
    }
    ctx.globalAlpha = 1;
    if (moving) animation = requestAnimationFrame(render);
  }
  function play(i) {
    if (i < 0) return;
    if (!spring || !patch) return;
    piano.strike([1, 4, 6, 8, 9][i]);
    const key = keys[i],
      now = performance.now(),
      p = position(key, now);
    Object.assign(key, {
      ...p,
      velocity: p.velocity + ((1.9 - p.x) * 2 * Math.PI) / spring.response,
      start: now,
      flash: now
    });
    render(now);
  }
  function focus(i) {
    if (!spring || hover === i) return;
    hover = i;
    const now = performance.now();
    keys.forEach((key, k) =>
      Object.assign(key, position(key, now), { target: k === i ? 0.26 : 0, start: now })
    );
    render(now);
  }
  function locate(e) {
    const r = host.getBoundingClientRect();
    const x = (e.clientX - r.x) / r.width,
      y = (e.clientY - r.y) / r.height;
    return boxes.findIndex(([left, right, top, bottom]) => x >= left && x < right && y >= top && y < bottom);
  }
  const active = new Map();
  host.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const i = locate(e);
    if (i < 0) return;
    host.setPointerCapture(e.pointerId);
    active.set(e.pointerId, i);
    play(i);
  });
  host.addEventListener('pointermove', (e) => {
    const i = locate(e);
    if (e.pointerType !== 'touch') focus(i);
    if (!active.has(e.pointerId) || i < 0 || active.get(e.pointerId) === i) return;
    const prev = active.get(e.pointerId);
    active.set(e.pointerId, i);
    if (compact.matches && prev < 2 !== i < 2) return play(i);
    for (let step = Math.sign(i - prev), k = prev + step; k !== i + step; k += step) play(k);
  });
  host.addEventListener('lostpointercapture', (e) => active.delete(e.pointerId));
  host.addEventListener('pointerleave', () => focus(-1));
  const buttons = [...host.querySelectorAll('button')];
  let boxes;
  function layout() {
    out.width = compact.matches ? 1360 : 2360;
    out.height = compact.matches ? 1550 : 1062;
    boxes = (compact.matches ? stack : row).map(([l, r], i) => [
      l,
      r,
      ...(!compact.matches ? [0.11, 0.84] : i < 2 ? [0.05, 0.48] : [0.5, 0.94])
    ]);
    buttons.forEach((button, i) => {
      const [l, r, t, b] = boxes[i];
      Object.assign(button.style, {
        left: 100 * l + '%',
        width: 100 * (r - l) + '%',
        top: 100 * t + '%',
        height: 100 * (b - t) + '%'
      });
    });
    if (spring) render();
  }
  layout();
  compact.addEventListener('change', layout);
  buttons.forEach((button, i) => {
    button.disabled = false;
    button.onclick = (e) => {
      if (!e.detail) play(i);
    };
    button.onfocus = () => {
      if (button.matches(':focus-visible')) focus(i);
    };
    button.onblur = () => focus(-1);
  });
  document.addEventListener('keydown', (e) => {
    if (
      e.repeat ||
      e.key.length !== 1 ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      e.isComposing ||
      document.querySelector('dialog[open]') ||
      e.target.isContentEditable ||
      e.target.closest('input,textarea,select')
    )
      return;
    const i = 'yoink'.indexOf(e.key.toLowerCase()),
      r = host.getBoundingClientRect();
    if (i >= 0 && r.y + r.height * 0.5 > 0 && r.y + r.height * 0.5 < innerHeight) {
      e.preventDefault();
      play(i);
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) piano.stop();
  });
  return { set };
}
