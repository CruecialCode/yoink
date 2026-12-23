import { hitKey, wireSurface } from '../notes/keys.mjs';
import { model } from '../notes/model.mjs';

// Track the plane of the key tops back from the real instrument through
// the camera move. One perspective transform per six frames, starting at 300.
// prettier-ignore
const track=[
  [0.53984, -1.67566, 0.68019, 0.71504, 0.06426, -0.31859, -0.73872, -0.46833],
  [0.53744, -1.66974, 0.67943, 0.71211, 0.06356, -0.31591, -0.73899, -0.46617],
  [0.59129, -1.64654, 0.64883, 0.75688, 0.12175, -0.35448, -0.71062, -0.45818],
  [0.75936, -1.56699, 0.55039, 0.87712, 0.31747, -0.47316, -0.62209, -0.43714],
  [0.95289, -1.42151, 0.41472, 0.94301, 0.55247, -0.56941, -0.51501, -0.4133],
  [1.06092, -1.14127, 0.27117, 0.85005, 0.80789, -0.58208, -0.45046, -0.32516],
  [1.13819, -0.92876, 0.16944, 0.73964, 0.95862, -0.54863, -0.36552, -0.288],
  [1.19107, -0.70386, 0.08099, 0.5887, 1.07743, -0.4763, -0.28227, -0.22494],
  [1.20476, -0.54044, 0.02912, 0.45589, 1.12391, -0.39544, -0.21729, -0.18697],
  [1.19349, -0.38552, -0.00756, 0.31864, 1.14077, -0.30275, -0.16181, -0.14398],
  [1.17085, -0.28102, -0.02447, 0.22089, 1.13177, -0.22885, -0.12257, -0.11636],
  [1.1425, -0.18875, -0.03373, 0.13601, 1.11464, -0.16025, -0.08813, -0.08521],
  [1.11984, -0.12938, -0.03534, 0.08623, 1.0983, -0.11465, -0.06299, -0.06001],
  [1.09246, -0.08243, -0.03127, 0.05114, 1.07497, -0.07651, -0.04159, -0.03974],
  [1.06963, -0.05272, -0.0258, 0.0313, 1.0542, -0.0508, -0.02813, -0.02622],
  [1.0461, -0.02758, -0.01904, 0.01486, 1.03239, -0.02764, -0.017, -0.01422],
  [1.02992, -0.01293, -0.01327, 0.00525, 1.01663, -0.0125, -0.00913, -0.00677],
  [1.01615, -0.00433, -0.00754, 0.00046, 1.0051, -0.00289, -0.00327, -0.00223],
  [1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0]
];

export function onGlass(shot, strike) {
  const surface = document.createElement('div');
  surface.className = 'reflections';
  surface.setAttribute('aria-hidden', 'true');
  shot.append(surface);
  const glows = model.keys.map(({ face }) => {
    const lamp = document.createElement('i');
    lamp.style.clipPath = 'polygon(' + face.map(([x, y]) => x * 100 + '% ' + y * 100 + '%').join(',') + ')';
    surface.append(lamp);
    return lamp;
  });
  let inverse;
  wireSurface(shot, {
    hit(x, y) {
      if (!inverse) return -1;
      const p = inverse.transformPoint({ x, y });
      return p.w > 0 ? hitKey(p.x / p.w, p.y / p.w) : -1;
    },
    strike(index) {
      strike(index);
      const lamp = glows[index];
      lamp.getAnimations().forEach((a) => a.cancel());
      lamp.animate([{ opacity: 0.88 }, { opacity: 0.33, offset: 0.26 }, { opacity: 0 }], 530);
    }
  });
  return (n) => {
    const active = n >= 300 && n < 408;
    shot.classList.toggle('playable', active);
    if (!active) {
      inverse = null;
      return;
    }
    const step = (n - 300) / 6,
      i = Math.floor(step),
      t = step - i;
    const [a, b, c, d, e, f, g, h] = track[i].map((start, k) => start * (1 - t) + track[i + 1][k] * t);
    const camera = new DOMMatrix([a, d, 0, g, b, e, 0, h, 0, 0, 1, 0, c, f, 0, 1]);
    inverse = camera.inverse();
    const { offsetWidth: w, offsetHeight: y } = shot;
    if (w && y)
      surface.style.transform = new DOMMatrix()
        .scale(w, y)
        .multiply(camera)
        .scale(1 / w, 1 / y)
        .toString();
  };
}
