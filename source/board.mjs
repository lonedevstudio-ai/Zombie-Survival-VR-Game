import * as T from './three.mjs'
import { W, H, U, edges, nodes, river, randomSeed } from './layout.mjs'
import { SPOT, growth } from './harvest.mjs'
import { JOIN } from './economy.mjs'
import { raise as raiseLandmark, stature } from './landmarks.mjs'

export const textures = { ground: [2048, 1408], display: [512, 256], menu: [1024, 1024] }
export function limitedTexture(canvas, name) {
  const limit = textures[name]
  if (!limit || canvas.width > limit[0] || canvas.height > limit[1])
    throw Error('Texture exceeds budget for ' + name)
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.generateMipmaps = name === 'ground'
  tex.minFilter = tex.generateMipmaps ? T.LinearMipmapLinearFilter : T.LinearFilter
  tex.anisotropy = tex.generateMipmaps ? 4 : 1
  return tex
}
// Build vertex-coloured, pre-shaded miniatures once, independent of scene lights.
class Batch {
  pos = []
  rgb = []
  color = new T.Color()
  tri(a, b, c, color, light = 1) {
    this.color.set(color).multiplyScalar(light)
    for (const p of [a, b, c]) {
      this.pos.push((p[0] - W / 2) * U, (H / 2 - p[1]) * U, p[2] * U)
      this.rgb.push(this.color.r, this.color.g, this.color.b)
    }
  }
  quad(a, b, c, d, col, k = 1) {
    this.tri(a, b, c, col, k)
    this.tri(a, c, d, col, k)
  }
  box(x, y, z, w, d, h, col, ang = 0) {
    const cos = Math.cos(ang),
      sin = Math.sin(ang)
    const at = (a, b, c) => [x + a * cos - b * sin, y + b * cos + a * sin, z + c]
    const ring = (t) => [
      at(-w / 2, -d / 2, t),
      at(w / 2, -d / 2, t),
      at(w / 2, d / 2, t),
      at(-w / 2, d / 2, t),
    ]
    const lo = ring(0),
      hi = ring(h)
    this.quad(...hi, col)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      this.quad(lo[i], lo[j], hi[j], hi[i], col, 0.64 + 0.24 * Math.cos(ang + (i * Math.PI) / 2 + 0.5))
    }
    return at
  }
  cone(x, y, z, r, h, s, col, offset = 0) {
    const p = (i) => [
      x + Math.cos((i * 2 * Math.PI) / s + offset) * r,
      y + Math.sin((i * 2 * Math.PI) / s + offset) * r,
      z,
    ]
    for (let i = 0; i < s; i++)
      this.tri(
        p(i),
        p(i + 1),
        [x - 0.1, y, z + h],
        col,
        0.76 + 0.27 * Math.cos((i * 2 * Math.PI) / s + offset + 1),
      )
  }
  finish() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.rgb, 3))
    return new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }))
  }
}
const roads = edges.map(([a, b]) => [nodes[a], nodes[b]])
function clearance(x, y) {
  let min = Infinity
  for (const [[ax, ay], [bx, by]] of roads) {
    // Most roads are plainly further off than the best so far.
    const dx = Math.max(Math.min(ax, bx) - x, x - Math.max(ax, bx), 0),
      dy = Math.max(Math.min(ay, by) - y, y - Math.max(ay, by), 0)
    if (dx * dx + dy * dy >= min) continue
    const u = bx - ax,
      v = by - ay
    const t = Math.min(1, Math.max(0, ((x - ax) * u + (y - ay) * v) / (u * u + v * v)))
    min = Math.min(min, (x - ax - u * t) ** 2 + (y - ay - v * t) ** 2)
  }
  return Math.sqrt(min)
}
export function buildBoard() {
  const root = new T.Group(),
    batch = new Batch(),
    rand = randomSeed(4401)
  const canvas = document.createElement('canvas')
  ;[canvas.width, canvas.height] = textures.ground
  const c = canvas.getContext('2d', { alpha: false })
  c.scale(canvas.width / W, canvas.height / H)
  c.lineJoin = c.lineCap = 'round'
  function stroke(path, col, w) {
    c.beginPath()
    for (const [x, y] of path) c.lineTo(x, y)
    c.strokeStyle = col
    c.lineWidth = w
    c.stroke()
  }
  function rect(x, y, w, h, col) {
    c.fillStyle = col
    c.fillRect(x, y, w, h)
  }
  function oval(x, y, rx, ry, col, ang = 0) {
    c.fillStyle = col
    c.beginPath()
    c.ellipse(x, y, rx, ry, ang, 0, 2 * Math.PI)
    c.fill()
  }
  rect(0, 0, W, H, '#aeb27b')
  // Patchwork fields, scored furrows, narrow hedges.
  const fields = ['#bcc083', '#b1b779', '#c8bd82', '#ccba76', '#c9ad66', '#9cae74', '#94a873', '#b4b57b']
  for (let row = 0; row < 8; row++)
    for (let column = 0; column < 10; column++) {
      const X = column * 24 - 16,
        Y = row * 19 - 10
      const corner = (x, y) => [x + 5 * Math.sin(y * 0.16 + x * 0.18), y + 3 * Math.cos(x * 0.21 + y * 0.05)]
      const shape = [corner(X, Y), corner(X + 24, Y), corner(X + 24, Y + 19), corner(X, Y + 19)]
      c.save()
      c.beginPath()
      for (const [x, y] of shape) c.lineTo(x, y)
      c.closePath()
      c.fillStyle = fields[Math.floor(rand() * fields.length)]
      c.fill()
      c.lineWidth = 0.64
      c.strokeStyle = '#788653'
      c.stroke()
      c.clip()
      const skew = rand() * 2 - 1
      for (let i = -30; i < 54; i += 1.08)
        stroke(
          [
            [X + i, Y - 5],
            [X + i + skew * 25, Y + 24],
          ],
          'rgba(255,248,193,.18)',
          0.36,
        )
      c.restore()
    }
  for (let j = 0; j < 3300; j++) oval(rand() * W, rand() * H, rand() * 0.5, 0.22, '#44392714')
  // Woodland and a continuous river with two crossings.
  const woods = [
    [14, 23, 15, 13],
    [45, 16, 10, 12],
    [26, 90, 12, 10],
    [72, 75, 14, 9],
    [112, 51, 13, 10],
    [145, 15, 8, 15],
    [168, 92, 12, 12],
    [119, 112, 11, 15],
    [96, 8, 13, 6],
    [48, 116, 15, 7],
    [14, 61, 11, 9],
    [149, 71, 8, 11],
    [184, 44, 9, 10],
  ]
  for (const [x, y, w, h] of woods) {
    oval(x, y, w, h, '#7f975f')
    for (let i = 0; i < 55; i++) {
      const a = rand() * Math.PI * 2,
        r = rand()
      oval(x + w * Math.sin(a) * r, y + h * Math.cos(a) * r, 2, 2, '#536f4544')
    }
  }
  const water = Array.from({ length: H + 4 }, (_, i) => [river(i - 2), i - 2])
  for (const [size, col] of [
    [13, '#637e57'],
    [10.5, '#d0c692'],
    [9.2, '#486f70'],
    [8.1, '#55888d'],
    [5.7, '#699ea0'],
  ])
    stroke(water, col, size)
  for (let i = 0; i < 120; i++) {
    const y = rand() * H,
      x = river(y) + rand() * 6 - 3
    stroke(
      [
        [x, y],
        [x + 0.15, y + rand()],
      ],
      '#abd3bb',
      0.17,
    )
  }
  for (const [w, col] of [
    [5.7, '#74754f'],
    [5, '#bda779'],
    [3.9, '#e5d3a5'],
  ])
    for (const path of roads) stroke(path, col, w)
  for (const path of roads) stroke(path, '#c3ac82', 0.26)
  for (const y of [34, 91]) {
    const x = river(y)
    batch.box(x, y, 0, 15, 5, 0.55, 0xd6bc91)
    for (const dy of [-2.5, 2.5]) batch.box(x, y + dy, 0, 15, 0.55, 1.5, 0x958272)
    for (let i = -6; i < 7; i += 3)
      for (const dy of [-2.5, 2.5]) batch.box(x + i, y + dy, 0.5, 1, 1, 1.4, 0xc2afa0)
  }
  const built = [],
    buildings = []
  function home(x, y, w, d, h, a, roof, wall) {
    const pt = batch.box(x, y, 0, w, d, h, wall, a),
      ridge = h + d * 0.46
    const A = pt(-w * 0.55, -d * 0.56, h),
      B = pt(w * 0.55, -d * 0.56, h),
      C = pt(w * 0.55, d * 0.56, h),
      D = pt(-w * 0.55, d * 0.56, h)
    const E = pt(-w * 0.55, 0, ridge),
      F = pt(w * 0.55, 0, ridge)
    batch.quad(A, B, F, E, roof, 1.15)
    batch.quad(D, C, F, E, roof, 0.75)
    batch.tri(A, D, E, wall, 0.75)
    batch.tri(B, C, F, wall, 0.66)
    for (const dy of [-1, 1]) {
      const yy = dy * (d * 0.5 + 0.015)
      for (const u of [-0.32, 0.32])
        batch.quad(
          pt(u * w - 0.4, yy, h * 0.42),
          pt(u * w + 0.4, yy, h * 0.42),
          pt(u * w + 0.4, yy, h * 0.81),
          pt(u * w - 0.4, yy, h * 0.81),
          0x303d3c,
        )
      batch.quad(pt(-0.51, yy, 0), pt(0.51, yy, 0), pt(0.51, yy, 2.05), pt(-0.51, yy, 2.05), 0x564333)
    }
    const ch = pt(0.29 * w, 0.18 * d, h)
    batch.box(...ch, 0.84, 0.86, d * 0.55, 0x8d5945, a)
    c.save()
    c.translate(x, y)
    c.rotate(a)
    rect(-w * 0.7, -d * 0.82, w * 1.4, d * 1.64, '#c4b991')
    rect(-w * 0.46, -d * 0.35, w * 1.23, d * 1.31, '#49351f66')
    c.restore()
    built.push([x, y, Math.hypot(w, d) * 0.5])
    const id = buildings.length
    buildings.push({
      id,
      x,
      y,
      w,
      h: d,
      angle: a,
      height: id === 0 ? 20.6 : ridge,
      end: batch.pos.length / 3,
    })
  }
  // The hit grid stores the first vertex of each triangle. All ranges use vertices.
  const firstBuilding = batch.pos.length / 3
  // Chapel beside the central junction.
  home(78, 51, 10, 5.6, 5.5, 0, 0x536472, 0xe0cba0)
  batch.box(74, 51, 0, 4.4, 5, 10, 0xc5ab85)
  batch.box(74, 51, 9.8, 5, 5.6, 0.9, 0xe9cca0)
  batch.cone(74, 51, 10.7, 3.6, 8.3, 4, 0x475360, Math.PI / 4)
  batch.box(74, 51, 18, 0.33, 0.33, 2.6, 0xf8d076)
  batch.box(74, 51, 19.5, 1.55, 0.32, 0.34, 0xf8d076)
  batch.box(74, 53.52, 6.8, 1.6, 0.1, 1.9, 0x414448)
  buildings[0].end = batch.pos.length / 3
  home(160, 98, 12, 6.5, 4.6, 0.27, 0xa74933, 0xddaf80)
  home(38, 28, 10, 6, 5.4, -0.24, 0x626676, 0xd7bd93)
  const clear = (x, y, r) => built.every((b) => (x - b[0]) ** 2 + (y - b[1]) ** 2 > (r + b[2]) ** 2)
  const roofs = [0xc36140, 0x91422e, 0x535e60, 0xa8462d, 0x495360, 0xb05336]
  for (const [[x, y], [X, Y]] of roads) {
    const a = Math.atan2(Y - y, X - x),
      len = Math.hypot(X - x, Y - y)
    for (let f = 4; f < len; f += 8 + rand() * 2) {
      for (const dir of [-1, 1]) {
        const x0 = x + ((X - x) * f) / len - dir * Math.sin(a) * 6.9,
          y0 = y + ((Y - y) * f) / len + dir * Math.cos(a) * 6.9
        if (rand() > (x0 > 43 && x0 < 110 && y0 > 28 && y0 < 99 ? 0.91 : 0.37)) continue
        if (
          x0 < 7 ||
          x0 > 185 ||
          y0 < 8 ||
          y0 > 119 ||
          Math.abs(x0 - river(y0)) < 11 ||
          !clear(x0, y0, 4.1) ||
          clearance(x0, y0) < 6.4
        )
          continue
        home(
          x0,
          y0,
          5 + rand() * 2.1,
          3.8 + rand() * 1.4,
          2.6 + rand() * 1.8,
          a,
          roofs[Math.floor(rand() * roofs.length)],
          rand() < 0.45 ? 0xeacc98 : 0xf4e0bb,
        )
      }
    }
  }
  const trees = []
  // Small silhouettes. Everything that grows back shares one draw call.
  const land = growing()
  for (let i = 0; i < 870; i++) {
    let x = rand() * W,
      y = rand() * H
    if (i < 600) {
      const [u, v, w, h] = woods[i % woods.length],
        ang = rand() * 6.283,
        r = Math.sqrt(rand())
      x = u + w * r * Math.sin(ang)
      y = v + h * r * Math.cos(ang)
    }
    if (
      x < 4 ||
      y < 4 ||
      x > 188 ||
      y > 124 ||
      Math.abs(x - river(y)) < 5.8 ||
      clearance(x, y) < 3.7 ||
      !clear(x, y, 1.25)
    )
      continue
    if ((x > 168 && y < 25) || (x < 46 && y > 110)) continue
    const r = 0.8 + rand() * 1.26,
      h = 2.5 + r * 2,
      shade = [0x345b42, 0x426b48, 0x597942, 0x3b6445, 0x547440][i % 5]
    oval(x + 0.9, y + 1, r * 1.1, r * 0.88, '#29352355', 0.5)
    trees.push([x, y])
    land.add('tree', x, y, r, h, (b, spent) => {
      if (spent) {
        b.box(x, y, 0, 0.8, 0.8, 0.75, 0x6e5238, i)
        b.box(x, y, 0.75, 0.62, 0.62, 0.05, 0xd9b27c, i)
        return
      }
      b.cone(x, y, 0, 0.44, 2.6, 4, 0x664e36)
      b.cone(x, y, 0.83, r, h * 0.84, 6, shade, i)
      if (i % 2 === 0) b.cone(x, y, h * 0.4, r * 0.78, h * 0.7, 5, shade, i + 0.3)
    })
  }
  scatter(land, clear, oval)
  // Printed compass, scale and a fine inset border.
  c.strokeStyle = '#413e2b'
  c.lineWidth = 0.24
  c.strokeRect(1, 1, W - 2, H - 2)
  c.fillStyle = '#263d38'
  c.font = 'bold 3.4px sans-serif'
  c.textAlign = 'center'
  oval(178, 14, 8.45, 8.45, '#ede1b8')
  oval(178, 14, 8, 8, '#33473a')
  oval(178, 14, 7.7, 7.7, '#ede1b8')
  c.fillStyle = '#233631'
  c.fillText('N', 178, 11.2)
  c.beginPath()
  c.moveTo(178, 11.6)
  c.lineTo(181, 19.4)
  c.lineTo(178, 17.4)
  c.lineTo(175, 19.4)
  c.fill()
  rect(4, 114, 36, 10, '#eee1b2')
  rect(5, 115, 34, 8, '#2e4239')
  c.fillStyle = '#f9edc5'
  c.font = 'bold 3.6px sans-serif'
  c.fillText('ALDERWICK', 22, 120.3)
  const surface = new T.Mesh(
    new T.PlaneGeometry(W * U, H * U),
    new T.MeshBasicMaterial({ map: limitedTexture(canvas, 'ground') }),
  )
  batch.box(W / 2, H / 2, -3, W + 0.8, H + 0.8, 2.9, 0x6d5039)
  batch.quad([-0.4, -0.4, -3], [W + 0.4, -0.4, -3], [W + 0.4, H + 0.4, -3], [-0.4, H + 0.4, -3], 0x614734)
  for (const y of [-0.48, H + 0.48]) batch.box(W / 2, y, -2, W + 2, 1, 2.55, 0xd7ae6a)
  for (const x of [-0.48, W + 0.48]) batch.box(x, H / 2, -2, 1, H, 2.55, 0xd7ae6a)
  const town = batch.finish()
  root.add(surface, town, land.finish())
  function buildingAt(vertex) {
    if (!(vertex >= firstBuilding)) return
    return buildings.find((b) => b.end > vertex)
  }
  const markers = buildingMarkers(root, town, buildings, firstBuilding)
  const rings = land.rings(root),
    works = landmarks(root, town, buildings, firstBuilding, markers.reshape)
  return {
    root,
    surface,
    town,
    land: land.mesh,
    spots: land.spots,
    spotAt: land.at,
    tend: land.tend,
    works: works.mesh,
    develop: works.develop,
    lift: works.lift,
    rings,
    colliders: [surface, town, land.mesh],
    trees,
    buildings,
    firstBuilding,
    buildingAt,
    highlight(id) {
      rings.forEach((r) => r.show(-1))
      markers.highlight(id)
    },
    clearHover() {
      rings.forEach((r) => r.show(-1))
      markers.clearHover()
    },
    // Buildings light up. Anything smaller gets a ring round it.
    hover(side, id) {
      rings[side].show(id - SPOT)
      markers.hover(side, id < SPOT ? id : -1)
    },
  }
}
// The purpose-built places. A house that has been given a job is left out of the
// town, and what replaced it is drawn here. All of them share one draw call.
function landmarks(root, town, buildings, first, reshape) {
  const mesh = new T.Mesh(
      new T.BufferGeometry(),
      new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }),
    ),
    built = buildings.map(() => null),
    heights = buildings.map((b) => b.height),
    geom = town.geometry
  let indices,
    lifted = -1
  mesh.name = 'Landmarks'
  mesh.visible = false
  root.add(mesh)
  // Which of the old houses are drawn. Their shapes stay in the hit grid, so a
  // farm is as easy to point at as the house that stood there.
  function house(id) {
    indices ??= new T.Uint32BufferAttribute(
      Uint32Array.from({ length: geom.attributes.position.count }, (_, i) => i),
      1,
    )
    const start = id ? buildings[id - 1].end : first,
      end = buildings[id].end,
      hide = !!built[id] || id === lifted
    for (let i = start; i < end; i++) indices.array[i] = hide ? start : i
    indices.addUpdateRange(start, end - start)
    indices.needsUpdate = true
    geom.setIndex(indices)
  }
  function gather() {
    const shown = built.filter((v, id) => v && id !== lifted),
      size = shown.reduce((n, v) => n + v.pos.length, 0),
      pos = new Float32Array(size),
      rgb = new Float32Array(size)
    let n = 0
    for (const v of shown) {
      pos.set(v.pos, n)
      rgb.set(v.rgb, n)
      n += v.pos.length
    }
    mesh.geometry.dispose()
    const g = (mesh.geometry = new T.BufferGeometry())
    g.setAttribute('position', new T.BufferAttribute(pos, 3))
    g.setAttribute('color', new T.BufferAttribute(rgb, 3))
    mesh.visible = size > 0
  }
  return {
    mesh,
    develop(s) {
      let changed = false
      for (const b of buildings) {
        const q = s?.sites[b.id],
          key = q?.owned && q.sector >= 0 ? q.sector + '/' + q.rank : ''
        if ((built[b.id]?.key || '') === key) continue
        changed = true
        if (key) {
          const batch = new Batch()
          raiseLandmark(batch, b, q.sector, q.rank)
          built[b.id] = { key, pos: new Float32Array(batch.pos), rgb: new Float32Array(batch.rgb) }
        } else built[b.id] = null
        b.height = key ? stature(q.sector) : heights[b.id]
        house(b.id)
        reshape(b.id, built[b.id])
      }
      if (!changed) return
      geom.userData.version = (geom.userData.version || 0) + 1
      gather()
    },
    // Take the roof off one of them to look inside, or put it back with -1.
    lift(id) {
      const old = lifted
      lifted = id
      for (const k of [old, id]) if (k >= 0) house(k)
      if (built[old] || built[id]) gather()
    },
  }
}
// Trees, rocks and crops, each with a full shape and what is left once it has
// been used. Only the points of a spot that changes are sent to the graphics card.
function growing() {
  const batch = new Batch(),
    spots = [],
    owner = []
  let mesh, full, stage, hidden, changed
  const STAGES = 8
  function add(kind, x, y, r, tall, draw) {
    const key = spots.length,
      from = batch.pos.length / 3
    draw(batch, false)
    const mid = batch.pos.length / 3
    draw(batch, true)
    const to = batch.pos.length / 3
    spots.push({ key, kind, x, y, r, tall, from, mid, to })
    while (owner.length < to / 3) owner.push(key)
  }
  function shape(p, n) {
    if (stage[p.key] === n) return
    stage[p.key] = n
    const pos = mesh.geometry.attributes.position,
      x = (p.x - W / 2) * U,
      y = (H / 2 - p.y) * U,
      ready = n === STAGES,
      // Nothing for the first hours, then a small one that gets bigger.
      size = ready ? 1 : n < 2 ? 0 : 0.12 + n * 0.09
    for (let i = p.from; i < p.to; i++) {
      const k = i < p.mid ? size : ready ? 0 : 1
      pos.setXYZ(i, x + (full[i * 3] - x) * k, y + (full[i * 3 + 1] - y) * k, full[i * 3 + 2] * k)
      hidden[Math.floor(i / 3)] = i < p.mid === ready ? 0 : 1
    }
    changed = true
    pos.addUpdateRange(p.from * 3, (p.to - p.from) * 3)
    pos.needsUpdate = true
    mesh.geometry.userData.version = (mesh.geometry.userData.version || 0) + 1
  }
  // Leave out whatever is not there, so the headset never draws it.
  function sift() {
    if (!changed) return
    changed = false
    const index = mesh.geometry.index
    let n = 0
    for (const p of spots) {
      const grown = stage[p.key] === STAGES,
        bare = stage[p.key] < 2
      if (!bare) for (let i = p.from; i < p.mid; i++) index.array[n++] = i
      if (!grown) for (let i = p.mid; i < p.to; i++) index.array[n++] = i
    }
    index.needsUpdate = true
    mesh.geometry.setDrawRange(0, n)
  }
  return {
    spots,
    add,
    at: (vertex) => spots[owner[Math.floor(vertex / 3)]],
    get mesh() {
      return mesh
    },
    finish() {
      mesh = batch.finish()
      mesh.name = 'Land'
      full = mesh.geometry.attributes.position.array.slice()
      hidden = new Uint8Array(full.length / 9)
      stage = new Int8Array(spots.length).fill(-1)
      // Pointing and grabbing use the full shapes, less whatever is not there.
      mesh.userData.solid = new T.BufferAttribute(full, 3)
      mesh.userData.hidden = hidden
      mesh.geometry.setIndex(new T.BufferAttribute(new Uint32Array(full.length / 3), 1))
      for (const p of spots) shape(p, STAGES)
      sift()
      mesh.geometry.attributes.position.clearUpdateRanges()
      return mesh
    },
    tend(s, tick) {
      for (const p of spots) shape(p, s ? Math.floor(growth(s, p.key, tick) * STAGES) : STAGES)
      sift()
    },
    rings: (root) =>
      ['Left', 'Right'].map((side) => {
        const ring = new T.Mesh(
          new T.RingGeometry(0.86, 1.08, 28),
          new T.MeshBasicMaterial({
            color: 0xffd674,
            side: T.DoubleSide,
            depthTest: false,
            toneMapped: false,
          }),
        )
        ring.name = side + ' spot hover'
        ring.renderOrder = 7
        ring.visible = false
        root.add(ring)
        return {
          ring,
          show(key) {
            const p = spots[key]
            ring.visible = !!p
            if (!p) return
            ring.position.set((p.x - W / 2) * U, (H / 2 - p.y) * U, 0.002)
            ring.scale.setScalar((p.r + 0.7) * U)
          },
        }
      }),
  }
}
// Everything but the trees, spread evenly and clear of roads, houses and water.
function scatter(land, clear, oval) {
  const rand = randomSeed(9127)
  const free = (x, y, r) =>
    x > 5 &&
    y > 5 &&
    x < 187 &&
    y < 123 &&
    !(x > 165 && y < 27) &&
    !(x < 48 && y > 108) &&
    Math.abs(x - river(y)) > 6.4 + r &&
    clearance(x, y) > 3.3 + r &&
    clear(x, y, r + 2.2) &&
    land.spots.every((p) => (p.x - x) ** 2 + (p.y - y) ** 2 > (p.r + r + 0.35) ** 2)
  function spread(kind, count, r, tall, draw) {
    const mine = []
    for (let n = 0; n < count; n++) {
      let best = -1,
        at
      for (let k = 0, tries = 0; k < 12 && tries < 900; tries++) {
        const x = rand() * W,
          y = rand() * H
        if (!free(x, y, r)) continue
        k++
        // Nobody should have to go far from a road for any of it.
        const gap =
          Math.min(40, ...mine.map((p) => Math.hypot(p[0] - x, p[1] - y))) - Math.max(0, clearance(x, y) - 9)
        if (gap > best) {
          best = gap
          at = [x, y]
        }
      }
      if (!at) continue
      mine.push(at)
      const [x, y] = at,
        a = rand() * Math.PI,
        turn = rand()
      land.add(kind, x, y, r, tall, (b, spent) => {
        const c = Math.cos(a),
          s = Math.sin(a),
          put = (u, v, z, w, d, h, col, spin = 0) =>
            b.box(x + u * c - v * s, y + u * s + v * c, z, w, d, h, col, a + spin)
        draw(
          put,
          spent,
          (u, v, z, r, h, n, col) => b.cone(x + u * c - v * s, y + u * s + v * c, z, r, h, n, col, a),
          turn,
        )
      })
    }
  }
  spread('crop', 44, 1.9, 1.6, (box, spent, cone) => {
    box(0, 0, 0.02, 3.6, 2.8, 0.12, 0x7a5c3a)
    for (let row = -1; row <= 1; row++)
      if (spent) box(0, row * 0.85, 0.14, 3.3, 0.3, 0.1, 0x94714a)
      else {
        box(0, row * 0.85, 0.12, 3.2, 0.42, 0.5, 0xc2922f)
        for (let k = -2; k <= 2; k++)
          cone(k * 0.68, row * 0.85, 0.4, 0.42, 1.15, 4, (k + row) % 2 ? 0xf0cb5c : 0xe0b03f)
      }
  })
  spread('rock', 28, 1.5, 2, (box, spent, cone) => {
    if (spent) {
      for (const [u, v] of [
        [-0.8, 0.3],
        [0.5, -0.6],
        [0.9, 0.5],
        [-0.1, 0.9],
      ])
        box(u, v, 0, 0.5, 0.42, 0.25, 0x9a9c96, u)
      return
    }
    cone(-0.3, 0, 0, 1.35, 2.1, 5, 0xa9aba6)
    cone(0.85, 0.45, 0, 0.85, 1.25, 5, 0x8e918d)
    cone(0.3, -0.95, 0, 0.7, 0.95, 4, 0xbcbdb6)
  })
  spread('spring', 26, 1.4, 0.7, (box, spent) => {
    box(0, 0, 0.02, 2, 2, 0.16, spent ? 0x8b7450 : 0x3fa9cf, 0.4)
    if (!spent) box(-0.2, 0.1, 0.18, 0.9, 0.7, 0.03, 0xa6e6f5, 0.9)
    for (let k = 0; k < 7; k++) {
      const t = (k / 7) * Math.PI * 2
      box(Math.cos(t) * 1.2, Math.sin(t) * 1.2, 0, 0.62, 0.5, 0.42, k % 2 ? 0xb8b7ab : 0x9b9b92, t)
    }
  })
  spread('herb', 18, 1.3, 1, (box, spent, cone) => {
    for (const [u, v, w] of [
      [-0.6, 0.2, 0.62],
      [0.5, 0.5, 0.55],
      [0.25, -0.6, 0.6],
    ]) {
      cone(u, v, 0, spent ? w * 0.6 : w, spent ? 0.4 : 0.9, 6, spent ? 0x8b8455 : 0x5b9a4c)
      if (!spent) box(u, v, 0.62, 0.36, 0.36, 0.36, 0xb679e0, 0.4)
    }
  })
  spread('scrap', 20, 1.6, 1.4, (box, spent) => {
    box(0, 0, 0.01, 2.6, 2, 0.1, 0x5d5348)
    if (spent) return box(0.6, 0.3, 0.1, 0.5, 0.3, 0.2, 0x8a5b3c, 0.7)
    box(-0.5, 0.1, 0.1, 1.2, 0.9, 0.7, 0x9c5a36, 0.3)
    box(0.55, -0.3, 0.1, 0.9, 1, 0.5, 0x6f7f86, -0.5)
    box(0.1, 0.4, 0.6, 0.9, 0.5, 0.5, 0xb8743f, 0.9)
    box(-0.2, -0.3, 0.8, 0.5, 0.5, 0.4, 0x4f6a78, 0.2)
  })
  spread('metal', 12, 1.6, 1.8, (box, spent) => {
    box(0, 0, 0, 2.4, 1.3, 0.35, 0x4a4f52)
    if (spent) return
    box(-0.4, 0, 0.35, 1.3, 1.1, 0.9, 0xc2542f)
    box(0.75, 0, 0.35, 0.7, 0.8, 0.55, 0x8d989c)
    box(-0.7, 0, 1.25, 0.25, 0.25, 0.6, 0x35393b)
    for (const u of [-0.9, 0.85]) for (const v of [-0.75, 0.75]) box(u, v, 0, 0.7, 0.25, 0.7, 0x26292b)
  })
  spread('cloth', 11, 1.6, 1.7, (box, spent, cone) => {
    if (spent) {
      for (const [u, v] of [
        [-0.9, -0.7],
        [0.9, -0.7],
        [0.9, 0.7],
        [-0.9, 0.7],
      ])
        box(u, v, 0, 0.14, 0.14, 0.9, 0x8a6a45)
      return
    }
    cone(0, 0, 0, 1.55, 1.8, 4, 0xe9e2cf)
    cone(0, 0, 0.9, 0.85, 1, 4, 0xd5694c)
  })
  spread('planks', 16, 1.5, 1.2, (box, spent) => {
    for (const u of [-0.8, 0.8]) box(u, 0, 0, 0.25, 1.5, 0.2, 0x6b4e33)
    if (spent) return
    for (let z = 0; z < 4; z++)
      box(0, 0, 0.2 + z * 0.24, 2.5 - (z % 2) * 0.2, 1.3, 0.22, z % 2 ? 0xe0b67c : 0xc0935a)
  })
  spread('tools', 9, 1.1, 1, (box, spent) => {
    box(0, 0, 0, 1.6, 0.95, 0.6, spent ? 0x5d4630 : 0x2f7fae)
    if (spent) return box(0, 0.6, 0, 1.6, 0.15, 0.75, 0x5d4630)
    box(0, 0, 0.6, 1.65, 1, 0.22, 0x55a7d4)
    box(0, -0.5, 0.35, 0.3, 0.1, 0.3, 0xffd569)
  })
}

