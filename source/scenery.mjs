// How the country round the village looks: the painted ground, the buildings in
// each place, and everything lying about between them. All of it goes into the
// same few meshes as the village, so a bigger map costs no more draw calls.
import * as T from './three.mjs'
import { W, H, U, nodes, edges, corner, old, river, randomSeed } from './layout.mjs'
import { zones, zoneOf, zoneAt, places, pools, solids, signs, wet, inland } from './zones.mjs'
import { pen, funnel } from './landmarks.mjs'
import { PLAIN, TILES, PLANKS, board } from './light.mjs'

const streets = new Set(['a', 'b', 'c', 'd'].flatMap((k) => [1, 2, 3].map((n) => corner[k + n])))
// Asphalt in the city, planks over the marsh, ruts across the field.
export function surfaceOf(k) {
  if (k < old.edges) return 'road'
  const [a, b] = edges[k]
  if (streets.has(a) && streets.has(b)) return 'street'
  const [p, q] = [nodes[a], nodes[b]],
    { key } = zoneAt((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
  return { field: 'track', marsh: 'boards', forest: 'path', site: 'mud', quarry: 'gravel' }[key] || 'road'
}
const surfaces = {
  road: [
    [5.7, '#74754f'],
    [5, '#bda779'],
    [3.9, '#e5d3a5'],
  ],
  street: [
    [6.4, '#cfcabb'],
    [5.7, '#8b8a84'],
    [5.1, '#53575b'],
  ],
  boards: [
    [3.7, '#4b3a26'],
    [3.1, '#a9825a'],
  ],
  track: [
    [2.8, '#8fa257'],
    [2.1, '#b9ab74'],
  ],
  path: [
    [3.8, '#5f6b42'],
    [3, '#a48d62'],
    [2.2, '#bda778'],
  ],
  mud: [
    [5.4, '#7d6646'],
    [4.2, '#a78a62'],
  ],
  gravel: [
    [5.4, '#8e8472'],
    [4.4, '#cbc0aa'],
  ],
}
const tools = (c) => ({
  rect(x, y, w, h, col) {
    c.fillStyle = col
    c.fillRect(x, y, w, h)
  },
  oval(x, y, rx, ry, col, ang = 0) {
    c.fillStyle = col
    c.beginPath()
    c.ellipse(x, y, rx, ry, ang, 0, 2 * Math.PI)
    c.fill()
  },
  stroke(path, col, w, dash = []) {
    c.beginPath()
    for (const [x, y] of path) c.lineTo(x, y)
    c.strokeStyle = col
    c.lineWidth = w
    c.setLineDash(dash)
    // A dash with round ends would run into the next.
    c.lineCap = dash.length ? 'butt' : 'round'
    c.stroke()
    c.setLineDash([])
    c.lineCap = 'round'
  },
})
// Everything under foot outside the village. Roads and the river go on top.
export function paintCountry(c) {
  const rand = randomSeed(6120),
    { rect, oval, stroke } = tools(c)
  // A rectangle with an edge nobody drew with a ruler.
  function patch([l, t, r, b], col, wild = 1.6) {
    const pts = [],
      side = (x0, y0, x1, y1) => {
        const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 5))
        for (let i = 0; i < n; i++)
          pts.push([
            x0 + ((x1 - x0) * i) / n + (rand() - 0.5) * 2 * wild,
            y0 + ((y1 - y0) * i) / n + (rand() - 0.5) * 2 * wild,
          ])
      }
    side(l, t, r, t)
    side(r, t, r, b)
    side(r, b, l, b)
    side(l, b, l, t)
    c.fillStyle = col
    c.beginPath()
    pts.forEach(([x, y], i) => {
      const [u, v] = pts[(i + 1) % pts.length]
      c.quadraticCurveTo(x, y, (x + u) / 2, (y + v) / 2)
    })
    c.closePath()
    c.fill()
  }
  const speckle = ([l, t, r, b], n, size, cols) => {
    for (let i = 0; i < n; i++) {
      const k = 0.4 + rand() * 0.9
      oval(
        l + rand() * (r - l),
        t + rand() * (b - t),
        size * k,
        size * k * (0.5 + rand() * 0.4),
        cols[i % cols.length],
        rand() * 3,
      )
    }
  }
  const { site, forest, quarry, farm, marsh, city } = zoneOf
  c.save()
  // Only the country is painted over. The village keeps its own fields.
  c.beginPath()
  for (let y = -2; y <= 126; y += 4) c.lineTo(190.4 + 1.3 * Math.sin(y * 0.31), y)
  for (let x = 190; x >= -2; x -= 4) c.lineTo(x, 126.6 + 0.9 * Math.sin(x * 0.27))
  c.lineTo(-2, H + 2)
  c.lineTo(W + 2, H + 2)
  c.lineTo(W + 2, -2)
  c.closePath()
  c.clip()
  rect(-2, -2, W + 4, H + 4, '#a7ae74')
  speckle([188, 0, W, H], 260, 5, ['#9fa86c66', '#b4b67d66', '#98a56866'])
  speckle([0, 124, 192, H], 220, 5, ['#9fa86c66', '#b4b67d66', '#98a56866'])

  // The forest floor.
  patch(forest.at, '#748c54', 2.4)
  speckle(forest.at, 420, 2.4, ['#5c774766', '#86995c55', '#4f6b3f55', '#8c805255'])
  for (const [x, y, r] of [
    [226, 27.5, 8],
    [247, 27.5, 9.5],
    [273, 9, 5.4],
    [205.5, 9.5, 5],
  ]) {
    oval(x, y, r, r * 0.78, '#a39a68')
    oval(x, y, r * 0.8, r * 0.6, '#b8aa78')
  }

  // City blocks, with a kerb round each and the streets left between them.
  patch([194.5, 53.5, 286.5, 124.5], '#96968b', 1)
  const X = [204, 232, 260, 283],
    Y = [60, 90, 118]
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 2; j++) {
      const [l, t, w, h] = [X[i] + 3.1, Y[j] + 3.1, X[i + 1] - X[i] - 6.2, Y[j + 1] - Y[j] - 6.2]
      rect(l, t, w, h, '#d9d4c4')
      rect(
        l + 0.5,
        t + 0.5,
        w - 1,
        h - 1,
        ['#c9cfc8', '#bdbab0', '#aeb8be', '#bcb6a6', '#b8b2a0', '#b3b0a6'][i + 3 * j],
      )
      for (let k = 0; k < 40; k++)
        rect(l + 1 + rand() * (w - 3), t + 1 + rand() * (h - 2), 0.6 + rand() * 1.6, 0.12, '#6e6c6233')
    }
  // Car parks at the hospital, the police station and the supermarket.
  const bays = (x, y, n, wide = 2.9, deep = 4.6) => {
    rect(x, y, n * wide, deep, '#6d7175')
    for (let i = 0; i <= n; i++) rect(x + i * wide - 0.07, y, 0.14, deep, '#f1efe2')
  }
  bays(208.6, 82, 6)
  bays(264.4, 80.4, 4)
  bays(236.6, 87.4, 1, 0.01, 0.01)
  // Grass and paths in front of City hall, round the fountain.
  rect(236, 105.4, 20, 8.6, '#93a868')
  rect(244.4, 104, 3.2, 10.6, '#d8cfb4')
  rect(236, 108.2, 20, 2.8, '#d8cfb4')
  oval(246, 109.6, 4, 4, '#d8cfb4')
  // The forecourt.
  rect(264, 103, 15, 3.6, '#84878a')

  // Mud, tyre marks, and concrete already poured.
  patch(site.at, '#a78e66', 1.4)
  speckle(site.at, 260, 1.9, ['#8d735044', '#bfa67a55', '#7b654844'])
  for (let i = 0; i < 9; i++) {
    const x = 164 + rand() * 34,
      y = 134 + rand() * 48,
      a = rand() * 3,
      path = Array.from({ length: 9 }, (_, k) => [
        x + Math.cos(a + k * 0.16) * k * 2.2,
        y + Math.sin(a + k * 0.16) * k * 2.2,
      ])
    for (const d of [0, 1.1])
      stroke(
        path.map(([u, v]) => [u + d, v + d * 0.4]),
        '#6f5a4066',
        0.4,
        [0.5, 0.28],
      )
  }
  rect(172, 152.4, 28, 21, '#b7b2a3')
  rect(173, 153.4, 26, 19, '#c3beae')
  for (let k = 0; k < 14; k++) rect(172 + k * 2, 152, 1, 0.7, k % 2 ? '#2c2c2a' : '#f0c33a')
  // The foundation pit, with its steel laid ready.
  rect(175, 174.8, 23, 7.8, '#6d5a42')
  rect(175.9, 175.6, 21, 6, '#3d342a')
  for (let k = 0; k < 14; k++) rect(176.6 + k * 1.5, 175.8, 0.12, 5.6, '#a5673a')
  for (let k = 0; k < 5; k++) rect(176.2, 176.3 + k * 1.15, 20.4, 0.12, '#a5673a')

  // Farmland, ploughed in strips.
  patch(farm.at, '#aab169', 1.4)
  for (const [l, t, w, h, col] of [
    [210.6, 135.2, 16.6, 8.8, '#cda94c'],
    [232.8, 127.6, 18, 15, '#d3b257'],
    [210.6, 172.4, 16.8, 17, '#c79f46'],
    [232.8, 160.6, 18.4, 29, '#d0ad50'],
  ]) {
    rect(l - 0.6, t - 0.6, w + 1.2, h + 1.2, '#7e7a43')
    rect(l, t, w, h, col)
    for (let y = t + 0.4; y < t + h; y += 0.9) rect(l, y, w, 0.3, '#a67f3466')
  }
  rect(210.4, 143.8, 17.2, 11, '#b9a878')
  rect(233.6, 143.4, 17, 13, '#b9a878')
  rect(210, 162, 17, 10, '#b9a878')

  // The quarry, cut down in steps.
  patch(quarry.at, '#b9ad95', 1.2)
  for (const [k, col] of [
    [1, '#a69a83'],
    [0.84, '#c1b69f'],
    [0.66, '#aca089'],
    [0.5, '#cbc1ab'],
    [0.3, '#b7ac95'],
  ])
    oval(270.4, 160, 16 * k, 29 * k, col, -0.05)
  speckle(quarry.at, 320, 0.8, ['#8c826e66', '#dcd4c066', '#7a715f44'])

  // The marsh.
  patch(marsh.at, '#7f8d5b', 2)
  speckle(marsh.at, 420, 2.2, ['#6b7c4f66', '#94975f55', '#5c714d55', '#8b7f5344'])

  // The open field, mown in long stripes, with flowers nobody picks.
  patch([1.5, 131.8, 104, 190.4], '#9db866', 1.6)
  for (let k = 0; k < 13; k++) rect(2 + k * 8, 132.4, 4, 57.6, '#ffffff12')
  speckle([2, 132, 104, 190], 160, 3.4, ['#8fae5b44', '#aec27644'])
  for (let i = 0; i < 420; i++)
    oval(2 + rand() * 101, 132.6 + rand() * 57, 0.2, 0.2, ['#fff3b0', '#ffffff', '#f3c6da', '#ffe066'][i % 4])
  c.restore()

  // Pools, over the edge of whatever they lie in.
  for (const [x, y, a, b] of pools) {
    oval(x, y, a + 1.3, b + 1.2, '#5f6f45')
    oval(x, y, a + 0.5, b + 0.45, '#b3ab78')
    oval(x, y, a, b, '#486f70')
    oval(x - 0.3, y - 0.25, a * 0.86, b * 0.84, '#558a8e')
    oval(x - 0.8, y - 0.6, a * 0.5, b * 0.45, '#74a8a6aa')
    for (let k = 0; k < 4; k++)
      oval(x + (rand() - 0.5) * a * 1.5, y + (rand() - 0.5) * b * 1.4, 0.5, 0.36, '#7fa35c')
  }
}
export function paintRoads(c) {
  const { stroke, rect } = tools(c),
    path = (k) => edges[k].map((n) => nodes[n]),
    kinds = ['track', 'path', 'mud', 'gravel', 'boards', 'road', 'street'],
    of = Object.fromEntries(
      kinds.map((kind) => [kind, edges.map((_, k) => k).filter((k) => surfaceOf(k) === kind)]),
    )
  // The edges of every road, then the middles, so that they run into each other.
  for (let layer = 0; layer < 3; layer++)
    for (const kind of kinds) {
      const all = surfaces[kind],
        at = layer === 2 ? all.length - 1 : layer < all.length - 1 ? layer : -1
      if (at >= 0) for (const k of of[kind]) stroke(path(k), all[at][1], all[at][0])
    }
  for (const k of of.road) stroke(path(k), '#c3ac82', 0.26)
  for (const k of of.street) stroke(path(k), '#efe8cf', 0.26, [1.5, 1.4])
  for (const k of of.boards) stroke(path(k), '#7b5b39', 3, [0.12, 0.62])
  for (const kind of ['track', 'mud', 'path'])
    for (const k of of[kind]) {
      const [[x, y], [u, v]] = path(k),
        n = Math.hypot(u - x, v - y),
        a = (-(v - y) / n) * 0.55,
        b = ((u - x) / n) * 0.55
      for (const s of [-1, 1])
        stroke(
          [
            [x + a * s, y + b * s],
            [u + a * s, v + b * s],
          ],
          kind === 'track' ? '#9a8a5866' : '#6e593f55',
          0.42,
        )
    }
  // Crossings where the streets meet.
  for (const n of streets) {
    const [x, y] = nodes[n]
    rect(x - 2.5, y - 2.5, 5, 5, '#53575b')
    for (let k = -2; k <= 2; k++) {
      rect(x + k * 0.95 - 0.25, y - 4.1, 0.5, 1.2, '#e9e5d6')
      rect(x + k * 0.95 - 0.25, y + 2.9, 0.5, 1.2, '#e9e5d6')
      rect(x - 4.1, y + k * 0.95 - 0.25, 1.2, 0.5, '#e9e5d6')
      rect(x + 2.9, y + k * 0.95 - 0.25, 1.2, 0.5, '#e9e5d6')
    }
  }
}
// The names on the ground, big enough to read with the whole map in view.
const labels = [
  ['FOREST', 214, 46.6, 5.4],
  ['MINI CITY', 218, 124.8, 3.4],
  ['BUILDING SITE', 185, 190.3, 3.2],
  ['QUARRY', 263.4, 175, 3],
  ['MARSH', 109, 189.6, 3.2],
  ['OPEN FIELD', 53, 172, 7],
]
// Nothing is put down on top of them.
const lettered = (x, y, r) =>
  labels.some(
    ([text, u, v, size]) =>
      Math.abs(x - u) < text.length * size * 0.36 + r && y > v - size - r && y < v + size * 0.2 + r,
  )
