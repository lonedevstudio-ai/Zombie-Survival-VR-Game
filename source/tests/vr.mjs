// Controllers, pointing, menus, the sign and the map, one behaviour at a time.
import { FIT } from '../layout.mjs'
import assert from 'node:assert/strict'
import { sheet } from '../rows.mjs'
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
  sources,
  frame,
  head,
  step,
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
  printed,
} from './headset.mjs'

const [left, right] = sources,
  sides = ['Left', 'Right'],
  stage = pane('Map clearance'),
  menu = pane('Alderwick hologram'),
  sign = pane('Map sign')
const reset = () => {
  for (const k of ['select', 'cue', 'visit']) did[k].length = 0
}
const buttons = (i) => sources[i].gamepad.buttons
const close = (a, b, e = 1e-6) => assert(Math.abs(a - b) < e, a + ' is not ' + b)

// ------------------------------------------------------------------- buttons
right.gamepad.buttons[4].pressed = true
step(20)
assert.equal(did.bell, 1, 'holding A rings once')
right.gamepad.buttons[4].pressed = false
step()
press(right.gamepad.buttons[4])
assert.equal(did.bell, 2, 'and rings again on the next press')
press(left.gamepad.buttons[5])
assert.equal(did.quick, 1, 'Y opens the orders menu')
press(right.gamepad.buttons[5])
assert.equal(did.back, 1)
root.position.x += 3
press(left.gamepad.buttons[4])
assert.equal(did.recentre, 1)
close(root.position.x, 0)
console.log('A rings, B goes back, X brings the map back, Y opens orders')
// Left-handed, all four are on the other controller.
did.lefty = true
press(left.gamepad.buttons[4])
assert.equal(did.bell, 3, 'X rings')
press(left.gamepad.buttons[5])
assert.equal(did.back, 2, 'Y goes back')
press(right.gamepad.buttons[5])
assert.equal(did.quick, 2, 'B opens the orders menu')
root.position.x += 3
press(right.gamepad.buttons[4])
assert.equal(did.recentre, 2)
close(root.position.x, 0)
did.lefty = false
console.log('Left-handed, the buttons change places')

// --------------------------------------------------- hands, roofs and triggers
const angles = (i) => ctrl.hands[i].hand.fingers.map((f) => f.joints[0].rotation.x)
for (const i of [0, 1]) {
  const [trigger, grip, , thumbstick] = buttons(i),
    laser = scene.getObjectByName(sides[i] + ' finger laser'),
    marker = scene.getObjectByName(sides[i] + ' aim dot'),
    hover = scene.getObjectByName(sides[i] + ' hover'),
    old = angles(i)
  assert(!laser.getObjectByProperty('type', 'Line'), 'a dot, never a line')
  grip.value = 1
  step()
  assert.equal(angles(i)[0], old[0], 'the index finger always points')
  for (const j of [1, 2, 3]) assert(angles(i)[j] < old[j] - 1)
  assert.equal(grab.count, 0, 'squeezing far from the map does nothing')
  grip.value = 0
  step()
  for (const b of board.buildings) {
    if (b.absent) continue
    aim(i, roof(b), down())
    step()
    assert(hover.visible && hover.userData.id === b.id, 'hover ' + b.id)
    assert(marker.parent.visible && marker.userData.target === b.id)
    assert(pane('Name tag').visible)
  }
  // One pull opens one building, however long it is held.
  reset()
  const b = board.buildings[7 + i]
  aim(i, roof(b), down())
  step()
  trigger.value = 1
  step(5)
  assert.deepEqual(did.select, [b.id])
  assert(scene.getObjectByName('Selected building').visible)
  trigger.value = 0
  board.highlight(-1)
  // Fine tuning moves the dot from the fingertip instead of the native ray.
  g.lasers[i] = [3, 5, -6, 10, 5, 40]
  step()
  const origin = new V(),
    turn = new Q(),
    r = Math.PI / 180
  ctrl.hands[i].hand.indexFrame(origin, turn)
  assert(
    origin
      .clone()
      .add(new V(0.003, 0.005, -0.006).applyQuaternion(turn))
      .distanceTo(laser.children[0].position) < 1e-7,
  )
  assert(
    turn
      .multiply(new Q().setFromEuler(new T.Euler(10 * r, 5 * r, 40 * r, 'YXZ')))
      .angleTo(laser.children[0].quaternion) < 1e-6,
  )
  g.lasers[i] = [0, 0, 0, 0, 0, 0]
  // Lost tracking hides everything that belongs to that hand.
  aim(i, roof(b), down())
  step()
  assert(hover.visible)
  frame.session.inputSources = [sources[1 - i]]
  step()
  assert(!laser.visible && !hover.visible)
  frame.session.inputSources = sources
  away(i)
  step()
}
console.log('Dot on every roof, one press each, fine tuning and tracking loss')

