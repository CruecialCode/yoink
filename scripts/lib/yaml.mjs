import { YoinkError } from './errors.mjs';

// The YAML subset in references/formats.md: nested maps by indentation, block lists of scalars
// and of maps, inline lists of scalars, comments, plain and quoted scalars. Anything else is an
// error with its line number rather than a guess.

function fail(lineNo, message) {
  throw new YoinkError(`yaml line ${lineNo}: ${message}`, 2);
}

function stripComment(raw, lineNo) {
  let quote = null;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (quote === '"') {
      if (c === '\\') i++;
      else if (c === '"') quote = null;
    } else if (quote === "'") {
      if (c === "'") {
        if (raw[i + 1] === "'") i++;
        else quote = null;
      }
    } else if (c === '"' || c === "'") {
      // A quote only opens a quoted scalar at the start of a value, not inside a plain word.
      const before = raw.slice(0, i).trimEnd();
      if (before === '' || /[:\-\[,]$/.test(before)) quote = c;
    } else if (c === '#' && (i === 0 || /\s/.test(raw[i - 1]))) {
      return raw.slice(0, i).trimEnd();
    }
  }
  if (quote) fail(lineNo, `unterminated ${quote === '"' ? 'double' : 'single'} quote`);
  return raw.trimEnd();
}

function tokenize(text) {
  const lines = [];
  const src = text.replace(/^﻿/, '').split(/\r?\n/);
  for (let i = 0; i < src.length; i++) {
    const lineNo = i + 1;
    const raw = src[i];
    const lead = raw.match(/^[ \t]*/)[0];
    if (lead.includes('\t') && raw.trim() !== '') fail(lineNo, 'tabs are not allowed in indentation');
    const content = stripComment(raw.slice(lead.length), lineNo);
    if (content === '') continue;
    if (content === '---' || content === '...') {
      if (lines.length === 0 && content === '---') continue;
      fail(lineNo, 'multiple documents are not supported');
    }
    lines.push({ indent: lead.length, content, lineNo });
  }
  return lines;
}

const KEY_RE = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s"'#\-\[\]{},][^:]*?|-[^\s:][^:]*?)\s*:(?:\s+(.*))?$/;

function isListItem(content) {
  return content === '-' || content.startsWith('- ');
}

function parseKey(raw, lineNo) {
  if (raw.startsWith('"') || raw.startsWith("'")) return parseScalar(raw, lineNo);
  return raw.trim();
}

function splitInline(inner, lineNo) {
  const parts = [];
  let cur = '';
  let quote = null;
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i];
    if (quote === '"') {
      cur += c;
      if (c === '\\') cur += inner[++i] ?? '';
      else if (c === '"') quote = null;
    } else if (quote === "'") {
      cur += c;
      if (c === "'") {
        if (inner[i + 1] === "'") cur += inner[++i];
        else quote = null;
      }
    } else if ((c === '"' || c === "'") && cur.trim() === '') {
      quote = c;
      cur += c;
    } else if (c === ',') {
      parts.push(cur);
      cur = '';
    } else if (c === '[' || c === ']' || c === '{' || c === '}') {
      fail(lineNo, 'nested inline collections are not supported');
    } else {
      cur += c;
    }
  }
  if (quote) fail(lineNo, 'unterminated quote in inline list');
  parts.push(cur);
  const trimmed = parts.map((p) => p.trim());
  if (trimmed.length && trimmed[trimmed.length - 1] === '') trimmed.pop();
  if (trimmed.some((p) => p === '')) fail(lineNo, 'empty entry in inline list');
  return trimmed;
}

function unescapeDouble(body, lineNo) {
  const map = { n: '\n', t: '\t', r: '\r', '"': '"', '\\': '\\', '/': '/', '0': '\0', b: '\b', f: '\f' };
  let out = '';
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c !== '\\') {
      out += c;
      continue;
    }
    const e = body[++i];
    if (e === 'u') {
      const hex = body.slice(i + 1, i + 5);
      if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail(lineNo, 'bad \\u escape');
      out += String.fromCharCode(parseInt(hex, 16));
      i += 4;
    } else if (e in map) {
      out += map[e];
    } else {
      fail(lineNo, `unknown escape \\${e}`);
    }
  }
  return out;
}

