// The open field, where the player puts up a base of their own a piece at a time.
// The village works from this and the page draws and checks from it, so what
// looks as if it will fit always does.
//
// The field is a sheet of squares. Walls and gates stand on the lines between
// them, towers on the corners, tents fill a square and a cabin fills four. A
// piece is known by its place: `h3,4` runs east from corner 3,4 and `v3,4` runs
// south from it, `t` is a tower on it, and `c` and `b` have it as their north-west
// corner.
import { field as F, PLOT, PLOTS } from './zones.mjs'
import { bounds, within } from './yards.mjs'

export const kinds = {
  wall: { title: 'Wall', icon: 'wall', marks: 'hv', sub: 'Press for one. Hold and draw for a row' },
  gate: { title: 'Gate', icon: 'claim', marks: 'hv', sub: 'Your people can use it. Zombies cannot' },
  tower: { title: 'Watchtower', icon: 'shield', marks: 't', sub: 'Those defending the walls reach further' },
  tent: { title: 'Tent', icon: 'bed', marks: 'c', sub: 'Sleeps four, once there are walls round it' },
  cabin: { title: 'Cabin', icon: 'shelter', marks: 'b', sub: 'A building of its own, for any kind of work' },
}
// Walls, gates and towers get stronger together. The study is the same one that
// the walls round a house need.
export const tiers = [
  null,
  { title: 'Timber', cost: { Wood: 2 }, hp: 80, sec: 3 },
  { title: 'Stone', cost: { Stone: 4 }, hp: 190, sec: 5, study: 'construction2' },
  { title: 'Steel', cost: { Metal: 4 }, hp: 380, sec: 6, study: 'construction3' },
  { title: 'Bastion', cost: { Metal: 5, Stone: 5 }, hp: 720, sec: 8, study: 'construction4' },
]
// How much more a gate or a tower takes than a stretch of wall.
const bulk = { wall: 1, gate: 2, tower: 3 }
export const SLEEPS = 4,
  // A wall under this much of its strength is mended without being asked.
  WORN = 0.6
export const strong = (kind) => kind in bulk
export function price(kind, tier = 1) {
  if (kind === 'tent') return { Cloth: 3, Wood: 2 }
  if (kind === 'cabin') return { Wood: 14, Stone: 4 }
  return Object.fromEntries(Object.entries(tiers[tier].cost).map(([k, n]) => [k, n * bulk[kind]]))
}
export const toughness = (kind, tier) => (strong(kind) ? tiers[tier].hp * (kind === 'wall' ? 1 : 1.25) : 60)
// Seconds for one builder.
export const effort = (kind, tier) =>
  kind === 'cabin' ? 18 : kind === 'tent' ? 5 : tiers[tier].sec * (kind === 'wall' ? 1 : 1.8)

export const blank = () => ({ pieces: {}, rev: 0, beds: 0 })
export function parse(key) {
  const m = /^([hvtcb])(\d+),(\d+)$/.exec(key)
  return m && { mark: m[1], i: +m[2], j: +m[3] }
}
const corner = (i, j) => [F.x + i * F.cell, F.y + j * F.cell]
// Both ends of a wall or gate, in village metres.
export function ends(key) {
  const { mark, i, j } = parse(key)
  return [corner(i, j), mark === 'h' ? corner(i + 1, j) : corner(i, j + 1)]
}
// The middle of a piece, which is where its builder goes.
export function middle(key) {
  const { mark, i, j } = parse(key),
    half = F.cell / 2
  if (mark === 't') return corner(i, j)
  if (mark === 'c') return [F.x + i * F.cell + half, F.y + j * F.cell + half]
  if (mark === 'b') return corner(i + 1, j + 1)
  const [a, b] = ends(key)
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
}
// Whether there is such a place in the field at all.
export function exists(key) {
  const p = parse(key)
  if (!p) return false
  const { mark, i, j } = p
  if (mark === 'h') return i < F.cols && j <= F.rows
  if (mark === 'v') return i <= F.cols && j < F.rows
  if (mark === 't') return i <= F.cols && j <= F.rows
  if (mark === 'c') return i < F.cols && j < F.rows
  return i < F.cols - 1 && j < F.rows - 1
}
export const inField = (x, y, more = 0) =>
  x >= F.x - more && y >= F.y - more && x <= F.x + F.cols * F.cell + more && y <= F.y + F.rows * F.cell + more
