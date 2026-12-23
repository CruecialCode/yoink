const intervals = [-15, -12, -10, -8, -5, -3, 0, 2, 4, 7, 9];

export function keyboard(play, patch) {
  const rate = 32000,
    cache = new Map();
  const ringing = new Set();
  let context, master;
  function enable() {
    if (!context) {
      context = new AudioContext({ latencyHint: 'interactive' });
      master = context.createGain();
      master.gain.value = 0.38;
      master.connect(context.destination);
    }
    if (context.state !== 'running') context.resume();
    return context;
  }
  function note(index) {
    if (!cache.has(index)) cache.set(index, play(patch, rate, intervals[index]));
    return cache.get(index);
  }
  function stop() {
    if (!context || !ringing.size) return;
    for (const source of ringing) source.stop(context.currentTime + 0.014);
    ringing.clear();
    const old = master;
    old.gain.setTargetAtTime(0, context.currentTime, 0.003);
    setTimeout(() => old.disconnect(), 50);
    master = context.createGain();
    master.gain.value = 0.38;
    master.connect(context.destination);
  }
  function sound(samples, sampleRate, when = 0, level = 1) {
    const ctx = enable();
    const voice = ctx.createBufferSource();
    const gain = ctx.createGain();
    const buffer = ctx.createBuffer(1, samples.length, sampleRate);
    buffer.copyToChannel(samples, 0);
    voice.buffer = buffer;
    voice.connect(gain);
    gain.gain.value = level;
    gain.connect(master);
    voice.onended = () => {
      ringing.delete(voice);
      gain.disconnect();
    };
    if (ringing.size >= 24) {
      const first = ringing.values().next().value;
      first.stop();
      ringing.delete(first);
    }
    ringing.add(voice);
    voice.start(when);
    return voice;
  }
  return {
    enable,
    stop,
    note,
    sound,
    strike(index, when = 0, level = 1) {
      return sound(note(index), rate, when, level);
    },
    set(value) {
      stop();
      patch = value;
      cache.clear();
    }
  };
}