export function paintLabels(c) {
  c.textAlign = 'center'
  for (const [text, x, y, size] of labels) {
    c.font = 'bold ' + size + 'px sans-serif'
    c.lineWidth = size * 0.16
    c.strokeStyle = '#1f2f2744'
    c.strokeText(text, x, y)
    c.fillStyle = '#fff8dccc'
    c.fillText(text, x, y)
  }
}

// ----------------------------------------------------------------- buildings
const white = 0xf0eee4,
  steel = 0x7d8890,
  dark = 0x35393b,
  glass = 0x5d8ea0,
  pane = 0x2f424c,
  brick = 0xa8563e,
  concrete = 0xb7b3a6,
  rust = 0x9c5a36,
  yellow = 0xf2b825,
  timber = 0x9a7148
const each = (n, fn) => {
  for (let i = 0; i < n; i++) fn(i, n > 1 ? i / (n - 1) - 0.5 : 0)
}
// A strip of dark windows right round each floor.
const bands = (p, u, v, w, d, from, step, n, tall, col = pane) =>
  each(n, (i) => p.box(u, v, from + i * step, w + 0.08, d + 0.08, tall, col))
const flats = (shade, trim) => (p, w, d, h) => {
  p.box(0, 0, 0, w, d, h - 1.4, shade)
  const floors = Math.floor((h - 3.4) / 2.7)
  p.box(0, 0, 0, w + 0.1, d + 0.1, 0.9, dark)
  each(floors, (i) => {
    const z = 2.9 + i * 2.7
    for (const s of [-1, 1]) {
      each(3, (k, f) =>
        p.box(f * w * 0.62, s * (d / 2 + 0.03), z, 1.3, 0.08, 1.3, (i + k) % 4 ? pane : 0x9fb9b4),
      )
      p.box(s * w * 0.31, d / 2 + 0.55, z - 0.35, w * 0.3, 1.1, 0.2, trim)
      p.box(s * w * 0.31, d / 2 + 1.05, z - 0.15, w * 0.3, 0.1, 0.8, trim)
      p.box(s * (w / 2 + 0.03), 0, z, 0.08, d * 0.5, 1.1, pane)
    }
  })
  p.box(0, d / 2 + 0.05, 0, 1.7, 0.16, 2.2, 0x4d3b2c)
  p.box(0, 0, h - 1.4, w + 0.5, d + 0.5, 0.4, trim)
  p.box(-w * 0.22, -d * 0.2, h - 1, 2.2, 2.2, 1.7, 0x9b9a92)
  p.drum(w * 0.24, d * 0.18, h - 0.6, 0.95, 1.7, 8, 0x7a5a3c)
}
export const models = {
  'Ranger station'(p, w, d) {
    p.box(0, 0, 0, w * 1.12, d * 1.3, 0.3, 0x8a6a45)
    p.box(0, 0, 0.3, w, d, 3, 0x7d5733)
    each(5, (i) => p.box(0, 0, 0.6 + i * 0.56, w + 0.14, d + 0.14, 0.14, 0x5e3f24))
    p.gable(0, 0, 3.3, w * 1.12, d * 1.24, 2.6, 0x3f6b45)
    for (const u of [-0.3, 0.3]) p.box(u * w, d / 2 + 0.06, 1.3, 1.5, 0.12, 1.2, 0xf6d98b)
    p.box(0, d / 2 + 0.06, 0.3, 1.2, 0.12, 2.1, 0x3b2a1b)
    p.box(0.42 * w, 0.75 * d, 0, 0.18, 0.18, 7, white)
    p.box(0.42 * w + 1, 0.75 * d, 5.7, 1.9, 0.08, 1.2, 0x2f8f5b)
  },
  Sawmill(p, w, d) {
    p.box(0, 0, 0, w, d, 0.2, 0xc4ab7a)
    for (const u of [-0.47, -0.16, 0.16, 0.47])
      for (const v of [-0.44, 0.44]) p.box(u * w, v * d, 0, 0.35, 0.35, 4.6, 0x6f4e30)
    p.gable(0, 0, 4.6, w * 1.08, d * 1.12, 2.7, 0x8d9599)
    p.box(-0.1 * w, 0, 0.2, w * 0.5, 1.5, 1, 0x8b8f91)
    p.drum(-0.1 * w, 0, 1.2, 1.1, 0.12, 14, 0xdfe5e8)
    p.box(-0.1 * w, 0, 1.2, 0.12, 2.1, 1.1, 0xdfe5e8)
    // Trunks waiting on one side, boards stacked on the other.
    each(4, (i, f) =>
      p.beam([-w * 0.52, d * 0.72 + f * 2.2, 0.45], [w * 0.05, d * 0.72 + f * 2.2, 0.45], 0.8, 0x7a5636),
    )
    each(3, (i, f) =>
      p.beam([-w * 0.5, d * 0.72 + f * 1.5, 1.15], [w * 0.03, d * 0.72 + f * 1.5, 1.15], 0.8, 0x8a6440),
    )
    each(3, (i) => p.box(w * 0.32, d * 0.68, i * 0.55, 3.6 - i * 0.4, 2, 0.45, i % 2 ? 0xe6bd80 : 0xd2a263))
  },
  'Hunting cabin'(p, w, d) {
    p.box(0, 0, 0, w * 1.1, d * 1.1, 0.35, 0x6e5238)
    p.gable(0, 0, 0.35, w, d * 1.15, 4.7, 0x5b4632)
    p.box(0, d * 0.44, 0.35, 1.1, 0.3, 1.9, 0x2d2117)
    p.box(w * 0.3, -d * 0.1, 2, 0.8, 0.8, 3.2, 0x8f8a80)
    p.box(-w * 0.62, d * 0.5, 0, 1.4, 1.2, 0.9, 0xb98146)
  },
  'Fire lookout'(p, w, d) {
    const top = 13
    for (const [u, v] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ])
      p.beam([u * w * 0.42, v * d * 0.42, 0], [u * w * 0.3, v * d * 0.3, top], 0.42, 0x6f5136)
    each(4, (i) => {
      const z = 1.5 + i * 3,
        k = 0.42 - (0.12 * z) / top
      for (const s of [-1, 1]) {
        p.beam([-k * w, s * k * d, z], [k * w, s * k * d, z + 2.6], 0.2, 0x87653f)
        p.beam([s * k * w, -k * d, z], [s * k * w, k * d, z + 2.6], 0.2, 0x87653f)
      }
    })
    p.box(0, 0, top, w * 1.1, d * 1.1, 0.35, 0x5e432b)
    p.box(0, 0, top + 0.35, w * 0.8, d * 0.8, 1.1, 0x8a6a45)
    p.box(0, 0, top + 1.45, w * 0.74, d * 0.74, 1.3, 0x9fd0dc)
    p.cone(0, 0, top + 2.75, w * 0.78, 2, 4, 0xa03d2b)
    each(10, (i) => p.box(w * 0.5, d * 0.5 - i * 0.44, i * 1.3, 0.9, 0.5, 0.14, 0xa98458))
  },
  Hospital(p, w, d) {
    p.box(0, -d * 0.16, 0, w, d * 0.66, 11.4, white)
    bands(p, 0, -d * 0.16, w, d * 0.66, 1.6, 2.6, 4, 1.15, 0x6d9fae)
    each(9, (i, f) => p.box(f * w * 0.96, -d * 0.16, 0, 0.5, d * 0.66 + 0.16, 11.4, 0xe1e4dc))
    p.box(0, -d * 0.16, 11.4, w * 1.02, d * 0.69, 0.5, 0xc9d1cd)
    // The landing pad.
    p.drum(-w * 0.24, -d * 0.16, 11.9, 3.2, 0.25, 18, 0x5c6467)
    for (const u of [-0.95, 0.95]) p.box(-w * 0.24 + u, -d * 0.16, 12.15, 0.5, 3, 0.07, 0xf6f4ea)
    p.box(-w * 0.24, -d * 0.16, 12.15, 1.9, 0.5, 0.07, 0xf6f4ea)
    p.box(w * 0.28, -d * 0.22, 11.9, 4.6, 3, 1.6, 0xd6dad4)
    // Casualty, with the cross over the door.
    p.box(0, d * 0.32, 0, w * 0.82, d * 0.34, 3.9, 0xe9ebe3)
    p.box(0, d * 0.32, 3.9, w * 0.86, d * 0.38, 0.35, 0xc9d1cd)
    p.box(0, d * 0.5, 0, 4.4, 0.16, 2.6, 0x4c7d8c)
    p.box(0, d * 0.6, 2.9, 6.4, 2.6, 0.3, 0xcf3b32)
    for (const u of [-2.9, 2.9]) p.box(u, d * 0.68, 0, 0.25, 0.25, 2.9, 0xb8c0bd)
    p.box(0, d * 0.5 + 0.12, 4.3, 0.9, 0.3, 3, 0xd9322a)
    p.box(0, d * 0.5 + 0.12, 5.35, 3, 0.3, 0.9, 0xd9322a)
    for (const u of [-0.33, 0.33]) p.box(u * w, d * 0.5 + 0.04, 1.2, 4, 0.1, 1.4, 0x6d9fae)
  },
  'Police station'(p, w, d) {
    p.box(0, 0, 0, w, d, 6.6, 0x8f9ba5)
    bands(p, 0, 0, w, d, 1.5, 3, 2, 1.2, 0x2a3a48)
    each(8, (i, f) => p.box(f * w * 0.94, 0, 0, 0.35, d + 0.2, 6.6, 0x9eaab3))
    p.box(0, 0, 2.9, w + 0.16, d + 0.16, 0.45, 0x2c5fa8)
    p.box(0, 0, 6.6, w * 1.03, d * 1.03, 0.5, 0x6e7981)
    p.box(-w * 0.2, -d * 0.15, 7.1, 4.4, 3.4, 1.4, 0x87929a)
    p.box(w * 0.3, -d * 0.25, 7.1, 0.2, 0.2, 6, 0xd9dcdc)
    each(3, (i) => p.box(w * 0.3, -d * 0.25, 9.6 + i * 1.2, 1.8 - i * 0.4, 0.14, 0.14, 0xd9dcdc))
    p.box(0, d / 2 + 0.6, 0, 4.2, 1.4, 0.4, 0xc7c9c4)
    p.box(0, d / 2 + 0.08, 0.4, 2.4, 0.16, 2.4, 0x23303b)
    for (const u of [-1.9, 1.9]) {
      p.box(u, d / 2 + 0.9, 0.4, 0.2, 0.2, 2.3, dark)
      p.box(u, d / 2 + 0.9, 2.7, 0.7, 0.7, 0.8, 0x3d86ff)
    }
  },
  'Office tower'(p, w, d, h) {
    p.box(0, 0, 0, w * 1.16, d * 1.16, 3.4, 0x6b7378)
    p.box(0, 0, 0.5, w * 1.17, d * 1.17, 2.1, 0x35505c)
    p.box(0, 0, 3.4, w, d, h - 6.4, glass)
    each(9, (i) => p.box(0, 0, 3.4 + i * 2.5, w + 0.12, d + 0.12, 0.55, 0xd9dcd3))
    each(5, (i, f) => p.box(f * w * 0.96, 0, 3.4, 0.22, d + 0.2, h - 6.4, 0xc4c9c4))
    each(5, (i, f) => p.box(0, f * d * 0.96, 3.4, w + 0.2, 0.22, h - 6.4, 0xc4c9c4))
    // One corner has burned out.
    p.box(w * 0.34, d * 0.34, h - 11, w * 0.36, d * 0.36, 5.2, 0x2b2623)
    p.box(w * 0.3, d * 0.3, h - 5.9, w * 0.5, d * 0.5, 0.3, 0x4a3d36, 0.12)
    p.box(0, 0, h - 3, w * 1.04, d * 1.04, 0.5, 0xb6bbb5)
    p.box(-w * 0.12, -d * 0.12, h - 2.5, w * 0.5, d * 0.45, 2.4, 0x8a9296)
    p.box(-w * 0.12, -d * 0.12, h - 0.1, 0.18, 0.18, 6.2, 0xe2e4e2)
    p.box(-w * 0.12, -d * 0.12, h + 5.9, 0.5, 0.5, 0.5, 0xff3b30)
  },
  Supermarket(p, w, d) {
    p.box(0, 0, 0, w, d, 4.1, 0xd9d3c2)
    p.box(0, 0, 4.1, w * 1.02, d * 1.04, 0.45, 0x9aa19c)
    p.box(0, d / 2 + 0.12, 2.7, w * 1.01, 0.3, 1.5, 0x2f9a57)
    p.box(0, d / 2 + 0.3, 3, w * 0.44, 0.12, 0.9, 0xfff3c4)
    p.box(0, d / 2 + 0.05, 0.2, w * 0.86, 0.14, 2.3, 0x5b8791)
    each(7, (i, f) => p.box(f * w * 0.86, d / 2 + 0.1, 0.2, 0.18, 0.16, 2.3, 0xe7e8e2))
    each(3, (i, f) => p.box(f * w * 0.6, -d * 0.12, 4.5, 1.7, 1.7, 0.9, 0x838b8c))
    each(5, (i) => p.box(-w * 0.42 + i * 0.62, d * 0.74, 0, 0.5, 0.9, 0.8, i % 2 ? 0xc9d2d4 : 0xdde3e4))
  },
  Shops(p, w, d) {
    p.box(0, 0, 0, w, d, 4.2, 0xb98a6a)
    each(4, (i, f) => {
      const u = f * w * 0.75
      p.box(u, 0, 0, w * 0.245, d * 1.01, 4.2 + (i % 2) * 0.7, [0xc46a4b, 0xd8c08a, 0x6f8fa0, 0xb7a05a][i])
      p.box(u, d / 2 + 0.08, 0.25, w * 0.2, 0.14, 2, pane)
      p.box(u, d / 2 + 0.75, 2.4, w * 0.23, 1.5, 0.22, [0xe9e2cf, 0x3f8f8a, 0xd1495b, 0x4b7a4c][i])
      p.box(u, d / 2 + 0.14, 2.75, w * 0.21, 0.12, 0.7, [0x35505c, 0xf4d35e, 0xf1efe6, 0xf0a04b][i])
    })
  },
  'City hall'(p, w, d) {
    p.box(0, 0, 0, w, d, 6.4, 0xe2d9c2)
    bands(p, 0, 0, w, d, 1.5, 2.6, 2, 1.3, 0x5a6f78)
    each(9, (i, f) => p.box(f * w * 0.95, 0, 0, 0.55, d + 0.24, 6.4, 0xeae2cd))
    p.box(0, 0, 6.4, w * 1.04, d * 1.06, 0.6, 0xcbbf9f)
    each(3, (i) => p.box(0, d / 2 + 1.6 - i * 0.45, i * 0.28, 8 - i * 0.4, 1.6, 0.28, 0xd6cdb4))
    each(6, (i, f) => p.drum(f * 7, d / 2 + 0.9, 0.8, 0.34, 4.6, 8, 0xf3ecd9))
    p.box(0, d / 2 + 0.7, 5.4, 8.4, 2.2, 0.5, 0xe8dfc8)
    p.gable(0, d / 2 + 0.7, 5.9, 8.4, 2.4, 1.3, 0xcbbf9f)
    p.box(0, -0.4, 7, 3.4, 3.4, 5.2, 0xe2d9c2)
    for (const [u, v, a, b] of [
      [0, 1.35, 1.9, 0.12],
      [0, -2.15, 1.9, 0.12],
      [1.75, -0.4, 0.12, 1.9],
      [-1.75, -0.4, 0.12, 1.9],
    ])
      p.box(u, v, 9.4, a, b, 1.9, 0xfdf6df)
    p.box(0, -0.4, 12.2, 3.9, 3.9, 0.4, 0xcbbf9f)
    p.dome(0, -0.4, 12.6, 1.8, 0x5fae97)
    p.box(0, -0.4, 14.4, 0.16, 0.16, 2.6, 0xf2c84b)
  },
  'Petrol station'(p, w, d) {
    p.box(0, -d * 0.24, 0, w * 0.8, d * 0.5, 3.1, 0xe6e4da)
    p.box(0, 0.01 * d, 0.5, w * 0.7, 0.14, 1.8, pane)
    p.box(0, -d * 0.24, 3.1, w * 0.84, d * 0.54, 0.3, 0xb8bdb8)
    for (const u of [-0.42, 0.42]) p.box(u * w, d * 0.42, 0, 0.4, 0.4, 4.2, 0xdfe3e2)
    p.box(0, d * 0.42, 4.2, w * 1.12, d * 0.66, 0.75, 0xd8362d)
    p.box(0, d * 0.42, 4.42, w * 1.13, d * 0.67, 0.3, 0xf6f4ea)
    for (const u of [-0.18, 0.18]) {
      p.box(u * w, d * 0.42, 0, 2.2, 0.9, 0.22, 0xa9aaa4)
      p.box(u * w, d * 0.42, 0.22, 0.8, 0.5, 1.5, 0xd8362d)
      p.box(u * w, d * 0.42 + 0.27, 1, 0.55, 0.06, 0.5, 0x23303b)
    }
    p.box(w * 0.56, d * 0.8, 0, 0.35, 0.35, 5.4, 0x8a9296)
    p.box(w * 0.56, d * 0.8, 5.4, 1.9, 0.4, 1.9, 0xf4c430)
  },
  'Fire station'(p, w, d) {
    p.box(0, 0, 0, w, d, 5.6, brick)
    p.box(0, 0, 5.6, w * 1.03, d * 1.05, 0.45, 0xd9cdb6)
    each(3, (i, f) => {
      const u = f * w * 0.62 - w * 0.06
      p.box(u, d / 2 + 0.08, 0, 3, 0.16, 3.3, 0xd9322a)
      each(3, (k) => p.box(u, d / 2 + 0.18, 0.8 + k * 0.9, 2.6, 0.06, 0.3, 0xf4dcd2))
      p.box(u, d / 2 + 0.05, 4.1, 2, 0.12, 0.9, 0xe9d9b0)
    })
    p.box(w * 0.42, -d * 0.2, 0, 2.6, 2.8, 9.6, 0x97492f)
    p.box(w * 0.42, -d * 0.2, 8, 2.7, 2.9, 0.9, 0xf3e6c8)
    p.box(w * 0.42, -d * 0.2, 9.6, 3, 3.2, 0.4, 0xd9cdb6)
    p.box(-w * 0.3, 0, 6.05, 1, 1, 0.8, yellow)
  },
  // Six floors of a tower nobody ever finished.
  'Half-built tower'(p, w, d) {
    const floor = 3.7,
      floors = 6
    p.box(0, 0, 0, w * 1.05, d * 1.06, 0.3, 0x9c988c)
    for (let k = 0; k < floors; k++) {
      const z = 0.3 + k * floor,
        // The top floor was only half poured.
        part = k === floors - 1 ? 0.52 : 1,
        shift = k === floors - 1 ? -w * 0.24 : 0
      p.box(shift, 0, z + floor - 0.42, w * part, d, 0.42, k % 2 ? 0xc4bfb1 : 0xb7b2a4)
      for (let i = 0; i < 5; i++)
        for (const v of [-0.46, -0.02, 0.46]) {
          const u = (i / 4 - 0.5) * w * 0.94
          if (Math.abs(u - shift) > (w * part) / 2) continue
          p.box(u, v * d, z, 0.55, 0.55, floor - 0.42, 0xa9a598)
        }
      // Walls went up as far as the second floor, and not all the way round.
      if (k < 2) {
        p.box(-w * 0.13, -d * 0.48, z, w * 0.7, 0.25, floor - 0.5, k ? 0xb0684c : 0x9f5b42)
        p.box(-w * 0.49, -d * 0.08, z, 0.25, d * 0.76, floor - 0.5, 0xa86047)
        if (!k) p.box(-w * 0.3, d * 0.48, z, w * 0.34, 0.25, 2.2, 0xb0684c)
      }
      if (k === 2) p.box(-w * 0.49, -d * 0.3, z, 0.25, d * 0.3, 1.3, 0xa86047)
    }
    // Bare steel sticking up, waiting for concrete.
    for (let i = 0; i < 5; i++)
      for (const v of [-0.46, -0.02, 0.46]) {
        const u = (i / 4 - 0.5) * w * 0.94,
          z = u < 0.02 * w ? 0.3 + floors * floor : 0.3 + (floors - 1) * floor
        for (const e of [-0.16, 0.16])
          p.box(u + e, v * d + e, z, 0.09, 0.09, 1.5 + ((i * 7) % 3) * 0.4, 0xb0632f)
      }
    // The lift shaft.
    p.box(w * 0.12, -d * 0.2, 0.3, 3.6, 3.4, floors * floor + 2.2, 0x9b978a)
    p.box(w * 0.12, -d * 0.2 + 1.72, 0.3, 1.5, 0.1, 2.4, 0x2b2a27)
    // Scaffolding and boards up the front.
    for (let i = 0; i <= 6; i++) {
      const u = (i / 6 - 0.5) * w * 0.98
      for (const v of [0.54, 0.61]) p.box(u, v * d, 0, 0.14, 0.14, floor * 4 + 1.4, 0xd7a83a)
    }
    each(4, (i) => {
      const z = (i + 1) * floor
      p.box(0, d * 0.575, z, w * 0.98, 1.05, 0.14, 0xc79b5e)
      p.box(0, d * 0.61, z + 1, w * 0.98, 0.08, 0.1, 0xd7a83a)
      p.beam(
        [-w * 0.49 + (i % 2) * w * 0.7, d * 0.62, z - floor],
        [-w * 0.2 + (i % 2) * w * 0.7, d * 0.62, z],
        0.13,
        0xd7a83a,
      )
    })
    // Torn green netting over one corner of it.
    p.box(w * 0.32, d * 0.625, floor * 1.1, w * 0.3, 0.05, floor * 2.2, 0x4f9a63)
    p.box(w * 0.04, d * 0.625, floor * 2.6, w * 0.2, 0.05, floor * 1.1, 0x5aa86e)
    // What they had hoisted up and never used.
    p.box(-w * 0.28, d * 0.1, floor * 3 + 0.3, 2.4, 1.6, 1, 0xb0563a)
    p.box(w * 0.3, d * 0.2, floor * 2 + 0.3, 3.2, 1.3, 0.8, 0xd9ab67)
    p.box(w * 0.34, -d * 0.2, floor * 5 + 0.3, 2.2, 2.2, 1.1, 0x8a8f92)
  },
  'Site office'(p, w, d) {
    each(2, (i) => {
      const z = i * 2.75
      p.box(0, 0, z, w, d, 2.6, i ? 0x5f8fb3 : 0xe5e3da)
      p.box(0, 0, z + 2.6, w * 1.02, d * 1.04, 0.15, 0x8a9296)
      each(3, (k, f) => p.box(f * w * 0.62 + 0.6, d / 2 + 0.05, z + 0.95, 1.5, 0.1, 1, pane))
      p.box(-w * 0.42, d / 2 + 0.05, z + 0.1, 0.95, 0.12, 2, 0x3a5a70)
    })
    p.box(0, d / 2 + 0.6, 2.62, w, 1.1, 0.12, 0xb9b4a6)
    p.box(0, d / 2 + 1.1, 3.5, w, 0.08, 0.1, yellow)
    each(7, (i) => p.box(w * 0.5 + 0.55, d * 0.5 - i * 0.42 + 0.6, i * 0.38, 0.9, 0.42, 0.12, 0x8a9296))
  },
  'Tool store'(p, w, d) {
    p.box(0, 0, 0, w, d, 2.9, 0xd66a2b)
    each(12, (i, f) => p.box(f * w * 0.96, 0, 0.1, 0.16, d + 0.14, 2.7, 0xb9561f))
    p.box(0, 0, 2.9, w * 1.01, d * 1.02, 0.14, 0xa44a1a)
    for (const v of [-0.24, 0.24]) p.box(w / 2 + 0.07, v * d, 0.2, 0.1, d * 0.42, 2.5, 0xe07c3b)
    p.box(0, d / 2 + 0.08, 0.1, 1.6, 0.1, 2.2, 0x8f3f16)
  },
  Farmstead(p, w, d) {
    p.box(-w * 0.12, 0, 0, w * 0.76, d, 3.9, 0xf1e7cf)
    p.gable(-w * 0.12, 0, 3.9, w * 0.84, d * 1.14, 3, 0x9e3b2c)
    p.box(w * 0.36, d * 0.06, 0, w * 0.3, d * 0.8, 2.8, 0xf1e7cf)
    p.gable(w * 0.36, d * 0.06, 2.8, w * 0.36, d * 0.94, 1.9, 0x8c3224)
    p.box(-w * 0.4, -d * 0.1, 3.6, 1, 1, 4, 0x8d5945)
    p.box(-w * 0.12, d * 0.66, 0, w * 0.76, 1.9, 0.3, 0xa98458)
    p.box(-w * 0.12, d * 0.66, 2.5, w * 0.8, 2.1, 0.2, 0x7a5a3c)
    each(4, (i, f) => p.box(-w * 0.12 + f * w * 0.72, d * 0.78, 0.3, 0.2, 0.2, 2.2, white))
    for (const u of [-0.36, 0.1]) p.box(u * w, d / 2 + 0.05, 1.2, 1.2, 0.1, 1.3, pane)
    p.box(-w * 0.13, d / 2 + 0.05, 0.3, 1.1, 0.12, 2.1, 0x3f6b8a)
  },
  'Great barn'(p, w, d) {
    const red = 0xa93a2b
    p.box(0, 0, 0, w, d, 4.6, red)
    // The two slopes of an old barn roof.
    const roof = (z0, z1, k0, k1, col) => {
      for (const s of [-1, 1])
        p.quad(
          [-w * 0.54, s * d * k0, z0],
          [w * 0.54, s * d * k0, z0],
          [w * 0.54, s * d * k1, z1],
          [-w * 0.54, s * d * k1, z1],
          col,
          TILES,
        )
    }
    roof(4.4, 7.4, 0.56, 0.36, 0x59636a)
    roof(7.4, 9.2, 0.36, 0, 0x6b767d)
    for (const e of [-1, 1]) {
      const u = (e * w) / 2
      p.quad([u, -d / 2, 4.6], [u, d / 2, 4.6], [u, d * 0.35, 7.3], [u, -d * 0.35, 7.3], red, PLANKS)
      p.tri([u, -d * 0.35, 7.3], [u, d * 0.35, 7.3], [u, 0, 9.1], red, PLANKS)
    }
    p.box(0, d / 2 + 0.06, 0, 4, 0.12, 3.7, white)
    p.box(0, d / 2 + 0.12, 0.2, 3.6, 0.08, 3.3, red)
    p.beam([-1.8, d / 2 + 0.2, 0.3], [1.8, d / 2 + 0.2, 3.4], 0.2, white)
    p.beam([1.8, d / 2 + 0.2, 0.3], [-1.8, d / 2 + 0.2, 3.4], 0.2, white)
    each(3, (i, f) =>
      p.drum(w * 0.36 + (i === 2 ? 0 : f * 2), d * 0.72, i === 2 ? 1.2 : 0, 0.85, 1.2, 10, 0xd9b85c),
    )
  },
  Greenhouse(p, w, d) {
    p.box(0, 0, 0, w, d, 0.4, 0x8a8f82)
    for (const v of [-0.25, 0.25]) {
      p.vault(0, v * d, 0.4, w * 0.98, d * 0.47, 3, 0xa9dfe0)
      each(7, (i, f) => p.vault(f * w * 0.95, v * d, 0.42, 0.18, d * 0.49, 3.08, 0xf1f4ee))
      p.box(0, v * d + d * 0.26, 0.4, w * 0.9, 0.5, 0.6, 0x5da93f)
    }
    p.box(-w * 0.5, 0, 0, 0.2, 1.6, 2.2, 0xf1f4ee)
  },
  'Quarry works'(p, w, d) {
    each(2, (i, f) => each(2, (k, g) => p.box(f * w * 0.8, g * d * 0.8, 0, 0.5, 0.5, 4, 0x6d7478)))
    p.box(0, 0, 4, w, d, 3.6, 0x8e979a)
    each(6, (i, f) => p.box(f * w * 0.94, 0, 4, 0.2, d + 0.14, 3.6, 0x7b8487))
    p.gable(0, 0, 7.6, w * 1.06, d * 1.1, 1.5, rust)
    p.box(0, 0, 2.6, 2.6, 2.6, 1.5, 0x5d6468)
    p.cone(0, 0, 0, 2.3, 2.4, 9, 0xc4b9a3)
    // Conveyors, one in and one out on to the heap.
    p.beam([w * 0.4, d * 0.3, 5.4], [w * 0.95, d * 1.5, 0.8], 0.4, 0x3a4043, 1.2)
    p.beam([w * 0.4, d * 0.3, 5.1], [w * 0.95, d * 1.5, 0.5], 0.3, yellow, 1.5)
    p.beam([-w * 0.3, d * 0.4, 5], [-w * 0.42, d * 1.7, 3.4], 0.4, 0x3a4043, 1.1)
    p.box(-w * 0.42, d * 1.62, 0, 0.3, 0.3, 3.3, 0x6d7478)
    p.cone(-w * 0.44, d * 1.95, 0, 2, 2.3, 9, 0xb3a78f)
  },
  'Quarry office'(p, w, d) {
    p.box(0, 0, 0, w, d, 2.8, 0xc9b78f)
    p.box(0, 0, 2.8, w * 1.12, d * 1.16, 0.4, 0x6d7478)
    p.box(-w * 0.2, d / 2 + 0.05, 0, 1.1, 0.12, 2.1, 0x2f6f9a)
    p.box(w * 0.2, d / 2 + 0.05, 1, 1.9, 0.1, 1.1, pane)
    p.box(w * 0.36, -d * 0.2, 3.2, 0.5, 0.5, 1.5, 0x8a9296)
  },
  Boathouse(p, w, d) {
    for (const u of [-0.45, 0, 0.45])
      for (const v of [-0.45, 0.45]) p.box(u * w, v * d, 0, 0.4, 0.4, 1, 0x4b3726)
    p.box(0, 0, 0.8, w * 1.06, d * 1.06, 0.25, 0x8a6a45)
    p.box(0, 0, 1.05, w, d, 2.4, 0x6f8f86)
    each(8, (i, f) => p.box(f * w * 0.97, 0, 1.05, 0.12, d + 0.1, 2.4, 0x5d7c74))
    p.gable(0, 0, 3.45, w * 1.12, d * 1.16, 2.1, 0x59493a)
    p.box(0, d / 2 + 0.06, 1.05, 3.2, 0.12, 2, 0x2d3a36)
    p.box(w * 0.18, d * 0.95, 0.5, 2.2, d * 0.8, 0.2, 0xa98458)
    // A boat pulled up on the landing.
    p.box(-w * 0.3, d * 0.95, 0.15, 1.2, 3.2, 0.6, 0xc2482f)
    p.box(-w * 0.3, d * 0.95, 0.6, 0.8, 2.6, 0.2, 0x3a2f28)
  },
  'Fishing hut'(p, w, d) {
    for (const u of [-0.42, 0.42])
      for (const v of [-0.42, 0.42]) p.box(u * w, v * d, 0, 0.3, 0.3, 1.2, 0x4b3726)
    p.box(0, 0.1 * d, 1, w * 1.2, d * 1.3, 0.2, 0x9a7a50)
    p.box(0, 0, 1.2, w * 0.86, d * 0.8, 1.9, 0x7d6446)
    p.gable(0, 0, 3.1, w * 1.05, d * 1.05, 1.7, 0xb59a5a)
    p.box(0, d * 0.41, 1.2, 0.95, 0.12, 1.6, 0x35281c)
    p.beam([w * 0.5, d * 0.6, 1.2], [w * 1.1, d * 1.2, 3.6], 0.12, 0xd9c08a)
  },
  // Up to its windows in water, and leaning.
  'Flooded cottage'(p, w, d) {
    p.box(0, 0, 0, w * 1.5, d * 1.6, 0.07, 0x4f8288)
    p.box(0, 0, 0, w, d, 2.2, 0xb9b08f)
    p.box(0, 0, 0.07, w + 0.08, d + 0.08, 0.5, 0x6f7a56)
    p.gable(0, 0, 2.2, w * 1.12, d * 1.14, 2.6, 0x6a5a4c)
    p.quad(
      [-w * 0.2, d * 0.35, 3.3],
      [w * 0.12, d * 0.35, 3.3],
      [w * 0.06, d * 0.12, 4.4],
      [-w * 0.14, d * 0.12, 4.4],
      0x241d18,
    )
    p.box(w * 0.3, 0, 3.4, 0.8, 0.8, 2.2, 0x8d5945)
    p.box(0, d / 2 + 0.05, 0.6, 1, 0.1, 1, 0x2b2a27)
  },
}
const blocks = [flats(0xb0674c, 0xe2d3b4), flats(0x9aa5a2, 0xd8d8cc), flats(0xc79a62, 0xece0c4)]
// Where the smoke comes out, for those that have a chimney.
const stacks = {
  Farmstead: [-0.4, -0.1, 7.7],
  'Hunting cabin': [0.3, -0.1, 5.3],
  'Flooded cottage': [0.3, 0, 5.7],
}
export const vent = (b) => funnel(b, b.plot ? [0.3, -0.12, 5.9] : stacks[b.type])
export function build(batch, b) {
  // No two blocks of flats side by side are the same colour.
  const draw = b.type === 'City flats' ? blocks[Math.floor(b.x) % blocks.length] : models[b.type]
  draw(pen(batch, b), b.w, b.h, b.height)
}
// A cabin in the open field, before it has been given any other work.
export function cabin(batch, b) {
  const p = pen(batch, b),
    { w, h: d } = b
  p.box(0, 0, 0, w * 1.08, d * 1.14, 0.3, 0x8a6a45)
  p.box(0, 0, 0.3, w, d, 2.7, 0xa87b4a)
  each(5, (i) => p.box(0, 0, 0.55 + i * 0.52, w + 0.12, d + 0.12, 0.13, 0x7b5733))
  p.gable(0, 0, 3, w * 1.12, d * 1.18, 2.1, 0x5c6f4a)
  p.box(w * 0.3, -d * 0.12, 3.2, 0.8, 0.8, 2.6, 0x8f8a80)
  p.box(-w * 0.1, d / 2 + 0.06, 0.3, 1.1, 0.12, 2, 0x3b2a1b)
  p.box(w * 0.24, d / 2 + 0.06, 1.2, 1.3, 0.12, 1, 0xf6d98b)
}