// The place for this kind of piece closest to a point in the field.
export function snap(kind, x, y) {
  const u = Math.max(0, Math.min(F.cols, (x - F.x) / F.cell)),
    v = Math.max(0, Math.min(F.rows, (y - F.y) / F.cell)),
    cap = (n, most) => Math.max(0, Math.min(most, n))
  if (kind === 'tower') return 't' + Math.round(u) + ',' + Math.round(v)
  if (kind === 'tent') return 'c' + cap(Math.floor(u), F.cols - 1) + ',' + cap(Math.floor(v), F.rows - 1)
  if (kind === 'cabin')
    return 'b' + cap(Math.round(u) - 1, F.cols - 2) + ',' + cap(Math.round(v) - 1, F.rows - 2)
  // Whichever line is nearer.
  const across = Math.abs(v - Math.round(v)),
    down = Math.abs(u - Math.round(u))
  return across <= down
    ? 'h' + cap(Math.floor(u), F.cols - 1) + ',' + Math.round(v)
    : 'v' + Math.round(u) + ',' + cap(Math.floor(v), F.rows - 1)
}
// A straight row of walls from the corner nearest one point towards another.
export function row(from, to) {
  const at = ([x, y]) => [
      Math.max(0, Math.min(F.cols, Math.round((x - F.x) / F.cell))),
      Math.max(0, Math.min(F.rows, Math.round((y - F.y) / F.cell))),
    ],
    [a, b] = at(from),
    [c, d] = at(to),
    out = []
  if (Math.abs(c - a) >= Math.abs(d - b))
    for (let i = Math.min(a, c); i < Math.max(a, c); i++) out.push('h' + i + ',' + b)
  else for (let j = Math.min(b, d); j < Math.max(b, d); j++) out.push('v' + a + ',' + j)
  return out
}
// The four squares a cabin stands on, and the lines that would cut it in half.
const squares = (i, j) => [
  [i, j],
  [i + 1, j],
  [i, j + 1],
  [i + 1, j + 1],
]
const through = (i, j) => [
  'h' + i + ',' + (j + 1),
  'h' + (i + 1) + ',' + (j + 1),
  'v' + (i + 1) + ',' + j,
  'v' + (i + 1) + ',' + (j + 1),
]
const touching = (key) => {
  // Every cabin that could have this line or square inside it.
  const { mark, i, j } = parse(key),
    out = []
  for (let a = i - 1; a <= i; a++)
    for (let b = j - 1; b <= j; b++) {
      const inside =
        mark === 'c'
          ? squares(a, b).some(([u, v]) => u === i && v === j)
          : mark === 't'
            ? a === i - 1 && b === j - 1
            : through(a, b).includes(key)
      if (a >= 0 && b >= 0 && inside) out.push('b' + a + ',' + b)
    }
  return out
}
// Why a piece cannot go there, or nothing if it can. A stronger wall can always
// take the place of a weaker one.
export function problem(field, kind, key, tier = 1) {
  const { pieces } = field
  if (!kinds[kind]?.marks.includes(key[0]) || !exists(key)) return 'That is outside the field'
  const there = pieces[key]
  if (there && !there.drop && (there.want?.[0] ?? there.kind) === kind) {
    if (!strong(kind) || tier <= (there.want?.[1] ?? there.tier)) return 'There is one there already'
  }
  if (kind === 'cabin') {
    const { i, j } = parse(key)
    if (squares(i, j).some(([a, b]) => pieces['c' + a + ',' + b])) return 'There is a tent in the way'
    if (through(i, j).some((k) => pieces[k])) return 'There is a wall in the way'
    if (pieces['t' + (i + 1) + ',' + (j + 1)]) return 'There is a tower in the way'
    for (let a = i - 1; a <= i + 1; a++)
      for (let b = j - 1; b <= j + 1; b++)
        if ((a !== i || b !== j) && pieces['b' + a + ',' + b]) return 'There is a cabin in the way'
    return ''
  }
  return touching(key).some((k) => pieces[k]) ? 'There is a cabin in the way' : ''
}
// What somebody still has to do to a piece: build it, change it, mend it or take
// it down. Nothing means that it is as it should be.
export function due(p) {
  if (p.drop) return p.done ? 'drop' : ''
  if (!p.done) return 'build'
  if (p.want) return 'change'
  return strong(p.kind) && p.hp < WORN * toughness(p.kind, p.tier) ? 'mend' : ''
}
// What that takes.
export function bill(p) {
  const what = due(p)
  if (what === 'build') return price(p.kind, p.tier)
  if (what === 'change') return price(...p.want)
  if (what === 'mend') return { [Object.keys(tiers[p.tier].cost)[0]]: 1 }
  return {}
}
// Is there anything standing on this line that keeps people out?
const stands = (pieces, key) => {
  const p = pieces[key]
  return !!p && p.done && p.hp > 0
}
// Everything that stops a zombie: both ends, and whether it opens for people.
export const standing = (field) =>
  Object.entries(field?.pieces || {}).flatMap(([key, p]) =>
    (key[0] === 'h' || key[0] === 'v') && p.done && p.hp > 0
      ? [{ key, line: ends(key), gate: p.kind === 'gate' }]
      : [],
  )
