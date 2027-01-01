// Hands that come and go in the middle of something, fingers that go through the
// glass, and sessions that stop half way. Each of these has gone wrong before.
import assert from 'node:assert/strict'
import { sheet } from '../rows.mjs'
import { W, H, U } from '../layout.mjs'
import { field as F } from '../zones.mjs'
import {
  V,
  Q,
  T,
  scene,
  board,
  root,
  g,
  did,
  vr,
  ctrl,
  grab,
  paint,
  index,
  sources,
  frame,
  head,
  step,
  quick,
  press,
  show,
  pane,
  world,
  spot,
  roof,
  down,
  aim,
  aimAtMenu,
  touch,
  away,
  joints,
} from './headset.mjs'

const [left, right] = sources,
  buttons = (i) => sources[i].gamepad.buttons,
  close = (a, b, e, what = '') => assert(Math.abs(a - b) < e, what + ' ' + a + ' is not ' + b),
  faults = []
const all = (list) => (frame.session.inputSources = list)
// Everything back as it was, whatever the last check left behind.
function tidy() {
  all(sources)
  frame.session.visibilityState = 'visible'
  head.position.set(0, 0, 0)
  head.orientation.identity()
  for (const i of [0, 1]) {
    away(i)
    for (const b of buttons(i)) Object.assign(b, { value: 0, pressed: false, touched: false })
  }
  g.laying = false
  g.near = false
  g.dwell = false
  paint.hold('')
  show(null)
  press(left.gamepad.buttons[4])
  step(3)
  for (const k of ['select', 'cue', 'visit', 'sent']) did[k].length = 0
}
const check = (what, fn) => {
  tidy()
  try {
    fn()
  } catch (e) {
    faults.push(what + ': ' + String(e.message).split('\n')[0])
  }
}
const pose = () => {
    root.updateWorldMatrix(true, false)
    return root.matrixWorld.clone()
  },
  same = (a, b = pose(), e = 1e-4) => a.elements.every((v, i) => Math.abs(v - b.elements[i]) < e)
function take(i) {
  touch(i, root.localToWorld(new V(i ? 0.2 : -0.2, -0.1, 0.004)))
  buttons(i)[1].value = 1
  step()
}
const page = (n, heard) => {
  const ui = sheet()
  for (let k = 0; k < n; k++) ui.link('Row ' + k, () => heard.push(k), { sub: 'More about it' })
  return ui.rows
}
const place = (x, y) => root.localToWorld(new V((x - W / 2) * U, (H / 2 - y) * U, 0))

// ------------------------------------------------------- hands that come and go
check('a thumb on the stick does not stop the grip', () => {
  buttons(1)[3].touched = true
  take(1)
  assert.equal(grab.count, 1)
})
check('a hand lost for a moment keeps the map, and nothing jumps when it is back', () => {
  take(1)
  quick(3)
  const was = pose()
  all([left])
  quick(4)
  assert.equal(grab.count, 1)
  assert(same(was), 'moved while it was gone')
  right.gripSpace.position.x += 0.12
  all(sources)
  quick()
  assert(same(was), 'jumped when it came back')
  right.gripSpace.position.y += 0.05
  quick(20)
  close(world(root).y, was.elements[13] + 0.05, 0.004, 'follows again')
})
check('a hand lost for longer lets go', () => {
  take(1)
  const was = pose()
  all([left])
  quick(40)
  assert.equal(grab.count, 0)
  assert(same(was))
})
check('with two hands on it, losing one does not change its size', () => {
  take(0)
  take(1)
  right.gripSpace.position.x += 0.06
  quick(20)
  assert.equal(grab.count, 2)
  const was = root.scale.x
  all([right])
  quick(3)
  left.gripSpace.position.x += 0.1
  all(sources)
  quick(4)
  assert.equal(grab.count, 2)
  close(root.scale.x, was, 0.002, 'size')
})
check('a controller put down lets go, and a hand does not carry its menu on', () => {
  show({ title: 'Carry', rows: page(3, []) })
  aimAtMenu(1, 'Row 0')
  step(2)
  buttons(1)[1].value = 1
  step(2)
  assert(ctrl.hands[1].carrying)
  const was = world(pane('Alderwick hologram')),
    at = new V(0.3, -0.3, -0.3),
    fist = joints(at, [0.6, 1.2, 1.25, 1.25, 1.25])
  buttons(1)[1].value = 0
  all([
    left,
    { handedness: 'right', gripSpace: { position: at, orientation: new Q() }, hand: { values: () => fist } },
  ])
  quick(6)
  assert(ctrl.hands[1].bare && !ctrl.hands[1].carrying, 'still carrying')
  close(world(pane('Alderwick hologram')).distanceTo(was), 0, 0.001, 'the menu moved by')
})
// A bare right hand in front of the player, pointing at a roof.
function bareHand(turn = new Q()) {
  const at = new V(0.15, -0.1, -0.3),
    open = joints(at, [0, 0, 0, 0, 0]),
    round = new T.Matrix4().makeRotationFromQuaternion(turn),
    to = new T.Matrix4().makeTranslation(at),
    back = new T.Matrix4().makeTranslation(at.clone().negate()),
    list = open.map((m) => m.clone().premultiply(back).premultiply(round).premultiply(to)),
    pinch = { value: 0, pressed: false },
    b = board.buildings[9]
  aim(1, roof(b), down())
  all([
    left,
    {
      handedness: 'right',
      gripSpace: { position: at, orientation: new Q() },
      targetRaySpace: right.targetRaySpace,
      hand: { values: () => list },
      gamepad: { buttons: [pinch], axes: [] },
    },
  ])
  quick(3)
  return { pinch, id: b.id }
}
check('fingers coming together are not a pinch until they meet', () => {
  const { pinch, id } = bareHand()
  pinch.value = 0.7
  quick(3)
  assert.deepEqual(did.select, [])
  pinch.value = 1
  pinch.pressed = true
  quick(3)
  assert.deepEqual(did.select, [id])
})
check('a pinch with the palm to the face is the headset menu, and presses nothing', () => {
  const toEye = new V(-0.15, 0.1, 0.3).normalize(),
    { pinch } = bareHand(new Q().setFromUnitVectors(new V(0, -1, 0), toEye))
  pinch.value = 1
  pinch.pressed = true
  quick(3)
  assert.deepEqual(did.select, [])
})
check('hands folded out of sight do not open the menu', () => {
  const face = () => pane('Watch face').getWorldPosition(new V())
  left.gripSpace.position.set(-0.05, -0.6, -0.12)
  step(3)
  const n = did.menu
  touch(1, face().add(new V(0, 0.1, 0)))
  touch(1, face())
  assert.equal(did.menu, n)
  touch(1, face().add(new V(0, 0.1, 0)))
  head.orientation.setFromAxisAngle(new V(1, 0, 0), -1.3)
  touch(1, face())
  assert.equal(did.menu, n + 1, 'looking at it does')
})
check('under the headset menu no button works, and nothing is held', () => {
  take(1)
  const n = did.back
  frame.session.visibilityState = 'visible-blurred'
  buttons(1)[5].pressed = true
  step(2)
  assert.equal(did.back, n)
  assert.equal(grab.count, 0)
})

