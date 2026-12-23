import path from 'node:path';

// Secret shapes. Each pattern names the capture group that holds the secret itself, so a scrub
// keeps the header or parameter name and replaces only the value. Earlier patterns win where two
// matches overlap at the same position.

// "auth" but not "author": a rubric or a commit names its author, and the value is a model name.
const SENSITIVE_NAME = /(pass(word)?|secret|token|session|cookie|api[-_]?key|auth(?!or))/i;
// Names whose value is redacted at any length; SENSITIVE_NAME alone needs 12 characters, because
// it also matches words like "author" and "tokens". A bare "session" is not here: tools take a
// short public session label under that name (cua-driver's "session": "yoink"), so it is treated
// as a secret only when its value is long and random-looking.
const EXACT_NAMES = new Set([
  'password', 'passwd', 'pass', 'secret', 'client_secret', 'token', 'access_token', 'refresh_token',
  'id_token', 'api_key', 'apikey', 'api-key', 'x-api-key', 'cookie', 'set-cookie',
  'sessionid', 'session_id', 'sid', 'authorization', 'proxy-authorization', 'private_key',
]);
const QUERY_NAMES = [
  'token', 'access_token', 'id_token', 'refresh_token', 'key', 'api_key', 'apikey', 'sig',
  'signature', 'code', 'session', 'sid', 'password', 'secret',
];
const AUTH_HEADER = /^(?:proxy-)?authorization$/i;
const COOKIE_HEADER = /^(?:set-)?cookie$/i;
const X_HEADER = /^x-[a-z0-9-]*(?:api-?key|auth|token|csrf|xsrf|session|secret|signature)[a-z0-9-]*$/i;

const ALLOWED_EMAILS = new Set(['noreply@anthropic.com', 'git@github.com']);
const ALLOWED_EMAIL_DOMAIN = /(^|\.)example\.(com|org|net)$/i;

const HEADER_NAMES = String.raw`(?:proxy-)?authorization|(?:set-)?cookie|x-[a-z0-9-]*(?:api-?key|auth|token|csrf|xsrf|session|secret|signature)[a-z0-9-]*`;
const FIELD_NAME = String.raw`[A-Za-z0-9_.-]*(?:pass(?:word)?|secret|token|session|cookie|api[-_]?key|auth(?!or))[A-Za-z0-9_.-]*`;

const PATTERNS = [
  {
    kind: 'private-key',
    re: /-----BEGIN ((?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?)-----[\s\S]*?-----END \1-----/g,
    group: 0,
  },
  {
    // "Authorization: Bearer …", "-H 'Cookie: a=b'", "authorization": "…" in JSON.
    kind: 'header',
    re: new RegExp(String.raw`(?<![A-Za-z0-9_-])(${HEADER_NAMES})(["']?[ \t]*[:=][ \t]*["']?)([^\r\n"']+)`, 'gi'),
    group: 3,
    kindOf: (m) => (AUTH_HEADER.test(m[1]) ? 'authorization' : COOKIE_HEADER.test(m[1]) ? 'cookie' : 'auth-header'),
    accept: (v, m) => headerValueIsSecret(m[1], v.trim()),
  },
  { kind: 'jwt', re: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, group: 0 },
  {
    kind: 'bearer',
    re: /\bBearer[ \t]+((?=[A-Za-z0-9._~+\/-]*[0-9])[A-Za-z0-9._~+\/-]{12,}=*)/g,
    group: 1,
  },
  { kind: 'aws-access-key', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}(?![0-9A-Za-z])/g, group: 0 },
  { kind: 'github-token', re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_[A-Za-z0-9_]{22,255})/g, group: 0 },
  { kind: 'slack-token', re: /\bxox[A-Za-z]-[A-Za-z0-9-]{10,}/g, group: 0 },
  { kind: 'google-api-key', re: /\bAIza[0-9A-Za-z_-]{35}(?![0-9A-Za-z_-])/g, group: 0 },
  { kind: 'stripe-key', re: /\b(?:sk|rk|pk)_live_[0-9A-Za-z]{10,}/g, group: 0 },
  {
    kind: 'api-key',
    re: /(?<![A-Za-z0-9_-])sk-[A-Za-z0-9_-]{20,}/g,
    group: 0,
    kindOf: (m) => (m[0].startsWith('sk-ant-') ? 'anthropic-key' : 'openai-key'),
  },
  {
    kind: 'query',
    re: new RegExp(String.raw`[?&](${QUERY_NAMES.join('|')})=([^&#\s"'<>\x60]+)`, 'gi'),
    group: 2,
    kindOf: (m) => `query-${m[1].toLowerCase()}`,
    accept: (v) => v.length >= 4 && !isPlaceholder(v),
  },
  {
    // "password": "…" in JSON.
    kind: 'field',
    re: new RegExp(String.raw`"(${FIELD_NAME})"[ \t]*:[ \t]*"((?:[^"\\\r\n]|\\.)*)"`, 'gi'),
    group: 2,
    kindOf: (m) => `field-${m[1].toLowerCase()}`,
    accept: (v, m) => fieldValueIsSecret(m[1], v, true),
  },
  {
    // password=…, API_KEY: …, token = '…' in env files, YAML, configs and logs.
    kind: 'field',
    re: new RegExp(String.raw`(?<![A-Za-z0-9_.-])(${FIELD_NAME})[ \t]*[=:][ \t]*(["']?)([^\s"'&,;)\]}]+)\2`, 'gi'),
    group: 3,
    kindOf: (m) => `field-${m[1].toLowerCase()}`,
    accept: (v, m) => fieldValueIsSecret(m[1], v, false),
  },
  {
    kind: 'email',
    re: /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}(?![A-Za-z0-9-])/g,
    group: 0,
    accept: (v) => !emailAllowed(v),
  },
];