// The wall or gate closest to a point, and how far off it is.
export function closest(field, x, y, far) {
  let best = far,
    out = null
  const u = Math.floor((x - F.x) / F.cell),
    v = Math.floor((y - F.y) / F.cell)
  for (let j = v - 1; j <= v + 1; j++)
    for (let i = u - 1; i <= u + 1; i++)
      for (const mark of 'hv') {
        const key = mark + i + ',' + j,
          p = field.pieces[key]
        if (!p || !p.done || !(p.hp > 0)) continue
        const [a, b] = ends(key),
          t = Math.max(
            0,
            Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / (F.cell * F.cell)),
          ),
          r = Math.hypot(a[0] + (b[0] - a[0]) * t - x, a[1] + (b[1] - a[1]) * t - y)
        if (r < best) {
          best = r
          out = { key, piece: p, r }
        }
      }
  return out
}
// The parts of the field with a wall all the way round, as yards like those round
// the houses in the village: an outline that runs clockwise, and its gates.
export function pens(field) {
  const { cols, rows, cell } = F,
    { pieces } = field,
    n = cols * rows,
    label = new Int32Array(n).fill(-1),
    // From each square to the four beside it, and the line between.
    next = (k) => {
      const i = k % cols,
        j = Math.floor(k / cols)
      return [
        [i, j - 1, 'h' + i + ',' + j],
        [i + 1, j, 'v' + (i + 1) + ',' + j],
        [i, j + 1, 'h' + i + ',' + (j + 1)],
        [i - 1, j, 'v' + i + ',' + j],
      ]
    },
    outside = (i, j) => i < 0 || j < 0 || i >= cols || j >= rows
  // Wherever a zombie could wander in from the edge is not inside anything.
  const open = []
  for (let k = 0; k < n; k++)
    if (next(k).some(([i, j, key]) => outside(i, j) && !stands(pieces, key))) {
      label[k] = 0
      open.push(k)
    }
  const spread = (list, mark) => {
    for (const k of list)
      for (const [i, j, key] of next(k)) {
        if (outside(i, j) || stands(pieces, key)) continue
        const m = i + j * cols
        if (label[m] >= 0) continue
        label[m] = mark
        list.push(m)
      }
    return list
  }
  spread(open, 0)
  const out = []
  for (let k = 0; k < n; k++) {
    if (label[k] >= 0) continue
    const mark = out.length + 1
    label[k] = mark
    out.push(spread([k], mark))
  }
  return out.map((squares, at) => {
    const mark = at + 1,
      // Every side that faces something else, going round with the inside on the right.
      leave = new Map()
    for (const k of squares) {
      const i = k % cols,
        j = Math.floor(k / cols),
        round = [
          [i, j, i + 1, j],
          [i + 1, j, i + 1, j + 1],
          [i + 1, j + 1, i, j + 1],
          [i, j + 1, i, j],
        ]
      next(k).forEach(([a, b, key], side) => {
        if (!outside(a, b) && label[a + b * cols] === mark) return
        const [x0, y0, x1, y1] = round[side],
          from = x0 + ',' + y0
        if (!leave.has(from)) leave.set(from, [])
        leave.get(from).push({ x0, y0, x1, y1, key })
      })
    }
    // Follow them round. Where two squares only touch at a corner, turn right.
    let best = []
    const area = (loop) => loop.reduce((a, e) => a + e.x0 * e.y1 - e.x1 * e.y0, 0) / 2
    while (leave.size) {
      const [first] = leave.values(),
        loop = []
      let e = first[0]
      while (e) {
        const list = leave.get(e.x0 + ',' + e.y0)
        list.splice(list.indexOf(e), 1)
        if (!list.length) leave.delete(e.x0 + ',' + e.y0)
        loop.push(e)
        const choice = leave.get(e.x1 + ',' + e.y1),
          dx = e.x1 - e.x0,
          dy = e.y1 - e.y0
        e = choice?.length ? [...choice].sort((a, b) => turn(dx, dy, b) - turn(dx, dy, a))[0] : null
      }
      if (area(loop) > area(best)) best = loop
    }
    // One long side for every straight run, with the gates that are in it.
    let start = best.findIndex((e, i) => {
      const b = best.at(i - 1)
      return (b.x1 - b.x0) * (e.y1 - e.y0) !== (b.y1 - b.y0) * (e.x1 - e.x0)
    })
    start = Math.max(0, start)
    const line = [],
      gates = [],
      keys = []
    let was = null
    for (let i = 0; i < best.length; i++) {
      const e = best[(start + i) % best.length],
        way = e.x1 - e.x0 + ',' + (e.y1 - e.y0)
      if (way !== was) line.push([F.x + e.x0 * cell, F.y + e.y0 * cell, -1])
      was = way
      keys.push(e.key)
      if (pieces[e.key]?.kind === 'gate') {
        const [x, y] = middle(e.key)
        gates.push({ side: line.length - 1, x, y, wide: GAP, key: e.key })
      }
    }
    return { ids: [], held: [], line, gates, box: bounds(line), field: true, keys, squares: squares.length }
  })
}
// Rings that nobody can get out of. A gate counts if it leads out, or into another
// ring that does.
export function shutIn(list) {
  const beyond = (v, key) => list.filter((o) => o !== v && o.gates.some((g) => g.key === key)),
    free = new Set()
  for (let more = true; more;) {
    more = false
    for (const v of list) {
      if (free.has(v)) continue
      const out = v.gates.some(({ key }) => {
        const next = beyond(v, key)
        return !next.length || next.some((o) => free.has(o))
      })
      if (out) {
        free.add(v)
        more = true
      }
    }
  }
  return list.filter((v) => !free.has(v))
}
// The way through a gate, between its posts.
export const GAP = 3
// How sharply right this one turns: 1 for right, 0 for straight on, -1 for left.
const turn = (dx, dy, e) => dx * (e.y1 - e.y0) - dy * (e.x1 - e.x0)