export function parseScalar(text, lineNo = 0) {
  const s = text.trim();
  if (s.startsWith('"')) {
    const m = s.match(/^"((?:[^"\\]|\\.)*)"$/);
    if (!m) fail(lineNo, `bad double-quoted scalar: ${s}`);
    return unescapeDouble(m[1], lineNo);
  }
  if (s.startsWith("'")) {
    const m = s.match(/^'((?:[^']|'')*)'$/);
    if (!m) fail(lineNo, `bad single-quoted scalar: ${s}`);
    return m[1].replace(/''/g, "'");
  }
  if (s.startsWith('[')) {
    if (!s.endsWith(']')) fail(lineNo, `unterminated inline list: ${s}`);
    const inner = s.slice(1, -1);
    if (inner.trim() === '') return [];
    return splitInline(inner, lineNo).map((p) => parseScalar(p, lineNo));
  }
  if (s.startsWith('{')) {
    if (s.replace(/\s/g, '') === '{}') return {};
    fail(lineNo, 'inline maps are not supported (only {})');
  }
  if (s === '|' || s === '>' || /^[|>][+-]?\d*$/.test(s)) fail(lineNo, 'multi-line strings are not supported');
  if (s.startsWith('&') || s.startsWith('*')) fail(lineNo, 'anchors and aliases are not supported');
  if (s.startsWith('!')) fail(lineNo, 'tags are not supported');
  if (s === '' || s === 'null' || s === '~' || s === 'Null' || s === 'NULL') return null;
  if (s === 'true' || s === 'True' || s === 'TRUE') return true;
  if (s === 'false' || s === 'False' || s === 'FALSE') return false;
  if (/^[-+]?\d+$/.test(s)) return parseInt(s, 10);
  if (/^[-+]?(\d+\.\d*|\.\d+|\d+)([eE][-+]?\d+)?$/.test(s)) return parseFloat(s);
  return s;
}

export function parseYaml(text) {
  const lines = tokenize(String(text));
  if (lines.length === 0) return {};
  let pos = 0;

  function parseBlock(indent) {
    return isListItem(lines[pos].content) ? parseList(indent) : parseMap(indent);
  }

  // A key with no value: an indented block, a list at the same indent, or null.
  function parseNested(parentIndent, parentLine) {
    const next = lines[pos];
    if (!next) return null;
    if (next.indent > parentIndent) return parseBlock(next.indent);
    if (next.indent === parentIndent && isListItem(next.content) && parentLine.isMapKey) {
      return parseList(parentIndent);
    }
    return null;
  }

  function parseMap(indent) {
    const out = {};
    while (pos < lines.length) {
      const line = lines[pos];
      if (line.indent < indent) break;
      if (line.indent > indent) fail(line.lineNo, 'unexpected indentation');
      if (isListItem(line.content)) {
        fail(line.lineNo, 'a list item where a key was expected');
      }
      const m = line.content.match(KEY_RE);
      if (!m) fail(line.lineNo, `expected "key: value", got: ${line.content}`);
      const key = String(parseKey(m[1], line.lineNo));
      if (Object.prototype.hasOwnProperty.call(out, key)) fail(line.lineNo, `duplicate key "${key}"`);
      pos++;
      const rest = m[2] === undefined ? '' : m[2].trim();
      if (rest === '') {
        out[key] = parseNested(indent, { isMapKey: true });
      } else {
        out[key] = parseScalar(rest, line.lineNo);
      }
    }
    return out;
  }

  function parseList(indent) {
    const out = [];
    while (pos < lines.length) {
      const line = lines[pos];
      if (line.indent < indent) break;
      if (line.indent > indent) fail(line.lineNo, 'unexpected indentation');
      if (!isListItem(line.content)) break;
      const after = line.content.slice(1);
      const itemText = after.trimStart();
      if (itemText === '') {
        pos++;
        const next = lines[pos];
        out.push(next && next.indent > indent ? parseBlock(next.indent) : null);
        continue;
      }
      const itemIndent = indent + 1 + (after.length - itemText.length);
      if (isListItem(itemText)) fail(line.lineNo, 'nested inline list items are not supported');
      if (KEY_RE.test(itemText)) {
        // "- id: x" opens a map whose sibling keys sit at the column after "- ".
        lines[pos] = { indent: itemIndent, content: itemText, lineNo: line.lineNo };
        out.push(parseMap(itemIndent));
      } else {
        pos++;
        out.push(parseScalar(itemText, line.lineNo));
      }
    }
    return out;
  }

  const rootIndent = lines[0].indent;
  const value = parseBlock(rootIndent);
  if (pos < lines.length) {
    const line = lines[pos];
    fail(line.lineNo, line.indent < rootIndent ? 'indentation below the top level' : 'unexpected indentation');
  }
  return value;
}

// A scalar as it should appear in target.yaml: plain when it reads back as the same string,
// else double-quoted (JSON escapes are a subset of YAML's).
export function formatScalar(value) {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean' || typeof value === 'number') return String(value);
  const s = String(value);
  const plain =
    s !== '' &&
    s === s.trim() &&
    !/^[-?:,\[\]{}#&*!|>'"%@`~]/.test(s) &&
    !/:(\s|$)|\s#|[\n\r\t]/.test(s);
  if (plain) {
    try {
      if (parseScalar(s) === s) return s;
    } catch {}
  }
  return JSON.stringify(s);
}
