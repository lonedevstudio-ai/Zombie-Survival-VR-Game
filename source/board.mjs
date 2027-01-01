import * as T from './three.mjs'
import { W, H, U, VILLAGE, edges, nodes, old, bridges, river, randomSeed } from './layout.mjs'
import { places, field, signs, pools, zoneAt, PLOT, PLOTS } from './zones.mjs'
import { meadow, crows } from './greenery.mjs'
import { middle, toughness, cabins } from './field.mjs'
import {
  paintCountry,
  paintRoads,
  paintLabels,
  build,
  cabin,
  dress,
  posts,
  signposts,
  vent,
  looks,
  furnish,
} from './scenery.mjs'
import { SPOT, PLACE, growth } from './harvest.mjs'
import { JOIN } from './economy.mjs'
import { raise as raiseLandmark, stature, chimney } from './landmarks.mjs'
import {
  solid,
  floor,
  indoors,
  shadeOf,
  rig,
  blockDepth,
  PLAIN,
  TILES,
  STONE,
  PLANKS,
  LEAVES,
  GLASS,
  GLOWS,
} from './light.mjs'

export const textures = { ground: [3072, 2048], display: [512, 256], menu: [1024, 1024] }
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
// What something is made of, going by its colour. Browns are timber, the pale
// colours are plaster or stone, and anything that shines is a fire or a lamp.
const fires = new Set([0xffa53a, 0xffb13d, 0xffcf74]),
  panes = new Set([
    0x303d3c, 0x2f424c, 0x9fb9b4, 0x6d9fae, 0x2a3a48, 0x35505c, 0x5d8ea0, 0x5a6f78, 0x5b8791, 0x6cc7d8,
    0x9fd0dc, 0xf6d98b, 0xfdf6df, 0x8fdcec, 0x4c7d8c, 0x414448,
  ])
function stuff(col) {
  if (fires.has(col)) return GLOWS
  if (panes.has(col)) return GLASS
  const r = (col >> 16) & 255,
    g = (col >> 8) & 255,
    b = col & 255
  return r > g && g > b && r - b > 42 && r < 215 && g > 0.42 * r ? PLANKS : STONE
}
const green = (col) => ((col >> 8) & 255) >= ((col >> 16) & 255) && ((col >> 8) & 255) > (col & 255)
// Build vertex-coloured miniatures once. Each face keeps the way it points and
// what it is made of, and light.mjs does the rest.
class Batch {
  pos = []
  rgb = []
  nor = []
  kind = PLAIN
  // Which building it is part of, counting from one, and which of its windows.
  own = 0
  pane = 0
  tri(a, b, c, color, kind = this.kind) {
    const p = [a, b, c].map((v) => [(v[0] - W / 2) * U, (H / 2 - v[1]) * U, v[2] * U]),
      [ux, uy, uz] = p[1].map((v, i) => (v - p[0][i]) / U),
      [vx, vy, vz] = p[2].map((v, i) => (v - p[0][i]) / U),
      nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx,
      n = 127 / (Math.hypot(nx, ny, nz) || 1),
      made = fires.has(color) ? GLOWS : panes.has(color) ? GLASS + 8 * this.pane : kind
    for (const v of p) {
      this.pos.push(...v)
      this.rgb.push((color >> 16) & 255, (color >> 8) & 255, color & 255, this.own)
      this.nor.push(Math.round(nx * n), Math.round(ny * n), Math.round(nz * n), made)
    }
  }
  quad(a, b, c, d, col, kind = this.kind) {
    // A window is lit as a whole. A strip of them is told apart in light.mjs.
    if (panes.has(col))
      this.pane = Math.hypot(a[0] - b[0], a[1] - b[1]) > 3 ? 15 : (this.pos.length * 11 + this.own * 5) % 15
    this.tri(a, b, c, col, kind)
    this.tri(a, c, d, col, kind)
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
      hi = ring(h),
      made = this.kind || stuff(col)
    this.quad(...hi, col)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      // Courses and planks are only worth it on something the size of a wall.
      this.quad(lo[i], lo[j], hi[j], hi[i], col, h > 1.5 && (i % 2 ? d : w) > 1.4 ? made : this.kind)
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
      this.tri(p(i), p(i + 1), [x - 0.1, y, z + h], col, this.kind || (s > 4 && green(col) ? LEAVES : PLAIN))
  }
  // The round top of a broad-leaved tree: out, in, and up to a point.
  crown(x, y, z, r, h, s, col, offset = 0) {
    const ring = (k, wide) =>
      Array.from({ length: s }, (_, i) => {
        const a = (i * 2 * Math.PI) / s + offset + k * 0.4
        return [x + Math.cos(a) * r * wide, y + Math.sin(a) * r * wide, z + h * k]
      })
    const rings = [ring(0, 0.5), ring(0.32, 1), ring(0.74, 0.74)]
    for (let k = 1; k < 3; k++)
      for (let i = 0; i < s; i++) {
        const j = (i + 1) % s,
          [a, b] = [rings[k - 1], rings[k]]
        this.quad(a[i], a[j], b[j], b[i], col, LEAVES)
      }
    for (let i = 0; i < s; i++) this.tri(rings[2][i], rings[2][(i + 1) % s], [x, y, z + h], col, LEAVES)
  }
  finish(material = solid()) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('color', new T.BufferAttribute(new Uint8Array(this.rgb), 4, true))
    g.setAttribute('nor', new T.BufferAttribute(new Int8Array(this.nor), 4, true))
    return new T.Mesh(g, material)
  }
}
const roads = edges.map(([a, b]) => [nodes[a], nodes[b]]),
  // Those in the old village, and those that came with the country round it.
  lanes = roads.slice(0, old.edges),
  fresh = roads.slice(old.edges)
