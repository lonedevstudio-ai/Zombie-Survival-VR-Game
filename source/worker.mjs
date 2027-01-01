import { yards, yardAt, beside, within, closeTo, crossing, gate, along } from './yards.mjs'
import {
  pens,
  shutIn,
  cabins,
  standing as runsOf,
  closest,
  middle,
  toughness,
  inField,
  SLEEPS,
} from './field.mjs'
import { initialise, evolve, populationTick } from './chronicle.mjs'
import { behaviour } from './behaviour.mjs'
import { combat } from './combat.mjs'
import { VillageSim } from './sim.mjs'
import { nodes, edges, spans, SURVIVORS, ZOMBIES, W, H, randomSeed } from './layout.mjs'
import {
  daytime,
  legacyOffset,
  populationLimit,
  drawn,
  levels,
  initial,
  neighbours,
  refill,
  untouched,
  names,
  title,
} from './economy.mjs'
import { migrate, totals, skill, protectedSite, unwell, reveal, afield, wallHP, room } from './rules.mjs'
import { settlement, workPoint, indoors, leaveGroup } from './town.mjs'
import { slug, remedies } from './catalog.mjs'
import { breeds, kinds as sorts, choose, born } from './horde.mjs'
import { kindOf } from './harvest.mjs'
import { weather, sight, hearing, lookout, news, skies, THUNDER } from './weather.mjs'
import { squeeze, canPack } from './pack.mjs'
import { equip, hands, armed, fires } from './kit.mjs'
import { summarise } from './advice.mjs'
import { mourn, BESIDE } from './mindset.mjs'
import { begin, milestones, buried } from './goals.mjs'
let town,
  ai,
  fights,
  deeds,
  sim,
  s,
  B,
  near,
  timer,
  speed = 1,
  active = false,
  dirty = false,
  // Buffers come back from the page once they have been drawn.
  spare = []
const SAFE_START = 55,
  BELL_REST = 600
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
// The closest street, asked for every person several times a second. Each square
// of the map remembers which streets could be closest to anywhere in it.
const BLOCK = 8,
  across = Math.ceil(W / BLOCK) + 1,
  local = new Map()
