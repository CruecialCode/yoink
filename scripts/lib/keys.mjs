import { YoinkError } from './errors.mjs';

// Key definitions for Input.dispatchKeyEvent: key, code and windowsVirtualKeyCode as a US keyboard
// sends them. `text` makes Chrome insert or activate (Enter must carry "\r" to submit a form).
const NAMED = {
  enter: { key: 'Enter', code: 'Enter', keyCode: 13, text: '\r' },
  return: { key: 'Enter', code: 'Enter', keyCode: 13, text: '\r' },
  escape: { key: 'Escape', code: 'Escape', keyCode: 27 },
  esc: { key: 'Escape', code: 'Escape', keyCode: 27 },
  tab: { key: 'Tab', code: 'Tab', keyCode: 9 },
  space: { key: ' ', code: 'Space', keyCode: 32, text: ' ' },
  ' ': { key: ' ', code: 'Space', keyCode: 32, text: ' ' },
  backspace: { key: 'Backspace', code: 'Backspace', keyCode: 8 },
  delete: { key: 'Delete', code: 'Delete', keyCode: 46 },
  arrowleft: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
  arrowup: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
  arrowright: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
  arrowdown: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
  home: { key: 'Home', code: 'Home', keyCode: 36 },
  end: { key: 'End', code: 'End', keyCode: 35 },
  pageup: { key: 'PageUp', code: 'PageUp', keyCode: 33 },
  pagedown: { key: 'PageDown', code: 'PageDown', keyCode: 34 },
};
for (let i = 1; i <= 12; i++) NAMED[`f${i}`] = { key: `F${i}`, code: `F${i}`, keyCode: 111 + i };

export const MODIFIERS = {
  alt: { key: 'Alt', code: 'AltLeft', keyCode: 18, bit: 1 },
  option: { key: 'Alt', code: 'AltLeft', keyCode: 18, bit: 1 },
  control: { key: 'Control', code: 'ControlLeft', keyCode: 17, bit: 2 },
  ctrl: { key: 'Control', code: 'ControlLeft', keyCode: 17, bit: 2 },
  meta: { key: 'Meta', code: 'MetaLeft', keyCode: 91, bit: 4 },
  cmd: { key: 'Meta', code: 'MetaLeft', keyCode: 91, bit: 4 },
  command: { key: 'Meta', code: 'MetaLeft', keyCode: 91, bit: 4 },
  shift: { key: 'Shift', code: 'ShiftLeft', keyCode: 16, bit: 8 },
};

const PUNCT = {
  '-': ['Minus', 189, '_'], '=': ['Equal', 187, '+'], '[': ['BracketLeft', 219, '{'], ']': ['BracketRight', 221, '}'],
  '\\': ['Backslash', 220, '|'], ';': ['Semicolon', 186, ':'], "'": ['Quote', 222, '"'], ',': ['Comma', 188, '<'],
  '.': ['Period', 190, '>'], '/': ['Slash', 191, '?'], '`': ['Backquote', 192, '~'],
};
const SHIFTED_DIGITS = ')!@#$%^&*(';

function mainKey(name, shift) {
  const lower = name.toLowerCase();
  if (NAMED[lower]) return { ...NAMED[lower] };
  if (name.length === 1) {
    if (/[a-z]/i.test(name)) {
      const up = name.toUpperCase();
      // "Meta+K" names the K key: the capital is not a Shift.
      const key = shift ? up : name.toLowerCase();
      return { key, code: `Key${up}`, keyCode: up.charCodeAt(0), text: key };
    }
    if (/[0-9]/.test(name)) {
      const key = shift ? SHIFTED_DIGITS[Number(name)] : name;
      return { key, code: `Digit${name}`, keyCode: 48 + Number(name), text: key };
    }
    if (PUNCT[name]) {
      const [code, keyCode, shifted] = PUNCT[name];
      const key = shift ? shifted : name;
      return { key, code, keyCode, text: key };
    }
    return { key: name, code: '', keyCode: 0, text: name };
  }
  throw new YoinkError(`unknown key "${name}"`);
}

// "Meta+K", "Shift+Tab", "Control+Alt+Delete", "Escape". A literal "+" is written "Plus".
export function parseChord(chord) {
  const parts = String(chord).split('+').map((p) => p.trim());
  if (parts.some((p) => p === '')) throw new YoinkError(`bad key chord "${chord}"`);
  const last = parts.pop();
  const mods = parts.map((p) => {
    const m = MODIFIERS[p.toLowerCase()];
    if (!m) throw new YoinkError(`"${p}" in "${chord}" is not a modifier (Meta, Control, Alt, Shift)`);
    return m;
  });
  const lastMod = MODIFIERS[last.toLowerCase()];
  const modifiers = mods.reduce((b, m) => b | m.bit, 0);
  if (lastMod) return { mods, key: { ...lastMod, text: undefined }, modifiers, chord };
  const key = mainKey(last === 'Plus' ? '+' : last, (modifiers & 8) !== 0);
  // A chord with Control or Meta is a command, not text.
  if (modifiers & 6) delete key.text;
  return { mods, key, modifiers, chord };
}

export async function pressChord(page, chord) {
  const { mods, key, modifiers } = parseChord(chord);
  let held = 0;
  const ev = (type, k, mod, extra = {}) => page.send('Input.dispatchKeyEvent', {
    type, key: k.key, code: k.code, windowsVirtualKeyCode: k.keyCode, nativeVirtualKeyCode: k.keyCode,
    modifiers: mod, ...extra,
  });
  for (const m of mods) {
    held |= m.bit;
    await ev('rawKeyDown', m, held);
  }
  if (key.text !== undefined) await ev('keyDown', key, modifiers, { text: key.text, unmodifiedText: key.text });
  else await ev('rawKeyDown', key, modifiers);
  await ev('keyUp', key, modifiers);
  for (const m of [...mods].reverse()) {
    held &= ~m.bit;
    await ev('keyUp', m, held);
  }
}
