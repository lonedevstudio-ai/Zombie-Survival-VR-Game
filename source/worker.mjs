import { yards, yardAt, beside, within, crossing, gate } from './yards.mjs'
import { initialise, evolve, populationTick } from './chronicle.mjs'
import { behaviour } from './behaviour.mjs'
import { combat } from './combat.mjs'
import { VillageSim } from './sim.mjs'
import { nodes, edges, SURVIVORS, ZOMBIES, randomSeed } from './layout.mjs'
import {
  daytime,
  legacyOffset,
  populationLimit,
  levels,
  initial,
  neighbours,
  refill,
  nest,
  names,
  title,
} from './economy.mjs'
import { migrate, totals, credit, skill, protectedSite, unwell, reveal, afield } from './rules.mjs'
import { settlement, workPoint, indoors, leaveGroup } from './town.mjs'
import { slug } from './catalog.mjs'
import { equip, hands, armed, fires } from './kit.mjs'
import { summarise } from './advice.mjs'
import { mourn, BESIDE } from './mindset.mjs'
let town,
  ai,
  fights,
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
function road(p) {
  let best = Infinity,
    out
  for (const [a, b] of edges) {
    const [x, y] = nodes[a],
      dx = nodes[b][0] - x,
      dy = nodes[b][1] - y,
      t = Math.max(0, Math.min(1, ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy))),
      q = [x + t * dx, y + t * dy]
    if (dist(q, p) < best) {
      best = dist(q, p)
      out = { a, b, q, t }
    }
  }
  return out
}
function start(d) {
  B = d.buildings
  footing = null
  near = neighbours(B)
  // The street corner closest to each building.
  streets = B.map((b) =>
    nodes.reduce((k, q, i) => (dist(q, [b.x, b.y]) < dist(nodes[k], [b.x, b.y]) ? i : k), 0),
  )
  const people = d.save?.s.hp.length || levels[d.level].people,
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
    stock: { ...initial, Water: 14, Fuel: 2, Melee: Math.floor(people / 4) },
    salt: Date.now() % 9973,
    sites: B.map((b, id) => ({ sector: -1, wall: 0, threat: nest(id) })),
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
      for (let n = 0; n < 400 && best < 0; n++) {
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
  // How much a building holds depends on its size, and on the village.
  s.salt ??= 0
  s.sites.forEach((q, id) => (q.size = Math.round(B[id].w * B[id].h)))
  migrate(s)
  initialise(s, sim, d.settings)
  // A few people set out with something in their hands.
  if (!d.save)
    for (let i = 0; i < levels[d.level].armed; i++) s.crew[i].kit = { hand: ['Melee', hands.Melee.uses] }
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
  })
  fights = combat(s, B, sim, {
    note,
    lost,
    town,
    // With nobody left in there, it finds its way out of the door.
    leave: (id) => rise(...ai.map.doors[id][0], 1),
  })
  town.utilities(false)
  beckon()
  s.limit = populationLimit(s.level, sim.tick, s.clockOffset)
  s.nextSpawn ??= sim.tick
  fenced = undefined
  enclose()
  headcount()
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
  const { blocked, idx, nearest, links } = ai.map
  if (!footing.open) {
    const from = nearest(nodes[0]),
      open = (footing.open = new Set([from]))
    for (const k of open) for (const n of links[k]) open.add(n)
  }
  let at = null
  for (const far of [0.45, 0.9, 1.5])
    for (let n = 0; n < 12 && !at; n++) {
      const a = (n * Math.PI) / 6,
        // Trees are walked up to. Everything else is low enough to stand by.
        r = (spot.kind === 'tree' ? 0.7 : spot.r * 0.8) + far,
        p = [spot.x + r * Math.cos(a), spot.y + r * Math.sin(a)]
      if (!blocked[idx(...p)] && footing.open.has(nearest(p))) at = p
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
function rise(x, y, delay, onRoad) {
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
    if ((a === 6 && b === 7) || (a === 18 && b === 19)) continue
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
  } else rise(sim.data[k], sim.data[k + 1], 100)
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
    if (j?.pickup) {
      const drop = s.drops.find((x) => x.key === j.pickup)
      drop.assigned = null
      drop.auto = sim.tick + 50
    }
    if (j?.cost) credit(s.sites[j.id].local, j.cost)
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
    cap = populationLimit(s.level, t, s.clockOffset)
  if (cap !== s.limit) {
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
    const [a, b] = edges[Math.floor(sim.rand() * edges.length)]
    if ((a === 6 && b === 7) || (a === 18 && b === 19)) continue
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
// Keep the fences, the gates and the ways round them up to date.
let fenced
function enclose() {
  const key = s.sites.flatMap((q, id) => (protectedSite(q) ? [id] : [])).join()
  if (key === fenced) return
  fenced = key
  const was = JSON.stringify(s.yards)
  s.yards = yards(s.sites, near, B)
  ai.map.fence(s.yards, (a, b) => {
    for (const v of s.yards)
      for (let i = 0; i < v.line.length; i++) {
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
  })
  const over = []
  edges.forEach(([u, v], k) => {
    for (const { line } of s.yards)
      line.forEach((a, i) => {
        const t = crossing(nodes[u], nodes[v], a, line[(i + 1) % line.length])
        if (t >= 0) over.push([k, t])
      })
  })
  sim.block(over)
  footing = null
  // A saved game carries on exactly as it was.
  if (JSON.stringify(s.yards) === was) return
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
      continue
    }
    a.trail = a.last_ = null
    a.yard = undefined
    const v = s.yards[yardAt(s.yards, sim.data[k], sim.data[k + 1])]
    if (!v || a.dead) continue
    // Nobody fences zombies in. They are driven out as it goes up.
    const { at } = beside(v.line, sim.data[k], sim.data[k + 1]),
      dx = at[0] - sim.data[k],
      dy = at[1] - sim.data[k + 1],
      n = Math.hypot(dx, dy) || 1
    sim.data[k] = at[0] + (dx / n) * 1.6
    sim.data[k + 1] = at[1] + (dy / n) * 1.6
    a.free = true
    a.from = [sim.data[k], sim.data[k + 1]]
  }
  dirty = true
}
function beckon() {
  sim.beacons = B.flatMap((b, id) => (protectedSite(s.sites[id]) ? [streets[id]] : []))
  sim.pull = daytime(sim.tick, s.clockOffset).night ? 0.55 : 0.12
}
function work() {
  const d = sim.data,
    t = sim.tick
  enclose()
  town.tick()
  for (const drop of s.drops) if (drop.auto <= t) recover(drop)
  if (t % 50 === 0) beckon()
  fights.tick()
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
          const item = supply(
            care.sick
              ? ['Medkits', 'Antibiotics', 'Medicine']
              : ['SurgicalKits', 'Medkits', 'Splints', 'Bandages'],
          )
          care.until = t + Math.ceil(((clinic ? 80 : 140) * (item ? 0.6 : 1)) / factor)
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
          const med = supply(['Suppressants', 'Treatments', 'Antibiotics', 'Medicine', 'Disinfectant'])
          if (med) {
            care.treated = med
            const delay = {
              Suppressants: 15,
              Treatments: 35,
              Antibiotics: 60,
              Medicine: 130,
              Disinfectant: 220,
            }[med]
            care.until = Math.min(care.until, t + Math.ceil(delay / factor))
          }
        }
        if (t < care.until) return
        s.hp[i] = Math.min(100, Math.max(60, s.hp[i]) + 40)
        s.care[i] = null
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
      (agent.hurt > t ? 0.21 : 0.48) *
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
let savedAt = 0,
  stateAt = -Infinity,
  pace = '',
  carried = '',
  asleep = false
const clockNow = () => performance.now()
function send(save = false, frame = false, exiting = false) {
  const msg = {
    exiting,
    tick: sim.tick,
    bell: Math.max(0, sim.noiseUntil - sim.tick),
    rest: Math.max(0, (s.bellAt || 0) - sim.tick),
  }
  const due = sim.tick - stateAt
  if (!frame || save || due >= QUIET * speed || due < 0 || (dirty && due >= 2)) {
    s.stock = totals(s)
    s.alive = sim.count - sim.people
    for (let i = sim.people; i < sim.count; i++) if (sim.agents[i].dead) s.alive--
    msg.s = s
    stateAt = sim.tick
    dirty = false
  }
  if (save || clockNow() - savedAt > AUTOSAVE) {
    savedAt = clockNow()
    const time = Date.now()
    msg.meta = summarise({ s, tick: sim.tick, time })
    msg.save = JSON.stringify({
      s,
      tick: sim.tick,
      bell: sim.noiseUntil,
      seed: sim.rand.state(),
      data: Array.from(sim.active),
      agents: sim.agents.slice(0, sim.count),
      time,
    })
  }
  if (frame) {
    const { people, zombies } = spare.pop() || {
      people: new Float32Array(SURVIVORS * 4),
      zombies: new Float32Array(ZOMBIES * 4),
    }
    sim.snapshot(people, zombies)
    // Walking speed only changes at dawn or when a new zombie climbs out.
    let sum = 0
    for (let z = sim.people; z < sim.count; z++) sum += (sim.agents[z].baseSpeed || 1) * (z + 1)
    const key = [sim.people, sim.count, sim.zombieSpeed, sum].join()
    if (key !== pace) {
      pace = key
      msg.pace = new Float32Array(ZOMBIES)
      for (let z = sim.people; z < sim.count; z++)
        msg.pace[z - sim.people] = sim.zombieSpeed * (sim.agents[z].baseSpeed || 1)
    }
    // Who has something in their hands changes seldom, too.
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
// Which building a survivor has gone into, or -1 while they are out on the map.
function building(i) {
  const a = sim.agents[i]
  if (!s.hp[i] || a.dead || a.stand || a.held > sim.tick) return -1
  const x = sim.data[i * 9],
    y = sim.data[i * 9 + 1]
  const found = B.findIndex((b) => {
    const u = (x - b.x) * Math.cos(b.angle) + (y - b.y) * Math.sin(b.angle),
      v = (y - b.y) * Math.cos(b.angle) - (x - b.x) * Math.sin(b.angle)
    return Math.abs(u) < b.w / 2 && Math.abs(v) < b.h / 2
  })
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
  send(false, true)
}
self.onmessage = ({ data: d }) => {
  if (d.frame) {
    if (spare.length < 2) spare.push(d.frame)
    return
  }
  if (d.start) {
    pace = carried = ''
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