// Boxes the graphics card shapes by itself: one line of numbers for each, not
// ten triangles. A plank is cheap enough that every wall can be put up again
// whenever one of them changes, without a headset missing a frame.
class Blocks {
  constructor(name, room = 1024) {
    const g = (this.geometry = new T.InstancedBufferGeometry()),
      pos = [],
      face = []
    // Four sides then the top. Nobody ever sees the underside.
    const at = (i) => [((i + 1) % 4 > 1) - 0.5, (i % 4 > 1) - 0.5]
    for (let i = 0; i < 4; i++)
      for (const [k, z] of [
        [i, 0],
        [i + 1, 0],
        [i + 1, 1],
        [i, 1],
      ]) {
        pos.push(...at(k), z)
        face.push(i)
      }
    for (let i = 0; i < 4; i++) {
      pos.push(...at(i), 1)
      face.push(4)
    }
    g.setIndex([0, 4, 8, 12, 16].flatMap((k) => [k, k + 1, k + 2, k, k + 2, k + 3]))
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setAttribute('face', new T.Float32BufferAttribute(face, 1))
    g.boundingSphere = new T.Sphere(new T.Vector3(0, 0, 0.02), 0.42)
    const light = { value: new T.Color(1, 1, 1) }
    const material = new T.ShaderMaterial({
      uniforms: { light },
      side: T.DoubleSide,
      vertexShader: `
attribute vec4 spot,size;
attribute vec3 tint;
attribute float face;
uniform vec3 light;
varying vec3 col;
void main(){
  vec2 p=position.xy*size.xy*mix(size.w,1.,position.z);
  float c=cos(spot.w),s=sin(spot.w);
  vec3 at=vec3(spot.xy+vec2(p.x*c-p.y*s,p.y*c+p.x*s),spot.z+position.z*size.z);
  col=tint*light*(face>3.5?1.:.64+.24*cos(spot.w+face*1.5707963+.5));
  gl_Position=projectionMatrix*modelViewMatrix*vec4((at.x-${W / 2}.)*${U},(${H / 2}.-at.y)*${U},at.z*${U},1.);
}`,
      fragmentShader: `
varying vec3 col;
void main(){
  gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
}`,
    })
    // Night and day tint this the same way as every other part of the map.
    material.color = light.value
    this.mesh = new T.Mesh(g, material)
    this.mesh.name = name
    this.tints = new Map()
    this.grow(room)
    this.start()
  }
  grow(room) {
    const old = this.spot
    for (const [name, n] of [
      ['spot', 4],
      ['size', 4],
      ['tint', 3],
    ]) {
      const array = new Float32Array(room * n)
      if (old) array.set(this[name])
      this[name] = array
      this.geometry.setAttribute(name, new T.InstancedBufferAttribute(array, n).setUsage(T.DynamicDrawUsage))
    }
    // The graphics card keeps its own copy of the old size. Let that go.
    if (old) this.geometry.dispatchEvent({ type: 'dispose' })
    this.room = room
  }
  start() {
    this.count = 0
  }
  box(x, y, z, w, d, h, color, angle = 0, foot = 1) {
    if (this.count === this.room) this.grow(this.room * 2)
    const i = this.count++
    this.spot.set([x, y, z, angle], i * 4)
    this.size.set([w, d, h, foot], i * 4)
    let tint = this.tints.get(color)
    if (!tint) this.tints.set(color, (tint = new T.Color(color).toArray()))
    this.tint.set(tint, i * 3)
  }
  finish() {
    const { geometry } = this
    geometry.instanceCount = this.count
    for (const name of ['spot', 'size', 'tint']) {
      const a = geometry.getAttribute(name)
      a.clearUpdateRanges()
      a.addUpdateRange(0, this.count * a.itemSize)
      a.needsUpdate = true
    }
    this.mesh.visible = this.count > 0
    this.mesh.userData.version = (this.mesh.userData.version || 0) + 1
  }
}
// A single continuous curtain around each connected cluster, with the signs,
// towers, wings and vehicles of every building, and any loads left in the road.
export function defences(board) {
  const batch = new Blocks('Defences')
  function update(s) {
    batch.start()
    if (s) raise(s)
    batch.finish()
  }
  function raise(s) {
    for (const {
      pos: [x, y],
    } of s.drops) {
      batch.box(x, y, 0, 3, 2.5, 2, 0xfc8c21)
      batch.box(x, y, 2, 3, 0.65, 0.2, 0xffefac)
      batch.box(x, y, 2, 0.65, 2.5, 0.2, 0xffefac)
      batch.box(x, y, 4, 2.55, 2.55, 2, 0xffb532, Math.PI / 4, 0)
    }
    for (const { ids, line, gates } of s.yards || []) {
      for (const i of ids)
        for (const j of ids)
          if (i < j) {
            const a = board.buildings[i],
              b = board.buildings[j],
              dx = b.x - a.x,
              dy = b.y - a.y,
              len = Math.hypot(dx, dy)
            if (len <= JOIN)
              batch.box((a.x + b.x) / 2, (a.y + b.y) / 2, 0.025, len, 1.8, 0.08, 0xb79668, Math.atan2(dy, dx))
          }
      line.forEach(([x, y, id], i) => {
        const [u, v, o] = line[(i + 1) % line.length],
          angle = Math.atan2(v - y, u - x),
          len = Math.hypot(u - x, v - y),
          // The stretches between one gate and the next.
          ways = gates
            .filter((g) => g.side === i)
            .map((g) => [Math.hypot(g.x - x, g.y - y), g.wide / 2])
            .sort((a, b) => a[0] - b[0]),
          at = (f) => [x + ((u - x) * f) / len, y + ((v - y) * f) / len],
          tier = (f) => s.sites[f < len / 2 ? id : o].wall,
          metal = (f) => !!s.sites[f < len / 2 ? id : o].mods?.PoweredGates
        let from = 0
        for (const [mid, half] of [...ways, [len, 0]]) {
          const to = mid - half,
            n = Math.max(1, Math.ceil((to - from) / 0.85)),
            size = (to - from) / n
          for (let k = 0; k < n && size > 0.05; k++) {
            const f = from + (k + 0.5) * size,
              t = tier(f),
              h = 1.65 + t * 0.47
            batch.box(...at(f), 0, size, 0.82, 0.56, 0x78695a, angle)
            batch.box(
              ...at(f),
              0.5,
              size * 0.93,
              0.48,
              h + (k % 3 === 0 ? 0.36 : 0),
              [0, 0xa9632d, 0xb2a79a, 0x596971, 0x334356][t],
              angle,
            )
          }
          if (to > from) batch.box(...at((from + to) / 2), 1.4, to - from, 0.64, 0.24, 0x523728, angle)
          if (half) {
            const wood = metal(mid) ? 0x67cac9 : 0x8a6238,
              top = 3.4 + tier(mid) * 0.5
            for (const e of [mid - half, mid + half]) batch.box(...at(e), 0, 0.75, 0.95, top, 0x4b3726, angle)
            batch.box(...at(mid), top - 0.5, half * 2 + 0.6, 0.5, 0.5, 0x4b3726, angle)
            // Both leaves stand open, swung in towards the yard.
            for (const e of [-1, 1]) {
              const [gx, gy] = at(mid + e * half)
              batch.box(
                gx - Math.sin(angle) * 0.62 * half,
                gy + Math.cos(angle) * 0.62 * half,
                0.15,
                0.2,
                half * 1.15,
                2.1,
                wood,
                angle + e * 0.18,
              )
            }
          }
          from = mid + half
        }
        batch.box(x, y, 0, 1, 1, 2.6 + s.sites[id].wall * 0.5, 0x584533, angle)
      })
    }
    // Where the walls have been beaten down, only the stumps are left.
    for (const b of board.buildings) {
      const q = s.sites[b.id]
      if (!q.wall || q.integrity) continue
      const c = Math.cos(b.angle),
        a = Math.sin(b.angle)
      for (let k = 0; k < 18; k++) {
        const w = (k / 18) * Math.PI * 2,
          u = Math.cos(w) * (b.w / 2 + 1.9),
          v = Math.sin(w) * (b.h / 2 + 1.9)
        batch.box(
          b.x + c * u - a * v,
          b.y + a * u + c * v,
          0,
          0.6,
          0.4,
          0.4 + (k % 3) * 0.3,
          0x6b4a30,
          b.angle + w,
        )
      }
    }
    for (const b of board.buildings) {
      const q = s.sites[b.id]
      if (!q.owned) continue
      const z = b.height + 2
      const pos = (x, y, z) => [
        b.x + x * Math.cos(b.angle) - y * Math.sin(b.angle),
        b.y + x * Math.sin(b.angle) + y * Math.cos(b.angle),
        z,
      ]
      if (q.sector >= 0) {
        for (let k = 0; k < q.rank; k++)
          batch.box(...pos(-1.6 + k * 0.78, -b.h * 0.62, 0.35), 0.48, 0.5, 1.1, 0xffdf95, b.angle)
        if (q.vehicle && q.sector === 10)
          batch.box(...pos(0, b.h * 0.63, 0.25), 2.8, 1.1, 1.2, 0x3ca697, b.angle)
      }
      if (q.residence || q.nursery || q.school) {
        const shade = q.school ? 0xefa953 : q.nursery ? 0xffb3cc : 0x4fb4ad
        batch.box(...pos(b.w * 0.52, 0, 0.3), 1.6, 2.2, 1.45, 0xe7ce92, b.angle)
        batch.box(...pos(b.w * 0.52, 0, 1.75), 1.9, 2.4, 0.45, shade, b.angle)
      }
      if (q.mods?.Towers || q.mods?.Lights) {
        batch.box(...pos(-b.w * 0.6, b.h * 0.6, 0), 0.6, 0.6, 5, 0x885e3a, b.angle)
        batch.box(
          ...pos(-b.w * 0.6, b.h * 0.6, 5),
          1.8,
          1.8,
          1,
          q.mods.Lights && q.powered ? 0xfff8ab : 0x4b6862,
          b.angle,
        )
      }
      batch.box(b.x, b.y, b.height - 1, 0.3, 0.3, 5, 0x463d31)
      batch.box(
        b.x + 1,
        b.y,
        z,
        2,
        0.45,
        1.7,
        q.wall && !q.integrity ? 0xd74824 : q.sector >= 0 ? paints[q.sector] : 0x13f5ce,
      )
      // A tall gold banner flies over the main settlement.
      if (s.hub === b.id) {
        batch.box(b.x - 1.6, b.y, 0, 0.45, 0.45, b.height + 9, 0x4b3726)
        batch.box(b.x - 0.1, b.y, b.height + 5.4, 2.8, 0.4, 3, 0xffc93d)
        batch.box(b.x - 0.1, b.y - 0.03, b.height + 6.5, 2.8, 0.44, 0.8, 0xfff3c4)
        batch.box(b.x - 1.6, b.y, b.height + 9, 0.8, 0.8, 0.8, 0xffe08a, Math.PI / 4)
      }
    }
  }
  update(null)
  return { mesh: batch.mesh, update, boxes: batch }
}

