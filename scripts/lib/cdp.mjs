import net from 'node:net';
import http from 'node:http';
import crypto from 'node:crypto';
import { YoinkError } from './errors.mjs';
import { Connection } from '../../skills/yoink-ui/scripts/lib/cdp.mjs';
export * from '../../skills/yoink-ui/scripts/lib/cdp.mjs';

// ---------------------------------------------------------------------------------------------
// WebSocket client (RFC 6455) on net, for --attach. Client frames are masked; server frames may
// be fragmented, use 16- or 64-bit lengths, and interleave pings.

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

export function encodeFrame(opcode, payload, { mask = true, fin = true } = {}) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload ?? ''), 'utf8');
  const len = data.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  header[0] = (fin ? 0x80 : 0) | (opcode & 0x0f);
  if (!mask) return Buffer.concat([header, data]);
  header[1] |= 0x80;
  const key = crypto.randomBytes(4);
  const body = Buffer.alloc(len);
  for (let i = 0; i < len; i++) body[i] = data[i] ^ key[i & 3];
  return Buffer.concat([header, key, body]);
}

// push(bytes) -> [{opcode, data}] complete messages and control frames, in order.
export class FrameParser {
  constructor() {
    this.buf = Buffer.alloc(0);
    this.fragments = null;
    this.fragOpcode = 0;
  }

  push(chunk) {
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : Buffer.from(chunk);
    const out = [];
    for (;;) {
      if (this.buf.length < 2) break;
      const b0 = this.buf[0];
      const b1 = this.buf[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let off = 2;
      if (len === 126) {
        if (this.buf.length < 4) break;
        len = this.buf.readUInt16BE(2);
        off = 4;
      } else if (len === 127) {
        if (this.buf.length < 10) break;
        const big = this.buf.readBigUInt64BE(2);
        if (big > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('WebSocket frame too large');
        len = Number(big);
        off = 10;
      }
      const keyLen = masked ? 4 : 0;
      if (this.buf.length < off + keyLen + len) break;
      let data = this.buf.subarray(off + keyLen, off + keyLen + len);
      if (masked) {
        const key = this.buf.subarray(off, off + 4);
        const un = Buffer.alloc(len);
        for (let i = 0; i < len; i++) un[i] = data[i] ^ key[i & 3];
        data = un;
      } else {
        data = Buffer.from(data);
      }
      this.buf = this.buf.subarray(off + keyLen + len);

      if (opcode >= 0x8) {
        out.push({ opcode, data });
        continue;
      }
      if (opcode === 0) {
        if (!this.fragments) throw new Error('WebSocket continuation without a start frame');
        this.fragments.push(data);
        if (fin) {
          out.push({ opcode: this.fragOpcode, data: Buffer.concat(this.fragments) });
          this.fragments = null;
        }
        continue;
      }
      if (fin) out.push({ opcode, data });
      else {
        this.fragments = [data];
        this.fragOpcode = opcode;
      }
    }
    return out;
  }
}

export function wsConnect(url, { timeoutMs = 10000 } = {}) {
  const u = new URL(url);
  if (u.protocol !== 'ws:') throw new YoinkError(`only ws:// endpoints are supported (got ${u.protocol}//)`, 2);
  return new Promise((resolve, reject) => {
    const socket = net.connect(Number(u.port || 80), u.hostname);
    const key = crypto.randomBytes(16).toString('base64');
    const expected = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
    let head = Buffer.alloc(0);
    let open = false;
    const parser = new FrameParser();
    const handlers = { message: () => {}, close: () => {} };
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new YoinkError(`WebSocket handshake with ${u.host} timed out`));
    }, timeoutMs);

    const ws = {
      send(text) {
        socket.write(encodeFrame(0x1, text));
      },
      onMessage(fn) { handlers.message = fn; },
      onClose(fn) { handlers.close = fn; },
      close() {
        if (socket.destroyed) return;
        try { socket.write(encodeFrame(0x8, Buffer.from([0x03, 0xe8]))); } catch { /* gone */ }
        socket.end();
        setTimeout(() => socket.destroy(), 500).unref();
      },
    };

    const onFrames = (bytes) => {
      let frames;
      try {
        frames = parser.push(bytes);
      } catch (err) {
        socket.destroy(err);
        return;
      }
      for (const f of frames) {
        if (f.opcode === 0x1 || f.opcode === 0x2) handlers.message(f.data.toString('utf8'));
        else if (f.opcode === 0x9) socket.write(encodeFrame(0xa, f.data));
        else if (f.opcode === 0x8) {
          try { socket.write(encodeFrame(0x8, f.data.subarray(0, 2))); } catch { /* gone */ }
          socket.end();
        }
      }
    };

    socket.on('connect', () => {
      socket.write([
        `GET ${u.pathname}${u.search} HTTP/1.1`, `Host: ${u.host}`, 'Upgrade: websocket',
        'Connection: Upgrade', `Sec-WebSocket-Key: ${key}`, 'Sec-WebSocket-Version: 13', '', '',
      ].join('\r\n'));
    });
    socket.on('data', (chunk) => {
      if (open) return onFrames(chunk);
      head = Buffer.concat([head, chunk]);
      const end = head.indexOf('\r\n\r\n');
      if (end === -1) return undefined;
      const lines = head.subarray(0, end).toString('latin1').split('\r\n');
      const status = Number((lines[0].match(/^HTTP\/1\.1 (\d{3})/) || [])[1]);
      const accept = lines.find((l) => /^sec-websocket-accept:/i.test(l))?.split(':')[1]?.trim();
      clearTimeout(timer);
      if (status !== 101 || accept !== expected) {
        socket.destroy();
        return reject(new YoinkError(`WebSocket upgrade refused by ${u.host}: ${lines[0]}`));
      }
      open = true;
      resolve(ws);
      const rest = head.subarray(end + 4);
      if (rest.length) onFrames(rest);
      return undefined;
    });
    socket.on('error', (err) => {
      clearTimeout(timer);
      if (!open) reject(new YoinkError(`cannot connect to ${u.host}: ${err.message}`));
      else handlers.close(err.message);
    });
    socket.on('close', () => handlers.close('socket closed'));
  });
}