function isPlaceholder(v) {
  const s = v.trim();
  return (
    s.startsWith('[REDACTED') ||
    /^<[^>]*>$/.test(s) ||
    /^\$\{[^}]*\}$/.test(s) ||
    /^\$[A-Z_][A-Z0-9_]*$/.test(s) ||
    /^(x+|\*+|\.+|…+|-+)$/i.test(s) ||
    /^(null|none|undefined|true|false|changeme|redacted|placeholder|example|value|string)$/i.test(s)
  );
}

// In design work a "token" is a named value: a CSS custom property (--radius-panel) or a dotted
// or dashed role name (color.ground, ink-soft). Lower-case words with no digits are a name, never
// a credential, whatever the field is called.
function isDesignName(v) {
  return /^--[A-Za-z0-9_-]+$/.test(v) || /^[a-z]+(?:[.-][a-z]+)+$/.test(v);
}

// An unquoted value must look like a credential, not code: mixed letters and digits, or long
// and mixed-case. That keeps `token = computeToken()` and `auth: required` out.
function looksRandom(v) {
  if (/[()]/.test(v) || /^process\.env\./.test(v) || /^(https?:)?\/\//.test(v)) return false;
  if (/^[A-Za-z_$][A-Za-z0-9_$]*(\.[A-Za-z_$][A-Za-z0-9_$]*)+$/.test(v)) return false;
  const letters = /[A-Za-z]/.test(v);
  const digits = /[0-9]/.test(v);
  return (letters && digits) || (v.length >= 20 && /[A-Z]/.test(v) && /[a-z]/.test(v));
}

// A header value has to look like one, so code and prose that mention the header stay clean.
function headerValueIsSecret(name, v) {
  if (AUTH_HEADER.test(name)) {
    const m = v.match(/^(?:(Bearer|Basic|Token|Bot|Negotiate|AWS4-HMAC-SHA256)\s+)?(\S{8,})$/i);
    return !!m && !isPlaceholder(m[2]) && (!!m[1] || looksRandom(m[2]));
  }
  if (COOKIE_HEADER.test(name)) return /^[^\s=;]+=[^\s;]{8,}/.test(v) && !/=\[REDACTED/.test(v);
  return /^\S{8,}$/.test(v) && looksRandom(v);
}

function fieldValueIsSecret(name, value, quoted) {
  if (isPlaceholder(value) || isDesignName(value)) return false;
  const exact = EXACT_NAMES.has(name.toLowerCase());
  if (!exact && value.length < 12) return false;
  if (value.length < 4) return false;
  return exact && quoted ? true : looksRandom(value);
}

function emailAllowed(email) {
  const e = email.toLowerCase();
  if (ALLOWED_EMAILS.has(e)) return true;
  return ALLOWED_EMAIL_DOMAIN.test(e.slice(e.indexOf('@') + 1));
}

export function mask(secret) {
  const s = String(secret);
  return s.slice(0, Math.min(4, Math.floor(s.length / 2))) + '…';
}

// Every secret span in the text: [{start, end, kind, value}], sorted, non-overlapping.
export function findSecrets(text) {
  const src = String(text);
  const found = [];
  PATTERNS.forEach((p, order) => {
    p.re.lastIndex = 0;
    let m;
    while ((m = p.re.exec(src)) !== null) {
      if (m[0].length === 0) {
        p.re.lastIndex++;
        continue;
      }
      let value = m[p.group];
      if (value === undefined || value === '') continue;
      let start = m.index + (p.group === 0 ? 0 : m[0].indexOf(value, groupOffset(m, p.group)));
      if (p.kind === 'header') {
        const trimmed = value.replace(/[ \t]+$/, '');
        value = trimmed;
      }
      if (isPlaceholder(value) && p.kind !== 'private-key') continue;
      if (p.accept && !p.accept(value, m)) continue;
      found.push({ start, end: start + value.length, kind: p.kindOf ? p.kindOf(m) : p.kind, value, order });
    }
  });
  found.sort((a, b) => a.start - b.start || a.order - b.order || b.end - a.end);
  const out = [];
  let reach = -1;
  for (const f of found) {
    if (f.start < reach) continue;
    out.push({ start: f.start, end: f.end, kind: f.kind, value: f.value });
    reach = f.end;
  }
  return out;
}

// The offset of a capture group inside m[0]: groups before it are matched literally first.
function groupOffset(m, group) {
  let off = 0;
  for (let g = 1; g < group; g++) {
    if (m[g] !== undefined) {
      const at = m[0].indexOf(m[g], off);
      if (at >= 0) off = at + m[g].length;
    }
  }
  return off;
}

function lineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1);
  return starts;
}