// --------------------------------------------------------- fingers and the glass
const near = (heard) => {
  show({ title: 'Near', rows: page(3, heard) }, { near: true })
  const key = spot('Row 1'),
    out = new V(0, 0, 1).transformDirection(pane('Alderwick hologram').matrixWorld)
  return (far) => key.clone().addScaledVector(out, far)
}
check('through the glass and back is one press', () => {
  const heard = [],
    at = near(heard)
  for (const d of [0.06, 0, -0.05, 0.01, 0.06]) touch(1, at(d))
  assert.deepEqual(heard, [1])
  for (const d of [0, 0.06]) touch(1, at(d))
  assert.deepEqual(heard, [1, 1], 'and again is another')
})
check('nothing is pressed from behind', () => {
  const heard = [],
    at = near(heard)
  for (const d of [-0.12, -0.05, 0.004, 0.05]) touch(1, at(d))
  assert.deepEqual(heard, [])
})
check('a press is when the finger gets there, not before', () => {
  const heard = [],
    at = near(heard)
  for (const d of [0.06, 0.008]) touch(1, at(d))
  assert.deepEqual(heard, [])
  touch(1, at(0.001))
  assert.deepEqual(heard, [1])
})
check('a quick finger still presses', () => {
  const heard = [],
    at = near(heard)
  touch(1, at(0.07))
  right.gripSpace.position.add(at(-0.035).sub(at(0.07)))
  quick(2)
  assert.deepEqual(heard, [1])
})
check('a menu that opens round a finger waits for it to come away', () => {
  const heard = []
  let at = near(heard)
  touch(1, at(0.05))
  show(null)
  touch(1, at(0.006))
  at = near(heard)
  for (const d of [0.002, -0.004]) touch(1, at(d))
  assert.deepEqual(heard, [])
  for (const d of [0.05, 0]) touch(1, at(d))
  assert.deepEqual(heard, [1])
})
check('glass that slides past a still finger is not pressed', () => {
  const heard = [],
    at = near(heard)
  take(0)
  touch(1, at(0.03))
  const push = at(0.06).sub(at(0))
  for (let k = 0; k < 12; k++) {
    left.gripSpace.position.addScaledVector(push, 1 / 12)
    quick(2)
  }
  assert.equal(grab.count, 1)
  assert.deepEqual(heard, [])
})
check('a trigger held while the page changes presses nothing on the next one', () => {
  const heard = []
  show({ title: 'One', rows: page(3, heard) })
  aimAtMenu(1, 'Row 1')
  step()
  buttons(1)[0].value = 1
  step(2)
  show({ title: 'Two', rows: page(3, heard) })
  aimAtMenu(1, 'Row 2')
  step(4)
  assert.deepEqual(heard, [1])
})
check('a menu the map is hiding is not pressed through it', () => {
  const heard = []
  root.position.set(0, 0, -0.5)
  root.quaternion.identity()
  root.scale.setScalar(2.6)
  g.mode = 'building'
  show({ title: 'Hidden', rows: page(6, heard) })
  g.mode = 'building'
  step(10)
  const row = spot('Row 5'),
    hit = new V()
  assert(index.trace(new T.Ray(new V(), row.clone().normalize()), hit) && hit.length() < row.length() - 0.05)
  aimAtMenu(1, 'Row 5')
  sources[1].targetRaySpace.position.set(0.1, -0.1, -0.1)
  sources[1].targetRaySpace.orientation.setFromUnitVectors(
    new V(0, 0, -1),
    row
      .clone()
      .sub(new V(0.1, -0.1, -0.1))
      .normalize(),
  )
  step(2)
  press(buttons(1)[0])
  assert.deepEqual(heard, [])
})
check('looking straight down, the map and the menu still open ahead', () => {
  head.orientation
    .setFromAxisAngle(new V(0, 1, 0), Math.PI)
    .multiply(new Q().setFromAxisAngle(new V(1, 0, 0), -Math.PI / 2))
  press(left.gamepad.buttons[4])
  show({ title: 'Down', rows: page(2, []) })
  assert(world(pane('Alderwick hologram')).z > 0.5, 'the menu is behind')
  assert(world(root).z > 0.2, 'the map is behind')
})

