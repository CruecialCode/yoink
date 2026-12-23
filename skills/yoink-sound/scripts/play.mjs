// The instrument travels without the recording. Each mode carries a frequency
// and sparse points [time, cosine gain, sine gain], in seconds and linear gain.
function check(patch, rate, steps) {
  if (
    !Number.isInteger(rate) ||
    rate < 8000 ||
    rate > 192000 ||
    !Number.isFinite(steps) ||
    Math.abs(steps) > 36
  )
    throw new Error('Use 8–192 kHz and a pitch within three octaves.');
  if (
    patch?.version !== 1 ||
    !Number.isFinite(patch.duration) ||
    patch.duration < 0.08 ||
    patch.duration > 8 ||
    !Array.isArray(patch.modes) ||
    !patch.modes.length ||
    patch.modes.length > 16
  )
    throw new Error('Invalid instrument.');
  for (const mode of patch.modes) {
    if (
      !Number.isFinite(mode.hz) ||
      mode.hz < 20 ||
      mode.hz > 96000 ||
      !Array.isArray(mode.points) ||
      mode.points.length < 2 ||
      mode.points.length > 2100
    ) {
      throw new Error('Invalid resonance.');
    }
    let last = -1;
    for (const knot of mode.points) {
      if (
        !Array.isArray(knot) ||
        knot.length !== 3 ||
        !knot.every(Number.isFinite) ||
        knot[0] <= last ||
        knot[0] < 0 ||
        knot[0] > patch.duration + 0.000001 ||
        Math.abs(knot[1]) > 4 ||
        Math.abs(knot[2]) > 4
      )
        throw new Error('Invalid envelope.');
      last = knot[0];
    }
  }
}

export function addMode(out, { hz, points }, rate, steps = 0) {
  const f = hz * 2 ** (steps / 12);
  if (f >= rate * 0.485) return;
  const omega = (2 * Math.PI * f) / rate;
  const dc = Math.cos(omega),
    ds = Math.sin(omega);
  let i = Math.ceil(points[0][0] * rate);
  let c = Math.cos(omega * i),
    s = Math.sin(omega * i);
  for (let j = 1; j < points.length; j++) {
    const [t, fromC, fromS] = points[j - 1];
    const [until, toC, toS] = points[j];
    const start = t * rate,
      length = (until - t) * rate;
    const end = Math.min(out.length, Math.ceil(until * rate));
    for (; i < end; i++) {
      const u = (i - start) / length;
      out[i] += c * (fromC + u * (toC - fromC)) + s * (fromS + u * (toS - fromS));
      const prevC = c;
      c = c * dc - s * ds;
      s = s * dc + prevC * ds;
    }
  }
}

// Shift the oscillators while leaving the attack and decay on their own clock.
export function play(patch, rate = 44100, steps = 0) {
  check(patch, rate, steps);
  const out = new Float32Array(Math.round(rate * patch.duration));
  for (const mode of patch.modes) addMode(out, mode, rate, steps);
  // Guard the seam at either end and leave headroom for a louder transposition.
  const fade = Math.round(0.002 * rate);
  for (let j = 0; j < fade; j++) {
    out[j] *= j / fade;
    out[out.length - 1 - j] *= j / fade;
  }
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  if (!peak) throw new Error('No audible modes at this rate and pitch.');
  if (peak > 0.97) for (let i = 0; i < out.length; i++) out[i] *= 0.97 / peak;
  return out;
}

// Mix at sample offsets so both the command-line player and live performance
// preserve overlapping tails, chords and pauses. Leave headroom for export.
export function mix(events) {
  const length = Math.max(...events.map(({ offset, note }) => offset + note.length));
  const take = new Float32Array(length);
  for (const { offset, note } of events) {
    for (let i = 0; i < note.length; i++) take[offset + i] += note[i];
  }
  let peak = 0;
  for (const v of take) peak = Math.max(peak, Math.abs(v));
  if (peak > 0.92) for (let i = 0; i < length; i++) take[i] *= 0.92 / peak;
  return take;
}

export function wave(samples, rate) {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const string = (at, text) => bytes.set(new TextEncoder().encode(text), at);
  const u16 = (at, n) => view.setUint16(at, n, true);
  const u32 = (at, n) => view.setUint32(at, n, true);
  string(0, 'RIFF');
  u32(4, bytes.length - 8);
  string(8, 'WAVEfmt ');
  u32(16, 16);
  u16(20, 1);
  u16(22, 1);
  u32(24, rate);
  u32(28, rate * 2);
  u16(32, 2);
  u16(34, 16);
  string(36, 'data');
  u32(40, samples.length * 2);
  for (let i = 0; i < samples.length; i++) {
    view.setInt16(44 + 2 * i, Math.min(32767, Math.max(-32768, Math.round(samples[i] * 32768))), true);
  }
  return bytes;
}