// Keep the static town batched. Reuse the actual triangles for a lit overlay
// so the chimney, walls, roof and chapel tower follow every map transform.
function buildingMarkers(root, town, buildings, first) {
  const geo = town.geometry.attributes
  function glow(positions, colours) {
    const model = new T.BufferGeometry()
    model.setAttribute('position', new T.BufferAttribute(positions, 3))
    // Preserve the pre-shaded faces and dark windows, even at night.
    const shade = new Float32Array(positions.length)
    for (let j = 0; j < shade.length; j += 3) {
      const intensity = (colours[j] + colours[j + 1] + colours[j + 2]) / 3
      shade.fill(Math.min(1.35, 0.12 + Math.sqrt(intensity) * 1.55 + positions[j + 2] * 7), j, j + 3)
    }
    model.setAttribute('color', new T.BufferAttribute(shade, 3))
    return model
  }
  const houses = buildings.map((b, i) => {
    const range = [(i ? buildings[i - 1].end : first) * 3, b.end * 3]
    return glow(geo.position.array.subarray(...range), geo.color.array.subarray(...range))
  })
  const shapes = [...houses]
  const rim = new T.PlaneGeometry(1, 1)
  function marker(name, color) {
    const group = new T.Group()
    group.visible = false
    group.name = name
    const lit = new T.Mesh(
      shapes[0],
      new T.MeshBasicMaterial({
        color,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        opacity: 0.84,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
        toneMapped: false,
        forceSinglePass: true,
      }),
    )
    lit.renderOrder = 6
    const floor = new T.Group()
    const border = new T.MeshBasicMaterial({ color, side: T.DoubleSide, toneMapped: false })
    for (let i = 0; i < 4; i++) {
      const edge = new T.Mesh(rim, border)
      edge.position.set(i < 2 ? 0 : i === 2 ? 0.5 : -0.5, i >= 2 ? 0 : i === 0 ? 0.5 : -0.5, 0)
      edge.scale.set(i < 2 ? 1.04 : 0.052, i < 2 ? 0.07 : 1, 1)
      floor.add(edge)
    }
    group.add(lit, floor)
    root.add(group)
    return {
      group,
      show(id) {
        const b = buildings[id]
        group.visible = !!b
        if (!b || (group.userData.id === id && lit.geometry === shapes[id])) return
        group.userData.id = id
        lit.geometry = shapes[id]
        const chapel = id === 0 && shapes[0] === houses[0]
        floor.position.set((b.x - W / 2 - (chapel ? 0.58 : 0)) * U, (H / 2 - b.y) * U, 0.0018)
        floor.rotation.z = -b.angle
        floor.scale.set((b.w + (chapel ? 3.4 : 1.7)) * U, (b.h + 1.7) * U, 1)
      },
    }
  }
  const selected = marker('Selected building', 0xffbd35)
  const aim = [marker('Left hover', 0x28fff2), marker('Right hover', 0x28fff2)]
  function clearHover() {
    aim[0].group.visible = aim[1].group.visible = false
  }
  return {
    // Something else stands there now, or the old house is back.
    reshape(id, v) {
      if (shapes[id] !== houses[id]) shapes[id].dispose()
      shapes[id] = v ? glow(v.pos, v.rgb) : houses[id]
      for (const m of [selected, ...aim]) if (m.group.visible && m.group.userData.id === id) m.show(id)
    },
    clearHover,
    highlight(id) {
      clearHover()
      selected.show(id)
    },
    hover(side, id) {
      const other = aim[1 - side].group
      aim[side].show(
        (other.visible && other.userData.id === id) ||
          (selected.group.visible && selected.group.userData.id === id)
          ? -1
          : id,
      )
    },
  }
}

