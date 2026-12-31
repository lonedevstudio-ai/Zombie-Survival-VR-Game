// The headset: a menu on glass, a sign above the map, a name tag over the roof
// you point at, and a watch. Every surface uses the same dot, touch and press.
import { SPOT } from './harvest.mjs'
import * as T from './three.mjs'
import { fingerLaser } from './laser.mjs'
import { paintMenu, paintSign, paintTag, paintWatch, SIGN, TAG, WIDE, paintFeed, FEED } from './hologram.mjs'
import { drawReadout } from './readout.mjs'
import { press, visible } from './rows.mjs'

const NEAR = 0.45,
  FAR = 1,
  // The menu fills about 41 degrees however far away it is.
  ANGLE = 1.9
export function immersive(scene, board, ui) {
  const v = () => new T.Vector3(),
    p = v(),
    q = v(),
    eye = v(),
    sideways = v(),
    ahead = v(),
    normal = v(),
    rot = new T.Quaternion(),
    turn = new T.Quaternion(),
    look = new T.Matrix4(),
    upright = v().set(0, 1, 0)
  function pane(name, width, tall, pixels, height, order) {
    const canvas = document.createElement('canvas')
    canvas.width = pixels
    canvas.height = height
    const tex = new T.CanvasTexture(canvas)
    tex.colorSpace = T.SRGBColorSpace
    // Small text swims without mipmaps as the head moves.
    tex.generateMipmaps = true
    tex.minFilter = T.LinearMipmapLinearFilter
    tex.anisotropy = 4
    const mesh = new T.Mesh(
      new T.PlaneGeometry(width, tall),
      // Depth is tested, so a hand in front of the glass looks in front of it.
      new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }),
    )
    mesh.name = name
    mesh.renderOrder = order
    mesh.visible = false
    scene.add(mesh)
    const glass = {
      mesh,
      c: canvas.getContext('2d'),
      tex,
      width,
      tall,
      pixels,
      height,
      rects: [],
      idle: false,
    }
    mesh.userData = glass
    return glass
  }
  const panel = pane('Alderwick hologram', 0.4, 0.4, WIDE, WIDE, 110),
    sign = pane('Map sign', 0.4, (0.4 * SIGN.height) / SIGN.width, SIGN.width, SIGN.height, 108),
    feed = pane(
      'Alert feed',
      0.4,
      (0.4 * FEED.row * FEED.most) / FEED.width,
      FEED.width,
      FEED.row * FEED.most,
      109,
    ),
    tag = pane('Name tag', 0.16, 0.04, TAG.width, TAG.height, 112),
    readout = pane('Alignment reference', 0.4, 0.4, 1024, 1024, 110),
    face = pane('Watch face', 0.054, 0.054, 256, 256, 60)
  readout.idle = true
  // A separate presentation transform leaves the user's map pose and scale intact.
  const stage = new T.Group()
  stage.name = 'Map clearance'
  scene.add(stage)
  stage.add(board.root)
  // The page shows the same alignment sheet when it is open there.
  const sheet = readout.tex.image
  sheet.id = 'alignment'
  sheet.hidden = true
  sheet.setAttribute?.('role', 'img')
  sheet.setAttribute?.('aria-label', 'Current position and angle of both aiming dots and the watch')
  document.body?.appendChild(sheet)
  const surfaces = [panel, sign, feed],
    lasers = ['Left', 'Right'].map((side) => fingerLaser(scene, board, surfaces, side))
  // The watch
  const mount = new T.Group(),
    caseObj = new T.Group()
  mount.add(caseObj)
  caseObj.add(face.mesh)
  face.mesh.visible = true
  face.mesh.material.transparent = false
  face.mesh.position.z = 0.0072
  const box = (parent, w, h, d, col) =>
    parent.add(new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshLambertMaterial({ color: col })))
  box(caseObj, 0.061, 0.061, 0.013, 0x536376)
  box(mount, 0.046, 0.078, 0.036, 0x273541)

  // A hand is resting until it moves. Holding still only chooses a building when
  // the hand went there on purpose, not when the map slid beneath it.
  const handsState = lasers.map(() => ({
    seen: false,
    id: -1,
    since: 0,
    skip: -1,
    over: '',
    resting: true,
    held: null,
    tap: -1,
    tapped: 0,
    spot: v(),
  }))
  const rest = (st) => {
    st.resting = true
    st.held = null
  }
  const anchor = { position: v(), quaternion: new T.Quaternion(), scale: 1, set: '' }
  const carried = { position: v(), distance: 0 }
  let place = true,
    want = null,
    shown = null,
    setup = null,
    pageNo = 0,
    key = '',
    paintedAt = -Infinity,
    eager = 0,
    clock = 0,
    info = null,
    signNews = '',
    feedNews = '',
    feedAt = -Infinity,
    signTotals = '',
    signAt = -Infinity,
    message = null,
    spoken = null,
    tagKey = '',
    tagFor = -1,
    watchNews = null,
    watchTotals = '',
    watchDrawn = -Infinity,
    watchTouch = false,
    edge = -1,
    sharp = 1
  const remembered = new Map()

  // -------------------------------------------------------------- painting
  function paint() {
    if (!want) return
    if (want.id !== shown?.id) {
      if (shown) remembered.set(shown.id, pageNo)
      pageNo = want.returning ? remembered.get(want.id) || 0 : 0
      key = ''
    }
    // Presses go to what is on the glass, not to newer rows not yet painted.
    shown = want
    const next = JSON.stringify([
      want.title,
      want.desc,
      want.foot,
      want.icon,
      want.canBack,
      want.canClose,
      want.tabs?.map((t) => t.on),
      pageNo,
      visible(want.rows, 40),
    ])
    if (next === key) return
    key = next
    paintedAt = clock
    const out = paintMenu(panel.c, want, pageNo)
    pageNo = out.page
    panel.pages = out.pages
    panel.rects = out.rects
    panel.height = out.height
    // Crop unused glass without stretching short lists or moving hit areas.
    panel.tex.repeat.y = out.height / WIDE
    panel.tex.offset.y = 1 - panel.tex.repeat.y
    panel.tex.needsUpdate = true
    settle()
  }
  function draw(view, aligning) {
    want = view
    setup = aligning
    sheet.hidden = !setup
    if (setup) {
      drawReadout(readout.c, setup)
      readout.tex.needsUpdate = true
    }
    if (!view) {
      shown = null
      key = ''
    }
    if (!ui.look().xr || !view) return
    // Anything the player does shows at once. Running totals can wait a moment,
    // because sending a new picture to the graphics card takes time.
    if (view.id !== shown?.id || clock < eager || clock - paintedAt > 700) paint()
  }
  function turnPage(step) {
    if (!shown || !panel.mesh.visible) return
    const next = Math.min((panel.pages || 1) - 1, Math.max(0, pageNo + step))
    if (next === pageNo) return
    pageNo = next
    ui.cue('move')
    want = shown
    paint()
  }
  function paintStatus() {
    if (!info) return
    const alert = info.alerts[0]
    message = spoken
      ? spoken
      : alert
        ? { ...alert, go: alert.id !== undefined || alert.who !== undefined || alert.page ? alert : null }
        : info.step && !info.step.busy
          ? { text: 'Next: ' + info.step.text, icon: 'next', step: true, go: info.step }
          : { text: info.log, icon: 'clock' }
    const view = { ...info, message, now: { ...info.now, label: info.now.short } }
    // Compare only what is on the sign. News shows straight away. Totals that
    // creep up and down all the time can wait, because each new picture of the
    // sign costs part of a frame.
    const { short, night, people, zombies, goods } = info.now,
      // The latest line of the diary changes as often as any number.
      diary = message.text === info.log,
      totals = JSON.stringify([short, night, people, zombies, goods.map((g) => g.n), diary && info.log]),
      news = JSON.stringify([
        !diary && message.text,
        message.tone,
        goods.map((g) => g.tone),
        info.paused,
        info.speed,
        info.sleeping,
        Math.ceil(info.bell / 10),
        Math.ceil((info.rest || 0) / 100),
      ])
    if (
      (news !== signNews && clock - signAt > 450) ||
      (totals !== signTotals && clock - signAt > (signTotals ? 2500 : 450))
    ) {
      signNews = news
      signTotals = totals
      signAt = clock
      sign.rects = paintSign(sign.c, view)
      sign.tex.needsUpdate = true
    }
  }
  function paintAlerts() {
    // The sign itself carries the first. The rest are stacked above it.
    const rest = (info?.alerts || []).slice(spoken ? 0 : 1).slice(0, FEED.most),
      news = JSON.stringify(rest)
    feed.mesh.visible = rest.length > 0
    if (news === feedNews || clock - feedAt < 450) return
    feedNews = news
    feedAt = clock
    if (!rest.length) return
    feed.rects = paintFeed(
      feed.c,
      rest.map((a) => ({ ...a, go: a.id !== undefined || a.who !== undefined || !!a.page })),
    )
    feed.height = rest.length * FEED.row
    feed.tex.repeat.y = rest.length / FEED.most
    feed.tex.offset.y = 1 - feed.tex.repeat.y
    feed.tex.needsUpdate = true
  }
  function status(next) {
    info = next
  }
  function say(text, ms = 6000, icon = 'bell') {
    spoken = { text, icon, until: clock + ms }
  }
  function paintFace() {
    const now = info && { ...info.now, label: info.now.short },
      alert = info?.alerts[0],
      // The time and any trouble show at once. The counts under them can wait.
      news = JSON.stringify(now && [now.label, now.night, alert?.text]),
      totals = alert || !now ? '' : JSON.stringify([now.people, now.goods.slice(3).map((g) => [g.n, g.tone])])
    if (news === watchNews && (totals === watchTotals || clock - watchDrawn < 1500)) return
    watchNews = news
    watchTotals = totals
    watchDrawn = clock
    paintWatch(face.c, now, alert)
    face.tex.needsUpdate = true
  }

  // --------------------------------------------------------------- placing
  function settle() {
    const S = anchor.scale
    panel.mesh.scale.set(S, (S * panel.height) / WIDE, S)
    panel.mesh.quaternion.copy(anchor.quaternion)
    // Hang from the top edge, so titles stay put while lists change length.
    q.set(0, -0.2 * panel.mesh.scale.y, 0).applyQuaternion(anchor.quaternion)
    panel.mesh.position.copy(anchor.position).add(q)
    panel.mesh.updateMatrixWorld()
  }
  const faceEye = (from, out) => out.setFromRotationMatrix(look.lookAt(eye, from, upright))
  function positionPanel(g, view) {
    const set = (setup ? 'setup' : 'menu') + g.near
    if (place || anchor.set !== set) {
      place = false
      anchor.set = set
      const d = g.near ? NEAR : FAR
      ahead.set(0, 0, -1).applyQuaternion(rot.copy(view.transform.orientation))
      ahead.y = 0
      if (ahead.lengthSq() < 0.0001) ahead.set(0, 0, -1)
      ahead.normalize()
      sideways.set(-ahead.z, 0, ahead.x)
      anchor.scale = d * (setup ? 1.6 : ANGLE)
      p.copy(eye).addScaledVector(ahead, d)
      p.y -= 0.1 * d
      if (setup) p.addScaledVector(sideways, -0.212 * anchor.scale)
      faceEye(p, anchor.quaternion)
      anchor.position
        .copy(p)
        .add(q.set(0, (setup ? 0.2 : 0.19) * anchor.scale, 0).applyQuaternion(anchor.quaternion))
      if (setup) {
        const m = readout.mesh
        m.position
          .copy(eye)
          .addScaledVector(ahead, d)
          .addScaledVector(sideways, 0.212 * anchor.scale)
        m.position.y -= 0.1 * d
        faceEye(m.position, m.quaternion)
        m.scale.setScalar(anchor.scale)
      }
    }
    settle()
  }
  // Lower the map until none of it stands between the player and the menu.
  const corner = v(),
    spot = v(),
    step = v(),
    was = v()
  function clearance(g, dt, held) {
    // A menu travels with the map it is beside. Otherwise moving the map would
    // only put it in the menu's way, and it would be lowered back again.
    spot.copy(board.root.position).add(stage.position)
    if (!panel.mesh.visible) chosen = false
    else if (held && !setup) {
      anchor.position.add(step.subVectors(spot, was))
      chosen = true
    }
    was.copy(spot)
    // Never pull the map out of someone's hand. Once let go, it stays put.
    if (held) {
      moved = true
      return
    }
    if (moved) {
      moved = false
      board.root.position.y += stage.position.y
      stage.position.y = 0
    }
    let drop = 0
    // Wherever the player has put the two of them is where they stay.
    if (panel.mesh.visible && !setup && !chosen) {
      panel.mesh.localToWorld(p.set(0, -0.2, 0)).sub(eye)
      sideways.set(1, 0, 0).applyQuaternion(panel.mesh.quaternion)
      normal.crossVectors(sideways, p).normalize()
      if (normal.y < 0) normal.negate()
      board.root.updateMatrix()
      const { min, max } = bounds
      for (let i = 0; i < 8; i++) {
        corner
          .set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z)
          .applyMatrix4(board.root.matrix)
          .sub(eye)
        if (corner.dot(p) > 0) drop = Math.max(drop, (corner.dot(normal) + 0.014) / Math.max(0.3, normal.y))
      }
    }
    const to = -Math.min(0.7, drop)
    stage.position.y += (to - stage.position.y) * (1 - Math.exp(-dt * 13))
    if (Math.abs(stage.position.y - to) < 0.0004) stage.position.y = to
    stage.updateMatrixWorld()
  }
  let bounds,
    moved = false,
    chosen = false
  const EDGES = [
    [0, 0.205],
    [0, -0.205],
    [0.301, 0],
    [-0.301, 0],
  ]
  // The sign stands behind whichever edge of the map is farthest up the view.
  function placeSign() {
    let best = -Infinity,
      choice = edge
    EDGES.forEach(([x, y], i) => {
      board.root
        .localToWorld(p.set(x, y, 0))
        .sub(eye)
        .normalize()
      const rise = p.y + (i === edge ? 0.06 : 0)
      if (rise > best) {
        best = rise
        choice = i
      }
    })
    edge = choice
    const [x, y] = EDGES[edge],
      m = sign.mesh
    board.root.localToWorld(p.set(x, y, 0.004))
    const S = T.MathUtils.clamp(p.distanceTo(eye) * 1.62, 0.6, 2.4)
    faceEye(p, turn)
    q.set(0, sign.tall * S * 0.5 + 0.014 + 0.016 * board.root.scale.x, 0).applyQuaternion(turn)
    p.add(q)
    m.position.copy(p)
    m.quaternion.copy(turn)
    m.scale.setScalar(S)
    m.updateMatrixWorld()
    const part = feed.height / (FEED.row * FEED.most),
      f = feed.mesh
    f.position
      .copy(p)
      .add(q.set(0, ((sign.tall + feed.tall * part) / 2 + 0.006) * S, 0).applyQuaternion(turn))
    f.quaternion.copy(turn)
    f.scale.set(S, S * part, S)
    f.updateMatrixWorld()
  }
  function nameTag(id) {
    const about = id >= 0 ? ui.describe?.(id) : null
    tag.mesh.visible = !!about
    tagFor = id
    if (!about) return
    const next = about.title + about.line + about.rank
    if (next !== tagKey) {
      tagKey = next
      paintTag(tag.c, about)
      tag.tex.needsUpdate = true
    }
    const b = id < SPOT ? board.buildings[id] : board.spots[id - SPOT],
      m = tag.mesh
    board.root.localToWorld(
      m.position.set((b.x - 96) * 0.003, (64 - b.y) * 0.003, (b.height ?? b.tall) * 0.003),
    )
    const d = m.position.distanceTo(eye)
    faceEye(m.position, m.quaternion)
    m.scale.setScalar(T.MathUtils.clamp(d * 1.75, 0.55, 2.4))
    m.position.add(q.set(0, 0.034 * m.scale.x, 0.01).applyQuaternion(m.quaternion))
  }
  // Pull the menu anywhere by squeezing while the dot is on it.
  function carry(i, hand, begin) {
    if (begin) {
      if (!panel.mesh.visible || setup || lasers[i].over !== panel) return false
      carried.position.copy(anchor.position).applyMatrix4(look.copy(hand).invert())
      return true
    }
    anchor.position.copy(carried.position).applyMatrix4(hand)
    const d = T.MathUtils.clamp(anchor.position.distanceTo(eye), 0.35, 2.2)
    anchor.position.sub(eye).setLength(d).add(eye)
    p.copy(anchor.position)
    p.y -= 0.17 * anchor.scale
    faceEye(p, anchor.quaternion)
    return true
  }

  // -------------------------------------------------------------- pointing
  function hidePointers() {
    board.clearHover()
    for (const laser of lasers) laser.hide()
  }
  function releasePointers() {
    hidePointers()
    for (const st of handsState) {
      st.seen = true
      if (st.id >= 0) st.skip = st.id
      st.id = st.tap = -1
      st.over = ''
      rest(st)
    }
  }
  function reset(recenter = false) {
    if (recenter || !panel.mesh.visible || !ui.look().mode) {
      place = true
      chosen = false
    }
    releasePointers()
  }
  function use(glass, rect) {
    eager = clock + 500
    if (glass === sign) {
      if (rect.row === 'message') message?.go && ui.visit(message.go)
      else ui[rect.row]()
      return
    }
    if (glass === feed) return ui.visit(rect.row)
    if (rect.row === 'earlier' || rect.row === 'later') return turnPage(rect.row === 'later' ? 1 : -1)
    if (rect.row === 'back') return ui.back()
    if (rect.row === 'close') return ui.close()
    press(rect.row, rect.part ?? undefined)
  }
  const watchAt = v()
  function wearWatch(g, hands, view) {
    const w = g.watch,
      i = w.side,
      h = hands[i]
    if (mount.parent !== h.hand.root) h.hand.root.add(mount)
    mount.visible = h.tracked
    if (h.hand.bare) {
      h.hand.wrist(p, rot)
      h.hand.root.getWorldQuaternion(turn).invert()
      mount.position.copy(h.hand.root.worldToLocal(p))
      mount.quaternion.copy(turn.multiply(rot))
      caseObj.position.set(0, 0, 0)
      caseObj.rotation.set(-Math.PI / 2, 0, i ? Math.PI / 2 : -Math.PI / 2)
    } else {
      mount.position.set(0, 0, 0.077)
      mount.rotation.set(0, 0, i ? -1.22 : 1.22)
      caseObj.position.fromArray(w.v).multiplyScalar(0.001)
      caseObj.position.y -= 0.04
      caseObj.rotation.set(
        Math.PI / 2 + (w.v[3] * Math.PI) / 180,
        (w.v[4] * Math.PI) / 180,
        ((w.v[5] + (i ? -90 : 90)) * Math.PI) / 180,
      )
    }
    mount.updateWorldMatrix(true, true)
    // The face turns in quarters, like any smart watch, so it reads the right
    // way up on either wrist and however the arm is held.
    q.set(0, 1, 0)
      .applyQuaternion(rot.copy(view.transform.orientation))
      .applyQuaternion(caseObj.getWorldQuaternion(turn).invert())
    if (Math.hypot(q.x, q.y) > 0.4) {
      const lean = Math.atan2(-q.x, q.y),
        off = lean - face.mesh.rotation.z
      if (Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) > 1) {
        face.mesh.rotation.z = Math.round(lean / (Math.PI / 2)) * (Math.PI / 2)
        face.mesh.updateMatrixWorld()
      }
    }
    paintFace()
    // Touching the watch with the other hand opens and closes the menu.
    const other = hands[1 - i]
    if (!h.tracked || !other.tracked || !g.live) return false
    face.mesh.getWorldPosition(watchAt)
    const gap = other.hand.indexTip(p).distanceTo(watchAt)
    if (gap > 0.055) watchTouch = false
    else if (gap < 0.03 && !watchTouch) {
      watchTouch = true
      other.buzz?.(0.4, 20)
      return true
    }
    return false
  }
  function frame(hands, view, frame, space, count, now, index, dt = 0.014) {
    hidePointers()
    clock = now
    bounds = index.bounds
    if (sharp !== 1) for (const each of view.views || []) each.requestViewportScale?.(sharp)
    const g = ui.look()
    eye.copy(view.transform.position)
    if (spoken && now > spoken.until) spoken = null
    const tapped = wearWatch(g, hands, view)
    panel.mesh.visible = !!g.mode && !!want
    readout.mesh.visible = panel.mesh.visible && !!setup
    if (panel.mesh.visible) {
      if (want.id !== shown?.id || (clock - paintedAt > 700 && want !== shown)) paint()
      positionPanel(g, view)
    } else place = true
    clearance(g, dt, count)
    sign.mesh.visible = !g.mode && g.live && !!info
    if (sign.mesh.visible) {
      paintStatus()
      paintAlerts()
      placeSign()
    } else feed.mesh.visible = false
    if (tapped) {
      ui.cue('press')
      eager = clock + 500
      ui.menu()
      return
    }
    let chosen = null,
      priority = 0,
      hovering = -1
    // With one building's menu open, any other roof is still one press away.
    const open = panel.mesh.visible,
      roofs = g.live && (!open || g.mode === 'building')
    for (let k = 0; k < 2; k++) {
      const a = hands[k],
        st = handsState[k],
        laser = lasers[k]
      laser.over = null
      laser.aim = null
      // One hand can hold the map while the other works a menu.
      if (!a.tracked || (open ? a.holding : count) || a.carrying || (!open && !g.live)) {
        st.id = st.tap = -1
        st.seen = true
        rest(st)
        continue
      }
      const preview = g.mode === 'laser' && g.setup?.side === k
      const aimSpace = a.source.targetRaySpace
      const pose = aimSpace ? frame.getPose(aimSpace, space)?.transform : null
      const { target, glass, rect, touch, near, point, ray, tip } = laser.point(
        a.hand,
        g.lasers?.[k],
        pose,
        index,
        roofs,
        preview,
        eye,
        a.grip < 0.32,
        dt,
      )
      laser.over = glass
      laser.aim = point
      // The map can also slide into a still finger, which is not a choice.
      const poke = touch && !st.seen && !a.trigger && !a.steering
      if (!near) st.seen = false
      else if (touch) st.seen = true
      // Reaching in to pick the map up brushes the roofs. A tap on one counts
      // when the finger comes straight back off, without squeezing.
      let tap = -1
      if (poke && !glass) {
        st.tap = target
        st.tapped = now
        st.spot.copy(tip)
      } else if (glass || a.grip > 0.32 || a.steering) st.tap = -1
      else if (!near) {
        if (now - st.tapped < 900 && tip.distanceTo(st.spot) < 0.05) tap = st.tap
        st.tap = -1
      }
      if (tap >= 0 && priority < 2) {
        chosen = { k, target: tap }
        priority = 2
      }
      if (glass) {
        st.id = -1
        // Feel each control as the dot crosses onto it.
        const over = rect ? glass.mesh.name + rect.x + '/' + rect.y : ''
        if (over && over !== st.over) a.buzz?.(0.07, 9)
        st.over = over
        const rank = a.click ? 3 : poke ? 2 : 0
        if (rect && rank > priority) {
          chosen = { k, glass, rect }
          priority = rank
        }
        continue
      }
      st.over = ''
      if (target !== st.id) {
        if (target >= 0) a.buzz?.(0.07, 9)
        st.id = target
        st.since = now
        if (target !== st.skip) st.skip = -1
      }
      if (a.steering) rest(st)
      if (st.resting) {
        st.held ??= ray.clone()
        if (st.held.direction.angleTo(ray.direction) > 0.055 || st.held.origin.distanceTo(ray.origin) > 0.03)
          st.resting = false
        st.since = now
      }
      if (target < 0) {
        st.skip = -1
        continue
      }
      board.hover(k, target)
      if (hovering < 0 || a.trigger) hovering = target
      // Dwell opens a site only. Jobs always need a deliberate press.
      if (a.trigger || (a.grip > 0.32 && !a.aiming)) st.since = now
      const dwell =
        g.dwell !== false &&
        !open &&
        target < SPOT &&
        target !== st.skip &&
        (a.grip <= 0.32 || a.aiming) &&
        !a.trigger
      const fraction = dwell ? (now - st.since) / 600 : 0
      laser.progress(fraction)
      const rank = a.click ? 3 : fraction >= 1 ? 1 : 0
      if (rank > priority) {
        chosen = { k, target }
        priority = rank
      }
    }
    nameTag(hovering)
    if (!chosen) return
    for (const st of handsState) {
      if (!open) st.skip = st.id
      st.seen = true
    }
    lasers[chosen.k].press()
    hands[chosen.k].buzz?.(0.4, 20)
    ui.cue('press')
    if (chosen.glass) use(chosen.glass, chosen.rect)
    else {
      eager = clock + 500
      ui.select(chosen.target)
    }
  }
  return {
    reset,
    draw,
    frame,
    status,
    say,
    carry,
    turnPage,
    aim: (i) => lasers[i].aim,
    sharpness: (scale) => (sharp = scale),
    hidePointers: releasePointers,
    get tag() {
      return tagFor
    },
    clear() {
      for (const s of [panel, readout, sign, feed, tag]) s.mesh.visible = false
      stage.position.y = 0
      shown = null
      key = signNews = signTotals = feedNews = ''
      paintedAt = signAt = -Infinity
      edge = -1
      spoken = null
      reset(true)
    },
  }
}
