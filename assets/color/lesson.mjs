import { cube } from '../../skills/yoink-design/scripts/grade.mjs';
import { onSave, saveSkill, download } from '../transfer.mjs';
import { projection } from './plate.mjs';
import { referencePair, openPair, picture, curves } from './pair.mjs';

const get = (id) => document.getElementById(id);
const file = (name) => new URL(name, import.meta.url).href;

export function lookFiles({ channels, report }) {
  return {
    'look.cube': cube(channels),
    'mix.json': JSON.stringify({ channels, report }, null, 2) + '\n',
    'SKILL.md': `---
name: yoink-look
description: Apply the color treatment in look.cube to another still or shot. Use for matching this grade, adapting its channel mix or testing a different subject.
---

# Carry the look across

Use look.cube as a 33-point 3D lookup table in the same display RGB space as the pair. Normalize log or HDR footage first with the proper input and display transforms. Check the black, skin and brightest reflection against the original before using the result. This folder has no source pictures.

## Make a proof

Using FFmpeg from this folder, with a local 8-bit RGB still in PNG format, choose a new output name.

    ffmpeg -n -i input.png -vf "format=rgb24,lut3d=look.cube:interp=trilinear,format=rgb24" proof.png

Compare a different image with its independently graded counterpart. On the source pair the mean difference was ${report.mean.toFixed(2)} of 255 levels per channel on ${report.test} reserved pixels before table interpolation. A new color, mask, flare or local exposure change can break the match. Give the worst visible example.

## Edit the grade

mix.json contains one mixer and curve per output channel in red, green, blue order. Normalize input RGB to 0–1. Multiply each input by the corresponding mix weight, add the three products and the offset, clamp to 0–1, then interpolate between equally spaced curve knots. Clamp output to 0–1. A two-knot curve is a straight line.

After editing, use Node 22+ to write a fresh table from the folder root.

    node --input-type=module -e "import {cube} from './scripts/grade.mjs'; import fs from 'node:fs'; const {channels}=JSON.parse(fs.readFileSync('mix.json')); fs.writeFileSync('edit.cube',cube(channels),{flag:'wx'})"

Recheck the same shots. The original error measurement only describes the unedited fit.
`
  };
}