const lanes = edges.map(([a, b]) => {
  const [x, y] = nodes[a],
    dx = nodes[b][0] - x,
    dy = nodes[b][1] - y
  return { a, b, x, y, dx, dy, n: dx * dx + dy * dy }
})
function offRoad(l, px, py) {
  const t = Math.max(0, Math.min(1, ((px - l.x) * l.dx + (py - l.y) * l.dy) / l.n)),
    u = l.x + t * l.dx - px,
    v = l.y + t * l.dy - py
  return u * u + v * v
}
function road([px, py]) {
  const i = Math.floor(px / BLOCK),
    j = Math.floor(py / BLOCK),
    known = i >= 0 && j >= 0 && i < across,
    key = i + j * across
  let near = known && local.get(key)
  if (!near) {
    const x = (i + 0.5) * BLOCK,
      y = (j + 0.5) * BLOCK,
      far = lanes.map((l) => Math.sqrt(offRoad(l, x, y))),
      // From one corner of the square to the other, and a little for luck.
      most = Math.min(...far) + BLOCK * Math.SQRT2 + 0.01
    near = lanes.filter((_, k) => far[k] <= most)
    if (known) local.set(key, near)
  }
  let best = Infinity,
    out
  for (const l of near) {
    const r = offRoad(l, px, py)
    if (r < best) {
      best = r
      out = l
    }
  }
  const t = Math.max(0, Math.min(1, ((px - out.x) * out.dx + (py - out.y) * out.dy) / out.n))
  return { a: out.a, b: out.b, q: [out.x + t * out.dx, out.y + t * out.dy], t }
}
function start(d) {
  packs = !!d.pack && canPack()
  B = d.buildings
  footing = null
  near = neighbours(B)
  const people =
      d.save?.s.hp.length || Math.min(SURVIVORS, d.settings?.start?.people || levels[d.level].people),
    party = Math.max(1, people / levels[d.level].people),
    zombies = levels[d.level].zombies
  sim = new VillageSim(Date.now(), people)
  sim.zombieSpeed = levels[d.level].speed
  sim.see = levels[d.save?.s.level || d.level].sight
  sim.resize(zombies)
  s = {
    clockOffset: 0,
    drops: [],
    nextDrop: 1,
    care: Array(people).fill(null),
    hp: Array(people).fill(100),
    level: d.level,
    // A bigger party brings more with it.
    stock: {
      ...initial,
      Food: Math.round(initial.Food * party),
      Water: Math.round(14 * party),
      Wood: Math.round(initial.Wood * Math.sqrt(party)),
      Fuel: 2,
      Melee: Math.floor(people / 4),
    },
    salt: Date.now() % 9973,
    sites: B.map((b, id) => untouched(id, b.w * b.h)),
    jobs: Array(people).fill(null),
    log: ['Your starter supplies are in Chapel 01.'],
  }
  if (d.save) {
    const v = d.save
    s = v.s
    s.clockOffset ??= legacyOffset(v.tick)
    sim.resize(v.agents.length - people)
    sim.active.set(v.data)
    Object.assign(sim, { tick: v.tick, noiseUntil: v.bell, rand: randomSeed(v.seed) })
    v.agents.forEach((a, i) => Object.assign(sim.agents[i], a))
  } else {
    // Everyone arrives together, in the streets round the chapel where their
    // supplies are. Zombies start well away from them.
    const placed = []
    for (let i = 0; i < sim.count; i++) {
      const crew = i < people
      let best = -Infinity,
        keep
      for (let n = 0; n < 900 && best < 0; n++) {
        const [a, b] = edges[Math.floor(sim.rand() * edges.length)],
          f = 0.05 + sim.rand() * 0.9,
          x = nodes[a][0] * (1 - f) + nodes[b][0] * f,
          y = nodes[a][1] * (1 - f) + nodes[b][1] * f
        const gap = Math.min(...placed.map((p) => Math.hypot(p[0] - x, p[1] - y)))
        const short = crew
          ? Math.min(0, gap - 3) - Math.max(0, Math.hypot(x - B[0].x, y - B[0].y) - 24)
          : Math.min(0, gap - SAFE_START)
        if (short > best || !keep) {
          best = short
          keep = [a, b, f, x, y]
        }
      }
      const [a, b, f, x, y] = keep
      if (crew) placed.push([x, y])
      Object.assign(sim.agents[i], { a, b, progress: f })
      sim.data[i * 9] = x
      sim.data[i * 9 + 1] = y
    }
  }
  // A game from before there was any country round the village.
  for (let id = s.sites.length; id < B.length; id++) s.sites.push(untouched(id, B[id].w * B[id].h))
  // How much a building holds depends on its size, and on the village.
  s.salt ??= 0
  s.sites.forEach((q, id) => (q.size = Math.round(B[id].w * B[id].h)))
  migrate(s)
  initialise(s, sim, d.settings)
  // The open field is empty, but for the cabins this game has put up in it.
  for (const b of B) if (b.plot) b.absent = true
  for (const { id, x, y } of cabins(s.field)) Object.assign(B[id], { x, y, absent: false })
  // The street corner closest to each building.
  streets = B.map(corner)
  // A few people set out with something in their hands.
  if (!d.save)
    for (let i = 0; i < Math.round(levels[d.level].armed * party); i++)
      s.crew[i].kit = { hand: ['Melee', hands.Melee.uses] }
  ai = behaviour(sim, s, B, d.trees, road)
  town = settlement(s, B, sim, near, {
    note,
    release,
    path,
    road,
    lost,
    spots: d.spots || [],
    reach,
    ambush,
    scuffle: (i) => fights.scuffle(i),
    // Is there room to stand there, and a way to it?
    footing: (p) => !ai.map.blocked[ai.map.idx(...p)] && ai.map.nearest(p) >= 0,
    moved(id, x, y) {
      Object.assign(B[id], { x, y, absent: false })
      ai.map.build(B[id])
      streets[id] = corner(B[id])
      fenced = undefined
      dirty = true
    },
  })
  sim.doing = busy
  fights = combat(s, B, sim, {
    note,
    lost,
    town,
    // With nobody left in there, it finds its way out of the door.
    leave: (id) => rise(...ai.map.doors[id][0], 1, null, sorts[0]),
  })
  town.utilities(false)
  beckon()
  overhead = overcast().key
  s.drawn ??= drawn(s.hp.filter(Boolean).length)
  s.limit = populationLimit(s.level, sim.tick, s.clockOffset, s.drawn)
  s.nextSpawn ??= sim.tick
  fenced = undefined
  enclose()
  headcount()
  begin(s, B, d.spots || [], !d.save)
  deeds = milestones(s, sim, B, { note, town, door: (id) => ai.map.doors[id][0].slice(0, 2) })
  dirty = true
}
function note(m) {
  s.log.unshift(m)
  s.log.length = Math.min(12, s.log.length)
  dirty = true
}
function release(i) {
  const a = sim.agents[i],
    r = road([sim.data[i * 9], sim.data[i * 9 + 1]])
  Object.assign(a, { a: r.a, b: r.b, progress: r.t, busy: false, safe: false, goal: -1, until: 0 })
  s.jobs[i] = null
  if (s.care[i]?.pos) {
    a.busy = true
    a.safe = !!s.care[i].arrived
  }
  a.travel = null
  a.patrol = null
  s.crew[i].intent = ''
}
// How often somebody bitten keeps it from the people they shelter with.
const HIDES = 0.5,
  // How likely the others are to notice each time, once health is down to this.
  NOTICES = 0.5,
  SICKLY = 50
// Is anyone else in there, or for noticing, close by?
const company = (i, id, near = 0) =>
  s.hp.some(
    (hp, k) =>
      hp &&
      k !== i &&
      ((id >= 0 && sim.agents[k].inside === id) ||
        Math.hypot(sim.data[k * 9] - sim.data[i * 9], sim.data[k * 9 + 1] - sim.data[i * 9 + 1]) < near),
  )
