import { nodes, edges, exits, distance, CHURCH, SURVIVORS, N, ZOMBIES, W, H, randomSeed } from './layout.mjs'
import { stepMotion, FIELDS as F, DT } from './motion.mjs'
const L = nodes.length,
  TOLL = 300,
  // How far off a base draws the ones that are wandering, in metres.
  CALL = 110,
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
const supply = [1, 3, 6, 8, 11, 14, 16, 19, 21, 23, 25, 32, 37]
// The most anybody turns in a tenth of a second, and the same angle within half a
// turn either way. Kept just short of it, because whole turns mean something.
const QUICK = 0.85,
  wrap = (a) => Math.max(-3.14, Math.min(3.14, Math.atan2(Math.sin(a), Math.cos(a))))
export const flags = { FORAGE: 0, FLEE: 1, ROAM: 2, HUNT: 3, SOUND: 4 }
// A zombie runs only while it can see someone. Unseen, it shambles.
export const SHAMBLE = 0.93,
  RUN = 2.85
// Positions for both sensing and motion are in map space, never headset space.
export class VillageSim {
  constructor(seed = 392, people = SURVIVORS) {
    this.people = people
    this.zombieSpeed = 1
    this.see = 21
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
    // The way everybody is drawn facing, which takes a moment to catch up with
    // the way they have turned.
    this.turned = new Float32Array(N)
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
    }
  }
  resize(count) {
    this.count = this.people + Math.max(1, Math.min(ZOMBIES, count | 0))
    this.active = this.data.subarray(0, this.count * F)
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
  // Snapshot the entire population before making decisions to avoid update-order bias.
  plan() {
    const d = this.data,
      all = this.agents,
      { px, py, who } = this
    // Whoever is out in the open, for the zombies to look for.
    let open = 0
    for (let t = 0; t < this.people; t++) {
      if (all[t].safe) continue
      px[open] = d[t * F]
      py[open] = d[t * F + 1]
      who[open++] = t
    }
    for (let i = 0; i < this.count; i++) {
      const h = all[i],
        j = i * F,
        friendly = i < this.people
      if (h.busy) {
        d[j + 5] = d[j + 6] = d[j + 7] = d[j + 8] = 0
        continue
      }
      let best = friendly ? 16 * 16 : this.see * this.see,
        near = -1
      for (let n = friendly ? this.people : 0, end = friendly ? this.count : open; n < end; n++) {
        const t = friendly ? n : who[n]
        if (friendly && all[t].safe) continue
        const x = (friendly ? d[t * F] : px[n]) - d[j],
          y = (friendly ? d[t * F + 1] : py[n]) - d[j + 1],
          r = x * x + y * y
        if (r >= best) continue
        // A nearby noise or movement in their forward arc can alert a
        // zombie. Neither bypasses solid walls.
        // It keeps its eyes on the person it is already chasing.
        if (!friendly && r > 36 && this.sight && !(h.mode === flags.HUNT && h.threat === t)) {
          const u = d[j + 2],
            v = d[j + 3]
          if (x * u + y * v < 0.24 * Math.sqrt(r * (u * u + v * v))) continue
        }
        if (r < best && (!this.sight || this.sight(d[j], d[j + 1], d[t * F], d[t * F + 1]))) {
          near = t
          best = r
        }
      }
      const old = h.mode
      // Reeling from a blow, or beating on a wall with nobody in sight.
      if (!friendly && (h.stun > this.tick || (h.hold > this.tick && near < 0))) {
        d[j + 5] = d[j + 6] = d[j + 7] = d[j + 8] = 0
        if (h.free) h.from = [d[j], d[j + 1]]
        continue
      }
      if (near >= 0) {
        h.threat = near
        h.until = this.tick + (friendly ? 32 : 55)
        const target = all[near]
        h.last = target.progress < 0.5 ? target.a : target.b
      }
      if (friendly) {
        if (this.tick < h.until) {
          h.mode = flags.FLEE
          h.goal = h.last
          h.speed = 4.1
        } else {
          h.mode = flags.FORAGE
          h.speed = 1.78
          if (old !== h.mode || h.goal === -1 || h.goal === h.a)
            h.goal = supply[Math.floor(this.rand() * supply.length)]
        }
      } else if (h.disperse > this.tick) {
        h.mode = flags.ROAM
        h.speed = 1.45
        if (h.goal === h.a) h.goal = this.wander(h.a)
      } else if (this.noiseUntil > this.tick && (near < 0 || best > 36)) {
        h.mode = flags.SOUND
        h.goal = this.lure
        h.speed = 2.6
      } else if (near >= 0) {
        h.mode = flags.HUNT
        h.goal = h.last
        h.speed = RUN
      } else if (h.hearUntil > this.tick) {
        h.mode = flags.SOUND
        h.goal = h.heard
        h.speed = 2.2
      } else {
        h.mode = flags.ROAM
        h.speed = SHAMBLE
        // Having lost someone, it shambles on to where it saw them last.
        if (old === flags.HUNT && h.last >= 0) h.goal = h.last
        else if (old !== h.mode || h.goal < 0 || h.goal === h.a) h.goal = this.wander(h.a)
      }
      if (!friendly) h.speed *= this.zombieSpeed * (h.baseSpeed || 1)
      const wall = h.mode === flags.ROAM && h.disperse <= this.tick ? h.siege : null
      if (!friendly && this.ground && this.offRoad(i, h, h.mode === flags.HUNT ? near : -1, wall)) continue
      // Reverse mid-street if a threat or goal moves behind us.
      if (this.tick % 4 === 0 || old !== h.mode) {
        const length = distance(h.a, h.b)
        let viaA = this.paths[h.a][h.goal] + h.progress * length + this.toll(h.b, h.a, 1 - h.progress)
        let viaB = this.paths[h.b][h.goal] + (1 - h.progress) * length + this.toll(h.a, h.b, h.progress)
        if (near >= 0 && (h.mode === 1 || h.mode === 3)) {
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
        if (h.mode === 1 ? viaA > viaB + 1 : viaA + 1 < viaB) {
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
      d[j + 8] = friendly ? 1.25 : 2.5
    }
    return this.active
  }
  // Leave the street to run straight at a visible survivor, then walk back to
  // the nearest street once they are out of sight. Returns false on the road.
  // `wall` is somewhere to go instead: a stretch of fence it has set its mind on.
  offRoad(i, h, target, wall) {
    const d = this.data,
      j = i * F,
      map = this.ground,
      p = [d[j], d[j + 1]]
    let to
    if (target >= 0 || wall) {
      const q = target >= 0 ? [d[target * F], d[target * F + 1]] : wall
      if (map.clear(...p, ...q, true)) {
        h.trail = null
        to = q
      } else {
        // Something low, such as a tree or the river, is in the way.
        if (!h.trail?.chase || !h.trail.steps.length || this.tick >= h.trail.until)
          h.trail = { chase: true, steps: map.plan(p, q, []), until: this.tick + 10 + (i % 5) }
        to = h.trail.steps[0]
        if (!to) {
          // There is no way to it.
          h.siege = null
          return !!h.free && this.hold(j)
        }
      }
      h.free = true
    } else {
      if (!h.free) return false
      const r = map.road(p)
      if (Math.hypot(r.q[0] - p[0], r.q[1] - p[1]) < 1) {
        Object.assign(h, { a: r.a, b: r.b, progress: r.t, free: false, trail: null, stuck: 0 })
        return false
      }
      if (!h.trail || h.trail.chase || !h.trail.steps.length)
        h.trail = { steps: map.plan(p, r.q, []), until: 0 }
      to = h.trail.steps[0] || r.q
    }
    const dx = to[0] - p[0],
      dy = to[1] - p[1],
      n = Math.hypot(dx, dy)
    if (h.trail?.steps.length && n < 0.5) h.trail.steps.shift()
    // Stop at arm's length instead of standing on the survivor.
    const pace =
      (target >= 0 || wall) && !h.trail
        ? Math.min(h.speed, Math.max(target >= 0 ? 0.05 : 0, (n - (target >= 0 ? 0.8 : 0.1)) / DT))
        : h.speed
    d[j + 5] = (dx / Math.max(n, 0.001)) * pace
    d[j + 6] = (dy / Math.max(n, 0.001)) * pace
    d[j + 7] = pace
    d[j + 8] = 0.8
    h.from = p
    return true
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
    if (!p || this.ground.clear(...p, d[j], d[j + 1], true)) {
      h.stuck = 0
      return
    }
    const n = Math.hypot(d[j + 5], d[j + 6]) || 1,
      step = Math.min(h.speed * DT, d[j + 7] * DT)
    const x = p[0] + (d[j + 5] / n) * step,
      y = p[1] + (d[j + 6] / n) * step
    h.stuck = (h.stuck || 0) + 1
    const ok = this.ground.clear(...p, x, y, true)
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
      d[i * F] += m * x
      d[i * F + 1] += m * y
      if (
        i >= this.people &&
        near[i] >= 4 &&
        a.mode !== flags.HUNT &&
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
          // Prefer streets that increase distance from danger. Avoid instant U-turns.
          const value =
            (h.mode === 1 ? cost - 0.45 * span : -(cost + span)) - (n === prev ? 3 : 0) + this.rand() * 0.5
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
    stepMotion(this.active, this.normal)
    this.commit()
  }
  event(kind, x, y, angle = 0, who = 0, far = 0) {
    this.events.push(kind, x, y, angle, who, far)
  }
  snapshot(people, zombies) {
    let fleeing = 0,
      hunting = 0
    for (let i = 0; i < this.count; i++) {
      const j = i * F,
        own = i < this.people,
        k = own ? i * 4 : (i - this.people) * 4
      const out = own ? people : zombies
      out[k] = this.data[j]
      out[k + 1] = this.data[j + 1]
      const a = this.agents[i],
        vx = this.data[j + 2],
        vy = this.data[j + 3]
      // Whoever stops goes on facing the same way.
      if (vx || vy) a.facing = Math.round(Math.atan2(-vy, vx) * 100) / 100
      const off = wrap((a.facing || 0) - this.turned[i]),
        turn = wrap(this.turned[i] + (a.dead || a.riseUntil ? off : Math.max(-QUICK, Math.min(QUICK, off))))
      this.turned[i] = turn
      // Whole turns on top of that say what they are doing. They face the same
      // way for it, so nothing else has to know.
      const act = a.dead ? 0 : own ? this.doing?.(i) || 0 : a.hold > this.tick ? 1 : a.grip >= 0 ? 2 : 0
      out[k + 2] = turn + 2 * Math.PI * act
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
    this.fleeing = fleeing
    this.hunting = hunting
  }
}
