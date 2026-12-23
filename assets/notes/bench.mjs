import { analyze, errorRatio } from '../../skills/yoink-sound/scripts/analyze.mjs';
import { play } from '../../skills/yoink-sound/scripts/play.mjs';
import { keyboard } from './voice.mjs';
import { wireKeys, flatStage, hitKey } from './keys.mjs';
import { saveInstrument } from './teach.mjs';
import { onSave } from '../transfer.mjs';
import { listeningTest } from './compare.mjs';

const rate = 32000;
const $ = (selector) => document.querySelector(selector);
const file = (name) => new URL(name, import.meta.url).href;

async function decode(buffer) {
  const ctx = new OfflineAudioContext(1, 1, rate);
  const decoded = await ctx.decodeAudioData(buffer);
  if (decoded.duration > 8 || decoded.duration < 0.08)
    throw new Error('Choose one ringing note, 80 milliseconds to 8 seconds long.');
  const take = Array.from({ length: decoded.numberOfChannels }, (_, i) => decoded.getChannelData(i));
  const channel = take
    .map((samples, i) => ({ i, power: samples.reduce((total, n) => total + n * n, 0) }))
    .sort((a, b) => b.power - a.power)[0].i;
  return take[channel].slice();
}

async function local(name) {
  const response = await fetch(file(name));
  if (!response.ok) throw new Error('Could not load the example. Try your own short note.');
  return decode(await response.arrayBuffer());
}

function prepare(input) {
  const patch = analyze(input, rate);
  const replica = play(patch, rate);
  if (errorRatio(input, replica) >= 0.5)
    throw new Error('Most of that sound is missing from the copy. Try one clear, ringing note.');
  const envelope = [];
  let peak = 0;
  for (let i = 0; i < replica.length; i += 320) {
    let energy = 0;
    for (const s of replica.subarray(i, i + 320)) energy += s * s;
    peak = Math.max(peak, energy);
    envelope.push(energy);
  }
  return { patch, input, replica, envelope: envelope.map((v) => (v / peak) ** 0.28) };
}

export function waveform(el, input) {
  const ctx = el.getContext('2d'),
    mid = el.height / 2;
  const count = 146,
    step = el.width / count;
  let peak = 0;
  const heights = Array.from({ length: count }, (_, i) => {
    let part = 0;
    for (
      let j = Math.floor((i * input.length) / count);
      j < Math.floor(((i + 1) * input.length) / count);
      j++
    ) {
      part = Math.max(part, Math.abs(input[j]));
    }
    peak = Math.max(peak, part);
    return part;
  });
  ctx.lineCap = 'round';
  ctx.lineWidth = 2.7;
  return (progress) => {
    ctx.clearRect(0, 0, el.width, el.height);
    heights.forEach((value, i) => {
      const h = Math.max(1, (mid - 3) * (value / peak) ** 0.69);
      ctx.strokeStyle = i / count < progress ? '#ff671d' : '#e6d5c7';
      ctx.beginPath();
      ctx.moveTo(step * (i + 0.5), mid - h);
      ctx.lineTo(step * (i + 0.5), mid + h);
      ctx.stroke();
    });
  };
}

