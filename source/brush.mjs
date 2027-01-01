// Putting pieces down in the open field. The same few steps serve a mouse, a
// finger on a phone, a laser dot, a pinch and a fingertip on the table: a press
// puts one down, and holding on draws a straight row of walls. A ghost shows
// where they will go, green where they fit and red where they do not.
import * as T from './three.mjs'
import { W, H, U } from './layout.mjs'
import { field as F } from './zones.mjs'
import { problem, snap, row, middle, inField, kinds, price, strong, tiers } from './field.mjs'
import { describe } from './economy.mjs'

const MOST = 40
export function brush(root, { state, send, cue, full = () => '' }) {
  // What is in hand, and where the press began.
  let kind = '',
    tier = 1,
    from = null,
    to = null,
    swept = null,
    last = '',
    seen = []
  const unit = new T.BoxGeometry(1, 1, 1),
    ghosts = [0x46ffb0, 0xff5a48].map((color, i) => {
      const m = new T.InstancedMesh(
        unit,
        new T.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
          toneMapped: false,
        }),
        MOST * 2,
      )
      m.name = i ? 'Does not fit' : 'Fits'
      m.frustumCulled = false
      m.renderOrder = 8
      m.count = 0
      m.visible = false
      root.add(m)
      return m
    }),
    // A cross on every corner, only while there is something to put down.
    grid = new T.InstancedMesh(
      unit,
      new T.MeshBasicMaterial({ color: 0xfff4c4, transparent: true, opacity: 0.6, depthWrite: false }),
      (F.cols + 1) * (F.rows + 1) * 2,
    ),
    m = new T.Matrix4()
  let n = 0
  for (let j = 0; j <= F.rows; j++)
    for (let i = 0; i <= F.cols; i++)
      for (const [w, d] of [
        [0.9, 0.18],
        [0.18, 0.9],
      ])
        grid.setMatrixAt(
          n++,
          m
            .makeScale(w * U, d * U, 0.1 * U)
            .setPosition((F.x + i * F.cell - W / 2) * U, (H / 2 - F.y - j * F.cell) * U, 0.12 * U),
        )
  grid.name = 'Field squares'
  grid.frustumCulled = false
  grid.renderOrder = 7
  grid.visible = false
  root.add(grid)

  const size = {
    wall: [4, 0.8, 2.4],
    gate: [4, 1, 3.4],
    tower: [2.8, 2.8, 6],
    tent: [3.4, 3.4, 2.4],
    cabin: [7, 5.6, 4.6],
    away: [4.2, 1.4, 3],
  }
  function show(list) {
    for (const g of ghosts) g.count = 0
    for (const { key, ok, as } of list.slice(0, MOST)) {
      const [x, y] = middle(key),
        [w, d, h] = size[as],
        g = ghosts[ok ? 0 : 1],
        flat = key[0] !== 'v'
      g.setMatrixAt(
        g.count++,
        m
          .makeScale((flat ? w : d) * U, (flat ? d : w) * U, h * U)
          .setPosition((x - W / 2) * U, (H / 2 - y) * U, (h / 2) * U),
      )
    }
    for (const g of ghosts) {
      g.visible = g.count > 0
      g.instanceMatrix.needsUpdate = true
    }
    last = name(list)
    seen = list
  }
  const name = (list) => list.map((v) => v.key + v.ok).join()
  const hide = () => last && show([])
  // The piece already there that is closest, for taking away.
  function grasp(x, y) {
    let best = 2.6,
      out = null
    for (const key of Object.keys(state().pieces)) {
      const [u, v] = middle(key),
        r = Math.hypot(u - x, v - y) - (key[0] === 'b' ? 2.5 : key[0] === 'c' ? 1 : 0)
      if (r < best) {
        best = r
        out = key
      }
    }
    return out
  }
  const as = (key) => ({ h: 'away', v: 'away', t: 'tower', c: 'tent', b: 'cabin' })[key[0]]
  function choose(x, y) {
    if (kind === 'away') {
      const key = grasp(x, y)
      if (swept && key) swept.add(key)
      const keys = swept ? [...swept] : key ? [key] : []
      return keys.map((k) => ({ key: k, ok: false, as: as(k) }))
    }
    const no = kind === 'cabin' ? full() : ''
    // Far enough from where the press began, it is a row and not one piece.
    const long = from && kind === 'wall' && Math.hypot(x - from[0], y - from[1]) > F.cell * 0.7,
      line = long ? row(from, [x, y]) : [],
      keys = line.length ? line : [snap(kind, x, y)]
    return keys.map((key) => {
      const why = no || problem(state(), kind, key, tier)
      return { key, ok: !why, why, as: kind }
    })
  }
  // A few words to go beside the ghost: how many, what they take, or why not.
  function words() {
    if (!seen.length) return null
    const [x, y] = to || middle(seen[0].key),
      at = { x, y, tall: kind === 'tower' ? 8 : 5 },
      about = { icon: 'trash', tint: '#ff8a70', tone: '', rank: '', tip: '', at }
    if (kind === 'away') {
      const p = state().pieces[seen[0].key],
        one = p && (strong(p.kind) ? tiers[p.tier].title + ' ' + p.kind : kinds[p.kind].title)
      return {
        ...about,
        title: seen.length > 1 ? seen.length + ' pieces' : one || 'Nothing',
        line: seen.length > 1 || !p?.done ? 'To be taken away' : 'Comes down, and half is kept',
      }
    }
    const good = seen.filter((v) => v.ok).length,
      why = seen.find((v) => v.why)?.why || '',
      { title, icon } = kinds[kind]
    if (!good) return { ...about, icon, title, line: why, tone: 'bad' }
    const cost = Object.fromEntries(Object.entries(price(kind, tier)).map(([k, n]) => [k, n * good]))
    return {
      ...about,
      icon,
      tint: '#46ffb0',
      title: good > 1 ? good + ' ' + title.toLowerCase() + 's' : title,
      line: describe(cost),
      tip: good < seen.length ? seen.length - good + ' will not fit. ' + why : '',
    }
  }
  const on = () => !!kind
  return {
    on,
    get kind() {
      return kind
    },
    get tier() {
      return tier
    },
    get drawing() {
      return !!from
    },
    // The same ghosts for the 2D map: middle, width, depth, and whether they fit.
    get ghosts() {
      return seen.map(({ key, ok, as }) => {
        const [w, d] = size[as]
        return [...middle(key), ...(key[0] === 'v' ? [d, w] : [w, d]), ok]
      })
    },
    // Pick something up, or put it away.
    hold(next, strength = tier) {
      kind = next
      tier = strength
      from = to = swept = null
      grid.visible = !!kind
      hide()
    },
    over: (x, y) => on() && inField(x, y, 1.5),
    hover(x, y) {
      if (!on() || (!from && !inField(x, y, 1.5))) {
        hide()
        return false
      }
      const list = choose(x, y)
      if (name(list) !== last) show(list)
      return true
    },
    words,
    begin(x, y) {
      if (!on() || !inField(x, y, 1.5)) return false
      from = to = [x, y]
      if (kind === 'away') swept = new Set()
      this.hover(x, y)
      return true
    },
    move(x, y) {
      if (!from) return
      x = Math.max(F.x, Math.min(F.x + F.cols * F.cell, x))
      y = Math.max(F.y, Math.min(F.y + F.rows * F.cell, y))
      // A quick sweep must not step over anything on the way.
      if (kind === 'away') {
        const n = Math.ceil(Math.hypot(x - to[0], y - to[1]) / 1.5)
        for (let i = 1; i < n; i++) choose(to[0] + ((x - to[0]) * i) / n, to[1] + ((y - to[1]) * i) / n)
      }
      to = [x, y]
      this.hover(x, y)
    },
    // Let go: whatever fits is marked out, and builders are on their way.
    end(keep = true) {
      if (!from) return 0
      const list = choose(...to),
        keys = list.filter((v) => (kind === 'away' ? true : v.ok)).map((v) => v.key)
      from = to = swept = null
      hide()
      if (!keep) return 0
      if (keys.length) send(kind === 'away' ? { op: 'unplace', keys } : { op: 'place', kind, keys, tier })
      else if (list.length) send({ op: 'place', kind, keys: [list[0].key], tier })
      cue(keys.length ? 'press' : 'deny')
      return keys.length
    },
    leave: hide,
  }
}
