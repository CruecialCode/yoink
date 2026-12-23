const assert = require('node:assert/strict')
const builds = { plain: require('./control/knocks.cjs'), guided: require('./copy/knocks.cjs') }

// The shutter wins an exact tie. At 400 ms a scanned, usable roll still gets one knock.
function expected(close, usable, scanned) {
  if (!scanned || close <= 220) return []
  if (!usable || close <= 400) return [220]
  return [220, 400]
}

const times = [0, 1, 99, 218, 219, 220, 221, 222, 319, 397, 399, 400, 401, 403, 500, 720, 1000, 12000]
const flags = [true, false]
for (const [name, knocks] of Object.entries(builds)) {
  let checked = 0
  for (const t of times) for (const good of flags) for (const scan of flags) {
    assert.deepEqual(knocks(t, good, scan), expected(t, good, scan))
    checked++
  }
  console.log(name, checked, 'schedules matched')
}

// Interpret the printed rule over one turn with any subset of knocks lost to noise.
// This cannot model an extra noise mistaken for a real knock.
let cases = 0
let releases = 0
for (let t = 0; t <= 850; t++) for (const good of flags) for (const scan of flags) {
  const knocks = builds.guided(t, good, scan)
  for (let mask = 0; mask < 2 ** knocks.length; mask++) for (const certain of flags) {
    const heard = knocks.filter((_, i) => mask & (1 << i))
    const release = certain && heard.length === 2
    assert.equal(release, scan && good && t > 400 && mask === 3 && certain)
    if (release) releases++
    cases++
  }
}
assert.equal(cases, 11128)
assert.equal(releases, 450)
console.log(releases, 'clear pairs in', cases, 'modeled situations')
