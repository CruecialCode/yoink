export function readWave(bytes) {
  const tag = (i) => bytes.toString('latin1', i, i + 4);
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('Expected an unpacked RIFF/WAVE file.');
  const limit = bytes.readUInt32LE(4) + 8;
  if (limit > bytes.length) throw new Error('Truncated WAV.');
  let fmt, audio;
  for (let i = 12; i < limit;) {
    if (i + 8 > limit) throw new Error('Truncated chunk.');
    const size = bytes.readUInt32LE(i + 4);
    const end = i + 8 + size;
    if (end > limit) throw new Error('Truncated chunk.');
    if (tag(i) === 'fmt ') fmt = bytes.subarray(i + 8, end);
    if (tag(i) === 'data') audio = bytes.subarray(i + 8, end);
    i = end + (size % 2);
  }
  if (!fmt || fmt.length < 16 || !audio?.length) throw new Error('WAV needs format and audio chunks.');
  const channels = fmt.readUInt16LE(2),
    rate = fmt.readUInt32LE(4);
  if (
    fmt.readUInt16LE(0) !== 1 ||
    fmt.readUInt16LE(14) !== 16 ||
    ![1, 2].includes(channels) ||
    fmt.readUInt16LE(12) !== channels * 2 ||
    audio.length % (2 * channels) ||
    rate < 8000 ||
    rate > 192000
  ) {
    throw new Error('Use 16-bit little-endian integer PCM, mono or stereo, 8–192 kHz.');
  }
  const frames = audio.length / (2 * channels);
  const sample = (frame, ch) => audio.readInt16LE((frame * channels + ch) * 2) / 32768;
  return { frames, rate, channels, sample };
}

// Hann-windowed spectrum near the loudest 10 ms. The largest bin need not be the fundamental.
export function strongestBin({ sample, rate, frames }, center, channel) {
  if (frames < rate / 25) return null;
  const size = 2 ** Math.ceil(Math.log2(rate / 4));
  const count = Math.min(size, frames);
  const start = Math.max(0, Math.min(frames - count, (center - count / 2) | 0));
  const power = spectrum(size, count, (i) => sample(start + i, channel));
  let max = 0;
  for (let i = 1; i < power.length; i++) if (power[i] > power[max]) max = i;
  return max ? Math.round(((max * rate) / size) * 100) / 100 : null;
}

export function spectrum(size, count, sample) {
  const re = new Float64Array(size),
    im = new Float64Array(size);
  for (let i = 0, j = 0; i < count; i++) {
    re[j] = sample(i) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (count - 1)));
    let bit = size >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
  }
  for (let n = 2; n <= size; n *= 2) {
    for (let j = 0; j < n / 2; j++) {
      const c = Math.cos((-2 * Math.PI * j) / n),
        s = Math.sin((-2 * Math.PI * j) / n);
      for (let a = j; a < size; a += n) {
        const b = a + n / 2;
        const x = re[b] * c - im[b] * s,
          y = re[b] * s + im[b] * c;
        re[b] = re[a] - x;
        im[b] = im[a] - y;
        re[a] += x;
        im[a] += y;
      }
    }
  }
  const power = new Float64Array(1 + size / 2);
  for (let i = 1; i < power.length; i++) power[i] = re[i] ** 2 + im[i] ** 2;
  return power;
}
