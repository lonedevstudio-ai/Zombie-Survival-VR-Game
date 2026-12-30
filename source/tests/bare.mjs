// Bare hands: every joint followed, and pinch, point, tap and fist told apart.
import assert from 'node:assert/strict'
import {
  V,
  T,
  root,
  board,
  g,
  did,
  ctrl,
  grab,
  sources,
  step,
  joints,
  bare,
  gloves,
  roof,
  down,
  aim,
  away,
  pane,
  touch,
} from './headset.mjs'

const right = sources[1],
  hand = ctrl.hands[1],
  open = [0, 0, 0, 0, 0],
  fist = [0.6, 1.2, 1.25, 1.25, 1.25],
  pointing = [0.6, 0, 1.25, 1.25, 1.25]
let origin = new V(1, 0, -0.3)
const pose = (close, pinch = 0, n = 2) => {
  right.gripSpace.position.copy(origin)
  bare(1, joints(origin, close, pinch))
  step(n)
}
pose(open)
assert(hand.bare && hand.tracked)
// The glove lies along the real bones: every finger piece near its own finger.
const batch = hand.hand.root.children[0],
  m = new T.Matrix4(),
  p = new V()
let furthest = 0
const list = joints(origin, open).map((j) => new V().setFromMatrixPosition(j))
for (let i = 0; i < batch.count; i++) {
  batch.getMatrixAt(i, m)
  p.setFromMatrixPosition(m).applyMatrix4(hand.hand.root.matrixWorld)
  furthest = Math.max(furthest, Math.min(...list.map((q) => q.distanceTo(p))))
  assert(m.elements.every(Number.isFinite))
  assert(Math.abs(m.determinant()) > 0)
}
assert(furthest < 0.05, 'pieces stay on the hand, ' + furthest)
assert(hand.hand.indexTip(new V()).distanceTo(list.at(-16)) < 0.2)

// Poses that must never be mistaken for one another.
pose(open)
assert(hand.grip < 0.1 && hand.hand.pinch() < 0.1)
pose(fist)
assert(hand.grip > 0.9, 'fist ' + hand.grip)
pose(pointing)
assert(hand.grip < 0.1, 'people curl their other fingers to point')
pose(open, 1)
assert(hand.hand.pinch() > 0.9 && hand.grip < 0.1)

// Pinch presses what the dot is on, once.
const b = board.buildings[9]
g.dwell = false
pose(open)
aim(1, roof(b), down())
step(2)
right.gamepad.buttons[0].value = 1
step(4)
assert.deepEqual(did.select, [b.id])
right.gamepad.buttons[0].value = 0
step()
// Browsers without a pinch button still work, from the joints alone.
right.gamepad = null
pose(open)
aim(1, roof(board.buildings[10]), down())
pose(open)
pose(open, 1)
assert.deepEqual(did.select, [b.id, 10])
pose(open)
right.gamepad = { buttons: Array.from({ length: 10 }, () => ({ value: 0, pressed: false })), axes: [] }
delete right.targetRaySpace

// Point at a roof with the other fingers curled, tap it, and lift off.
did.select.length = 0
const tipTo = (at, close) => {
  pose(close, 0, 1)
  const tip = hand.hand.indexTip(new V())
  origin = origin.clone().add(at.clone().sub(tip))
  pose(close)
}
const c = board.buildings[21],
  above = (n) => roof(c, 3).addScaledVector(down(), -n)
tipTo(above(0.06), pointing)
tipTo(above(0.001), pointing)
assert.equal(grab.count, 0, 'pointing never grabs')
assert.deepEqual(did.select, [])
tipTo(above(0.03), pointing)
assert.deepEqual(did.select, [c.id])

// Close the hand beside the map to pick it up, and open it to let go.
did.select.length = 0
const edge = root.localToWorld(new V(0.24, -0.12, 0.01))
pose(open, 0, 1)
origin = origin.clone().add(edge.sub(hand.hand.grasp(new V())))
pose(open)
assert.equal(grab.count, 0)
pose(fist)
assert.equal(grab.count, 1)
const was = root.position.clone()
origin = origin.clone().add(new V(0, 0.12, 0))
pose(fist, 0, 5)
assert(Math.abs(root.position.y - was.y - 0.12) < 0.004, root.position.y - was.y + '')
pose(open)
assert.equal(grab.count, 0)
assert.deepEqual(did.select, [])

// Watch on the back of a bare left wrist, tapped with a gloved right hand.
gloves(1)
away(1)
step(2)
assert(!hand.bare)
const wrist = new V(-0.1, -0.02, -0.35)
sources[0].gripSpace.position.copy(wrist)
bare(0, joints(wrist, open))
step(3)
const face = pane('Watch face').getWorldPosition(new V())
assert(face.distanceTo(wrist) < 0.06 && face.y > wrist.y, 'on the back of the wrist')
const n = did.menu
touch(1, face.clone().add(new V(0, 0.12, 0)))
touch(1, face.clone().add(new V(0, 0.01, 0)))
assert.equal(did.menu, n + 1)
// Half a set of joints is ignored rather than drawn somewhere wrong.
bare(0, joints(wrist, open).slice(0, 20))
step()
assert(!ctrl.hands[0].tracked)
bare(
  0,
  joints(wrist, open).map((j, i) => (i === 7 ? j.clone().multiplyScalar(NaN) : j)),
)
step()
assert(!ctrl.hands[0].tracked)
console.log('Joints, pinch, point, tap, fist, watch and bad data pass')
