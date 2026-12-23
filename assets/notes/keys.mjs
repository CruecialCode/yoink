import { model } from './model.mjs';

export const legends = "ASDFGHJKL;'";

export function hitKey(x, y) {
  // Allow a small finger margin around the projected face of each key.
  let best = 0.64,
    index = -1;
  for (const [i, { face }] of model.keys.entries()) {
    const near = face[8],
      far = face[25];
    const t = (y - far[1]) / (near[1] - far[1]);
    if (t < -0.08 || t > 1.21) continue;
    const width = Math.abs(face[16][0] - face[0][0]) * t + Math.abs(face[33][0] - face[17][0]) * (1 - t);
    const distance = Math.abs(x - (far[0] + t * (near[0] - far[0]))) / width;
    if (distance < best) {
      best = distance;
      index = i;
    }
  }
  return index;
}

export function wireSurface(el, { strike, hover = () => {}, hit = hitKey }) {
  const fingers = new Map();
  const indexAt = (e) => {
    // A captured drag reports the surface as its target, even as it crosses a key.
    const target = fingers.has(e.pointerId) ? document.elementFromPoint(e.clientX, e.clientY) : e.target;
    if (target?.parentNode === el && target.dataset.key !== undefined) return Number(target.dataset.key);
    const r = el.getBoundingClientRect();
    return hit((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  };
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const index = indexAt(e);
    if (index < 0) return;
    el.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, index);
    strike(index);
  });
  el.addEventListener('pointermove', (e) => {
    const index = indexAt(e);
    el.style.cursor = index < 0 ? 'default' : 'pointer';
    if (!fingers.has(e.pointerId)) {
      if (e.pointerType !== 'touch') hover(index);
      return;
    }
    const prev = fingers.get(e.pointerId);
    if (index < 0 || index === prev) return;
    const step = Math.sign(index - prev);
    for (let i = prev + step; ; i += step) {
      strike(i);
      if (i === index) break;
    }
    fingers.set(e.pointerId, index);
  });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    el.addEventListener(event, (e) => fingers.delete(e.pointerId));
  }
  el.addEventListener('pointerleave', () => hover(-1));
}

export function wireKeys(el, { strike, hover, hit = hitKey }) {
  wireSurface(el, { strike, hover, hit });
  el.addEventListener('click', (e) => {
    const button = e.target.closest('button[data-key]');
    if (button && !e.detail) strike(Number(button.dataset.key));
  });
  el.addEventListener('focusin', (e) => hover(Number(e.target.dataset.key)));
  el.addEventListener('focusout', () => hover(-1));
  const percent = (n) => n * 100 + '%';
  for (const [i, key] of model.keys.entries()) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'glass-key';
    button.dataset.key = i;
    button.setAttribute('aria-label', 'Play key ' + (i + 1) + ', ' + legends[i]);
    button.setAttribute('aria-keyshortcuts', legends[i]);
    // A square at the center of each projected bar catches a finger even at
    // the narrow end of the keyboard. Outside it the glass still sets the pitch.
    const [x, y] = key.face[8].map((n, axis) => (n + key.face[25][axis]) / 2);
    Object.assign(button.style, {
      inset: percent(y) + ' auto auto ' + percent(x),
      translate: '-50% -50%',
      width: 'clamp(24px, 6%, 44px)',
      height: 'auto',
      aspectRatio: '1'
    });
    el.append(button);
  }
  document.addEventListener('keydown', (e) => {
    if (
      e.repeat ||
      e.altKey ||
      e.metaKey ||
      e.ctrlKey ||
      e.key.length !== 1 ||
      e.isComposing ||
      e.target.isContentEditable ||
      e.target.closest('input,textarea,select,[role=textbox],dialog') ||
      el.closest('[inert]') ||
      !el.getClientRects().length ||
      document.querySelector('dialog[open]')
    )
      return;
    const bounds = el.getBoundingClientRect();
    if (bounds.bottom < 0 || bounds.top > window.innerHeight) return;
    const index = legends.indexOf(e.key.toUpperCase());
    if (index >= 0) {
      e.preventDefault();
      strike(index);
    }
  });
}

// The canvas fallback also runs in a portable, offline copy of the instrument.
export async function flatStage(el, base, tiles) {
  const [glass, lights] = await Promise.all(
    [base, tiles].map(async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return image;
    })
  );
  const canvas = document.createElement('canvas');
  canvas.width = glass.naturalWidth;
  canvas.height = glass.naturalHeight;
  const ctx = canvas.getContext('2d', { alpha: false });
  const layer = document.createElement('canvas');
  layer.width = lights.width;
  layer.height = lights.height;
  const brush = layer.getContext('2d');
  brush.drawImage(lights, 0, 0);
  const data = brush.getImageData(0, 0, layer.width, layer.height);
  for (let i = 2; i < data.data.length; i += 4) data.data[i] = 0;
  brush.putImageData(data, 0, 0);
  el.prepend(canvas);
  return {
    render(levels) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.drawImage(glass, 0, 0);
      ctx.globalCompositeOperation = 'lighter';
      const w = layer.width / 4,
        h = layer.height / 3;
      for (let i = 0; i < levels.length; i++) {
        if (levels[i] < 0.006) continue;
        const [x, y] = model.keys[i].offset;
        ctx.globalAlpha = Math.min(1, levels[i]);
        ctx.drawImage(
          layer,
          (i % 4) * w,
          Math.floor(i / 4) * h,
          w,
          h,
          x * canvas.width,
          y * canvas.height,
          model.size[0] * canvas.width,
          model.size[1] * canvas.height
        );
      }
    }
  };
}