// ------------------------------------------------------------- holding still
reset()
const b = board.buildings[14]
const over = (n = 0) => aim(1, roof(board.buildings[14 + n]), down())
over(6)
step()
over()
step(4)
assert.deepEqual(did.select, [])
step(4)
assert.deepEqual(did.select, [b.id], 'open after six tenths of a second')
show({ title: 'Building', rows: sheet().rows })
step(12)
show(null)
step(12)
assert.deepEqual(did.select, [b.id], 'a dot left lying on a roof does not open it again')
over(3)
step(9)
assert.deepEqual(did.select, [b.id, 17], 'but moving to another does')
reset()
away(1)
step()
g.dwell = false
over(6)
step(3)
over()
step(20)
assert.deepEqual(did.select, [], 'switched off')
g.dwell = true
away(1)
step(2)
// Turning the map with a stick carries roofs under a still dot.
over()
step()
left.gamepad.axes[2] = 0.6
step(3)
left.gamepad.axes[2] = 0
step(14)
assert.deepEqual(did.select, [], 'the map moved, not the hand')
press(left.gamepad.buttons[4])
away(1)
step(2)
console.log('Holding still opens a building only when the hand went there')

// ------------------------------------------------------- touching with a finger
for (const i of [0, 1]) {
  reset()
  const c = board.buildings[20 + i],
    above = (n) => roof(c, 3).addScaledVector(down(), -n)
  g.dwell = false
  touch(i, above(0.06))
  touch(i, above(0.001))
  assert.deepEqual(did.select, [], 'nothing until the finger lifts')
  touch(i, above(0.03))
  assert.deepEqual(did.select, [c.id])
  // Reaching in and squeezing picks the map up and opens nothing.
  reset()
  touch(i, above(0.001))
  buttons(i)[1].value = 1
  step()
  assert.equal(grab.count, 1)
  const was = root.position.clone()
  sources[i].gripSpace.position.y += 0.1
  step(4)
  assert(Math.abs(root.position.y - was.y - 0.1) < 0.002, 'the map comes with the hand')
  buttons(i)[1].value = 0
  step()
  assert.equal(grab.count, 0)
  touch(i, above(0.05))
  assert.deepEqual(did.select, [])
  // Sweeping across the roofs is not a tap either.
  touch(i, above(0.001))
  sources[i].gripSpace.position.add(new V(0.12, 0.06, 0))
  step(3)
  assert.deepEqual(did.select, [])
  g.dwell = true
  away(i)
  press(left.gamepad.buttons[4])
}
console.log('A tap counts when the finger lifts. Grabbing and sweeping never open anything')

// --------------------------------------------------------------------- menus
const pressed = []
const page = (n) => {
  const ui = sheet()
  for (let k = 0; k < n; k++) ui.link('Row ' + k, () => pressed.push(k), { sub: 'More about it' })
  return ui.rows
}
show({ title: 'Short', rows: page(3) })
assert(menu.visible && !sign.visible)
close(world(menu).distanceTo(new V(0, 0, 0)), 1, 0.25)
// Nothing on the map may stand between the player and the glass.
const glassFoot = () => menu.localToWorld(new V(0, -0.2, 0)),
  slope = (p) => p.y / -p.z
