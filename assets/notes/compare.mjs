import { play } from '../../skills/yoink-sound/scripts/play.mjs';

const rate = 32000;
const byId = (name) => document.getElementById(name);

export function levelMatch(a, b) {
  const rms = (s) => Math.sqrt(s.reduce((sum, v) => sum + v * v, 0) / s.length);
  const left = rms(a),
    right = rms(b);
  const common = Math.min(left, right);
  if (!common) throw new Error('A silent clip cannot be level matched.');
  return [a.map((v) => (v * common) / left), b.map((v) => (v * common) / right)];
}

export function listeningTest({ piano, local, stop, notice }) {
  const dialog = /** @type {HTMLDialogElement} */ (byId('ear'));
  const button = (id) => /** @type {HTMLButtonElement} */ (byId(id));
  const buttons = [button('ear-a'), button('ear-b')],
    picks = [button('pick-a'), button('pick-b')];
  const next = button('next-test');
  let chosen, playing, stopTimer, clips, correct, known, take, lower;
  function quiet() {
    clearTimeout(stopTimer);
    piano.stop();
    for (const b of buttons) {
      b.setAttribute('aria-pressed', 'false');
      b.querySelector('use').setAttribute('href', '#play');
    }
    playing = null;
  }
  dialog.addEventListener('close', quiet);
  function round(fresh, check) {
    quiet();
    const playback = fresh ? play(take.patch, rate, -5) : take.replica;
    correct = crypto.getRandomValues(new Uint8Array(1))[0] % 2;
    clips = levelMatch(fresh ? check : take.input, playback);
    if (correct) clips.reverse();
    const heard = new Set();
    chosen = false;
    byId('test-round').textContent = fresh ? '02 / A different bar' : '01 / The same note';
    byId('test-question').textContent = 'Which is real?';
    byId('test-brief').textContent = fresh
      ? 'We moved the copy down five semitones. The other clip is a real strike on the lower bar.'
      : 'One recording. One reconstruction. Listen to both at the same average level, then pick the recording.';
    byId('reveal').hidden = true;
    dialog.querySelector('.verdict').toggleAttribute('hidden', false);
    for (const [i, b] of buttons.entries()) {
      const label = i ? 'B' : 'A';
      b.querySelector('span:last-child').textContent = 'Play ' + label;
      b.onclick = () => {
        const same = playing === b;
        quiet();
        if (same) return;
        piano.sound(clips[i], rate);
        playing = b;
        b.setAttribute('aria-pressed', 'true');
        b.querySelector('use').setAttribute('href', '#stop');
        heard.add(i);
        if (heard.size === 2) for (const pick of picks) pick.disabled = false;
        stopTimer = setTimeout(quiet, (1000 * clips[i].length) / rate + 35);
      };
      picks[i].disabled = true;
      picks[i].onclick = () => {
        if (chosen || heard.size < 2) return;
        chosen = true;
        quiet();
        dialog.querySelector('.verdict').toggleAttribute('hidden', true);
        byId('test-question').textContent =
          (i === correct ? 'Yes. ' : '') + (correct ? 'B' : 'A') + ' was real.';
        byId('test-brief').textContent = fresh
          ? 'The pitch was close. The strike gave it away.'
          : 'The copy uses ' + take.patch.modes.length + ' resonances. Each has its own attack and decay.';
        byId('finding').textContent = fresh
          ? 'The copy got close on pitch, 789 Hz against 788 Hz. Listen to the first tap. The strongest tone there was 4,375 Hz in the copy and 4,480 Hz on the real bar.'
          : 'Play both again. Listen for a difference in the first instant, where the mallet touches the bar.';
        buttons.forEach((btn, j) => {
          btn.querySelector('span:last-child').textContent = j === correct ? 'Original' : 'Replica';
        });
        byId('reveal').hidden = false;
        next.textContent = known && !fresh ? 'Try a different bar' : 'Back to the instrument';
        next.onclick = async () => {
          if (!known || fresh) return dialog.close();
          next.disabled = true;
          next.textContent = 'Loading the second recording…';
          try {
            lower ??= await local('check.wav');
            if (dialog.open) round(true, lower);
          } catch {
            dialog.close();
            notice('The second recording could not load. Try again.');
          } finally {
            next.disabled = false;
          }
        };
        next.focus({ preventScroll: true });
      };
    }
    buttons[0].focus({ preventScroll: true });
  }
  return (value, preset) => {
    stop();
    take = value;
    known = preset;
    dialog.showModal();
    round(false);
  };
}
