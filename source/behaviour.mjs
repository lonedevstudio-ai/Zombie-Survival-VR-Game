import { nodes, W, H, ZOMBIES } from './layout.mjs'
import { daytime, names, levels, title, BITE_DAMAGE } from './economy.mjs'
import {
  protectedSite,
  perimeterJob,
  afield,
  outdoors as outside,
  groupOf,
  unwell,
  homeOf,
} from './rules.mjs'
import { terrain, distance } from './navigation.mjs'
import { workPoint, indoors } from './town.mjs'
import { armed as carries, nerve, stops } from './kit.mjs'
import { yardAt, crossing } from './yards.mjs'
import { LAST_STAND } from './mindset.mjs'
// The fastest anyone can go without being heard, in metres a second, and how far
// off running feet are heard.
const QUIET = 3.4
export const STEPS_HEARD = 9
// How far along the way ahead they keep checking for zombies, in metres.
const LOOK = 13
// How far from the main settlement people still run for it.
const HOME_REACH = 45
const sq = (x, y) => x * x + y * y
const same = (a, b) => a && b && a[0] === b[0] && a[1] === b[1]

// This controller owns all human steps. Job records keep their original
// destination, materials and timers while a temporary escape path is active.
export function behaviour(sim, s, B, trees, road) {
  const map = terrain(B, trees)
  sim.sight = map.sight
  // People can open a gate, and zombies cannot.
  sim.ground = { clear: map.shut, walk: map.clear, prowl: map.prowl, road, fence }
  const d = sim.data,
    sites = s.sites
  const called = (id) => title(id, sites[id])
  // A zombie that makes for a place behind a fence ends up against the wood on its own
  // side, where the way there is barred, and not every one of them at the same post.
  function fence(h, i, p, q) {
    const n = yardAt(s.yards, q[0], q[1])
    if (n < 0 || n === h.yard) return null
    const { line } = s.yards[n]
    let best = Infinity,
      side = -1
    for (let k = 0; k < line.length; k++) {
      const t = crossing(p, q, line[k], line[(k + 1) % line.length])
      if (t < 0 || t >= best) continue
      best = t
      side = k
    }
    if (side < 0) return null
    const a = line[side],
      b = line[(side + 1) % line.length],
      len = distance(a, b),
      dx = (b[0] - a[0]) / len,
      dy = (b[1] - a[1]) / len,
      at = (p[0] + (q[0] - p[0]) * best - a[0]) * dx + (p[1] + (q[1] - p[1]) * best - a[1]) * dy,
      u = Math.max(Math.min(0.7, len / 2), Math.min(len - 0.7, at + ((i % 5) - 2) * 1.5))
    return [a[0] + dx * u + dy * 0.9, a[1] + dy * u - dx * 0.9]
  }
  let clockAt = -1,
    dark = false
  function night() {
    if (clockAt !== sim.tick) {
      clockAt = sim.tick
      dark = daytime(sim.tick, s.clockOffset).night
    }
    return dark
  }
  // Free people wait indoors at the main settlement, all day and not only at night.
  const homing = () => (s.habits.stay || s.habits.lock) && homeOf(s) >= 0
  // Within reach of home, they get behind its doors instead of standing to fight.
  const hides = (p) => {
    const id = s.habits.hide ? homeOf(s) : -1
    return id >= 0 && Math.hypot(B[id].x - p[0], B[id].y - p[1]) < HOME_REACH
  }
  const inRefuge = (i, j) =>
    j?.arrived && !outside(j) && (j === s.care[i] || j.op === 'hide' || protectedSite(sites[j.id]))
  // Somebody with a weapon and still up to using it. The bitten finish what they
  // started before they go home, unless about two more bites would kill them.
  const bite = (i) =>
    (night() ? 2 : 1) * BITE_DAMAGE * levels[s.level].damage * s.evolution.damage * (1 - stops(s.crew[i].kit))
  const armed = (i) => carries(s.crew[i].kit) && !s.care[i]?.arrived && s.hp[i] > Math.min(90, 2.2 * bite(i))
  // Everyone of one kind within ten metres and in plain sight.
  function beside(i, kind) {
    const x = d[9 * i],
      y = d[9 * i + 1],
      out = []
    for (let k = 0; k < sim.people; k++)
      if (
        k !== i &&
        !sim.agents[k].safe &&
        sq(d[9 * k] - x, d[9 * k + 1] - y) < 10 * 10 &&
        kind(k) &&
        map.sight(x, y, d[9 * k], d[9 * k + 1])
      )
        out.push(k)
    return out
  }
  // People make up their minds once each time they meet trouble, and those side by
  // side are of one mind.
  const thinking = (k, what) => sim.agents[k].mood?.until > sim.tick && sim.agents[k].mood[what] !== undefined
  function decide(i, what, chance, friends) {
    const a = sim.agents[i],
      heard = friends.find((k) => thinking(k, what))
    if (!(a.mood?.until > sim.tick)) a.mood = {}
    a.mood.until = sim.tick + 80
    a.mood[what] ??=
      heard !== undefined ? sim.agents[heard].mood[what] : chance >= 1 || (chance > 0 && sim.rand() < chance)
    return a.mood[what]
  }
  // Armed people stand while the odds are fair, as far as earlier fights have left
  // them the nerve. What those taught them is in `s.mind`.
  function brave(i, foes) {
    if (!armed(i)) return false
    const friends = beside(i, armed)
    if (foes > friends.reduce((n, k) => n + nerve(s.crew[k].kit), nerve(s.crew[i].kit))) return false
    if (friends.length) return decide(i, 'together', s.mind.together, friends)
    // Whoever has just run from a fight with a friend does not turn round alone.
    return !(thinking(i, 'together') && !sim.agents[i].mood.together) && decide(i, 'alone', s.mind.alone, [])
  }
  // Is every way out walled off, or sure to be cut off before they are through?
  function cornered(p, z) {
    const near = z.filter((e) => e.r < 14 * 14)
    for (let n = 0; n < 16; n++) {
      const x = Math.cos((n * Math.PI) / 8),
        y = Math.sin((n * Math.PI) / 8),
        q = [p[0] + 7 * x, p[1] + 7 * y]
      if (q[0] < 2 || q[1] < 2 || q[0] > W - 2 || q[1] > H - 2 || !map.clear(...p, ...q, true)) continue
      const open = near.every((e) => {
        const ex = e.x - p[0],
          ey = e.y - p[1]
        // One at arm's length only bars the way past itself. Any other can run to
        // meet them.
        if (e.r < 2.5 * 2.5) return x * ex + y * ey < 0.25 * Math.sqrt(e.r)
        return [2, 4.5, 7].every((r) => Math.hypot(r * x - ex, r * y - ey) > 1.9 + r * 0.7)
      })
      if (open) return false
    }
    // A door only helps if it is close enough to make a dash for.
    const door = house(p, z)
    return !door || distance(p, door.goal) > 8
  }
  // Every zombie that is up, once a tick. They do not move while people do.
  const crowd = { at: -1, list: [], xs: new Float64Array(ZOMBIES), ys: new Float64Array(ZOMBIES) }
  function about() {
    if (crowd.at === sim.tick && crowd.people === sim.people) return crowd
    crowd.at = sim.tick
    crowd.people = sim.people
    crowd.list.length = 0
    for (let z = sim.people; z < sim.count; z++) {
      const enemy = sim.agents[z]
      if (enemy.dead || enemy.riseUntil) continue
      const n = crowd.list.push(z) - 1
      crowd.xs[n] = d[z * 9]
      crowd.ys[n] = d[z * 9 + 1]
    }
    return crowd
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
    const j = s.jobs[i] || (unwell(s, i) ? s.care[i] : null),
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
    const { list, xs, ys } = about(),
      // Fog hides zombies as well.
      look = 34 * (sim.lookout ?? 1)
    for (let n = 0; n < list.length; n++) {
      const x = xs[n],
        y = ys[n],
        dx = p[0] - x,
        dy = p[1] - y,
        r = dx * dx + dy * dy
      if (r > look * look) continue
      const z = list[n],
        k = z * 9,
        enemy = sim.agents[z]
      // On the far side of a fence they are behind. Nobody at work minds those,
      // but whoever is on the way out would like to know.
      const out = a.yard >= 0 && enemy.yard !== a.yard
      // Indoors they can only listen for one right outside.
      if (a.escape?.indoors) {
        if (r < (now - a.escape.until > 200 ? 5 : 8) ** 2) danger = closing = true
        continue
      }
      if (!map.sight(...p, x, y)) continue
      const vx = d[k + 2],
        vy = d[k + 3],
        speed = Math.hypot(vx, vy)
      const id = z - sim.people
      const approach = (dx * vx + dy * vy) / Math.sqrt(r + 0.01)
      const heading = approach > Math.max(0.28, speed * 0.52) || (enemy.mode === 3 && enemy.threat === i)
      if (!(j && out)) {
        if (r < 15 * 15) foes++
        if (r < 5.5 ** 2 || (r < chased * chased && heading)) danger = closing = true
        // Having just got away, slip past one that is not coming for them.
        else if (r < near * near && !a.escape && !(a.wary > now)) danger = true
      }
      seen.push({ id, x, y, r, vx, vy, until: now + 36, ...(out ? { out } : {}) })
    }
    for (const old of a.knownThreats || []) {
      if (old.until <= now || seen.some((k) => k.id === old.id) || map.sight(...p, old.x, old.y)) continue
      old.r = sq(p[0] - old.x, p[1] - old.y)
      seen.push(old)
    }
    const previous = a.knownThreats
    a.knownThreats = seen.sort((u, v) => u.r - v.r).slice(0, 8)
    // Out in the open they never stop looking. Otherwise a few look on each tick.
    a.observeAt = now + (outside(j) && j.arrived ? 1 : 4 - ((now + i) % 4))
    if (a.travel && a.knownThreats.some((e) => e.r < 30 * 30 && !previous?.some((old) => old.id === e.id)))
      a.travel.refresh = a.travel.check = now
    const sheltering = a.escape?.id >= 0 && protectedSite(sites[a.escape.id])
    let holds = danger && !sheltering && !hides(p) && brave(i, foes)
    // With nowhere left to run, everyone there may turn and fight, armed or not.
    a.last =
      danger &&
      !holds &&
      !a.escape?.indoors &&
      a.knownThreats[0]?.r < 8 * 8 &&
      !(sheltering && distance(p, a.escape.goal) < 4) &&
      cornered(p, a.knownThreats) &&
      decide(
        i,
        'last',
        LAST_STAND,
        beside(i, (k) => s.hp[k]),
      )
    holds ||= a.last
    a.stand = holds && (closing || a.last)
    if (holds) {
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
    if (!a.observeAt || sim.tick >= a.observeAt || sim.tick + 5 < a.observeAt) observe(i, p, a, c)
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
  // The zombies they know of, but for those that a fence keeps off them.
  const beyond = (a, behind = a.yard >= 0) => {
    const all = a.knownThreats || []
    return behind ? all.filter((e) => !e.out) : all
  }
  function refuge(i, p, medical = false, exclude = -1) {
    const c = s.crew[i],
      a = sim.agents[i],
      // Whoever is behind a fence already does not leave it for another one.
      home = !medical && s.yards?.[a.yard]?.ids,
      z = beyond(a, home?.length)
    let best = Infinity,
      out = null
    for (const id of home?.length ? home : c.known) {
      const q = sites[id]
      if (!q?.owned || exclude === id) continue
      const goal = closestDoor(id, p, z)
      const defend = protectedSite(q)
      if (!medical && !defend && (map.danger(...goal, z) > 4 || distance(p, goal) < 6)) continue
      let score =
        distance(p, goal) +
        map.danger(...goal, z) * (defend ? 0.45 : 3) +
        towards(p, goal, z) -
        (defend ? 14 : 0) -
        (id === s.hub && defend ? 12 : 0)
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
      if (b.absent || b.id === exclude || sites[b.id].threat || Math.hypot(b.x - p[0], b.y - p[1]) > 32)
        continue
      for (const goal of map.doors[b.id]) {
        const r = distance(p, goal)
        if (z.some((e) => Math.hypot(e.x - goal[0], e.y - goal[1]) < 5 + r * 0.62)) continue
        const score = r + map.danger(...goal, z) * 0.8 + 2 * towards(p, goal, z)
        if (score < (out?.score ?? 34)) out = { id: -1, house: b.id, goal, score, room: workPoint(b, r & 1) }
      }
    }
    return out
  }
  // Or somebody else who is armed, so that two can turn and fight where one could
  // not. Nobody runs to a friend who is running too.
  function ally(i, p, z) {
    if (!armed(i) || (thinking(i, 'together') && !sim.agents[i].mood.together)) return null
    const foes = z.filter((e) => e.r < 15 * 15).length
    let out = null
    for (let k = 0; k < sim.people; k++) {
      if (k === i || !armed(k) || sim.agents[k].safe) continue
      if (thinking(k, 'together') && !sim.agents[k].mood.together) continue
      const goal = [d[9 * k], d[9 * k + 1]],
        r = distance(p, goal)
      if (r < 8 || r > 45 || foes > nerve(s.crew[i].kit) + nerve(s.crew[k].kit)) continue
      // Better than any house, unless the friend is much further off.
      const score = r * 0.8 + map.danger(...goal, z) + 2 * towards(p, goal, z) - 12
      if (score < (out?.score ?? 28)) out = { id: -1, goal, ally: k, score }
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
  // run to help an armed friend in trouble, look after whoever is out working on
  // the walls, then stay with an armed colleague who is outdoors, then with each
  // other. Three to a wall and three to a patrol, or the whole village would walk
  // about in one crowd.
  function company(i, p) {
    const a = sim.agents[i]
    a.with = -1
    a.hurry = false
    if (!armed(i)) return
    let best = 60,
      who = -1
    const taken = {}
    for (let k = 0; k < sim.people; k++)
      if (k !== i && s.hp[k] && !s.jobs[k] && sim.agents[k].with >= 0)
        taken[sim.agents[k].with] = (taken[sim.agents[k].with] || 0) + 1
    for (let k = 0; k < sim.people; k++) {
      const j = s.jobs[k],
        b = sim.agents[k],
        exposed = outside(j) && !unwell(s, k)
      if (k === i || !s.hp[k] || (!exposed && (b.safe || !armed(k)))) continue
      const away = distance(p, [d[9 * k], d[9 * k + 1]]),
        call =
          away < 45 &&
          !b.safe &&
          armed(k) &&
          (b.stand || b.alarmUntil > sim.tick) &&
          !(thinking(k, 'together') && !b.mood.together)
      // The lowest numbered of an idle group leads, so they do not chase each other.
      if (!call && !j && (k > i || b.with >= 0)) continue
      if (taken[k] >= (call || exposed ? 3 : 2)) continue
      const r = call ? away * 0.3 : exposed ? distance(p, site(k, j)) * 0.4 : away + (j ? 0 : 12)
      if (r < best) {
        best = r
        who = k
        a.hurry = call
      }
    }
    if (who < 0) return
    a.with = who
    return outside(s.jobs[who]) && !a.hurry ? site(who, s.jobs[who]) : [d[9 * who], d[9 * who + 1]]
  }
  // The gate they will be working at, rather than wherever they have run to.
  const site = (k, j) => (j.gate || map.doors[j.id][0]).slice()
  const guarded = (i, p) => {
    let n = 0
    for (let k = 0; k < sim.people; k++)
      if (k !== i && !sim.agents[k].safe && armed(k) && sq(d[9 * k] - p[0], d[9 * k + 1] - p[1]) < 9 * 9) n++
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
      left = LOOK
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
    return plans++ < (first ? 14 : 5)
  }
  const mates = (i) =>
    (groupOf(s, i)?.members || []).filter((k) => k !== i && s.hp[k] && !unwell(s, k) && !sim.agents[k].dead)
  // Whom a free member of a group goes with: one with a job if there is one,
  // otherwise the lowest numbered, so that two never chase each other.
  function leader(i) {
    const m = mates(i)
    // Looking after a loaded courier comes before anything else.
    const key = groupOf(s, i)?.key,
      ward =
        key === undefined
          ? -1
          : s.jobs.findIndex((j, k) => k !== i && j?.op === 'trade' && j.escort === key && s.hp[k])
    if (ward >= 0) return ward
    const working = m.find((k) => s.jobs[k] && !['standby', 'equip'].includes(s.jobs[k].op))
    if (working !== undefined) return working
    const first = Math.min(i, ...m.filter((k) => !s.jobs[k]))
    return first === i ? undefined : first
  }
  // What a group does with one of them who is not at any work.
  const alongside = { hide: 'Staying in', guard: 'On guard too' }
  // Head for the same door as a friend in the group.
  const follow = (e, until) => ({
    id: e.id,
    house: e.house,
    goal: e.door || e.goal,
    room: e.room,
    score: 0,
    until,
    rest: e.rest,
  })
  function walk(i, j, speed) {
    const a = sim.agents[i],
      c = s.crew[i],
      t = sim.tick
    const p = prepare(i),
      z = beyond(a, a.yard >= 0 && !a.stand)
    const k = 9 * i
    const sheltered = inRefuge(i, j)
    a.helping = -1
    const lead = j ? undefined : leader(i),
      job = lead === undefined ? null : s.jobs[lead]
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
      if (z.length) {
        const n = distance(p, [z[0].x, z[0].y]) || 1,
          x = (z[0].x - p[0]) / n,
          y = (z[0].y - p[1]) / n,
          back = [p[0] - x, p[1] - y]
        // Between blows they give a little ground, so that it has to come on again.
        if (a.ready > t && !a.last && n < 2.8 && map.clear(...p, ...back)) move(i, p, back, 0.08)
        // Too slow to go anywhere, but it turns them to face it.
        d[k + 2] = x / 1000
        d[k + 3] = y / 1000
        d[k + 4] = 0
      } else d.fill(0, k + 2, k + 5)
      c.intent = a.last ? 'Making a last stand' : 'Standing ground'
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
    const alarm = a.alarmUntil > t && !protectedGoal,
      // Running for another base, and inside the fence of one already.
      passing =
        a.escape?.id >= 0 &&
        !a.escape.rest &&
        a.yard >= 0 &&
        s.yards[a.yard]?.ids.length > 0 &&
        !s.yards[a.yard].ids.includes(a.escape.id)
    if (protectedGoal) a.escape = null
    if (
      alarm &&
      (!a.escape ||
        passing ||
        (t >= a.escape.until && !a.escape.indoors && (a.escape.id < 0 || !protectedSite(sites[a.escape.id]))))
    ) {
      const skip = perimeterJob(j) ? j.id : -1
      const friend = mates(i)
        .map((k) => sim.agents[k].escape)
        .find((e) => e && !e.rest && distance(p, e.door || e.goal) < 40)
      const escape = (friend && follow(friend, 0)) ||
        [refuge(i, p, false, skip), house(p, z, skip), ally(i, p, z)]
          .filter(Boolean)
          .sort((a, b) => a.score - b.score)[0] || {
          id: -1,
          goal: map.plan(p, null, z).at(-1) || p.slice(),
        }
      // A friend keeps moving, so look again sooner.
      a.escape = { ...escape, until: t + (escape.ally === undefined ? 32 : 12) }
      if (j && (j.arrived || !j.route.length || indoors(j))) {
        j.gate ??= j.pos.slice()
        j.route = [j.gate]
        if (indoors(j)) j.route.push(workPoint(B[j.id], j.station ?? 1))
        j.arrived = false
      }
      if (outside(j)) j.evacuated = true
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
    // Somebody in their group has a job, so they go too. At night, only an escort.
    if (a.escape?.rest && (j || (job && (job.escort != null || !night())) || !(night() || homing())))
      a.escape = a.travel = null
    else if (a.escape?.rest && alarm) delete a.escape.rest
    if (!a.escape && !j && !job && !alarm && homing()) {
      const id = homeOf(s)
      a.escape = { id, goal: closestDoor(id, p, z), score: 0, until: t, rest: true }
    } else if (!a.escape && !j && !job && !alarm && night()) {
      const friend = lead === undefined ? null : sim.agents[lead].escape
      const base = refuge(i, p),
        home = friend?.rest ? follow(friend, t) : base && protectedSite(sites[base.id]) ? base : house(p, z)
      if (home) a.escape = { ...home, until: t, rest: true }
    }
    const flee = a.escape,
      rest = flee?.rest
    if (flee && !rest) a.wary = t + 120
    a.mode = flee && !rest ? 1 : 0
    a.speed = flee && !rest ? (j ? Math.max(5.6, speed * 10) : 4.1) : a.hurry && !j ? 4.1 : speed * 10
    a.safe = false
    // Running is loud, and they know it. With nothing close they slip away, and
    // on an errand they go softly past a zombie that has not noticed them.
    const near = z.length ? z[0].r : Infinity
    if (flee && !rest && near < Infinity && near > 16 * 16) a.speed = Math.min(a.speed, 2.8)
    else if (!flee && j && near < 13 * 13) a.speed = Math.min(a.speed, QUIET)
    d.fill(0, k + 2, k + 5)
    if (!flee && j && !j.route.length) {
      a.travel = null
      c.intent = ''
      delete j.evacuated
      if (!j.pickup && sites[j.destination]?.owned && !c.known.includes(j.destination))
        c.known.push(j.destination)
      return false
    }
    if (!flee && !j && lead !== undefined) {
      a.company = null
      a.with = -1
      const there = job?.arrived && job.gate ? job.gate.slice() : [d[9 * lead], d[9 * lead + 1]]
      const away = distance(p, there)
      a.hurry = away > 8
      if (away < 3.5) {
        a.patrol = a.travel = null
        if (job?.arrived && indoors(job)) {
          a.helping = job.id
          a.safe = true
        }
        c.intent =
          job?.escort != null
            ? 'Escorting ' + names[lead]
            : job
              ? alongside[job.op] || 'Helping ' + names[lead]
              : 'With ' + names[lead]
        return true
      }
      // Only look for a new way once they have moved a fair distance.
      if (!a.patrol || distance(a.patrol, there) > 3) a.patrol = there
    } else if (!flee && !j) {
      if (a.company && t % 15 === i % 15) a.patrol = a.company = null
      if (!a.patrol) {
        a.company = company(i, p)
        a.patrol = a.company || fieldTarget(i, p, z)
      }
      if (a.company && distance(p, a.patrol) < 4) {
        c.intent = a.hurry ? 'Coming to help' : 'Keeping watch'
        return true
      }
    }
    // A blocked front entrance must not strand a job when the rear is clear.
    if (
      !flee &&
      j &&
      !j.pickup &&
      !afield(j) &&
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
      flee.door = flee.goal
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
        ? night()
          ? 'Indoors for the night'
          : 'At home, ready for work'
        : flee.id >= 0
          ? 'Sheltering at ' + called(flee.id)
          : flee.indoors
            ? 'Hiding in ' + called(flee.house)
            : 'In cover'
      return true
    }
    const lost = nav && !nav.steps.length && remaining > 0.1,
      // On the way out through a gate, what waits outside it matters after all.
      all = a.yard >= 0 && yardAt(s.yards, goal[0], goal[1]) !== a.yard ? a.knownThreats || [] : z
    // No way through just now. Look again in a moment, not on every tick.
    if (lost && same(nav.goal, goal) && t < nav.retry && !(z[0]?.r < 6 * 6)) {
      c.intent = flee ? 'In cover' : 'Waiting for a clear path'
      return true
    }
    if (!nav || !same(nav.goal, goal) || lost || t >= nav.check) {
      const initial = !nav || !same(nav.goal, goal) || !nav.steps.length
      const replan =
        initial || unsafe(p, nav.steps, all) || (all.length && t >= nav.refresh && remaining > LOOK)
      // Route finding is shared out, so a crowd changing its mind at once does
      // not hold up the tick. Anyone without a route waits a moment for theirs.
      if (replan && !turn(initial || flee)) {
        if (initial) return true
        nav.check = t + 1
      } else if (replan) {
        let steps = inside ? [goal] : map.plan(p, goal, all, !!j?.motor),
          aside = false
        if (!steps.length && remaining <= 0.1) steps = [goal]
        // A fence may have cut that door off since they set out for it.
        if (!steps.length && !inside && (flee ? flee.id >= 0 : j && !j.pickup && !afield(j))) {
          const door = closestDoor(flee ? flee.id : j.destination, p, all)
          if (door && !same(door, goal)) {
            if (flee) flee.goal = door
            else j.route[0] = j.gate = door
            return true
          }
        }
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
          detour: !!all.length,
        }
      } else nav.check = t + 6
    }
    const target = nav.steps[0]
    const rush = a.speed / 10,
      loud = a.speed > QUIET
    const stalled =
      !target ||
      (!flee &&
        !inside &&
        all.some((e) => sq(target[0] - e.x, target[1] - e.y) < 4.7 ** 2 && map.sight(...target, e.x, e.y)))
    c.intent = stalled
      ? 'Waiting for a clear path'
      : flee
        ? rest
          ? 'Going home'
          : flee.id >= 0
            ? 'Retreating to ' + called(flee.id)
            : flee.room
              ? 'Running to hide in ' + called(flee.house)
              : flee.ally !== undefined
                ? 'Running to ' + names[flee.ally]
                : 'Seeking cover'
        : nav.detour && all.length
          ? 'Avoiding zombies'
          : !j && lead !== undefined
            ? 'Catching up with ' + names[lead]
            : !j
              ? a.hurry
                ? 'Going to help ' + names[a.with]
                : 'Scouting'
              : ''
    if (stalled) {
      nav.check = t + 5
      return true
    }
    if (loud && t % 10 === i % 10) sim.noise(...p, STEPS_HEARD, 40)
    // A step that ends at a corner carries on round it.
    const [x, y] = p
    for (let go = rush; go > 0.02 && nav.steps.length;) {
      const far = distance(p, nav.steps[0])
      if (!move(i, p, nav.steps[0], go)) break
      nav.steps.shift()
      go -= far
    }
    d[k + 2] = (p[0] - x) * 10
    d[k + 3] = (p[1] - y) * 10
    if (!nav.steps.length && distance(p, goal) < 0.1) {
      a.travel = null
      if (!flee) {
        if (j) j.route.shift()
        else a.patrol = null
      }
    }
    if (j) j.pos = p
    return true
  }
  return { path, walk, medical, map, prepare, stir: () => (crowd.at = -1) }
}