export function lineAt(starts, index) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= index) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

export function scanText(text, file = null) {
  const src = String(text);
  const starts = lineStarts(src);
  return findSecrets(src).map((f) => ({ file, line: lineAt(starts, f.start), kind: f.kind, preview: mask(f.value) }));
}

export function scrubText(text) {
  const src = String(text);
  const spans = findSecrets(src);
  let out = '';
  let at = 0;
  for (const s of spans) {
    out += src.slice(at, s.start) + `[REDACTED:${s.kind}]`;
    at = s.end;
  }
  out += src.slice(at);
  return { text: out, count: spans.length };
}

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function shapeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return value.length ? [shapeOf(value[0])] : [];
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = shapeOf(v);
    return out;
  }
  return typeof value;
}

function nameIsSensitive(name, value) {
  const n = String(name).toLowerCase();
  if (typeof value !== 'string' || value === '' || isPlaceholder(value) || isDesignName(value)) return false;
  if (EXACT_NAMES.has(n) || AUTH_HEADER.test(n) || COOKIE_HEADER.test(n) || X_HEADER.test(n)) return true;
  // The same test the text scanner applies: a broad name needs a value that looks like a
  // credential, or scrubbing a promoted run would blank design tokens and file paths.
  return SENSITIVE_NAME.test(n) && value.length >= 12 && looksRandom(value);
}

function nameKind(name) {
  const n = String(name).toLowerCase();
  if (AUTH_HEADER.test(n)) return 'authorization';
  if (COOKIE_HEADER.test(n)) return 'cookie';
  if (X_HEADER.test(n)) return 'auth-header';
  return `field-${n}`;
}

