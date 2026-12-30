// The picture gives way before the frame rate does, and comes back when it can.
import assert from 'node:assert/strict'
import { governor } from '../quality.mjs'

let now
const g = governor({ level: (v) => (now = v) })
const run = (seconds, ms) => {
  for (let t = 0; t < seconds * 1000;) {
    const d = typeof ms === 'function' ? ms() : ms
    g.sample(d)
    t += d
  }
}
assert.equal(g.begin(), 1.2)
g.start()
assert.equal(g.step, 0)
run(30, 1000 / 72)
assert.equal(g.step, 0, 'steady frames keep the best picture')
// Every third frame late: give up the edges, then overall sharpness.
let n = 0
const rough = () => (n++ % 3 ? 13.9 : 27.8)
const steps = [now]
for (let k = 0; k < 20 && g.step < 4; k++) {
  run(3, rough)
  if (steps.at(-1) !== now) steps.push(now)
}
assert.equal(g.step, 4)
steps.slice(1).forEach((s, i) => assert(s.foveation >= steps[i].foveation && s.scale <= steps[i].scale))
// It climbs back slowly, never straight to a level that has just failed.
run(20, 13.9)
assert.equal(g.step, 4)
run(400, 13.9)
assert(g.step < 4)
run(3000, 13.9)
assert.equal(g.step, 0)
// Next time starts a little lighter on a headset that struggled.
assert(g.end() < 1.2)
// One slow moment, such as a menu opening, is not a trend.
g.begin()
g.start()
run(10, 13.9)
for (let k = 0; k < 6; k++) {
  g.sample(90)
  run(5, 13.9)
}
assert.equal(g.step, 0)
// A headset running at 90 is judged against 90, and pauses are ignored.
g.begin()
g.start()
run(30, 1000 / 90)
g.sample(5000)
run(10, 1000 / 90)
assert.equal(g.step, 0)
// Chosen settings are left alone.
for (const [kind, low, high] of [
  ['sharp', 1.3, 1.5],
  ['light', 0.8, 1],
]) {
  const scale = g.begin(kind)
  assert(scale >= low && scale <= high)
  g.start()
  const chosen = now
  run(20, rough)
  assert.equal(now, chosen)
}
for (const learned of [0.2, 9, NaN, undefined]) {
  const scale = g.begin('auto', learned)
  assert(scale >= 0.9 && scale <= 1.25)
}
console.log('Frame rate first, picture second, and no hunting between the two')