scene.updateMatrixWorld(true)
const box = new T.Box3().setFromObject(board.town)
assert(stage.position.y < 0, 'the map slides down')
assert(slope(new V(0, box.max.y, box.min.z)) < slope(glassFoot()) + 0.02)
for (const i of [0, 1]) {
  pressed.length = 0
  aimAtMenu(i, 'Row 1')
  step(12)
  assert.deepEqual(pressed, [], 'a menu never presses itself')
  buttons(i)[0].value = 1
  step(5)
  assert.deepEqual(pressed, [1])
  buttons(i)[0].value = 0
  step()
  aimAtMenu(i, 'back')
  const n = did.back
  press(buttons(i)[0])
  assert.equal(did.back, n + 1)
  aimAtMenu(i, 'close')
  press(buttons(i)[0])
  assert.equal(did.close, i + 1)
  away(i)
}
// Long menus turn pages, with a stick or the arrows, and remember the place.
show({ title: 'Long', rows: page(20) })
const first = () => menu.userData.rects.find((r) => r.row.label)?.row.label
assert(menu.userData.pages > 2)
const height = menu.userData.height
assert.equal(first(), 'Row 0')
right.gamepad.axes[3] = 1
step()
right.gamepad.axes[3] = 0
step()
const second = first()
assert.notEqual(second, 'Row 0')
assert.equal(menu.userData.height, height, 'the glass keeps its size')
aimAtMenu(1, 'later')
press(right.gamepad.buttons[0])
assert.notEqual(first(), second)
aimAtMenu(1, 'earlier')
press(right.gamepad.buttons[0])
assert.equal(first(), second)
show({ title: 'Deeper', rows: page(2) })
assert.equal(first(), 'Row 0')
show({ title: 'Long', rows: page(20), returning: true })
assert.equal(first(), second, 'back to the page it was on')
// Buttons with two parts, choices, switches and steppers.
const heard = []
const ui = sheet()
ui.link('Job', () => heard.push('open'), { quick: { label: 'Start', fn: () => heard.push('start') } })
ui.pick(
  'Speed',
  [
    [1, 'Slow'],
    [2, 'Fast'],
  ],
  1,
  (v) => heard.push(v),
)
ui.toggle('Switch', true, (v) => heard.push(v))
ui.dial('Amount', 3, [1, 2, 3], (v) => heard.push(v))
show({ title: 'Parts', rows: ui.rows })
for (const [name, part] of [
  ['Job', null],
  ['Job', 'quick'],
  ['Speed', 1],
  ['Switch', null],
  ['Amount', 'less'],
]) {
  aimAtMenu(1, name, part)
  press(right.gamepad.buttons[0])
}
assert.deepEqual(heard, ['open', 'start', 2, false, 2])
assert.throws(() => spot('Amount', 'more'), 'nothing to press at the end of the range')
// Close enough to touch, a finger presses once.
show({ title: 'Near', rows: page(3) }, { near: true })
close(world(menu).length(), 0.45, 0.12)
pressed.length = 0
away(1)
step()
const key = spot('Row 2'),
  out = new V(0, 0, 1).transformDirection(menu.matrixWorld)
touch(1, key.clone().addScaledVector(out, 0.06))
touch(1, key)
step(6)
assert.deepEqual(pressed, [2])
away(1)
step()
// Squeeze while pointing at a menu to carry it.
show({ title: 'Carry', rows: page(3) }, { near: false })
const from = world(menu)
aimAtMenu(1, 'Row 0')
sources[1].gripSpace.position.set(0.3, 0.6, -0.4)
step(3)
right.gamepad.buttons[1].value = 1
step()
right.gripSpace.position.x -= 0.3
step(4)
right.gamepad.buttons[1].value = 0
step()
assert(world(menu).x < from.x - 0.1, 'carried')
assert.equal(grab.count, 0)
away(1)
press(left.gamepad.buttons[4])
step(3)
assert(world(menu).distanceTo(from) < 0.02, 'X brings it back')
console.log('Menus: aim, touch, pages, parts, carrying and clearance')