// Back to whatever they were doing before they were hurt.
function resume(i, j) {
  sim.agents[i].safe = false
  if (!j) return release(i)
  if (afield(j)) {
    path(j, i, j.id, j.at)
    j.arrived = false
    return
  }
  path(
    j,
    i,
    j.cargo ? j.to : j.collectVehicle ? j.garage : j.id,
    s.drops.find((x) => x.key === j.pickup)?.pos,
  )
  if (indoors(j)) j.route.push(workPoint(B[j.id], j.station ?? 1))
  j.arrived = false
}
// Somewhere to stand beside a spot, if anybody can get to it at all.
let footing
function reach(spot) {
  footing ??= new Map()
  if (footing.has(spot.key)) return footing.get(spot.key)
  const { blocked, idx, reached } = ai.map
  let at = null
  for (const far of [0.45, 0.9, 1.5])
    for (let n = 0; n < 12 && !at; n++) {
      const a = (n * Math.PI) / 6,
        // Trees are walked up to. Everything else is low enough to stand by.
        r = (spot.kind === 'tree' ? 0.7 : spot.r * 0.8) + far,
        p = [spot.x + r * Math.cos(a), spot.y + r * Math.sin(a)]
      if (!blocked[idx(...p)] && reached(p)) at = p
    }
  footing.set(spot.key, at)
  return at
}
function path(j, who, id, point) {
  ai.path(j, who, id, point)
}
function recover(drop) {
  if (!drop || drop.assigned != null) return
  const i = town.choose(drop.id, { role: 'Supply runner' }, true)
  if (i < 0) return
  const { id, to, good, pos } = drop
  const j = (s.jobs[i] = { id, to, good, cargo: 0, op: 'trade', label: 'Recovery', pickup: drop.key })
  path(j, i, id, pos)
  sim.agents[i].busy = true
  drop.assigned = i
  note(names[i] + ' is fetching the dropped ' + slug(good).toLowerCase())
}
// Put a zombie in a free slot. It climbs out of the ground first, and cannot
// chase, attack or be hit until it has.
function rise(x, y, delay, onRoad, type) {
  let slot = -1
  for (let k = sim.people; k < sim.count && slot < 0; k++) if (sim.agents[k].dead) slot = k
  if (slot < 0) {
    if (sim.count - sim.people >= ZOMBIES) return
    slot = sim.count
    sim.resize(sim.count - sim.people + 1)
  }
  const r = onRoad || road([x, y])
  sim.data.set([x, y, 0, 0, 0, 0, 0, 0, 0], 9 * slot)
  sim.agents[slot] = {
    a: r.a,
    b: r.b,
    progress: r.t,
    // Away from a street, it has to walk to one.
    free: !onRoad,
    goal: -1,
    mode: 2,
    until: 0,
    threat: -1,
    disperse: 0,
    speed: 1,
    busy: true,
    safe: true,
    riseUntil: sim.tick + delay,
    // Any way round, and not all of them the same.
    facing: Math.round((((slot * 2.4 + sim.tick) % 6.28) - 3.14) * 100) / 100,
    ...born(type || choose(s.level, s.evolution?.days || 0, s.settings.evolution.enabled, sim.rand())),
  }
  // The first of each kind is news.
  const { type: kind } = sim.agents[slot],
    { news } = breeds[kind]
  if (news && !s.seen?.includes(kind)) {
    ;(s.seen ??= []).push(kind)
    note(news)
  }
  dirty = true
}
// A few come out of the ground near a courier, in a street and out of their
// sight, never on top of them. Says how many, which may be none.
function ambush(i, most) {
  const x = sim.data[i * 9],
    y = sim.data[i * 9 + 1]
  let alive = 0,
    n = 0
  for (let k = sim.people; k < sim.count; k++) if (!sim.agents[k].dead) alive++
  for (let tries = 0; tries < 60 && n < most && alive + n < s.limit; tries++) {
    const k = Math.floor(sim.rand() * edges.length),
      f = 0.05 + 0.9 * sim.rand(),
      [a, b] = edges[k]
    if (spans.has(k)) continue
    const u = nodes[a][0] * (1 - f) + nodes[b][0] * f,
      v = nodes[a][1] * (1 - f) + nodes[b][1] * f,
      r = Math.hypot(u - x, v - y)
    if (r < 14 || r > 34 || sim.sight(u, v, x, y)) continue
    if (s.yards.some((q) => within(q.line, u, v) || beside(q.line, u, v).r < 4)) continue
    // Nobody else should have one come up at their feet either.
    if (s.hp.some((hp, p) => hp && Math.hypot(sim.data[p * 9] - u, sim.data[p * 9 + 1] - v) < 12)) continue
    rise(u, v, 25, { a, b, t: f })
    n++
  }
  // They know somebody is there, though not exactly where.
  if (n) sim.noise(x, y, 36, 80)
  return n
}
function lost(i, fever = false, cause = '') {
  const j = s.jobs[i],
    k = i * 9,
    a = sim.agents[i]
  if (!(a.inside >= 0)) sim.event('lost', sim.data[k], sim.data[k + 1], a.seen?.[2] ?? 0, i)
  buried(s, sim.tick, i, cause || (fever ? 'infection' : 'zombie'), sim.data[k], sim.data[k + 1])
  // Nobody who dies stays down. Indoors, they get up among whoever is in there.
  const at = a.inside
  if (at >= 0) {
    // Those who were shown the bite are waiting for it. Otherwise it takes
    // them by surprise.
    const known = !s.care[i]?.hidden,
      from = sim.tick + 100
    s.loose.push({ id: at, from, hp: 150, bite: known ? from + 40 : from })
    if (!known)
      for (let k = 0; k < sim.people; k++)
        if (k !== i && sim.agents[k].inside === at) sim.agents[k].ready = from + 30
    note(
      names[i] + (known ? ' has died indoors. The others are ready' : ' hid a bite, and is turning indoors'),
    )
  } else rise(sim.data[k], sim.data[k + 1], 100, null, sorts[0])
  // Somebody else takes over what they were doing.
  if (!j?.cargo) town.putDown(i)
  a.busy = a.safe = a.dead = true
  leaveGroup(s, i)
  s.care[i] = s.jobs[i] = null
  for (const r of s.routes) if (r.who === i) r.who = -1
  if (j?.cargo) {
    s.drops.push({
      key: s.nextDrop++,
      pos: [sim.data[k], sim.data[k + 1]],
      id: j.id,
      to: j.to,
      good: j.good,
      cargo: j.cargo,
      auto: sim.tick + 50,
    })
    note(names[i] + ' was killed and dropped ' + j.cargo + ' ' + slug(j.good).toLowerCase())
  } else {
    note(
      names[i] +
        (cause ? ' has died of ' + cause : fever ? ' has died of an infection' : ' was killed by a zombie'),
    )
  }
  // The others remember how it went for somebody who had a weapon.
  if (fever || cause || !armed(s.crew[i].kit)) return
  const [x, y] = sim.data.slice(k, k + 2),
    beside = s.hp.flatMap((hp, q) =>
      hp &&
      q !== i &&
      armed(s.crew[q].kit) &&
      !sim.agents[q].safe &&
      Math.hypot(sim.data[q * 9] - x, sim.data[q * 9 + 1] - y) < BESIDE
        ? [q]
        : [],
    ),
    news = mourn(s.mind, sim.tick, i, beside)
  if (news) note(news)
}
function command(c) {
  if (c.op === 'sleep') {
    if (s.sleeping) s.sleeping = false
    else if (daytime(sim.tick, s.clockOffset).night) s.sleeping = true
    return
  }
  if (c.op === 'recover') return recover(s.drops.find((x) => x.key === c.id))
  town.command(c)
}
function consume(q, good) {
  if (!q?.local[good]) return false
  q.local[good]--
  return true
}
// Rising enemies reserve a slot immediately. They cannot chase, attack or be targeted underground.
function waves() {
  const t = sim.tick,
    dawn = populationLimit(s.level, t, s.clockOffset, s.drawn) !== s.limit
  if (dawn) s.drawn = drawn(s.hp.filter(Boolean).length)
  const cap = populationLimit(s.level, t, s.clockOffset, s.drawn)
  if (dawn) {
    s.limit = cap
    note('Dawn. Up to ' + cap + ' zombies may roam today')
  }
  let alive = 0
  for (let k = sim.people; k < sim.count; k++) {
    const a = sim.agents[k]
    if (!a.dead) alive++
    if (a.riseUntil && t >= a.riseUntil) {
      a.busy = a.safe = false
      a.riseUntil = 0
      a.mode = 2
    }
  }
  if (daytime(t, s.clockOffset).night) s.nextSpawn = Math.min(s.nextSpawn, t + refill(s.level, true, cap))
  if (t < s.nextSpawn || alive >= cap) return
  // Sample dry streets and keep new spawns away from survivors, fortifications and one another.
  let best = -Infinity,
    spot
  for (let n = 0; n < 52; n++) {
    const k = Math.floor(sim.rand() * edges.length),
      [a, b] = edges[k]
    if (spans.has(k)) continue
    const f = 0.08 + 0.84 * sim.rand(),
      x = nodes[a][0] * (1 - f) + nodes[b][0] * f,
      y = nodes[a][1] * (1 - f) + nodes[b][1] * f
    if (s.yards.some((v) => within(v.line, x, y) || beside(v.line, x, y).r < 4)) continue
    let distance = 100
    for (let i = 0; i < sim.count; i++) {
      if (sim.agents[i].dead) continue
      const dx = sim.data[9 * i] - x,
        dy = sim.data[9 * i + 1] - y
      distance = Math.min(distance, (dx * dx + dy * dy) / (i < sim.people ? 16 : 1))
    }
    if (distance > best) {
      best = distance
      spot = { a, b, f, x, y }
    }
  }
  if (!spot) {
    s.nextSpawn = t + 10
    return
  }
  const { a, b, f, x, y } = spot
  rise(x, y, 30, { a, b, t: f })
  s.nextSpawn = t + refill(s.level, daytime(t, s.clockOffset).night, cap)
}
// After dark zombies are drawn to the places where people are.
let streets
const corner = (b) => nodes.reduce((k, q, i) => (dist(q, [b.x, b.y]) < dist(nodes[k], [b.x, b.y]) ? i : k), 0)
// Keep the fences, the gates and the ways round them up to date.
let fenced
function enclose() {
  const key = s.sites.flatMap((q, id) => (protectedSite(q) ? [id] : [])).join() + '/' + s.field.rev
  if (key === fenced) return
  fenced = key
  const shape = () => JSON.stringify((s.yards || []).map((v) => [v.ids, v.line, v.gates])),
    was = shape()
  const before = s.yards?.filter((v) => v.field).length,
    own = camps()
  s.yards = [...yards(s.sites, near, B), ...own]
  if (own.length > before && !own.some((v) => v.ids.includes(s.hub)))
    note('The walls in the open field are closed. It can be your main settlement now')
  const runs = runsOf(s.field)
  ai.map.fence(
    s.yards,
    (a, b) => {
      for (const v of s.yards)
        for (let i = 0; i < v.line.length && !v.field; i++) {
          const p = v.line[i],
            q = v.line[(i + 1) % v.line.length],
            t = crossing(p, q, a, b)
          if (t < 0) continue
          const g = gate(v.line, i, t)
          if (v.gates.some((o) => Math.hypot(o.x - g.x, o.y - g.y) < 0.5)) continue
          v.gates.push(g)
          return true
        }
      return false
    },
    runs,
  )
  const over = []
  edges.forEach(([u, v], k) => {
    const add = (a, b) => {
      const t = crossing(nodes[u], nodes[v], a, b)
      if (t >= 0) over.push([k, t])
    }
    for (const { line, field } of s.yards)
      if (!field) line.forEach((a, i) => add(a, line[(i + 1) % line.length]))
    for (const { line } of runs) add(...line)
  })
  sim.block(over)
  // Zombies are drawn to the streets beside places where people are.
  sim.beacons = B.flatMap((b, id) => (protectedSite(s.sites[id]) ? [streets[id]] : []))
  footing = null
  // A saved game carries on exactly as it was.
  shelter()
  if (shape() === was && s.field.seen === s.field.rev) return
  s.field.seen = s.field.rev
  for (let i = 0; i < sim.count; i++) {
    const a = sim.agents[i],
      k = i * 9
    a.travel = null
    if (i < sim.people) {
      a.patrol = a.company = null
      // Anybody standing right where it goes up steps in out of its way.
      for (const v of s.yards) {
        const x = sim.data[k],
          y = sim.data[k + 1],
          { r, at, side } = beside(v.line, x, y)
        if (r > 0.5 || v.gates.some((g) => Math.hypot(g.x - x, g.y - y) < g.wide / 2)) continue
        const p = v.line[side],
          q = v.line[(side + 1) % v.line.length],
          n = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1
        sim.data[k] = at[0] - ((q[1] - p[1]) / n) * 0.9
        sim.data[k + 1] = at[1] + ((q[0] - p[0]) / n) * 0.9
      }
      // Nor in the middle of a wall that does not join up yet.
      const x = sim.data[k],
        y = sim.data[k + 1],
        hit = inField(x, y, 1) && closest(s.field, x, y, 0.5)
      if (hit && hit.piece.kind !== 'gate') {
        const [u, v] = middle(hit.key)
        if (hit.key[0] === 'h') sim.data[k + 1] = v + (y < v ? -0.9 : 0.9)
        else sim.data[k] = u + (x < u ? -0.9 : 0.9)
      }
      continue
    }
    a.trail = a.last_ = null
    a.yard = undefined
    const v = s.yards[yardAt(s.yards, sim.data[k], sim.data[k + 1])]
    if (!v || a.dead) continue
    // Nobody fences zombies in. They are driven out as it goes up, to somewhere
    // they can stand that is not inside the next yard.
    const { blocked, idx } = ai.map,
      spots = [1.6, 2.6, 4].flatMap((off) =>
        [0, 3, -3, 7, -7].map((far) => along(v.line, sim.data[k], sim.data[k + 1], far, off)),
      )
    a.from = spots.find((p) => yardAt(s.yards, ...p) < 0 && !blocked[idx(...p)]) || spots[0]
    sim.data.set(a.from, k)
    a.free = true
    a.seek = a.siege = null
  }
  dirty = true
}
// The walls in the open field that go all the way round something.
function camps() {
  let list = pens(s.field)
  // Nobody is walled in by mistake. The stretch closest to a street opens, and never
  // one that only leads into the ring next door if there is another.
  for (let shut = shutIn(list); shut.length; shut = shutIn(list)) {
    const apart = (v) => v.keys.filter((k) => !list.some((o) => o !== v && o.keys.includes(k))),
      own = shut.map(apart).find((keys) => keys.length),
      ways = own || shut[0].keys.filter((k) => s.field.pieces[k].kind !== 'gate')
    const key = ways.reduce((a, b) => {
      const far = (k) => dist(road(middle(k)).q, middle(k))
      return far(b) < far(a) ? b : a
    })
    const p = s.field.pieces[key]
    p.kind = 'gate'
    if (p.want) p.want[0] = 'gate'
    note('That closes the walls, so one piece has been made into a gate')
    list = pens(s.field)
  }
  const at = cabins(s.field)
  for (const v of list) {
    v.ids = at.filter(({ x, y }) => within(v.line, x, y)).map(({ id }) => id)
    v.held = v.ids
    v.towers = 0
  }
  for (const [key, p] of Object.entries(s.field.pieces)) {
    if (p.kind !== 'tower' || !p.done) continue
    const [x, y] = middle(key)
    for (const v of list) if (beside(v.line, x, y).r < 0.5) v.towers++
  }
  return list
}
// How well each cabin is walled in, and how many the tents inside will sleep.
function shelter() {
  const list = s.yards.filter((v) => v.field)
  let tents = 0
  for (const [key, p] of Object.entries(s.field.pieces))
    if (p.kind === 'tent' && p.done && list.some((v) => within(v.line, ...middle(key)))) tents++
  if (s.field.beds !== tents * SLEEPS) {
    s.field.beds = tents * SLEEPS
    dirty = true
  }
  for (const { id } of cabins(s.field)) {
    const q = s.sites[id],
      v = list.find((v) => v.ids.includes(id))
    if (!v) {
      if (q.wall && q.integrity) {
        q.integrity = 0
        dirty = true
      }
      continue
    }
    let left = 0,
      whole = 0,
      tier = 4
    for (const key of v.keys) {
      const p = s.field.pieces[key]
      left += p.hp
      whole += toughness(p.kind, p.tier)
      tier = Math.min(tier, p.tier)
    }
    q.wall = tier
    q.integrity = Math.max(1, Math.round((wallHP(q) * left) / whole))
  }
}
// After dark more of them come. Looked at every five seconds, and a reloaded game
// goes by the last look as well.
function beckon() {
  sim.pull = daytime(sim.tick - (sim.tick % 50), s.clockOffset).night ? 0.55 : 0.12
}
// What the sky does to everybody under it.
let overhead = 'clear'
function overcast() {
  // Once a second, and a reloaded game goes by the last look as well.
  const w = weather(s, sim.tick - ((sim.tick + 4) % 10))
  sim.see = levels[s.level].sight * sight(w)
  sim.carry = hearing(w)
  sim.lookout = lookout(w)
  return w
}
function elements() {
  const w = overcast()
  if (w.key !== overhead) {
    if (news[w.key]) note(news[w.key])
    else if (skies[overhead].rain) note('The rain has stopped')
    else if (skies[overhead].fog) note('The fog is lifting')
    overhead = w.key
  }
  // Barrels under the gutters, at every base there is shelf space in.
  if (w.rain > 0.5 && sim.tick % 200 < 10)
    s.sites.forEach((q, id) => {
      if (q.owned && room(s, id) >= 1) q.local.Water = (q.local.Water || 0) + 1
    })
  // Twice a minute or so. Everything within earshot goes to see what it was.
  if (w.key === 'storm' && sim.rand() < 1 / 30) {
    const [x, y] = [W * (0.06 + 0.88 * sim.rand()), H * (0.06 + 0.88 * sim.rand())]
    sim.noise(x, y, THUNDER / sim.carry, 140)
    sim.event('thunder', x, y)
  }
}
function besiege() {
  const { night } = daytime(sim.tick, s.clockOffset)
  // No street runs up to the walls in the open field. After dark, any that wander
  // near enough leave the track and make straight for them.
  for (const v of s.yards) {
    if (!v.field || !v.ids.length) continue
    for (let z = sim.people; z < sim.count; z++) {
      const a = sim.agents[z],
        x = sim.data[z * 9],
        y = sim.data[z * 9 + 1]
      if (a.dead || a.riseUntil || a.siege || a.mode !== 2 || a.disperse > sim.tick) continue
      if (!closeTo(v, x, y, SCENT) || sim.rand() > (night ? 0.4 : 0.04)) continue
      if (beside(v.line, x, y).r > SCENT) continue
      // Not all at the stretch that is closest. They come up along the whole side.
      a.siege = along(v.line, x, y, ((z % 9) - 4) * 2, 0.7)
    }
  }
}
// How far off zombies notice a base in the open field, in metres.
const SCENT = 44
function work() {
  const d = sim.data,
    t = sim.tick
  enclose()
  town.tick()
  for (const drop of s.drops) if (drop.auto <= t) recover(drop)
  if (t % 50 === 0) {
    beckon()
    besiege()
  }
  if (t % 10 === 4) shelter()
  if (t % 10 === 6) elements()
  fights.tick()
  ai.stir()
  s.jobs.forEach((j, i) => {
    if (!s.hp[i]) return
    const care = s.care[i],
      agent = sim.agents[i]
    if (care) {
      // Until it is treated, an infection takes a point of health every four seconds.
      if (care.infected && !care.treated && t % 40 === i % 40 && t > (care.since ?? t) + 200) {
        s.hp[i] = Math.max(0, s.hp[i] - 1)
        if (!s.hp[i]) return lost(i, true)
        // The worse it gets, the harder it is to hide. Every ten points they lose
        // is another chance for somebody with them to notice.
        const worse = s.hp[i] <= SICKLY && Math.ceil(s.hp[i]) % 10 === 0
        if (care.hidden && worse && company(i, agent.inside, 8) && sim.rand() < NOTICES) {
          reveal(s, i)
          note('The others have noticed ' + names[i] + "'s bite")
        }
      }
    }
    if (care && !care.hidden) {
      const k = i * 9
      if (!care.route) {
        care.id = ai.medical(i)
        if (care.id !== undefined) {
          path(care, i, care.id)
          agent.busy = true
          agent.safe = false
          note(names[i] + ' is going home to be checked')
        }
      }
      if (care.route) {
        if (ai.walk(i, care, 0.51)) return
        agent.safe = true
        d.set(care.pos, k)
        d.fill(0, k + 2, k + 5)
        const ward = s.sites[care.id],
          clinic = ward.sector === 2 && protectedSite(ward) && !ward.off
        const doctor = clinic
          ? s.jobs.reduce(
              (n, j, k) =>
                j?.id === care.id && j.arrived && k !== i && !s.care[k]
                  ? Math.max(n, skill(s.crew[k], 'Doctor'), skill(s.crew[k], 'Nurse'))
                  : n,
              0,
            )
          : 0
        const factor = clinic
          ? 1 +
            0.09 * (ward.bench[0] - 1) +
            0.08 * (ward.bench[3] - 1) +
            0.13 * doctor +
            (ward.powered ? 0.12 : 0)
          : 1
        const supply = (keys) => keys.find((k) => consume(ward, k))
        if (!care.arrived) {
          care.arrived = true
          // Among others, somebody bitten may own up to it or keep it quiet.
          if (care.infected && care.shown === undefined && company(i, care.id)) {
            care.shown = sim.rand() >= HIDES
            if (!care.shown) {
              s.care[i] = { infected: true, since: care.since, hidden: true }
              note(names[i] + ' is hiding a bite from the others')
              return resume(i, j)
            }
            note(names[i] + ' has shown the others a bite')
          }
          const item = supply(Object.keys(remedies[care.sick ? 'illness' : 'wound']))
          care.until =
            t +
            Math.ceil(((clinic ? 80 : 140) * (remedies[care.sick ? 'illness' : 'wound'][item] || 1)) / factor)
          if (clinic)
            for (const [m, j] of s.jobs.entries())
              if (j?.arrived && j.id === care.id && !s.care[m]) {
                const c = s.crew[m],
                  r = c.role === 'Nurse' ? 'Nurse' : 'Doctor'
                c.xp[r] = Math.min(100, (c.xp[r] || 0) + 3)
              }
          note(names[i] + ' is being checked over')
        }
        if (t < care.until && !care.treating) return
        if (care.infected && !care.treating) {
          care.treating = true
          care.until = t + Math.ceil((clinic ? 350 : 700) / factor)
          note(names[i] + ' is infected')
        }
        if (care.treating && !care.treated) {
          const med = supply(Object.keys(remedies.infection))
          if (med) {
            care.treated = med
            care.until = Math.min(care.until, t + Math.ceil(remedies.infection[med] / factor))
          }
        }
        if (t < care.until) return
        s.hp[i] = Math.min(100, Math.max(60, s.hp[i]) + 40)
        s.care[i] = null
        if (care.infected && clinic) s.tale.cured++
        agent.cool = t + 150
        note(names[i] + (care.infected ? ' has recovered' : ' is all clear'))
        return resume(i, j)
      }
    }

    // So does anyone who has run to one.
    if (agent.safe && t % 10 === i % 10 && agent.escape?.id >= 0) equip(s.crew[i], s.sites[agent.escape.id])
    if (!j) {
      ai.walk(i, null, 0.178)
      return
    }
    const k = i * 9
    const speed =
      0.48 *
      (j.op === 'trade'
        ? (j.motor ? 2 : 1) *
          (1 + 0.08 * (skill(s.crew[i], 'Supply runner') - 1)) *
          (town.buff('expedite', j.id) ? 1.45 : 1) *
          town.pace(i)
        : 1)
    if (ai.walk(i, j, speed)) return
    d.set(j.pos, k)
    d.fill(0, k + 2, k + 5)
    town.advance(i, j)
  })
}
// Saves are turned into text here, never on the page, because the page has a
// headset frame to draw every 14 ms. Positions go out every tick. The rest of
// the state follows a few times a second, or at once when something happens.
const AUTOSAVE = 12000,
  QUIET = 5
