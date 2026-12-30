import { nodes } from './layout.mjs'
import { daytime } from './economy.mjs'
import { protectedSite, perimeterJob as outside } from './rules.mjs'
import { terrain, distance } from './navigation.mjs'
import { workPoint, indoors } from './town.mjs'
import { armed as carries, nerve } from './kit.mjs'
const sq = (x, y) => x * x + y * y
const same = (a, b) => a && b && a[0] === b[0] && a[1] === b[1]

// This controller owns all human steps. Job records keep their original
// destination, materials and timers while a temporary escape path is active.
export function behaviour(sim, s, B, trees, road) {
  const map = terrain(B, trees)
  sim.sight = map.sight
  sim.ground = { clear: map.clear, plan: map.plan, road }
  const d = sim.data,
    sites = s.sites
  let clockAt = -1,
    dark = false
  function night() {
    if (clockAt !== sim.tick) {
      clockAt = sim.tick
      dark = daytime(sim.tick, s.clockOffset).night
    }
    return dark
  }
  const inRefuge = (i, j) =>
    j?.arrived && !outside(j) && (j === s.care[i] || j.op === 'hide' || protectedSite(sites[j.id]))
  const armed = (i) => !!s.hp[i] && !s.care[i] && carries(s.crew[i].kit)
  // One armed survivor still runs. Two or more together hold their ground, as
  // long as they are not hopelessly outnumbered.
  function backedUp(i, foes) {
    if (!armed(i)) return false
    const x = d[9 * i],
      y = d[9 * i + 1]
    let force = nerve(s.crew[i].kit),
      others = 0
    for (let k = 0; k < sim.people; k++)
      if (
        k !== i &&
        sq(d[9 * k] - x, d[9 * k + 1] - y) < 10 * 10 &&
        armed(k) &&
        map.sight(x, y, d[9 * k], d[9 * k + 1])
      ) {
        others++
        force += nerve(s.crew[k].kit)
      }
    return others > 0 && foes <= force
  }
  function observe(i, p, a, c) {
    const now = sim.tick
    c.known ??= []
    for (let k = 0; k < sites.length; k++) {
      if (!sites[k].owned) continue
      const b = B[k]
      if (sq(b.x - p[0], b.y - p[1]) > 16 * 16 || c.known.includes(k)) continue
      if (map.sight(...p, b.x, b.y, k)) c.known.push(k)
    }
    // On an errand people go round zombies, and run only when one is close or
    // after them. At work in the open, or with nothing to do, they leave sooner.
    const j = s.jobs[i] || s.care[i],
      errand = !!j?.route && !j.arrived && !a.escape,
      // Builders hold on longer when walls are down, or when two armed people are
      // there to look after them.
      urgent = outside(j) && ((j.op === 'repair' && !sites[j.id].integrity) || guarded(i, p)),
      chased = errand ? 10 : urgent ? 12 : 22,
      near = errand ? 6 : urgent ? 7 : j ? 11 : 20
    // A survivor may remember a threat around a corner for a few seconds.
    // Only visible positions refresh that memory.
    const seen = []
    let danger = false,
      closing = false,
      foes = 0
    for (let z = sim.people; z < sim.count; z++) {
      const enemy = sim.agents[z]
      if (enemy.dead || enemy.riseUntil) continue
      const k = z * 9,
        x = d[k],
        y = d[k + 1],
        dx = p[0] - x,
        dy = p[1] - y,
        r = sq(dx, dy)
      // Indoors they can only listen for one right outside.
      if (a.escape?.indoors) {
        if (r < (now - a.escape.until > 200 ? 5 : 8) ** 2) danger = closing = true
        continue
      }
      if (r > 34 * 34 || !map.sight(...p, x, y)) continue
      const vx = d[k + 2],
        vy = d[k + 3],
        speed = Math.hypot(vx, vy)
      const id = z - sim.people
      const approach = (dx * vx + dy * vy) / Math.sqrt(r + 0.01)
      const heading = approach > Math.max(0.28, speed * 0.52) || (enemy.mode === 3 && enemy.threat === i)
      if (r < 15 * 15) foes++
      if (r < 5.5 ** 2 || (r < chased * chased && heading)) danger = closing = true
      // Having just got away, slip past one that is not coming for them.
      else if (r < near * near && !a.escape && !(a.wary > now)) danger = true
      seen.push({ id, x, y, r, vx, vy, until: now + 36 })
    }
    for (const old of a.knownThreats || []) {
      if (old.until <= now || seen.some((k) => k.id === old.id) || map.sight(...p, old.x, old.y)) continue
      old.r = sq(p[0] - old.x, p[1] - old.y)
      seen.push(old)
    }
    const previous = a.knownThreats
    a.knownThreats = seen.sort((u, v) => u.r - v.r).slice(0, 8)
    a.observeAt = now + 4
    if (a.travel && a.knownThreats.some((e) => e.r < 30 * 30 && !previous?.some((old) => old.id === e.id)))
      a.travel.refresh = a.travel.check = now
    const sheltering = a.escape?.id >= 0 && protectedSite(sites[a.escape.id])
    const brave = danger && !sheltering && backedUp(i, foes)
    a.stand = brave && closing
    if (brave) {
      a.alarmUntil = 0
      if (a.escape) a.escape = a.travel = null
    } else if (danger) a.alarmUntil = now + 25
  }
  function prepare(i) {
    const a = sim.agents[i],
      c = s.crew[i]
    a.busy = true
    c.known ??= []
    const p = [d[i * 9], d[i * 9 + 1]]
    if (
      !a.observeAt ||
      sim.tick >= a.observeAt ||
      sim.tick + 5 < a.observeAt ||
      (outside(s.jobs[i]) && s.jobs[i].arrived && a.observeAt !== sim.tick + 4)
    )
      observe(i, p, a, c)
    return p
  }
  function closestDoor(id, p, z) {
    const options = map.doors[id]
    let best = Infinity,
      door = options[0]
    for (const q of options) {
      const score = distance(p, q) + 4 * map.danger(...q, z) + (map.clear(...p, ...q, true) ? 0 : 2)
      if (score < best) {
        door = q
        best = score
      }
    }
    return door
  }
  function path(j, i, id, point) {
    const a = sim.agents[i],
      p = prepare(i)
    const goal = point || closestDoor(id, p, a.knownThreats || [])
    Object.assign(j, { pos: p, route: [goal], gate: goal, destination: id })
    a.travel = null
  }
  function refuge(i, p, medical = false, exclude = -1) {
    const c = s.crew[i],
      z = sim.agents[i].knownThreats || []
    let best = Infinity,
      out = null
    for (const id of c.known) {
      const q = sites[id]
      if (!q?.owned || exclude === id) continue
      const goal = closestDoor(id, p, z)
      const defend = protectedSite(q)
      if (!medical && !defend && (map.danger(...goal, z) > 4 || distance(p, goal) < 6)) continue
      let score =
        distance(p, goal) +
        map.danger(...goal, z) * (defend ? 0.45 : 3) +
        towards(p, goal, z) -
        (defend ? 14 : 0)
      if (medical && defend && q.sector === 2 && !q.off) score -= 300
      if (score < best) {
        best = score
        out = { id, goal, score }
      }
    }
    return out
  }
  // How much nearer somewhere is to the closest zombie than they are now, in
  // metres. People go the other way unless there is nowhere else.
  const towards = (p, q, z) =>
    z.length ? Math.max(0, distance(p, [z[0].x, z[0].y]) - distance(q, [z[0].x, z[0].y])) : 0
  // The nearest house to duck into, if they can be through the door before
  // anything reaches it. Whoever loses sight of them there shambles past.
  function house(p, z, exclude = -1) {
    let out = null
    for (const b of B) {
      if (b.id === exclude || sites[b.id].threat || Math.hypot(b.x - p[0], b.y - p[1]) > 32) continue
      for (const goal of map.doors[b.id]) {
        const r = distance(p, goal)
        if (z.some((e) => Math.hypot(e.x - goal[0], e.y - goal[1]) < 5 + r * 0.62)) continue
        const score = r + map.danger(...goal, z) * 0.8 + 2 * towards(p, goal, z)
        if (score < (out?.score ?? 34)) out = { id: -1, house: b.id, goal, score, room: workPoint(b, r & 1) }
      }
    }
    return out
  }
  function medical(i) {
    const p = prepare(i)
    return refuge(i, p, true)?.id
  }
  function move(i, p, q, speed) {
    const k = i * 9,
      dx = q[0] - p[0],
      dy = q[1] - p[1],
      n = Math.hypot(dx, dy)
    const f = Math.min(1, speed / Math.max(0.00001, n))
    p[0] += dx * f
    p[1] += dy * f
    d[k] = p[0]
    d[k + 1] = p[1]
    d[k + 2] = dx * f * 10
    d[k + 3] = dy * f * 10
    return f === 1
  }
  // Two can stand where one would have to run. So armed people with nothing to do
  // look after whoever is out working on the walls, then stay with an armed
  // colleague who is outdoors, then with each other. Three to a wall and three to
  // a patrol, or the whole village would walk about in one crowd.
  function company(i, p) {
    const a = sim.agents[i]
    a.with = -1
    if (!armed(i)) return
    let best = 60,
      who = -1
    const taken = {}
    for (let k = 0; k < sim.people; k++)
      if (k !== i && s.hp[k] && !s.jobs[k] && sim.agents[k].with >= 0)
        taken[sim.agents[k].with] = (taken[sim.agents[k].with] || 0) + 1
    for (let k = 0; k < sim.people; k++) {
      const j = s.jobs[k],
        exposed = outside(j) && !s.care[k]
      if (k === i || !s.hp[k] || (!exposed && (sim.agents[k].safe || !armed(k)))) continue
      // The lowest numbered of an idle group leads, so they do not chase each other.
      if (!j && (k > i || sim.agents[k].with >= 0)) continue
      if (taken[k] >= (exposed ? 3 : 2)) continue
      const r = exposed ? distance(p, site(k, j)) * 0.4 : distance(p, [d[9 * k], d[9 * k + 1]]) + (j ? 0 : 12)
      if (r < best) {
        best = r
        who = k
      }
    }
    if (who < 0) return
    a.with = who
    return outside(s.jobs[who]) ? site(who, s.jobs[who]) : [d[9 * who], d[9 * who + 1]]
  }
  // The gate they will be working at, rather than wherever they have run to.
  const site = (k, j) => (j.gate || map.doors[j.id][0]).slice()
  const guarded = (i, p) => {
    let n = 0
    for (let k = 0; k < sim.people; k++)
      if (k !== i && armed(k) && sq(d[9 * k] - p[0], d[9 * k + 1] - p[1]) < 9 * 9) n++
    return n > 1
  }
  const homely = (i) => s.crew[i].known.filter((id) => sites[id]?.owned && protectedSite(sites[id]))
  function fieldTarget(i, p, z) {
    let best = Infinity,
      goal = null
    // Until there is a base, that is wherever their supplies are.
    const safe = homely(i),
      homes = (safe.length ? safe : [s.cache]).map((id) => B[id])
    // Roam between connected parts of the village, not random distant sites,
    // and never far from somewhere safe once there is such a place.
    for (const q of nodes) {
      const r = distance(p, q)
      if (r < 9 || r > 52) continue
      const home = Math.min(...homes.map((b) => Math.hypot(b.x - q[0], b.y - q[1])))
      const score = r * 0.17 + sim.rand() * 12 + map.danger(...q, z) * 4 + Math.max(0, home - 22) * 0.5
      if (score < best) {
        best = score
        goal = q
      }
    }
    return goal || nodes[0]
  }
  function unsafe(p, route, z) {
    if (!z.length) return false
    let a = p,
      left = 13
    for (const b of route) {
      if (left <= 0) break
      for (const e of z) {
        const dx = b[0] - a[0],
          dy = b[1] - a[1]
        const t = Math.max(0, Math.min(1, ((e.x - a[0]) * dx + (e.y - a[1]) * dy) / (sq(dx, dy) + 0.0001)))
        const x = a[0] + dx * t,
          y = a[1] + dy * t
        if (sq(x - e.x, y - e.y) < 8 * 8 && map.sight(x, y, e.x, e.y)) return true
      }
      left -= distance(a, b)
      a = b
    }
    return false
  }
  let plans = 0,
    plansAt = -1
  function turn(first) {
    if (plansAt !== sim.tick) {
      plansAt = sim.tick
      plans = 0
    }
    return plans++ < (first ? 6 : 3)
  }
  function walk(i, j, speed) {
    const a = sim.agents[i],
      c = s.crew[i],
      t = sim.tick
    const p = prepare(i),
      z = a.knownThreats || []
    const k = 9 * i
    const sheltered = inRefuge(i, j)
    if (j?.arrived && !j.route.length && sheltered) {
      c.intent = ''
      a.escape = null
      a.mode = 0
      a.safe = true
      return false
    }
    if (a.held > t) {
      // A zombie has hold of them.
      a.mode = 1
      a.safe = false
      a.travel = null
      d.fill(0, k + 2, k + 5)
      c.intent = 'Grabbed by a zombie'
      return true
    }
    if (a.stand) {
      // Hold position. The combat step swings or shoots when they come in range.
      a.mode = 0
      a.safe = false
      d.fill(0, k + 2, k + 5)
      c.intent = 'Standing ground'
      return true
    }
    if (t % 4 === i % 4) {
      const r = road(p)
      a.a = r.a
      a.b = r.b
      a.progress = r.t
    }
    if (j && j.gate == null && (j.route.length || outside(j))) {
      // Convert an in-flight route from the old shortest-road format.
      const pickup = s.drops.find((v) => v.key === j.pickup)?.pos
      j.arrived = false
      path(j, i, j.cargo ? j.to : j.collectVehicle ? j.garage : j.id, pickup)
      if (indoors(j)) j.route.push(workPoint(B[j.id], j.station ?? 1))
    }
    if (j) j.destination ??= j.cargo ? j.to : j.collectVehicle ? j.garage : j.id
    const reached = j && !j.route.length && !j.pickup
    const protectedGoal =
      reached && j.destination != null && protectedSite(sites[j.destination]) && !outside(j)
    const alarm = a.alarmUntil > t && !protectedGoal
    if (protectedGoal) a.escape = null
    if (
      alarm &&
      (!a.escape ||
        (t >= a.escape.until && !a.escape.indoors && (a.escape.id < 0 || !protectedSite(sites[a.escape.id]))))
    ) {
      const skip = outside(j) ? j.id : -1,
        known = refuge(i, p, false, skip),
        near = house(p, z, skip)
      const escape = (known && near ? (near.score < known.score ? near : known) : known || near) || {
        id: -1,
        goal: map.plan(p, null, z).at(-1) || p.slice(),
      }
      a.escape = { ...escape, until: t + 32 }
      if (j && (j.arrived || !j.route.length || indoors(j))) {
        j.gate ??= j.pos.slice()
        j.route = [j.gate]
        if (indoors(j)) j.route.push(workPoint(B[j.id], j.station ?? 1))
        j.arrived = false
      }
      if (outside(j)) j.evacuated = true
      a.travel = null
    }
    if (a.escape) {
      const e = a.escape
      if (
        j &&
        e.id >= 0 &&
        e.id === j.destination &&
        !outside(j) &&
        !j.pickup &&
        distance(e.goal, p) < 0.15 &&
        protectedSite(sites[e.id])
      ) {
        j.gate = e.goal
        j.route = indoors(j) ? [workPoint(B[e.id], j.station ?? 1)] : []
        j.pos = p
        a.escape = null
        a.travel = null
      } else if (!alarm && !e.rest && (e.id < 0 || distance(e.goal, p) < 0.15 || t > e.until + 45)) {
        a.escape = null
        a.travel = null
      } else if (e.id >= 0 && !sites[e.id]?.owned) {
        a.escape = null
        a.travel = null
      }
    }
    // After dark, people with nothing to do go indoors.
    if (a.escape?.rest && (j || !night())) a.escape = a.travel = null
    else if (a.escape?.rest && alarm) delete a.escape.rest
    if (!a.escape && !j && !alarm && night()) {
      const base = refuge(i, p),
        home = base && protectedSite(sites[base.id]) ? base : house(p, z)
      if (home) a.escape = { ...home, until: t, rest: true }
    }
    const flee = a.escape,
      rest = flee?.rest
    if (flee && !rest) a.wary = t + 120
    a.mode = flee && !rest ? 1 : 0
    a.speed = rest ? speed * 10 : flee ? (j ? Math.max(5.6, speed * 10) : 4.1) : speed * 10
    a.safe = false
    d.fill(0, k + 2, k + 5)
    if (!flee && j && !j.route.length) {
      a.travel = null
      c.intent = ''
      delete j.evacuated
      if (!j.pickup && sites[j.destination]?.owned && !c.known.includes(j.destination))
        c.known.push(j.destination)
      return false
    }
    if (!flee && !j) {
      if (a.company && t % 15 === i % 15) a.patrol = a.company = null
      if (!a.patrol) {
        a.company = company(i, p)
        a.patrol = a.company || fieldTarget(i, p, z)
      }
      if (a.company && distance(p, a.patrol) < 4) {
        c.intent = 'Keeping watch'
        return true
      }
    }
    // A blocked front entrance must not strand a job when the rear is clear.
    if (
      !flee &&
      j &&
      !j.pickup &&
      z.length &&
      same(j.route[0], j.gate) &&
      t % 10 === i % 10 &&
      map.danger(...j.gate, z) >= 5
    ) {
      const door = closestDoor(j.destination, p, z)
      if (map.danger(...door, z) + 2 < map.danger(...j.gate, z)) j.route[0] = j.gate = door
    }
    const goal = flee ? flee.goal : j ? j.route[0] : a.patrol
    const inside = flee ? flee.indoors : indoors(j) && !same(goal, j.gate)
    const remaining = distance(p, goal)
    let nav = a.travel
    if (flee?.room && !flee.indoors && remaining < 0.16) {
      flee.goal = flee.room
      flee.indoors = true
      // Long enough to listen at the door before going out again.
      if (!rest) a.alarmUntil = Math.max(a.alarmUntil || 0, t + 15)
      a.travel = null
      return true
    }
    if (flee && remaining < 0.16) {
      a.safe = flee.indoors || (flee.id >= 0 && !!protectedSite(sites[flee.id]))
      c.intent = rest
        ? 'Indoors for the night'
        : flee.id >= 0
          ? 'Sheltering at ' + (flee.id + 1)
          : flee.indoors
            ? 'Hiding in ' + (flee.house + 1)
            : 'In cover'
      return true
    }
    const lost = nav && !nav.steps.length && remaining > 0.1
    // No way through just now. Look again in a moment, not on every tick.
    if (lost && same(nav.goal, goal) && t < nav.retry && !(z[0]?.r < 6 * 6)) {
      c.intent = flee ? 'In cover' : 'Waiting for a clear path'
      return true
    }
    if (!nav || !same(nav.goal, goal) || lost || t >= nav.check) {
      const initial = !nav || !same(nav.goal, goal) || !nav.steps.length
      const replan = initial || unsafe(p, nav.steps, z) || (z.length && t >= nav.refresh)
      // Route finding is shared out, so a crowd changing its mind at once does
      // not hold up the tick. Anyone without a route waits a moment for theirs.
      if (replan && !turn(initial || flee)) {
        if (initial) return true
        nav.check = t + 1
      } else if (replan) {
        let steps = inside ? [goal] : map.plan(p, goal, z, !!j?.motor),
          aside = false
        if (!steps.length && remaining <= 0.1) steps = [goal]
        if (flee && steps.length && z.length) {
          const close = z[0],
            next = steps[0]
          if (
            sq(next[0] - close.x, next[1] - close.y) < sq(p[0] - close.x, p[1] - close.y) - 1 &&
            close.r < 100
          ) {
            const cover = map.plan(p, null, z)
            if (cover.length) {
              steps = cover
              aside = true
            }
          }
        }
        nav = a.travel = {
          goal,
          steps,
          check: t + 7,
          refresh: t + 26,
          retry: steps.length && !aside ? 0 : t + 12,
          detour: !!z.length,
        }
      } else nav.check = t + 6
    }
    const target = nav.steps[0]
    const rush = a.speed / 10
    const stalled =
      !target ||
      (!flee &&
        !inside &&
        z.some((e) => sq(target[0] - e.x, target[1] - e.y) < 4.7 ** 2 && map.sight(...target, e.x, e.y)))
    c.intent = stalled
      ? 'Waiting for a clear path'
      : flee
        ? rest
          ? 'Going indoors'
          : flee.id >= 0
            ? 'Retreating to ' + (flee.id + 1)
            : flee.room
              ? 'Running to hide in ' + (flee.house + 1)
              : 'Seeking cover'
        : nav.detour && z.length
          ? 'Avoiding zombies'
          : !j
            ? 'Scouting'
            : ''
    if (stalled) {
      nav.check = t + 5
      return true
    }
    if (move(i, p, target, rush)) {
      nav.steps.shift()
      if (!nav.steps.length && distance(p, goal) < 0.1) {
        a.travel = null
        if (!flee) {
          if (j) j.route.shift()
          else a.patrol = null
        }
      }
    }
    if (j) j.pos = p
    return true
  }
  return { path, walk, medical, map, prepare }
}