// ------------------------------------------- the map while a menu is open
show({ title: 'Open', rows: page(2) })
const low = world(root).y
touch(1, root.localToWorld(new V(0.2, -0.1, 0.004)))
right.gamepad.buttons[1].value = 1
step()
assert.equal(grab.count, 1, 'the map can be picked up beside a menu')
close(world(root).y, low, 0.02)
right.gripSpace.position.y -= 0.1
step(5)
close(world(root).y, low - 0.1, 0.01)
right.gamepad.buttons[1].value = 0
step(6)
close(world(root).y, low - 0.1, 0.01)
away(1)
show(null)
close(world(root).y, low - 0.1, 0.01)
close(stage.position.y, 0)
press(left.gamepad.buttons[4])
// With one building open, the trigger goes straight to another. Waiting does not.
reset()
g.mode = 'building'
vr.draw({ id: 'x', title: 'Building', desc: '', foot: '', rows: page(1), canClose: true })
step(8)
aim(1, roof(board.buildings[30]), down())
step(12)
assert.deepEqual(did.select, [])
press(right.gamepad.buttons[0])
assert.deepEqual(did.select, [30])
away(1)
board.highlight(-1)
show(null)
console.log('The map can be held, and another roof chosen, with a menu open')

// ------------------------------------------------------------------ the sign
const info = (more) => ({
  now: {
    night: false,
    label: 'Day 1 · 09:14',
    short: 'Day 1 · 09:10',
    people: 5,
    zombies: 5,
    claimed: 1,
    most: 5,
    sky: { key: 'clear', matters: false },
    goods: ['wood', 'stone', 'metal', 'food', 'water'].map((icon) => ({ key: icon, icon, n: 9 })),
  },
  alerts: [],
  step: { text: 'Search the chapel', id: 0, busy: false },
  log: 'Quiet',
  paused: false,
  speed: '1×',
  sleeping: false,
  bell: 0,
  ...more,
})
vr.status(info())
step(6)
assert(sign.visible)
// It stands beyond the far edge, whichever way the map is turned.
for (const turn of [0, 1.5, 3]) {
  root.rotateZ(turn)
  step(6)
  assert(world(sign).z < world(root).z - 0.05, 'behind the map')
}
press(left.gamepad.buttons[4])
step(6)
for (const [name, count] of [
  ['menu', 'menu'],
  ['toggle', 'toggle'],
  ['faster', 'faster'],
  ['bell', 'bell'],
]) {
  const n = did[count]
  aimAtMenu(1, name, null, 'Map sign')
  press(right.gamepad.buttons[0])
  assert.equal(did[count], n + 1, name)
}
aimAtMenu(1, 'message', null, 'Map sign')
press(right.gamepad.buttons[0])
assert.equal(did.visit.at(-1).text, 'Search the chapel')
vr.status(info({ alerts: [{ tone: 'bad', icon: 'heart', text: 'Mae is badly hurt', who: 0 }] }))
step(8)
aimAtMenu(1, 'message', null, 'Map sign')
press(right.gamepad.buttons[0])
assert.equal(did.visit.at(-1).who, 0, 'trouble comes before suggestions')
away(1)
step()
{
  // Each new picture costs part of a frame, so it changes only when it should.
  const watch = pane('Watch face').material.map
  const drawn = () => [sign.material.map.version, watch.version]
  const after = (seconds, more, now) => {
    const n = drawn()
    const v = info(more)
    Object.assign(v.now, now)
    vr.status(v)
    step(Math.round(seconds * 10))
    return drawn().map((v, i) => v - n[i])
  }
  after(4)
  assert.deepEqual(after(4), [0, 0], 'nothing new')
  assert.deepEqual(after(4, {}, { free: 3, armed: 4 }), [0, 0], 'nothing that is on them')
  assert.deepEqual(after(4, {}, { claimed: 2 }), [1, 0], 'the count of buildings')
  after(4)
  // Totals wait for a pause. A dozen kills in three seconds is one new picture.
  let n = 0
  for (let k = 0; k < 12; k++) n += after(0.25, { log: 'Kill ' + k }, { zombies: 40 - k })[0]
  assert(n >= 1 && n <= 2, String(n))
  // Trouble does not.
  after(4)
  const bad = { alerts: [{ tone: 'bad', icon: 'heart', text: 'Ada is badly hurt', who: 0 }] }
  assert.deepEqual(after(0.7, bad), [1, 1])
  // The bell counts down in seconds, then its rest in tens of seconds.
  after(4)
  n = 0
  for (let k = 60; k > 0; k--) n += after(1, { rest: k * 10 })[0]
  assert(n >= 6 && n <= 7, 'redrawn ' + n + ' times in a minute of rest')
  after(4)
}
console.log('The sign shows what matters and its buttons work')

