// A headset made of numbers: two controllers or two bare hands, a head, and the
// real map, menus and pointing code. Nothing is drawn.
import { W, H, U } from '../layout.mjs'
import * as T from '../three.mjs'
import { immersive } from '../xr.mjs'
import { controllers } from '../controls.mjs'
import { MapGrab, SurfaceIndex } from '../surface.mjs'
import { buildBoard } from '../board.mjs'
import { jointNames } from '../hands.mjs'
import { brush } from '../brush.mjs'
import { blank } from '../field.mjs'

export const printed = []
global.document = {
  createElement: () => ({
    getContext: () =>
      new Proxy({}, { get: (o, k) => (k === 'fillText' ? (text) => printed.push(text) : () => {}) }),
  }),
}
const V = T.Vector3,
  Q = T.Quaternion
export const scene = new T.Scene(),
  board = buildBoard(),
  root = board.root
scene.add(root)
const level = () => [0, 0, 0, 0, 0, 0]
// Everything the game would tell the headset code, and everything it was told.
export const g = {
  live: true,
  mode: '',
  xr: true,
  id: -1,
  watch: { v: level(), side: 0 },
  lasers: [level(), level()],
  setup: null,
  dwell: true,
  near: false,
}
export const did = {
  select: [],
  cue: [],
  back: 0,
  quick: 0,
  close: 0,
  menu: 0,
  bell: 0,
  toggle: 0,
  faster: 0,
  visit: [],
  recentre: 0,
  sent: [],
  world: 0,
  lefty: false,
}
export const paint = brush(root, {
  state: blank,
  send: (command) => did.sent.push(command),
  cue: (name) => did.cue.push(name),
})
const spotOn = new V()
export const vr = immersive(scene, board, {
  look: () => g,
  describe: (id) => ({
    title: 'Building ' + id,
    line: 'Quiet',
    rank: '',
    icon: 'site',
    tint: '#fff',
    tone: '',
  }),
  cue: (name) => did.cue.push(name),
  back: () => did.back++,
  quick: () => did.quick++,
  close: () => did.close++,
  select(id) {
    did.select.push(id)
    board.highlight(id)
  },
  visit: (a) => did.visit.push(a),
  world: () => did.world++,
  brush: paint,
  toMap(at) {
    root.worldToLocal(spotOn.copy(at))
    return [spotOn.x / U + W / 2, H / 2 - spotOn.y / U]
  },
  menu: () => did.menu++,
  bell: () => did.bell++,
  toggle: () => did.toggle++,
  faster: () => did.faster++,
})
export const grab = new MapGrab(root)
const buttons = () => Array.from({ length: 10 }, () => ({ value: 0, pressed: false }))
export const sources = ['left', 'right'].map((handedness, i) => ({
  handedness,
  gamepad: { buttons: buttons(), axes: [0, 0, 0, 0] },
  gripSpace: { position: new V(i ? 1 : -1, 0, -0.3), orientation: new Q() },
}))
export const head = { position: new V(), orientation: new Q() }
export const frame = {
  session: { visibilityState: 'visible', inputSources: sources },
  getViewerPose: () => ({ transform: head }),
  getPose: (transform) => ({ transform }),
  fillPoses(list, space, out) {
    list.forEach((m, i) => m.toArray(out, i * 16))
    return true
  },
}
export const index = new SurfaceIndex(root, board.colliders, 0.026)
export const ctrl = controllers(
  scene,
  new T.PerspectiveCamera(),
  { xr: { getReferenceSpace: () => ({}) } },
  root,
  grab,
  index,
  () => did.bell++,
  {
    frame: vr.frame,
    map: () => g.live && !g.setup,
    menu: () => !!g.mode,
    adjust: () => (did.adjust = (did.adjust || 0) + 1),
    back: () => did.back++,
    quick: () => did.quick++,
    recenter() {
      did.recentre++
      vr.reset(true)
    },
    aim: vr.aim,
    drawing: vr.drawing,
    turnPage: vr.turnPage,
    carry: vr.carry,
    hidePointers: vr.hidePointers,
    vibrate: () => false,
    lefty: () => did.lefty,
  },
)
let time = 0
export function step(n = 1, ms = 100) {
  for (let i = 0; i < n; i++) ctrl.xr(frame, (time += ms), ms / 1000)
}
// Frames as quick as the real thing, for anything that has to do with time.
export const quick = (n = 1) => step(n, 14)
export function press(b) {
  b.pressed = true
  b.value = 1
  step()
  b.pressed = false
  b.value = 0
  step()
}
// Show a menu the way the game does, then let the map settle out of its way.
export function show(view, more = {}) {
  g.mode = view ? 'overview' : ''
  Object.assign(g, more)
  vr.reset()
  vr.draw(
    view
      ? { id: view.title, title: '', desc: '', foot: '', rows: [], canBack: true, canClose: true, ...view }
      : null,
    g.setup,
  )
  step(8)
}
export const pane = (name) => scene.getObjectByName(name)
export const world = (o) => o.getWorldPosition(new V())
// The middle of a control on any pane, found by its words or its name.
export function spot(name, part = null, on = 'Alderwick hologram') {
  const mesh = pane(on),
    { rects, width, tall, pixels, height } = mesh.userData
  const r = rects.find((r) => (r.row.label ?? r.row) === name && (r.part ?? null) === part)
  if (!r) throw Error('No ' + name + ' among ' + rects.map((r) => r.row.label ?? r.row))
  mesh.updateWorldMatrix(true, false)
  return mesh.localToWorld(
    new V(width * ((r.x + r.w / 2) / pixels - 0.5), tall * (0.5 - (r.y + r.h / 2) / height), 0),
  )
}
export const roof = (b, up = 0) =>
  root.localToWorld(new V((b.x - W / 2) * U, (H / 2 - b.y) * U, (b.height * up * U) / 3))
