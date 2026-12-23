// button: primary or secondary, an optional leading icon. The label arrives translated.
// evidence: screens/shots/home.action.desktop.png, ledger state-home-action-desktop
const SVG = 'http://www.w3.org/2000/svg';

function bell() {
  const svg = document.createElementNS(SVG, 'svg');
  for (const [k, v] of [['class', 'icon'], ['viewBox', '0 0 24 24'], ['width', '16'], ['height', '16'], ['fill', 'none'],
    ['stroke', 'currentColor'], ['stroke-width', '2'], ['aria-hidden', 'true']]) svg.setAttribute(k, v);
  const p = document.createElementNS(SVG, 'path');
  p.setAttribute('d', 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9');
  svg.append(p);
  return svg;
}

export function button({ label, variant = 'secondary', icon = false, id = null, onPress } = {}) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = `button button-${variant}`;
  if (id) el.id = id;
  if (icon) el.append(bell(), ' ');
  el.append(label);
  if (onPress) el.addEventListener('click', onPress);
  return el;
}
