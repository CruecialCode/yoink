// Lightweight JSX/JS tokenizer producing monochrome syntax token roles matching Prism's output.
// Preserves contiguous JSX text nodes (e.g., "Give me a toast", "Custom toast") and tags boolean JSX attributes.
// evidence: taste/measure/digest.json#type, taste/rules.md#rule-4

const KEYWORDS = new Set(['import', 'from', 'function', 'return', 'const', 'new', 'let', 'var']);
const BOOLEANS = new Set(['true', 'false']);

export function tokenizeCode(code) {
  const lines = code.split('\n');
  let jsxTextDepth = 0;

  return lines.map((line) => {
    const trimmed = line.trim();
    // Standalone JSX child text line (e.g. "        Give me a toast") inside an open element
    if (
      jsxTextDepth > 0 &&
      trimmed.length > 0 &&
      !trimmed.startsWith('<') &&
      !trimmed.startsWith('{') &&
      !trimmed.startsWith('//') &&
      !/[();={}]/.test(trimmed)
    ) {
      const leadLen = line.length - line.trimStart().length;
      const out = [];
      if (leadLen > 0) out.push({ kind: 'plain', text: line.slice(0, leadLen) });
      out.push({ kind: 'plain', text: line.slice(leadLen) });
      return out;
    }

    const tokens = tokenizeLine(line);
    // Track simple open/close JSX tags across lines for child text lines
    for (let idx = 0; idx < tokens.length; idx++) {
      const tok = tokens[idx];
      if (tok.kind === 'punctuation' && tok.text === '<') {
        const hasSelfClose = tokens.slice(idx + 1).some((t) => t.kind === 'punctuation' && t.text === '/>');
        const hasCloseSameLine = tokens.slice(idx + 1).some((t) => t.kind === 'punctuation' && t.text === '</');
        if (!hasSelfClose && !hasCloseSameLine) jsxTextDepth += 1;
      } else if (tok.kind === 'punctuation' && tok.text === '</') {
        jsxTextDepth = Math.max(0, jsxTextDepth - 1);
      }
    }
    return tokens;
  });
}