export const down = () => new V(0, 0, -1).transformDirection(root.matrixWorld)
// Native Quest aim: the browser gives a ray that does not depend on the fingers.
export function aim(i, at, way, away = 0.25) {
  sources[i].targetRaySpace = {
    position: at.clone().addScaledVector(way, -away),
    orientation: new Q().setFromUnitVectors(new V(0, 0, -1), way),
  }
}
export function aimAtMenu(i, name, part, on) {
  const at = spot(name, part, on)
  aim(i, at, new V(0, 0, -1).transformDirection(pane(on || 'Alderwick hologram').matrixWorld))
}
// Move a hand so its index fingertip lands exactly on a point.
export function touch(i, at) {
  for (let n = 0; n < 3; n++) {
    const tip = ctrl.hands[i].hand.indexTip(new V())
    sources[i].gripSpace.position.add(at.clone().sub(tip))
    step(1, 40)
  }
}
export const away = (i) => {
  sources[i].gripSpace.position.set(i ? 1 : -1, 0, -0.3)
  sources[i].gripSpace.orientation.identity()
  delete sources[i].targetRaySpace
}

// A bare right hand lying palm down, fingers towards -Z, as WebXR reports it.
// close: 0 to 1 for each finger from thumb to little finger.
export function joints(origin, close = [0, 0, 0, 0, 0], pinch = 0) {
  const at = {}
  at.wrist = new V(0, 0, 0)
  const names = ['thumb', 'index', 'middle', 'ring', 'pinky']
  names.forEach((name, f) => {
    const x = [-0.035, -0.025, 0, 0.02, 0.038][f],
      bones = f ? [0.035, 0.055, 0.04, 0.025, 0.02] : [0.03, 0.035, 0.03, 0.022],
      parts = jointNames.filter((n) => n.startsWith(name))
    let bend = 0
    const p = new V(x * 0.5, 0, f ? 0 : 0.01)
    parts.forEach((part, k) => {
      if (k > (f ? 1 : 0)) bend += close[f] * 1.45
      p.add(new V(k ? 0 : x * 0.5, -Math.sin(bend) * bones[k], -Math.cos(bend) * bones[k]))
      at[part] = p.clone()
    })
  })
  if (pinch) at['thumb-tip'].lerp(at['index-finger-tip'].clone().add(new V(0, -0.008, 0)), pinch)
  return jointNames.map((n) => new T.Matrix4().setPosition(at[n].add(origin)))
}
export function bare(i, matrices) {
  const s = sources[i]
  s.hand ??= new Map()
  s.hand.values = () => matrices
  s.hand = new Proxy(s.hand, {})
  Object.defineProperty(s, 'hand', { value: { values: () => matrices }, configurable: true, writable: true })
}
export const gloves = (i) => delete sources[i].hand
export { T, V, Q }
ctrl.start()
step()
