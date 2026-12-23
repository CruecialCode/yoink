// A native scaffold is a set of modules for an existing Rust host. It never
// runs a subprocess or follows a pointer outside the directory being linted.
function literal(value, indent = '') {
  if (value === null) return 'nil';
  if (typeof value === 'string') {
    return '"' + value.replace(/["\\\x00-\x1f\x7f]/g, (ch) =>
      ch === '"' || ch === '\\' ? '\\' + ch : '\\' + String(ch.charCodeAt(0)).padStart(3, '0')) + '"';
  }
  if (typeof value !== 'object') return String(value);
  const tab = indent + '  ';
  const pairs = Object.entries(value).map(([key, v]) => {
    const index = Array.isArray(value) ? String(Number(key) + 1) : literal(key);
    return tab + '[' + index + '] = ' + literal(v, tab) + ',';
  });
  return pairs.length ? '{\n' + pairs.join('\n') + '\n' + indent + '}' : '{}';
}

export function nativeTables(tokens, catalog) {
  const roles = Object.fromEntries(Object.entries(tokens).map(([group, table]) =>
    [group, Object.fromEntries(Object.entries(table || {}).map(([name, t]) =>
      [name, t && Object.hasOwn(t, 'value') ? t.value : t]))]));
  return {
    'tokens/roles.luau': '-- Evidence values retain their original units.\nreturn ' + literal(roles) + '\n',
    'copy/strings.luau': 'local strings = ' + literal(catalog) +
      '\nreturn function(key: string)\n  return assert(strings[key], "Missing copy for " .. key)\nend\n',
  };
}

// Keep byte offsets and quoted content intact when removing Luau comments.
// Match only conventional presentation fields. This is a preflight, not a
// substitute for a host compiler, component lint or native interaction proof.
export function lintLuau(raw, push) {
  const code = raw.replace(/--\[(=*)\[[\s\S]*?\]\1\]|--[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\x60(?:\\.|[^\x60\\])*\x60/g,
    (s) => s.startsWith('--') ? s.replace(/[^\n]/g, ' ') : s);
  const masked = code.replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\x60(?:\\.|[^\x60\\])*\x60/g, (s) => ' '.repeat(s.length));
  for (const m of masked.matchAll(/\b(?:color|background|fill|stroke|font_size|line_height|letter_spacing|radius|padding|gap)\s*=\s*(?![=])/g)) {
    const value = code.slice(m.index + m[0].trimEnd().length).trimStart();
    if (/^(?:["']#[\da-f]{3,8}["']|[1-9]\d*(?:\.\d+)?(?=\s*[,}\n]|$))/i.test(value)) {
      push('L1', m.index, 'literal presentation value for ' + m[0].split('=')[0].trim() + ', use a role token');
    }
  }
  for (const m of code.matchAll(/\b(?:label|text|placeholder|title|aria_label|tooltip)\s*=\s*(["'\x60])([^\n"'\x60]+)\1/gu)) {
    if (masked[m.index] !== ' ' && /\p{L}/u.test(m[2])) push('L2', m.index, 'display text belongs in the catalogue');
  }
  for (const m of masked.matchAll(/\b(?:(?:http|net|websocket)\s*[.:]\s*(?:get|post|request|connect)|fetch|WebSocket)\s*\(/gi)) {
    push('L6', m.index, 'network call outside the host adapter');
  }
  return code;
}
