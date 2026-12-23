// button: the example component. Rest, hover, press, focus, disabled and busy, styled in
// button.css from token variables only. The label arrives already translated: callers pass t('key').
// evidence: @@EVIDENCE@@
export function button({ label, onPress, disabled = false, busy = false } = {}) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'button';
  el.textContent = label;
  el.disabled = disabled;
  if (busy) el.setAttribute('aria-busy', 'true');
  if (onPress) el.addEventListener('click', onPress);
  return el;
}
