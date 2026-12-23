import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { analyze, errorRatio } from '../../skills/yoink-sound/scripts/analyze.mjs';
import { mix, play, wave } from '../../skills/yoink-sound/scripts/play.mjs';
import { readWave } from '../../skills/yoink-sound/scripts/wave.mjs';
import { loudestStep, perform, transcriber } from './transcribe.mjs';

const file = (name) => readFileSync(new URL(name, import.meta.url));
function decode(bytes) {
  const { sample, rate, frames } = readWave(bytes);
  return { rate, data: Float32Array.from({ length: frames }, (_, i) => sample(i, 0)) };
}
const single = decode(file('../../assets/notes/strike.wav'));
const tone = analyze(single.data, single.rate);
const { rate, data } = decode(file('daybreak.wav'));
const listen = transcriber(tone, rate);
const score = listen(data);
assert.ok(score?.length);
const replay = perform(tone, rate, score, data.length);
const ratio = (a, b) => -10 * Math.log10(errorRatio(a, b));

// Give a simpler method the recovered onsets for free. Which frequency
// dominates the next 147 ms, starting just after each strike?
console.table(
  score.map(({ steps, start, level }) => {
    const loudest = loudestStep(tone, rate, data, start);
    return { sample: start, ms: Math.round((1000 * start) / rate), steps, level: +level.toFixed(4), loudest };
  })
);
console.log('Daybreak signal to error', ratio(data, replay).toFixed(2), 'dB');

if (process.argv.includes('--trials')) {
  // Compose with the browser's exported tone. The listener only gets the
  // original bar and the mixed, quantized samples.
  const saved = JSON.parse(file('tone.json').toString('utf8'));
  let seed = 20261213;
  const draw = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  let worst = Infinity;
  let count = 0;
  for (let n = 0; n < 100; n++) {
    let offset = Math.round(draw() * 0.22 * rate);
    const events = Array.from({ length: 2 + Math.floor(draw() * 8) }, () => {
      const steps = Math.floor(draw() * 73) - 36;
      const gain = 0.13 + draw() * 0.72;
      const note = play(saved, rate, steps).map((x) => x * gain);
      const event = { offset, steps, note };
      offset += Math.round((0.085 + draw() * 0.435) * rate);
      return event;
    });
    const input = decode(Buffer.from(wave(mix(events), rate))).data;
    const recovered = listen(input);
    assert.deepEqual(
      recovered?.map((x) => [x.steps, x.start]),
      events.map((x) => [x.steps, x.offset])
    );
    worst = Math.min(worst, ratio(input, perform(tone, rate, recovered, input.length)));
    count += events.length;
  }
  console.log(
    count,
    'pitches and sample offsets matched in 100 melodies. Worst match',
    worst.toFixed(2),
    'dB'
  );
  assert.deepEqual(listen(new Float32Array(rate)), []);
  assert.equal(listen(Float32Array.from({ length: rate }, () => draw() * 0.02 - 0.01)), null);
  assert.equal(listen(play(saved, rate, 0.5)), null);
  assert.equal(listen(mix([-8, 0].map((step) => ({ offset: 0, note: play(saved, rate, step) })))), null);
  const other = decode(file('../../assets/notes/check.wav'));
  assert.equal(transcriber(tone, other.rate)(other.data), null);
  assert.equal(listen(data.slice(0, 220)), null);
  assert.equal(listen(data.map((x) => x + (draw() - 0.5) * 0.04)), null);
  console.log('Silence returned zero notes. Six out-of-scope cases returned no score.');
}
