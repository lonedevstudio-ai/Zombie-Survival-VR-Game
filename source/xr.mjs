// The headset: a menu on glass, a sign above the map, a name tag over the roof
// you point at, and a watch. Every surface uses the same dot, touch and press.
import { SPOT } from './harvest.mjs'
import { W, H, U } from './layout.mjs'
import * as T from './three.mjs'
import { fingerLaser } from './laser.mjs'
import {
  paintMenu,
  paintSign,
  paintTag,
  paintWatch,
  paintFeed,
  paintBar,
  paintGlance,
  paintTip,
  paintSwitch,
  paintCaptions,
  big,
  CAPTION,
  SIGN,
  TAG,
  WIDE,
  FEED,
  BAR,
  GLANCE,
  TIP,
  SWITCH,
} from './hologram.mjs'
import { drawReadout } from './readout.mjs'
import { press, visible } from './rows.mjs'
import { heading } from './surface.mjs'
import { explain } from './tips.mjs'

const NEAR = 0.45,
  FAR = 1,
  // The menu fills about 41 degrees however far away it is.
  ANGLE = 1.9,
  // A list and what was chosen from it stand like an open book.
  FOLD = 0.34,
  // How long the dot rests on something before a tip says what it is.
  TIP_WAIT = 750,
  // The lever stands out this far, and leans this much either way.
  LEVER = 0.024,
  LEAN = 0.62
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
      // How near a finger has to come before it counts instead of the dot.
      reach: 0.024,
    }
    mesh.userData = glass
    return glass
  }
  const panel = pane('Alderwick hologram', 0.4, 0.4, WIDE, WIDE, 110),
    detail = pane('Details', 0.4, 0.4, WIDE, WIDE, 110),
    sign = pane('Map sign', 0.4, (0.4 * SIGN.height) / SIGN.width, SIGN.width, SIGN.height, 108),
    feed = pane(
      'Alert feed',
      0.4,
      (0.4 * FEED.row * FEED.most) / FEED.width,
      FEED.width,
      FEED.row * FEED.most,
      109,
    ),
    bar = pane('Resource bar', 0.4, (0.4 * BAR.height) / BAR.width, BAR.width, BAR.height, 107),
    glance = pane(
      'Wrist glance',
      0.16,
      (0.16 * GLANCE.height) / GLANCE.width,
      GLANCE.width,
      GLANCE.height,
      113,
    ),
    flip = pane(
      'World switch',
      (0.4 * SWITCH.width) / SIGN.width,
      (0.4 * SWITCH.height) / SIGN.width,
      SWITCH.width,
      SWITCH.height,
      108,
    ),
    heard = pane(
      'Captions',
      0.4,
      (0.4 * CAPTION.line * CAPTION.most) / CAPTION.width,
      CAPTION.width,
      CAPTION.line * CAPTION.most,
      127,
    ),
    tip = pane('Tip', 0.25, (0.25 * TIP.height) / TIP.width, TIP.width, TIP.height, 126),
    tag = pane('Name tag', 0.16, (0.16 * TAG.height) / TAG.width, TAG.width, TAG.height, 112),
    readout = pane('Alignment reference', 0.4, 0.4, 1024, 1024, 110),
    face = pane('Watch face', 0.054, 0.054, 256, 256, 60)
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
  const sheets = [panel, detail]
  for (const s of sheets)
    Object.assign(s, { want: null, shown: null, page: 0, key: '', at: -Infinity, reach: 0.06 })
  // A real lever, up for the player's own room and down for the wasteland.
  const lever = new T.Group()
  lever.name = 'World lever'
  const solid = (geometry, color, z) => {
    const m = new T.Mesh(geometry, new T.MeshLambertMaterial({ color }))
    m.position.z = z
    lever.add(m)
    return m
  }
  solid(new T.CylinderGeometry(0.0028, 0.0036, LEVER, 12), 0xb9c7cc, LEVER / 2).rotation.x = Math.PI / 2
  solid(new T.SphereGeometry(0.0078, 18, 12), 0xffb648, LEVER)
  flip.mesh.add(lever)
  bar.yields = true
  const surfaces = [panel, detail, sign, flip, feed, bar],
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
    source: null,
    pen: '',
    field: -Infinity,
    finger: v(),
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
    setup = null,
    eager = 0,
    clock = 0,
    info = null,
    signNews = '',
    feedNews = '',
    feedAt = -Infinity,
    signTotals = '',
    signAt = -Infinity,
    flipKey = '',
    lean = null,
    pushed = null,
    message = null,
    spoken = null,
    tagKey = '',
    tagFor = -1,
    watchNews = null,
    watchTotals = '',
    watchDrawn = -Infinity,
    watchTouch = false,
    barKey = '',
    barTones = '',
    barAt = -Infinity,
    glanceKey = '',
    glanceAt = -Infinity,
    raised = false,
    tipFor = '',
    tipSince = 0,
    tipText = '',
    edge = -1,
    sharp = 1,
    hearing = 0
  const remembered = new Map()

  // -------------------------------------------------------------- painting
  function paint(s) {
    const { want } = s
    if (!want) return
    if (want.id !== s.shown?.id) {
      if (s.shown) remembered.set(s.shown.id, s.page)
      s.page = want.returning ? remembered.get(want.id) || 0 : 0
      s.key = ''
    }
    // Presses go to what is on the glass, not to newer rows not yet painted.
    s.shown = want
    const next = JSON.stringify([
      want.title,
      want.desc,
      want.foot,
      want.icon,
      want.canBack,
      want.canClose,
      want.tabs?.map((t) => [t.on, t.tone]),
      s.page,
      visible(want.rows, 40),
    ])
    if (next === s.key) return
    s.key = next
    s.at = clock
    const out = paintMenu(s.c, want, s.page)
    s.page = out.page
    s.pages = out.pages
    s.rects = out.rects
    s.height = out.height
    // Crop unused glass without stretching short lists or moving hit areas.
    s.tex.repeat.y = out.height / WIDE
    s.tex.offset.y = 1 - s.tex.repeat.y
    s.tex.needsUpdate = true
    settle()
  }
  // A view may bring the list it was chosen from, which goes on the left.
  function draw(view, aligning) {
    panel.want = view?.list || view
    detail.want = view?.list ? view : null
    setup = aligning
    sheet.hidden = !setup
    if (setup) {
      drawReadout(readout.c, setup)
      readout.tex.needsUpdate = true
    }
    for (const s of sheets)
      if (!s.want) {
        if (s.shown) remembered.set(s.shown.id, s.page)
        s.shown = null
        s.key = ''
      }
    if (!ui.look().xr || !view) return
    // Anything the player does shows at once. Running totals can wait a moment,
    // because sending a new picture to the graphics card takes time.
    for (const s of sheets)
      if (s.want && (s.want.id !== s.shown?.id || clock < eager || clock - s.at > 700)) paint(s)
  }
  // The pages of whichever menu the dot is on. Otherwise the one with more to show.
  function turnPage(step, on) {
    const s =
      on ||
      sheets.find((v) => lasers.some((l) => l.over === v)) ||
      (detail.want && detail.pages > 1 ? detail : panel)
    if (!s.shown || !s.mesh.visible) return
    const next = Math.min((s.pages || 1) - 1, Math.max(0, s.page + step))
    if (next === s.page) return
    s.page = next
    ui.cue('move')
    s.want = s.shown
    paint(s)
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
    const { short, night, zombies, goods, claimed, most } = info.now,
      // The latest line of the diary changes as often as any number.
      diary = message.text === info.log,
      totals = JSON.stringify([
        short,
        night,
        zombies,
        goods.map((g) => (g.icon === 'stone' || g.icon === 'metal' ? g.n : 0)),
        diary && info.log,
      ]),
      news = JSON.stringify([
        !diary && message.text,
        message.tone,
        info.paused,
        info.speed,
        info.sleeping,
        info.now.sky.key,
        claimed,
        most,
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
  // Always there: people, food, water, wood and ammo. A new count waits a little.
  // One that has started to run low does not.
  function paintStores() {
    const { people, goods } = info.now,
      find = (icon) => goods.find((g) => g.icon === icon),
      items = [
        { label: 'Survivors', icon: 'people', n: people, go: { page: 'crew' } },
        ...['food', 'water', 'wood', 'ammo']
          .map(find)
          .filter(Boolean)
          .map((g) => ({ label: g.key, icon: g.icon, n: g.n, tone: g.tone, go: { page: 'total' } })),
      ],
      tones = items.map((g) => g.tone).join(),
      next = items.map((g) => g.n).join()
    if (tones === barTones && (next === barKey || clock - barAt < 2200)) return
    barTones = tones
    barKey = next
    barAt = clock
    bar.rects = paintBar(bar.c, items)
    bar.tex.needsUpdate = true
  }
  const span = (n) =>
    !isFinite(n) ? '–' : n < 1 ? 'Under 1 min' : n > 99 ? '99+ min' : Math.floor(n) + ' min'
  function paintCard() {
    const { people, free = 0, zombies, goods, lasts = {}, change = 0, night } = info.now,
      find = (icon) => goods.find((g) => g.icon === icon) || { n: 0 },
      alert = info.alerts[0],
      rows = [
        { label: 'Survivors', icon: 'people', text: people + ', ' + free + ' free' },
        { label: 'Zombies', icon: 'zombie', text: String(zombies) },
        { label: 'Food', icon: 'food', text: span(lasts.Food ?? Infinity), tone: find('food').tone },
        { label: 'Water', icon: 'water', text: span(lasts.Water ?? Infinity), tone: find('water').tone },
        { label: 'Ammo', icon: 'ammo', text: String(find('ammo').n), tone: find('ammo').tone },
        {
          label: night ? 'Dawn in' : 'Night in',
          icon: night ? 'sun' : 'moon',
          // In steps, so that it is not redrawn every second.
          text: change >= 60 ? Math.ceil(change / 60) + ' min' : Math.ceil(change / 10) * 10 + ' s',
          tone: !night && change < 60 ? 'warn' : '',
        },
      ],
      next = JSON.stringify([rows, alert?.text])
    if (next === glanceKey || clock - glanceAt < 1000) return
    glanceKey = next
    glanceAt = clock
    paintGlance(glance.c, rows, alert)
    glance.tex.needsUpdate = true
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
    const S = anchor.scale,
      // Settlement pages always keep to the left, leaving the right for details.
      paired = !setup && !!(panel.want?.tabs || panel.want?.id?.startsWith('quick'))
    sheets.forEach((s, i) => {
      if (i && !detail.want) return
      const m = s.mesh,
        side = paired ? (i ? 1 : -1) : 0
      m.scale.set(S, (S * s.height) / WIDE, S)
      // Hang from the top edge, so titles stay put while lists change length.
      q.set(
        side * (0.2 * Math.cos(FOLD) + 0.004) * S,
        -0.2 * m.scale.y,
        side ? 0.2 * Math.sin(FOLD) * S : 0,
      ).applyQuaternion(anchor.quaternion)
      m.position.copy(anchor.position).add(q)
      m.quaternion.copy(anchor.quaternion).multiply(rot.setFromAxisAngle(upright, -side * FOLD))
      m.updateMatrixWorld()
    })
  }
  const faceEye = (from, out) => out.setFromRotationMatrix(look.lookAt(eye, from, upright))
  function positionPanel(g, view) {
    const set = (setup ? 'setup' : 'menu') + g.near
    if (place || anchor.set !== set) {
      place = false
      anchor.set = set
      const d = g.near ? NEAR : FAR
      heading(rot.copy(view.transform.orientation), ahead)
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
      // Whichever hangs lower.
      const s = detail.mesh.visible && detail.height > panel.height ? detail : panel
      s.mesh.localToWorld(p.set(0, -0.2, 0)).sub(eye)
      // Leave room for the bar that stands along the far edge.
      if (bar.mesh.visible)
        p.y -= bar.tall * bar.mesh.scale.y + 0.02 + (panel.want?.tabs ? 0.02 * anchor.scale : 0)
      sideways.set(1, 0, 0).applyQuaternion(anchor.quaternion)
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
    stage.position.y += (to - stage.position.y) * (g.calm ? 1 : 1 - Math.exp(-dt * 13))
    if (Math.abs(stage.position.y - to) < 0.0004) stage.position.y = to
    stage.updateMatrixWorld()
  }
  let bounds,
    moved = false,
    chosen = false
  const EDGES = [
    [0, (H * U) / 2 + 0.013],
    [0, (-H * U) / 2 - 0.013],
    [(W * U) / 2 + 0.013, 0],
    [(-W * U) / 2 - 0.013, 0],
  ]
  // The sign stands behind whichever edge of the map is farthest up the view.
  function farEdge() {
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
  }
  // The bar stands along that edge, with the sign over it when no menu is open.
  function placeBar() {
    const [x, y] = EDGES[edge],
      m = bar.mesh
    board.root.localToWorld(p.set(x, y, 0.004))
    const S = T.MathUtils.clamp(p.distanceTo(eye) * 1.62, 0.6, 2.4) * big
    faceEye(p, turn)
    m.position
      .copy(p)
      .add(q.set(0, bar.tall * S * 0.5 + 0.014 + 0.016 * board.root.scale.x, 0).applyQuaternion(turn))
    m.quaternion.copy(turn)
    m.scale.setScalar(S)
    m.updateMatrixWorld()
  }
  // Along the near edge of the map, where they cover nothing. With a menu open the
  // player is looking further up, so there they hang from the bar.
  function placeCaptions(open) {
    const m = heard.mesh
    m.visible = bar.mesh.visible && hearing > 0
    if (!m.visible) return
    const [x, y] = EDGES[open ? edge : edge ^ 1]
    board.root.localToWorld(p.set(x, y, 0.004))
    const S = T.MathUtils.clamp(p.distanceTo(eye) * 1.4, 0.5, 2.4) * big
    faceEye(p, turn)
    m.position
      .copy(p)
      .add(q.set(0, (open ? 0.012 : -0.012) - heard.tall * S * 0.5, 0.01).applyQuaternion(turn))
    m.quaternion.copy(turn)
    m.scale.setScalar(S)
    m.updateMatrixWorld()
  }
  function placeSign() {
    const [x, y] = EDGES[edge],
      m = sign.mesh
    board.root.localToWorld(p.set(x, y, 0.004))
    const S = T.MathUtils.clamp(p.distanceTo(eye) * 1.62, 0.6, 2.4) * big
    faceEye(p, turn)
    q.set(
      0,
      (sign.tall * 0.5 + bar.tall + 0.004) * S + 0.014 + 0.016 * board.root.scale.x,
      0,
    ).applyQuaternion(turn)
    p.add(q)
    m.position.copy(p)
    m.quaternion.copy(turn)
    m.scale.setScalar(S)
    m.updateMatrixWorld()
    flip.mesh.position
      .copy(p)
      .add(q.set(((sign.width + flip.width) / 2 + 0.005) * S, 0, 0).applyQuaternion(turn))
    flip.mesh.quaternion.copy(turn)
    flip.mesh.scale.setScalar(S)
    flip.mesh.updateMatrixWorld()
    const part = feed.height / (FEED.row * FEED.most),
      f = feed.mesh
    f.position
      .copy(p)
      .add(q.set(0, ((sign.tall + feed.tall * part) / 2 + 0.006) * S, 0).applyQuaternion(turn))
    f.quaternion.copy(turn)
    f.scale.set(S, S * part, S)
    f.updateMatrixWorld()
  }
  // The knob goes where a finger pushes it. Past the middle, the world changes.
  const finger = v()
  function workSwitch(hands, world, dt) {
    if (flipKey !== world) {
      flipKey = world
      flip.rects = paintSwitch(flip.c, world)
      flip.tex.needsUpdate = true
    }
    const side = world === 'room' ? 1 : -1,
      knob = (a) => LEVER * Math.sin(a * LEAN)
    lean ??= side
    const reach = (a) => {
      if (!a.tracked || a.grip > 0.32 || a.carrying) return false
      flip.mesh.worldToLocal(a.hand.indexTip(finger))
      return Math.abs(finger.x) < 0.024 && finger.z > -0.012 && finger.z < LEVER + 0.014
    }
    if (pushed) {
      const y = reach(hands[pushed.k]) ? finger.y + pushed.off : NaN
      if (!(Math.abs(y) < 0.045)) pushed = null
      else lean = T.MathUtils.clamp(y / knob(1), -1, 1)
    }
    if (!pushed)
      hands.forEach((a, k) => {
        if (pushed || !reach(a)) return
        const off = knob(lean) - finger.y
        if (Math.abs(off) < 0.013) pushed = { k, off }
      })
    if (pushed) {
      lasers[pushed.k].settle()
      if (lean * side < -0.3) {
        hands[pushed.k].buzz?.(0.6, 30)
        ui.cue('press')
        ui.world()
      }
    } else lean += (side - lean) * (1 - Math.exp(-dt * 16))
    lever.rotation.x = -lean * LEAN
    lever.updateMatrixWorld()
  }
  function nameTag(id, given) {
    const about = given || (id >= 0 ? ui.describe?.(id) : null),
      // Somebody may have gone indoors since they were pointed at.
      b = about && (about.at || (id < SPOT ? board.buildings[id] : board.spots[id - SPOT]))
    tag.mesh.visible = !!b
    tagFor = given ? -1 : id
    if (!b) return
    const next = about.title + about.line + about.rank + about.tip + about.tone
    if (next !== tagKey) {
      tagKey = next
      paintTag(tag.c, about)
      tag.tex.needsUpdate = true
    }
    const m = tag.mesh
    board.root.localToWorld(m.position.set((b.x - W / 2) * U, (H / 2 - b.y) * U, (b.height ?? b.tall) * U))
    const d = m.position.distanceTo(eye)
    faceEye(m.position, m.quaternion)
    m.scale.setScalar(T.MathUtils.clamp(d * 1.75, 0.55, 2.4) * big)
    m.position.add(q.set(0, (0.014 + tag.tall / 2) * m.scale.x, 0.01).applyQuaternion(m.quaternion))
  }
  // Pull the menu anywhere by squeezing while the dot is on it.
  function carry(i, hand, begin) {
    if (begin) {
      if (begin !== 'again' && (!panel.mesh.visible || setup || !sheets.includes(lasers[i].over)))
        return false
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
  // A row that was being drawn when something else took over is not built.
  function giveUp(st) {
    if (!st.pen) return
    st.pen = ''
    ui.brush.end(false)
  }
  function releasePointers() {
    hidePointers()
    for (const laser of lasers) laser.settle()
    for (const st of handsState) {
      giveUp(st)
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
      else if (rect.row === 'held') ui.visit({ page: 'sites' })
      else ui[rect.row]()
      return
    }
    if (glass === flip) return ui.world()
    if (glass === feed) return ui.visit(rect.row)
    if (glass === bar) return ui.visit(rect.row.go)
    if (rect.row === 'earlier' || rect.row === 'later') return turnPage(rect.row === 'later' ? 1 : -1, glass)
    if (rect.row === 'back') return ui.back()
    if (rect.row === 'close') return ui.close()
    press(rect.row, rect.part ?? undefined)
  }
  // Turn the wrist to look at the watch and a card opens over it.
  const toEye = v(),
    outward = v()
  function lookAtWrist(g, h, view, dt) {
    let seen = false
    if (h.tracked && g.live && !g.mode && info) {
      face.mesh.getWorldPosition(watchAt)
      toEye.copy(eye).sub(watchAt)
      const d = toEye.length()
      toEye.divideScalar(d || 1)
      outward.set(0, 0, 1).applyQuaternion(face.mesh.getWorldQuaternion(turn))
      ahead.set(0, 0, -1).applyQuaternion(rot.copy(view.transform.orientation))
      // It stays until the wrist has clearly turned away again.
      const facing = outward.dot(toEye),
        inView = -ahead.dot(toEye)
      seen = d < 0.75 && facing > (raised ? 0.72 : 0.86) && inView > (raised ? 0.45 : 0.55)
    }
    raised = seen
    const m = glance.mesh,
      to = m.material.opacity + ((seen ? 1 : 0) - m.material.opacity) * (1 - Math.exp(-dt * 14))
    m.material.opacity = to > 0.98 ? 1 : to < 0.03 ? 0 : to
    m.visible = m.material.opacity > 0
    if (!m.visible || !info) return
    paintCard()
    faceEye(watchAt, m.quaternion)
    const S = T.MathUtils.clamp(watchAt.distanceTo(eye) * 2.3, 0.6, 1.5) * big
    m.scale.setScalar(S)
    m.position.copy(watchAt).add(q.set(0, 0.05 + glance.tall * S * 0.5, 0).applyQuaternion(m.quaternion))
    m.updateMatrixWorld()
  }
  // Rest the dot on anything for a moment and a line says what it is.
  const corner2 = v()
  function showTip(over) {
    const id = over ? over.glass.mesh.name + (over.glass.page || 0) + over.rect.x + '/' + over.rect.y : ''
    if (id !== tipFor) {
      tipFor = id
      tipSince = clock
    }
    const m = tip.mesh
    m.visible = false
    if (!over || clock - tipSince < TIP_WAIT) return
    const { glass, rect } = over,
      text = glass === feed ? 'Trouble. Press it to go there.' : explain(rect.row, rect.part)
    if (!text) return
    if (text !== tipText) {
      tipText = text
      tip.height = paintTip(tip.c, text)
      tip.tex.needsUpdate = true
    }
    // Under it, or over it near the bottom of the glass, and never on top of it.
    const k = glass.width / glass.pixels,
      S = glass.mesh.scale.x,
      // Menus keep their size when the text on them grows. Everything else does not.
      more = sheets.includes(glass) ? big : 1,
      high = tip.height * more,
      under = rect.y + rect.h + high < glass.height + 40 || rect.y < high,
      wide = glass.width / 2 - 0.125 * more,
      x = Math.max(-wide, Math.min(wide, (rect.x + rect.w / 2) * k - glass.width / 2)),
      // The picture hangs from the top of its pane, whatever its length.
      top = under ? rect.y + rect.h + 8 : rect.y - 8 - (high * 0.25) / TIP.width / k,
      y = (glass.tall * glass.mesh.scale.y) / 2 - top * k * S - (tip.tall * S * more) / 2
    m.quaternion.copy(glass.mesh.quaternion)
    m.scale.setScalar(S * more)
    m.position.copy(glass.mesh.position).add(corner2.set(x * S, y, 0.012).applyQuaternion(m.quaternion))
    m.updateMatrixWorld()
    m.visible = true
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
    // Touching the watch with the other hand opens and closes the menu. A hand
    // that is closed on something does not, nor do hands folded out of sight.
    const other = hands[1 - i]
    if (!h.tracked || !other.tracked || !g.live) return false
    face.mesh.getWorldPosition(watchAt)
    const gap = other.hand.indexTip(p).distanceTo(watchAt)
    if (gap > 0.055) watchTouch = false
    else if (gap < 0.03 && !watchTouch) {
      watchTouch = true
      ahead.set(0, 0, -1).applyQuaternion(rot.copy(view.transform.orientation))
      if (other.grip > 0.32 || q.subVectors(watchAt, eye).normalize().dot(ahead) < 0.6) return false
      other.buzz?.(0.4, 20)
      return true
    }
    return false
  }
  // One hand at a time puts pieces down. The trigger or a pinch does it from
  // anywhere, and so does a fingertip pressed on the field itself.
  const under = v()
  let drawer = 1
  // Says whether this hand has anything to do with it. Outside the field it is
  // free to press whatever it points at.
  function drawWith(k, a, point, tip, pointing) {
    const st = handsState[k],
      other = handsState[1 - k],
      finger = st.pen === 'finger'
    // The finger has to come down on the table. The table coming up to meet a
    // still finger is not a press. Nothing stops it there, so one that is drawing
    // may sink in a good way.
    const high = board.root.worldToLocal(under.copy(st.finger)).z,
      low = board.root.worldToLocal(under.copy(tip)).z,
      flat = pointing && low < (finger ? 0.007 : 0.0035) && low > (finger ? -0.06 : -0.02),
      dab = pointing && high >= 0.0035 && low < 0.0035 && low > -0.06,
      at = flat || dab ? ui.toMap(tip) : point ? ui.toMap(point) : null
    st.finger.copy(tip)
    if (other.pen) return true
    if (st.pen) {
      if (finger ? !flat : !a.trigger) {
        if (ui.brush.end()) a.buzz?.(0.6, 30)
        st.pen = ''
      } else if (at) ui.brush.move(...at)
      return true
    }
    if (!at || !ui.brush.over(...at)) return false
    if ((a.click || dab) && ui.brush.begin(...at)) {
      st.pen = dab ? 'finger' : 'trigger'
      drawer = k
      a.buzz?.(0.35, 18)
      return true
    }
    // Two hands over the field would pull the ghost to and fro. It keeps to the
    // one that drew last, for as long as that one is there.
    if (k !== drawer && clock - other.field < 150) return true
    drawer = k
    st.field = clock
    return ui.brush.hover(...at)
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
    lookAtWrist(g, hands[g.watch.side], view, dt)
    panel.mesh.visible = !!g.mode && !!panel.want
    detail.mesh.visible = panel.mesh.visible && !!detail.want
    readout.mesh.visible = panel.mesh.visible && !!setup
    if (panel.mesh.visible) {
      for (const s of sheets)
        if (s.want && (s.want.id !== s.shown?.id || (clock - s.at > 700 && s.want !== s.shown))) paint(s)
      positionPanel(g, view)
    } else place = true
    clearance(g, dt, count)
    bar.mesh.visible = g.live && !!info && !setup
    if (bar.mesh.visible) {
      farEdge()
      paintStores()
      placeBar()
    }
    placeCaptions(panel.mesh.visible)
    sign.mesh.visible = !g.mode && g.live && !!info
    if (sign.mesh.visible) {
      paintStatus()
      paintAlerts()
      placeSign()
    } else feed.mesh.visible = false
    flip.mesh.visible = sign.mesh.visible && !!g.world
    if (flip.mesh.visible) workSwitch(hands, g.world, dt)
    else {
      pushed = lean = null
    }
    tip.mesh.visible = false
    if (tapped) {
      ui.cue('press')
      eager = clock + 500
      ui.menu()
      return
    }
    let chosen = null,
      priority = 0,
      hovering = -1,
      given = null,
      asked = null,
      laid = false
    // With one building's menu open, any other roof is still one press away.
    const open = panel.mesh.visible,
      roofs = g.live && (!open || g.mode === 'building' || g.laying)
    // The hand that does most of the work comes first.
    for (let n = 0; n < 2; n++) {
      const k = 1 - n,
        a = hands[k],
        st = handsState[k],
        laser = lasers[k]
      laser.over = null
      laser.aim = null
      if (st.source !== a.source) giveUp(st)
      st.source = a.source
      // Lost for a moment. Whatever it was drawing waits for it.
      if (a.waiting) {
        laid ||= !!st.pen
        continue
      }
      // One hand can hold the map while the other works a menu.
      if (!a.tracked || a.palm || (open ? a.holding : count) || a.carrying || (!open && !g.live)) {
        giveUp(st)
        st.id = st.tap = -1
        st.seen = true
        rest(st)
        continue
      }
      const preview = g.mode === 'laser' && g.setup?.side === k
      const aimSpace = a.source.targetRaySpace
      const pose = aimSpace ? frame.getPose(aimSpace, space)?.transform : null
      const {
        target,
        glass,
        rect,
        touch,
        tap: landed,
        near,
        point,
        ray,
        tip,
      } = laser.point(a.hand, g.lasers?.[k], pose, index, roofs, preview, eye, a.grip < 0.32, dt, a.closing)
      laser.over = glass
      laser.aim = point
      // Something is in hand to put down in the open field.
      if (g.laying && (!glass || st.pen) && drawWith(k, a, glass ? null : point, tip, a.grip < 0.32)) {
        laid = true
        given = ui.brush.words()
        st.id = st.tap = -1
        st.over = ''
        rest(st)
        continue
      }
      giveUp(st)
      // The map can also slide into a still finger, which is not a choice.
      const poke = (glass ? landed : touch && !st.seen) && !a.trigger && !a.steering
      if (glass || !near) st.seen = false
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
        const live = rect && !rect.still
        if (rect && (!asked || a.trigger)) asked = { glass, rect }
        const over = live ? glass.mesh.name + rect.x + '/' + rect.y : ''
        if (over && over !== st.over) a.buzz?.(0.07, 9)
        st.over = over
        // Reaching past the bar for the map must not press it.
        const rank = a.click ? 3 : poke && glass !== bar ? 2 : 0
        if (live && rank > priority) {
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
        // Somebody out on the map can be pointed at too.
        if (hovering < 0 && point && roofs) hovering = ui.person?.(point) ?? -1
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
    if (g.laying && !laid) ui.brush.leave()
    nameTag(hovering, given)
    showTip(asked)
    if (!chosen) return
    for (const laser of lasers) laser.settle()
    for (const st of handsState) {
      if (!open) st.skip = st.id
      st.seen = true
    }
    lasers[chosen.k].press()
    const { row } = chosen.rect || {}
    if (row?.off && row.kind !== 'link') {
      hands[chosen.k].refuse?.()
      ui.cue('deny')
    } else {
      hands[chosen.k].buzz?.(0.4, 20)
      ui.cue('press')
    }
    if (chosen.glass) use(chosen.glass, chosen.rect)
    else {
      eager = clock + 500
      ui.select(chosen.target)
    }
  }
  // Everything has to be painted again, in other colours or at another size.
  function stale() {
    for (const s of sheets) Object.assign(s, { key: '', at: -Infinity })
    signNews = signTotals = feedNews = barKey = barTones = glanceKey = tagKey = tipText = flipKey = ''
    signAt = feedAt = barAt = glanceAt = -Infinity
    watchNews = null
  }
  return {
    reset,
    draw,
    frame,
    status,
    say,
    stale,
    // What there is to hear, a line or two of it, or nothing.
    caption(lines) {
      hearing = lines.length
      if (!hearing) return
      paintCaptions(heard.c, lines)
      heard.tex.needsUpdate = true
    },
    carry,
    turnPage,
    aim: (i) => lasers[i].aim,
    drawing: (i) => !!handsState[i].pen,
    sharpness: (scale) => (sharp = scale),
    // The map is about to be moved for the player, so keep it clear of the menu.
    unpin: () => (chosen = false),
    hidePointers: releasePointers,
    get tag() {
      return tagFor
    },
    clear() {
      for (const s of [panel, detail, readout, sign, flip, feed, bar, glance, heard, tip, tag])
        s.mesh.visible = false
      stage.position.y = 0
      for (const s of sheets) s.shown = null
      stale()
      glance.mesh.material.opacity = 0
      edge = -1
      spoken = null
      reset(true)
    },
  }
}