// The few roads that can be the closest to anywhere in one square of the map,
// worked out the first time somebody asks. Thousands of things find their place
// by this, so asking every road each time took most of the time to open a map.
const SQUARE = 8,
  squares = new Map()
function nearby(x, y, list) {
  if (!squares.has(list)) squares.set(list, new Map())
  const known = squares.get(list),
    u = Math.floor(x / SQUARE),
    v = Math.floor(y / SQUARE),
    k = u + v * 1000
  if (!known.has(k)) {
    const far = list.map((road) => distance((u + 0.5) * SQUARE, (v + 0.5) * SQUARE, [road])),
      reach = Math.min(...far) + SQUARE * 1.4143
    known.set(
      k,
      list.filter((_, i) => far[i] <= reach),
    )
  }
  return known.get(k)
}
const clearance = (x, y, list = lanes) => distance(x, y, nearby(x, y, list))
function distance(x, y, list) {
  let min = Infinity
  for (const [[ax, ay], [bx, by]] of list) {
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
// Where there is water, in red, and hard ground, in green. Small and soft at the
// edges, so that a bank is a slope and not a step.
function watermarks() {
  const canvas = document.createElement('canvas')
  ;[canvas.width, canvas.height] = [W * 3, H * 3]
  const c = canvas.getContext('2d', { alpha: false })
  c.scale(3, 3)
  c.fillStyle = '#000'
  c.fillRect(0, 0, W, H)
  c.lineCap = c.lineJoin = 'round'
  c.globalCompositeOperation = 'lighten'
  const line = (path, wide, col) => {
    c.beginPath()
    for (const [x, y] of path) c.lineTo(x, y)
    c.strokeStyle = col
    c.lineWidth = wide
    c.stroke()
  }
  for (const [grow, n] of [
    [1.1, 40],
    [0.7, 84],
    [0.3, 128],
    [-0.1, 170],
    [-0.6, 212],
    [-1.2, 255],
  ]) {
    line(
      Array.from({ length: H + 4 }, (_, i) => [river(i - 2), i - 2]),
      9.2 + 2 * grow,
      'rgb(' + n + ',0,0)',
    )
    c.fillStyle = 'rgb(' + n + ',0,0)'
    for (const [x, y, a, b] of pools) {
      c.beginPath()
      c.ellipse(x, y, a + grow, b + grow, 0, 0, Math.PI * 2)
      c.fill()
    }
  }
  for (const path of roads) line(path, 4.6, 'rgb(0,255,0)')
  const tex = new T.CanvasTexture(canvas)
  tex.minFilter = tex.magFilter = T.LinearFilter
  tex.generateMipmaps = false
  return tex
}
// `painted` puts the shadows in the picture of the ground, for the 2D map, which
// has no sun. Otherwise there is only a little shade where things stand.
export function buildBoard({ painted = false } = {}) {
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
  for (let j = 0; j < 3300; j++) oval(rand() * VILLAGE.w, rand() * VILLAGE.h, rand() * 0.5, 0.22, '#44392714')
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
  paintCountry(c)
  const water = Array.from({ length: H + 4 }, (_, i) => [river(i - 2), i - 2])
  for (const [size, col] of [
    [13, '#637e57'],
    [10.5, '#d0c692'],
    [9.2, '#486f70'],
    [8.1, '#55888d'],
    [5.7, '#699ea0'],
  ])
    stroke(water, col, size)
  for (let i = 0; i < 180; i++) {
    // The village is laid out from the same run of numbers, so only its own
    // stretch of river may use any up.
    const k = i < 120,
      y = k ? rand() * VILLAGE.h : VILLAGE.h + ((i * 37) % 60) * 1.06,
      x = river(y) + (k ? rand() * 6 : ((i * 29) % 60) / 10) - 3
    stroke(
      [
        [x, y],
        [x + 0.15, y + (k ? rand() : 0.6)],
      ],
      '#abd3bb',
      0.17,
    )
  }
  paintRoads(c)
  // The third crossing is the boardwalk in the marsh.
  for (const y of bridges.slice(0, 2)) {
    const x = river(y)
    batch.box(x, y, 0, 15, 5, 0.55, 0xd6bc91)
    for (const dy of [-2.5, 2.5]) batch.box(x, y + dy, 0, 15, 0.55, 1.5, 0x958272)
    for (let i = -6; i < 7; i += 3)
      for (const dy of [-2.5, 2.5]) batch.box(x + i, y + dy, 0.5, 1, 1, 1.4, 0xc2afa0)
  }
  const built = [],
    buildings = []
  function home(x, y, w, d, h, a, roof, wall) {
    batch.own = buildings.length + 1
    const pt = batch.box(x, y, 0, w, d, h, wall, a),
      ridge = h + d * 0.46
    const A = pt(-w * 0.55, -d * 0.56, h),
      B = pt(w * 0.55, -d * 0.56, h),
      C = pt(w * 0.55, d * 0.56, h),
      D = pt(-w * 0.55, d * 0.56, h)
    const E = pt(-w * 0.55, 0, ridge),
      F = pt(w * 0.55, 0, ridge)
    batch.quad(A, B, F, E, roof, TILES)
    batch.quad(D, C, F, E, roof, TILES)
    batch.tri(A, D, E, wall, STONE)
    batch.tri(B, C, F, wall, STONE)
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
    if (painted) rect(-w * 0.46, -d * 0.35, w * 1.23, d * 1.31, '#49351f66')
    else for (const k of [0.9, 0.55, 0.2]) rect(-w / 2 - k, -d / 2 - k, w + 2 * k, d + 2 * k, '#33241433')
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
      vent: { x: ch[0], y: ch[1], z: h + d * 0.55 + 0.1 },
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
  for (const [[x, y], [X, Y]] of lanes) {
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
  for (const p of places) {
    const b = { id: buildings.length, ...p }
    batch.own = b.id + 1
    build(batch, b)
    built.push([p.x, p.y, Math.hypot(p.w, p.h) * 0.5])
    buildings.push({ ...b, vent: vent(b), end: batch.pos.length / 3 })
  }
  batch.own = 0
  // Cabins take up a number each from the start, but no ground until they are built.
  for (let k = 0; k < PLOTS; k++)
    buildings.push({
      id: PLOT + k,
      plot: true,
      absent: true,
      x: field.x + 6 + 8 * k,
      y: field.y + 6,
      w: 6.6,
      h: 5.2,
      angle: 0,
      height: 5.1,
      end: batch.pos.length / 3,
    })
  // Cranes, rocks and fences are only looked at. Leaving them out of the shapes
  // that can be touched means a jib never hides the roof under it.
  const extra = new Batch()
  dress(extra)
  posts(extra)
  const trees = []
  // Small silhouettes. Everything that grows back shares one draw call.
  const land = growing(),
    // The village is worked out first, exactly as it always was. Then whatever
    // the new roads run over steps aside.
    first = { spots: [], add: (kind, x, y, r, tall, draw) => first.spots.push({ kind, x, y, r, tall, draw }) }
  const shadow = (x, y, r) =>
    painted
      ? oval(x + 0.9, y + 1, r * 1.1, r * 0.88, '#29352355', 0.5)
      : oval(x, y, r * 0.95, r * 0.9, '#25321f3a')
  // Conifers for the most part. Out of the forest a good few have broad leaves.
  const sprout = (i, r, h, shade, broad) => (b, spent, x, y) => {
    if (spent) {
      b.box(x, y, 0, 0.8, 0.8, 0.75, 0x6e5238, i)
      b.box(x, y, 0.75, 0.62, 0.62, 0.05, 0xd9b27c, i)
      return
    }
    if (broad) {
      b.cone(x, y, 0, 0.5, h * 0.75, 4, 0x6b4f36)
      b.crown(x, y, h * 0.3, r * 1.08, h * 0.72, 6, broad, i)
      return
    }
    b.cone(x, y, 0, 0.44, 2.6, 4, 0x664e36)
    b.cone(x, y, 0.83, r, h * 0.84, 6, shade, i)
    if (i % 2 === 0) b.cone(x, y, h * 0.4, r * 0.78, h * 0.7, 5, shade, i + 0.3)
  }
  for (let i = 0; i < 870; i++) {
    let x = rand() * VILLAGE.w,
      y = rand() * VILLAGE.h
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
      shade = greens[i % 5]
    first.add('tree', x, y, r, h, sprout(i, r, h, shade, i % 5 < 2 && leafy[i % 7]))
  }
  scatter(first, clear)
  for (const p of first.spots) {
    const [x, y] = aside(p, first.spots, clear)
    p.x = x
    p.y = y
    if (p.kind === 'tree') {
      shadow(x, y, p.r)
      trees.push([x, y])
    }
    land.add(p.kind, x, y, p.r, p.tall, p.draw)
  }
  let count = 0
  furnish(land, {
    away: (x, y) => clearance(x, y, roads),
    houses: clear,
    oval,
    painted,
    plant(x, y, rand) {
      const i = count++,
        r = 0.9 + rand() * 1.35,
        h = 2.8 + r * 2.2
      shadow(x, y, r)
      trees.push([x, y])
      land.add(
        'tree',
        x,
        y,
        r,
        h,
        sprout(i, r, h, greens[(i * 3) % 5], zoneAt(x, y).key !== 'forest' && i % 2 === 0 && leafy[i % 7]),
      )
    },
  })
  paintLabels(c)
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
  rect(23, 115.2, 22, 8.2, '#eee1b2')
  rect(23.7, 115.9, 20.6, 6.8, '#2e4239')
  c.fillStyle = '#f9edc5'
  c.font = 'bold 2.9px sans-serif'
  c.fillText('ALDERWICK', 34, 120.3, 19)
  const picture = limitedTexture(canvas, 'ground'),
    surface = new T.Mesh(new T.PlaneGeometry(W * U, H * U), floor(picture, watermarks()))
  surface.userData.picture = canvas
  // The tray it all sits in is made of wood.
  batch.kind = PLANKS
  batch.box(W / 2, H / 2, -3, W + 0.8, H + 0.8, 2.9, 0x6d5039)
  batch.quad([-0.4, -0.4, -3], [W + 0.4, -0.4, -3], [W + 0.4, H + 0.4, -3], [-0.4, H + 0.4, -3], 0x614734)
  for (const y of [-0.48, H + 0.48]) batch.box(W / 2, y, -2, W + 2, 1, 2.55, 0xd7ae6a)
  for (const x of [-0.48, W + 0.48]) batch.box(x, H / 2, -2, 1, H, 2.55, 0xd7ae6a)
  const town = batch.finish()
  const scenery = extra.finish()
  scenery.name = 'Scenery'
  root.add(surface, town, scenery, land.finish())
  const boards = signposts(root)
  // Grass wherever nothing else is, and a few birds. The 2D map does without.
  const taken = new Map(),
    square = (n) => Math.floor(n / SQUARE)
  for (const p of land.spots)
    for (let u = square(p.x - p.r - 0.35); u <= square(p.x + p.r + 0.35); u++)
      for (let v = square(p.y - p.r - 0.35); v <= square(p.y + p.r + 0.35); v++) {
        const k = u + v * 1000
        if (!taken.has(k)) taken.set(k, [])
        taken.get(k).push(p)
      }
  const grass =
    !painted &&
    meadow(
      root,
      canvas,
      (x, y) =>
        !taken
          .get(square(x) + square(y) * 1000)
          ?.some((p) => (p.x - x) ** 2 + (p.y - y) ** 2 <= (p.r + 0.35) ** 2) &&
        clearance(x, y, roads) > 3.2 &&
        clear(x, y, 1.1),
    )
  if (!painted) crows(root)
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
    scenery,
    boards,
    grass,
    land: land.mesh,
    spots: land.spots,
    spotAt: land.at,
    tend: land.tend,
    works: works.mesh,
    develop: works.develop,
    lift: works.lift,
    rings,
    colliders: [surface, town, land.mesh],
    // Whatever the sun throws a shadow of. The walls join them in main.mjs.
    casters: [town, scenery, land.mesh, works.mesh, boards].map((mesh) => ({ mesh })),
    trees,
    buildings,
    firstBuilding,
    buildingAt,
    // Put each cabin where this game has it. Says whether anything has moved.
    settle(s) {
      const at = new Map(cabins(s?.field).map((v) => [v.id, v]))
      let changed = false
      for (const b of buildings) {
        if (!b.plot) continue
        const p = at.get(b.id)
        if (!p === b.absent && (!p || (p.x === b.x && p.y === b.y))) continue
        Object.assign(b, p ? { x: p.x, y: p.y, absent: false } : { absent: true })
        changed = true
      }
      return changed
    },
    // Cabins and signposts have no shape in the grid that everything else is
    // looked up in, so a ray is measured against their boxes instead.
    strike(ray, best = Infinity) {
      let out = -1
      const try_ = (id, x, y, w, h, tall, low = 0) => {
        const r = inside(ray, x, y, w, h, tall, low)
        if (r < best) {
          best = r
          out = id
        }
      }
      for (const b of buildings) if (b.plot && !b.absent) try_(b.id, b.x, b.y, b.w + 0.8, b.h + 0.8, b.height)
      signs.forEach(({ sign: [x, y] }, i) => try_(PLACE + i, x, y, 10.6, 1.8, 3.3, 1))
      return out < 0 ? null : { id: out, dist: best }
    },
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
      const sign = signs[id - PLACE]?.sign
      if (sign) rings[side].round(...sign, 5.4)
      else rings[side].show(id - SPOT)
      markers.hover(side, id < SPOT ? id : -1)
    },
  }
}
// How far along a ray, in the metres of the map, the box over a place is.
function inside(ray, x, y, w, h, tall, low) {
  const { origin: o, direction: d } = ray
  let near = 0,
    far = Infinity
  for (const [at, way, a, b] of [
    [o.x, d.x, (x - w / 2 - W / 2) * U, (x + w / 2 - W / 2) * U],
    [o.y, d.y, (H / 2 - y - h / 2) * U, (H / 2 - y + h / 2) * U],
    [o.z, d.z, low * U, tall * U],
  ]) {
    if (Math.abs(way) < 1e-9) {
      if (at < a || at > b) return Infinity
      continue
    }
    const p = (a - at) / way,
      q = (b - at) / way
    near = Math.max(near, Math.min(p, q))
    far = Math.min(far, Math.max(p, q))
  }
  return near <= far ? near : Infinity
}
// The purpose-built places. A house that has been given a job is left out of the
// town, and what replaced it is drawn here. All of them share one draw call.
function landmarks(root, town, buildings, first, reshape) {
  const mesh = new T.Mesh(new T.BufferGeometry(), solid()),
    built = buildings.map(() => null),
    heights = buildings.map((b) => b.height),
    vents = buildings.map((b) => b.vent),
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
      rgb = new Uint8Array((size / 3) * 4),
      nor = new Int8Array((size / 3) * 4)
    let n = 0
    for (const v of shown) {
      pos.set(v.pos, n)
      rgb.set(v.rgb, (n / 3) * 4)
      nor.set(v.nor, (n / 3) * 4)
      n += v.pos.length
    }
    mesh.geometry.dispose()
    const g = (mesh.geometry = new T.BufferGeometry())
    g.setAttribute('position', new T.BufferAttribute(pos, 3))
    g.setAttribute('color', new T.BufferAttribute(rgb, 4, true))
    g.setAttribute('nor', new T.BufferAttribute(nor, 4, true))
    mesh.visible = size > 0
  }
  return {
    mesh,
    // Says which of them have changed.
    develop(s) {
      const changed = []
      for (const b of buildings) {
        const q = s?.sites[b.id],
          key =
            q?.owned && q.sector >= 0 ? q.sector + '/' + q.rank : b.plot && !b.absent ? [b.x, b.y].join() : ''
        if ((built[b.id]?.key || '') === key) continue
        changed.push(b)
        if (key) {
          const batch = new Batch()
          batch.own = b.id + 1
          if (q.sector >= 0) raiseLandmark(batch, b, q.sector, q.rank)
          else cabin(batch, b)
          built[b.id] = {
            key,
            pos: new Float32Array(batch.pos),
            rgb: new Uint8Array(batch.rgb),
            nor: new Int8Array(batch.nor),
          }
        } else built[b.id] = null
        b.height = key && q.sector >= 0 ? stature(q.sector) : heights[b.id]
        b.vent = !key ? vents[b.id] : q.sector >= 0 ? chimney(b, q.sector) : vent(b)
        house(b.id)
        reshape(b.id, built[b.id])
      }
      if (!changed.length) return changed
      geom.userData.version = (geom.userData.version || 0) + 1
      gather()
      return changed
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
    draw(batch, false, x, y)
    const mid = batch.pos.length / 3
    draw(batch, true, x, y)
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
            if (p) this.round(p.x, p.y, p.r)
            else ring.visible = false
          },
          round(x, y, r) {
            ring.visible = true
            ring.position.set((x - W / 2) * U, (H / 2 - y) * U, 0.002)
            ring.scale.setScalar((r + 0.7) * U)
          },
        }
      }),
  }
}
// Broad leaves are lighter, and one or two have begun to turn.
const leafy = [0x6f9440, 0x7fa04a, 0x5f8a45, 0x88a24c, 0x6a8c3a, 0xb08a3a, 0x7a9a50]
const greens = [0x345b42, 0x426b48, 0x597942, 0x3b6445, 0x547440]
// Somewhere close by for whatever a new road runs over.
function aside(p, all, clear) {
  const fits = (x, y) =>
    clearance(x, y, fresh) > 2.5 + p.r && clearance(x, y) > (p.kind === 'tree' ? 3.7 : 3.3 + p.r)
  if (clearance(p.x, p.y, fresh) > 2.5 + p.r) return [p.x, p.y]
  for (let far = 1; far < 16; far += 0.7)
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2 + far,
        x = p.x + far * Math.cos(a),
        y = p.y + far * Math.sin(a)
      if (x < 5 || y < 5 || x > VILLAGE.w - 3 || y > VILLAGE.h - 3 || !fits(x, y)) continue
      if (Math.abs(x - river(y)) < 6.4 + p.r || !clear(x, y, p.r + 1.2)) continue
      if (all.every((q) => q === p || (q.x - x) ** 2 + (q.y - y) ** 2 > (q.r + p.r + 0.2) ** 2)) return [x, y]
    }
  return [p.x, p.y]
}
// Everything but the trees, spread evenly and clear of roads, houses and water.
function scatter(land, clear) {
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
  for (const [kind, count] of [
    ['crop', 44],
    ['rock', 28],
    ['spring', 26],
    ['herb', 18],
    ['scrap', 20],
    ['metal', 12],
    ['cloth', 11],
    ['planks', 16],
    ['tools', 9],
  ]) {
    const mine = [],
      [r, tall, draw] = looks[kind]
    for (let n = 0; n < count; n++) {
      let best = -1,
        at
      for (let k = 0, tries = 0; k < 12 && tries < 900; tries++) {
        const x = rand() * VILLAGE.w,
          y = rand() * VILLAGE.h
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
      const a = rand() * Math.PI,
        turn = rand()
      land.add(kind, ...at, r, tall, (b, spent, x, y) => {
        const c = Math.cos(a),
          s = Math.sin(a)
        draw(
          (u, v, z, w, d, h, col, spin = 0) =>
            b.box(x + u * c - v * s, y + u * s + v * c, z, w, d, h, col, a + spin),
          spent,
          (u, v, z, r, h, n, col) => b.cone(x + u * c - v * s, y + u * s + v * c, z, r, h, n, col, a),
          turn,
        )
      })
    }
  }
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
    const place = `
attribute vec4 spot,size;
vec3 place(){
  vec2 p=position.xy*size.xy*mix(size.w,1.,position.z);
  float c=cos(spot.w),s=sin(spot.w);
  vec3 at=vec3(spot.xy+vec2(p.x*c-p.y*s,p.y*c+p.x*s),spot.z+position.z*size.z);
  return vec3((at.x-${W / 2}.)*${U},(${H / 2}.-at.y)*${U},at.z*${U});
}
`
    const material = rig.join(
      new T.ShaderMaterial({
        uniforms: { ...rig.uniforms },
        side: T.DoubleSide,
        vertexShader:
          place +
          `
attribute vec3 tint;
attribute float face;
uniform vec3 sunDir;
uniform mat4 shadowMat;
varying vec3 col,lands;
varying vec4 tone;
varying vec2 xy;
void main(){
  vec3 p=place();
  // A side slopes back when the top is wider or narrower than the foot.
  float turn=spot.w+(face-1.)*1.5707963,lean=face>3.5?0.:clamp((size.w-1.)*size.x*.5/max(size.z,.01),-3.,3.);
  vec3 n=face>3.5?vec3(0.,0.,1.):normalize(vec3(cos(turn),-sin(turn),lean));
  col=tint;
  xy=vec2(p.x/${U}+${W / 2}.,${H / 2}.-p.y/${U});
  tone=vec4(dot(n,sunDir),n.z,spot.z+position.z*size.z,0.);
  lands=(shadowMat*vec4(p+n*(tone.x<0.?-1.:1.)*.18*${U},1.)).xyz;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`,
        fragmentShader:
          rig.common +
          `
varying vec3 col,lands;
varying vec4 tone;
varying vec2 xy;
void main(){
  vec3 light=mix(landCol,skyCol,tone.y*.5+.5);
  if(tone.y<.6)light*=mix(.78,1.,smoothstep(0.,1.6,tone.z));
  light+=sunCol*max(tone.x,0.)*sunny(lands)*overcast(xy)+lamps(xy,tone.z);
  gl_FragColor=vec4(misty(col*light*(1.-.14*rain),xy,tone.z),1.);
  #include <colorspace_fragment>
}`,
      }),
    )
    this.depth = blockDepth(place)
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
  const shades = [0, 0xa9632d, 0xb2a79a, 0x596971, 0x334356]
  // What the player has put up in the open field, and what is only planned: pegs
  // and string until a builder has been.
  function pieces(s) {
    for (const [key, p] of Object.entries(s.field?.pieces || {})) {
      const [x, y] = middle(key),
        angle = key[0] === 'v' ? Math.PI / 2 : 0,
        c = Math.cos(angle),
        a = Math.sin(angle),
        put = (u, v, z, w, d, h, col, spin = 0, foot = 1) =>
          batch.box(x + u * c - v * a, y + u * a + v * c, z, w, d, h, col, angle + spin, foot)
      if (!p.done) {
        plan(p.kind, put)
        continue
      }
      if (p.kind === 'cabin') continue
      const tier = p.tier,
        left = p.hp / toughness(p.kind, tier),
        col = p.drop ? 0xc96a4a : shades[tier],
        tall = 1.75 + tier * 0.47
      if (p.kind === 'wall') {
        put(0, 0, 0, 4.1, 0.82, 0.5, 0x78695a)
        for (let k = 0; k < 5; k++) {
          // It loses its planks one by one as it is beaten down.
          const gone = left < 0.8 - k * 0.17
          put(-1.6 + k * 0.8, 0, 0.45, 0.76, 0.48, gone ? 0.5 + (k % 2) * 0.4 : tall + (k % 2 ? 0 : 0.3), col)
        }
        put(0, 0, 1.35, 4, 0.64, 0.22, 0x523728)
        for (const u of [-2, 2]) put(u, 0, 0, 0.7, 0.9, tall + 0.7, 0x584533)
      } else if (p.kind === 'gate') {
        const top = 3.4 + tier * 0.4
        for (const u of [-1.75, 1.75]) put(u, 0, 0, 0.75, 0.95, top, 0x4b3726)
        put(0, 0, top - 0.5, 4.2, 0.55, 0.5, 0x4b3726)
        put(0, 0, top, 1.6, 0.7, 0.5, 0xf2c84b)
        // Both leaves ajar.
        for (const e of [-1, 1])
          put(e * 1.15, 0.42, 0.15, 1.1, 0.2, 2.2, tier > 1 ? col : 0x8a6238, -e * 0.75)
      } else if (p.kind === 'tower') {
        const top = 5.6 + tier * 0.5
        for (const u of [-0.95, 0.95])
          for (const v of [-0.95, 0.95]) put(u, v, 0, 0.36, 0.36, top + 1.9, tier > 1 ? col : 0x7d5b38)
        put(0, 0, 0, 2.6, 2.6, 0.45, 0x78695a)
        for (const z of [1.7, 3.6]) put(0, 0, z, 2.1, 2.1, 0.18, 0x523728)
        put(0, 0, top - 0.3, 3, 3, 0.3, 0x8a6a45)
        for (const [u, v, w, d] of [
          [0, 1.35, 3, 0.18],
          [0, -1.35, 3, 0.18],
          [1.35, 0, 0.18, 3],
          [-1.35, 0, 0.18, 3],
        ])
          put(u, v, top, w, d, 0.85, col)
        put(0, 0, top + 1.8, 0.5, 0.5, 1.2, 0xc4553a, Math.PI / 4, 7)
      } else {
        // A tent, with its flap facing the field gate.
        put(0, 0, 0, 3.3, 3.3, 0.1, 0xa98f66)
        put(
          0,
          0,
          0.1,
          0.34,
          0.34,
          2.5,
          [0xe9e2cf, 0x7f9c6a, 0xd9a35a, 0x6f8fa0][(key.length * 7 + key.charCodeAt(1)) % 4],
          0,
          9,
        )
        put(0, 1.28, 0.1, 0.9, 0.25, 1.1, 0x4a3b2c)
        put(0, 0, 2.5, 0.12, 0.12, 0.6, 0x6f4a2c)
      }
    }
  }
  function plan(kind, put) {
    const peg = 0xf4e7b8,
      tape = 0xffc83d
    if (kind === 'wall' || kind === 'gate') {
      for (const u of [-1.9, 1.9]) put(u, 0, 0, 0.28, 0.28, 1.5, peg)
      put(0, 0, 1.05, 3.8, 0.12, 0.2, tape)
      if (kind === 'gate') for (const u of [-1.2, 1.2]) put(u, 0, 0, 0.2, 0.2, 2.6, tape)
      return
    }
    const r = { tower: 1.2, tent: 1.6, cabin: 3.5 }[kind]
    for (const [u, v] of [
      [-r, -r],
      [r, -r],
      [r, r],
      [-r, r],
    ])
      put(u, v, 0, 0.28, 0.28, 1.5, peg)
    for (const s of [-1, 1]) {
      put(0, s * r, 1.05, 2 * r, 0.12, 0.2, tape)
      put(s * r, 0, 1.05, 0.12, 2 * r, 0.2, tape)
    }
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
    for (const { ids, line, gates, field: own } of s.yards || []) {
      // Those in the open field are drawn a piece at a time.
      if (own) continue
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
    pieces(s)
    // Where the walls have been beaten down, only the stumps are left.
    for (const b of board.buildings) {
      const q = s.sites[b.id]
      if (!q.wall || q.integrity || b.plot) continue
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
  const geo = town.geometry.attributes,
    linear = Array.from({ length: 256 }, (_, n) => (n / 255) ** 2.2)
  function glow(positions, colours, normals) {
    const model = new T.BufferGeometry()
    model.setAttribute('position', new T.BufferAttribute(positions, 3))
    // Keep one side darker than another and the windows dark, even at night.
    const shade = new Float32Array(positions.length)
    for (let j = 0; j < shade.length; j += 3) {
      const k = (j / 3) * 4,
        side = shadeOf(normals[k] / 127, normals[k + 1] / 127, normals[k + 2] / 127),
        intensity = (side * (linear[colours[k]] + linear[colours[k + 1]] + linear[colours[k + 2]])) / 3
      shade.fill(Math.min(1.35, 0.12 + Math.sqrt(intensity) * 1.55 + positions[j + 2] * 7), j, j + 3)
    }
    model.setAttribute('color', new T.BufferAttribute(shade, 3))
    return model
  }
  const houses = buildings.map((b, i) => {
    const range = [i ? buildings[i - 1].end : first, b.end],
      part = (name) => geo[name].array.subarray(...range.map((k) => k * geo[name].itemSize))
    return glow(part('position'), part('color'), part('nor'))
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
      shapes[id] = v ? glow(v.pos, v.rgb, v.nor) : houses[id]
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
    model = batch.finish(indoors())
    model.name = 'Facility interior'
    root.add(model)
  }
  return { show, close }
}