function tokenizeLine(line) {
  const tokens = [];
  let i = 0;
  let inOpeningTag = false;
  let braceDepthInTag = 0;

  while (i < line.length) {
    // Comments
    if (line.startsWith('//', i)) {
      tokens.push({ kind: 'comment', text: line.slice(i) });
      break;
    }

    // Single-quoted strings
    if (line[i] === "'") {
      let j = i + 1;
      while (j < line.length && line[j] !== "'") {
        if (line[j] === '\\') j++;
        j++;
      }
      j = Math.min(j + 1, line.length);
      tokens.push({ kind: 'string', text: line.slice(i, j) });
      i = j;
      continue;
    }

    // Template literals (split backticks, ${...}, and inner text cleanly)
    if (line[i] === '`') {
      tokens.push({ kind: 'string', text: '`' });
      i++;
      let buf = '';
      while (i < line.length && line[i] !== '`') {
        if (line.startsWith('${', i)) {
          if (buf) {
            tokens.push({ kind: 'string', text: buf });
            buf = '';
          }
          tokens.push({ kind: 'punctuation', text: '${' });
          i += 2;
          const end = line.indexOf('}', i);
          const expr = end === -1 ? line.slice(i) : line.slice(i, end);
          tokens.push(...tokenizeLine(expr));
          if (end !== -1) {
            tokens.push({ kind: 'punctuation', text: '}' });
            i = end + 1;
          } else {
            i = line.length;
          }
          continue;
        }
        buf += line[i++];
      }
      if (buf) tokens.push({ kind: 'string', text: buf });
      if (i < line.length && line[i] === '`') {
        tokens.push({ kind: 'string', text: '`' });
        i++;
      }
      continue;
    }

    // Double-quoted JSX attr values
    if (line[i] === '"') {
      tokens.push({ kind: 'punctuation', text: '"' });
      i++;
      let j = i;
      while (j < line.length && line[j] !== '"') j++;
      if (j > i) tokens.push({ kind: 'attr-value', text: line.slice(i, j) });
      if (j < line.length) {
        tokens.push({ kind: 'punctuation', text: '"' });
        i = j + 1;
      } else {
        i = j;
      }
      continue;
    }

    // Multi-char JSX/JS operators & punctuation
    if (line.startsWith('</', i)) {
      tokens.push({ kind: 'punctuation', text: '</' });
      inOpeningTag = false;
      i += 2;
      continue;
    }
    if (line.startsWith('/>', i)) {
      tokens.push({ kind: 'punctuation', text: '/>' });
      inOpeningTag = false;
      braceDepthInTag = 0;
      i += 2;
      continue;
    }
    if (line.startsWith('=>', i)) {
      tokens.push({ kind: 'operator', text: '=>' });
      i += 2;
      continue;
    }

    // Opening `<Tag` vs closing `>`
    if (line[i] === '<' && /[A-Za-z]/.test(line[i + 1] || '')) {
      tokens.push({ kind: 'punctuation', text: '<' });
      inOpeningTag = true;
      braceDepthInTag = 0;
      i++;
      continue;
    }

    if (line[i] === '>') {
      tokens.push({ kind: 'punctuation', text: '>' });
      const wasInOpeningTag = inOpeningTag;
      inOpeningTag = false;
      braceDepthInTag = 0;
      i++;
      // Inline JSX text between `>` and `</` (e.g., <h1>Custom toast</h1>, <div>A custom toast...</div>)
      if (wasInOpeningTag && i < line.length) {
        const nextClose = line.indexOf('</', i);
        if (nextClose > i) {
          const textBetween = line.slice(i, nextClose);
          if (!textBetween.includes('<') && !textBetween.includes('{')) {
            tokens.push({ kind: 'plain', text: textBetween });
            i = nextClose;
          }
        }
      }
      continue;
    }

    // Single-char punctuation
    if ('{}().,:;='.includes(line[i])) {
      if (inOpeningTag && line[i] === '{') braceDepthInTag += 1;
      if (inOpeningTag && line[i] === '}') braceDepthInTag = Math.max(0, braceDepthInTag - 1);
      tokens.push({ kind: 'punctuation', text: line[i] });
      i++;
      continue;
    }

    // Whitespace
    if (/\s/.test(line[i])) {
      let j = i;
      while (j < line.length && /\s/.test(line[j])) j++;
      tokens.push({ kind: 'plain', text: line.slice(i, j) });
      i = j;
      continue;
    }

    // Numbers
    if (/[0-9]/.test(line[i])) {
      let j = i;
      while (j < line.length && /[0-9]/.test(line[j])) j++;
      tokens.push({ kind: 'plain', text: line.slice(i, j) });
      i = j;
      continue;
    }

    // Identifiers / words
    if (/[A-Za-z_$]/.test(line[i])) {
      let j = i;
      while (j < line.length && /[A-Za-z0-9_$-]/.test(line[j])) j++;
      const word = line.slice(i, j);
      const prev = tokens[tokens.length - 1];
      const nextChar = line[j];
      let kind = 'plain';
      if (prev && (prev.text === '<' || prev.text === '</')) kind = 'tag';
      else if (inOpeningTag && braceDepthInTag === 0) kind = 'attr-name';
      else if (KEYWORDS.has(word)) kind = 'keyword';
      else if (BOOLEANS.has(word)) kind = 'boolean';
      else if (nextChar === '=') kind = 'attr-name';
      else if (nextChar === '(') kind = 'function';
      else if (/^[A-Z]/.test(word)) kind = 'class-name';
      tokens.push({ kind, text: word });
      i = j;
      continue;
    }

    tokens.push({ kind: 'plain', text: line[i] });
    i++;
  }

  return tokens;
}