// The main settlement in the open field, where nobody has built a cabin yet: one
// big tent, a stove with a long pipe, and a fire to sit round.
export function encampment(batch, b) {
  const p = pen(batch, b),
    { w, h: d } = b
  p.box(0, 0, 0, w * 1.06, d * 1.1, 0.1, 0x8a7350)
  p.box(-w * 0.17, -d * 0.1, 0.1, w * 0.58, d * 0.74, 1.35, 0xd8c79c)
  // Striped canvas, in strips side by side.
  each(5, (i) =>
    p.gable(
      (-0.17 + (i - 2) * 0.136) * w,
      -d * 0.1,
      1.35,
      w * 0.136,
      d * 0.9,
      2.2,
      i % 2 ? 0xeadfbe : 0x8a9a5b,
      PLAIN,
    ),
  )
  p.box(-w * 0.17, d * 0.275, 0.1, 1.5, 0.1, 1.5, 0x2c241a)
  for (const u of [-1, 1]) p.box(-w * 0.17 + u * 0.95, d * 0.3, 0.1, 0.42, 0.08, 1.5, 0xefe2bd)
  // The pipe stands where the smoke of a cabin comes out.
  p.drum(w * 0.3, -d * 0.12, 0.1, 0.55, 1.2, 9, 0x5b4038)
  p.box(w * 0.3, -d * 0.12 + 0.55, 0.45, 0.5, 0.1, 0.4, 0xffa53a)
  p.drum(w * 0.3, -d * 0.12, 1.3, 0.16, 4.5, 6, 0x4a4f52)
  p.drum(w * 0.27, d * 0.32, 0.1, 0.72, 0.2, 8, 0x8d8980)
  p.cone(w * 0.27, d * 0.32, 0.25, 0.42, 1.1, 6, 0xff8a2c)
  p.cone(w * 0.27, d * 0.32, 0.25, 0.22, 0.75, 5, 0xffdf7a)
  p.box(w * 0.27, d * 0.52, 0.1, 1.7, 0.36, 0.34, 0x7b5733)
  p.box(w * 0.45, d * 0.3, 0.1, 0.36, 1.5, 0.34, 0x7b5733)
  p.box(-w * 0.43, d * 0.4, 0.1, 0.9, 0.8, 0.75, 0xa9713f)
  p.box(-w * 0.3, d * 0.43, 0.1, 0.7, 0.7, 0.55, 0x8b6a49, 0.3)
  p.box(-w * 0.42, d * 0.4, 0.85, 0.6, 0.55, 0.45, 0x6f7d57, 0.2)
  p.drum(w * 0.46, -d * 0.42, 0.1, 0.38, 0.95, 8, 0x3f7fa0)
}