export function httpJson(url, { timeoutMs = 5000 } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        if (res.statusCode !== 200) return reject(new YoinkError(`GET ${url}: HTTP ${res.statusCode}`));
        try {
          return resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        } catch (err) {
          return reject(new YoinkError(`GET ${url}: not JSON (${err.message})`));
        }
      });
    });
    req.on('timeout', () => req.destroy(new Error('timed out')));
    req.on('error', (err) => reject(new YoinkError(`GET ${url}: ${err.message}`)));
  });
}

export function normaliseEndpoint(endpoint) {
  let e = String(endpoint).trim();
  if (/^\d+$/.test(e)) e = `http://127.0.0.1:${e}`;
  if (/^ws:\/\//.test(e)) e = e.replace(/^ws:/, 'http:').replace(/\/devtools\/.*$/, '');
  if (!/^https?:\/\//.test(e)) e = `http://${e}`;
  return e.replace(/\/+$/, '');
}

// Attach to a running browser or Electron app started with --remote-debugging-port. close() only
// disconnects: the browser belongs to whoever started it.
export async function attach(endpoint) {
  const base = normaliseEndpoint(endpoint);
  const version = await httpJson(`${base}/json/version`);
  const wsUrl = version.webSocketDebuggerUrl;
  if (!wsUrl) throw new YoinkError(`${base}/json/version has no webSocketDebuggerUrl`);
  const ws = await wsConnect(wsUrl);
  const conn = new Connection((text) => ws.send(text));
  ws.onMessage((text) => conn.dispatch(text));
  ws.onClose((reason) => conn.fail(reason));
  return {
    kind: 'attached',
    endpoint: base,
    version: version.Browser,
    send: (method, params, sessionId) => conn.send(method, params, sessionId),
    on: (event, fn) => conn.on(event, fn),
    targets: () => httpJson(`${base}/json/list`),
    async close() {
      conn.fail('disconnected');
      ws.close();
    },
  };
}
