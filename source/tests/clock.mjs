// The wristwatch: the right time, the right way up, and a tap for the menu.
import assert from 'node:assert/strict'
import { daytime } from '../economy.mjs'
import { V, Q, T, g, did, vr, ctrl, sources, step, pane, world, printed, touch, away } from './headset.mjs'

const face = pane('Watch face'),
  watch = face.parent.parent
const status = (t, alerts = []) =>
  vr.status({
    now: {
      ...daytime(t),
      short: daytime(t).label.replace(/\d$/, '0'),
      people: 5,
      zombies: 9,
      sky: { key: 'clear' },
      goods: ['wood', 'stone', 'metal', 'food', 'water'].map((icon) => ({ key: icon, icon, n: 7 })),
    },
    alerts,
    step: null,
    log: '',
    speed: '1×',
    bell: 0,
  })
for (const t of [0, 5999, 6000, 7679, 7680, 10199, 10200]) {
  printed.length = 0
  status(t)
  step()
  const time = daytime(t).label.slice(-5, -1) + '0'
  assert(printed.includes(time), time)
}
printed.length = 0
status(100, [{ tone: 'bad', icon: 'heart', text: 'Mae is badly hurt', who: 0 }])
step()
assert(printed.join(' ').includes('badly'), 'trouble shows on the wrist')

// Whichever way the arm lies, the top of the face points up as it is seen.
const up = new V(0, 1, 0),
  seen = new Q()
for (const side of [0, 1]) {
  g.watch = { v: [0, 0, 0, 0, 0, 0], side }
  step()
  assert.equal(watch.parent, ctrl.hands[side].hand.root)
  for (let turn = 0; turn < 12; turn++) {
    const pose = sources[side].gripSpace
    // Bring the face towards the eyes, then roll the arm round the line of sight.
    for (let n = 0; n < 4; n++) {
      const out = new V(0, 0, 1).applyQuaternion(face.getWorldQuaternion(seen))
      pose.orientation.premultiply(new Q().setFromUnitVectors(out, new V(0, 0, 1)))
      step()
    }
    pose.orientation.premultiply(new Q().setFromAxisAngle(new V(0, 0, 1), (turn * Math.PI) / 6 + 0.1))
    step(3)
    const top = up.clone().applyQuaternion(face.getWorldQuaternion(seen))
    assert(top.y > 0.55, 'side ' + side + ' turn ' + turn + ' top ' + top.y)
  }
  away(side)
}
// It does not flicker between two ways up when held at a slant.
g.watch.side = 0
const spin = () => face.rotation.z
let flips = 0,
  was
for (let n = 0; n < 60; n++) {
  const lean = Math.PI / 4 + 0.08 * Math.sin(n * 1.7)
  sources[0].gripSpace.orientation.setFromAxisAngle(new V(0, 0, 1), lean)
  step()
  if (n > 5 && spin() !== was) flips++
  was = spin()
}
assert.equal(flips, 0)

// Turning the wrist does nothing by itself. A tap from the other hand opens the menu.
sources[0].gripSpace.position.set(-0.1, 0, -0.4)
sources[0].gripSpace.orientation.identity()
step(4)
assert.equal(did.menu, 0)
const at = world(face)
touch(1, at.clone().add(new V(0, 0.12, 0)))
touch(1, at.clone().add(new V(0, 0.01, 0)))
assert.equal(did.menu, 1)
step(12)
assert.equal(did.menu, 1, 'once for each tap')
touch(1, at.clone().add(new V(0, 0.12, 0)))
touch(1, at.clone().add(new V(0, 0.01, 0)))
assert.equal(did.menu, 2)
assert.deepEqual(did.select, [])
console.log('Watch time, warnings, upright on both wrists, and a tap for the menu pass')