let packs = false,
  packing = Promise.resolve(),
  savedAt = 0,
  stateAt = -Infinity,
  carried = '',
  mixture = -1,
  asleep = false
const clockNow = () => performance.now()
function send(save = false, frame = false, exiting = false) {
  const msg = {
    exiting,
    tick: sim.tick,
    bell: Math.max(0, sim.noiseUntil - sim.tick),
    rest: Math.max(0, (s.bellAt || 0) - sim.tick),
  }
  // A wall that has just gone up or come down is dealt with first, so that the
  // saved game and this one go on from the same place.
  const saving = save || clockNow() - savedAt > AUTOSAVE
  if (saving) enclose()
  const due = sim.tick - stateAt
  if (!frame || save || due >= QUIET * speed || due < 0 || (dirty && due >= 2)) {
    s.stock = totals(s)
    s.alive = sim.count - sim.people
    for (let i = sim.people; i < sim.count; i++) if (sim.agents[i].dead) s.alive--
    msg.s = s
    stateAt = sim.tick
    dirty = false
  }
  if (saving) {
    savedAt = clockNow()
    const time = Date.now(),
      meta = summarise({ s, tick: sim.tick, time }),
      save = JSON.stringify({
        s,
        tick: sim.tick,
        bell: sim.noiseUntil,
        seed: sim.rand.state(),
        data: Array.from(sim.active),
        agents: sim.agents.slice(0, sim.count),
        time,
      }),
      parcel = (save) => postMessage({ tick: sim.tick, exiting, meta, save })
    if (packs) {
      // It follows on its own once it is packed, one after another so that an old
      // one never arrives last. Leaving waits for it.
      msg.exiting = false
      packing = packing.then(() => squeeze(save, time)).then(parcel, () => parcel(save))
    } else Object.assign(msg, { meta, save })
  }
  if (frame) {
    const { people, zombies } = spare.pop() || {
      people: new Float32Array(SURVIVORS * 4),
      zombies: new Float32Array(ZOMBIES * 4),
    }
    sim.snapshot(people, zombies)
    // Neither does what kind each zombie is, nor who has something in their hands.
    let sum = sim.count
    for (let z = sim.people; z < sim.count; z++) sum += sorts.indexOf(sim.agents[z].type) * (z * 7 + 1)
    if (sum !== mixture) {
      mixture = sum
      msg.breeds = new Float32Array(ZOMBIES)
      for (let z = sim.people; z < sim.count; z++)
        msg.breeds[z - sim.people] = Math.max(0, sorts.indexOf(sim.agents[z].type))
    }
    const arms = s.crew.map((c) => (fires(c.kit) ? 2 : armed(c.kit) ? 1 : 0)),
      held = arms.join('')
    if (held !== carried) {
      carried = held
      msg.arms = new Float32Array(SURVIVORS)
      msg.arms.set(arms)
    }
    if (sim.events.length) msg.events = sim.events.splice(0)
    Object.assign(msg, {
      frame: { people, zombies },
      people: sim.people,
      count: sim.count - sim.people,
      hunting: sim.hunting,
      fleeing: sim.fleeing,
    })
  }
  postMessage(msg)
}
// What somebody is seen to be doing, by the numbers in crowd.mjs: 1 for chopping,
// 2 for hammering, 3 for picking something up, and 4 for taking aim.
const strokes = { wood: 1, iron: 2, search: 3 }
function busy(i) {
  const a = sim.agents[i],
    j = s.jobs[i]
  if (a.stand) return fires(s.crew[i].kit) ? 4 : 0
  if (!j?.arrived || j.stalled || a.held > sim.tick || (s.care[i] && !s.care[i].hidden)) return 0
  if (j.op === 'gather') return strokes[kindOf(j.good)?.sound] || 3
  if (j.op === 'raise' || /^(wall|repair|bench|upgrade|sector|school|nursery|residence)/.test(j.op)) return 2
  if (/^(scavenge|strip|claim)/.test(j.op)) return 3
  return j.role === 'Blacksmith' || j.role === 'Carpenter' || j.role === 'Mechanic'
    ? 2
    : j.station != null
      ? 3
      : 0
}
// Which building a survivor has gone into, or -1 while they are out on the map.
function building(i) {
  const a = sim.agents[i]
  if (!s.hp[i] || a.dead || a.stand || a.held > sim.tick) return -1
  const x = sim.data[i * 9],
    y = sim.data[i * 9 + 1]
  const found = ai.map.within(x, y)
  if (found >= 0) return found
  const j = unwell(s, i) ? s.care[i] : s.jobs[i]
  if (!j && a.helping >= 0) return a.helping
  // Safe at a base's door counts as gone inside. Couriers are only passing.
  if (!a.safe) return -1
  if (a.escape) return a.escape.id
  return j?.arrived && j.op !== 'trade' ? j.id : -1
}
function headcount() {
  const counts = B.map(() => 0)
  for (let i = 0; i < sim.people; i++) {
    const at = (sim.agents[i].inside = building(i))
    if (at >= 0) counts[at]++
  }
  if (String(counts) !== String(s.inside)) {
    s.inside = counts
    dirty = true
  }
}
const standing = () =>
  s.hp.filter(Boolean).length * 100 + s.sites.filter((q) => q.wall && q.integrity > 0).length