// --------------------------------------------------------------- odds and ends
// Fires that nobody lit on purpose, and nobody ever put out.
export const hearthstones = [
  { x: 246, y: 75.3, z: 17.3, size: 1.7 },
  { x: 236.4, y: 114.6, z: 0.95, size: 0.95, drum: true },
  { x: 264, y: 93.8, z: 0.95, size: 0.95, drum: true },
  { x: 180.6, y: 149.2, z: 0.95, size: 0.95, drum: true },
]
// What stands about between the buildings. None of it can be pressed.
export function dress(batch) {
  const rand = randomSeed(733),
    on = (x, y, angle = 0) => pen(batch, { x, y, angle })
  for (const { x, y, drum } of hearthstones) {
    if (!drum) continue
    const p = on(x, y)
    p.drum(0, 0, 0, 0.5, 1, 9, 0x5b3a2c)
    p.drum(0, 0, 0.98, 0.42, 0.06, 9, 0xffa53a)
  }
  // The boardwalk stands a little clear of the water, with a rail along it.
  const walk = [corner.reed2, corner.reed3, corner.reed4, corner.site1].map((n) => nodes[n])
  walk.slice(1).forEach(([x1, y1], i) => {
    const [x0, y0] = walk[i],
      len = Math.hypot(x1 - x0, y1 - y0),
      a = Math.atan2(y1 - y0, x1 - x0),
      p = on((x0 + x1) / 2, (y0 + y1) / 2, a),
      over = i === 1
    if (i === 2) return
    p.box(0, 0, 0, len, 3.1, over ? 0.55 : 0.22, 0xa9825a)
    each(Math.round(len / 1.2), (k, f) =>
      p.box(f * (len - 0.6), 0, 0, 0.16, 3.2, over ? 0.6 : 0.27, 0x7b5b39),
    )
    for (const s of [-1, 1]) {
      p.box(0, s * 1.6, over ? 1.35 : 1, len, 0.14, 0.16, 0x6b4f33)
      each(Math.round(len / 3) + 1, (k, f) =>
        p.box(f * (len - 0.3), s * 1.6, 0, 0.22, 0.22, over ? 1.5 : 1.15, 0x5a4129),
      )
    }
  })
  // The crane, reaching out over the unfinished tower.
  {
    const p = on(173, 171.4, -0.62),
      top = 33
    p.box(0, 0, 0, 3.6, 3.6, 0.8, concrete)
    for (const [u, v] of [
      [-0.62, -0.62],
      [0.62, -0.62],
      [0.62, 0.62],
      [-0.62, 0.62],
    ])
      p.box(u, v, 0.8, 0.24, 0.24, top - 0.8, yellow)
    each(16, (i) => {
      const z = 0.8 + i * 2,
        s = i % 2 ? 1 : -1
      p.box(0, 0, z, 1.45, 1.45, 0.12, 0xd99f1c)
      p.beam([-0.62 * s, 0.62, z], [0.62 * s, 0.62, z + 2], 0.14, yellow)
      p.beam([-0.62 * s, -0.62, z], [0.62 * s, -0.62, z + 2], 0.14, yellow)
    })
    p.box(0.9, 0.9, top - 1.4, 1.4, 1.5, 1.7, 0xf6f4ea)
    p.box(1.25, 0.9, top - 0.9, 0.8, 1.52, 0.9, pane)
    // The long arm, the short one with its weight, and the peak they hang from.
    for (const v of [-0.5, 0.5]) p.beam([-9, v, top + 0.4], [27, v, top + 0.4], 0.24, yellow)
    p.beam([-2, 0, top + 1.7], [26, 0, top + 1.5], 0.24, yellow)
    each(14, (i) => {
      const u = i * 2
      p.beam([u - 2, 0, top + 1.7], [u - 1, 0.5, top + 0.4], 0.12, yellow)
      p.beam([u - 1, -0.5, top + 0.4], [u, 0, top + 1.7], 0.12, yellow)
    })
    p.beam([0, 0, top], [0, 0, top + 5], 0.5, yellow)
    p.beam([0, 0, top + 4.9], [17, 0, top + 1.7], 0.1, dark)
    p.beam([0, 0, top + 4.9], [-8, 0, top + 0.6], 0.1, dark)
    p.box(-7.6, 0, top - 2, 2.4, 1.6, 2.4, 0x9b978a)
    // A bundle of girders still swinging from the hook.
    p.box(16, 0, 29.4, 0.09, 0.09, top - 29, dark)
    p.beam([16, 0, 29.6], [13.6, 0, 27.6], 0.08, dark)
    p.beam([16, 0, 29.6], [18.4, 0, 27.6], 0.08, dark)
    each(3, (i, f) => p.box(16, f * 1.1, 27, 6.4, 0.4, 0.5, rust))
  }
  // Diggers, lorries and a mixer, left where they stopped.
  {
    const lorry = on(199.4, 150.2, 0.35)
    lorry.box(1.9, 0, 0.5, 2, 2.4, 2.1, 0xe08a1e)
    lorry.box(2.4, 0, 1.6, 1.1, 2.44, 0.8, pane)
    lorry.box(-1.1, 0, 0.7, 4, 2.6, 0.35, dark)
    lorry.box(-1.1, 0, 1.05, 3.9, 2.6, 1.3, 0xf0a531)
    lorry.box(-1.1, 0, 2.2, 3.4, 2.1, 0.5, 0x7b6a50)
    for (const u of [-2.3, -0.7, 2])
      for (const v of [-1.15, 1.15]) lorry.box(u, v, 0, 1.1, 0.5, 1.1, 0x232628)
    const digger = on(174.4, 151, -0.5)
    for (const v of [-0.95, 0.95]) digger.box(0, v, 0, 3.6, 0.7, 0.9, 0x26292b)
    digger.box(-0.3, 0, 0.9, 2.8, 2, 1.3, yellow)
    digger.box(-0.1, 0.4, 2.2, 1.2, 1.1, 1.2, pane)
    digger.beam([1, -0.4, 1.7], [3.2, -0.4, 4.2], 0.45, yellow)
    digger.beam([3.2, -0.4, 4.2], [4.9, -0.4, 1.6], 0.36, yellow)
    digger.box(4.9, -0.4, 0.7, 1.1, 1.2, 1, 0x4a4f52)
    const mixer = on(202, 163.5, 1.2)
    mixer.box(0, 0, 0.5, 1.6, 0.9, 0.5, 0x5a6a72)
    mixer.beam([-0.5, 0, 1], [0.8, 0, 1.9], 1.2, 0xe08a1e, 1.2)
    for (const v of [-0.5, 0.5]) mixer.box(-0.4, v, 0, 0.7, 0.16, 0.7, 0x232628)
  }
  // Striped barriers round the site, with ways left through for the roads.
  for (let x = 161; x < 207; x += 4.6)
    for (const y of [132.4, 187]) {
      if (y < 140 && Math.abs(x - 186) < 5) continue
      if (y > 180 && x > 172 && x < 200 && rand() < 0.25) continue
      const p = on(x, y, (rand() - 0.5) * 0.16)
      p.box(0, 0, 0.75, 3.6, 0.16, 0.5, 0xf3ede0)
      each(4, (i, f) => p.box(f * 3, 0, 0.74, 0.45, 0.2, 0.52, 0xd9482b))
      for (const u of [-1.5, 1.5]) p.box(u, 0, 0, 0.16, 0.7, 1.3, 0x4a4f52)
    }
  // The silos.
  for (const y of [145.6, 150.4]) {
    const p = on(249.6, y)
    p.drum(0, 0, 0, 1.6, 9.4, 14, 0xc9d2d3)
    each(4, (i) => p.drum(0, 0, 1.6 + i * 2.1, 1.66, 0.2, 14, 0x98a5a9))
    p.dome(0, 0, 9.4, 1.6, 0xdfe5e4)
  }
  // The rock face, in broken steps. Its edges have their own run of numbers, which
  // leaves everything after it where it always was.
  const cut = randomSeed(911)
  for (const [x, y, w, d, a, tall] of solids) {
    if (!tall || x < 252) continue
    const n = Math.max(3, Math.round(Math.max(w, d) / 2.6))
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n - 0.5,
        along = w > d,
        p = on(x, y, a),
        u = along ? f * w : (rand() - 0.5) * w * 0.2,
        v = along ? (rand() - 0.5) * d * 0.2 : f * d,
        h = 3.4 + rand() * 4.4,
        s = Math.max(w, d) / n,
        shade = [0xb5aa95, 0xa89d88, 0xc2b8a4, 0x9b917d][Math.floor(rand() * 4)]
      const ledge = 0.4 + 0.25 * rand(),
        more = 1.2 + 0.25 * rand()
      p.crag(u, v, along ? s * more : w, along ? d : s * more, h, ledge, shade, cut)
      if (i % 2) p.cone(u + (rand() - 0.5) * 2, v + (rand() - 0.5) * 2, h * 0.9, 1, 1.2, 5, 0x9b917d)
    }
  }
  // The fountain, dry for years but for the rain.
  {
    const p = on(246, 109.6)
    p.drum(0, 0, 0, 2.1, 0.7, 14, 0xcfc8b2)
    p.drum(0, 0, 0.7, 1.8, 0.05, 14, 0x5f9fb0)
    p.drum(0, 0, 0.7, 0.4, 1.7, 8, 0xd8d1bc)
    p.bowl(0, 0, 2.1, 1.1, 0.5, 0xcfc8b2)
  }
  // Street lamps on the corners, and trees in tubs outside City hall.
  for (const [x, y] of ['a', 'b', 'c', 'd'].flatMap((k) => [1, 2, 3].map((n) => nodes[corner[k + n]]))) {
    const p = on(x + 3.5, y + 3.5, Math.PI / 4)
    p.box(0, 0, 0, 0.26, 0.26, 5.2, 0x4a5357)
    p.box(-0.8, 0, 5.1, 1.9, 0.2, 0.18, 0x4a5357)
    p.box(-1.6, 0, 4.9, 0.7, 0.36, 0.24, 0xffe9a8)
  }
  for (const x of [237.6, 241, 251, 254.4]) {
    const p = on(x, 106.6)
    p.box(0, 0, 0, 1.2, 1.2, 0.6, 0x8d5945)
    p.cone(0, 0, 0.6, 0.9, 2.4, 7, 0x4f7a48)
  }
  // Fences round the farm's fields.
  for (const [l, t, r, b] of [
    [210, 134.6, 227.8, 144.4],
    [232.2, 127, 251.2, 143],
    [210, 171.8, 228, 189.8],
    [232.2, 160, 251.6, 189.8],
  ])
    for (const [x0, y0, x1, y1] of [
      [l, t, r, t],
      [l, b, r, b],
      [l, t, l, b],
      [r, t, r, b],
    ]) {
      const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / 3.2)
      for (let i = 0; i < n; i++) {
        if (rand() < 0.16) continue
        const f = (i + 0.5) / n,
          p = on(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, Math.atan2(y1 - y0, x1 - x0))
        for (const z of [0.5, 1]) p.box(0, 0, z, 3.1, 0.12, 0.16, 0xa98d63)
        p.box(-1.5, 0, 0, 0.22, 0.22, 1.35, 0x7d6446)
      }
    }
}
// A painted board at the way in to each place. One picture and one draw call.
export function signposts(root) {
  const canvas = document.createElement('canvas'),
    line = 96
  canvas.width = 512
  canvas.height = line * signs.length
  const c = canvas.getContext('2d')
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  const pos = [],
    uv = [],
    index = []
  signs.forEach(({ title, sign: [x, y] }, i) => {
    c.fillStyle = '#4a3423'
    c.fillRect(0, i * line, 512, line)
    c.fillStyle = '#f3e4bd'
    c.fillRect(7, i * line + 7, 498, line - 14)
    c.fillStyle = '#2d3a2f'
    c.font = 'bold 54px sans-serif'
    c.fillText(title.toUpperCase(), 256, i * line + line / 2 + 3, 470)
    // Leaning back, so that it can be read from above as well as from the front.
    const w = 5.2,
      n = pos.length / 3
    for (const [u, v, z] of [
      [-w, 0.75, 1.5],
      [w, 0.75, 1.5],
      [w, -0.55, 3.1],
      [-w, -0.55, 3.1],
    ])
      pos.push((x + u - W / 2) * U, (H / 2 - y - v) * U, z * U)
    const top = 1 - i / signs.length,
      low = 1 - (i + 1) / signs.length
    uv.push(0, low, 1, low, 1, top, 0, top)
    index.push(n, n + 1, n + 2, n, n + 2, n + 3)
  })
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  const mesh = new T.Mesh(g, board(tex))
  mesh.name = 'Signposts'
  root.add(mesh)
  return mesh
}
export function posts(batch) {
  for (const {
    sign: [x, y],
  } of signs) {
    const p = pen(batch, { x, y, angle: 0 })
    for (const u of [-4.6, 4.6]) p.box(u, 0.1, 0, 0.36, 0.36, 2.2, 0x4a3423)
  }
}

