// What stands inside a building when its roof is lifted off: one model for every
// workstation, a floor that suits the place, and the goods on its shelves.

const wood = 0x9a6f45,
  oak = 0x6b4a2e,
  pale = 0xd9bd8b,
  steel = 0x8c999f,
  iron = 0x3c464d,
  white = 0xe8ecea,
  red = 0xc8402f,
  brass = 0xd9a441,
  water = 0x4fb7d6,
  leaf = 0x6fae3a,
  soil = 0x5a3b26,
  brick = 0x9c5140
const each = (n, draw) => {
  for (let i = 0; i < n; i++) draw(i, n > 1 ? i / (n - 1) - 0.5 : 0)
}
// A bench or a desk, and where its top is.
const TOP = 0.8
function bench(p, col = wood, w = 1.9, d = 0.85) {
  p.box(0, 0, TOP - 0.12, w, d, 0.12, col)
  for (const u of [-1, 1]) p.box(u * (w / 2 - 0.14), 0, 0, 0.16, d * 0.84, TOP - 0.12, oak)
}
// Two shelves between two ends, with something standing on each.
function shelf(p, col, fill) {
  for (const u of [-0.95, 0.95]) p.box(u, 0, 0, 0.1, 0.62, 1.15, col)
  for (const z of [0.1, 0.62]) p.box(0, 0, z, 1.9, 0.6, 0.07, col)
  for (const z of [0.17, 0.69]) each(4, (i, f) => fill(f * 1.5, z, i))
}
// A screen glows when there is power for it.
const screen = (p, on, u, v, z, w, h) => {
  p.box(u, v, z, w, 0.14, h, iron)
  p.box(u, v + 0.08, z + 0.05, w - 0.1, 0.03, h - 0.1, on ? 0x66fff1 : 0x55606a)
}
// Each is about two metres wide and a little less deep, with its front towards +v.
const models = {
  'Woodworking bench'(p) {
    bench(p)
    each(3, (i) => p.box(0.1 * i - 0.2, -0.24 + i * 0.1, TOP + i * 0.07, 2.1 - i * 0.2, 0.22, 0.07, pale))
    p.box(0.72, 0.28, TOP, 0.3, 0.3, 0.26, iron)
    p.box(-0.5, 0.28, TOP, 0.6, 0.04, 0.22, steel)
    p.box(-0.86, 0.28, TOP, 0.16, 0.1, 0.24, red)
  },
  'Material processor'(p) {
    for (const u of [-0.95, -0.15]) for (const v of [-0.4, 0.4]) p.box(u, v, 0, 0.12, 0.12, 1, iron)
    p.box(-0.55, 0, 0.9, 1, 1, 0.3, steel)
    p.bowl(-0.55, 0, 1, 0.72, 0.75, brass)
    each(4, (i) => p.box(0.12 + i * 0.3, 0, 0.78 - i * 0.17, 0.34, 0.55, 0.1, 0x24292c))
    each(3, (i) => p.box(0.85 - (i % 2) * 0.36, 0.62 - i * 0.2, 0, 0.32, 0.32, 0.28, 0xb9b3a4, i))
  },
  'Construction rig'(p) {
    for (const u of [-0.9, 0.9]) {
      for (const v of [-0.55, 0.55]) p.box(u, v * 0.8, 0, 0.13, 0.13, 1.95, wood)
      p.box(u, 0, 1.85, 0.16, 1.1, 0.14, oak)
    }
    p.box(0, 0, 1.95, 2.1, 0.17, 0.17, oak)
    p.box(0.1, 0, 1, 0.05, 0.05, 0.95, steel)
    p.box(0.1, 0, 0.62, 0.62, 0.46, 0.4, 0xb9b3a4)
    p.box(-0.55, 0.1, 0, 0.5, 0.8, 0.2, pale)
  },
  Furnace(p, on) {
    p.drum(0, -0.1, 0, 0.8, 1.1, 10, brick, 0.86)
    p.dome(0, -0.1, 1.1, 0.69, 0x84443a)
    p.drum(0, -0.1, 1.6, 0.24, 0.75, 8, iron)
    p.box(0, 0.62, 0.3, 0.62, 0.2, 0.5, 0x2a2220)
    p.box(0, 0.7, 0.35, 0.46, 0.1, 0.36, 0xff983e)
    each(3, (i, f) => p.cone(0.95, f * 0.7, 0, 0.26, 0.3, 5, 0x26282a))
  },
  Anvil(p) {
    p.drum(0, 0, 0, 0.42, 0.55, 9, oak)
    p.box(0, 0, 0.55, 0.42, 0.34, 0.2, iron)
    p.box(0, 0, 0.75, 1, 0.42, 0.2, steel)
    p.box(0.6, 0, 0.8, 0.34, 0.22, 0.12, steel)
    p.drum(-0.85, 0.35, 0, 0.3, 0.55, 9, oak)
    p.drum(-0.85, 0.35, 0.5, 0.26, 0.06, 9, water)
    p.box(0.15, 0.1, 0.95, 0.5, 0.06, 0.05, 0xff983e, 0.3)
  },
  'Metalworking bench'(p) {
    bench(p, steel)
    each(3, (i) => p.box(-0.4 + i * 0.06, -0.1, TOP + i * 0.05, 0.9, 0.5, 0.04, 0xaab6bb, i * 0.12))
    p.box(0.66, 0.2, TOP, 0.3, 0.3, 0.3, iron)
    p.box(0, -0.48, TOP, 1.9, 0.06, 0.7, iron)
    each(5, (i, f) => p.box(f * 1.5, -0.43, TOP + 0.2, 0.07, 0.05, 0.4, i % 2 ? red : pale))
  },
  'Ore processor'(p) {
    p.box(0, 0, 0, 1.5, 1, 0.5, iron)
    for (const u of [-0.34, 0.34]) p.drum(u, 0, 0.5, 0.32, 0.42, 12, steel)
    p.bowl(0, 0, 0.95, 0.62, 0.55, brass)
    p.cone(-0.95, 0.4, 0, 0.42, 0.5, 6, 0x7a5a48)
    p.cone(0.98, 0.35, 0, 0.36, 0.42, 6, 0xb07a52)
  },
  'Treatment bed'(p) {
    p.box(0, 0, 0.28, 2, 0.9, 0.16, steel)
    p.box(0, 0, 0.44, 1.94, 0.84, 0.14, 0xb6e9dd)
    p.box(-0.72, 0, 0.58, 0.42, 0.7, 0.12, 0xffffff)
    for (const u of [-0.9, 0.9]) p.box(u, 0, 0, 0.1, 0.8, 0.28, iron)
    p.box(-0.8, -0.62, 0, 0.06, 0.06, 1.6, steel)
    p.box(-0.8, -0.62, 1.25, 0.22, 0.12, 0.34, red)
  },
  'Medical bench'(p) {
    bench(p, white)
    each(5, (i, f) =>
      p.drum(f * 1.1 - 0.2, -0.2, TOP, 0.1, 0.24, 7, [water, red, 0xe5b94e, leaf, 0xb98fd6][i]),
    )
    p.box(0.68, 0.1, TOP, 0.44, 0.34, 0.28, white)
    p.box(0.68, 0.28, TOP + 0.05, 0.08, 0.03, 0.2, red)
    p.box(0.68, 0.28, TOP + 0.11, 0.2, 0.03, 0.08, red)
  },
  'Medicine storage'(p) {
    shelf(p, white, (u, z, i) =>
      p.box(u, 0, z, 0.3, 0.36, 0.28, [red, water, 0xe5b94e, leaf][((i + z * 9) % 4) | 0]),
    )
    p.box(0, 0.33, 1.06, 0.1, 0.03, 0.32, red)
    p.box(0, 0.33, 1.17, 0.32, 0.03, 0.1, red)
  },
  Diagnostics(p, on) {
    bench(p, white, 1.2)
    screen(p, on, 0, -0.2, TOP, 0.9, 0.6)
    p.box(0, 0.2, TOP, 0.7, 0.24, 0.06, iron)
    p.drum(0.95, 0, 0, 0.34, 0.5, 12, steel)
    p.dome(0.95, 0, 0.5, 0.34, white)
  },
  'Farming plots'(p) {
    for (const v of [-0.42, 0.42]) {
      p.box(0, v, 0, 2, 0.66, 0.3, wood)
      p.box(0, v, 0.28, 1.86, 0.52, 0.06, soil)
      each(5, (i, f) => p.cone(f * 1.55, v, 0.32, 0.17, 0.42, 5, i % 2 ? leaf : 0x8cc152))
    }
  },
  'Food processor'(p) {
    bench(p, steel)
    p.drum(-0.5, -0.05, TOP, 0.34, 0.5, 12, iron)
    p.drum(-0.5, -0.05, TOP + 0.5, 0.36, 0.05, 12, steel)
    p.drum(-0.5, -0.05, TOP + 0.55, 0.06, 0.08, 6, red)
    each(4, (i, f) => p.cone(0.5 + f * 0.8, 0.1, TOP, 0.13, 0.24, 6, i % 2 ? 0xe8862f : leaf))
    p.box(0.5, -0.24, TOP, 0.8, 0.2, 0.06, pale)
  },
  'Produce storage'(p) {
    for (const [u, v, z, c] of [
      [-0.62, -0.25, 0, 0xe8862f],
      [0.04, -0.25, 0, leaf],
      [0.7, -0.25, 0, 0xd9b13b],
      [-0.3, 0.42, 0, 0xc0392b],
      [0.36, 0.42, 0, 0xa9713f],
      [-0.28, -0.25, 0.46, 0xe0c04a],
    ]) {
      p.box(u, v, z, 0.6, 0.55, 0.38, wood)
      p.box(u, v, z + 0.38, 0.5, 0.45, 0.07, c)
    }
  },
  'Equipment bench'(p) {
    bench(p, wood)
    p.box(0, -0.48, TOP, 1.9, 0.08, 0.95, oak)
    each(3, (i) => {
      p.box(-0.1, -0.41, TOP + 0.2 + i * 0.25, 1.3, 0.06, 0.07, iron)
      p.box(0.6, -0.41, TOP + 0.13 + i * 0.25, 0.3, 0.06, 0.14, oak)
    })
    each(4, (i, f) => p.box(f * 0.9, 0.16, TOP, 0.16, 0.24, 0.14, i % 2 ? brass : leaf))
  },
  'Repair station'(p) {
    bench(p, steel)
    p.box(-0.6, 0.05, TOP, 0.3, 0.3, 0.3, iron)
    p.box(0.1, 0.02, TOP, 0.9, 0.08, 0.09, iron, 0.25)
    p.drum(0.72, -0.1, TOP, 0.2, 0.3, 10, 0xb9b3a4)
    p.box(0.72, -0.1, TOP + 0.3, 0.1, 0.1, 0.16, red)
    p.box(-0.1, 0.72, 0, 0.7, 0.4, 0.34, red)
    p.box(-0.1, 0.72, 0.34, 0.3, 0.06, 0.1, iron)
  },
  'Secure storage'(p) {
    each(3, (i, f) => {
      p.box(f * 1.32, 0, 0, 0.62, 0.66, 1.3, 0x4d5f55)
      p.box(f * 1.32, 0.34, 0.1, 0.52, 0.03, 1.1, 0x5f7568)
      p.box(f * 1.32 + 0.18, 0.37, 0.6, 0.06, 0.04, 0.22, brass)
    })
  },
  'Research desk'(p, on) {
    bench(p, wood)
    screen(p, on, -0.35, -0.2, TOP, 0.9, 0.58)
    p.box(-0.35, 0.18, TOP, 0.7, 0.2, 0.05, iron)
    each(3, (i) =>
      p.box(0.55 + i * 0.05, 0.02, TOP + i * 0.06, 0.42, 0.55, 0.05, [white, water, white][i], i * 0.15),
    )
    p.drum(0.1, 0.95, 0, 0.26, 0.5, 9, iron)
  },
  'Scientific instruments'(p) {
    bench(p, white)
    p.box(-0.55, 0, TOP, 0.34, 0.4, 0.08, iron)
    p.box(-0.55, -0.12, TOP, 0.12, 0.12, 0.6, steel)
    p.box(-0.55, 0.05, TOP + 0.44, 0.14, 0.4, 0.14, iron)
    each(4, (i, f) => p.cone(0.38 + f * 1, 0, TOP, 0.15, 0.4, 8, [water, 0xe07ab0, leaf, brass][i]))
    p.box(0.38, -0.28, TOP, 1, 0.08, 0.5, steel)
  },
  'Experimental bench'(p, on) {
    p.box(0, 0, 0, 1.9, 0.95, 0.35, iron)
    for (const u of [-0.55, 0.55]) {
      p.drum(u, 0, 0.35, 0.36, 1.05, 12, on ? 0x67e38f : 0x4c8a66)
      p.drum(u, 0, 1.4, 0.4, 0.14, 12, steel)
    }
    p.box(0, 0, 0.9, 0.4, 0.1, 0.1, steel)
    p.box(0, 0.5, 0.35, 0.5, 0.06, 0.26, on ? 0x66fff1 : 0x55606a)
  },
  Bunks(p) {
    for (const u of [-0.95, 0.95]) for (const v of [-0.42, 0.42]) p.box(u, v, 0, 0.1, 0.1, 1.55, oak)
    for (const z of [0.3, 1.05]) {
      p.box(0, 0, z, 1.95, 0.9, 0.08, wood)
      p.box(0, 0, z + 0.08, 1.85, 0.82, 0.14, z > 1 ? 0x6d86a5 : 0xa5686d)
      p.box(-0.72, 0, z + 0.22, 0.38, 0.66, 0.1, white)
    }
  },
  'Training yard'(p) {
    p.box(0, 0, 0, 2.1, 1.6, 0.06, 0xcdb583)
    p.drum(-0.5, 0, 0.06, 0.1, 1.25, 6, oak)
    p.box(-0.5, 0, 0.75, 0.9, 0.12, 0.12, oak)
    p.box(-0.5, 0, 0.5, 0.38, 0.3, 0.6, 0xb99a62)
    p.drum(-0.5, 0, 1.3, 0.17, 0.28, 8, pale)
    each(3, (i) =>
      p.box(
        0.62,
        -0.1 + i * 0.05,
        0.9 - 0.42 + i * 0.14,
        0.84 - i * 0.28,
        0.06,
        0.84 - i * 0.28,
        [white, red, white][i],
      ),
    )
    p.box(0.62, -0.2, 0.06, 0.12, 0.1, 0.5, oak)
  },
  'Guard post'(p) {
    bench(p, wood, 1.3)
    p.box(-0.2, 0, TOP, 0.5, 0.36, 0.04, pale)
    p.box(0.42, -0.1, TOP, 0.16, 0.16, 0.3, brass)
    for (const u of [-0.95, -0.8]) p.box(u, -0.3, 0, 0.07, 0.09, 1.4, iron)
    p.box(-0.88, -0.38, 0, 0.5, 0.1, 1.1, oak)
    p.box(0.95, 0.3, 0, 0.42, 0.42, 0.42, leaf)
  },
  'Loading bay'(p) {
    each(6, (i, f) => p.box(f * 1.9, 0.78, 0, 0.3, 0.14, 0.05, i % 2 ? 0x24292c : 0xe5b94e))
    for (const u of [-0.55, 0.55]) {
      p.box(u, -0.05, 0, 0.95, 1, 0.14, pale)
      each(3, (i) => p.box(u + (i % 2 ? 0.2 : -0.2), -0.22 + (i > 1 ? 0.4 : 0), 0.14, 0.42, 0.42, 0.4, wood))
      p.box(u, -0.15, 0.54, 0.42, 0.42, 0.36, u > 0 ? 0xa9713f : 0x7d8f6a)
    }
  },
  'Sorting bench'(p) {
    bench(p, steel, 2.1)
    each(4, (i, f) => {
      p.box(f * 1.55, -0.05, TOP, 0.4, 0.55, 0.12, oak)
      p.box(f * 1.55, -0.05, TOP + 0.12, 0.3, 0.4, 0.14, [red, water, leaf, brass][i])
    })
  },
  'Storage racks'(p) {
    shelf(p, iron, (u, z, i) =>
      p.box(u, 0, z, 0.36, 0.48, 0.32, [wood, 0xa9713f, pale, 0x7d8f6a][(i + Math.round(z * 2)) % 4]),
    )
  },
  Generator(p, on) {
    p.box(-0.15, 0, 0, 1.6, 0.95, 0.16, iron)
    p.box(-0.35, 0, 0.16, 1.1, 0.8, 0.75, 0xd08a2c)
    each(4, (i, f) => p.box(-0.35 + f * 0.8, 0.41, 0.3, 0.08, 0.03, 0.45, iron))
    p.drum(0.55, 0, 0.16, 0.36, 0.7, 12, steel)
    p.drum(-0.7, -0.2, 0.9, 0.09, 0.7, 7, iron)
    p.box(-0.1, 0.42, 0.74, 0.14, 0.05, 0.1, on ? 0x7dff8a : 0x6b2b25)
    p.drum(0.98, 0.5, 0, 0.24, 0.55, 9, red)
  },
  Switchboard(p, on) {
    p.box(0, -0.15, 0, 1.9, 0.4, 1.65, iron)
    for (const z of [0.95, 1.3])
      each(6, (i, f) =>
        p.box(f * 1.5, 0.07, z, 0.14, 0.04, 0.14, on && (i + z * 10) % 3 > 1 ? 0xffcf74 : 0x66727a),
      )
    each(3, (i, f) => p.box(f * 1.2, 0.1, 0.4, 0.1, 0.16, 0.34, red))
    p.box(0, 0.06, 0.75, 1.7, 0.03, 0.06, brass)
  },
  'Battery rack'(p, on) {
    shelf(p, iron, (u, z) => {
      p.box(u, 0, z, 0.32, 0.42, 0.26, 0x2f6f52)
      p.box(u, 0.2, z + 0.26, 0.2, 0.06, 0.05, on ? 0x7dff8a : 0x66727a)
    })
  },
  'Rain collector'(p) {
    p.drum(0, 0, 0, 0.55, 0.95, 12, 0x3f7fa0)
    p.bowl(0, 0, 0.9, 1, 0.55, 0xc9d6d8)
    p.drum(0, 0, 1.32, 0.72, 0.03, 12, water)
    p.box(0.66, 0.1, 0.16, 0.3, 0.1, 0.1, brass)
  },
  Purifier(p, on) {
    for (const u of [-0.55, 0.55]) {
      p.drum(u, 0, 0, 0.42, 1.2, 12, u < 0 ? 0x7d9a86 : 0x5fb4cf)
      p.dome(u, 0, 1.2, 0.42, steel)
    }
    p.box(0, 0, 0.85, 0.5, 0.12, 0.12, brass)
    p.box(0, 0, 0.3, 0.5, 0.12, 0.12, brass)
    p.box(0, 0.35, 0.45, 0.34, 0.08, 0.3, on ? 0x66fff1 : 0x55606a)
  },
  'Clean tank'(p) {
    p.drum(0, 0, 0, 0.78, 0.9, 16, 0x5fb4cf)
    p.drum(0, 0, 0.2, 0.81, 0.07, 16, steel)
    p.drum(0, 0, 0.66, 0.81, 0.07, 16, steel)
    p.drum(0, 0, 0.9, 0.78, 0.28, 16, 0xa9dbe8, 0.5)
    p.box(0, 0.82, 0.2, 0.12, 0.24, 0.12, brass)
  },
  'Vehicle bay'(p) {
    p.box(0, 0, 0.22, 1.95, 0.86, 0.36, 0x4b7f8c)
    p.box(-0.12, 0, 0.58, 1, 0.78, 0.34, 0x2f424c)
    p.box(-0.12, 0, 0.9, 0.9, 0.72, 0.06, 0x4b7f8c)
    for (const u of [-0.62, 0.62]) for (const v of [-0.44, 0.44]) p.box(u, v, 0, 0.4, 0.14, 0.4, 0x1f2326)
    for (const v of [-0.28, 0.28]) p.box(0.98, v, 0.36, 0.04, 0.18, 0.12, 0xfff1b8)
  },
  'Repair lift'(p) {
    for (const v of [-0.7, 0.7]) p.box(0, v, 0, 0.24, 0.16, 1.7, red)
    p.box(0, 0, 0.72, 1.7, 1.25, 0.1, steel)
    p.box(0, 0, 0.82, 1.3, 0.6, 0.3, 0x8a5a34)
    p.box(0.1, 0, 1.12, 0.5, 0.4, 0.26, iron)
    p.box(0.75, 0.45, 0, 0.44, 0.3, 0.5, red)
  },
  'Cargo rack'(p) {
    shelf(p, iron, (u, z, i) =>
      z < 0.5
        ? p.drum(u, 0, z, 0.19, 0.3, 9, 0x24292c)
        : p.box(u, 0, z, 0.26, 0.34, 0.34, (i + Math.round(z)) % 2 ? red : 0x7d8f6a),
    )
  },
  'Radio desk'(p, on) {
    bench(p, wood)
    each(3, (i, f) => {
      p.box(f * 1.3, -0.16, TOP, 0.56, 0.4, 0.44, i % 2 ? 0x56635a : iron)
      p.box(f * 1.3 - 0.1, 0.06, TOP + 0.2, 0.22, 0.03, 0.14, on ? 0xffcf74 : 0x66727a)
      p.box(f * 1.3 + 0.16, 0.06, TOP + 0.1, 0.1, 0.05, 0.1, white)
    })
    p.box(0.1, 0.28, TOP, 0.3, 0.1, 0.08, 0x1f2326)
  },
  Aerial(p, on) {
    p.box(0, 0, 0, 1.1, 1.1, 0.12, iron)
    for (const u of [-1, 1]) for (const v of [-1, 1]) p.box(u * 0.28, v * 0.28, 0.1, 0.08, 0.08, 1.9, white)
    each(4, (i) => p.box(0, 0, 0.4 + i * 0.44, 0.66, 0.66, 0.06, i % 2 ? white : red))
    p.bowl(0, 0, 2, 0.6, 0.34, white)
    p.box(0, 0, 2.1, 0.08, 0.08, 0.5, on ? 0xff3b30 : steel)
  },
  'Recon console'(p, on) {
    bench(p, iron)
    for (const u of [-0.62, 0, 0.62]) screen(p, on, u, -0.2, TOP, 0.58, 0.5)
    p.box(0, 0.16, TOP, 1.5, 0.24, 0.06, 0x56635a)
    each(6, (i, f) => p.box(f * 1.2, 0.16, TOP + 0.06, 0.08, 0.08, 0.04, [red, brass, leaf][i % 3]))
  },
  'Planning table'(p) {
    p.box(0, 0, TOP - 0.14, 2, 1.3, 0.14, oak)
    for (const u of [-0.85, 0.85]) for (const v of [-0.5, 0.5]) p.box(u, v, 0, 0.14, 0.14, TOP - 0.14, wood)
    p.box(0, 0, TOP, 1.8, 1.1, 0.03, 0xa9bd7c)
    p.box(0.1, 0, TOP + 0.01, 0.16, 1.1, 0.03, water, 0.2)
    for (const [u, v, c] of [
      [-0.6, 0.2, red],
      [-0.35, -0.25, red],
      [0.5, 0.25, brass],
      [0.65, -0.2, water],
    ])
      p.cone(u, v, TOP + 0.04, 0.08, 0.22, 6, c)
  },
  'Dispatch desk'(p) {
    bench(p, wood)
    p.box(-0.6, 0, TOP, 0.34, 0.26, 0.14, red)
    p.box(-0.6, 0, TOP + 0.14, 0.42, 0.1, 0.07, red)
    each(3, (i) => p.box(0.1, -0.08, TOP + i * 0.13, 0.5, 0.4, 0.05, i % 2 ? white : oak))
    p.box(0.68, 0.06, TOP, 0.36, 0.46, 0.05, 0xa9bd7c, 0.2)
    p.drum(0.2, 0.95, 0, 0.26, 0.5, 9, iron)
  },
  'Security console'(p, on) {
    bench(p, iron)
    for (const u of [-0.48, 0.48]) for (const z of [0, 0.5]) screen(p, on, u, -0.25, TOP + z, 0.9, 0.46)
    p.box(0, 0.16, TOP, 1.3, 0.24, 0.06, 0x56635a)
    p.box(0.72, 0.16, TOP + 0.06, 0.14, 0.14, 0.08, red)
  },
}
export const stands = Object.keys(models)

