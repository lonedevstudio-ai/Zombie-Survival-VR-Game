// What crosses from the village to the page, and how often. A headset draws a
// frame every 14 ms, so the busy messages have to stay small.
import assert from 'node:assert/strict'
import { last, step, start, order, advance, msg } from './harness.mjs'
import { check } from '../saves.mjs'

let clock = 0
performance.now = () => clock
start()
assert.equal(typeof last.save, 'string')
assert(last.frame && last.arms && last.s && last.meta)
const seen = { state: 0, save: 0, arms: 0 }
for (let n = 0; n < 100; n++) {
  clock += 100
  step()
  assert(last.frame, 'positions every tick')
  for (const k in seen) if (last[k === 'state' ? 's' : k]) seen[k]++
}
// Twenty in a hundred for a quiet village, and a little more when work is done.
assert(seen.state >= 20 && seen.state < 40, 'state ' + seen.state)
assert.equal(seen.save, 0)
assert(seen.arms < 4, 'arms ' + seen.arms)
for (let n = 0; n < 30; n++) {
  clock += 100
  step()
  if (last.save) seen.save++
}
assert.equal(seen.save, 1, 'one autosave in 13 seconds')

// An order is answered straight away, not at the next quiet moment.
step()
order(0, 'scavenge')
assert(last.s && !last.frame)

// A save is whole, and its label can be read without opening it.
msg({ save: true })
const v = JSON.parse(last.save)
assert(check(v))
assert.deepEqual(Object.keys(v).at(-1), 'time')
assert.equal(last.meta.time, v.time)
assert.equal(last.meta.people, 5)
assert.match(last.meta.when, /^Day 1, \d\d:\d\d$/)
// Anything incomplete is refused.
for (const broken of [
  null,
  {},
  { ...v, data: v.data.slice(1) },
  { ...v, agents: [] },
  { ...v, tick: 'x' },
  { ...v, s: { ...v.s, sites: [] } },
])
  assert(!check(broken))

// Used position buffers go back and are filled again.
step()
const { frame } = last
msg({ frame })
step()
assert.equal(last.frame.people, frame.people)
assert.equal(last.frame.zombies, frame.zombies)

// Pausing saves once. Tapping about while paused does not.
advance(20)
clock += 2000
msg({ active: false })
assert(last.save)
msg({ active: false })
assert(!last.save)
console.log('Quiet updates, prompt answers, whole saves and reused buffers pass')
