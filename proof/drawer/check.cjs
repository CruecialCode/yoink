const assert = require('node:assert/strict');
const { release, signedSpeed } = require('./drawer.js');
const rows = require('../../skills/yoink/references/releases.json');
for (const row of rows) assert.equal(release(row.width, row.x, row.velocity).open, row.open);
assert.equal(release(100, 26, 190).open, false);
assert.equal(release(100, 26, 200).open, true);
assert.equal(release(310, 170, -125).open, true);
assert.equal(release(310, 169, -125).open, false);
assert.equal(
  signedSpeed([
    { t: 0, x: 0 },
    { t: 50, x: 30 },
    { t: 150, x: 30 }
  ]),
  0
);
assert.equal(
  signedSpeed([
    { t: 0, x: 0 },
    { t: 50, x: 30 },
    { t: 100, x: 10 }
  ]),
  -400
);
assert.throws(() => release(310, 130), RangeError);
(async () => {
  const { reference } = await import('../../skills/yoink/scripts/flick.mjs');
  let count = 0,
    baseline = 0;
  for (const width of [115, 199, 310, 411])
    for (let x = 0; x <= width; x++)
      for (const velocity of [-600, -400, -125, -1, 0, 1, 125, 190, 200, 420, 600]) {
        const expected = reference({ width, x, velocity });
        assert.equal(release(width, x, velocity).open, expected);
        count++;
        if (x >= width / 2 !== expected) baseline++;
      }
  console.log(
    JSON.stringify({
      sourceReleases: rows.length,
      controlReleases: count,
      wrongDistanceOnly: baseline,
      mismatches: 0
    })
  );
})();
