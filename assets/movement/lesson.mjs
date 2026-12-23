import { at, fitSpring, compare } from '../../skills/yoink-motion/scripts/spring.mjs';
import { exampleSpring } from './example.mjs';
import { capture } from './extract.mjs';
import { onSave, saveSkill } from '../transfer.mjs';

const get = (id) => document.getElementById(id);
const round = (v) => Math.round(v * 100) / 100;
const trim = (v) => Math.round(v * 1e6) / 1e6;
const limit = (v, n) => Math.min(n, Math.max(-n, v));

function graph(canvas, trace, spring, carry, progress = 1, both = false) {
  const ctx = canvas.getContext('2d');
  const { samples, velocity, target } = trace;
  const start = samples[0],
    width = canvas.width,
    height = canvas.height;
  const end = samples.at(-1).ms - start.ms;
  const model = (input) =>
    samples.map((p) => at(spring, { x: start.x, target, velocity: input }, (p.ms - start.ms) / 1000).x);
  const reference = samples.map((p) => p.x),
    preserved = model(velocity),
    reset = model(0);
  const min = Math.min(...reference, ...preserved, ...reset),
    max = Math.max(...reference, ...preserved, ...reset);
  const x = (i) => 10 + ((width - 20) * (samples[i].ms - start.ms)) / end;
  const y = (v) => height - 12 - ((height - 24) * (v - min)) / Math.max(0.001, max - min);
  ctx.clearRect(0, 0, width, height);
  function line(values, color) {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = both ? 4 : 4.5;
    ctx.lineCap = 'round';
    values.forEach((v, i) => ctx.lineTo(x(i), y(v)));
    ctx.stroke();
  }
  if (!carry || both) line(reset, '#ff9565');
  if (carry || both) line(preserved, '#ab88ff');
  ctx.fillStyle = '#fff7ea';
  for (let i = 0; i < samples.length; i += Math.max(1, Math.floor(samples.length / 40))) {
    ctx.beginPath();
    ctx.arc(x(i), y(reference[i]), 3, 0, Math.PI * 2);
    ctx.fill();
  }
  if (progress < 1) {
    const i = samples.findIndex((point) => point.ms - start.ms >= progress * end);
    ctx.beginPath();
    ctx.arc(x(i), y((carry ? preserved : reset)[i]), 9, 0, Math.PI * 2);
    ctx.fill();
  }
}

function save(spring, summary) {
  const parameters = { response: trim(spring.response), dampingRatio: trim(spring.dampingRatio) };
  return saveSkill(
    'yoink-spring',
    {
      'SKILL.md': `---
name: yoink-spring
description: Apply this fitted spring to a new control, motion study or gesture. Use the supplied position and velocity solver when a movement is interrupted or changes direction.
---

# Carry the motion across

This spring came from a measured path. ${summary} Response is ${parameters.response} seconds. Damping ratio is ${parameters.dampingRatio}. These two values do not uniquely identify mass.

Use the supplied module from JavaScript. The distance unit is yours. Time is in seconds and velocity is distance per second.

    import { sample } from './motion.mjs';
    const release = { x: 0, target: 280, velocity: 80 };
    const turn = sample(release, .09);
    const reversed = sample({ ...turn, target: 0 }, .05);

On a new target, evaluate the old motion at that instant and pass both values into the next move. Reset elapsed time. If the original actually stops before reversing, reset the velocity too. Respect reduced motion by resolving directly to the target.

## Test the transfer

Run node motion.mjs to print a reversal. Compare the first sample after the turn with and without inherited velocity. Then record a real reversal and a move of a different size. Check worst position error against those references. Matching one path alone cannot prove the original used a spring.
`,
      'motion.mjs': `import { at } from './scripts/spring.mjs';
export const spring = ${JSON.stringify(parameters)};
export const sample = (state, seconds) => at(spring, state, seconds);
if (typeof process !== 'undefined' && process.argv?.[1]?.endsWith('motion.mjs')) {
  const turn = sample({ x: 0, target: 280, velocity: 80 }, .09);
  console.log({ turn, carried: sample({ ...turn, target:0 }, .05), reset: sample({ x:turn.x, target:0 }, .05) });
}
`
    },
    ['yoink-motion/scripts/spring.mjs']
  );
}

