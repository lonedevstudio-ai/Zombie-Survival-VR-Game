// Putting pieces down in the open field. The same few steps serve a mouse, a
// finger on a phone, a laser dot, a pinch and a fingertip on the table: a press
// puts one down, and holding on draws a straight row of walls. A ghost shows
// where they will go, green where they fit and red where they do not.
import * as T from './three.mjs'
import { W, H, U } from './layout.mjs'
import { field as F } from './zones.mjs'
import { problem, snap, row, middle, inField, kinds, price, strong, tiers } from './field.mjs'
import { describe } from './economy.mjs'
import { choices, settling } from './homes.mjs'
import { within } from './yards.mjs'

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
        one =
          p && (strong(p.kind) ? tiers[p.tier].title + ' ' + p.kind : p.camp ? 'Camp' : kinds[p.kind].title)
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

// Choosing the main settlement on the map. Every place that could be it glows gold
// with a star over it, and a press on one makes it so. It answers to the same calls
// as the brush, so whatever can draw a wall can do this as well.
const GOLD = 0xffc93d,
  PATCHES = F.cols * F.rows + 360
export function chooser(root, buildings, { state, send, cue }) {
  let list = [],
    patches = [],
    shown = false,
    under = null,
    pressed = null,
    known = ''
  const flat = (name, color, opacity, count) => {
      const mesh = new T.InstancedMesh(
        new T.PlaneGeometry(1, 1),
        new T.MeshBasicMaterial({
          color,
          transparent: true,
          opacity,
          depthWrite: false,
          toneMapped: false,
          side: T.DoubleSide,
        }),
        count,
      )
      mesh.name = name
      return mesh
    },
    glow = flat('Could be home', GOLD, 0.4, PATCHES),
    // A star that always faces the player, whichever way the map is turned.
    stars = new T.InstancedMesh(
      star(),
      new T.ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: T.DoubleSide,
        vertexShader: `
varying float rim;
varying vec3 tint;
void main(){
  rim=position.z;
  tint=instanceColor;
  float size=length(modelMatrix[0].xyz);
  vec4 at=modelViewMatrix*vec4(instanceMatrix[3].xyz,1.);
  at.xy+=position.xy*length(instanceMatrix[0].xyz)*min(size,.9+.28*size);
  gl_Position=projectionMatrix*at;
}`,
        fragmentShader: `
varying float rim;
varying vec3 tint;
void main(){
  gl_FragColor=vec4(mix(tint,vec3(.05,.02,0.),step(.5,rim)),1.);
  #include <colorspace_fragment>
}`,
      }),
      64,
    ),
    m = new T.Matrix4(),
    tint = new T.Color()
  stars.name = 'Stars over them'
  stars.setColorAt(0, tint)
  for (const [mesh, order] of [
    [glow, 5],
    [stars, 92],
  ]) {
    mesh.frustumCulled = false
    mesh.renderOrder = order
    mesh.count = 0
    mesh.visible = false
    root.add(mesh)
  }
  const same = (a, b) => !!a && !!b && a.id === b.id && a.x === b.x && a.y === b.y
  // One flat patch of light on the ground, in metres of the map.
  const patch = (x, y, w, d, angle = 0) => patches.push([x, y, w, d, angle])
  function lay() {
    patches = []
    const lines = new Set()
    for (const c of list) {
      if (c.line && !lines.has(c.line)) {
        lines.add(c.line)
        for (let j = 0; j < F.rows; j++)
          for (let i = 0; i < F.cols; i++) {
            const at = [F.x + (i + 0.5) * F.cell, F.y + (j + 0.5) * F.cell]
            if (within(c.line, ...at)) patch(...at, F.cell, F.cell)
          }
      }
      if (c.line) continue
      // A broad frame of light round a building, so that it shows past the eaves.
      const b = buildings[c.id],
        [w, d] = [b.w + 6.4, b.h + 6.4]
      patch(b.x, b.y, w, d, b.angle)
      for (const e of [-1, 1]) {
        const [u, v] = [(e * w) / 2, (e * d) / 2],
          [s, c] = [Math.sin(b.angle), Math.cos(b.angle)]
        patch(b.x + u * c, b.y + u * s, 0.7, d + 0.7, b.angle)
        patch(b.x - v * s, b.y + v * c, w + 0.7, 0.7, b.angle)
      }
    }
    patches.length = Math.min(patches.length, PATCHES)
    patches.forEach(([x, y, w, d, angle], i) =>
      glow.setMatrixAt(
        i,
        m
          .makeRotationZ(-angle)
          .scale(tip.set(w * U, d * U, 1))
          .setPosition((x - W / 2) * U, (H / 2 - y) * U, 0.16 * U),
      ),
    )
    glow.count = patches.length
    glow.instanceMatrix.needsUpdate = true
    mark()
  }
  const tip = new T.Vector3()
  // The one that is home already is white, and one that will not do is red.
  function mark() {
    list.slice(0, 64).forEach((c, i) => {
      const big = (same(c, under) ? 4.4 : 3.3) * U
      stars.setMatrixAt(
        i,
        m.makeScale(big, big, big).setPosition((c.x - W / 2) * U, (H / 2 - c.y) * U, (c.tall + 5) * U),
      )
      stars.setColorAt(i, tint.setHex(c.no ? 0xff6a50 : c.now ? 0xffffff : GOLD))
    })
    stars.count = Math.min(64, list.length)
    stars.instanceMatrix.needsUpdate = true
    stars.instanceColor.needsUpdate = true
  }
  // The place a point on the map belongs to: a building first, then the ring round it.
  function find(x, y) {
    const on = list.find((c) => {
      if (c.id === undefined) return false
      const b = buildings[c.id],
        dx = x - b.x,
        dy = y - b.y,
        u = dx * Math.cos(b.angle) + dy * Math.sin(b.angle),
        v = dy * Math.cos(b.angle) - dx * Math.sin(b.angle)
      return Math.abs(u) < b.w / 2 + 1.6 && Math.abs(v) < b.h / 2 + 1.6
    })
    return on || list.find((c) => c.line && within(c.line, x, y)) || null
  }
  const over = (x, y) => shown && !!find(x, y)
  function point(c) {
    if (same(c, under) || c === under) return
    under = c
    mark()
  }
  return {
    get drawing() {
      return !!pressed
    },
    // For the flat map, which has no light of its own.
    get patches() {
      return shown ? patches : []
    },
    get stars() {
      return shown ? list : []
    },
    // Bring it up to date, and show it or put it away.
    show(on) {
      shown = on && !!state()
      glow.visible = stars.visible = shown
      if (!shown) {
        under = pressed = null
        known = ''
        return
      }
      const next = choices(state(), buildings),
        key = JSON.stringify(next)
      if (key === known) return
      known = key
      list = next
      under = list.find((c) => same(c, under)) || null
      lay()
    },
    // They breathe slowly, unless the player asked for less movement.
    draw(now, steady) {
      if (shown) glow.material.opacity = steady ? 0.52 : 0.5 + 0.16 * Math.sin(now * 0.004)
    },
    over,
    hover(x, y) {
      const c = shown ? find(x, y) : null
      point(c)
      return !!c
    },
    words() {
      if (!under) return null
      const { title, x, y, tall, now, no, safe, id } = under
      return {
        title,
        line: no || (now ? 'This is the main settlement' : 'Make it the main settlement'),
        icon: 'star',
        tint: '#ffc93d',
        tone: no ? 'bad' : '',
        rank: '',
        tip:
          no || now
            ? ''
            : id === undefined
              ? 'A camp goes up inside the walls'
              : safe
                ? 'Press to choose it'
                : 'It has no walls yet',
        at: { x, y, tall },
      }
    },
    begin(x, y) {
      if (!this.hover(x, y)) return false
      pressed = under
      return true
    },
    move(x, y) {
      if (pressed) this.hover(x, y)
    },
    end(keep = true) {
      // Let go somewhere else, and nothing is chosen.
      const c = keep && same(pressed, under) ? under : null
      pressed = null
      if (!c) return 0
      const fits = !c.no && !c.now
      if (fits) send(settling(c))
      cue(fits ? 'press' : 'deny')
      return fits ? 1 : 0
    },
    leave: () => point(null),
  }
}
// Five points, with a dark edge just outside them. `z` is 1 on the edge.
function star() {
  const at = [],
    ring = (r, k) =>
      Array.from({ length: 10 }, (_, i) => {
        const a = Math.PI / 2 + (i * Math.PI) / 5,
          q = r * (i % 2 ? 0.45 : 1)
        return [Math.cos(a) * q, Math.sin(a) * q, k]
      }),
    fan = (points) => points.forEach((p, i) => at.push([0, 0, p[2]], p, points[(i + 1) % 10]))
  fan(ring(1.34, 1))
  fan(ring(1, 0))
  return new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(at.flat(), 3))
}