// ------------------------------------------------------------------- cabins
// Where each cabin stands, for the buildings the game keeps a number for.
export function cabins(field) {
  return Object.entries(field?.pieces || {}).flatMap(([key, p]) => {
    if (p.kind !== 'cabin' || !p.done || !(p.site >= PLOT)) return []
    const [x, y] = middle(key)
    return [{ id: p.site, x, y }]
  })
}
// Give a cabin the first number nobody is using.
export function number(field) {
  const used = new Set(Object.values(field.pieces).map((p) => p.site))
  for (let id = PLOT; id < PLOT + PLOTS; id++) if (!used.has(id)) return id
  return -1
}
// Where a camp goes up inside a ring of walls that has no cabin in it: the clear
// space for one that is closest to the middle. Nothing if there is no room.
export function pitch(field, { line, box }) {
  let best = Infinity,
    out = ''
  for (let j = 0; j < F.rows - 1; j++)
    for (let i = 0; i < F.cols - 1; i++) {
      const key = 'b' + i + ',' + j,
        [x, y] = middle(key),
        far = Math.hypot(x - (box[0] + box[2]) / 2, y - (box[1] + box[3]) / 2)
      if (far >= best || problem(field, 'cabin', key)) continue
      if (!squares(i, j).every((at) => within(line, ...middle('c' + at)))) continue
      best = far
      out = key
    }
  return out
}
// Everything still to be carried out there, and what it will take.
export function shopping(field) {
  const out = {}
  let n = 0
  for (const p of Object.values(field?.pieces || {})) {
    if (!due(p)) continue
    n++
    for (const [k, m] of Object.entries(bill(p))) out[k] = (out[k] || 0) + m
  }
  return { jobs: n, goods: out }
}
