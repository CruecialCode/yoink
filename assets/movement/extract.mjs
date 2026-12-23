import { tracker, movement } from '../../skills/yoink-motion/scripts/track.mjs';

const get = (id) => document.getElementById(id);
const wait = (v, type) =>
  new Promise((resolve, reject) => {
    v['on' + type] = resolve;
    v.onerror = () => reject(new Error('Choose a short video your browser can play.'));
  });

export function capture(apply) {
  const dialog = get('clip-dialog'),
    browse = get('open-clip'),
    file = get('motion-file');
  const preview = get('clip-start'),
    canvas = preview.querySelector('canvas');
  const message = get('clip-result'),
    hint = get('clip-hint');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let active,
    first,
    session = 0,
    example = true;

  function closeVideo() {
    session++;
    first = undefined;
    if (!active) return;
    URL.revokeObjectURL(active.src);
    active.removeAttribute('src');
    active.load();
    active = undefined;
  }
  dialog.addEventListener('close', closeVideo);
  const busy = (yes) => {
    browse.disabled = preview.disabled = yes;
  };
  const frame = (video) => {
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  };
  function finish(trace) {
    apply(trace);
    dialog.close();
  }
  async function load(upload) {
    closeVideo();
    const key = session;
    busy(true);
    message.textContent = 'Reading the first frame…';
    try {
      if (upload?.size > 25 * 1024 ** 2) throw new Error('Choose a file under 25 MB.');
      if (upload?.name.toLowerCase().endsWith('.json')) {
        const trace = JSON.parse(await upload.text());
        if (session === key) finish(trace);
        return;
      }
      example = !upload;
      const video = document.createElement('video');
      active = video;
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';
      const source = upload || (await (await fetch(new URL('bead.mp4', import.meta.url))).blob());
      if (session !== key) return;
      const ready = wait(video, 'loadeddata');
      video.src = URL.createObjectURL(source);
      await ready;
      if (session !== key) return;
      if (!(video.duration >= 0.16 && video.duration <= 4.01))
        throw new Error('Choose a clip between 160 milliseconds and four seconds.');
      const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      // WebKit can report loadeddata before its first frame is drawable.
      // Use the very same pixels for choosing a detail and tracking it.
      const positioned = wait(video, 'seeked');
      video.currentTime = 0.2 / 60;
      await positioned;
      if (session !== key) return;
      first = frame(video);
      hint.textContent = example
        ? 'Tap the bead to try this clip. Or open your own and tap a distinct corner in the first frame.'
        : 'Pick a corner on the moving object. Follow a stable detail that stays visible throughout the clip.';
      preview.setAttribute(
        'aria-label',
        example ? 'Track the bead in the sample' : 'Track the center of the first frame or tap a detail'
      );
      message.textContent = '';
    } catch (error) {
      if (key !== session) return;
      message.textContent = error instanceof SyntaxError ? 'Choose a valid JSON trace.' : error.message;
      if (active) {
        closeVideo();
        busy(false);
        preview.disabled = true;
      }
    } finally {
      if (session === key) {
        busy(false);
        preview.disabled = !active;
      }
    }
  }
  async function track(e) {
    const key = session,
      video = active;
    if (!video || preview.disabled) return;
    busy(true);
    const r = canvas.getBoundingClientRect();
    const seed = e.detail
      ? { x: ((e.clientX - r.x) * canvas.width) / r.width, y: ((e.clientY - r.y) * canvas.height) / r.height }
      : example
        ? { x: 84, y: 112 }
        : { x: canvas.width / 2, y: canvas.height / 2 };
    const report = [],
      frames = Math.ceil(video.duration * 60);
    try {
      const locate = tracker(first, seed);
      report.push({ ms: 0, ...locate(first) });
      for (let i = 1; i < frames; i++) {
        const ready = wait(video, 'seeked');
        video.currentTime = Math.min(video.duration - 0.001, (i + 0.2) / 60);
        await ready;
        if (session !== key) return;
        const position = locate(frame(video));
        report.push({ ms: (i / 60) * 1000, ...position });
        ctx.beginPath();
        ctx.arc(position.x, position.y, 8, 0, 2 * Math.PI);
        ctx.strokeStyle = '#8cffdc';
        ctx.lineWidth = 3;
        ctx.stroke();
        message.textContent = 'Tracking frame ' + (i + 1) + ' of ' + frames;
      }
      finish(movement(report));
    } catch (error) {
      if (session !== key) return;
      message.textContent = error.message;
      ctx.putImageData(first, 0, 0);
    } finally {
      if (session === key) busy(false);
    }
  }
  preview.onclick = track;
  browse.onclick = () => file.click();
  file.onchange = () => {
    if (file.files.length) load(file.files[0]);
    file.value = '';
  };
  return () => {
    dialog.showModal();
    load();
  };
}