// scrubJson(value, {shapes, onRedact}): a redacted deep copy. onRedact(kind, original) is called
// for each value removed, so `Y scrub` can report what a write would change.
export function scrubJson(value, opts = {}) {
  const report = typeof opts.onRedact === 'function' ? opts.onRedact : () => {};
  const shapes = !!opts.shapes;

  const str = (s) => {
    const spans = findSecrets(s);
    if (!spans.length) return s;
    for (const sp of spans) report(sp.kind, sp.value);
    return scrubText(s).text;
  };

  const walk = (v) => {
    if (typeof v === 'string') return str(v);
    if (Array.isArray(v)) return v.map(walk);
    if (!isMap(v)) return v;
    const out = {};
    for (const [k, child] of Object.entries(v)) {
      if (nameIsSensitive(k, child)) {
        report(nameKind(k), child);
        out[k] = `[REDACTED:${nameKind(k)}]`;
      } else {
        out[k] = walk(child);
      }
    }
    return out;
  };

  // HAR-style {name, value} pairs: headers, query strings, form params.
  const pairs = (list, isQuery) => {
    if (!Array.isArray(list)) return list;
    return list.map((p) => {
      if (!isMap(p)) return walk(p);
      const name = String(p.name ?? '');
      const sensitive = isQuery
        ? QUERY_NAMES.includes(name.toLowerCase()) || nameIsSensitive(name, p.value) || SENSITIVE_NAME.test(name)
        : nameIsSensitive(name, p.value) || SENSITIVE_NAME.test(name);
      const out = walk({ ...p, value: undefined });
      delete out.value;
      if (typeof p.value === 'string' && p.value !== '' && sensitive && !isPlaceholder(p.value)) {
        const kind = isQuery ? `query-${name.toLowerCase()}` : nameKind(name);
        report(kind, p.value);
        out.value = `[REDACTED:${kind}]`;
      } else {
        out.value = walk(p.value);
      }
      return out;
    });
  };

  const body = (text, mimeType, encoding) => {
    if (typeof text !== 'string' || text === '' || encoding === 'base64') return walk(text);
    let parsed;
    let isJson = false;
    if (/json/i.test(mimeType || '') || /^\s*[[{]/.test(text)) {
      try {
        parsed = JSON.parse(text);
        isJson = true;
      } catch {
        isJson = false;
      }
    }
    if (!isJson) return str(text);
    if (shapes) return JSON.stringify(shapeOf(parsed));
    return JSON.stringify(walk(parsed));
  };

  const message = (m) => {
    if (!isMap(m)) return walk(m);
    const out = {};
    for (const [k, v] of Object.entries(m)) {
      if (k === 'cookies') out.cookies = [];
      else if (k === 'headers') out.headers = pairs(v, false);
      else if (k === 'queryString') out.queryString = pairs(v, true);
      else if (k === 'postData' && isMap(v)) {
        const pd = { ...v };
        if ('params' in pd) pd.params = pairs(pd.params, true);
        for (const [pk, pv] of Object.entries(pd)) {
          if (pk === 'params') continue;
          pd[pk] = pk === 'text' ? body(pv, v.mimeType) : walk(pv);
        }
        out.postData = pd;
      } else if (k === 'content' && isMap(v)) {
        const c = {};
        for (const [ck, cv] of Object.entries(v)) c[ck] = ck === 'text' ? body(cv, v.mimeType, v.encoding) : walk(cv);
        out.content = c;
      } else out[k] = walk(v);
    }
    if (Array.isArray(m.cookies) && m.cookies.length) {
      for (const c of m.cookies) report('cookie', isMap(c) ? String(c.value ?? '') : String(c));
    }
    return out;
  };

  if (isMap(value) && isMap(value.log) && Array.isArray(value.log.entries)) {
    const log = {};
    for (const [k, v] of Object.entries(value.log)) {
      if (k !== 'entries') log[k] = walk(v);
    }
    log.entries = value.log.entries.map((e) => {
      if (!isMap(e)) return walk(e);
      const out = {};
      for (const [k, v] of Object.entries(e)) {
        out[k] = k === 'request' || k === 'response' ? message(v) : walk(v);
      }
      return out;
    });
    const top = {};
    for (const [k, v] of Object.entries(value)) top[k] = k === 'log' ? log : walk(v);
    return top;
  }
  return walk(value);
}

const FORBIDDEN_EXT = new Set(['.har', '.pem', '.p8', '.p12', '.pfx', '.key', '.keychain', '.keychain-db']);

// Why a file may never be committed, or null.
export function forbiddenReason(p) {
  const base = path.basename(String(p)).toLowerCase();
  const ext = path.extname(base);
  if (FORBIDDEN_EXT.has(ext)) return `${ext} file`;
  if (base === '.env' || (base.startsWith('.env.') && base !== '.env.example')) return 'env file';
  if (/^cookies.*\.json$/.test(base)) return 'cookie jar';
  if (/^storage-state.*\.json$/.test(base)) return 'browser storage state';
  if (base.includes('session-storage') || base.includes('local-storage')) return 'browser storage dump';
  return null;
}

export function isForbiddenFile(p) {
  return forbiddenReason(p) !== null;
}

export function isBinary(buffer) {
  const n = Math.min(buffer.length, 8192);
  for (let i = 0; i < n; i++) if (buffer[i] === 0) return true;
  return false;
}
