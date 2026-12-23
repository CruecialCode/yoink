import test from 'node:test';
import assert from 'node:assert/strict';
import { sandbox } from './run.mjs';

function tone({ frequency = 440, rate = 48000, level = 0.5, channels = 1 } = {}) {
  const n = rate / 2,
    stride = channels * 2;
  const b = Buffer.alloc(44 + n * stride);
  b.write('RIFF', 0);
  b.writeUInt32LE(b.length - 8, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(channels, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(stride * rate, 28);
  b.writeUInt16LE(stride, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(n * stride, 40);
  for (let i = rate / 10; i < n - rate / 10; i++) {
    const sample = Math.round(level * 32767 * Math.sin((i * frequency * 2 * Math.PI) / rate));
    b.writeInt16LE(sample, 44 + i * stride);
    if (channels === 2) b.writeInt16LE(-sample, 46 + i * stride);
  }
  return b;
}

test('WAV measurement catches leading silence, pitch and level even on opposite-polarity stereo', (t) => {
  const { run, put } = sandbox(t);
  const measure = (b) => {
    put('sound.wav', b);
    return run('sound', 'listen', 'sound.wav');
  };
  for (const channels of [1, 2]) {
    const r = measure(tone({ channels }));
    assert.equal(r.status, 0, r.stderr);
    const sound = JSON.parse(r.stdout);
    assert.equal(sound.channels, channels);
    assert.equal(sound.durationMs, 500);
    assert.equal(sound.onsetMs, 100);
    assert.equal(sound.endMs, 400);
    assert.ok(Math.abs(sound.peakDbfs + 6.02) < 0.05);
    assert.ok(Math.abs(sound.rmsDbfs + 11.25) < 0.05);
    assert.ok(Math.abs(sound.dominantHz - 440) < 5);
    assert.equal(sound.envelopeDbfs[0], null);
  }
  assert.equal(measure(tone({ level: 0 })).status, 2);
  assert.equal(measure(tone().subarray(0, 80)).status, 2);
  assert.equal(measure(Buffer.alloc(100)).status, 2);
});