// ---------------------------------------------------------- what can be gathered
// How each kind looks, ready and used up: how much room it needs, how tall it
// is, and what draws it. The village and the country share these.
export const looks = {
  crop: [
    1.9,
    1.6,
    (box, spent, cone) => {
      box(0, 0, 0.02, 3.6, 2.8, 0.12, 0x7a5c3a)
      for (let row = -1; row <= 1; row++)
        if (spent) box(0, row * 0.85, 0.14, 3.3, 0.3, 0.1, 0x94714a)
        else {
          box(0, row * 0.85, 0.12, 3.2, 0.42, 0.5, 0xc2922f)
          for (let k = -2; k <= 2; k++)
            cone(k * 0.68, row * 0.85, 0.4, 0.42, 1.15, 4, (k + row) % 2 ? 0xf0cb5c : 0xe0b03f)
        }
    },
  ],
  rock: [
    1.5,
    2,
    (box, spent, cone) => {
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
    },
  ],
  spring: [
    1.4,
    0.7,
    (box, spent) => {
      box(0, 0, 0.02, 2, 2, 0.16, spent ? 0x8b7450 : 0x3fa9cf, 0.4)
      if (!spent) box(-0.2, 0.1, 0.18, 0.9, 0.7, 0.03, 0xa6e6f5, 0.9)
      for (let k = 0; k < 7; k++) {
        const t = (k / 7) * Math.PI * 2
        box(Math.cos(t) * 1.2, Math.sin(t) * 1.2, 0, 0.62, 0.5, 0.42, k % 2 ? 0xb8b7ab : 0x9b9b92, t)
      }
    },
  ],
  herb: [
    1.3,
    1,
    (box, spent, cone) => {
      for (const [u, v, w] of [
        [-0.6, 0.2, 0.62],
        [0.5, 0.5, 0.55],
        [0.25, -0.6, 0.6],
      ]) {
        cone(u, v, 0, spent ? w * 0.6 : w, spent ? 0.4 : 0.9, 6, spent ? 0x8b8455 : 0x5b9a4c)
        if (!spent) box(u, v, 0.62, 0.36, 0.36, 0.36, 0xb679e0, 0.4)
      }
    },
  ],
  scrap: [
    1.6,
    1.4,
    (box, spent) => {
      box(0, 0, 0.01, 2.6, 2, 0.1, 0x5d5348)
      if (spent) return box(0.6, 0.3, 0.1, 0.5, 0.3, 0.2, 0x8a5b3c, 0.7)
      box(-0.5, 0.1, 0.1, 1.2, 0.9, 0.7, 0x9c5a36, 0.3)
      box(0.55, -0.3, 0.1, 0.9, 1, 0.5, 0x6f7f86, -0.5)
      box(0.1, 0.4, 0.6, 0.9, 0.5, 0.5, 0xb8743f, 0.9)
      box(-0.2, -0.3, 0.8, 0.5, 0.5, 0.4, 0x4f6a78, 0.2)
    },
  ],
  metal: [
    1.6,
    1.8,
    (box, spent) => {
      box(0, 0, 0, 2.4, 1.3, 0.35, 0x4a4f52)
      if (spent) return
      box(-0.4, 0, 0.35, 1.3, 1.1, 0.9, 0xc2542f)
      box(0.75, 0, 0.35, 0.7, 0.8, 0.55, 0x8d989c)
      box(-0.7, 0, 1.25, 0.25, 0.25, 0.6, 0x35393b)
      for (const u of [-0.9, 0.85]) for (const v of [-0.75, 0.75]) box(u, v, 0, 0.7, 0.25, 0.7, 0x26292b)
    },
  ],
  cloth: [
    1.6,
    1.7,
    (box, spent, cone) => {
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
    },
  ],
  planks: [
    1.5,
    1.2,
    (box, spent) => {
      for (const u of [-0.8, 0.8]) box(u, 0, 0, 0.25, 1.5, 0.2, 0x6b4e33)
      if (spent) return
      for (let z = 0; z < 4; z++)
        box(0, 0, 0.2 + z * 0.24, 2.5 - (z % 2) * 0.2, 1.3, 0.22, z % 2 ? 0xe0b67c : 0xc0935a)
    },
  ],
  tools: [
    1.1,
    1,
    (box, spent) => {
      box(0, 0, 0, 1.6, 0.95, 0.6, spent ? 0x5d4630 : 0x2f7fae)
      if (spent) return box(0, 0.6, 0, 1.6, 0.15, 0.75, 0x5d4630)
      box(0, 0, 0.6, 1.65, 1, 0.22, 0x55a7d4)
      box(0, -0.5, 0.35, 0.3, 0.1, 0.3, 0xffd569)
    },
  ],
  // The rest are only found out in the country.
  girders: [
    2,
    1.3,
    (box, spent) => {
      for (const u of [-1.2, 1.2]) box(u, 0, 0, 0.3, 1.9, 0.25, 0x6b4e33)
      if (spent) return
      for (const [v, z] of [
        [-0.6, 0.25],
        [0, 0.25],
        [0.6, 0.25],
        [-0.3, 0.75],
        [0.3, 0.75],
      ]) {
        box(0, v, z, 4, 0.42, 0.1, 0xa9542f)
        box(0, v, z + 0.1, 4, 0.12, 0.26, 0x8c4325)
        box(0, v, z + 0.36, 4, 0.42, 0.1, 0xb8623a)
      }
    },
  ],
  bricks: [
    1.4,
    1.5,
    (box, spent) => {
      box(0, 0, 0, 2.1, 1.7, 0.2, 0x8a6a45)
      if (spent) {
        box(0.5, 0.3, 0.2, 0.5, 0.26, 0.2, 0xb0563a, 0.5)
        return box(-0.4, -0.2, 0.2, 0.5, 0.26, 0.2, 0xb0563a, -0.7)
      }
      for (let z = 0; z < 3; z++) box(0, 0, 0.2 + z * 0.4, 1.9, 1.5, 0.36, z % 2 ? 0xc0664a : 0xa94f35)
      box(0, 0, 0.2, 0.14, 1.56, 1.22, 0xe8dfc8)
    },
  ],
  fuel: [
    1.3,
    1.4,
    (box, spent) => {
      box(0, 0, 0, 2.2, 1.6, 0.14, 0x6b4e33)
      for (const [u, v, col] of [
        [-0.5, -0.32, 0xc8352b],
        [0.5, -0.3, 0x2f6f9a],
        [0, 0.42, 0xc8352b],
      ])
        for (const a of [0, Math.PI / 4])
          box(u, v, 0.14, 0.62, 0.62, spent ? 0.3 : 1.15, spent ? 0x4a4f52 : col, a)
    },
  ],
  car: [
    2.2,
    1.6,
    (box, spent, cone, turn = 0) => {
      const col = [0xb23a2c, 0x3f7f9a, 0xd8cfae, 0x5a7a4c][Math.floor(turn * 4)]
      box(0, 0, 0.35, 4.1, 1.7, spent ? 0.3 : 0.55, spent ? 0x6b5a4c : col)
      box(-0.2, 0, spent ? 0.65 : 0.9, 2.1, 1.5, spent ? 0.35 : 0.55, spent ? 0x4a3f36 : 0x33464f)
      if (spent) return
      box(-0.2, 0, 1.42, 1.9, 1.45, 0.1, col)
      for (const u of [-1.3, 1.3]) for (const v of [-0.8, 0.8]) box(u, v, 0, 0.75, 0.3, 0.7, 0x232628)
    },
  ],
  ambulance: [
    2.4,
    2.4,
    (box, spent) => {
      box(0, 0, 0.4, 4.8, 1.9, spent ? 0.5 : 1.9, spent ? 0xa9aaa2 : 0xf3f1e8)
      if (spent) return box(-2.5, 0.9, 0.4, 0.1, 0.9, 1.6, 0xd8d6cc, 0.6)
      box(1.9, 0, 1.25, 0.9, 1.94, 0.75, 0x33464f)
      box(-0.4, 0, 0.95, 3.4, 1.96, 0.32, 0xd9322a)
      box(0.9, 0, 2.3, 0.5, 1.5, 0.25, 0x3d86ff)
      box(-1.2, 0, 2.3, 0.4, 1.3, 0.06, 0xd9322a)
      box(-1.2, 0, 2.3, 1.3, 0.4, 0.07, 0xd9322a)
      for (const u of [-1.5, 1.5]) for (const v of [-0.9, 0.9]) box(u, v, 0, 0.85, 0.3, 0.8, 0x232628)
    },
  ],
  patrol: [
    2.2,
    1.8,
    (box, spent) => {
      box(0, 0, 0.35, 4.2, 1.7, spent ? 0.35 : 0.6, spent ? 0x7d8488 : 0xf0f0ea)
      box(-0.2, 0, spent ? 0.7 : 0.95, 2.2, 1.5, spent ? 0.3 : 0.55, spent ? 0x4a4f52 : 0x2a3a48)
      if (spent) return
      box(0, 0, 0.6, 4.22, 1.74, 0.2, 0x2c5fa8)
      box(-0.2, 0, 1.5, 0.45, 1.4, 0.22, 0x3d86ff)
      for (const u of [-1.35, 1.35]) for (const v of [-0.8, 0.8]) box(u, v, 0, 0.75, 0.3, 0.7, 0x232628)
    },
  ],
  signal: [
    1,
    3.4,
    (box, spent) => {
      box(0, 0, 0, 0.9, 0.6, 1.4, spent ? 0x4a4f52 : 0x5f7f78)
      if (spent) return box(0.5, 0.45, 0.1, 0.8, 0.08, 1.2, 0x5f7f78, 0.5)
      box(0, 0.31, 0.5, 0.6, 0.06, 0.6, 0x9ff5d8)
      box(-0.8, 0, 0, 0.18, 0.18, 2.4, 0x2b2f31)
      box(-0.8, 0, 2.2, 0.5, 0.42, 1.25, 0x23272a)
      box(-0.8, 0.22, 3.05, 0.26, 0.06, 0.26, 0xe0483a)
      box(-0.8, 0.22, 2.7, 0.26, 0.06, 0.26, 0xf0b033)
      box(-0.8, 0.22, 2.35, 0.26, 0.06, 0.26, 0x47c26a)
    },
  ],
  coal: [
    1.4,
    1.7,
    (box, spent, cone) => {
      box(0, 0, 0, 2.2, 1.7, 0.12, 0x5b5348)
      if (spent) return box(0.4, 0.3, 0.1, 0.4, 0.3, 0.2, 0x26282a, 0.5)
      cone(-0.4, 0, 0, 1.05, 1.7, 5, 0x2c2f33)
      cone(0.65, 0.3, 0, 0.75, 1.1, 5, 0x3a3e43)
      cone(0.2, -0.7, 0, 0.6, 0.8, 4, 0x1f2225)
    },
  ],
  sulfur: [
    1.4,
    1.6,
    (box, spent, cone) => {
      box(0, 0, 0, 2.2, 1.7, 0.12, 0xa79a72)
      if (spent) return box(-0.3, 0.2, 0.1, 0.4, 0.3, 0.18, 0xe7d04a, 0.5)
      cone(-0.4, 0, 0, 1, 1.5, 5, 0xe8cf3f)
      cone(0.6, 0.35, 0, 0.7, 1, 5, 0xf3e06a)
      cone(0.25, -0.65, 0, 0.6, 0.75, 4, 0xcdb52f)
    },
  ],
  reeds: [
    1.4,
    2.2,
    (box, spent, cone) => {
      for (let k = 0; k < 7; k++) {
        const a = k * 2.4,
          r = 0.25 + k * 0.13,
          u = Math.cos(a) * r,
          v = Math.sin(a) * r
        if (spent) box(u, v, 0, 0.12, 0.12, 0.3, 0x9a8b55)
        else {
          cone(u, v, 0, 0.16, 1.9 + (k % 3) * 0.2, 3, k % 2 ? 0x8fa054 : 0xa3a85c)
          if (k % 2) box(u, v, 1.35, 0.2, 0.2, 0.55, 0x6f4a2c)
        }
      }
    },
  ],
}
// How much of each there is in each place.
const plenty = {
  site: { girders: 7, bricks: 7, planks: 7, tools: 5, scrap: 4, fuel: 3 },
  quarry: { rock: 20, coal: 6, sulfur: 6, metal: 3 },
  hospital: { ambulance: 3 },
  police: { patrol: 3 },
  city: { car: 9, signal: 6, scrap: 4, cloth: 3 },
  farm: { fuel: 2, tools: 2 },
  marsh: { spring: 8, reeds: 10, herb: 11, scrap: 2 },
  forest: { herb: 8, planks: 5, rock: 4, spring: 2 },
}
// Things parked in marked bays, or sown in rows: kind, x, y and turn.
const set = [
  ...[210, 215.9, 221.8].map((x, i) => ['ambulance', x, 84.4, Math.PI / 2 + (i - 1) * 0.06]),
  ...[266, 271.8, 277.5].map((x, i) => ['patrol', x - 0.4, 82.7, Math.PI / 2 - (i - 1) * 0.08]),
]
for (const [l, t, w, h, nx, ny] of [
  [210.6, 135.2, 16.6, 8.8, 4, 2],
  [232.8, 127.6, 18, 15, 4, 4],
  [210.6, 172.4, 16.8, 17, 4, 4],
  [232.8, 160.6, 18.4, 29, 4, 7],
])
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) set.push(['crop', l + ((i + 0.5) * w) / nx, t + ((j + 0.5) * h) / ny, 0])

