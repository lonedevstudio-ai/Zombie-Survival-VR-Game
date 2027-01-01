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
const X = Float64Array.from({ length: N }, (_, i) => x(i)),
  Y = Float64Array.from({ length: N }, (_, i) => y(i))
// The eight ways on from a square, in the order they are tried. Each square keeps
// one bit for every way that is open.
const WAYS = [-1, -cols - 1, -cols, -cols + 1, 1, cols - 1, cols, cols + 1],
  LONG = WAYS.map((_, d) => (d % 2 ? 2 * Math.SQRT2 : 2)),
  BACK = WAYS.map((w) => WAYS.indexOf(-w))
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
    if (!(id >= 0)) return -1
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
    // For people, and for zombies, who cannot open a gate.
    links = new Uint8Array(N),
    sealed = new Uint8Array(N)
  const points = Array.from({ length: N }, (_, i) => [X[i], Y[i]])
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
    for (let d = 0; d < 4; d++) {
      const k = i + WAYS[d]
      if (!valid[k] || Math.abs(X[k] - a) > 2 || !clear(a, b, X[k], Y[k])) continue
      links[i] |= 1 << d
      links[k] |= 1 << BACK[d]
    }
  }
  sealed.set(links)
  // As it is with no fences up, but with every cabin that has been built.
  const base = links.slice()
  // Put the fences up. Only the few links that cross one are looked at again.
  let front = null,
    every = null,
    cut = []
  const bars = []
  const middle = (g) => [g.x, g.y]
  function strip(a, b, ways) {
    const len = distance(a, b)
    for (let n = 0; n <= len * 5; n++) {
      const t = n / (len * 5),
        p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
      // Two cells thick, or somebody could slip through on the slant. A gate is as
      // wide as it looks, and no wider, or people would clip the end of the fence.
      for (const [u, v] of [
        [0, 0],
        [0.5, 0],
        [0, 0.5],
      ]) {
        const at = [p[0] + u, p[1] + v],
          k = idx(...at),
          way = ways.some((g) => distance(at, middle(g)) < g.wide / 2)
        if (!barred[k]) bars.push(k)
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
  function unbar() {
    for (const k of bars) barred[k] = 0
    bars.length = 0
    for (const k of cut) links[k] = sealed[k] = base[k]
    cut = []
  }
  function relink() {
    const close = new Set()
    for (const k of bars.sort((a, b) => a - b)) {
      const u = Math.floor((k % (W * 2)) / 4),
        v = Math.floor(k / (W * 2) / 4)
      for (let j = Math.max(0, v - 1); j <= Math.min(rows - 1, v + 1); j++)
        for (let i = Math.max(0, u - 1); i <= Math.min(cols - 1, u + 1); i++) close.add(i + j * cols)
    }
    cut = [...close]
    const all = new Set()
    for (const k of cut) {
      all.add(k)
      for (let d = 0; d < 8; d++) {
        if (!(base[k] & (1 << d))) continue
        const n = k + WAYS[d]
        all.add(n)
        if (!clear(X[k], Y[k], X[n], Y[n])) {
          links[k] &= ~(1 << d)
          links[n] &= ~(1 << BACK[d])
        }
        if (!shut(X[k], Y[k], X[n], Y[n])) {
          sealed[k] &= ~(1 << d)
          sealed[n] &= ~(1 << BACK[d])
        }
      }
    }
    cut = [...all]
  }
  // Everywhere that can be walked to from one square, as marks and as a list.
  function flood(from, seen = new Uint8Array(N)) {
    const list = [from]
    seen[from] = 1
    for (const k of list)
      for (let d = 0; d < 8; d++) {
        const n = k + WAYS[d]
        if (!(links[k] & (1 << d)) || seen[n]) continue
        seen[n] = 1
        list.push(n)
      }
    return { seen, list }
  }
  // `more` turns a place on a fence into a gate. One is added wherever trees or
  // houses would otherwise leave part of a yard with no way out. `runs` are the
  // walls in the open field, which stand whether or not they join up.
  function fence(yards, more, runs = []) {
    every ??= doors.map((v) => [...v])
    front ??= every.flat().map((p) => nearest(p))
    for (let tries = 0; ; tries++) {
      unbar()
      for (const v of yards) if (!v.field) mark(v)
      // Gates last, so that the end of the next wall never blocks one.
      for (const { line, gate } of [...runs].sort((a, b) => a.gate - b.gate))
        strip(
          ...line,
          gate ? [{ x: (line[0][0] + line[1][0]) / 2, y: (line[0][1] + line[1][1]) / 2, wide: GAP }] : [],
        )
      relink()
      open = null
      if ((!yards.length && !runs.length) || tries > 24) {
        every.forEach((v, i) => (doors[i] = [...v]))
        return
      }
      const start = nearest(
          nodes.find((p) => yards.every((v) => !v.gates.some((g) => distance(p, middle(g)) < 6))) || nodes[0],
        ),
        out = flood(start).seen,
        // Nobody may be left with a door they cannot get to.
        steps = new Set(every.flat().map((p) => nearest(p))),
        looked = new Uint8Array(N)
      let found = null
      for (const k of cut) {
        if (!out[k] || found) continue
        for (let d = 0; d < 8; d++) {
          const n = k + WAYS[d]
          if (!(base[k] & (1 << d)) || out[n] || looked[n]) continue
          const pocket = flood(n, looked).list
          if (pocket.length < 3 && !pocket.some((q) => steps.has(q))) continue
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
  // The places that can be walked to from the road.
  let open = null
  const reached = (p) => nearest(p) >= 0 && !!(open ??= flood(nearest(nodes[0])).seen)[nearest(p)]
  function nearest(p) {
    const [a, b] = p,
      ix = Math.floor(a / 2),
      iy = Math.floor(b / 2)
    let winner = -1,
      best = Infinity
    for (let r = 1; r <= 8 && winner < 0; r++)
      for (let j = Math.max(iy - r, 0); j <= Math.min(iy + r, rows - 1); j++)
        for (let i = Math.max(ix - r, 0); i <= Math.min(ix + r, cols - 1); i++) {
          const k = i + j * cols
          if (!links[k] || (open && !open[k])) continue
          const d = sq(X[k] - a, Y[k] - b)
          if (d >= best || !clear(a, b, X[k], Y[k], true)) continue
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
    every ??= doors.map((v) => [...v])
    unbar()
    open = null
    box(b)
    const far = Math.hypot(b.w, b.h) / 2 + 5,
      from = (v) => Math.max(0, Math.floor((v - far) / 2)),
      to = (v, most) => Math.min(most - 1, Math.ceil((v + far) / 2))
    for (let j = from(b.y); j <= to(b.y, rows); j++)
      for (let i = from(b.x); i <= to(b.x, cols); i++) {
        const k = i + j * cols
        for (let d = 0; d < 8; d++) {
          const n = k + WAYS[d]
          if (!(base[k] & (1 << d)) || clear(X[k], Y[k], X[n], Y[n])) continue
          base[k] &= ~(1 << d)
          base[n] &= ~(1 << BACK[d])
          links[n] = sealed[n] = base[n]
        }
        links[k] = sealed[k] = base[k]
      }
    every[b.id] = entrances(b)
    doors[b.id] = [...every[b.id]]
    front = null
  }
  // Reuse the priority queue and scratch arrays across survivors.
  const cost = new Float64Array(N),
    parent = new Int32Array(N),
    risk = new Float64Array(N),
    heap = new Int32Array(8 * N),
    scores = new Float64Array(8 * N)
  let size = 0
  function push(k, f) {
    let i = size++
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
      last = heap[--size],
      score = scores[size]
    let i = 0
    for (;;) {
      let child = 2 * i + 1
      if (child >= size) break
      if (child + 1 < size && scores[child + 1] < scores[child]) child++
      if (scores[child] >= score) break
      heap[i] = heap[child]
      scores[i] = scores[child]
      i = child
    }
    heap[i] = last
    scores[i] = score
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
  function plan(start, goal, threats, motor = false, ways = links, most = N) {
    const from = nearest(start),
      to = goal ? nearest(goal) : -1
    if (from < 0 || (goal && to < 0)) return []
    const free = ways === links ? clear : shut
    if (goal && !threats.length && distance(start, goal) < 5 && free(...start, ...goal)) return [goal]
    size = 0
    cost.fill(Infinity)
    risk.fill(threats.length ? -1 : 0)
    cost[from] = 0
    parent[from] = -1
    // Nothing further off than this from all of them needs to be asked about.
    let left = Infinity,
      above = Infinity,
      right = -Infinity,
      below = -Infinity
    for (const z of threats) {
      left = Math.min(left, z.x - 18)
      right = Math.max(right, z.x + 18)
      above = Math.min(above, z.y - 18)
      below = Math.max(below, z.y + 18)
    }
    const weight = (k) => {
      if (risk[k] >= 0) return risk[k]
      const a = X[k],
        b = Y[k]
      return (risk[k] = a < left || a > right || b < above || b > below ? 0 : danger(a, b, threats))
    }
    const tx = goal ? X[to] : 0,
      ty = goal ? Y[to] : 0,
      rough = motor ? 3.6 : 1.32
    let end = -1,
      best = Infinity
    push(from, 0)
    for (let looked = 0; size && looked < most;) {
      const k = pop()
      if (cost[k] < 0) continue
      if (k === to) {
        end = k
        break
      }
      const g = cost[k]
      if (!goal) {
        const a = X[k],
          b = Y[k],
          r2 = sq(a - start[0], b - start[1])
        if (r2 > 25 * 25) continue
        let close = 26
        for (const z of threats) close = Math.min(close, Math.sqrt(sq(a - z.x, b - z.y)))
        const score = weight(k) * 16 + g * 0.18 - 2.3 * close + (r2 < 49 ? 37 : 0)
        if (score < best) {
          best = score
          end = k
        }
        if (close > 14 && weight(k) === 0) break
      }
      cost[k] = -1
      looked++
      const open = ways[k]
      for (let d = 0; d < 8; d++) {
        if (!(open & (1 << d))) continue
        const n = k + WAYS[d]
        if (cost[n] < 0) continue
        const f = g + LONG[d] * ((road[n] ? 1 : rough) + weight(n))
        if (cost[n] <= f) continue
        cost[n] = f
        parent[n] = k
        push(n, goal ? f + Math.sqrt(sq(X[n] - tx, Y[n] - ty)) : f)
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
        if (!free(p[0], p[1], b[0], b[1])) continue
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
    return rounded(start, out, free)
  }
  // Cut the corners off, where there is room to, so that nobody turns on the spot.
  function rounded(start, steps, free) {
    const out = []
    let from = start
    steps.forEach((p, i) => {
      const to = steps[i + 1],
        a = distance(from, p),
        b = to ? distance(p, to) : 0
      if (to && a > 1 && b > 1) {
        const u = [(p[0] - from[0]) / a, (p[1] - from[1]) / a],
          v = [(to[0] - p[0]) / b, (to[1] - p[1]) / b],
          r = Math.min(1.2, a / 2, b / 2),
          p0 = [p[0] - u[0] * r, p[1] - u[1] * r],
          p1 = [p[0] + v[0] * r, p[1] + v[1] * r]
        const ok =
          u[0] * v[0] + u[1] * v[1] < 0.94 && free(...from, ...p0) && free(...p0, ...p1) && free(...p1, ...to)
        out.push(...(ok ? [p0, p1] : [p]))
      } else out.push(p)
      from = out.at(-1)
    })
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
    nearest,
    reached,
    // The same, for those who cannot open a gate and soon give up looking.
    prowl: (start, goal) => plan(start, goal, [], false, sealed, 1500),
  })
}