// The floor that suits a place: boards, tiles, or bare concrete.
const floors = {
  boards: [0x8b6a49, 0x765639, 0.62],
  tiles: [0xa7b8b7, 0x8c9f9f, 1.1],
  concrete: [0x747d7d, 0x636c6c, 2.2],
}
const laid = [
  'boards',
  'concrete',
  'tiles',
  'boards',
  'concrete',
  'tiles',
  'boards',
  'concrete',
  'concrete',
  'tiles',
  'concrete',
  'boards',
  'boards',
]
export function pave(p, w, d, sector) {
  const [col, line, gap] = floors[laid[sector]]
  p.box(0, 0, 0.1, w, d, 0.25, col)
  for (let v = -d / 2 + gap; v < d / 2 - 0.1; v += gap) p.box(0, v, 0.35, w, 0.05, 0.012, line)
  if (laid[sector] !== 'boards')
    for (let u = -w / 2 + gap; u < w / 2 - 0.1; u += gap) p.box(u, 0, 0.35, 0.05, d, 0.012, line)
}
// Draw one station with the pen standing on its spot, `k` times its usual size.
export function fitOut(p, name, powered, k) {
  const z0 = 0.35
  models[name]?.(
    {
      box: (u, v, z, w, d, h, col, spin) => p.box(u * k, v * k, z0 + z * k, w * k, d * k, h * k, col, spin),
      cone: (u, v, z, r, h, n, col) => p.cone(u * k, v * k, z0 + z * k, r * k, h * k, n, col),
      drum: (u, v, z, r, h, n, col, taper) => p.drum(u * k, v * k, z0 + z * k, r * k, h * k, n, col, taper),
      dome: (u, v, z, r, col) => p.dome(u * k, v * k, z0 + z * k, r * k, col),
      bowl: (u, v, z, r, h, col) => p.bowl(u * k, v * k, z0 + z * k, r * k, h * k, col),
    },
    powered,
  )
}
// Crates and sacks for what is kept here, against the back wall where nobody works.
export function stock(p, w, d, amount) {
  const n = Math.min(8, Math.ceil(amount / 40))
  for (let i = 0; i < n; i++) {
    const row = i % 4,
      up = i > 3
    p.box(
      w * 0.42 - row * 0.56,
      d * 0.4,
      0.35 + (up ? 0.42 : 0),
      0.5,
      0.44,
      0.4,
      i % 3 ? wood : 0x7d8f6a,
      up ? 0.12 : 0,
    )
  }
}