// ------------------------------------------- a list beside what was chosen from it
{
  const details = pane('Details'),
    bar = pane('Resource bar'),
    tip = pane('Tip'),
    heard = [],
    tabs = ['Home', 'Survivors'].map((label, i) => ({
      kind: 'tab',
      label,
      icon: 'people',
      on: !!i,
      tone: '',
      fn: () => heard.push(label),
    })),
    list = sheet(),
    about = sheet()
  for (let k = 0; k < 20; k++) list.link('Person ' + k, () => heard.push(k), { icon: 'people' })
  for (let k = 0; k < 20; k++) about.act('Order ' + k, () => heard.push('order ' + k))
  about.stat('Food', { icon: 'food', tag: '5' })
  const left = { id: 'list', title: 'Survivors', desc: '', foot: '', rows: list.rows, tabs, canClose: true }
  show({ ...left, title: 'Survivors' })
  assert(menu.visible && !details.visible)
  const alone = world(menu)
  show({ title: 'Mae', rows: about.rows, list: { ...left, returning: true } })
  assert(details.visible && bar.visible && !sign.visible, 'the bar stays while a menu is open')
  assert(world(menu).distanceTo(alone) < 0.01, 'the list has not moved')
  assert(world(details).x > world(menu).x + 0.3)
  for (const m of [menu, details])
    assert(
      new V(0, 0, 1).transformDirection(m.matrixWorld).dot(world(m).negate().normalize()) > 0.95,
      'each page faces the player',
    )
  for (const [name, on] of [
    ['Person 1', 'Alderwick hologram'],
    ['Order 1', 'Details'],
    ['Home', 'Alderwick hologram'],
  ]) {
    aimAtMenu(1, name, null, on)
    press(right.gamepad.buttons[0])
  }
  assert.deepEqual(heard, [1, 'order 1', 'Home'])
  // Each page turns by itself.
  const top = (m) => m.userData.rects.find((r) => /^(Person|Order)/.test(r.row.label))?.row.label
  const was = top(menu)
  aimAtMenu(1, 'later', null, 'Details')
  press(right.gamepad.buttons[0])
  assert.notEqual(top(details), 'Order 0')
  assert.equal(top(menu), was)
  // The dot resting on something says what it is, and never covers it.
  away(1)
  step(2)
  aimAtMenu(1, 'Survivors')
  step(4)
  assert(!tip.visible, 'not straight away')
  step(8)
  assert(tip.visible)
  assert(printed.some((l) => /Everybody you have/.test(l)))
  const target = spot('Survivors'),
    at = tip.worldToLocal(target.clone())
  assert(Math.abs(at.y) > tip.userData.tall / 2, 'clear of what it is about')
  const n = heard.length
  away(1)
  step(2)
  assert(!tip.visible)
  // A reading can be asked about but not pressed.
  show({ title: 'Reading', rows: about.rows.slice(-1), list: { ...left, returning: true } })
  aimAtMenu(1, 'Food', null, 'Details')
  step(10)
  assert(tip.visible)
  press(right.gamepad.buttons[0])
  assert.equal(heard.length, n)
  // Pressing the bar opens what it counts.
  away(1)
  show(null)
  aimAtMenu(1, 'Survivors', null, 'Resource bar')
  press(right.gamepad.buttons[0])
  assert.equal(did.visit.at(-1).page, 'crew')
  away(1)
  step(30)
  // It is redrawn at once when something runs low, and otherwise seldom.
  const drawn = () => bar.material.map.version
  let v = drawn()
  for (let k = 0; k < 20; k++) {
    const next = info()
    next.now.goods[4].n = 50 - k
    vr.status(next)
    step(1)
  }
  assert(drawn() - v <= 1, 'counts wait')
  step(30)
  v = drawn()
  const dry = info()
  dry.now.goods[4].tone = 'bad'
  vr.status(dry)
  step(2)
  assert.equal(drawn(), v + 1)
  vr.status(info())
  step(30)
}
console.log('A list stays beside its details, tips explain, and the bar is always there')

