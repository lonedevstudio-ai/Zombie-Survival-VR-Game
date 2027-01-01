// One purpose-built place for each kind of work. When a building is given a job
// the old house comes down and one of these goes up in its footprint.
//
// Every model is drawn in its own metres: u along the front, v from back to
// front, z up. `w` and `d` are the plot, and `rank` adds to it as it improves.
import { TILES, STONE } from './light.mjs'
const stone = 0x9a9b94,
  timber = 0xb98a56,
  dark = 0x3a3f45,
  glass = 0x8fdcec,
  glow = 0xffa53a,
  white = 0xf1efe6
const each = (n, fn) => {
  for (let i = 0; i < n; i++) fn(i, n > 1 ? i / (n - 1) - 0.5 : 0)
}
const crates = (p, u, v, n) =>
  each(n, (i) =>
    p.box(
      u + (i % 2) * 0.8,
      v + (i >> 2) * 0.8,
      (i >> 1) % 2 ? 0.7 : 0,
      0.7,
      0.7,
      0.68,
      i % 2 ? 0xd9a95f : 0xb98146,
    ),
  )

const models = [
  // Construction Workshop: a timber yard, an open shed and a crane.
  [
    4.4,
    (p, w, d, rank) => {
      p.box(0, 0, 0, w, d, 0.16, 0xcdb58a)
      for (const u of [-0.46, 0.02])
        for (const v of [-0.42, 0.42]) p.box(u * w, v * d, 0.1, 0.3, 0.3, 3, 0x7d5b38)
      p.gable(-0.22 * w, 0, 3, w * 0.62, d * 1.02, 1.3, 0xe0a13e)
      p.box(-0.22 * w, 0, 0.16, w * 0.4, 0.9, 0.85, timber)
      each(3, (i) =>
        p.box(0.3 * w, -0.3 * d + i * 0.62, 0.16, w * 0.34, 0.5, 0.3 + 0.22 * ((i + rank) % 3), 0xe6bd80),
      )
      p.box(0.4 * w, 0.34 * d, 0, 0.42, 0.42, 6.2, 0xf2c232)
      p.box(0.18 * w, 0.34 * d, 5.7, w * 0.62, 0.34, 0.34, 0xf2c232)
      p.box(-0.08 * w, 0.34 * d, 3.9, 0.08, 0.08, 1.8, dark)
      p.box(-0.08 * w, 0.34 * d, 3.5, 0.6, 0.6, 0.45, 0xc7873c)
    },
  ],
  // Forge: dark stone, a great chimney and fire at the door.
  [
    5.2,
    (p, w, d, rank) => {
      p.box(0, 0, 0, w, d, 3, 0x6b6660)
      p.gable(0, 0, 3, w * 1.08, d * 1.1, 1.9, 0x3d4148)
      p.box(-0.3 * w, -0.2 * d, 2.5, 1.5, 1.5, 5, 0x8c4a35)
      p.box(-0.3 * w, -0.2 * d, 7.5, 1.75, 1.75, 0.35, 0x5f3226)
      p.box(-0.3 * w, -0.2 * d, 7.85, 1, 1, 0.16, glow)
      p.box(0.08 * w, 0.5 * d, 0, 2, 0.16, 2.1, 0x2a2422)
      p.box(0.08 * w, 0.53 * d, 0, 1.4, 0.14, 1.5, glow)
      p.box(0.4 * w, 0.62 * d, 0, 0.4, 0.4, 0.5, 0x5b4430)
      p.box(0.4 * w, 0.62 * d, 0.5, 0.95, 0.42, 0.28, 0x2f3438)
      if (rank > 2) p.box(0.34 * w, -0.25 * d, 3, 0.9, 0.9, 3.6, 0x8c4a35)
    },
  ],
  // Medical Facility: clean, white and flat-roofed, with a green cross.
  [
    3.6,
    (p, w, d, rank) => {
      p.box(0, 0, 0, w, d, 3.2, white)
      p.box(0, 0, 3.2, w * 1.05, d * 1.06, 0.32, 0xd3dcd8)
      p.box(0, 0, 3.52, 0.95, 2.9, 0.2, 0x25b98a)
      p.box(0, 0, 3.52, 2.9, 0.95, 0.21, 0x25b98a)
      for (const side of [-1, 1])
        each(3, (i, f) => p.box(f * w * 0.72, side * (d / 2 + 0.03), 1.2, 0.95, 0.08, 1, 0x6cc7d8))
      p.box(0, 0.6 * d, 2.1, 2.6, 1.3, 0.2, 0x25b98a)
      for (const u of [-1.1, 1.1]) p.box(u, 0.7 * d, 0, 0.15, 0.15, 2.1, 0xbfc8c5)
      if (rank > 2) p.box(-0.32 * w, -0.2 * d, 3.5, 1.4, 1.4, 1, 0xdfe7e4)
    },
  ],
  // Agricultural Facility: the house is gone. Rows of crops, a barn and a silo.
  [
    1.6,
    (p, w, d, rank) => {
      p.box(0, 0, 0, w * 1.06, d * 1.08, 0.14, 0x74512f)
      const rows = 5
      each(rows, (i, f) => {
        const v = f * d * 0.86
        p.box(0.14 * w, v, 0.12, w * 0.68, 0.36, 0.14, 0x5a3d22)
        each(7, (k, g) =>
          p.box(
            0.14 * w + g * w * 0.62,
            v,
            0.24,
            0.42,
            0.4,
            0.5 + 0.18 * ((i + k) % 3),
            [0x7ec34a, 0xe5bb3f, 0x5da93f][i % 3],
          ),
        )
      })
      p.box(-0.35 * w, -0.2 * d, 0, w * 0.24, d * 0.52, 1.8, 0xb23a2c)
      p.gable(-0.35 * w, -0.2 * d, 1.8, w * 0.28, d * 0.58, 1.1, 0x7e2a22)
      p.box(-0.35 * w, 0.07 * d, 0, 0.8, 0.1, 1.3, white)
      p.drum(-0.37 * w, 0.32 * d, 0, 0.72, 3, 10, 0xc9d2d3)
      p.cone(-0.37 * w, 0.32 * d, 3, 0.8, 0.75, 10, 0x9fb0b4)
      if (rank > 2) p.gable(0.34 * w, 0, 0.3, w * 0.26, d * 0.86, 1.3, glass)
      each(7, (i, f) => p.box(f * w * 1.04, 0.56 * d, 0, 0.14, 0.14, 0.75, 0xe8dcc0))
      p.box(0, 0.56 * d, 0.45, w * 1.04, 0.08, 0.12, 0xe8dcc0)
    },
  ],
  // Weapons Workshop: a low bunker behind sandbags, with a range beside it.
  [
    2.9,
    (p, w, d, rank) => {
      p.box(0, 0, 0, w * 1.02, d * 1.02, 1.1, 0x67705f)
      p.box(0, -0.05 * d, 1.1, w * 0.84, d * 0.8, 1.1, 0x7a8470)
      p.box(0, -0.05 * d, 2.2, w * 0.66, d * 0.58, 0.6, 0x555d50)
      p.box(0, 0.36 * d, 1.45, w * 0.55, 0.1, 0.4, 0x1c2022)
      each(6, (i, f) => {
        p.box(f * w * 0.95, 0.66 * d, 0, 0.95, 0.55, 0.42, 0xc9b27c)
        if (i < 5) p.box(f * w * 0.95 + 0.5, 0.66 * d, 0.42, 0.95, 0.5, 0.38, 0xb79f69)
      })
      for (const [r, col, z] of [
        [0.85, 0xf3ede0, 0],
        [0.58, 0xd8412f, 0.04],
        [0.28, 0xf3ede0, 0.08],
      ])
        p.drum(0.22 * w, -0.05 * d, 2.8 + z, r, 0.06, 12, col)
      p.box(-0.22 * w, -0.05 * d, 2.8, 1.5, 0.3, 0.3, dark, 0.5)
      if (rank > 2) p.box(-0.42 * w, -0.35 * d, 1.1, 0.8, 0.8, 3, 0x555d50)
    },
  ],
  // Research Laboratory: a pale dome beside a glass wing.
  [
    4,
    (p, w, d, rank) => {
      p.box(0, 0, 0, w, d, 1.3, 0xdcdbe8)
      p.box(0.27 * w, 0, 1.3, w * 0.42, d * 0.86, 1.7, 0x9b8df0)
      for (const v of [-0.25, 0, 0.25]) p.box(0.27 * w, v * d, 3, w * 0.4, 0.5, 0.12, glass)
      const r = Math.min(w * 0.27, d * 0.46)
      p.dome(-0.22 * w, 0, 1.3, r, 0xf4f2fb)
      p.box(-0.22 * w, 0.1 * d, 1.3 + r * 0.62, 0.5, r, 0.7, 0x4b4668)
      p.box(-0.22 * w, 0.3 * d, 1.3 + r * 0.8, 0.34, 1.5, 0.34, 0x6d64a8)
      if (rank > 2) {
        p.drum(0.4 * w, -0.3 * d, 3, 0.36, 1.8, 8, 0xb9b3e6)
        p.box(0.4 * w, -0.3 * d, 4.8, 0.5, 0.5, 0.24, 0x7dffe4)
      }
    },
  ],
  // Barracks: round-roofed huts either side of a parade square.
  [
    2.6,
    (p, w, d, rank) => {
      p.box(0, 0, 0, w * 1.02, d * 1.04, 0.12, 0xc0ae84)
      for (const v of [-0.3, 0.3]) {
        p.vault(0, v * d, 0.1, w * 0.96, d * 0.4, 2, v < 0 ? 0x66795a : 0x718563)
        p.box(0.485 * w, v * d, 0.1, 0.08, 0.7, 1.3, 0x332f2a)
        each(3, (i, f) => p.box(f * w * 0.7, v * d, 2, 0.6, 0.35, 0.2, 0xe7d9a8))
      }
      p.box(-0.44 * w, 0, 0, 0.16, 0.16, 5, 0xe9e5d6)
      p.box(-0.44 * w + 0.75, 0, 4.1, 1.4, 0.08, 0.85, 0xcf4633)
      if (rank > 2) crates(p, 0.25 * w, -0.1, 3)
    },
  ],
  // Warehouse: one big shed, wide doors and goods outside.
  [
    5,
    (p, w, d, rank) => {
      p.box(0, 0, 0, w * 1.04, d, 3.1, 0xb4793f)
      p.vault(0, 0, 3.1, w * 1.08, d * 1.08, 1.6, 0xd9d3c2)
      for (const u of [-0.27, 0.27]) {
        p.box(u * w, d / 2 + 0.05, 0, 1.9, 0.12, 2.3, 0x4a5560)
        each(3, (i) => p.box(u * w, d / 2 + 0.12, 0.45 + i * 0.6, 1.8, 0.06, 0.12, 0x7a8894))
      }
      each(4, (i, f) => p.box(f * w * 0.8, 0, 3.6, 0.16, d * 1.1, 1.25, 0xa9a290))
      crates(p, -0.1 * w, 0.68 * d, Math.min(6, 2 + rank))
    },
  ],
  // Power Station: a cooling tower, a turbine hall and coils.
  [
    3.2,
    (p, w, d, rank) => {
      p.box(0, 0, 0, w, d, 0.2, 0x8d8f88)
      p.box(0.2 * w, -0.08 * d, 0.2, w * 0.52, d * 0.66, 2.7, 0xe3b52f)
      p.box(0.2 * w, -0.08 * d, 2.9, w * 0.55, d * 0.7, 0.28, dark)
      p.drum(-0.3 * w, -0.05 * d, 0.2, 1.45, 2.2, 12, 0xe4e1d6, 0.98)
      p.drum(-0.3 * w, -0.05 * d, 2.4, 1.0, 2.6, 12, 0xd2cec1, 1.22)
      p.drum(-0.3 * w, -0.05 * d, 4.9, 0.95, 0.14, 12, 0x565a5c)
      each(3, (i) => {
        p.drum(0.02 * w + i * 0.95, 0.42 * d, 0.2, 0.24, 1, 6, 0x70808a)
        p.box(0.02 * w + i * 0.95, 0.42 * d, 1.2, 0.34, 0.34, 0.22, 0x6ff0ff)
      })
      if (rank > 2) {
        p.box(0.42 * w, -0.36 * d, 0, 0.26, 0.26, 7, white)
        for (const a of [0.3, 1.35, 2.4]) p.box(0.42 * w, -0.36 * d, 7 + a * 0.02, 3.4, 0.24, 0.1, white, a)
      }
    },
  ],
  // Water Treatment Plant: open settling tanks and a water tower.
  [
    2,
    (p, w, d, rank) => {
      p.box(0, 0, 0, w, d, 0.25, 0xa7b2b0)
      const r = Math.min(w * 0.2, d * 0.34)
      for (const [u, v] of [
        [0.08, -0.12],
        [0.36, 0.14],
      ]) {
        p.drum(u * w, v * d, 0.2, r, 1.3, 14, 0xd7dedb)
        p.drum(u * w, v * d, 1.42, r * 0.86, 0.12, 14, 0x35aede)
        p.box(u * w, v * d, 1.55, r * 1.8, 0.2, 0.14, 0x59686c, 0.6)
      }
      for (const u of [-0.42, -0.2])
        for (const v of [-0.22, 0.18]) p.box(u * w, v * d, 0, 0.2, 0.2, 3.4, 0x6f7c80)
      p.drum(-0.31 * w, -0.02 * d, 3.3, 1.35, 1.8, 12, 0x3f9cc6)
      p.cone(-0.31 * w, -0.02 * d, 5.1, 1.5, 0.95, 12, 0x2c7698)
      p.box(-0.08 * w, 0.4 * d, 0.3, w * 0.7, 0.28, 0.28, 0x4cc4e4)
      if (rank > 2) p.box(-0.3 * w, 0.38 * d, 0.25, 1.7, 1, 1.3, 0xe7ebe6)
    },
  ],
  // Garage: two wide bays under a flat roof, tyres and a pump.
  [
    3.2,
    (p, w, d, rank) => {
      p.box(0, -0.06 * d, 0, w, d * 0.86, 2.8, 0x6fa7bd)
      p.box(0, -0.02 * d, 2.8, w * 1.05, d * 1.02, 0.36, 0x2f444e)
      for (const u of [-0.25, 0.25]) {
        p.box(u * w, 0.39 * d, 0, 2, 0.12, 2.2, 0x1f2a30)
        p.box(u * w, 0.42 * d, 1.5, 2, 0.12, 0.7, 0xdfe7e8)
      }
      each(4, (i, f) => p.box(f * w * 0.9, 0.53 * d, 2.72, 0.8, 0.12, 0.5, i % 2 ? 0x222222 : 0xffcf3f))
      p.drum(0.46 * w, 0.62 * d, 0, 0.42, 0.85, 10, 0x25282a)
      p.box(-0.46 * w, 0.64 * d, 0, 0.5, 0.45, 1.4, 0xd5482f)
      each(Math.min(3, rank), (i) => p.box(-0.2 * w + i * 1.3, -0.1 * d, 3.15, 0.8, 0.8, 0.4, 0x9fb4bc))
    },
  ],
  // Communications Centre: a hut under a tall mast, with a dish.
  [
    3,
    (p, w, d, rank) => {
      p.box(0.18 * w, 0, 0, w * 0.58, d * 0.9, 2.5, 0xe08a68)
      p.box(0.18 * w, 0, 2.5, w * 0.62, d * 0.96, 0.28, 0x59413c)
      const top = 9 + Math.min(rank, 3)
      for (const u of [-1, 1])
        for (const v of [-1, 1]) p.box(-0.3 * w + u * 0.62, v * 0.62, 0, 0.17, 0.17, top * 0.55, 0xd9dcdc)
      for (let z = 1.2; z < top * 0.55; z += 1.3) p.box(-0.3 * w, 0, z, 1.45, 1.45, 0.12, 0xc9413a)
      p.box(-0.3 * w, 0, top * 0.55, 0.36, 0.36, top * 0.45, 0xd9dcdc)
      p.box(-0.3 * w, 0, top, 0.5, 0.5, 0.45, 0xff3b30)
      p.drum(0.26 * w, 0, 2.78, 0.2, 0.7, 6, 0x8b9599)
      p.bowl(0.26 * w, 0, 3.4, 1.15, 0.6, 0xf3f3ee)
      p.box(0.26 * w, 0, 3.7, 0.16, 0.16, 0.8, 0xc9413a)
    },
  ],
  // Command Centre: a stone hall with a glass control room on top.
  [
    6.4,
    (p, w, d, rank) => {
      p.box(0, 0, 0, w * 1.02, d * 1.02, 2.6, stone)
      p.box(0, 0, 2.6, w * 1.07, d * 1.07, 0.3, 0x5d6668)
      p.box(0, 0, 2.9, w * 0.52, d * 0.62, 1.3, 0xc4c5bd)
      p.box(0, 0, 4.2, w * 0.62, d * 0.76, 1.2, 0x2bd0ae)
      p.box(0, 0, 5.4, w * 0.68, d * 0.82, 0.3, dark)
      for (const u of [-0.4, 0.4])
        for (const v of [-0.4, 0.4]) p.box(u * w, v * d, 2.9, 0.9, 0.9, 0.6, 0x7d8482)
      p.box(0, 0.53 * d, 0, 1.7, 0.2, 2, 0x35393b)
      each(2, (i, f) => p.box(f * 3, 0.6 * d, 0, 0.5, 0.5, 2.9, 0xe5e3d6))
      if (rank > 2) p.box(0.2 * w, -0.2 * d, 5.7, 0.14, 0.14, 2.6, white)
    },
  ],
]
// Draw one into a batch that already knows boxes and cones, at a building.
export const raise = (batch, b, sector, rank) => models[sector][1](pen(batch, b), b.w, b.h, rank)
// Everything these models are drawn with, in the metres of the building at `b`.
export function pen(batch, b) {
  const c = Math.cos(b.angle),
    s = Math.sin(b.angle),
    at = (u, v, z) => [b.x + u * c - v * s, b.y + u * s + v * c, z]
  const ring = (u, v, z, r, n) =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2
      return at(u + Math.cos(a) * r, v + Math.sin(a) * r, z)
    })
  // The side of anything round, between two rings of the same size.
  const skin = (lo, hi, col) =>
    lo.forEach((p, i) => {
      const k = (i + 1) % lo.length
      batch.quad(p, lo[k], hi[k], hi[i], col)
    })
  const lid = (u, v, z, pts, col) =>
    pts.forEach((p, i) => batch.tri(at(u, v, z), p, pts[(i + 1) % pts.length], col))
  return {
    at,
    box: (u, v, z, w, d, h, col, spin = 0) => batch.box(...at(u, v, z), w, d, h, col, b.angle + spin),
    cone: (u, v, z, r, h, n, col) => batch.cone(...at(u, v, z), r, h, n, col, b.angle),
    drum(u, v, z, r, h, n, col, taper = 1) {
      const hi = ring(u, v, z + h, r * taper, n)
      skin(ring(u, v, z, r, n), hi, col)
      lid(u, v, z + h, hi, col)
    },
    // A piece of rock face: broken sides that lean in, a ledge part of the way up,
    // and a top that is not level. `cut` gives the same rough edges every time.
    crag(u, v, w, d, h, ledge, col, cut) {
      const rough = Array.from({ length: 7 }, () => 0.86 + 0.28 * cut()),
        around = (wide, z, uneven = 0) =>
          rough.map((r, i) => {
            const a = ((i + 0.4) / rough.length) * Math.PI * 2,
              x = Math.cos(a),
              y = Math.sin(a),
              // Squarer than round, so that they stand close together.
              k = (r * wide) / Math.max(Math.abs(x), Math.abs(y)) ** 0.7 / 2
            return at(u + x * k * w, v + y * k * d, z + uneven * (r - 1))
          }),
        layers = [
          [around(1.1, 0), 1],
          [around(1, h * ledge, h * 0.2), 0.9],
          [around(0.8, h * ledge, h * 0.2), 1.1],
          [around(0.72, h, h * 0.7), 1],
        ],
        tone = (k) => [16, 8, 0].reduce((n, s) => n | (Math.min(255, ((col >> s) & 255) * k) << s), 0)
      layers.slice(1).forEach(([hi, k], i) => skin(layers[i][0], hi, tone(k)))
      lid(u, v, h, layers[3][0], tone(1.12))
    },
    dome(u, v, z, r, col) {
      const n = 12,
        steps = 4
      let lo = ring(u, v, z, r, n)
      for (let i = 1; i <= steps; i++) {
        const a = (i / (steps + 0.6)) * (Math.PI / 2),
          hi = ring(u, v, z + r * Math.sin(a), r * Math.cos(a), n)
        skin(lo, hi, col)
        lo = hi
      }
      lid(u, v, z + r, lo, col)
    },
    bowl(u, v, z, r, h, col) {
      const hi = ring(u, v, z + h, r, 12)
      hi.forEach((q, i) => batch.tri(at(u, v, z), q, hi[(i + 1) % 12], col))
    },
    // A pitched roof with its ridge along the front.
    gable(u, v, z, w, d, h, col, roof = TILES) {
      const [A, B, C, D] = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([i, j]) => at(u + (i * w) / 2, v + (j * d) / 2, z)),
        E = at(u - w / 2, v, z + h),
        F = at(u + w / 2, v, z + h)
      batch.quad(A, B, F, E, col, roof)
      batch.quad(D, C, F, E, col, roof)
      batch.tri(A, D, E, col, roof === TILES ? STONE : roof)
      batch.tri(B, C, F, col, roof === TILES ? STONE : roof)
    },
    // Half a barrel, lying along the front.
    vault(u, v, z, w, d, h, col) {
      const n = 7,
        arc = (e) =>
          Array.from({ length: n + 1 }, (_, i) => {
            const a = (i / n) * Math.PI
            return at(u + (e * w) / 2, v - (Math.cos(a) * d) / 2, z + Math.sin(a) * h)
          }),
        a = arc(-1),
        e = arc(1)
      for (let i = 0; i < n; i++) batch.quad(a[i], e[i], e[i + 1], a[i + 1], col)
      for (const [pts, x] of [
        [a, -1],
        [e, 1],
      ])
        for (let i = 0; i < n; i++) batch.tri(at(u + (x * w) / 2, v, z), pts[i], pts[i + 1], col)
    },
    // A straight bar from one place to another, at any slope.
    beam(from, to, thick, col, wide = thick) {
      const a = at(...from),
        e = at(...to),
        x = e[0] - a[0],
        y = e[1] - a[1],
        z = e[2] - a[2],
        flat = Math.hypot(x, y) || 1e-6,
        long = Math.hypot(flat, z),
        // Sideways, and up at right angles to the bar.
        side = flat < 1e-3 ? [wide / 2, 0, 0] : [(-y / flat) * (wide / 2), (x / flat) * (wide / 2), 0],
        up =
          flat < 1e-3
            ? [0, thick / 2, 0]
            : [
                ((-x * z) / flat / long) * (thick / 2),
                ((-y * z) / flat / long) * (thick / 2),
                (flat / long) * (thick / 2),
              ],
        ring = (q) =>
          [
            [1, 1],
            [-1, 1],
            [-1, -1],
            [1, -1],
          ].map(([i, j]) => q.map((v, k) => v + side[k] * i + up[k] * j)),
        lo = ring(a),
        hi = ring(e)
      for (let i = 0; i < 4; i++) {
        const k = (i + 1) % 4
        batch.quad(lo[i], lo[k], hi[k], hi[i], col)
      }
    },
    quad: (a, b2, c2, d2, col, kind) => batch.quad(at(...a), at(...b2), at(...c2), at(...d2), col, kind),
    tri: (a, b2, c2, col, kind) => batch.tri(at(...a), at(...b2), at(...c2), col, kind),
  }
}
// A place on a building, given as shares of its width and depth, then its height.
export function funnel(b, at) {
  if (!at) return
  const c = Math.cos(b.angle),
    s = Math.sin(b.angle),
    [u, v, z] = [at[0] * b.w, at[1] * b.h, at[2]]
  return { x: b.x + u * c - v * s, y: b.y + u * s + v * c, z }
}
// The forge and the power station are the ones that smoke.
export const chimney = (b, sector) => funnel(b, { 1: [-0.3, -0.2, 8.2], 8: [-0.3, -0.05, 5.2] }[sector])
// How high the middle of it stands, for flags and numbers to float over.
export const stature = (sector) => models[sector][0]
