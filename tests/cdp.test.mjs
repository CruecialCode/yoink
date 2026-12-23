import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeFrame, FrameParser, normaliseEndpoint } from '../scripts/lib/cdp.mjs';

test('WebSocket frames: masked, 16- and 64-bit lengths, fragments and interleaved pings', () => {
  const p = new FrameParser();
  const small = encodeFrame(0x1, 'hi', { mask: false });
  const mid = encodeFrame(0x1, 'm'.repeat(300), { mask: false });
  const big = encodeFrame(0x1, 'b'.repeat(70000), { mask: false });
  assert.equal(mid[1], 126);
  assert.equal(big[1], 127);
  const first = encodeFrame(0x1, 'frag-', { mask: false, fin: false });
  const ping = encodeFrame(0x9, 'p', { mask: false });
  const last = encodeFrame(0x0, 'ment', { mask: false });
  const masked = encodeFrame(0x1, 'masked text');
  assert.equal(masked[1] & 0x80, 0x80);
  const all = Buffer.concat([small, mid, big, first, ping, last, masked]);
  const out = [];
  for (let i = 0; i < all.length; i += 777) out.push(...p.push(all.subarray(i, i + 777)));
  assert.deepEqual(out.map((f) => [f.opcode, f.data.length]), [[1, 2], [1, 300], [1, 70000], [9, 1], [1, 9], [1, 11]]);
  assert.equal(out[4].data.toString(), 'frag-ment');
  assert.equal(out[5].data.toString(), 'masked text');
});

test('endpoints normalise to an http base', () => {
  assert.equal(normaliseEndpoint('9377'), 'http://127.0.0.1:9377');
  assert.equal(normaliseEndpoint('127.0.0.1:9222/'), 'http://127.0.0.1:9222');
  assert.equal(normaliseEndpoint('ws://127.0.0.1:9222/devtools/browser/abc'), 'http://127.0.0.1:9222');
});
