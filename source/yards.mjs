// The fence round each group of walled buildings: where it runs, where the gates
// are, and what is inside. Worked out by the village, drawn by the page.
import { W, H, nodes, edges, river } from './layout.mjs'
import { forts } from './economy.mjs'
import { isPlot } from './zones.mjs'
const ROOM = 5.2,
  TIGHT = 1.6,
  // How wide a gate is, and the least fence there must be either side of one.
  GATE = 4.4,
  POST = 0.6,
  APART = 12
const span = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
const round = (n) => Math.round(n * 100) / 100
// How far along the first line the second one crosses it, or -1.
export function crossing(a, b, c, d) {
  const rx = b[0] - a[0],
    ry = b[1] - a[1],
    sx = d[0] - c[0],
    sy = d[1] - c[1],
    k = rx * sy - ry * sx
  if (Math.abs(k) < 1e-9) return -1
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / k,
    u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / k
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : -1
}
export function within(line, x, y) {
  let inside = false
  for (let i = 0, j = line.length - 1; i < line.length; j = i++) {
    const [ax, ay] = line[i],
      [bx, by] = line[j]
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside
  }
  return inside
}
// The closest part of the fence: how far off, which side of it, and where.
export function beside(line, x, y) {
  let best = Infinity,
    side = 0,
    u = 0,
    v = 0
  for (let i = 0; i < line.length; i++) {
    const a = line[i],
      b = line[i + 1 < line.length ? i + 1 : 0],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))),
      px = a[0] + dx * t,
      py = a[1] + dy * t,
      d = (px - x) * (px - x) + (py - y) * (py - y)
    if (d < best) {
      best = d
      side = i
      u = px
      v = py
    }
  }
  return { r: Math.sqrt(best), side, at: [u, v] }
}
// A place `off` metres outside the fence, and `far` metres further round it than the
// part of it that is closest to here.
export function along(line, x, y, far, off) {
  let { side, at } = beside(line, x, y)
  for (;;) {
    const a = line[side],
      b = line[(side + 1) % line.length],
      len = span(a, b) || 1,
      u = span(a, at) + far
    if (u > len) {
      far = u - len
      side = (side + 1) % line.length
      at = line[side]
    } else if (u < 0) {
      far = u
      side = (side + line.length - 1) % line.length
      at = a
    } else {
      const dx = (b[0] - a[0]) / len,
        dy = (b[1] - a[1]) / len
      return [a[0] + dx * u + dy * off, a[1] + dy * u - dx * off]
    }
  }
}
const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
function hull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const half = (list) => {
    const out = []
    for (const q of list) {
      while (out.length > 1 && cross(out.at(-2), out.at(-1), q) <= 0) out.pop()
      out.push(q)
    }
    out.pop()
    return out
  }
  return half(p).concat(half(p.reverse()))
}
const touches = (b, x, y, gap) => {
  const c = Math.cos(b.angle),
    s = Math.sin(b.angle),
    u = (x - b.x) * c + (y - b.y) * s,
    v = (y - b.y) * c - (x - b.x) * s
  return Math.abs(u) < b.w / 2 + gap && Math.abs(v) < b.h / 2 + gap
}
const wet = (x, y) => Math.abs(x - river(y)) < 5.6
// As roomy as it can be without running through a neighbour's house or the river.
function outline(ids, B) {
  // How far out the fence stands on each side of each building.
  const room = new Map(ids.map((id) => [id, [ROOM, ROOM, ROOM, ROOM]]))
  // The side of a building that faces a stretch of fence.
  const facing = (id, x, y) => {
    const q = B[id],
      c = Math.cos(q.angle),
      s = Math.sin(q.angle),
      u = ((x - q.x) * c + (y - q.y) * s) / q.w,
      v = ((y - q.y) * c - (x - q.x) * s) / q.h
    return Math.abs(u) > Math.abs(v) ? (u < 0 ? 0 : 1) : v < 0 ? 2 : 3
  }
  for (let n = 0; ; n++) {
    const points = []
    for (const [id, m] of room) {
      const b = B[id],
        c = Math.cos(b.angle),
        s = Math.sin(b.angle)
      for (const i of [-1, 1])
        for (const j of [-1, 1]) {
          const u = i * (b.w / 2 + m[i < 0 ? 0 : 1]),
            v = j * (b.h / 2 + m[j < 0 ? 2 : 3])
          points.push([
            Math.max(1.5, Math.min(W - 1.5, b.x + c * u - s * v)),
            Math.max(1.5, Math.min(H - 1.5, b.y + s * u + c * v)),
            id,
          ])
        }
    }
    const line = hull(points),
      tighter = new Map(),
      hit = new Set()
    line.forEach((a, i) => {
      const b = line[(i + 1) % line.length],
        steps = Math.ceil(span(a, b) / 0.5)
      for (let k = 0; k <= steps; k++) {
        const [x, y] = mix(a, b, k / steps),
          house = B.find((q) => !room.has(q.id) && touches(q, x, y, 0.9))
        if (!house && !wet(x, y)) continue
        for (const id of [a[2], b[2]]) tighter.set(id * 4 + facing(id, x, y), id)
        if (house) hit.add(house.id)
      }
    })
    if (!tighter.size || n > 90) return { line, held: [...room.keys()] }
    let moved = false
    const pull = (id, side) => {
      const m = room.get(id)
      if (m[side] <= TIGHT) return
      m[side] = Math.max(TIGHT, m[side] - 0.6)
      moved = true
    }
    for (const [key, id] of tighter) pull(id, key % 4)
    // Something off a corner may need every side of it to come in.
    if (!moved) for (const id of tighter.values()) for (let k = 0; k < 4; k++) pull(id, k)
    // As tight as it goes and still in the way, so that house comes inside.
    if (!moved)
      if (hit.size) for (const id of hit) room.set(id, [TIGHT, TIGHT, TIGHT, TIGHT])
      else return { line, held: [...room.keys()] }
  }
}
export function gate(line, side, t) {
  const a = line[side],
    b = line[(side + 1) % line.length],
    len = span(a, b),
    wide = Math.min(GATE, Math.max(1.6, len - POST * 2)),
    keep = Math.min(0.5, (wide / 2 + POST) / len),
    [x, y] = mix(a, b, Math.max(keep, Math.min(1 - keep, t)))
  return { side, x: round(x), y: round(y), wide: round(wide) }
}
function gates(line) {
  const out = []
  // Never a row of them side by side.
  const add = (side, t) => {
    const g = gate(line, side, t)
    if (
      out.every(
        (o) => Math.hypot(o.x - g.x, o.y - g.y) > (o.side === g.side ? APART : (o.wide + g.wide) / 2 + 1),
      )
    )
      out.push(g)
  }
  // One wherever a road goes through.
  line.forEach((a, i) => {
    const b = line[(i + 1) % line.length]
    for (const [u, v] of edges) {
      const t = crossing(a, b, nodes[u], nodes[v])
      if (t < 0) continue
      // A road that only brushes along the fence is not a way through it.
      const [ax, ay, bx, by] = [
        b[0] - a[0],
        b[1] - a[1],
        nodes[v][0] - nodes[u][0],
        nodes[v][1] - nodes[u][1],
      ]
      if (Math.abs(ax * by - ay * bx) > 0.35 * Math.hypot(ax, ay) * Math.hypot(bx, by)) add(i, t)
    }
  })
  // And always a way out at the other end.
  const spots = line.flatMap((a, i) => {
    const b = line[(i + 1) % line.length]
    return span(a, b) < 4 ? [] : [0.25, 0.5, 0.75].map((t) => [i, t, mix(a, b, t)])
  })
  const road = (p) =>
    Math.min(
      ...edges.map(([u, v]) => {
        const a = nodes[u],
          b = nodes[v],
          dx = b[0] - a[0],
          dy = b[1] - a[1],
          t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)))
        return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1])
      }),
    )
  while (out.length < 2 && spots.length) {
    const away = (p) => (out.length ? Math.min(...out.map((g) => Math.hypot(g.x - p[0], g.y - p[1]))) : 0),
      n = out.length
    spots.sort((a, b) => road(a[2]) - away(a[2]) - road(b[2]) + away(b[2]))
    add(spots[0][0], spots[0][1])
    if (out.length === n) spots.shift()
  }
  return out
}
export function yards(sites, near, B) {
  let groups = forts(
    // Cabins in the open field are inside walls of the player's own.
    sites.map((q, id) => ({ wall: q.wall && q.integrity > 0 && !isPlot(id) })),
    near,
  ).map((ids) => ({ ids, ...outline(ids, B) }))
  // Two yards that would run into each other become one.
  for (let again = true; again;) {
    again = false
    for (let i = 0; i < groups.length && !again; i++)
      for (let j = i + 1; j < groups.length && !again; j++) {
        const [a, b] = [groups[i].line, groups[j].line]
        const meet =
          a.some((p) => within(b, ...p)) ||
          b.some((p) => within(a, ...p)) ||
          a.some((p, k) =>
            b.some((q, n) => crossing(p, a[(k + 1) % a.length], q, b[(n + 1) % b.length]) >= 0),
          )
        if (!meet) continue
        const ids = [...groups[i].ids, ...groups[j].ids]
        groups = groups.filter((g, k) => k !== i && k !== j)
        groups.push({ ids, ...outline(ids, B) })
        again = true
      }
  }
  return groups.map(({ ids, line, held }) => ({
    ids,
    held,
    // Each corner belongs to a building that has walls of its own.
    line: line.map(([x, y, id]) => [
      round(x),
      round(y),
      ids.includes(id)
        ? id
        : ids.reduce((k, n) => (span([B[n].x, B[n].y], [x, y]) < span([B[k].x, B[k].y], [x, y]) ? n : k)),
    ]),
    gates: gates(line),
    box: bounds(line),
  }))
}
// Asked for everybody on the map every tick, so most are ruled out by a box.
export function yardAt(list, x, y) {
  if (list)
    for (let i = 0; i < list.length; i++) {
      const v = list[i],
        b = (v.box ??= bounds(v.line))
      if (x >= b[0] && y >= b[1] && x <= b[2] && y <= b[3] && within(v.line, x, y)) return i
    }
  return -1
}
export function bounds(line) {
  const out = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, y] of line) {
    out[0] = Math.min(out[0], x)
    out[1] = Math.min(out[1], y)
    out[2] = Math.max(out[2], x)
    out[3] = Math.max(out[3], y)
  }
  return out
}
// Whether a place could be this close to a fence.
export function closeTo(v, x, y, far) {
  const b = (v.box ??= bounds(v.line))
  return x >= b[0] - far && y >= b[1] - far && x <= b[2] + far && y <= b[3] + far
}
