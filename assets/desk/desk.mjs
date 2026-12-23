const get = (id) => document.getElementById(id);

function examples(quiet) {
  const dialog = get('postcard');
  const frame = dialog.querySelector('iframe');
  const action = dialog.querySelector('a');
  const learned = action.href;
  const initial = get('piece-title').textContent;
  const drawer = frame.title;
  frame.onload = () => {
    frame.contentDocument?.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && dialog.open) dialog.close();
    });
  };
  dialog.onclose = () => {
    if (!dialog.open) frame.removeAttribute('src');
  };
  for (const link of document.querySelectorAll('#origin, .takes a')) {
    link.onclick = (e) => {
      if (!link.hasAttribute('aria-haspopup') || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      quiet();
      const title = link.dataset.title;
      const save = link.dataset.save;
      get('piece-title').textContent = title || initial;
      action.toggleAttribute('download', !!save);
      action.href = link.dataset.file || (title ? link.href : learned);
      action.querySelector('span').textContent = save || (title ? 'Full size' : 'Read its skill');
      action.querySelector('use').setAttribute('href', save ? '#save' : '#arrow');
      dialog.classList.toggle('wide', !!title);
      frame.title = title || drawer;
      frame.src = link.href;
      dialog.showModal();
    };
  }
}

export function desk(quiet, notice) {
  examples(quiet);
  const sound = get('daybreak');
  const button = get('listen-back');
  function status(label, icon) {
    button.querySelector('.handle span').textContent = label;
    button.setAttribute('aria-label', label + ' the chime, Daybreak');
    button.querySelector('use').setAttribute('href', '#' + icon);
    button.classList.toggle('playing', icon === 'stop' && !sound.paused && sound.readyState >= 2);
  }
  function stop() {
    if (sound.paused) return;
    sound.pause();
    sound.currentTime = 0;
    status('Play', 'play');
  }
  sound.onplaying = () => status('Stop', 'stop');
  sound.onpause = () => status('Play', 'play');
  button.onclick = async () => {
    if (!sound.paused) return stop();
    quiet();
    if (sound.error) sound.load();
    status('Loading', 'stop');
    try {
      await sound.play();
    } catch (error) {
      if (error.name === 'AbortError') return;
      status('Play', 'play');
      notice('Daybreak could not play. Tap to try again.');
    }
  };

  const takes = document.querySelector('.takes');
  const papers = [...takes.querySelectorAll('.paper')];
  // Each row lands in twelve exposures. Leave the links and captions in place.
  function expose(still) {
    const { top, bottom } = takes.getBoundingClientRect();
    if (top >= innerHeight || bottom <= 0) return stop();
    const rows = papers.map((p) => p.getBoundingClientRect());
    for (const [i, paper] of papers.entries()) {
      const { top, height } = rows[i];
      const delay = i % (rows[0].top === rows[2].top ? 4 : 2);
      const progress = (innerHeight - top) / Math.min(height, innerHeight * 0.52);
      const left = still ? 0 : Math.min(1, Math.max(0, 1 - progress * 1.45 + delay * 0.16));
      paper.style.setProperty('--lift', Math.round(left * 12) / 12);
    }
  }
  return { expose, stop };
}