// ------------------------------------------------------------------- the wrist
for (const [side, hand] of [
  [0, left],
  [1, right],
]) {
  g.watch = { ...g.watch, side }
  const glance = pane('Wrist glance'),
    face = pane('Watch face')
  hand.gripSpace.position.set(side ? 0.1 : -0.1, -0.15, -0.42)
  hand.gripSpace.orientation.identity()
  step(8)
  // Turn the wrist until the watch looks at the player, then away again.
  const to = world(face).negate().normalize(),
    from = new V(0, 0, 1).applyQuaternion(face.getWorldQuaternion(new Q()))
  hand.gripSpace.orientation.copy(new Q().setFromUnitVectors(from, to))
  step(10)
  assert(glance.visible && glance.material.opacity === 1, 'opens for wrist ' + side)
  assert(world(glance).y > world(face).y + 0.03, 'over the watch, not on it')
  const n = glance.material.map.version
  step(40)
  assert.equal(glance.material.map.version, n, 'drawn once while nothing changes')
  g.mode = 'overview'
  step(10)
  assert(!glance.visible, 'not beside a menu')
  g.mode = ''
  step(10)
  assert(glance.visible)
  hand.gripSpace.orientation.premultiply(new Q().setFromAxisAngle(new V(0, 1, 0), Math.PI))
  step(10)
  assert(!glance.visible, 'and closes when the wrist turns away')
  away(side)
  step(2)
}
g.watch = { ...g.watch, side: 0 }
step(2)
console.log('Turning either wrist opens the glance, and turning it back closes it')

// ---------------------------------------------------------------- thumbsticks
const at = () => ({ x: root.position.x, s: root.scale.x, q: root.quaternion.clone() })
let was = at()
right.gamepad.axes[3] = -1
step(5)
right.gamepad.axes[3] = 0
assert(at().s > was.s * 1.4, 'zoom')
was = at()
right.gamepad.axes[2] = 1
step(5)
right.gamepad.axes[2] = 0
assert(at().q.angleTo(was.q) > 0.3, 'turn')
was = at()
left.gamepad.axes[2] = 1
step(5)
assert(at().x > was.x + 0.1, 'slide')
step(200)
left.gamepad.axes[2] = 0
assert(root.position.distanceTo(new V()) < 1.9, 'never out of reach')
right.gamepad.axes[3] = -1
// It does not stop dead at the largest size, but slows down on the way there.
const grown = []
for (let i = 0; i < 80; i++) {
  const from = root.scale.x
  step()
  if (root.scale.x > from) grown.push(Math.log(root.scale.x / from))
}
assert(grown.at(-2) < grown[0] / 2, 'easy to a halt')
right.gamepad.axes[3] = 0
close(root.scale.x, grab.max, 1e-3)
did.lefty = true
was = at()
left.gamepad.axes[2] = 1
step(5)
left.gamepad.axes[2] = 0
assert(at().q.angleTo(was.q) > 0.3, 'the left stick turns it for a left-handed player')
did.lefty = false
was = at()
right.gamepad.axes[2] = 0.1
step(5)
right.gamepad.axes[2] = 0
assert(at().q.angleTo(was.q) < 1e-6, 'a worn stick does not drift')
press(left.gamepad.buttons[4])
close(root.scale.x, FIT)
console.log('Thumbsticks turn, zoom and slide within reach')

// ------------------------------------------------------- the system menu, sleep
aim(1, roof(b), down())
step()
frame.session.visibilityState = 'hidden'
step()
assert(!scene.getObjectByName('Right finger laser').visible)
assert(!ctrl.hands[1].tracked)
frame.session.visibilityState = 'visible'
step()
assert(ctrl.hands[1].tracked)
// Every number stays finite when the head looks straight down.
head.orientation.setFromAxisAngle(new V(1, 0, 0), -Math.PI / 2)
show({ title: 'Down', rows: page(3) })
press(left.gamepad.buttons[4])
step(3)
for (const o of [menu, sign, root]) assert(o.matrixWorld.elements.every(Number.isFinite))
console.log('Hidden sessions and looking straight down are safe')
