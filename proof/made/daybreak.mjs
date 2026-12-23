import { play } from '../../skills/yoink-sound/scripts/play.mjs';
import { keyboard } from '../../assets/notes/voice.mjs';
import { perform } from './transcribe.mjs';

const get = (id) => document.getElementById(id);
const rate = 44100;
const piano = keyboard(play);
const readout = get('read');
let playing, frame, voice;

function stop() {
  cancelAnimationFrame(frame);
  piano.stop();
  playing?.setAttribute('aria-pressed', 'false');
  playing = voice = null;
  for (const key of get('score').children) key.classList.remove('active');
}

function connect(button, samples, events) {
  button.disabled = false;
  button.setAttribute('aria-pressed', 'false');
  button.onclick = () => {
    const same = playing === button;
    stop();
    if (same && !get('score').contains(button)) return;
    playing = button;
    button.setAttribute('aria-pressed', 'true');
    const context = piano.enable();
    const begin = context.currentTime;
    voice = piano.sound(samples, rate);
    voice.addEventListener('ended', (e) => {
      if (e.target === voice) stop();
    });
    function lights() {
      const now = (context.currentTime - begin) * rate;
      for (const note of events) {
        const elapsed = now - note.start;
        note.button.classList.toggle('active', elapsed >= 0 && elapsed < rate * 0.19);
      }
      if (now < events.at(-1).start + rate * 0.22) frame = requestAnimationFrame(lights);
    }
    lights();
  };
}

function mount(tone, score, song) {
  const timeline = get('score');
  const pitches = score.map((note) => note.steps);
  const low = Math.min(...pitches);
  const span = Math.max(...pitches) - low;
  for (const [i, note] of score.entries()) {
    const button = document.createElement('button');
    const ms = Math.round((1000 * note.start) / rate);
    button.style.left = (100 * note.start) / score.at(-1).start + '%';
    button.style.top = (100 * (span + low - note.steps)) / span + '%';
    button.setAttribute('aria-label', 'Play note ' + (i + 1) + ' at ' + ms + ' milliseconds');
    button.innerHTML = '<span>' + (i + 1) + '</span><i>' + ms + ' ms</i>';
    if (note.hidden) button.classList.add('buried');
    if (note.steps > pitches[i + 1]) button.classList.add('crest');
    note.button = button;
    connect(button, play(tone, rate, note.steps), [{ button, start: 0 }]);
    timeline.append(button);
  }
  const pair = score.filter((note) => note.hidden);
  const alone = pair.map((note) => ({ ...note, start: note.start - pair[0].start }));
  connect(get('original'), song, score);
  connect(get('copy'), perform(tone, rate, score, song.length), score);
  connect(get('pair'), perform(tone, rate, alone, song.length - pair[0].start), alone);
  readout.textContent = '';
}

async function load(url, sampleRate) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('Could not read audio');
  const context = new OfflineAudioContext(1, 1, sampleRate);
  const audio = await context.decodeAudioData(await r.arrayBuffer());
  return audio.getChannelData(0);
}

const failed = () => {
  readout.textContent = 'Couldn’t recover the score. Reopen it to try again.';
};

try {
  const [song, bar] = await Promise.all([
    load('daybreak.wav', rate),
    load('../../assets/notes/strike.wav', 32000)
  ]);
  readout.textContent = 'Matching each strike…';
  const worker = new Worker('score-worker.mjs', { type: 'module' });
  worker.onerror = failed;
  worker.onmessage = ({ data: { tone, score } }) => {
    if (score?.length !== 6 || score.filter((note) => note.hidden).length !== 2) return failed();
    mount(tone, score, song);
  };
  worker.postMessage({ song, bar, rate });
} catch {
  failed();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stop();
});
window.addEventListener('pagehide', stop);
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') stop();
});
