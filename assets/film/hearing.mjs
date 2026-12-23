import { play } from '../../skills/yoink-sound/scripts/play.mjs';
import { keyboard } from '../notes/voice.mjs';
import { waveform } from '../notes/bench.mjs';

const get = (id) => document.getElementById(id);

// The master is seventeen seconds long. Crossfade to a new place when the
// reader changes speed, then let the nearest sound decay when they pause.
function score(enable, notice) {
  const button = get('ambience');
  let source,
    gain,
    offset,
    track,
    context,
    end,
    position = 0,
    on = false;
  function hush() {
    clearTimeout(end);
    if (!source) return;
    gain.gain.setTargetAtTime(0, context.currentTime, 0.058);
    source.stop(context.currentTime + 0.32);
    source = null;
  }
  function follow(t, start = false) {
    position = t;
    if (!on || !track || document.hidden || t >= 16.6) return hush();
    const now = context.currentTime;
    if (!source || Math.abs(t - now - offset) > 0.52) {
      hush();
      offset = t - now;
      source = context.createBufferSource();
      source.buffer = track;
      gain = context.createGain();
      gain.gain.value = 0;
      gain.gain.setTargetAtTime(0.55, now, 0.03);
      source.connect(gain).connect(context.destination);
      source.start(now, t);
    }
    clearTimeout(end);
    end = setTimeout(hush, start ? 1550 : 440);
  }
  function label() {
    button.setAttribute('aria-pressed', String(on));
    button.setAttribute('aria-label', 'Turn ' + (on ? 'off' : 'on') + ' sound for the scroll');
    button.querySelector('span').textContent = on ? 'Sound on' : 'Sound off';
  }
  button.onclick = async () => {
    if (on) {
      on = false;
      label();
      hush();
      return;
    }
    button.disabled = true;
    button.querySelector('span').textContent = 'Loading…';
    try {
      context = enable();
      if (!track) {
        const response = await fetch(new URL('score.m4a', import.meta.url));
        track = await context.decodeAudioData(await response.arrayBuffer());
      }
      on = true;
      follow(position, true);
    } catch {
      notice('The score could not load. You can still try the notes.');
    } finally {
      button.disabled = false;
      label();
    }
  };
  return { follow, hush };
}

// Real measured decays. Give each row its own scale so quiet modes are visible.
function traces(modes, duration) {
  const canvas = get('partials'),
    ctx = canvas.getContext('2d');
  const gap = canvas.height / modes.length;
  const ridges = modes.map(({ points }) => {
    const line = points.map(([time, c, s]) => [(time / duration) * canvas.width, Math.hypot(c, s)]);
    const peak = Math.max(...line.map(([, v]) => v));
    return line.map(([x, v]) => [x, 0.44 * gap * Math.sqrt(v / peak)]);
  });
  return (solo, progress) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ridges.forEach((points, i) => {
      const enabled = solo === 1 ? i === 0 : solo === 9 ? i !== 0 : true;
      const mid = (i + 0.5) * gap;
      ctx.fillStyle = !enabled ? '#ebdfd34f' : i === 0 ? '#ff8a46' : '#fff5de';
      ctx.beginPath();
      for (const [x, y] of points) ctx.lineTo(x, mid - y - 1);
      for (let j = points.length - 1; j >= 0; j--) ctx.lineTo(points[j][0], mid + points[j][1] + 1);
      ctx.closePath();
      ctx.fill();
    });
    if (progress > 0) {
      ctx.fillStyle = '#ff7327';
      ctx.fillRect(canvas.width * progress, 0, 4, canvas.height);
    }
  };
}

export function hearing(notice) {
  const buttons = [...document.querySelectorAll('#sample-original,[data-step],[data-modes]')];
  const piano = keyboard(play);
  const music = score(piano.enable, notice);
  let playing, raf;
  for (const button of buttons) button.disabled = true;
  function stop() {
    cancelAnimationFrame(raf);
    music.hush();
    piano.stop();
    if (playing) {
      playing.button.setAttribute('aria-pressed', 'false');
      playing.button.querySelector('use').setAttribute('href', '#play');
      playing.cursor(0);
      playing = null;
    }
  }
  function reference({ input, patch }) {
    const wave = waveform(get('trace'), input);
    const draw = traces(patch.modes, patch.duration);
    wave(0);
    draw(0, 0);
    for (const button of buttons) {
      const count = Number(button.dataset.modes);
      const modes = count === 1 ? patch.modes.slice(0, 1) : count === 9 ? patch.modes.slice(1) : patch.modes;
      const cursor = button.id ? wave : (t) => draw(t ? count : 0, t);
      button.disabled = false;
      button.setAttribute('aria-pressed', 'false');
      button.onclick = () => {
        const same = playing?.button === button;
        stop();
        if (same) return;
        try {
          const ctx = piano.enable();
          const samples = button.id
            ? input
            : play({ ...patch, modes }, 32000, Number(button.dataset.step || 0));
          piano.sound(samples, 32000);
          playing = { button, cursor };
          button.setAttribute('aria-pressed', 'true');
          button.querySelector('use').setAttribute('href', '#stop');
          const time = ctx.currentTime;
          function tick() {
            const progress = (ctx.currentTime - time) / patch.duration;
            if (progress >= 1) return stop();
            cursor(progress);
            raf = requestAnimationFrame(tick);
          }
          tick();
        } catch {
          stop();
          notice('This browser could not play the note.');
        }
      };
    }
  }
  return {
    reference,
    stop,
    follow(t) {
      if (!playing) music.follow(t);
    }
  };
}
