import * as T from './three.mjs'
import { makeHand, jointNames } from './hands.mjs'
import { followGrip, heading } from './surface.mjs'
import { W, H, U, FIT, WHOLE } from './layout.mjs'

const $ = (id) => document.getElementById(id),
  up = new T.Vector3(0, 1, 0)
const base = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -0.74),
  // Close up it lies flatter, so that the far side does not rise over the menu.
  flatter = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -1.05)
export const offsets = [
  [5, -10, 35, -24, -9, 10],
  [-5, 10, 50, -24, 9, -10],
]
const DEAD = 0.18,
  // A hand passing in front of the other is lost for a frame or two. It has not
  // let go of anything until it has been gone this long.
  LOST = 350
// The map slows down on its way to a limit and comes to rest there.
const ease = (left) => T.MathUtils.clamp(left / 0.3, 0.06, 1)
const bend = (x) => (Math.abs(x) < DEAD ? 0 : (Math.sign(x) * (Math.abs(x) - DEAD)) / (1 - DEAD))
export function controllers(scene, camera, renderer, board, grab, index, bell, ui) {
  const hands = ['left', 'right'].map((side, i) => {
    const mount = new T.Group(),
      hand = makeHand(side)
    scene.add(mount)
    mount.add(hand.root)
    mount.visible = false
    const cursor = new T.Mesh(
      new T.SphereGeometry(0.007, 10, 6),
      new T.MeshBasicMaterial({ color: 0x49ffd8 }),
    )
    cursor.visible = false
    scene.add(cursor)
    return {
      mount,
      hand,
      cursor,
      point: new T.Vector3(),
      tip: new T.Vector3(i ? -0.014 : 0.014, -0.008, -0.052),
      grip: 0,
      aiming: false,
      source: null,
      buttons: [false, false, false],
      locked: false,
      tracked: false,
      // Out of sight for a moment, with something still in it.
      waiting: false,
      seen: 0,
      bare: false,
      // Turned to the player's face, where a pinch belongs to the headset.
      palm: false,
      carrying: false,
      holding: false,
      steering: false,
      flick: 0,
      joints: new Float32Array(16 * jointNames.length),
      // A short tap you can feel. Bare hands have nothing to shake.
      buzz(strength, ms) {
        const motor = this.source?.gamepad?.hapticActuators?.[0]
        if (ui.vibrate() && motor?.pulse) motor.pulse(strength, ms)?.catch?.(() => {})
      },
      // Two short ones: that cannot be done.
      refuse() {
        this.buzz(0.5, 16)
        setTimeout(() => this.buzz(0.5, 16), 90)
      },
    }
  })
  const yaw = new T.Quaternion(),
    forward = new T.Vector3(),
    origin = new T.Vector3(),
    viewerQ = new T.Quaternion(),
    normal = new T.Vector3(),
    right = new T.Vector3(),
    ahead = new T.Vector3(),
    pivot = new T.Vector3(),
    arm = new T.Vector3(),
    spin = new T.Quaternion()
  let spawn = true
  // Whatever it was doing, this hand has stopped.
  function drop(h, i) {
    grab.release(i)
    h.aiming = h.down = h.carrying = h.holding = h.waiting = false
    h.was = true
    h.source = null
    h.buttons.fill(false)
  }
  function clear() {
    hands.forEach(drop)
    for (const h of hands) h.mount.visible = h.cursor.visible = h.locked = h.tracked = false
  }
  function start() {
    clear()
    spawn = true
  }
  // A left-handed player has the sticks and buttons of the two controllers swapped.
  const as = (i) => (ui.lefty?.() ? 1 - i : i)
  function button(i, j) {
    if (!i && !j) {
      spawn = true
      grab.clear()
      hands.forEach((h) => (h.locked = true))
      ui.recenter()
    } else if (j) {
      if (i) ui.back()
      else ui.quick?.()
    } else if (i) bell()
  }
  // Bring one part of the map in front of the player, at a size to work on. It
  // slides there over the next few frames, unless somebody takes hold of it.
  let bring = null
  function focus(x, y, wide, deep) {
    const scale = Math.min(0.52 / (wide * U), 0.36 / (deep * U))
    bring = { x, y, scale: T.MathUtils.clamp(scale, FIT, grab.max), to: null }
  }
  function slideOver(dt) {
    if (!bring.to) {
      heading(viewerQ, forward)
      yaw.setFromAxisAngle(up, Math.atan2(-forward.x, -forward.z))
      const turn = yaw.clone().multiply(flatter),
        to = new T.Vector3((W / 2 - bring.x) * U, (bring.y - H / 2) * U, 0)
          .multiplyScalar(bring.scale)
          .applyQuaternion(turn)
      bring.to = to.add(pivot.set(0, -0.36, -0.5).applyQuaternion(yaw)).add(origin)
      bring.turn = turn
      bring.left = 0.9
    }
    bring.left -= dt
    const t = bring.left > 0 && !ui.calm?.() ? 1 - Math.exp(-dt * 9) : 1
    board.position.lerp(bring.to, t)
    board.quaternion.slerp(bring.turn, t)
    board.scale.setScalar(board.scale.x + (bring.scale - board.scale.x) * t)
    board.updateMatrixWorld()
    if (t === 1) bring = null
  }
  const matrix = (i) => (hands[i].tracked || hands[i].waiting ? hands[i].hand.root.matrixWorld : null),
    busy = (i) => grab.slots[i].held || hands[i].carrying || !!ui.drawing?.(i)
  // Thumbsticks turn, zoom and slide the map, so one hand is enough. With a
  // menu open they turn its pages instead.
  function sticks(i, h, dt, now) {
    const axes = h.source.gamepad.axes || [],
      x = bend(axes[2] ?? 0),
      y = bend(axes[3] ?? 0)
    if (ui.menu?.()) {
      if (Math.abs(y) < 0.35) h.flick = 0
      else if (now >= h.flick) {
        ui.turnPage?.(Math.sign(y))
        h.flick = now + (h.flick ? 260 : 420)
      }
      return
    }
    if ((!x && !y) || !ui.map() || grab.count) return
    hands[0].steering = hands[1].steering = true
    bring = null
    normal.set(0, 0, 1).applyQuaternion(board.quaternion)
    if (as(i)) {
      // Turn about the middle of the map, zoom towards whatever the dot is on.
      if (Math.abs(x) > Math.abs(y))
        board.quaternion.premultiply(spin.setFromAxisAngle(normal, -x * 1.5 * dt)).normalize()
      else {
        const was = board.scale.x,
          left = Math.log(y > 0 ? was / grab.min : grab.max / was),
          scale = T.MathUtils.clamp(was * Math.exp(-y * 1.3 * dt * ease(left)), grab.min, grab.max)
        pivot.copy(ui.aim?.(i) || board.position)
        board.position
          .sub(pivot)
          .multiplyScalar(scale / board.scale.x)
          .add(pivot)
        board.scale.setScalar(scale)
      }
    } else {
      right.set(1, 0, 0).applyQuaternion(viewerQ)
      right.addScaledVector(normal, -right.dot(normal)).normalize()
      ahead.crossVectors(normal, right)
      // Never let it wander off out of reach.
      const limit = 1.1 + 0.25 * board.scale.x
      arm.subVectors(board.position, origin)
      pivot.copy(right).multiplyScalar(x).addScaledVector(ahead, -y)
      const going = pivot.dot(arm) > 0 ? ease(limit - arm.length()) : 1
      board.position.addScaledVector(pivot, 0.4 * dt * going)
      arm.subVectors(board.position, origin)
      if (arm.length() > limit) board.position.copy(origin).add(arm.setLength(limit))
    }
    board.updateMatrixWorld()
  }
  function bareHand(h, src, frame, space) {
    const list = (h.spaces = h.owner === src.hand ? h.spaces : [...src.hand.values()])
    h.owner = src.hand
    if (list.length !== jointNames.length || !frame.fillPoses?.(list, space, h.joints)) return false
    return h.joints.every(Number.isFinite)
  }
  function xr(frame, now, dt) {
    const space = renderer.xr.getReferenceSpace(),
      view = frame.getViewerPose(space)
    // Under the headset's own menu, the hands belong to that.
    if (!view || frame.session.visibilityState !== 'visible') {
      clear()
      ui.hidePointers?.()
      return
    }
    const t = view.transform,
      q = t.orientation
    viewerQ.set(q.x, q.y, q.z, q.w)
    origin.copy(t.position)
    hands[0].tracked = hands[1].tracked = false
    for (const src of frame.session.inputSources) {
      const i = src.handedness === 'left' ? 0 : src.handedness === 'right' ? 1 : -1
      // Some browsers list a hand and a controller for the same side at once.
      if (i < 0 || hands[i].tracked || !src.gripSpace || !(src.gamepad || src.hand)) continue
      const pose = frame.getPose(src.gripSpace, space)
      if (!pose) continue
      const h = hands[i],
        b = src.gamepad?.buttons || [],
        m = h.mount
      if (src.hand && !bareHand(h, src, frame, space)) continue
      const other = h.source !== src,
        again = !other && h.waiting
      if (other) {
        drop(h, i)
        h.locked = (b[1]?.value || 0) > 0.32
        h.buttons.fill(true)
      }
      followGrip(m, pose.transform, dt, other || again || dt > 0.08)
      h.tracked = m.visible = true
      h.waiting = false
      h.seen = now
      h.source = src
      h.bare = !!src.hand
      let trigger, thumb, closing
      if (h.bare) {
        m.updateMatrixWorld()
        h.hand.follow(h.joints)
        h.grip = h.hand.squeeze()
        thumb = false
        // The headset says when a pinch has closed. A half-open hand already
        // reads as most of one, so the number by itself would press too soon.
        closing = (b[0]?.value ?? h.hand.pinch()) > 0.4
        trigger = b[0] ? +(b[0].pressed || b[0].value > 0.94) : h.hand.pinch()
        // A closing fist brings the thumb and finger together too.
        if (h.grip > 0.6) trigger = 0
        h.palm = h.hand.palmTo(origin) > (h.palm ? 0.6 : 0.72)
        if (h.palm) {
          trigger = 0
          h.was = true
        }
        // The menu gesture is on 4, and thumb swipes left and right on 5 and 6.
        for (let j = 0; j < 3; j++) {
          const on = !!b[j + 4]?.pressed
          if (on && !h.buttons[j]) j ? ui.turnPage?.(j > 1 ? 1 : -1) : ui.back()
          h.buttons[j] = on
        }
      } else {
        h.palm = false
        for (let j = 0; j < 2; j++) {
          const pressed = !!b[j + 4]?.pressed
          if (pressed && !h.buttons[j]) button(as(i), j)
          h.buttons[j] = pressed
        }
        h.grip = b[1]?.value || 0
        thumb = !!(b[3]?.touched || b[3]?.pressed)
        trigger = b[0]?.value || 0
        closing = trigger > 0.12
      }
      h.edge = !h.down && h.grip >= 0.55
      h.down = h.grip >= 0.55 || (h.down && h.grip >= 0.32)
      h.aiming = h.down && thumb && !grab.slots[i].held
      // Trigger clicks are independent of the visible hand. The index always points.
      h.trigger = trigger >= 0.55 || (h.was && trigger >= 0.32)
      h.click = h.trigger && !h.was
      h.was = h.trigger
      // On its way to a press, which always tugs at the hand a little.
      h.closing = closing && !h.trigger
      if (!h.bare) h.hand.pose(0, h.grip, thumb ? 1 : 0, offsets[i])
      h.hand.root.updateWorldMatrix(true, false)
      if (again) {
        grab.rejoin(i, h.hand.root.matrixWorld)
        if (h.carrying) ui.carry(i, h.hand.root.matrixWorld, 'again')
      }
    }
    if (spawn) {
      heading(viewerQ, forward)
      yaw.setFromAxisAngle(up, Math.atan2(-forward.x, -forward.z))
      board.position.set(0, -0.25, -0.455).applyQuaternion(yaw).add(origin)
      board.quaternion.copy(yaw).multiply(base)
      board.scale.setScalar(FIT)
      spawn = false
      bring = null
    }
    if (bring) {
      if (grab.count) bring = null
      else slideOver(dt)
    }
    for (let i = 0; i < 2; i++) {
      const h = hands[i]
      h.cursor.visible = false
      if (!h.tracked) {
        h.waiting = !!h.source && busy(i) && now - h.seen < LOST
        if (!h.waiting) drop(h, i)
        h.mount.visible = h.waiting
      } else if (h.grip < 0.32) {
        grab.release(i)
        h.locked = false
      }
    }
    grab.move(matrix(0), matrix(1))
    hands[0].steering = hands[1].steering = false
    for (let i = 0; i < 2; i++)
      if (hands[i].tracked && !hands[i].bare && hands[i].source.gamepad) sticks(i, hands[i], dt, now)
    // Squeeze close to the map to pick it up, with or without a menu open.
    // Squeeze while pointing at a menu to move that somewhere better instead.
    for (let i = 0; i < 2; i++) {
      const h = hands[i],
        slot = grab.slots[i],
        p = h.cursor.position
      if (h.tracked && h.edge && !h.carrying) {
        if (h.bare) h.hand.grasp(h.point)
        else h.point.copy(h.tip).applyMatrix4(matrix(i))
        const close = ui.map() && !h.locked && index.nearest(h.point, h.bare ? 0.07 : 0.046, p)
        h.carrying = !close && !!ui.menu?.() && !hands[1 - i].carrying && !!ui.carry?.(i, matrix(i), true)
        if (h.carrying || (close && grab.begin(i, matrix(i), p))) h.buzz(0.25, 26)
      } else if (h.carrying) {
        if (h.tracked && h.down) ui.carry(i, matrix(i), false)
        else if (!h.waiting) h.carrying = false
      }
      h.holding = slot.held
      h.cursor.visible = slot.held
      if (slot.held) p.copy(slot.local).applyMatrix4(board.matrixWorld)
    }
    ui.frame(hands, view, frame, space, grab.count, now, index, dt)
  }
  return { xr, start, clear, hands, focus }
}
// `rest` says where the map goes home to: a place on it, and how big it is there.
export function pointerControls(
  canvas,
  camera,
  root,
  grab,
  tap,
  hover,
  centre = () => [0, 0],
  rest = () => ({ x: W / 2, y: H / 2, scale: WHOLE }),
  // Whatever is being put down in the open field. It has the first finger to
  // itself, and a second one moves the map as usual.
  pen = { on: () => false },
) {
  const ray = new T.Raycaster(),
    uv = new T.Vector2(),
    p = new T.Vector3(),
    plane = new T.Plane(new T.Vector3(0, 0, 1), 0)
  const records = [0, 1].map(() => ({ id: null, m: new T.Matrix4(), point: new T.Vector3(), angle: 0 }))
  function point(e) {
    const r = canvas.getBoundingClientRect()
    uv.set((2 * (e.clientX - r.left)) / r.width - 1, 1 - (2 * (e.clientY - r.top)) / r.height)
    ray.setFromCamera(uv, camera)
    return ray.ray.intersectPlane(plane, p)
  }
  function labels() {
    $('scale').textContent = Math.round((root.scale.x / WHOLE) * 100) + '%'
  }
  function clear() {
    if (stroke) pen.end(false)
    stroke = null
    hover(null)
    grab.clear()
    for (const rec of records) rec.id = null
  }
  function settle({ x, y, scale }) {
    root.rotation.set(0, 0, 0)
    root.scale.setScalar(scale)
    root.position.set((W / 2 - x) * U * scale, (y - H / 2) * U * scale, 0)
    labels()
  }
  function home() {
    clear()
    settle(rest())
  }
  // Pressed again when it is there already, the button shows the whole map.
  function away() {
    const was = root.matrix.clone()
    home()
    root.updateMatrix()
    if (root.matrix.elements.every((v, i) => Math.abs(v - was.elements[i]) < 1e-4))
      settle({ x: W / 2, y: H / 2, scale: WHOLE })
  }
  function zoom(step, center) {
    clear()
    const scale = Math.min(grab.max, Math.max(grab.min, root.scale.x * step))
    root.position
      .sub(center)
      .multiplyScalar(scale / root.scale.x)
      .add(center)
    root.scale.setScalar(scale)
    labels()
  }
  // The buttons zoom about the middle of what can be seen beside any menu.
  const middle = () => {
    ray.setFromCamera(uv.set(...centre()), camera)
    return (ray.ray.intersectPlane(plane, p) || root.position).clone()
  }
  function move() {
    grab.move(records[0].id === null ? null : records[0].m, records[1].id === null ? null : records[1].m)
    labels()
  }
  canvas.oncontextmenu = (e) => e.preventDefault()
  let stroke = null
  canvas.onpointerdown = (e) => {
    if (stroke) {
      const first = stroke
      stroke = null
      pen.end(false)
      take(first)
    } else if (pen.on() && e.button === 0 && !e.shiftKey && !grab.count && point(e) && pen.begin(p)) {
      stroke = { ...pick(e), at: p.clone() }
      canvas.setPointerCapture(e.pointerId)
      return
    }
    take(e)
  }
  const pick = ({ pointerId, clientX, clientY, button, shiftKey, pointerType }) => ({
    pointerId,
    clientX,
    clientY,
    button,
    shiftKey,
    pointerType,
  })
  function take(e) {
    const i = records.findIndex((a) => a.id === null)
    if (i < 0 || !point(e)) return
    root.updateWorldMatrix(true, false)
    const a = records[i]
    a.point.copy(p)
    const local = root.worldToLocal(p)
    if (Math.abs(local.x) > (W * U) / 2 + 0.004 || Math.abs(local.y) > (H * U) / 2 + 0.004) return
    a.m.makeTranslation(a.point)
    if (!grab.begin(i, a.m, a.point)) return
    a.id = e.pointerId
    a.startX = e.clientX
    a.startY = e.clientY
    a.tap = e.button === 0
    if (grab.count > 1) records.forEach((r) => (r.tap = false))
    a.turn = e.button === 2 || e.shiftKey
    hover(a.tap ? ray : null, e)
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointerleave = () => hover(null)
  canvas.onpointermove = (e) => {
    if (stroke?.pointerId === e.pointerId) {
      Object.assign(stroke, pick(e))
      if (point(e)) pen.move(p, e)
      return
    }
    const a = records.find((b) => b.id === e.pointerId)
    if (!point(e)) return
    if (!a) {
      if (!grab.count) hover(ray, e)
      return
    }
    if (Math.hypot(e.clientX - a.startX, e.clientY - a.startY) > 6) a.tap = false
    if (!a.tap) hover(null)
    if (a.turn) a.m.makeRotationZ((a.startX - e.clientX) * 0.011).setPosition(a.point)
    else a.m.makeTranslation(p)
    move()
  }
  canvas.onpointerup =
    canvas.onpointercancel =
    canvas.onlostpointercapture =
      (e) => {
        if (stroke?.pointerId === e.pointerId) {
          stroke = null
          pen.end(e.type === 'pointerup')
          return
        }
        const i = records.findIndex((b) => b.id === e.pointerId)
        if (i < 0) return
        hover(null)
        if (records[i].tap && e.type === 'pointerup' && point(e)) tap(ray)
        records[i].id = null
        grab.release(i)
      }
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      if (point(e)) zoom(Math.exp(-e.deltaY * 0.0014), p.clone())
    },
    { passive: false },
  )
  $('more').onclick = () => zoom(1.2, middle())
  $('less').onclick = () => zoom(1 / 1.2, middle())
  $('rotate').onclick = () => {
    clear()
    root.rotateZ(-Math.PI / 6)
  }
  $('home').onclick = away
  return { clear, home, labels }
}
