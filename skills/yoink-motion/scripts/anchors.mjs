// Small displacements on the source raster. Compare with the two original
// patches each time, so an obstruction cannot become the new reference.
const radius = 8, reach = 12, margin = radius + reach;
const patch = 2 * radius + 1, window = 2 * margin + 1, side = 2 * reach + 1;
const round = (v) => Math.round(v * 1000) / 1000 || 0;

function marker(first, width, cx, cy) {
  const tile = new Float64Array(window * window);
  const ref = new Float64Array(patch * patch);
  const scores = new Float64Array(side * side);
  function load(rgb) {
    for (let y = 0; y < window; y++) {
      let k = ((cy + y - margin) * width + cx - margin) * 3;
      for (let x = 0; x < window; x++, k += 3)
        tile[y * window + x] = (77 * rgb[k] + 150 * rgb[k + 1] + 29 * rgb[k + 2]) / 256;
    }
  }
  load(first);
  for (let y = 0; y < patch; y++) {
    const i = (y + reach) * window + reach;
    ref.set(tile.subarray(i, i + patch), y * patch);
  }
  const mean = ref.reduce((a, b) => a + b) / ref.length;
  let power = 0;
  for (let i = 0; i < ref.length; i++) power += (ref[i] -= mean) ** 2;
  if (power < 64 * ref.length) throw new Error('Choose an anchor with more local contrast.');

  // Zero-mean normalized correlation tolerates a uniform exposure change.
  // Search every integer displacement and retain the strongest rival outside
  // the neighbourhood of the maximum. A stripe can have many perfect matches.
  function locate(rgb) {
    load(rgb);
    let best = -2, bx = 0, by = 0;
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      let total = 0, squares = 0, dot = 0, j = 0;
      for (let v = 0; v < patch; v++) {
        let k = (y + v) * window + x;
        for (let u = 0; u < patch; u++) {
          const value = tile[k++];
          total += value;
          squares += value * value;
          dot += value * ref[j++];
        }
      }
      const variance = squares - total * total / ref.length;
      const score = variance >= 16 * ref.length ? dot / Math.sqrt(variance * power) : -1;
      scores[y * side + x] = score;
      if (score > best) {
        best = score;
        bx = x;
        by = y;
      }
    }
    let rival = -1;
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      if (Math.abs(x - bx) > 2 || Math.abs(y - by) > 2) rival = Math.max(rival, scores[y * side + x]);
    }
    const match = { correlation: round(best), lead: round(best - rival), offset_px: null };
    if (best < 0.82) return { ...match, reason: 'weak' };
    if (best - rival < 0.04) return { ...match, reason: 'ambiguous' };
    if (!bx || !by || bx === side - 1 || by === side - 1) return { ...match, reason: 'boundary' };
    // Parabolic refinement on either side of the integer maximum. Preserve
    // exact matches, including the zero displacement of a held frame.
    function refine(step) {
      if (best >= 0.99999) return 0;
      const i = by * side + bx;
      const a = scores[i - step], b = scores[i + step];
      return (b - a) * 0.5 / Math.max(1e-9, 2 * best - a - b);
    }
    match.offset_px = [round(bx - reach + refine(1)), round(by - reach + refine(side))];
    return match;
  }
  const initial = locate(first);
  if (!initial.offset_px) throw new Error('The first anchor match is ' + initial.reason + '. Choose a unique corner.');
  return locate;
}

export function anchorPair(first, [x, y, w, h], [ax, ay, bx, by]) {
  for (const [left, top] of [[ax, ay], [bx, by]]) {
    if (left - x < margin || top - y < margin || left - x >= w - margin || top - y >= h - margin)
      throw new Error('Each anchor needs a 20 pixel margin inside the crop.');
  }
  if (Math.abs(ax - bx) < patch && Math.abs(ay - by) < patch)
    throw new Error('Choose two distinct anchors with non-overlapping 17 by 17 patches.');
  const subject = marker(first, w, ax - x, ay - y);
  const control = marker(first, w, bx - x, by - y);
  return (rgb) => {
    const matches = [subject(rgb), control(rgb)];
    const [a, b] = matches.map((m) => m.offset_px);
    return { matches, relative_px: a && b ? a.map((v, i) => round(v - b[i])) : null };
  };
}
