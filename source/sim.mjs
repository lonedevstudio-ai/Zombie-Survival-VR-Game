import { nodes, edges, exits, distance, CHURCH, SURVIVORS, N, ZOMBIES, W, H, randomSeed } from './layout.mjs'
import { stepMotion, FIELDS as F, DT } from './motion.mjs'
const L = nodes.length,
  TOLL = 300,
  // How far off a base draws the ones that are wandering, in metres.
  CALL = 110,
  // How much room people are drawn with, the furthest that may put them from where
  // they are, and how far to the left of their way they walk, in metres.
  ROOM = 1.15,
  APART = 1.5,
  LANE = 0.45,
  // How much of the way to where they are they are drawn going each tick.
  EASE = 0.5,
  // And the most that is on top of their own step, in metres.
  CATCH = 0.1,
  // How long a zombie goes on looking for somebody it has lost, in ticks, and how
  // many of them may look for a way round something in one tick.
  SEARCH = 170,
  ROUTES = 8,
  // Squares two metres across, for finding who is close by.
  COLS = W / 2
export const paths = nodes.map((_, i) =>
  Float64Array.from(nodes, (_, j) => (i === j ? 0 : exits[i].includes(j) ? distance(i, j) : Infinity)),
)
for (let k = 0; k < L; k++)
  for (let i = 0; i < L; i++)
    for (let j = 0; j < L; j++) {
      paths[i][j] = Math.min(paths[i][j], paths[i][k] + paths[k][j])
    }
// The most anybody turns in a tenth of a second, and the same angle within half a
// turn either way. Kept just short of it, because whole turns mean something.
const QUICK = 0.85,
  wrap = (a) => Math.max(-3.14, Math.min(3.14, Math.atan2(Math.sin(a), Math.cos(a)))),
  tidy = (n) => Math.round(n * 1000) / 1000
// The angle of a direction on the map, turning from east towards north.
export const bearing = (x, y) => Math.round(Math.atan2(-y, x) * 100) / 100
// What a zombie is about. People are 0, or 1 when they are running from something.
const ROAM = 2,
  HUNT = 3,
  SOUND = 4
// A zombie runs only while it can see someone. Unseen, it shambles.
export const SHAMBLE = 0.93,
  RUN = 2.85