export function furnish(land, { away, houses, oval, plant, painted }) {
  const rand = randomSeed(5521)
  const solid = (x, y, r) =>
    solids.some(([u, v, w, d, a]) => {
      const c = Math.cos(a),
        s = Math.sin(a)
      return (
        Math.abs((x - u) * c + (y - v) * s) < w / 2 + r && Math.abs((y - v) * c - (x - u) * s) < d / 2 + r
      )
    })
  const free = (x, y, r, gap = 2.2) =>
    inland(x, y) &&
    !wet(x, y, 5.6 + r) &&
    !pools.some(([u, v, a, b]) => ((x - u) / (a + r + 0.4)) ** 2 + ((y - v) / (b + r + 0.4)) ** 2 < 1) &&
    away(x, y) > 2.9 + r &&
    houses(x, y, r + gap) &&
    !solid(x, y, r + 0.6) &&
    !lettered(x, y, r) &&
    signs.every(({ sign: [u, v] }) => Math.abs(u - x) > 5.4 + r || Math.abs(v - y) > 1.6 + r) &&
    land.spots.every((p) => (p.x - x) ** 2 + (p.y - y) ** 2 > (p.r + r + 0.35) ** 2)
  const add = (kind, x, y, a, turn) => {
    const [r, tall, draw] = looks[kind]
    if (painted) oval(x + 0.5, y + 0.6, r * 1.05, r * 0.8, '#29352333', a)
    else oval(x, y, r * 1.02, r * 0.9, '#25281c2e', a)
    land.add(kind, x, y, r, tall, (b, spent) => {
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
  for (const [kind, x, y, a] of set) add(kind, x, y, a, rand())
  for (const [key, list] of Object.entries(plenty)) {
    const { at } = zoneOf[key]
    for (const [kind, count] of Object.entries(list)) {
      if (set.some(([k]) => k === kind) && kind !== 'crop') continue
      const mine = [],
        [r] = looks[kind]
      for (let n = 0; n < count; n++) {
        let best = -1,
          spot
        for (let k = 0, tries = 0; k < 14 && tries < 700; tries++) {
          const x = at[0] + rand() * (at[2] - at[0]),
            y = at[1] + rand() * (at[3] - at[1])
          if (zoneAt(x, y).key !== key || !free(x, y, r, 1.6)) continue
          k++
          const gap =
            Math.min(30, ...mine.map((p) => Math.hypot(p[0] - x, p[1] - y))) - Math.max(0, away(x, y) - 9)
          if (gap > best) {
            best = gap
            spot = [x, y]
          }
        }
        if (!spot) continue
        mine.push(spot)
        add(kind, ...spot, rand() * Math.PI, rand())
      }
    }
  }
  // Trees last, wherever there is still room: thick in the forest, and a few
  // along the river, round the farm and in the streets.
  for (const [key, count, tries] of [
    ['forest', 235, 12000],
    ['marsh', 15, 300],
    ['farm', 7, 200],
    ['city', 13, 300],
    ['quarry', 3, 60],
  ]) {
    const { at } = zoneOf[key]
    for (let n = 0, k = 0; n < count && k < tries; k++) {
      const x = at[0] + rand() * (at[2] - at[0]),
        y = at[1] + rand() * (at[3] - at[1])
      if (zoneAt(x, y).key !== key || !free(x, y, 1.2, 1.4)) continue
      n++
      plant(x, y, rand)
    }
  }
}
export { places, zones }