function step() {
  const repeats = s.sleeping ? 30 : 1,
    calm = s.sleeping ? standing() : 0
  for (let n = 0; n < repeats; n++) {
    if ((sim.tick + 1 + s.clockOffset) % 10200 === 0) {
      const next = sim.tick + 1
      evolve(s, sim, false, next)
    }
    // The human controller moves every living survivor once, after combat.
    for (let i = 0; i < sim.people; i++) sim.agents[i].busy = true
    sim.advance()
    waves()
    evolve(s, sim)
    work()
    populationTick(s, sim, town, note)
    headcount()
    deeds()
    if (s.sleeping && (!daytime(sim.tick, s.clockOffset).night || !s.hp.some(Boolean))) {
      s.sleeping = false
      break
    }
    // Nobody sleeps through a wall coming down or a friend being killed.
    if (s.sleeping && standing() < calm) {
      s.sleeping = false
      note('Woken by trouble in the night')
      break
    }
  }
  // Falling asleep and waking are worth showing straight away.
  if (asleep !== !!s.sleeping) {
    asleep = !!s.sleeping
    dirty = true
  }
  sim.follow()
  send(false, true)
}
self.onmessage = ({ data: d }) => {
  if (d.frame) {
    if (spare.length < 2) spare.push(d.frame)
    return
  }
  if (d.start) {
    carried = ''
    mixture = -1
    stateAt = -Infinity
    start(d)
  }
  if (!sim) return
  if (d.settings && !d.start) {
    s.settings = structuredClone(d.settings)
    evolve(s, sim, true)
  }
  if (d.command) command(d.command)
  // The ringers need a minute to get their breath back.
  if (d.bell && sim.tick >= (s.bellAt || 0)) {
    sim.bell()
    s.bellAt = sim.noiseUntil + BELL_REST
  }
  let paused = false
  if (d.active !== undefined) {
    paused = active && !d.active
    active = d.active
    speed = d.speed || 1
    clearInterval(timer)
    if (active) timer = setInterval(step, 100 / speed)
  }
  // Save when asked and whenever play stops, but not on every button press.
  send(!!(d.save || d.start || d.exiting || (paused && clockNow() - savedAt > 1500)), !!d.start, d.exiting)
}