export function activate({ notice, demo, reduce, startCopy, stopCopy, remember, reference }) {
  const el = $('.instrument'),
    tip = $('.tip');
  const source = $('#hear-source'),
    copy = $('#hear-replica');
  const choose = $('#choose-sound'),
    picker = $('#audio-file'),
    save = $('#save-sound');
  const listen = $('#listen-test'),
    piano = keyboard(play);
  const times = Array(11).fill(-Infinity);
  const aim = { x: 0, y: 0 },
    target = { x: 0, y: 0 };
  let current,
    initial,
    stage,
    drawWave,
    frame,
    hover = -1,
    touched = false;
  let playback,
    waveStart = -Infinity,
    timer,
    demoTimers = [];
  let version = 0,
    accepting = false;

  function paint(now = performance.now()) {
    cancelAnimationFrame(frame);
    if (el.closest('[hidden]')) return;
    const ages = times.map((t) => Math.max(0, (now - t) / 1000));
    const levels = ages.map((t, i) => {
      const flash = t < 0.065 ? 1 : 0;
      const ring = current?.envelope[Math.floor(t * 100)] ?? 0;
      return Math.max(flash, ring, i === hover ? 0.35 : 0, i === 6 && !touched ? 1 : 0);
    });
    let moving = false;
    for (const key of ['x', 'y']) {
      aim[key] += (target[key] - aim[key]) * 0.115;
      if (Math.abs(aim[key] - target[key]) > 0.003) moving = true;
    }
    stage?.render(levels, reduce.matches ? [] : ages, aim);
    if (drawWave && Number.isFinite(waveStart)) {
      const t = (now - waveStart) / 1000 / current.patch.duration;
      drawWave(t < 1 ? t : 0);
      if (t >= 1) waveStart = -Infinity;
    }
    if (moving || ages.some((t) => t < (current?.patch.duration ?? 0.45)) || Number.isFinite(waveStart)) {
      frame = requestAnimationFrame(paint);
    }
  }

  function light(i) {
    touched = true;
    tip.classList.add('away');
    times[i] = performance.now();
    paint();
  }
  function stop() {
    for (const id of demoTimers) clearTimeout(id);
    demoTimers = [];
    clearTimeout(timer);
    piano.stop();
    waveStart = -Infinity;
    drawWave?.(0);
    times.fill(-Infinity);
    if (playback) {
      playback.setAttribute('aria-pressed', 'false');
      playback.querySelector('use').setAttribute('href', '#play');
      if (playback === demo) stopCopy();
    }
    playback = undefined;
    paint();
  }
  function start(button) {
    const same = playback === button;
    stop();
    if (same || !current) return false;
    piano.enable();
    playback = button;
    playback.setAttribute('aria-pressed', 'true');
    playback.querySelector('use').setAttribute('href', '#stop');
    return true;
  }
  function audition(button) {
    if (!start(button)) return;
    waveStart = performance.now();
    const audio = button === source ? current.input : current.replica;
    piano.sound(audio, rate);
    light(6);
    timer = setTimeout(stop, current.patch.duration * 1000 + 40);
  }
  function strike(i) {
    if (!current) {
      notice('Loading the recording…');
      return;
    }
    if (playback) stop();
    piano.strike(i);
    light(i);
  }
  wireKeys(el, {
    strike,
    hit: (x, y) => (stage?.hit ? stage.hit(x, y) : hitKey(x, y)),
    hover: (i) => {
      if (i === hover) return;
      hover = i;
      if (i >= 0) {
        touched = true;
        tip.classList.add('away');
      }
      paint();
    }
  });
  el.addEventListener('pointermove', (e) => {
    if (reduce.matches || e.pointerType === 'touch') return;
    const r = el.getBoundingClientRect();
    target.x = ((e.clientX - r.left) * 2) / r.width - 1;
    target.y = ((e.clientY - r.top) * 2) / r.height - 1;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(paint);
  });
  el.addEventListener('pointerleave', () => {
    target.x = target.y = 0;
    paint();
  });

  function setActive(take) {
    if (!current) {
      for (const button of [source, copy, save, listen]) button.disabled = false;
    }
    current = take;
    piano.set(take.patch);
    remember('tone', take.patch);
    drawWave = waveform($('#wave'), take.input);
    drawWave(0);
    const custom = initial !== take;
    choose.querySelector('span').textContent = custom ? 'Reset' : 'Try yours';
    choose.querySelector('use').setAttribute('href', custom ? '#redo' : '#plus');
    $('#handoff').hidden = true;
    $('.sound-panel .caption b').textContent = custom ? 'Your recording.' : 'One glockenspiel note.';
    $('.sound-panel .caption span').textContent = custom
      ? take.patch.modes.length + ' resonances. Your audio stays in this browser.'
      : 'The skill can play without the recording.';
    if (!el.closest('[hidden]')) demo.disabled = false;
    touched = false;
    times.fill(-Infinity);
    paint();
  }
  async function importSound(upload) {
    if (!upload || accepting) return;
    accepting = true;
    const ticket = ++version;
    stop();
    choose.disabled = true;
    choose.ariaLabel = 'Listening…';
    choose.ariaBusy = 'true';
    try {
      if (upload.size > 12 * 1024 ** 2) throw new Error('Choose an audio file under 12 MB.');
      const samples = await decode(await upload.arrayBuffer());
      let peak = 0;
      for (const s of samples) peak = Math.max(peak, Math.abs(s));
      if (peak < 0.00001) throw new Error('That file is silent. Try one ringing note.');
      const take = prepare(samples.map((v) => (v * 0.74) / peak));
      if (ticket === version) {
        setActive(take);
        notice('');
        tip.classList.remove('away');
      }
    } catch (e) {
      notice(
        e.name === 'EncodingError' ? 'Choose audio your browser can play, such as WAV or MP3.' : e.message
      );
    } finally {
      accepting = false;
      choose.ariaBusy = null;
      choose.ariaLabel = null;
      choose.disabled = false;
      picker.value = '';
    }
  }
  choose.onclick = () => {
    if (current && current !== initial && initial) {
      stop();
      setActive(initial);
      tip.classList.remove('away');
    } else picker.click();
  };
  picker.onchange = () => importSound(picker.files[0]);
  const room = $('.room');
  room.addEventListener('dragover', (e) => {
    if (el.getClientRects().length && e.dataTransfer.types.includes('Files')) e.preventDefault();
  });
  room.addEventListener('drop', (e) => {
    if (!el.getClientRects().length) return;
    e.preventDefault();
    importSound(e.dataTransfer.files[0]);
  });
  source.onclick = () => audition(source);
  copy.onclick = () => audition(copy);
  onSave([save], async () => {
    const take = current;
    // Reuse the images the browser actually loaded, even on a very early save.
    await lighting;
    await saveInstrument(take.patch, el.dataset.renderer === '3d' ? 'avif' : 'webp');
    if (take !== current) return;
    $('#handoff').hidden = false;
  });
  const blind = listeningTest({ piano, local, stop, notice });
  listen.onclick = () => blind(current, current === initial);

  function perform() {
    if (!start(demo)) return;
    demo.querySelector('span').textContent = 'Stop';
    const ctx = piano.enable();
    const line = [
      [6, 0],
      [4, 0.49],
      [5, 0.65],
      [8, 0.87],
      [1, 1.4],
      [6, 1.46],
      [3, 1.82],
      [7, 2.03],
      [8, 2.26],
      [9, 2.34],
      [4, 2.97],
      [10, 3.01],
      [8, 3.54],
      [3, 3.92],
      [6, 4.06],
      [0, 4.89],
      [5, 4.96],
      [7, 5.29],
      [8, 5.58],
      [1, 6.27],
      [6, 6.34]
    ];
    const beat = (s, fn) => demoTimers.push(setTimeout(fn, s * 1000));
    const note = Math.min(2.1, Math.max(0.88, current.patch.duration * 0.65));
    const lift = note * 2;
    const zero = ctx.currentTime + 0.06;
    piano.sound(current.input, rate, zero);
    piano.strike(6, zero + note);
    startCopy('One', 'note.', 'The recording. Listen to the initial hit and the ring that follows.');
    waveStart = performance.now();
    light(6);
    beat(note, () => {
      startCopy(
        'The',
        'copy.',
        'We rebuilt the note from ' + current.patch.modes.length + ' tones. Each fades at its own rate.'
      );
      waveStart = performance.now();
      light(6);
    });
    beat(lift, () =>
      startCopy('A new', 'tune.', 'Now the same instrument can play notes we never gave it. Try a key.')
    );
    for (const [index, t] of line) {
      piano.strike(index, zero + lift + t, 0.72);
      beat(0.06 + lift + t, () => light(index));
    }
    beat(lift + 7.2, () =>
      startCopy('Keep', 'the skill.', 'Save the instrument to make another tune with your agent.')
    );
    beat(lift + Math.max(9.7, 6.4 + current.patch.duration), stop);
  }

  async function scene() {
    // On a cold connection, let the raven move before loading the keyboard's lighting.
    const poses = $('.cinema:not([hidden]) .poses[src]');
    if (poses && !poses.complete) await poses.decode().catch(() => {});
    try {
      const { studio } = await import('./crystal.mjs');
      stage = await studio(el);
      el.dataset.renderer = '3d';
    } catch {
      stage = await flatStage(el, file('glass.webp'), file('light.webp'));
      el.dataset.renderer = '2d';
    }
    paint();
    new ResizeObserver(() => paint()).observe(el);
  }
  for (const button of [demo, source, copy, save, listen]) button.disabled = true;
  // Give the first playable note the network before loading the 3D instrument.
  const lighting = local('strike.flac')
    .catch(() => local('strike.wav'))
    .then((samples) => {
      initial = prepare(samples);
      reference(initial);
      if (!version || !current) setActive(initial);
    })
    .catch(() => notice('Could not read the included recording. Try your own short note.'))
    .then(scene)
    .catch(() => notice('The lighting could not load. The keys still play.'));
  return {
    strike,
    perform,
    stop,
    paint,
    get ready() {
      return Boolean(current);
    }
  };
}
