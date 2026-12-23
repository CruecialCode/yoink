// Button: the example component. Rest, hover, press, focus, disabled and busy, styled in
// button.css from token variables only. The label arrives already translated: callers pass t('key').
// evidence: @@EVIDENCE@@
import './button.css';

export function Button({ label, onPress, disabled = false, busy = false }) {
  return (
    <button type="button" className="button" onClick={onPress} disabled={disabled} aria-busy={busy || undefined}>
      {label}
    </button>
  );
}
