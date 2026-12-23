// Follow a rigid, high-contrast detail in a fixed shot. Keep the appearance
// from frame zero, so a bad match cannot teach the tracker a new subject.
export function tracker(image, seed) {
  const { width, height, data } = image;
  let x = Math.round(seed.x),
    y = Math.round(seed.y),
    vx = 0,
    vy = 0;
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= width || y < 0 || y >= height) {
    throw new Error('Choose a point inside the image.');
  }
  const reference = [];
  let span = 0,
    radius = 0;
  for (const step of [1, 2, 3, 5, 7]) {
    const r = 6 * step;
    if (x < r || x >= width - r || y < r || y >= height - r) break;
    reference.length = 0;
    let min = 255,
      max = 0;
    for (let j = -r; j <= r; j += step)
      for (let i = -r; i <= r; i += step) {
        const k = 4 * (width * (y + j) + x + i);
        const value = 0.29 * data[k] + 0.52 * data[k + 1] + 0.19 * data[k + 2];
        reference.push([4 * (j * width + i), value]);
        min = Math.min(min, value);
        max = Math.max(max, value);
      }
    span = max - min;
    radius = r;
    let horizontal = 0,
      vertical = 0;
    for (let i = 0; i < reference.length; i++) {
      if (i % 13) horizontal += Math.abs(reference[i - 1][1] - reference[i][1]);
      if (i >= 13) vertical += Math.abs(reference[i - 13][1] - reference[i][1]);
    }
    if (span >= 50 && Math.min(horizontal, vertical) > 2.5 * span) break;
  }
  if (span < 35) throw new Error('Choose a distinct corner or detail with both light and dark pixels.');
  // Inspect contrasting samples first for early termination of poor matches.
  const center = reference[Math.floor(reference.length / 2)][1];
  reference.sort((a, b) => Math.abs(b[1] - center) - Math.abs(a[1] - center));
  const reach = Math.ceil(Math.max(width, height) * 0.2);
  return (frame) => {
    if (frame.width !== width || frame.height !== height) throw new Error('The frame size changed.');
    const p = frame.data;
    const mx = x + vx,
      my = y + vy;
    let ox = x,
      oy = y,
      best = Infinity;
    function search(cx, cy, distance, stride) {
      const left = Math.max(radius, cx - distance),
        top = Math.max(radius, cy - distance);
      const right = Math.min(width - radius - 1, cx + distance),
        bottom = Math.min(height - radius - 1, cy + distance);
      for (let j = top; j <= bottom; j += stride)
        for (let i = left; i <= right; i += stride) {
          const base = 4 * (j * width + i);
          let error = 0.075 * ((i - mx) ** 2 + (j - my) ** 2);
          for (let a = 0; a < reference.length && error < best; a++) {
            const k = base + reference[a][0];
            error += (0.29 * p[k] + 0.52 * p[k + 1] + 0.19 * p[k + 2] - reference[a][1]) ** 2;
          }
          if (error < best) {
            best = error;
            ox = i;
            oy = j;
          }
        }
    }
    search(mx, my, 2, 1);
    search(x, y, reach, 3);
    search(ox, oy, 4, 1);
    if (Math.sqrt(best / reference.length) > 0.26 * span)
      throw new Error('Lost the detail. Choose a more stable corner or a shorter clip.');
    vx = ox - x;
    vy = oy - y;
    x = ox;
    y = oy;
    return { x, y };
  };
}

export function movement(points) {
  if (points.length < 9) throw new Error('The clip needs at least nine frames.');
  const spread = (key) => {
    const series = points.map((p) => p[key]);
    return Math.max(...series) - Math.min(...series);
  };
  const axis = spread('x') >= spread('y') ? 'x' : 'y';
  if (spread(axis) < 8) throw new Error('No clear movement. Select a moving feature.');
  if (spread(axis === 'x' ? 'y' : 'x') > spread(axis) * 0.22)
    throw new Error('Choose a mostly horizontal or vertical move.');
  const first = points.findIndex((p) => Math.abs(p[axis] - points[0][axis]) >= 1);
  const samples = points.slice(first - 1).map((p) => ({ ms: p.ms, x: p[axis] }));
  const last = samples
    .slice(-4)
    .map((p) => p.x)
    .sort((a, b) => a - b);
  if (last[3] - last[0] > Math.max(3, 0.045 * spread(axis)))
    throw new Error('End the clip after the motion settles.');
  return { samples, target: (last[1] + last[2]) / 2, axis };
}