// Positions for both sensing and motion are in map space, never headset space.
export class VillageSim {
  constructor(seed = 392, people = SURVIVORS) {
    this.people = people
    this.zombieSpeed = 1
    this.see = 21
    // How well sound carries. Rain drowns some of it out.
    this.carry = 1
    this.rand = randomSeed(seed)
    this.tick = 0
    this.noiseUntil = 0
    this.lure = CHURCH
    // Roads that run into a fence. Zombies go round when they can.
    this.paths = paths
    this.bars = new Map()
    // Streets beside occupied bases, and how often a wandering zombie picks one.
    this.beacons = []
    // Blows, shots, bites and deaths since the last picture. Six to each: kind, x,
    // y, which way, who, and how far.
    this.events = []
    // How far aside of where they are each survivor is drawn, while it is worked out.
    this.aside = new Float64Array(SURVIVORS * 2)
    // What a survivor is busy with, for the picture. See ACTS in crowd.mjs.
    this.doing = null
    this.pull = 0
    this.normal = () => Math.sqrt(-2 * Math.log(1 - this.rand())) * Math.cos(2 * Math.PI * this.rand())
    this.data = new Float64Array(F * N)
    // 2 m buckets for local avoidance. One link per agent, no all-pairs zombie scan.
    this.head = new Int16Array(COLS * (H / 2) + 2 * COLS)
    this.next = new Int16Array(N)
    this.neighbors = new Uint16Array(N)
    this.px = new Float64Array(SURVIVORS)
    this.py = new Float64Array(SURVIVORS)
    this.who = new Int32Array(SURVIVORS)
    this.separation = new Float32Array(N * 2)
    this.agents = Array.from({ length: N }, (_, i) => {
      const [a, b] = edges[(i * 13 + 4) % edges.length]
      const f = 0.18 + 0.64 * this.rand(),
        j = i * F
      this.data[j] = nodes[a][0] * (1 - f) + nodes[b][0] * f
      this.data[j + 1] = nodes[a][1] * (1 - f) + nodes[b][1] * f
      this.data[j + 2] = (nodes[b][0] - nodes[a][0]) / distance(a, b)
      this.data[j + 3] = (nodes[b][1] - nodes[a][1]) / distance(a, b)
      return {
        a,
        b,
        goal: -1,
        threat: -1,
        until: 0,
        mode: i < this.people ? 0 : 2,
        speed: 1,
        progress: f,
        disperse: 0,
      }
    })
    this.resize(ZOMBIES)
  }
  // A racket close by turns heads. Whoever can already see someone ignores it.
  noise(x, y, radius, ticks) {
    radius *= this.carry
    const d = this.data
    let node = -1
    for (let z = this.people; z < this.count; z++) {
      const a = this.agents[z]
      if (a.dead || a.riseUntil || Math.hypot(d[z * F] - x, d[z * F + 1] - y) > radius) continue
      if (node < 0)
        node = nodes.reduce(
          (k, q, i) =>
            Math.hypot(q[0] - x, q[1] - y) < Math.hypot(nodes[k][0] - x, nodes[k][1] - y) ? i : k,
          0,
        )
      a.heard = node
      a.hearUntil = this.tick + ticks
      a.seek = [tidy(x), tidy(y)]
      a.lost = a.hearUntil + 60
    }
  }
  resize(count) {
    this.count = this.people + Math.max(1, Math.min(ZOMBIES, count | 0))
    this.active = this.data.subarray(0, this.count * F)
    this.horde = this.data.subarray(this.people * F, this.count * F)
  }
  bell(node = CHURCH) {
    this.lure = node
    this.noiseUntil = this.tick + 180
  }
  // `crossings` lists [road, how far along it] for every fence over a road.
  block(crossings) {
    this.bars = new Map()
    for (const [k, t] of crossings) {
      const [a, b] = edges[k]
      for (const [key, at] of [
        [a * L + b, t],
        [b * L + a, 1 - t],
      ])
        this.bars.set(key, [...(this.bars.get(key) || []), at])
    }
    const far = (i, j) => distance(i, j) + (this.bars.has(i * L + j) ? TOLL : 0)
    this.paths = nodes.map((_, i) =>
      Float64Array.from(nodes, (_, j) => (i === j ? 0 : exits[i].includes(j) ? far(i, j) : Infinity)),
    )
    for (let k = 0; k < L; k++)
      for (const row of this.paths)
        for (let j = 0; j < L; j++) row[j] = Math.min(row[j], row[k] + this.paths[k][j])
  }
  // Is there a fence between here and the end of this road they are facing?
  toll(a, b, t) {
    return this.bars.get(a * L + b)?.some((at) => at > t) ? TOLL : 0
  }
  // Where to shamble off to next, from this street corner. Some head for a base,
  // but only if there is one close enough to have heard of.
  wander(from) {
    const near = this.beacons
    if (near.length && this.rand() < this.pull) {
      const k = near[Math.floor(this.rand() * near.length)]
      if (distance(from, k) < CALL) return k
    }
    return Math.floor(this.rand() * L)
  }
  // Every zombie makes up its mind before any of them moves, so none gains by its
  // place in the list. People are moved by behaviour.mjs.
  plan() {
    const d = this.data,
      all = this.agents,
      now = this.tick,
      { px, py, who } = this
    this.asked = 0
    // Whoever is out in the open, for them to look for.
    let open = 0
    for (let t = 0; t < this.people; t++) {
      if (all[t].safe) continue
      px[open] = d[t * F]
      py[open] = d[t * F + 1]
      who[open++] = t
    }
    for (let i = this.people; i < this.count; i++) {
      const h = all[i],
        j = i * F
      if (h.busy) {
        d.fill(0, j + 5, j + 9)
        continue
      }
      let best = this.see * this.see,
        near = -1
      const u = d[j + 2],
        v = d[j + 3]
      for (let n = 0; n < open; n++) {
        const x = px[n] - d[j],
          y = py[n] - d[j + 1],
          r = x * x + y * y
        if (r >= best) continue
        // Close by, they are noticed from any side. Further off only from ahead,
        // unless it is chasing them already. Neither works through solid walls.
        if (r > 36 && this.sight && !(h.mode === HUNT && h.threat === who[n]))
          if (x * u + y * v < 0.24 * Math.sqrt(r * (u * u + v * v))) continue
        if (this.sight && !this.sight(d[j], d[j + 1], px[n], py[n])) continue
        near = who[n]
        best = r
      }
      const old = h.mode
      // Reeling from a blow, or beating on a wall with nobody in sight.
      if (h.stun > now || (h.hold > now && near < 0)) {
        this.hold(j)
        continue
      }
      if (near >= 0) {
        const target = all[near]
        h.threat = near
        h.last = target.progress < 0.5 ? target.a : target.b
        h.seek = [tidy(d[near * F]), tidy(d[near * F + 1])]
        h.lost = now + SEARCH
      } else if (h.seek && !(h.lost > now)) h.seek = null
      // Somewhere to make for that is not on a street.
      let spot = null
      if (h.disperse > now) {
        h.mode = ROAM
        h.speed = 1.45
        if (h.goal === h.a) h.goal = this.wander(h.a)
      } else if (this.noiseUntil > now && (near < 0 || best > 36)) {
        h.mode = SOUND
        h.goal = this.lure
        h.speed = 2.6
      } else if (near >= 0) {
        h.mode = HUNT
        h.goal = h.last
        h.speed = RUN
      } else if (h.hearUntil > now) {
        h.mode = SOUND
        h.goal = h.heard
        h.speed = 2.2
        spot = h.seek
      } else {
        h.mode = ROAM
        h.speed = SHAMBLE
        // Having lost somebody, it shambles on to where it saw or heard them last.
        spot = h.seek || h.siege
        if (old === HUNT && h.last >= 0) h.goal = h.last
        else if (old !== h.mode || h.goal < 0 || h.goal === h.a) h.goal = this.wander(h.a)
      }
      h.speed *= this.zombieSpeed * (h.baseSpeed || 1)
      if (this.ground && this.offRoad(i, h, h.mode === HUNT ? near : -1, spot)) continue
      // Reverse mid-street if a threat or goal moves behind us.
      if (now % 4 === 0 || old !== h.mode) {
        const length = distance(h.a, h.b)
        let viaA = this.paths[h.a][h.goal] + h.progress * length + this.toll(h.b, h.a, 1 - h.progress)
        let viaB = this.paths[h.b][h.goal] + (1 - h.progress) * length + this.toll(h.a, h.b, h.progress)
        if (near >= 0 && h.mode === HUNT) {
          const ax = nodes[h.a],
            bx = nodes[h.b],
            tx = d[near * F],
            ty = d[near * F + 1]
          const along = ((tx - d[j]) * (bx[0] - ax[0]) + (ty - d[j + 1]) * (bx[1] - ax[1])) / length
          if (Math.abs(along) > 1.2 && Math.abs(along) > Math.sqrt(best) * 0.55) {
            viaA = along
            viaB = -along
          }
        }
        if (viaA + 1 < viaB) {
          const a = h.a
          h.a = h.b
          h.b = a
          h.progress = 1 - h.progress
        }
      }
      const dest = nodes[h.b],
        dx = dest[0] - d[j],
        dy = dest[1] - d[j + 1],
        s = h.speed / Math.max(0.05, Math.sqrt(dx * dx + dy * dy))
      d[j + 5] = dx * s
      d[j + 6] = dy * s
      d[j + 7] = h.speed
      d[j + 8] = 2.5
    }
    return this.active
  }
  // Leave the street to run straight at a visible survivor, then walk back to
  // the nearest street once they are out of sight. Returns false on the road.
  // `spot` is somewhere to go instead: a stretch of fence it has set its mind on,
  // or the place where it last saw or heard somebody.
  offRoad(i, h, target, spot) {
    const d = this.data,
      j = i * F,
      map = this.ground,
      now = this.tick,
      p = [d[j], d[j + 1]]
    let to,
      n = 0
    if (target >= 0 || spot) {
      let q = target >= 0 ? [d[target * F], d[target * F + 1]] : spot
      n = Math.hypot(q[0] - p[0], q[1] - p[1])
      if (spot && spot === h.seek && n < 1) return this.search(i, h, p)
      // Whoever is behind a fence can only be got at through the fence.
      const wall = map.fence(h, i, p, q)
      if (wall) {
        q = wall
        target = -1
        n = Math.hypot(q[0] - p[0], q[1] - p[1])
      }
      if (map.clear(p[0], p[1], q[0], q[1], true)) {
        h.trail = null
        to = target >= 0 ? this.flank(i, p, q, n) : q
      } else {
        // Something is in the way, such as a tree, a wall or the river.
        if (!h.trail?.chase || now >= h.trail.until) {
          if (this.asked++ < ROUTES)
            h.trail = { chase: true, steps: map.prowl(p, q), until: now + 10 + (i % 5) }
          // There is no way to it. It does not look again on every tick.
          if (h.trail?.chase && !h.trail.steps.length) h.trail.until = now + 40
        }
        to = h.trail?.chase && h.trail.steps[0]
        if (!to) {
          h.siege = null
          return !!h.free && this.hold(j)
        }
      }
      h.free = true
      // Within arm's reach it keeps its face to them.
      if (target >= 0 && n < 1.6) h.facing = bearing(q[0] - p[0], q[1] - p[1])
    } else {
      if (!h.free) return false
      const r = map.road(p)
      if (Math.hypot(r.q[0] - p[0], r.q[1] - p[1]) < 1) {
        Object.assign(h, { a: r.a, b: r.b, progress: r.t, free: false, trail: null, stuck: 0 })
        return false
      }
      if (!h.trail || h.trail.chase || (!h.trail.steps.length && now >= h.trail.until))
        h.trail = this.asked++ < ROUTES ? { steps: map.prowl(p, r.q), until: now + 40 } : null
      to = h.trail?.steps[0] || r.q
    }
    const dx = to[0] - p[0],
      dy = to[1] - p[1],
      far = Math.hypot(dx, dy)
    if (h.trail?.steps.length && far < 0.5) h.trail.steps.shift()
    // Stop at arm's length instead of standing on the survivor. A screamer keeps
    // well back, and leaves the biting to those it calls.
    const shy = target >= 0 && h.type === 'Screamer' && n < 9 && n > 3.5
    const pace = shy
      ? 0.05
      : (target >= 0 || spot) && !h.trail
        ? Math.min(h.speed, Math.max(target >= 0 ? 0.05 : 0, (n - (target >= 0 ? 0.8 : 0.1)) / DT))
        : h.speed
    d[j + 5] = (dx / Math.max(far, 0.001)) * pace
    d[j + 6] = (dy / Math.max(far, 0.001)) * pace
    d[j + 7] = pace
    d[j + 8] = 0.8
    h.from = p
    return true
  }
  // From several sides at once, instead of all in one heap.
  flank(i, p, q, n) {
    if (n < 1.6 || n > 9) return q
    const w = (((i * 7) % 9) - 4) * 0.3,
      c = Math.cos(w),
      s = Math.sin(w),
      x = (p[0] - q[0]) / n,
      y = (p[1] - q[1]) / n,
      r = Math.min(2.2, n * 0.45),
      to = [q[0] + r * (x * c - y * s), q[1] + r * (x * s + y * c)]
    return this.ground.clear(p[0], p[1], to[0], to[1], true) ? to : q
  }
  // Nobody is there any more. It turns this way and that, tries another spot close
  // by, and in the end gives up.
  search(i, h, p) {
    h.free = true
    h.trail = null
    if (this.rand() < 0.03) {
      const a = 2 * Math.PI * this.rand(),
        r = 2.5 + 3 * this.rand(),
        q = [tidy(p[0] + r * Math.cos(a)), tidy(p[1] + r * Math.sin(a))]
      if (this.ground.clear(p[0], p[1], q[0], q[1])) h.seek = q
    }
    h.facing = wrap((h.facing || 0) + 0.12 * Math.sin((this.tick + i * 19) * 0.07))
    return this.hold(i * F)
  }
  hold(j) {
    this.data.fill(0, j + 5, j + 9)
    this.agents[j / F].from = [this.data[j], this.data[j + 1]]
    return true
  }
  // Keep a zombie that has left the road out of walls, trees and water.
  collide(j, h) {
    const d = this.data,
      p = h.from
    // Whoever has been pushed into a hedge or the river's edge may walk out of it.
    const { clear } = this.ground
    if (!p || clear(p[0], p[1], d[j], d[j + 1], true) || !clear(p[0], p[1], p[0], p[1])) {
      h.stuck = 0
      return
    }
    const n = Math.hypot(d[j + 5], d[j + 6]) || 1,
      step = Math.min(h.speed * DT, d[j + 7] * DT)
    const x = p[0] + (d[j + 5] / n) * step,
      y = p[1] + (d[j + 6] / n) * step
    h.stuck = (h.stuck || 0) + 1
    const ok = clear(p[0], p[1], x, y, true)
    d[j] = ok ? x : p[0]
    d[j + 1] = ok ? y : p[1]
    if (h.stuck % 10 === 0) h.trail = null
  }
  separate() {
    const d = this.data,
      head = this.head,
      next = this.next,
      force = this.separation,
      near = this.neighbors
    head.fill(-1)
    force.fill(0)
    near.fill(0)
    for (let i = 0; i < this.count; i++) {
      if (this.agents[i].busy) continue
      const x = d[i * F],
        y = d[i * F + 1],
        b = (x >> 1) + COLS * (y >> 1)
      for (let row = b - COLS; row <= b + COLS; row += COLS)
        for (let k = row - 1; k <= row + 1; k++) {
          for (let j = head[k]; j >= 0; j = next[j]) {
            const dx = x - d[j * F],
              dy = y - d[j * F + 1],
              r2 = dx * dx + dy * dy
            if (r2 >= 4) continue
            near[i]++
            near[j]++
            if (r2 > 1.96) continue
            const r = Math.sqrt(r2) || 0.001,
              m = (0.34 * (1.4 - r)) / r
            force[i * 2] += m * dx
            force[i * 2 + 1] += m * dy
            force[j * 2] -= m * dx
            force[j * 2 + 1] -= m * dy
          }
        }
      next[i] = head[b]
      head[b] = i
    }
    for (let i = 0; i < this.count; i++) {
      const x = force[2 * i],
        y = force[2 * i + 1],
        a = this.agents[i]
      const m = Math.min(1, 0.22 / Math.max(0.001, Math.sqrt(x * x + y * y)))
      // Nobody shoves a brute about.
      const push = a.type === 'Brute' ? m * 0.3 : m
      d[i * F] += push * x
      d[i * F + 1] += push * y
      if (
        i >= this.people &&
        near[i] >= 4 &&
        a.mode !== HUNT &&
        a.disperse <= this.tick &&
        this.rand() < 0.14
      ) {
        a.disperse = this.tick + 90 + Math.floor(this.rand() * 140)
        a.goal = Math.floor(this.rand() * L)
      }
    }
  }
  commit() {
    this.separate()
    const d = this.data
    for (let i = 0; i < this.count; i++) {
      if (this.agents[i].busy) continue
      const j = i * F,
        h = this.agents[i],
        a = nodes[h.a],
        b = nodes[h.b]
      if (h.free) {
        this.collide(j, h)
        continue
      }
      const dx = b[0] - a[0],
        dy = b[1] - a[1],
        len = Math.sqrt(dx * dx + dy * dy)
      const t = (h.progress = Math.max(
        0,
        Math.min(1, ((d[j] - a[0]) * dx + (d[j + 1] - a[1]) * dy) / (len * len)),
      ))
      const x = a[0] + t * dx,
        y = a[1] + t * dy
      const off = Math.hypot(d[j] - x, d[j + 1] - y)
      if (off > 1.05) {
        d[j] = x + ((d[j] - x) * 1.05) / off
        d[j + 1] = y + ((d[j + 1] - y) * 1.05) / off
      }
      if ((1 - t) * len < 0.19 + h.speed * DT) {
        const prev = h.a
        h.a = h.b
        let next = prev,
          score = -Infinity
        for (const n of exits[h.a]) {
          const cost = this.paths[n][h.goal],
            span = distance(h.a, n) + (this.bars.has(h.a * L + n) ? TOLL : 0)
          // Avoid instant U-turns.
          const value = -(cost + span) - (n === prev ? 3 : 0) + this.rand() * 0.5
          if (value > score) {
            next = n
            score = value
          }
        }
        h.b = next
        h.progress = 0
      }
    }
    this.tick++
  }
  advance() {
    this.plan()
    stepMotion(this.horde, this.normal)
    this.commit()
  }
  event(kind, x, y, angle = 0, who = 0, far = 0) {
    this.events.push(kind, x, y, angle, who, far)
  }
  // Everybody is drawn a moment behind where they are, which rounds off starts,
  // stops and corners. It is kept with each of them as `seen`: x, y and the way they
  // face. Nobody's route, reach or aim depends on it. Called once for each picture.
  follow() {
    const { aside, data: d, agents, ground } = this
    this.spread()
    for (let i = 0; i < this.count; i++) {
      const a = agents[i],
        j = i * F,
        own = i < this.people,
        x = d[j],
        y = d[j + 1],
        vx = d[j + 2],
        vy = d[j + 3]
      // Whoever stops goes on facing the same way. A zombie that hardly moves only
      // turns when it means to.
      if (own ? vx || vy : vx * vx + vy * vy > 0.06) a.facing = bearing(vx, vy)
      const u = x + (own ? aside[i * 2] : 0),
        v = y + (own ? aside[i * 2 + 1] : 0),
        s = a.seen
      if (!s || a.dead || a.riseUntil || a.inside >= 0 || Math.hypot(s[0] - u, s[1] - v) > 3) {
        a.seen = [tidy(u), tidy(v), a.facing || 0]
        continue
      }
      let dx = (u - s[0]) * EASE,
        dy = (v - s[1]) * EASE
      const go = Math.hypot(dx, dy),
        most = Math.hypot(vx, vy) * DT + CATCH
      if (go > most) {
        dx *= most / go
        dy *= most / go
      }
      let nx = s[0] + dx,
        ny = s[1] + dy
      // Never through a wall, a tree or a fence, however they cut a corner. They
      // slide along it, and if that leaves them behind they step in closer.
      if (own && ground && !ground.walk(s[0], s[1], nx, ny)) {
        const [a0, b0] = s,
          near = Math.hypot(x - a0, y - b0) < 1,
          u = a0 + Math.sign(x - a0) * Math.min(most, Math.abs(x - a0)),
          v = b0 + Math.sign(y - b0) * Math.min(most, Math.abs(y - b0)),
          // Along the longer side of the way that is left, if there is room.
          [one, two] =
            Math.abs(u - a0) > Math.abs(v - b0)
              ? [
                  [u, b0],
                  [a0, v],
                ]
              : [
                  [a0, v],
                  [u, b0],
                ],
          slide = near && [one, two].find((p) => p[0] + p[1] !== a0 + b0 && ground.walk(a0, b0, ...p))
        // No closer than it takes to be on the right side of whatever is in the way.
        const way = (k) => [a0 + (x - a0) * k, b0 + (y - b0) * k]
        ;[nx, ny] = slide || [0.5, 0.65, 0.8, 0.92].map(way).find((p) => ground.walk(x, y, ...p)) || [x, y]
      }
      dx = nx - s[0]
      dy = ny - s[1]
      const still = a.hold > this.tick || a.stun > this.tick || a.stand,
        way = !still && dx * dx + dy * dy > 0.05 * 0.05 ? Math.atan2(-dy, dx) : a.facing || 0
      s[2] = tidy(wrap(s[2] + Math.max(-QUICK, Math.min(QUICK, 0.65 * wrap(way - s[2])))))
      s[0] = tidy(nx)
      s[1] = tidy(ny)
    }
  }
  // Those who are walking keep a little to the left, so that people who meet do not
  // walk through each other, and whoever is standing in somebody else moves over.
  spread() {
    const { aside, data: d, agents, px, py, who, ground } = this
    let n = 0
    for (let i = 0; i < this.people; i++) {
      const a = agents[i],
        k = i * 2,
        off = a.aside || [0, 0]
      if (a.dead || a.inside >= 0) {
        aside[k] = aside[k + 1] = 0
        a.aside = null
        continue
      }
      const vx = d[i * F + 2],
        vy = d[i * F + 3],
        fast = Math.hypot(vx, vy),
        lane = fast > 1 ? LANE / fast : 0
      aside[k] = off[0] + (vy * lane - off[0]) * 0.12
      aside[k + 1] = off[1] + (-vx * lane - off[1]) * 0.12
      px[n] = d[i * F] + aside[k]
      py[n] = d[i * F + 1] + aside[k + 1]
      who[n++] = i
    }
    for (let i = 1; i < n; i++)
      for (let j = 0; j < i; j++) {
        let x = px[i] - px[j]
        if (x >= ROOM || x <= -ROOM) continue
        let y = py[i] - py[j],
          r = x * x + y * y
        if (r >= ROOM * ROOM) continue
        r = Math.sqrt(r)
        let m = (0.22 * (ROOM - r)) / r
        if (r < 0.02) {
          // Right on top of each other: every pair picks a side of its own.
          x = Math.cos(who[i] * 2.4 + who[j])
          y = Math.sin(who[i] * 2.4 + who[j])
          m = 0.22 * ROOM
        }
        const u = who[i] * 2,
          v = who[j] * 2
        aside[u] += x * m
        aside[u + 1] += y * m
        aside[v] -= x * m
        aside[v + 1] -= y * m
      }
    for (let k = 0; k < n; k++) {
      const i = who[k],
        a = agents[i],
        x = d[i * F],
        y = d[i * F + 1]
      // Somebody in the arms of a zombie is where it is.
      let much = a.held > this.tick ? 0.5 : 1
      const far = Math.hypot(aside[i * 2], aside[i * 2 + 1]) * much
      if (far > APART) much *= APART / far
      // Closer in wherever a wall, a tree or the river leaves less room.
      if (
        far > 0.05 &&
        ground &&
        !ground.walk(x, y, x + aside[i * 2] * much, y + aside[i * 2 + 1] * much, true)
      )
        much *= 0.7
      a.aside = [tidy((aside[i * 2] *= much)), tidy((aside[i * 2 + 1] *= much))]
    }
  }
  snapshot(people, zombies) {
    let fleeing = 0,
      hunting = 0
    for (let i = 0; i < this.count; i++) {
      const j = i * F,
        a = this.agents[i],
        own = i < this.people,
        k = own ? i * 4 : (i - this.people) * 4,
        out = own ? people : zombies,
        at = (a.seen ??= [tidy(this.data[j]), tidy(this.data[j + 1]), this.look(j, a)])
      out[k] = at[0]
      out[k + 1] = at[1]
      // Whole turns on top of that say what they are doing. They face the same
      // way for it, so nothing else has to know.
      const act = a.dead ? 0 : own ? this.doing?.(i) || 0 : a.hold > this.tick ? 1 : a.grip >= 0 ? 2 : 0
      out[k + 2] = at[2] + 2 * Math.PI * act
      // 5 is a survivor striking, or a zombie reeling from it.
      const busy = own ? a.swing > this.tick : a.stun > this.tick
      const now = a.dead
        ? -1
        : a.riseUntil
          ? Math.max(6, 7 - (a.riseUntil - this.tick) / 30)
          : busy
            ? 5
            : a.mode
      // Anyone indoors is off the map. Below -1 is what they are doing in there,
      // for when the roof is off.
      const mode = (out[k + 3] = own && !a.dead && a.inside >= 0 ? -2 - now : now)
      if (mode === 1) fleeing++
      if (mode === 3) hunting++
    }
    // Nothing from an older picture is left in the places nobody is using.
    people.fill(-1, this.people * 4)
    zombies.fill(-1, (this.count - this.people) * 4)
    this.fleeing = fleeing
    this.hunting = hunting
  }
  // Which way somebody faces who has not been drawn yet.
  look(j, a) {
    const x = this.data[j + 2],
      y = this.data[j + 3]
    return (a.facing ??= x || y ? bearing(x, y) : 0)
  }
}
