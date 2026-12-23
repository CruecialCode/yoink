import { learn } from '../../skills/yoink-design/scripts/grade.mjs';
import { pixels } from './plate.mjs';

const get = (id) => document.getElementById(id);
export async function picture(url) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

export async function fit(before, after) {
  const { naturalWidth: w, naturalHeight: h } = before;
  if (w !== after.naturalWidth || h !== after.naturalHeight)
    throw new Error('Choose two pictures of exactly the same size.');
  const scale = Math.min(1, 1280 / Math.max(w, h));
  const frames = [before, after].map((im) => pixels(im, Math.round(w * scale), Math.round(h * scale)));
  const calculate = () =>
    new Promise((resolve, reject) => {
      const worker = new Worker(new URL('./worker.mjs', import.meta.url), { type: 'module' });
      worker.onmessage = (event) => {
        worker.terminate();
        resolve(event.data);
      };
      worker.onerror = () => {
        worker.terminate();
        reject(new Error('Worker unavailable.'));
      };
      worker.postMessage(frames);
    });
  const result = await calculate().catch(() => learn(...frames));
  if (result.error) throw new Error(result.error);
  return { ...result, before, after };
}

export function openPair(apply) {
  const dialog = get('grade-pair'),
    submit = get('fit-pair'),
    note = get('pair-notice');
  let pair = {};
  function report(message) {
    note.textContent = message;
    submit.disabled = !pair.before || !pair.after;
  }
  const slots = ['before', 'after'];
  for (const slot of slots) {
    const button = get(slot),
      file = get('pick-' + slot);
    button.onclick = () => file.click();
    file.onchange = async () => {
      const selected = file.files[0],
        current = pair;
      if (!selected) return;
      file.value = '';
      button.disabled = true;
      button.style.backgroundImage = '';
      if (pair[slot]) URL.revokeObjectURL(pair[slot].src);
      delete pair[slot];
      report('Reading image…');
      const url = URL.createObjectURL(selected);
      try {
        if (
          selected.size > 12 * 1024 ** 2 ||
          !['image/jpeg', 'image/webp', 'image/png'].includes(selected.type)
        ) {
          throw new Error('Use a JPEG, PNG or WebP under 12 MB.');
        }
        const image = await picture(url);
        if (current !== pair) return URL.revokeObjectURL(url);
        if (
          image.naturalWidth * image.naturalHeight > 16000000 ||
          Math.max(image.naturalWidth, image.naturalHeight) > 8192
        ) {
          throw new Error('Scale this frame below 16 megapixels and 8,192 pixels per side.');
        }
        pair[slot] = image;
        button.style.backgroundImage = 'linear-gradient(#0006,#0009),url(' + url + ')';
        report('');
      } catch (e) {
        URL.revokeObjectURL(url);
        if (current === pair)
          report(e.name === 'EncodingError' ? 'That image could not be read. Try a PNG.' : e.message);
      } finally {
        button.disabled = false;
      }
    };
  }
  submit.onclick = async () => {
    if (submit.disabled) return;
    const current = pair;
    submit.disabled = true;
    slots.forEach((id) => {
      get(id).disabled = true;
    });
    note.textContent = 'Fitting curves and checking untouched patches…';
    try {
      const model = await fit(current.before, current.after);
      if (current !== pair) return;
      apply(model);
      pair = {};
      dialog.close();
    } catch (e) {
      if (current === pair) report(e.message);
    } finally {
      slots.forEach((id) => {
        get(id).disabled = false;
      });
    }
  };
  dialog.addEventListener('close', () => {
    Object.values(pair).forEach((im) => URL.revokeObjectURL(im.src));
    pair = {};
    slots.forEach((id) => {
      get(id).style.backgroundImage = '';
    });
    report('');
  });
  return () => dialog.showModal();
}

export function curves({ channels, report }, custom) {
  const canvas = get('mix'),
    ctx = canvas.getContext('2d'),
    w = canvas.width - 48,
    h = canvas.height - 48;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (let i = 0; i <= 4; i++) {
    ctx.strokeStyle = '#fff2';
    ctx.beginPath();
    ctx.moveTo(24 + (i * w) / 4, 24);
    ctx.lineTo(24 + (i * w) / 4, 24 + h);
    ctx.moveTo(24, 24 + (i * h) / 4);
    ctx.lineTo(24 + w, 24 + (i * h) / 4);
    ctx.stroke();
  }
  channels.forEach(({ curve }, i) => {
    ctx.strokeStyle = ['#ff6848', '#55ecad', '#6aa7ff'][i];
    ctx.lineWidth = 4;
    ctx.beginPath();
    curve.forEach((v, j) => ctx.lineTo(24 + (w * j) / (curve.length - 1), 24 + h * (1 - v)));
    ctx.stroke();
    ctx.lineWidth = 1;
  });
  get('grade-title').textContent = custom ? 'Your curves.' : 'Beyond the petals.';
  get('grade-note').textContent =
    'Yoink learned a mix and a curve for each color channel. Across ' +
    report.test.toLocaleString('en-US') +
    ' reserved pixels, the mean miss was ' +
    report.mean.toFixed(2) +
    ' levels out of 255.';
  get('grade-result').textContent = custom
    ? 'That tests the pair you provided. Compare a different shot with the same edit to see what carries over. Colors your pair leaves out are guesses.'
    : 'Then we checked the export against the original recipe on 121 frames of the fish. The average miss above near-black was 0.48 levels. The worst was 8. On a chart of unfamiliar colors the worst was 26.';
  get('grade-detail').showModal();
}

let pending;
export function referencePair() {
  pending ??= Promise.all(
    ['before.png', 'after.png'].map((name) => picture(new URL(name, import.meta.url).href))
  )
    .then(([before, after]) => fit(before, after))
    .catch((error) => {
      pending = null;
      throw error;
    });
  return pending;
}