// ----------------------------------------------------------- half way through a row
function draw() {
  g.laying = true
  show({ title: 'Open field', rows: page(2, []) })
  paint.hold('wall', 1)
  const x = F.x + 3 * F.cell,
    y = F.y + 6 * F.cell
  aim(1, place(x, y), down())
  quick(3)
  buttons(1)[0].value = 1
  quick(2)
  aim(1, place(x + 3 * F.cell, y), down())
  quick(6)
  assert(paint.drawing)
}
check('a row is given up when the headset is taken off', () => {
  draw()
  frame.session.visibilityState = 'hidden'
  quick(2)
  buttons(1)[0].value = 0
  frame.session.visibilityState = 'visible'
  quick(4)
  assert(!paint.drawing)
  assert.deepEqual(did.sent, [])
})
check('leaving and coming back starts clean', () => {
  draw()
  take(0)
  // What main.mjs does when a session ends, and when the next begins.
  ctrl.clear()
  vr.clear()
  assert(!paint.drawing && !grab.count)
  assert.deepEqual(did.sent, [])
  for (const i of [0, 1]) for (const b of buttons(i)) b.value = 0
  ctrl.start()
  vr.clear()
  quick(3)
  close(world(root).z, -0.455, 0.02)
})
check('a row goes on when the hand is lost for a moment', () => {
  draw()
  all([left])
  quick(3)
  all(sources)
  quick(3)
  assert(paint.drawing)
  buttons(1)[0].value = 0
  quick(3)
  assert.equal(did.sent.length, 1)
  assert(did.sent[0].keys.length >= 3, did.sent[0].keys + '')
})
check('a finger that sinks into the table goes on drawing', () => {
  g.laying = true
  show({ title: 'Open field', rows: page(2, []) })
  paint.hold('wall', 1)
  const y = F.y + 6 * F.cell,
    at = (k, up) => place(F.x + k * F.cell, y).addScaledVector(down(), -up)
  touch(1, at(3, 0.03))
  for (const [k, up] of [
    [3, 0.001],
    [4, -0.02],
    [5, -0.03],
    [6, -0.02],
  ])
    touch(1, at(k, up))
  touch(1, at(6, 0.03))
  assert.equal(did.sent.length, 1, 'drawn in ' + did.sent.length)
  assert(did.sent[0].keys.length >= 3, did.sent[0].keys + '')
})
check('one ghost, for whichever hand is over the field', () => {
  g.laying = true
  show({ title: 'Open field', rows: page(2, []) })
  paint.hold('wall', 1)
  const ghost = scene.getObjectByName('Fits'),
    y = F.y + 6 * F.cell
  aim(0, place(F.x + 3 * F.cell, y), down())
  aim(1, place(W / 2, H / 4), down())
  quick(4)
  assert(ghost.visible, 'the other hand hid it')
  aim(1, place(F.x + 8 * F.cell, y), down())
  quick(4)
  const n = ghost.instanceMatrix.version
  quick(10)
  assert.equal(ghost.instanceMatrix.version, n, 'it flickers between the two')
  for (const i of [0, 1]) aim(i, place(W / 2, H / 4), down())
  quick(4)
  assert(!ghost.visible, 'left behind')
})
tidy()
assert.deepEqual(faults, [])
console.log('Hands that come and go, fingers through the glass, and rows left half drawn')