import { facilities } from './catalog.mjs'
import { workPoint } from './town.mjs'
import { paints } from './glyphs.mjs'
// Swap only the selected building's drawing indices. Its hit surfaces stay
// in the collision grid and its original roof is restored on leaving the room.
export function interiors(board) {
  const { root, buildings } = board
  const [highlight, outline] = root.getObjectByName('Selected building').children
  let current = -1,
    model,
    key = ''
  function close() {
    if (current === -1) return
    board.lift(-1)
    highlight.visible = outline.visible = true
    root.remove(model)
    model.geometry.dispose()
    model.material.dispose()
    current = -1
    key = ''
  }
  function show(id, q) {
    const next = [id, q.sector, q.bench.join(), q.rank, q.powered].join('/')
    if (key === next) return
    close()
    current = id
    key = next
    board.lift(id)
    highlight.visible = outline.visible = false
    const b = buildings[id],
      batch = new Batch(),
      col = paints[q.sector],
      a = b.angle
    const pos = batch.box(b.x, b.y, 0.1, b.w, b.h, 0.25, 0x37484e, a)
    for (const i of [-1, 1]) {
      batch.box(...pos(i * b.w * 0.49, 0, 0.25), 0.14, b.h, 0.62, col, a)
      batch.box(...pos(0, i * b.h * 0.49, 0.25), b.w, 0.15, 0.5, col, a)
    }
    q.bench.forEach((rank, n) => {
      const [x, y] = workPoint(b, n),
        t = facilities[q.sector].stations[n]
      const top = batch.box(x, y, 0.4, b.w * 0.31, b.h * 0.29, 0.42 + rank * 0.06, 0x936b47, a)
      const h = 0.42 + rank * 0.06
      const part = (u, v, z, w, d, k, c) => batch.box(...top(u, v, z + h), w, d, k, c, a)
      if (/Furnace|Generator|purifier|collector|tank/i.test(t)) {
        batch.cone(x, y, 0.4 + h, 0.62, 0.95, 8, /tank|purifier|collector/i.test(t) ? 0x65ced6 : 0x747b7c)
        part(0, 0.32, 0.12, 0.54, 0.2, 0.25, q.powered ? 0xff983e : 0x444444)
      } else if (/bed|bunks/i.test(t)) {
        part(0, 0, 0, 1.45, 0.75, 0.15, 0xb6e9dd)
        part(-0.48, 0, 0.15, 0.4, 0.71, 0.14, 0xffffff)
      } else if (/Farm/.test(t)) {
        for (let k = -1; k <= 1; k++) part(k * 0.46, 0, 0.02, 0.25, 0.83, 0.26, 0x77c83b)
      } else if (/Anvil/.test(t)) {
        part(0, 0, 0, 0.42, 0.42, 0.48, 0x444852)
        part(0, 0, 0.48, 1.1, 0.52, 0.21, 0x83929b)
      } else if (/racks|storage|bay|lift/i.test(t)) {
        for (let k = -1; k <= 1; k++) part(0.42 * k, 0, 0, 0.37, 0.69, 0.32 + (k + 1) * 0.17, col)
      } else if (/desk|diagnostic|console|table|instruments|switchboard/i.test(t)) {
        part(0, -0.3, 0, 1, 0.12, 0.75, 0x242c35)
        part(0, -0.22, 0.2, 0.83, 0.05, 0.45, q.powered ? 0x66fff1 : 0x666666)
        part(0, 0.09, 0, 0.72, 0.27, 0.09, 0xdbe6da)
      } else {
        part(-0.37, -0.16, 0, 0.35, 0.45, 0.35, col)
        part(0.32, 0, 0, 0.55, 0.17, 0.14, 0xe6d0ac)
        part(0.53, 0, 0.1, 0.21, 0.45, 0.22, 0x757a7f)
      }
      for (let k = 0; k < rank; k++) part(-0.48 + k * 0.24, 0.47, 0, 0.15, 0.12, 0.12, 0xffd063)
    })
    model = batch.finish()
    model.name = 'Facility interior'
    root.add(model)
  }
  return { show, close }
}