export async function activate({ notice, demo, reduce, startCopy, stopCopy, remember }) {
  const el = get('ribbon'),
    hint = el.nextElementSibling;
  const carry = get('carry'),
    load = get('learn-motion'),
    saveMotion = get('save-motion');
  const caption = document.querySelector('.motion-panel .caption');
  const [{ data, fit: example }, graphics] = await Promise.all([
    exampleSpring(),
    import('./sculpture.mjs').then((m) => m.sculpture(el)).catch(() => null)
  ]);
  let spring,
    trace,
    measured,
    custom,
    summary,
    pose,
    frame,
    drag,
    tour = [];
  let focus = 0.63,
    rolling = 0,
    priorSpeed;
  const keep = () => carry.getAttribute('aria-checked') === 'true';
  const render = (turn = 0, tilt = 0, travel = -2, other = turn, carry = true) => {
    if (graphics)
      graphics.render({
        turn: limit(turn, 2.75),
        tilt: limit(tilt, 0.71),
        travel,
        focus,
        other: limit(other, 2.75),
        carry
      });
    else {
      el.style.setProperty('--travel', turn * 13 + '%');
      el.style.setProperty('--other', (other - turn) * 0.13 * el.clientWidth + 'px');
    }
  };
  function update() {
    const error = compare(spring, { ...trace, velocity: keep() ? trace.velocity : 0 });
    caption.querySelector('b').textContent = custom ? 'Your spring.' : '66 positions. One spring.';
    caption.querySelector('span').textContent = custom
      ? 'Largest miss on this path was ' + round(measured.maxError) + ' units.'
      : 'Worst miss at the turn was ' + round(error.maxError) + ' points.';
    graph(get('curve'), trace, spring, keep());
  }
  function apply(value) {
    const fit = value === data.practice ? example : fitSpring(value);
    if (fit.relativeRms > 0.035)
      throw new Error('This movement does not fit a single spring. Try one release with a steady camera.');
    custom = value !== data.practice;
    get('spring-prompt').hidden = true;
    spring = fit.spring;
    remember('spring', spring);
    measured = fit;
    trace = custom ? { ...value, velocity: fit.velocity } : data.transfer.at(-1);
    summary =
      value.samples.length +
      ' samples. Largest position error on the fitted move was ' +
      round(fit.maxError) +
      ' units.';
    load.querySelector('span').textContent = custom ? 'Reset' : 'Try yours';
    load.querySelector('use').setAttribute('href', custom ? '#redo' : '#plus');
    update();
  }
  apply(data.practice);
  if (!graphics) {
    el.classList.add('flat-ribbon');
    hint.querySelector('span').textContent = 'Drag the dot';
  }
  function stop() {
    for (const id of tour) clearTimeout(id);
    if (tour.length) {
      carry.setAttribute('aria-checked', String(priorSpeed));
      demo.setAttribute('aria-pressed', 'false');
      demo.querySelector('use').setAttribute('href', '#play');
      stopCopy();
    }
    tour = [];
    cancelAnimationFrame(frame);
    pose = null;
    rolling = 0;
    render();
    update();
  }
  function tick(now) {
    if (!pose || !el.getClientRects().length) return;
    const elapsed = Math.max(0, (now - pose.started) / 1000);
    if (pose.outbound && now < pose.started) {
      rolling = at(
        spring,
        pose.outbound,
        Math.max(0, pose.outbound.duration + (now - pose.started) / 1000)
      ).x;
      render(rolling);
      frame = requestAnimationFrame(tick);
      return;
    }
    const state = at(spring, pose, elapsed);
    rolling = state.x;
    const other = at(spring, { ...pose, velocity: pose.alternate }, elapsed);
    render(rolling, pose.lift * Math.exp(-4 * elapsed), elapsed * 1.42 - 0.18, other.x, keep());
    const duration = (trace.samples.at(-1).ms - trace.samples[0].ms) / 1000;
    graph(get('curve'), trace, spring, keep(), Math.min(1, elapsed / duration));
    if ((elapsed < Math.max(1, duration) || Math.abs(rolling) > 0.001) && elapsed < 8)
      frame = requestAnimationFrame(tick);
    else {
      pose = null;
      rolling = 0;
      render();
    }
  }
  function release(x, velocity, lift = 0, outbound) {
    cancelAnimationFrame(frame);
    if (reduce.matches) {
      render();
      return;
    }
    const now = performance.now();
    pose = {
      x,
      velocity: keep() ? velocity : 0,
      alternate: keep() ? 0 : velocity,
      target: 0,
      lift,
      outbound,
      started: now + 1000 * (outbound?.duration || 0)
    };
    tick(now);
  }
  function reverse() {
    if (!reduce.matches) hint.classList.add('away');
    focus = 0.63;
    const outbound = { x: 0, target: 332 * 0.013, duration: 0.093 };
    const turn = at(spring, outbound, outbound.duration);
    release(turn.x, turn.velocity, 0, outbound);
    if (reduce.matches) notice('Reduced motion is on. See the test for a still comparison.');
  }
  get('reverse').onclick = () => {
    stop();
    reverse();
  };
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || drag) return;
    const initial = rolling;
    stop();
    el.setPointerCapture(e.pointerId);
    const r = el.getBoundingClientRect();
    focus = (e.clientX - r.left) / r.width;
    drag = {
      initial,
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      t: performance.now(),
      width: r.width,
      velocity: 0,
      value: initial,
      tilt: 0
    };
    hint.classList.add('away');
    render(initial);
  });
  el.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = (e.clientX - drag.x) / drag.width,
      dy = (e.clientY - drag.y) / drag.width;
    const now = performance.now(),
      value = limit(drag.initial + dx * 6.3 - dy * 5.7, 2.7);
    drag.velocity = limit(
      0.44 * drag.velocity + (0.56 * (value - drag.value) * 1000) / Math.max(8, now - drag.t),
      24
    );
    drag.t = now;
    drag.value = value;
    drag.tilt = limit(-dy * 2.5, 0.68);
    drag.moved ||= Math.hypot(dx, dy) > 0.009;
    render(value, drag.tilt, focus + dx);
  });
  el.addEventListener('pointercancel', (e) => {
    if (drag?.id === e.pointerId) {
      drag = null;
      stop();
    }
  });
  el.addEventListener('lostpointercapture', (e) => {
    if (drag?.id !== e.pointerId) return;
    if (drag.moved) release(drag.value, performance.now() - drag.t < 85 ? drag.velocity : 0, drag.tilt);
    else reverse();
    drag = null;
  });
  el.onclick = (e) => {
    if (!e.detail) {
      stop();
      reverse();
    }
  };
  carry.onclick = () => {
    stop();
    carry.setAttribute('aria-checked', String(!keep()));
    update();
    reverse();
  };
  const open = capture((value) => {
    apply(value);
    reverse();
  });
  load.onclick = () => {
    stop();
    if (custom) {
      apply(data.practice);
      reverse();
    } else open();
  };
  onSave([saveMotion], async () => {
    const fitted = spring;
    await save(fitted, summary);
    if (spring === fitted) get('spring-prompt').hidden = false;
  });
  get('explain-motion').onclick = () => {
    stop();
    get('spring-note').textContent = custom
      ? summary
      : 'We fit a spring to 66 positions from SwiftUI. Then we changed direction 93 milliseconds into a new move. These are 131 fresh samples.';
    graph(get('compare-curves'), trace, spring, true, 1, true);
    const withSpeed = compare(spring, trace),
      zero = compare(spring, { ...trace, velocity: 0 });
    get('spring-result').textContent = custom
      ? 'This curve fits your input. Record a move of a different size to test whether it transfers.'
      : 'Keeping speed missed by at most ' +
        round(withSpeed.maxError) +
        ' points. Resetting it missed by ' +
        round(zero.maxError) +
        '.';
    get('spring-detail').showModal();
  };
  function perform() {
    const active = tour.length > 0;
    stop();
    if (active) return;
    demo.querySelector('span').textContent = 'Stop';
    demo.querySelector('use').setAttribute('href', '#stop');
    demo.setAttribute('aria-pressed', 'true');
    priorSpeed = keep();
    function run(keepSpeed) {
      carry.setAttribute('aria-checked', String(keepSpeed));
      update();
      startCopy(
        keepSpeed ? 'Keep' : 'Lose',
        'speed.',
        keepSpeed
          ? 'Now it keeps moving for an instant before turning back.'
          : 'Change direction and reset the speed. The wave stops short.'
      );
      reverse();
    }
    run(false);
    tour = [setTimeout(() => run(true), 2400), setTimeout(stop, 5200)];
  }
  new ResizeObserver(() => {
    if (el.getClientRects().length && !pose && !drag) render();
  }).observe(el);
  function paint() {
    if (drag || tour.length) return;
    if (!reduce.matches) release(-1.55, 1.2);
    else render();
  }
  const test = data.transfer.at(-1);
  const [carried, reset] = document.querySelectorAll('.motion-study b');
  const { samples, target, velocity } = test;
  const first = samples[0];
  let good = 0,
    bad = 0;
  const frames = samples.map((point) => {
    const ms = point.ms - first.ms;
    const model = (speed) => at(example.spring, { x: first.x, target, velocity: speed }, ms / 1000).x;
    const a = model(velocity),
      b = model(0);
    good = Math.max(good, Math.abs(a - point.x));
    bad = Math.max(bad, Math.abs(b - point.x));
    return { ms, good, bad, turn: (a - target) / 63, other: (b - target) / 63 };
  });
  function scrub(progress) {
    if (drag || tour.length) return;
    if (pose) stop();
    const i = Math.round(
      progress < 0.55 ? (12 * progress) / 0.55 : 12 + ((progress - 0.55) / 0.45) * (frames.length - 13)
    );
    const f = frames[i];
    carried.textContent = f.good.toFixed(2) + ' pt';
    reset.textContent = f.bad.toFixed(2) + ' pt';
    get('time-turn').textContent = f.ms + ' ms';
    rolling = f.turn;
    render(rolling, Math.sin(progress * Math.PI) * 0.4, progress * 3.2 - 1.2, f.other);
  }
  scrub(1);
  return { stop, perform, paint, scrub };
}
