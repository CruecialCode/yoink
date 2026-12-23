import { appendJsonl } from './fsx.mjs';
import { shapeOf } from './secrets.mjs';

export const MAX_SHAPE_BYTES = 2 * 1024 * 1024;
export const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

// Names stay, values go: ?page=2&q=x -> ?page=&q=. No fragment, no user info.
export function stripUrl(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return String(url).split(/[?#]/)[0];
  }
  if (!/^https?:|^wss?:/.test(u.protocol)) return `${u.protocol}${u.pathname.slice(0, 80)}`;
  const names = [...u.searchParams.keys()];
  const q = names.length ? `?${names.map((n) => `${encodeURIComponent(n)}=`).join('&')}` : (u.search === '?' ? '?' : '');
  return `${u.protocol}//${u.host}${u.pathname}${q}`;
}

export function originOf(url) {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) ? u.origin : null;
  } catch {
    return null;
  }
}

function headerNames(h) {
  return [...new Set(Object.keys(h || {}).map((k) => k.toLowerCase()))].sort();
}

function jsonShape(text) {
  if (typeof text !== 'string' || text.length > MAX_SHAPE_BYTES) return null;
  try {
    return shapeOf(JSON.parse(text));
  } catch {
    return null;
  }
}

// Logs every request the page makes to `file` as one summary line: never a header value, a query
// value or a body value. onWrite(request) is called for each non-read request (before it is sent
// when `intercept` is on, in which case its return value, true to block, decides).
export function attachNetLog(page, { file, scenario, side, viewport, onWrite, intercept = false }) {
  const reqs = new Map();
  const pending = new Set();
  let inflight = 0;
  let lastActivity = Date.now();
  const touch = () => { lastActivity = Date.now(); };

  const finish = (id, extra) => {
    const r = reqs.get(id);
    if (!r) return;
    reqs.delete(id);
    inflight = Math.max(0, inflight - 1);
    touch();
    const line = {
      ts: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      scenario, side, viewport,
      method: r.method, url: r.url, status: r.status ?? null, type: r.type ?? null, mime: r.mime ?? null,
      request_headers: r.requestHeaders, response_headers: r.responseHeaders ?? [],
      request_bytes: r.requestBytes, transfer_bytes: extra.transfer ?? null, body_bytes: r.bodyBytes || null,
      timing_ms: extra.end && r.start ? Math.round((extra.end - r.start) * 1000) : null,
      request_shape: r.requestShape ?? null, shape: null,
      ...(extra.error ? { error: extra.error } : {}),
    };
    const wantBody = extra.ok && (/json/i.test(r.mime || '') || r.type === 'XHR' || r.type === 'Fetch');
    const write = async () => {
      if (wantBody && (r.bodyBytes || 0) <= MAX_SHAPE_BYTES) {
        try {
          const b = await page.send('Network.getResponseBody', { requestId: id });
          const text = b.base64Encoded ? Buffer.from(b.body, 'base64').toString('utf8') : b.body;
          line.shape = jsonShape(text);
        } catch { /* body evicted or not available */ }
      }
      appendJsonl(file, line);
    };
    const p = write().finally(() => pending.delete(p));
    pending.add(p);
  };

  page.on('Network.requestWillBeSent', (p) => {
    touch();
    if (reqs.has(p.requestId) && p.redirectResponse) {
      const r = reqs.get(p.requestId);
      r.status = p.redirectResponse.status;
      r.mime = p.redirectResponse.mimeType;
      r.responseHeaders = headerNames(p.redirectResponse.headers);
      finish(p.requestId, { end: p.timestamp, transfer: p.redirectResponse.encodedDataLength ?? null, ok: false });
    }
    if (/^data:|^blob:/.test(p.request.url)) return;
    inflight++;
    const post = p.request.postData;
    reqs.set(p.requestId, {
      method: p.request.method,
      url: stripUrl(p.request.url),
      rawUrl: p.request.url,
      type: p.type,
      start: p.timestamp,
      requestHeaders: headerNames(p.request.headers),
      requestBytes: post ? Buffer.byteLength(post) : (p.request.hasPostData ? null : 0),
      requestShape: post ? jsonShape(post) : null,
      bodyBytes: 0,
    });
    if (!intercept && !READ_METHODS.has(p.request.method) && onWrite) {
      onWrite({ method: p.request.method, url: p.request.url, stripped: stripUrl(p.request.url) });
    }
  });
  page.on('Network.responseReceived', (p) => {
    touch();
    const r = reqs.get(p.requestId);
    if (!r) return;
    r.status = p.response.status;
    r.mime = p.response.mimeType;
    r.type = p.type || r.type;
    r.responseHeaders = headerNames(p.response.headers);
  });
  page.on('Network.dataReceived', (p) => {
    touch();
    const r = reqs.get(p.requestId);
    if (r) r.bodyBytes += p.dataLength || 0;
  });
  page.on('Network.loadingFinished', (p) => finish(p.requestId, { end: p.timestamp, transfer: p.encodedDataLength, ok: true }));
  page.on('Network.loadingFailed', (p) => finish(p.requestId, {
    end: p.timestamp, ok: false, error: p.blockedReason ? `blocked: ${p.blockedReason}` : (p.canceled ? 'canceled' : (p.errorText || 'failed')),
  }));

  return {
    inflight: () => inflight,
    quietFor: () => (inflight > 0 ? 0 : Date.now() - lastActivity),
    async flush() {
      // Requests still open at the end are logged as unfinished.
      for (const id of [...reqs.keys()]) finish(id, { ok: false, error: 'unfinished' });
      await Promise.all([...pending]);
    },
  };
}