export async function activate({ demo, reduce, startCopy, stopCopy, remember }) {
  const split = get('split'),
    plate = get('plate'),
    canvas = plate.querySelector('canvas');
  const player = get('swim'),
    pair = get('view-pair'),
    fish = get('view-fish'),
    change = get('learn-grade');
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'none';
  const [poster, original] = await Promise.all([picture(file('betta.webp')), referencePair()]);
  const screen = projection(canvas);
  const caption = document.querySelector('.color-panel .caption');
  let state,
    onPair = false,
    guided,
    frame,
    callback;
  const shown = () => !plate.closest('[hidden]');
  function move(value) {
    split.value = String(value);
    split.setAttribute(
      'aria-valuetext',
      split.value + '% original, ' + (100 - Number(split.value)) + '% graded'
    );
    plate.style.setProperty('--fraction', value + '%');
    screen.draw(value / 100);
  }
  function label() {
    const playing = !video.paused && !video.ended;
    player.setAttribute('aria-label', playing ? 'Pause the shot' : 'Play the shot');
    player.querySelector('use').setAttribute('href', playing ? '#pause' : '#play');
  }
  function render() {
    if (onPair || !shown()) return;
    screen.image(video.readyState >= 2 ? video : poster);
    screen.draw(Number(split.value) / 100);
  }
  function stopFrames() {
    if (video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(callback);
    else cancelAnimationFrame(callback);
  }
  function step() {
    if (video.paused || onPair || !shown()) return;
    render();
    callback = video.requestVideoFrameCallback
      ? video.requestVideoFrameCallback(step)
      : requestAnimationFrame(step);
  }
  video.onplaying = () => {
    stopFrames();
    label();
    step();
  };
  video.onpause = video.onended = label;
  function pause() {
    video.pause();
    stopFrames();
    label();
  }
  function play() {
    if (!screen.live || !shown() || onPair) return;
    if (!video.src) video.src = file(innerWidth < 950 ? 'swim-small.mp4' : 'swim.mp4');
    if (video.ended) video.currentTime = 0;
    video.play().catch((e) => {
      if (e.name !== 'AbortError') label();
    });
  }
  function view(pairSelected, value = Number(split.value)) {
    onPair = pairSelected;
    plate.classList.toggle('pair', onPair);
    plate.style.setProperty(
      '--shape',
      onPair ? state.before.naturalWidth / state.before.naturalHeight : 16 / 9
    );
    pair.setAttribute('aria-pressed', String(onPair));
    fish.setAttribute('aria-pressed', String(!onPair));
    canvas.setAttribute(
      'aria-label',
      onPair ? 'The reference before and after grading.' : 'Betta in the original and recovered colors.'
    );
    if (onPair) {
      pause();
      screen.image(state.before, state.after);
    } else render();
    move(value);
    canvas.hidden = false;
    plate.querySelector('img').hidden = true;
  }
  function thumb() {
    const sheet = document.createElement('canvas');
    sheet.width = 204;
    sheet.height = 116;
    const ctx = sheet.getContext('2d');
    screen.draw(0);
    ctx.drawImage(canvas, 0, 0, sheet.width, sheet.height);
    screen.draw(Number(split.value) / 100);
    fish.querySelector('img').src = sheet.toDataURL('image/png');
  }
  function set(model) {
    if (state && state !== original) {
      URL.revokeObjectURL(state.before.src);
      URL.revokeObjectURL(state.after.src);
    }
    state = model;
    get('look-prompt').hidden = true;
    screen.set(model.channels);
    remember('channels', model.channels);
    const custom = state !== original;
    pair.querySelector('img').src = state.before.src;
    change.querySelector('span').textContent = custom ? 'Reset' : 'Try yours';
    change.querySelector('use').setAttribute('href', custom ? '#redo' : '#plus');
    caption.querySelector('b').textContent = custom ? 'Your look.' : 'Petals to scales.';
    caption.querySelector('span').textContent = custom
      ? 'Drag across the fish. Colors outside your reference are estimates.'
      : 'Drag across the fish to try the color we learned from two stills.';
    view(false, 36);
    if (shown()) thumb();
  }
  function stopTour() {
    if (!guided) return;
    cancelAnimationFrame(frame);
    const { startPair, startValue } = guided;
    guided = null;
    plate.classList.remove('performing');
    demo.setAttribute('aria-pressed', 'false');
    demo.querySelector('use').setAttribute('href', '#play');
    stopCopy();
    view(startPair, startValue);
  }
  function stop() {
    stopTour();
    pause();
  }
  function paint() {
    view(onPair);
    if (!reduce.matches && !navigator.connection?.saveData) play();
  }
  function perform() {
    if (guided) {
      stop();
      return;
    }
    guided = { startPair: onPair, startValue: Number(split.value) };
    demo.setAttribute('aria-pressed', 'true');
    demo.querySelector('use').setAttribute('href', '#stop');
    demo.querySelector('span').textContent = 'Stop';
    plate.classList.add('performing');
    const at = performance.now();
    startCopy('One', 'edit.', 'The same frame, before and after. Only the color changed.');
    view(true, 100);
    function turn(now) {
      const time = (now - at) / 1000;
      if (time >= 8.4) {
        stop();
        return;
      }
      if (time >= 3.45 && onPair) {
        startCopy('New', 'subject.', 'The same curves on a moving shot. Drag to compare the two.');
        view(false, 100);
        if (!reduce.matches) {
          video.currentTime = 0;
          play();
        }
      }
      const p = Math.min(1, Math.max(0, (time - (onPair ? 0.66 : 4.08)) / (onPair ? 2.12 : 2.65)));
      move(100 * (1 - (reduce.matches ? Number(p >= 0.5) : p * p * (3 - 2 * p))));
      frame = requestAnimationFrame(turn);
    }
    frame = requestAnimationFrame(turn);
  }
  split.oninput = () => {
    const v = Number(split.value);
    stopTour();
    move(v);
  };
  split.onpointerdown = () => stopTour();
  pair.onclick = () => {
    stopTour();
    view(true, 50);
  };
  fish.onclick = () => {
    stopTour();
    view(false, 36);
    if (!reduce.matches) play();
  };
  player.disabled = !screen.live;
  player.onclick = () => {
    stopTour();
    if (onPair) view(false);
    if (video.paused) play();
    else pause();
  };
  get('explain-grade').onclick = () => {
    stop();
    curves(state, state !== original);
  };
  const open = openPair((value) => {
    set(value);
    paint();
  });
  change.onclick = () => {
    stop();
    if (state === original) open();
    else {
      set(original);
      paint();
    }
  };
  get('cube-file').onclick = () =>
    download(new Blob([cube(state.channels)], { type: 'text/plain' }), 'yoink.cube');
  onSave([get('save-grade')], async () => {
    const look = state;
    await saveSkill('yoink-look', lookFiles(look), ['yoink-design/scripts/grade.mjs']);
    if (state === look) get('look-prompt').hidden = false;
  });
  set(original);
  function scrub(t) {
    const showPair = t < 0.56;
    const fraction = showPair ? 1 - Math.min(1, t / 0.48) : 1 - 0.64 * Math.min(1, (t - 0.56) / 0.4);
    const amount = Math.round(fraction * 100);
    if (showPair !== onPair) view(showPair, amount);
    else if (amount !== Number(split.value)) move(amount);
  }
  return { stop, paint, perform, scrub };
}
