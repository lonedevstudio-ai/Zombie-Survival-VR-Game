// Village metres, matching layout.mjs and the painted board. A coarse graph
// keeps searches cheap. A separate half-metre mask checks each actual segment.
import { W, H, nodes, edges } from './layout.mjs'
import { wet, solids } from './zones.mjs'
import { GAP } from './field.mjs'
const cols = W / 2,
  rows = H / 2,
  N = cols * rows
const x = (i) => 1 + 2 * (i % cols),
  y = (i) => 1 + 2 * Math.floor(i / cols)
const idx = (x, y) => Math.floor(x * 2) + Math.floor(y * 2) * W * 2
const sq = (x, y) => x * x + y * y
// What the cells of a rock face are marked with, in place of a building.
const ROCK = 60000
export const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
let cache
export function terrain(buildings, trees = []) {
  const key = JSON.stringify([buildings, trees])
  if (cache?.key === key) return cache
  const walls = new Uint16Array(4 * W * H),
    blocked = new Uint8Array(walls.length),
    // The building in or right beside each cell.
    house = new Uint16Array(walls.length),
    // Fences: 1 stops everybody, and 2 is a gate, which only stops zombies.
    barred = new Uint8Array(walls.length)
  for (let j = 0; j < H * 2; j++) {
    const py = (j + 0.5) / 2
    for (let i = 0; i < W * 2; i++) {
      const px = (i + 0.5) / 2
      if (wet(px, py)) blocked[i + j * W * 2] = 1
    }
  }
  function box(b) {
    const c = Math.cos(b.angle),
      s = Math.sin(b.angle),
      r = Math.hypot(b.w, b.h) / 2 + 1
    for (let j = Math.floor((b.y - r) * 2); j <= (b.y + r) * 2; j++)
      for (let i = Math.floor((b.x - r) * 2); i <= (b.x + r) * 2; i++) {
        const dx = (i + 0.5) / 2 - b.x,
          dy = (j + 0.5) / 2 - b.y
        const u = Math.abs(dx * c + dy * s) - b.w * 0.5,
          v = Math.abs(-dx * s + dy * c) - b.h * 0.5
        if (u < 0.38 && v < 0.38) {
          blocked[i + W * 2 * j] = 1
          if (b.id !== ROCK) house[i + W * 2 * j] = b.id + 1
        }
        if (u <= 0 && v <= 0 && !b.low) walls[i + W * 2 * j] = b.id + 1
      }
  }
  buildings.forEach((b) => b.absent || box(b))
  for (const [x, y, w, h, angle, tall] of solids) box({ id: ROCK, x, y, w, h, angle, low: !tall })
  box({ id: 0, x: 74, y: 51, w: 4.4, h: 5, angle: 0 })
  for (const [a, b] of trees)
    for (let j = -2; j <= 2; j++)
      for (let i = -2; i <= 2; i++) {
        const u = Math.floor(a * 2) + i,
          v = Math.floor(b * 2) + j
        if (sq((u + 0.5) / 2 - a, (v + 0.5) / 2 - b) < 0.68 ** 2) blocked[u + W * 2 * v] = 1
      }
  // Which building a place is inside, or -1. Asked for everybody on every tick.
  function within(x, y) {
    const id = house[idx(x, y)] - 1
    if (id < 0) return -1
    const b = buildings[id],
      c = Math.cos(b.angle),
      s = Math.sin(b.angle),
      dx = x - b.x,
      dy = y - b.y
    return Math.abs(dx * c + dy * s) < b.w / 2 && Math.abs(dy * c - dx * s) < b.h / 2 ? id : -1
  }
  function sight(ax, ay, bx, by, ignore = -1) {
    const n = Math.ceil(2.5 * Math.max(Math.abs(bx - ax), Math.abs(by - ay)))
    const dx = (bx - ax) / n,
      dy = (by - ay) / n
    for (let i = 1; i < n; i++) {
      const k = walls[idx(ax + i * dx, ay + i * dy)]
      if (k && k !== ignore + 1) return false
    }
    return true
  }
  // Zombies cannot open gates.
  const shut = (ax, ay, bx, by, exit) => clear(ax, ay, bx, by, exit, 0)
  function clear(ax, ay, bx, by, exit = false, gate = 2) {
    const n = Math.max(1, Math.ceil(4 * Math.max(Math.abs(bx - ax), Math.abs(by - ay))))
    const dx = (bx - ax) / n,
      dy = (by - ay) / n
    for (let i = 0; i <= n; i++) {
      const k = idx(ax + dx * i, ay + dy * i)
      if (!blocked[k] && (!barred[k] || barred[k] === gate)) exit = false
      else if (!exit) return false
    }
    return !exit
  }
  const road = new Uint8Array(N),
    valid = new Uint8Array(N),
    links = Array.from({ length: N }, () => [])
  const points = Array.from({ length: N }, (_, i) => [x(i), y(i)])
  for (let i = 0; i < N; i++) {
    const [a, b] = points[i]
    if (blocked[idx(a, b)]) continue
    valid[i] = 1
    for (const [u, v] of edges) {
      const [ax, ay] = nodes[u],
        dx = nodes[v][0] - ax,
        dy = nodes[v][1] - ay
      const t = Math.min(1, Math.max(0, ((a - ax) * dx + (b - ay) * dy) / sq(dx, dy)))
      if (sq(a - ax - t * dx, b - ay - t * dy) < 4) {
        road[i] = 1
        break
      }
    }
    for (const k of [i - 1, i - cols - 1, i - cols, i - cols + 1]) {
      if (!valid[k] || Math.abs(x(k) - a) > 2 || !clear(a, b, x(k), y(k))) continue
      links[i].push(k)
      links[k].push(i)
    }
  }
  // Put the fences up. Only the few links that cross one are looked at again.
  let base = null,
    front = null,
    every = null,
    cut = []
  const middle = (g) => [g.x, g.y]
  function strip(a, b, ways) {
    const len = distance(a, b)
    for (let n = 0; n <= len * 5; n++) {
      const t = n / (len * 5),
        p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
        way = ways.some((g) => distance(p, middle(g)) < g.wide / 2)
      // Two cells thick, or somebody could slip through on the slant.
      for (const [u, v] of [
        [0, 0],
        [0.5, 0],
        [0, 0.5],
      ]) {
        const k = idx(p[0] + u, p[1] + v)
        barred[k] = way ? 2 : barred[k] || 1
      }
    }
  }
  const mark = (yard) =>
    yard.line.forEach((a, i) =>
      strip(
        a,
        yard.line[(i + 1) % yard.line.length],
        yard.gates.filter((g) => g.side === i),
      ),
    )
  function relink() {
    for (const k of cut) links[k] = [...base[k]]
    const close = new Set()
    for (let k = 0; k < barred.length; k++) {
      if (!barred[k]) continue
      const u = Math.floor((k % (W * 2)) / 4),
        v = Math.floor(k / (W * 2) / 4)
      for (let j = Math.max(0, v - 1); j <= Math.min(rows - 1, v + 1); j++)
        for (let i = Math.max(0, u - 1); i <= Math.min(cols - 1, u + 1); i++) close.add(i + j * cols)
    }
    cut = [...close]
    for (const k of cut) links[k] = links[k].filter((n) => clear(x(k), y(k), x(n), y(n)))
    for (const k of cut)
      for (const n of base[k]) if (!links[k].includes(n)) links[n] = links[n].filter((m) => m !== k)
    cut = [...new Set(cut.flatMap((k) => [k, ...base[k]]))]
  }
  function flood(from) {
    const seen = new Set([from])
    for (const k of seen) for (const n of links[k]) seen.add(n)
    return seen
  }
  // `more` turns a place on a fence into a gate. One is added wherever trees or
  // houses would otherwise leave part of a yard with no way out. `runs` are the
  // walls in the open field, which stand whether or not they join up.
  function fence(yards, more, runs = []) {
    base ??= links.map((l) => [...l])
    every ??= doors.map((v) => [...v])
    front ??= every.flat().map((p) => nearest(p))
    for (let tries = 0; ; tries++) {
      barred.fill(0)
      for (const v of yards) if (!v.field) mark(v)
      // Gates last, so that the end of the next wall never blocks one.
      for (const { line, gate } of [...runs].sort((a, b) => a.gate - b.gate))
        strip(
          ...line,
          gate ? [{ x: (line[0][0] + line[1][0]) / 2, y: (line[0][1] + line[1][1]) / 2, wide: GAP }] : [],
        )
      relink()
      if ((!yards.length && !runs.length) || tries > 24) {
        open = null
        every.forEach((v, i) => (doors[i] = [...v]))
        return
      }
      open = null
      const start = nearest(
          nodes.find((p) => yards.every((v) => !v.gates.some((g) => distance(p, middle(g)) < 6))) || nodes[0],
        ),
        out = flood(start),
        // Nobody may be left with a door they cannot get to.
        steps = new Set(every.flat().map((p) => nearest(p)))
      let found = null
      for (const k of cut) {
        if (!out.has(k) || found) continue
        for (const n of base[k]) {
          if (out.has(n)) continue
          const pocket = flood(n)
          if (pocket.size < 3 && ![...pocket].some((q) => steps.has(q))) continue
          found = [points[k], points[n]]
          break
        }
      }
      if (found && more(...found)) continue
      open = out
      const lost = every.flat().find((p, i) => front[i] >= 0 && nearest(p) < 0 && more(p, points[front[i]]))
      if (lost) continue
      // A back door shut in between a fence and a tree is not used.
      every.forEach((v, i) => {
        const some = v.filter((p) => nearest(p) >= 0)
        doors[i] = some.length ? some : v
      })
      return
    }
  }
  // The places that can be walked to from the road, once there are fences.
  let open = null
  function nearest(p) {
    const [a, b] = p,
      ix = Math.floor(a / 2),
      iy = Math.floor(b / 2)
    let winner = -1,
      best = Infinity
    for (let r = 1; r <= 8 && winner < 0; r++)
      for (let j = Math.max(iy - r, 0); j <= Math.min(iy + r, rows - 1); j++)
        for (let i = Math.max(ix - r, 0); i <= Math.min(ix + r, cols - 1); i++) {
          const k = i + j * cols,
            d = sq(x(k) - a, y(k) - b)
          if (!links[k].length || (open && !open.has(k)) || d >= best || !clear(a, b, x(k), y(k), true))
            continue
          winner = k
          best = d
        }
    return winner
  }
  const entrances = (b) => {
    if (b.absent) return []
    const s = Math.sin(b.angle),
      c = Math.cos(b.angle)
    const options = [-1, 1].map((sign) => [b.x - sign * s * (b.h / 2 + 1), b.y + sign * c * (b.h / 2 + 1)])
    const ok = options.filter((p) => !blocked[idx(...p)])
    return ok.length ? ok : [points[nearest([b.x, b.y])]]
  }
  const doors = buildings.map(entrances)
  // A cabin has gone up in the open field. Call `fence` again afterwards, which
  // works out everything that depends on the ways round it.
  function build(b) {
    // The next game starts with nothing there.
    cache = null
    barred.fill(0)
    open = null
    base ??= links.map((l) => [...l])
    every ??= doors.map((v) => [...v])
    for (const k of cut) links[k] = [...base[k]]
    cut = []
    box(b)
    const far = Math.hypot(b.w, b.h) / 2 + 5,
      from = (v) => Math.max(0, Math.floor((v - far) / 2)),
      to = (v, most) => Math.min(most - 1, Math.ceil((v + far) / 2))
    for (let j = from(b.y); j <= to(b.y, rows); j++)
      for (let i = from(b.x); i <= to(b.x, cols); i++) {
        const k = i + j * cols
        for (const n of [...base[k]]) {
          if (clear(x(k), y(k), x(n), y(n))) continue
          base[k] = base[k].filter((m) => m !== n)
          base[n] = base[n].filter((m) => m !== k)
          links[n] = [...base[n]]
        }
        links[k] = [...base[k]]
      }
    every[b.id] = entrances(b)
    doors[b.id] = [...every[b.id]]
    front = null
  }
  // Reuse the priority queue and sparse scratch arrays across survivors.
  const cost = new Float64Array(N),
    parent = new Int32Array(N),
    risk = new Float32Array(N)
  const heap = [],
    scores = []
  function push(k, f) {
    let i = heap.length
    while (i) {
      const up = (i - 1) >> 1
      if (scores[up] <= f) break
      heap[i] = heap[up]
      scores[i] = scores[up]
      i = up
    }
    heap[i] = k
    scores[i] = f
  }
  function pop() {
    const first = heap[0],
      last = heap.pop(),
      score = scores.pop()
    if (heap.length) {
      let i = 0
      for (;;) {
        let child = 2 * i + 1
        if (child >= heap.length) break
        if (child + 1 < heap.length && scores[child + 1] < scores[child]) child++
        if (scores[child] >= score) break
        heap[i] = heap[child]
        scores[i] = scores[child]
        i = child
      }
      heap[i] = last
      scores[i] = score
    }
    return first
  }
  function danger(a, b, threats) {
    let penalty = 0
    for (const z of threats) {
      const d = sq(z.x - a, z.y - b)
      if (d > 18 * 18 || !sight(z.x, z.y, a, b)) continue
      const exposed =
        (!z.vx && !z.vy) || (a - z.x) * z.vx + (b - z.y) * z.vy >= 0.24 * Math.sqrt(d * sq(z.vx, z.vy))
      penalty += d < 25 ? 90 : d < 64 ? 28 : d < 121 ? 8 : !exposed ? (d < 196 ? 1 : 0.2) : d < 225 ? 3 : 1.2
    }
    return penalty
  }
  // For cover, search locally for somewhere that breaks sight. Otherwise
  // route to a physical goal, pricing exposure as well as travel distance.
  function plan(start, goal, threats, motor = false) {
    const from = nearest(start),
      to = goal ? nearest(goal) : -1
    if (from < 0 || (goal && to < 0)) return []
    if (goal && !threats.length && distance(start, goal) < 5 && clear(...start, ...goal)) return [goal]
    heap.length = scores.length = 0
    cost.fill(Infinity)
    risk.fill(-1)
    cost[from] = 0
    parent[from] = -1
    const weight = (k) => (risk[k] < 0 ? (risk[k] = danger(x(k), y(k), threats)) : risk[k])
    let end = -1,
      best = Infinity
    push(from, 0)
    while (heap.length) {
      const k = pop()
      if (cost[k] < 0) continue
      if (k === to) {
        end = k
        break
      }
      const a = x(k),
        b = y(k),
        g = cost[k]
      if (!goal) {
        const r2 = sq(a - start[0], b - start[1])
        if (r2 > 25 * 25) continue
        let nearest = 26
        for (const z of threats) nearest = Math.min(nearest, Math.sqrt(sq(a - z.x, b - z.y)))
        const score = weight(k) * 16 + g * 0.18 - 2.3 * nearest + (r2 < 49 ? 37 : 0)
        if (score < best) {
          best = score
          end = k
        }
        if (nearest > 14 && weight(k) === 0) break
      }
      cost[k] = -1
      for (const n of links[k]) {
        if (cost[n] < 0) continue
        const length = x(n) === a || y(n) === b ? 2 : Math.SQRT2 * 2
        const f = g + length * ((road[n] ? 1 : motor ? 3.6 : 1.32) + weight(n))
        if (cost[n] <= f) continue
        cost[n] = f
        parent[n] = k
        push(n, f + (goal ? Math.sqrt(sq(x(n) - x(to), y(n) - y(to))) : 0))
      }
    }
    if (end < 0) return []
    const path = []
    for (let k = end; k >= 0; k = parent[k]) path.push(points[k])
    path.reverse()
    if (goal) path.push(goal)
    // Remove redundant bends, but never straighten a deliberate detour.
    let p = start
    const out = []
    for (let i = 0; i < path.length; i++) {
      let top = i
      for (let j = Math.min(i + 4, path.length - 1); j > i; j--) {
        const b = path[j]
        if (!clear(...p, ...b)) continue
        if (
          threats.length &&
          danger((p[0] + b[0]) / 2, (p[1] + b[1]) / 2, threats) > danger(...path[i], threats)
        )
          continue
        top = j
        break
      }
      p = path[top]
      i = top
      if (distance(p, out.at(-1) || start) > 0.04) out.push(p)
    }
    return out
  }
  return (cache = {
    key,
    doors,
    plan,
    clear,
    shut,
    fence,
    build,
    sight,
    within,
    danger,
    blocked,
    idx,
    points,
    nearest,
    links,
  })
}
