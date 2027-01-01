import { names, sectors, resources, describe, title, mealsIn, MEAL, fed, daytime } from './economy.mjs'
import { weather } from './weather.mjs'
import { TABLE, demands, met, wanting, stockFor, spare as sparable, amounts, PAST } from './stores.mjs'
import { SURVIVORS } from './layout.mjs'
import { zones, zoneAt, isPlot } from './zones.mjs'
import {
  kinds as shapes,
  tiers,
  problem,
  due,
  bill,
  price,
  effort,
  toughness,
  strong,
  middle,
  number,
  parse,
  pitch,
  SLEEPS,
} from './field.mjs'
import { professions, thresholds, slug } from './catalog.mjs'
import {
  spec,
  needs,
  lock,
  qualified,
  skill,
  staff,
  seats,
  cap,
  room,
  count,
  credit,
  busy,
  kept,
  staying,
  incoming,
  reserved,
  wallHP,
  protectedSite,
  perimeterJob,
  population,
  arriving,
  idle as free,
  groupOf,
  unwell,
  afield,
  reveal,
  efficiency,
  homeOf,
  HABITS,
  LEARNED,
  studied,
  totals,
  holding,
  crowded,
  mostBuildings,
} from './rules.mjs'
import { capacity, reservedPeople, atTime } from './chronicle.mjs'
import { armed, equip, wants, word } from './kit.mjs'
import {
  worth,
  scarcity,
  danger,
  along,
  spoils,
  cooling,
  bargain,
  camps,
  burden,
  SHORT,
  STAY,
  KEEPS,
} from './trade.mjs'
import { yardAt, beside, within } from './yards.mjs'
import { kinds, grown, worker, kindsOf, use as useUp } from './harvest.mjs'
import { hope, finished, visited } from './goals.mjs'
const plain = (good) => slug(good).toLowerCase()
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const has = (q, k, n = 1) => (q.local[k] || 0) >= n
const use = (q, k, n = 1) => {
  if (!has(q, k, n)) return false
  q.local[k] -= n
  return true
}
const award = (c, k, n) => {
  if (k) c.xp[k] = Math.min(100, (c.xp[k] || 0) + n)
}
const byPriority = (a, b) => b.priority - a.priority || a.key - b.key
// Orders the player can give to people directly: what is said when one or several
// of them go, and when nobody can.
const TOLD = {
  home: ['is going home to stay', 'are going home to stay', 'There is no base with walls to go to'],
  hide: ['is taking cover', 'are taking cover', 'There is nowhere to hide'],
  guard: ['is going on guard', 'are going on guard', 'There are no walls to stand guard on'],
  eat: [
    'is going to eat and drink',
    'are going to eat and drink',
    'There is nothing to eat or drink in store',
  ],
  arm: ['is fetching a weapon', 'are fetching weapons', 'There is nothing better in store'],
  free: ['is free for work', 'are free for work', ''],
}
// Routes the player set come before anything automatic. After that, whatever is
// scarcest goes first.
const byNeed = (a, b) =>
  b.priority - a.priority || !!a.auto - !!b.auto || (b.worth || 0) - (a.worth || 0) || a.key - b.key
const reservedOutput = (s, id) => {
  const j = busy(s, id)
  return Math.max(count(j?.out || {}), count(j?.cost || {}))
}
export { TABLE }
// The least a stock rule sends at once.
const FAIR = 4,
  // How long somebody who has been called back waits for another order, and how long
  // a courier waits for room before trying somewhere else, or giving up.
  REST = 100,
  PATIENCE = 100,
  FED_UP = 600,
  // How long the village goes on trying to make what a job was short of.
  STALE = 3000
// The most helpers who can get at one piece of work.
export const HANDS = 4
// How far from a base people sent to scavenge will look, in metres.
export const SCOUR = 60
// The most people who can be set to gather in one place.
export const CREW = 40
// How many strangers turn up each day, for every person already there.
export const WORD = 0.12
const plenty = (n) =>
  ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'][n] || String(n)
// As many groups and routes as there can be.
export const GROUPS = 20,
  ROUTES = 96
// The most spots that can be marked at once.
export const WANTED = 40
export const load = (c) => 5 + skill(c, 'Supply runner')
export function settlement(
  s,
  B,
  sim,
  near,
  { note, release, path, road, scuffle, lost, spots, reach, ambush, moved, footing },
) {
  const sites = s.sites
  s.nextTrader ??= sim.tick + 4000
  s.nextAmbush ??= sim.tick + 2400
  // What has come in, or gone, and where. The page lets it float up from there.
  const gain = (at, goods) => {
    for (const [k, n] of Object.entries(goods)) if (n) sim.event('gain', at.x, at.y, k, n)
  }
  const buff = (key, id) =>
    s.buffs[key]?.until > sim.tick && (s.radio || dist(B[id], B[s.buffs[key].id]) <= 48)
  const at = (i, id) => s.jobs[i]?.arrived && s.jobs[i].id === id && !unwell(s, i) && s.hp[i]
  function walk(i, j, target = j.id) {
    const a = sim.agents[i]
    s.jobs[i] = j
    a.busy = true
    a.safe = false
    a.until = 0
    j.arrived = false
    path(j, i, target)
    if (j.op !== 'trade' && indoors(j)) j.route.push(workPoint(B[target], j.station ?? 1))
  }
  function onSite(i, id, op = 'standby') {
    walk(i, { id, op, label: op === 'guard' ? 'Guard duty' : 'On station', total: 0, done: 0 })
  }
  // Put an order on a building's list.
  function list(id, { key = s.serial++, op, repeat, target, priority, amount, ...more }) {
    const { queue } = sites[id],
      o = {
        key,
        op,
        repeat: !!repeat,
        target: target || 0,
        priority: priority || 2,
        amount: amount || 1,
        ...more,
      }
    queue.push(o)
    queue.sort(byPriority)
    return o
  }
  // Is it being turned into something else? Nothing new is begun there until it has.
  const changing = (id) => [busy(s, id), ...sites[id].queue].some((o) => o?.op.startsWith('sector'))
  // Somebody stops half way. What they were going to use goes back on the shelf, and
  // a load they were on their way to is left for the next. Unless the player wants no
  // more of it, the order goes back on the list, with what has been done already.
  function putDown(i, again = true) {
    const j = s.jobs[i]
    if (!j) return
    const load = j.pickup && s.drops.find((d) => d.key === j.pickup)
    if (load) Object.assign(load, { assigned: null, auto: sim.tick + 50 })
    if (j.cost) credit(sites[j.id].local, j.cost)
    // Whatever the village thought of by itself, it can think of again.
    if (again && j.key !== undefined && j.op !== 'hide' && !j.helper && !j.forage) {
      const { key, op, repeat, target, priority, amount } = j
      list(j.id, { key, op, repeat, target, priority, amount, ...(j.done > 0 ? { done: j.done } : {}) })
    }
    release(i)
  }
  // Walking beside a courier whose route they have been given to look after.
  const guarding = (i) => {
    const key = groupOf(s, i)?.key
    return key !== undefined && s.jobs.some((j) => j?.op === 'trade' && j.escort === key)
  }
  // Fit for a job, and waiting for one. Whoever has just been called back is given a
  // moment to be told something else first.
  const ready = (i) =>
    free(s.jobs[i]) && s.hp[i] > 0 && !s.care[i]?.route && !(s.crew[i].pause > sim.tick) && !guarding(i)
  // Whoever is free and scores lowest, for work out on the land.
  function handiest(score) {
    let best = Infinity,
      who = -1
    for (const [i, c] of s.crew.entries()) {
      if (c.forage || !ready(i) || fleeing(i)) continue
      const r = score(c, sim.data[i * 9], sim.data[i * 9 + 1])
      if (r < best) {
        best = r
        who = i
      }
    }
    return who
  }
  // Once it is dark nobody sets out on an errand of their own accord, unless the
  // player would have them do it. What was begun by day is finished.
  const late = () => !s.habits.late && daytime(sim.tick, s.clockOffset).night
  function choose(id, r, haul = false) {
    // Everybody is to stay in, so only what can be done at home is started.
    if (s.habits.lock && homeOf(s) >= 0 && (haul || id !== s.hub)) return -1
    // By night a workshop makes do with whoever is in it.
    const nightly = !haul && count(r.out || {}) > 0 && sites[id].owned && late()
    let best = -Infinity,
      who = -1
    for (let i = 0; i < s.crew.length; i++) {
      const c = s.crew[i]
      if (!ready(i) || (nightly && sim.agents[i].inside !== id)) continue
      // Those out scavenging do nothing else, but do carry home what they find.
      if (c.forage && haul !== 'home') continue
      if (haul) {
        if (!c.forage && c.home !== -1 && c.role !== 'Supply runner' && c.home !== id) continue
      } else if (!qualified(s, id, i, r)) continue
      const score =
        (c.home === id ? 220 : 0) +
        (c.role === r.role ? 115 : 0) +
        (c.forage ? 150 : 0) +
        skill(c, r.role) * 18 -
        Math.hypot(B[id].x - sim.data[i * 9], B[id].y - sim.data[i * 9 + 1]) * 0.48 +
        // Work on the walls, and rooms with zombies in them, want someone armed.
        (armed(c.kit) && (r.role === 'Guard' || perimeterJob(r)) ? 70 : 0)
      if (score > best) {
        who = i
        best = score
      }
    }
    return who
  }
  function cancel(i) {
    const j = s.jobs[i]
    if (!j) return
    if (j.cargo) return note(names[i] + ' will finish this delivery first')
    putDown(i, false)
    note(names[i] + ' has been called back')
  }
  // The nearest building close to a base that still has rooms to go through.
  function unsearched(i) {
    const x = sim.data[i * 9],
      y = sim.data[i * 9 + 1]
    let best = Infinity,
      found = null
    for (const [id, q] of sites.entries()) {
      if (q.owned || q.threat || (q.looted && q.stripped) || busy(s, id)) continue
      const op = q.looted ? 'strip' : 'scavenge',
        r = Math.hypot(B[id].x - x, B[id].y - y)
      if (r >= best || q.queue.some((o) => o.op === op)) continue
      if (!sites.some((_, k) => table(k) && dist(B[k], B[id]) <= SCOUR)) continue
      const job = spec(s, id, op)
      if (!job || lock(s, id, op, job) || count(q.local) + count(job.out) > cap(q)) continue
      best = r
      found = { id, op, job }
    }
    return found
  }
  // Told to scavenge. They keep at it by themselves until nothing close is left.
  function send(crew) {
    const able = crew.filter((i) => s.crew[i] && s.hp[i] && !s.care[i]?.route)
    if (!able.length) return
    if (!able.some(unsearched)) return note('Every safe building close by has been searched')
    for (const i of able) {
      const j = s.jobs[i]
      s.crew[i].forage = true
      if (j && !j.cargo) putDown(i)
      else if (j) delete j.then
    }
    const dark = daytime(sim.tick, s.clockOffset).night
    note(
      (able.length === 1 ? names[able[0]] + ' is' : able.length + ' people are') +
        (dark ? ' going to scavenge at first light' : ' going out to scavenge'),
    )
    schedule()
  }
  function scour() {
    if (daytime(sim.tick, s.clockOffset).night || (s.habits.lock && homeOf(s) >= 0)) return
    const done = []
    for (const [i, c] of s.crew.entries()) {
      if (!c.forage || !ready(i) || unwell(s, i) || fleeing(i) || s.jobs[i]?.op === 'equip') continue
      // A group does one building at a time, together.
      const mates = (groupOf(s, i)?.members || []).filter((k) => k !== i && s.crew[k].forage)
      if (mates.some((k) => s.hp[k] && ['scavenge', 'strip'].includes(s.jobs[k]?.op))) continue
      const next = unsearched(i)
      if (next) {
        startOrder(next.id, list(next.id, { op: next.op, forage: true }), next.job, i)
      } else if (!sites.some((q, id) => !q.owned && ['scavenge', 'strip'].includes(busy(s, id)?.op))) {
        delete c.forage
        done.push(i)
      }
    }
    if (done.length)
      note(
        (done.length === 1 ? names[done[0]] + ' has' : done.length + ' people have') +
          ' finished scavenging. Every safe building close by is searched',
      )
  }
  // Told directly by the player: one person, a group, or everybody.
  function tell(crew, what) {
    if (what === 'scavenge') return send([...new Set(crew)])
    if (!(what in TOLD)) return
    const at = (i) => ({ x: sim.data[i * 9], y: sim.data[i * 9 + 1] })
    const nearest = (i, ok) => {
      let best = Infinity,
        id = -1
      sites.forEach((q, k) => {
        const r = Math.hypot(B[k].x - at(i).x, B[k].y - at(i).y)
        if (r < best && ok(q, k)) {
          best = r
          id = k
        }
      })
      return id
    }
    const went = [],
      later = [],
      ill = []
    for (const i of new Set(crew)) {
      const j = s.jobs[i],
        c = s.crew[i]
      if (!s.hp[i] || !c) continue
      delete c.forage
      if (s.care[i]?.route) {
        ill.push(i)
        continue
      }
      // Nobody throws down what they are carrying. They do it afterwards.
      if (j?.cargo) {
        j.then = what
        later.push(i)
        continue
      }
      const safe = (q) => q.owned && protectedSite(q)
      let id = -1,
        job = null
      if (what === 'home') {
        id = homeOf(s) >= 0 ? homeOf(s) : nearest(i, safe)
        job = { op: 'hide', label: 'Staying in' }
      } else if (what === 'hide') {
        id = nearest(i, (q) => safe(q) || (!q.threat && !q.absent))
        job = { op: 'hide', label: 'Taking cover' }
      } else if (what === 'guard') {
        id = nearest(i, safe)
        job = { op: 'guard', label: 'Guard duty' }
      } else if (what === 'eat') {
        const thirsty = fed(c.drink, sim.tick) < fed(c.meal, sim.tick)
        id = nearest(
          i,
          (q, k) =>
            table(k) && !q.threat && (thirsty ? has(q, 'Water') : has(q, 'Food') || has(q, 'Rations')),
        )
        job = {
          op: 'equip',
          label: thirsty ? 'Get some water' : 'Get something to eat',
          told: true,
          eat: true,
        }
      } else if (what === 'arm') {
        id = nearest(i, (q, k) => table(k) && !q.threat && wants(c.kit, q))
        job = { op: 'equip', label: 'Get a weapon', told: true }
      }
      if (what !== 'free' && id < 0) continue
      putDown(i)
      sim.agents[i].escape = null
      if (job) walk(i, { id, ...job, total: 0, done: 0 })
      went.push(i)
    }
    const who = (list) => (list.length === 1 ? names[list[0]] : list.length + ' people'),
      after = later.length ? who(later) + ' will once they have delivered what they carry' : ''
    if (went.length)
      note([who(went) + ' ' + TOLD[what][went.length > 1 ? 1 : 0], after].filter(Boolean).join('. '))
    else if (later.length)
      note(
        who(later) + ' will finish ' + (later.length > 1 ? 'their deliveries' : 'this delivery') + ' first',
      )
    else if (ill.length) note(who(ill) + (ill.length > 1 ? ' are' : ' is') + ' being looked after')
    else if (TOLD[what][2]) note(TOLD[what][2])
  }
  // What a building has been asked to send home: everything, or a list of goods.
  const named = (q, good) => (q.send === true ? true : [...new Set([...(q.send || []), good])])
  function disband(key) {
    s.groups = s.groups.filter((g) => g.key !== key)
    for (const r of [...s.routes, ...s.jobs]) if (r?.escort === key) delete r.escort
    note('Group ' + key + ' is no more')
  }
  function command(c) {
    const { op, id, good, to, who } = c,
      q = sites[id]
    if (op === 'removeRoute') {
      s.routes = s.routes.filter((r) => r.key !== c.key)
      for (const [i, j] of s.jobs.entries()) if (j?.op === 'trade' && j.routeKey === c.key) cancel(i)
      return
    }
    if (op === 'recall') {
      if (!s.crew[who]) return
      delete s.crew[who].forage
      s.crew[who].pause = sim.tick + REST
      return cancel(who)
    }
    if (op === 'routePriority') {
      const r = s.routes.find((r) => r.key === c.key)
      if (r) r.priority = [1, 2, 3].includes(c.priority) ? c.priority : (r.priority % 3) + 1
      return
    }
    if (op === 'gather') return want(c.spot)
    if (op === 'place') return place(c.kind, c.keys || [], c.tier)
    if (op === 'unplace') return unplace(c.keys || [])
    if (op === 'strengthen') return strengthen(c.tier | 0)
    if (op === 'crew') {
      if (!zones.some((z) => z.key === c.zone)) return
      const n = Math.max(0, Math.min(CREW, c.n | 0))
      s.crews[c.zone] = n
      // Whatever nobody has started on is let go again.
      const mine = s.wanted.filter((k) => zoneFor(k) === c.zone)
      const extra = mine.filter((k) => worker(s, k) < 0).slice(0, Math.max(0, mine.length - n))
      s.wanted = s.wanted.filter((k) => !extra.includes(k))
      return
    }
    if (op === 'escort') {
      const r = s.routes.find((r) => r.key === c.key)
      if (!r || (c.group != null && !s.groups.some((g) => g.key === c.group))) return
      if (c.group == null) delete r.escort
      else r.escort = c.group
      return note(
        c.group == null
          ? 'No escort for ' + plain(r.good) + ' any more'
          : 'Group ' + c.group + ' will walk with the ' + plain(r.good),
      )
    }
    if (op === 'rule') {
      if (!resources.includes(good)) return
      if (c.keep == null) delete s.rules[good]
      else s.rules[good] = Math.max(0, Math.min(500, c.keep | 0))
      return note(
        c.keep == null
          ? 'No stock rule for ' + plain(good)
          : 'Keeping ' + s.rules[good] + ' ' + plain(good) + ' at home, and sharing out the rest',
      )
    }
    // Left where it is found, unless a job needs it.
    if (op === 'junk') {
      if (!resources.includes(good)) return
      const was = s.junk.includes(good)
      s.junk = was ? s.junk.filter((k) => k !== good) : [...s.junk, good]
      return note(
        was
          ? 'People bring ' + plain(good) + ' home again'
          : 'People leave ' + plain(good) + ' where they find it',
      )
    }
    // Food that is going off, to wherever it keeps best.
    if (op === 'cool') {
      const warm = sites.filter((q) => q.owned && spoils(q) > 0)
      if (!sites.some((q) => q.owned && cooling(q) < 1))
        return note('Food only keeps cool in a Warehouse or on a farm')
      for (const q of warm) q.send = named(q, 'Food')
      note('Food that is going off is being taken somewhere cool')
      return schedule()
    }
    if (op === 'swap') return swap(c.key)
    if (op === 'tell') return tell(c.crew || [], c.what)
    if (op === 'hub') {
      if (Array.isArray(c.at)) return encamp(c.at.map(Number))
      if (!q?.owned || q.absent) return note('Take a building over first, and it can be the main settlement')
      return settle(id)
    }
    if (op === 'habit') {
      if (!(c.key in HABITS)) return
      s.habits[c.key] = !s.habits[c.key]
      // Out on the land, or in somebody else's house. A load is brought in first.
      if (c.key === 'lock' && s.habits.lock)
        for (const [i, j] of s.jobs.entries())
          if (j && !j.cargo && (afield(j) || !(sites[j.id].owned || free(j)))) putDown(i)
      return
    }
    if (op === 'check') {
      const care = s.care[who]
      if (!care?.hidden || !s.hp[who]) return
      reveal(s, who)
      return note('The others know about ' + names[who] + "'s bite")
    }
    // Plus and minus on the page of groups. Empty ones go first, then the last.
    if (op === 'groups') {
      const n = Math.max(0, Math.min(GROUPS, c.n | 0))
      while (s.groups.length < n) {
        let key = 1
        while (s.groups.some((g) => g.key === key)) key++
        s.groups.push({ key, members: [] })
        s.groups.sort((a, b) => a.key - b.key)
      }
      while (s.groups.length > n)
        disband((s.groups.findLast((g) => !g.members.length) || s.groups.at(-1)).key)
      return
    }
    if (op === 'disband') return disband(c.key)
    if (op === 'group') {
      // One of them, or a whole crowd at once.
      if (c.crew) {
        const some = [...new Set(c.crew)].filter((i) => s.hp[i])
        for (const i of some) leaveGroup(s, i)
        const g = s.groups.find((g) => g.key === c.key)
        if (g) g.members.push(...some)
        return (
          some.length &&
          note(plenty(some.length) + ' people ' + (g ? 'join group ' + g.key : 'have left the group'))
        )
      }
      if (!s.crew[who] || !s.hp[who]) return
      leaveGroup(s, who)
      if (c.key == null) return note(names[who] + ' has left the group')
      let g = s.groups.find((g) => g.key === c.key)
      if (!g) {
        if (s.groups.length >= GROUPS) return
        s.groups.push((g = { key: c.key, members: [] }))
      }
      g.members.push(who)
      return note(names[who] + ' joins group ' + g.key)
    }
    if (op === 'assign') {
      if (!s.crew[who] || !s.hp[who] || (!q?.owned && id !== -1)) return
      if (!free(s.jobs[who]) || unwell(s, who)) return note(names[who] + ' is busy. Call them back first')
      if (id !== -1 && staff(s, id).length >= seats(q)) return note('No free places at ' + title(id, q))
      s.crew[who].home = id
      delete s.crew[who].forage
      if (id < 0) release(who)
      else onSite(who, id)
      return note(names[who] + (id < 0 ? ' is back with the field crew' : ' is moving to ' + title(id, q)))
    }
    if (!q) return
    if (op === 'trade') {
      if (
        !resources.includes(good) ||
        !sites[to]?.owned ||
        id === to ||
        q.absent ||
        !(q.owned || q.looted || id === s.cache)
      )
        return note('A route needs two different buildings you can use')
      if (s.routes.length >= ROUTES) return note('There are ' + ROUTES + ' routes. Close one first')
      const r = {
        key: s.nextRoute++,
        id,
        to,
        good,
        priority: [1, 2, 3].includes(c.priority) ? c.priority : 2,
        target: Math.max(1, Math.min(500, c.target | 0 || 6)),
        once: !!c.once,
        vehicle: c.vehicle !== false,
        who: c.who ?? -1,
      }
      if (s.routes.some((a) => a.id === id && a.to === to && a.good === good && !a.once && !r.once))
        return note('That route already exists')
      s.routes.push(r)
      note('New route for ' + plain(good))
      schedule()
      return
    }
    // One press to put the stores right: send away what is not needed there, or
    // bring whatever is.
    if (op === 'sendHome' || op === 'supply') {
      if (!q.owned) return
      if (op === 'supply') {
        q.fill = sim.tick + STALE
        note('Bringing ' + title(id, q) + ' what it needs')
        return schedule()
      }
      if (homeOf(s) < 0) return note('The main settlement needs walls around it')
      const one = resources.includes(good)
      q.send = one ? named(q, good) : true
      note(
        (one ? 'Spare ' + plain(good) : 'Whatever can be spared') + ' at ' + title(id, q) + ' is going home',
      )
      return schedule()
    }
    if (op === 'minimum' && resources.includes(good)) {
      if (!q.owned) return
      q.min[good] = Math.max(0, Math.min(cap(q), c.target | 0))
      q.priority[good] = [1, 2, 3].includes(c.priority) ? c.priority : 2
      return note(
        q.min[good]
          ? 'Keeping at least ' + q.min[good] + ' ' + plain(good) + ' at ' + title(id, q)
          : 'No reserve of ' + plain(good) + ' at ' + title(id, q),
      )
    }
    if (op === 'power') {
      q.off = !q.off
      utilities(false)
      return
    }
    if (op === 'auto') {
      q.manual = !q.manual
      return
    }
    if (op === 'cancel') {
      const i = s.jobs.indexOf(busy(s, id))
      if (i >= 0) cancel(i)
      return
    }
    if (op === 'remove' || op === 'promote') {
      const a = q.queue.find((j) => j.key === c.key)
      if (a) {
        if (op === 'remove') q.queue.splice(q.queue.indexOf(a), 1)
        else {
          a.priority = [1, 2, 3].includes(c.priority) ? c.priority : (a.priority % 3) + 1
          q.queue.sort(byPriority)
        }
      }
      return
    }
    const r = spec(s, id, op),
      l = lock(s, id, op, r)
    if (l) return note(l)
    if (q.queue.length >= 16) return note('The queue is full at 16 orders')
    if (!op.startsWith('recipe') && (q.queue.some((x) => x.op === op) || busy(s, id)?.op === op))
      return note('That is already on the list')
    if (op === 'guard') {
      const i = choose(id, r)
      if (i < 0) return note('Nobody is free to stand guard')
      onSite(i, id, 'guard')
      return note(names[i] + ' is on guard at ' + title(id, q))
    }
    if (op.startsWith('sector') && (q.queue.length || busy(s, id)))
      return note('Finish or remove the queued work first')
    if (changing(id)) return note('Wait until the building has changed over')
    const production = count(r.out) > 0 && op !== 'scavenge' && op !== 'strip'
    list(id, {
      op,
      repeat: production && !!c.repeat,
      target: production ? Math.min(500, Math.max(0, c.target | 0)) : 0,
      priority: [1, 2, 3].includes(c.priority) ? c.priority : 2,
      amount: production ? Math.max(1, Math.min(99, c.amount | 0)) : 1,
    })
    note(r.label + ' is on the list at ' + title(id, q))
    schedule()
  }
  function startOrder(id, o, r, i) {
    const q = sites[id]
    credit(q.local, r.cost, -1)
    const link = o.op === 'wall' && !q.wall && near[id].some((k) => sites[k].wall)
    q.queue.splice(q.queue.indexOf(o), 1)
    const total = 10 * (r.sec + (link ? 4 : 0)),
      j = { ...r, ...o, id, link, total, done: Math.min(o.done || 0, Math.max(0, total - 1)) }
    walk(i, j)
    note(names[i] + ' is off to ' + title(id, q) + ': ' + r.label.toLowerCase())
  }
  const table = (id) => sites[id].owned || id === s.cache
  // A stock rule keeps so many of something at home and sends the rest on, always
  // to whichever outpost has least. Home only sends what is a fair load over, and
  // only asks for some back when it has fallen below, so nothing goes in circles.
  function shareOut(requests, surplus) {
    const home = homeOf(s)
    if (home < 0 || sites[home].manual) return
    for (const good of Object.keys(s.rules)) {
      const spare = surplus(home, good)
      if (spare < FAIR) continue
      const have = (id) => (sites[id].local[good] || 0) + incoming(s, id, good),
        posts = sites
          .flatMap((q, id) =>
            id !== home && q.owned && protectedSite(q) && !q.manual && room(s, id) >= FAIR ? [id] : [],
          )
          .sort((a, b) => have(a) - have(b) || a - b)
      if (!posts.length) continue
      const share = Math.ceil((spare + posts.reduce((n, id) => n + have(id), 0)) / posts.length),
        to = posts[0]
      requests.push({
        id: home,
        to,
        good,
        target: Math.max(have(to) + 1, share),
        priority: 0,
        key: 3e6 + to,
        auto: true,
        home: true,
      })
    }
  }
  // Nobody has any, so somebody makes some, or goes out and gathers it. What that
  // needs is looked for in the same way a moment later.
  function provide(to, good, n) {
    if (!s.habits.provide || (s.habits.lock && homeOf(s) >= 0)) return
    if (s.jobs.some((j) => j?.out?.[good] || (j?.op === 'gather' && j.good === good))) return
    const from = gives(good),
      marked = from && s.wanted.some((k) => from.includes(spots[k]?.kind))
    if (marked) return
    let orders = 0,
      best = Infinity,
      pick = null
    for (const [id, q] of sites.entries()) {
      if (q.queue.some((o) => spec(s, id, o.op)?.out[good])) return
      orders += q.queue.filter((o) => o.helper).length
      if (!q.owned || q.manual || q.sector < 0 || changing(id)) continue
      sectors[q.sector].recipes.forEach((r, k) => {
        if (!r.out[good] || lock(s, id, 'recipe' + k, r)) return
        if (!s.crew.some((_, i) => qualified(s, id, i, r))) return
        // Best is what can be made from the shelves, then from the land.
        const score = Object.entries(r.cost).reduce(
          (a, [c, m]) => a + ((s.stock[c] || 0) >= m ? 0 : gives(c) ? 1 : 10),
          q.queue.length * 0.5 + dist(B[id], B[to]) * 0.01 - r.out[good] * 0.01,
        )
        if (score < best) {
          best = score
          pick = { id, k, r }
        }
      })
    }
    if (pick && orders < 3 && best < (from ? 1 : 25)) {
      const q = sites[pick.id]
      if (q.queue.length < 16) {
        list(pick.id, {
          op: 'recipe' + pick.k,
          priority: 3,
          amount: Math.max(1, Math.min(4, Math.ceil(n / pick.r.out[good]))),
          helper: true,
          until: sim.tick + STALE,
        })
        return note(
          title(to, sites[to]) + ' needs ' + plain(good) + ', so ' + title(pick.id, q) + ' will make some',
        )
      }
    }
    if (!from || s.wanted.length > 5) return
    let near = 70,
      spot = null
    for (const p of spots) {
      if (!from.includes(p.kind) || !grown(s, p.key, sim.tick)) continue
      const r = Math.hypot(p.x - B[to].x, p.y - B[to].y)
      if (r < near && reach(p)) {
        near = r
        spot = p
      }
    }
    if (spot) s.wanted.push(spot.key)
  }
  function schedule() {
    const requests = [],
      orders = []
    for (const [id, q] of sites.entries()) {
      if (!q.queue.length) continue
      for (const o of [...q.queue]) {
        const r = spec(s, id, o.op)
        // Done some other way, or thought of long ago and never started.
        if (!r || o.until < sim.tick) {
          q.queue.splice(q.queue.indexOf(o), 1)
          continue
        }
        if (met(q, o, r)) continue
        orders.push({ id, o, r, priority: o.priority, key: o.key })
      }
    }
    for (const { id, o, r } of orders.sort(byPriority)) {
      const q = sites[id]
      if (
        busy(s, id) ||
        needs(s, id, o.op, r) ||
        (count(r.out) && room(s, id) + count(r.cost) < count(r.out))
      )
        continue
      const i = choose(id, { ...r, op: o.op })
      if (i >= 0) startOrder(id, o, r, i)
    }
    handOver()
    const field = wanting(s),
      need = sites.map((_, id) => demands(s, B, id, field))
    const surplus = (i, k) =>
      Math.max(0, (sites[i].local[k] || 0) - (need[i][k]?.target || 0) - reserved(s, i, k))
    fruitless()
    for (const r of s.routes) requests.push(r)
    for (const [to, q] of sites.entries()) {
      q.requests = {}
      for (const [good, z] of Object.entries(need[to])) {
        const n = z.target - (q.local[good] || 0) - incoming(s, to, good)
        if (n <= 0) continue
        q.requests[good] = n
        if (
          q.manual ||
          s.routes.some(
            (r) => r.to === to && r.good === good && r.target >= z.target && has(sites[r.id], good),
          )
        )
          continue
        let id = -1,
          d = Infinity
        for (let a = 0; a < sites.length; a++) {
          if (a === to || !surplus(a, good) || !has(sites[a], good)) continue
          const len = dist(B[a], B[to]) / (sites[a].sector === 7 ? 1.6 : 1)
          if (len < d) {
            d = len
            id = a
          }
        }
        if (id !== -1) requests.push({ id, to, good, ...z, key: 1e6 + to, auto: true })
        else provide(to, good, n)
      }
    }
    for (const [id, q] of sites.entries()) if (q.fill) supplied(id, q, need[id])
    shareOut(requests, surplus)
    sendHome(requests, field)
    // Whatever was found in a building nobody lives in is carried home, by a few
    // people at a time and after everything else. It stays put for a while first,
    // in case the building is wanted, because its walls will need the wood.
    let porters = s.jobs.filter((j) => j?.home).length
    const most = Math.max(1, Math.floor(population(s) / 4))
    for (const [id, q] of sites.entries()) {
      if (q.owned || q.manual || !q.looted || !count(q.local)) continue
      if (sim.tick < (q.lootedAt || 0) + 900 || q.queue.length || busy(s, id)) continue
      let to = -1,
        best = Infinity
      for (const [k, v] of sites.entries()) {
        if (!protectedSite(v) || v.manual || room(s, k) < 12) continue
        const r = dist(B[id], B[k]) / (v.sector === 7 ? 1.8 : 1)
        if (r < best) {
          best = r
          to = k
        }
      }
      if (to < 0) continue
      for (const [good, n] of Object.entries(q.local))
        if (n > 0 && !s.junk.includes(good))
          requests.push({
            id,
            to,
            good,
            target: (sites[to].local[good] || 0) + incoming(s, to, good) + n,
            priority: 0,
            key: 2e6 + id,
            auto: true,
            home: true,
          })
    }
    const have = totals(s)
    for (const r of requests) if (r.auto) r.worth = worth(s, r.good, have[r.good] || 0)
    for (const r of requests.sort(byNeed)) {
      const { id, to, good } = r,
        q = sites[id]
      const same = (j) => j?.op === 'trade' && j.good === good && j.to === to && j.id === id
      if (s.jobs.filter(same).length >= (r.many || 1)) continue
      // The player has asked for these, so more people see to them.
      if (r.home && porters >= most * (r.many ? 2 : 1)) continue
      const avail = r.auto
        ? surplus(id, good)
        : Math.max(
            0,
            (q.local[good] || 0) -
              Math.max(kept(s, id, good), ...q.queue.map((o) => spec(s, id, o.op)?.cost[good] || 0)) -
              reserved(s, id, good),
          )
      let n = Math.min(
        avail,
        r.once ? r.target : r.target - (sites[to].local[good] || 0) - incoming(s, to, good),
        room(s, to),
      )
      if (n <= 0 || (!r.once && late())) continue
      const i =
        r.who >= 0 && s.hp[r.who] ? r.who : choose(id, { role: 'Supply runner' }, r.home ? 'home' : true)
      if (i < 0 || !ready(i) || unwell(s, i)) continue
      const hands = load(s.crew[i]) + (q.sector === 7 ? 2 * q.bench[0] + (q.dispatch ? 10 : 0) : 0),
        garage = r.vehicle === false ? -1 : ride(i, r, n, hands),
        g = sites[garage]
      n = Math.min(n, hands + (g ? boot(g) : 0))
      const j = {
        id,
        to,
        good,
        op: 'trade',
        label: garage >= 0 ? 'Collect transport' : 'Collect ' + good,
        cargo: 0,
        planned: n,
        garage,
        routeKey: r.auto ? undefined : r.key,
        collectVehicle: garage >= 0,
        home: r.home,
        ...(r.escort != null && s.groups.some((g) => g.key === r.escort) ? { escort: r.escort } : {}),
        ...(garage >= 0 ? { vehicle: g.vehicle } : {}),
      }
      if (r.home) porters++
      walk(i, j, garage >= 0 ? garage : id)
    }
    scour()
    for (const [i, c] of s.crew.entries())
      if (c.home >= 0 && s.hp[i] && !s.jobs[i] && !unwell(s, i)) onSite(i, c.home)
    fetchMeals()
    raiseWalls()
    gather()
    outfit()
  }
  // What a cart, a van or a truck carries on top of a pair of hands.
  const boot = (g) => [0, 6, 12, 22][g.vehicle] + (g.rack ? 3 : 0) + (g.trailer ? 10 : 0)
  // The vehicle to fetch for a load, if any, counting the trips it saves and how far
  // off it is. Next door it is quicker to walk.
  function ride(i, { id, to, good }, n, hands) {
    const from = { x: sim.data[i * 9], y: sim.data[i * 9 + 1] },
      way = (hold) => dist(B[id], B[to]) * (2 * Math.ceil(n / hold) - 1)
    let best = dist(from, B[id]) + way(hands),
      out = -1
    for (const [k, g] of sites.entries()) {
      if (g.sector !== 10 || !g.vehicle || !(g.condition > 0) || g.off) continue
      if (s.jobs.some((j) => j?.garage === k)) continue
      const motor = g.vehicle > 1
      // It must not leave with the last of its own fuel on board.
      if (motor && !has(g, 'Fuel', id === k && good === 'Fuel' ? n + 1 : 1)) continue
      const r = dist(from, B[k]) + (dist(B[k], B[id]) + way(hands + boot(g))) / (motor ? 2 : 1)
      if (r >= best) continue
      best = r
      out = k
    }
    return out
  }
  // A single errand for goods that are not there any more comes off the list.
  function fruitless() {
    for (const r of s.routes.filter((r) => r.once)) {
      if (
        (sites[r.id].local[r.good] || 0) > kept(s, r.id, r.good) ||
        s.jobs.some((j) => j?.routeKey === r.key)
      )
        delete r.empty
      else if (sim.tick - (r.empty ??= sim.tick) > FED_UP) {
        s.routes.splice(s.routes.indexOf(r), 1)
        note('There is no more ' + plain(r.good) + ' to fetch from ' + title(r.id, sites[r.id]))
      }
    }
  }
  // Somewhere the player has asked to be stocked up.
  function supplied(id, q, need) {
    const short = Object.fromEntries(
      Object.entries(need).map(([k, { target }]) => [k, Math.max(0, target - (q.local[k] || 0))]),
    )
    if (count(short) && sim.tick < q.fill) return
    delete q.fill
    note(
      title(id, q) +
        (count(short)
          ? ' is still short of ' + describe(short) + '. There is none to send'
          : ' has all it needs'),
    )
  }
  // Where a building's spare goods go. Food keeps best in a cool store, so home only
  // gets what it can use while it is fresh.
  function bound(id, good) {
    const home = homeOf(s)
    if (good !== 'Food') return home
    const there = (sites[home].local.Food || 0) + incoming(s, home, 'Food')
    if (id !== home && there < KEEPS) return home
    let to = -1
    for (const [k, q] of sites.entries())
      if (k !== id && protectedSite(q) && room(s, k) >= FAIR && cooling(q) < cooling(sites[to] || sites[id]))
        to = k
    return to
  }
  // Whatever outposts can spare is carried home: once, where the player has asked for
  // it, or all the time. Goods with a stock rule are shared out instead, and junk
  // only goes if it was asked for by name.
  function sendHome(requests, field) {
    const home = homeOf(s)
    for (const [id, q] of sites.entries()) {
      const always = s.habits.spare && q.owned && !q.manual && id !== home
      if (home < 0 || (!q.send && !always)) continue
      let some = false
      for (const [good, over] of Object.entries(sparable(s, B, id, field))) {
        const asked = Array.isArray(q.send) && q.send.includes(good)
        if (!asked && (id === home || !(always || q.send === true))) continue
        if (!asked && (good in s.rules || s.junk.includes(good))) continue
        const to = bound(id, good),
          v = sites[to]
        if (to < 0 || to === id || v.manual || room(s, to) < 1) continue
        const there = (v.local[good] || 0) + incoming(s, to, good),
          n =
            good !== 'Food'
              ? over
              : Math.min(over, to === home ? KEEPS - there : Math.max(0, q.local.Food - KEEPS))
        if (n < 1) continue
        some = true
        requests.push({
          id,
          to,
          good,
          target: there + n,
          priority: q.send ? 1 : 0,
          key: 4e6 + id,
          auto: true,
          home: true,
          ...(q.send ? { many: 3 } : {}),
        })
      }
      if (!q.send || some || s.jobs.some((j) => j?.op === 'trade' && j.id === id && !j.cargo)) continue
      delete q.send
      note(title(id, q) + ' has sent all it can spare')
    }
  }
  // Waiting at home by day does not count, and after dark they stay there.
  const fleeing = (i) => {
    const e = sim.agents[i].escape
    return !!e && !(e.rest && !daytime(sim.tick, s.clockOffset).night)
  }
  // When a builder has been driven off, somebody free who is standing at the gate
  // picks up where they stopped.
  function handOver() {
    for (const [i, j] of s.jobs.entries()) {
      if (!j?.evacuated || j.arrived || !perimeterJob(j)) continue
      const away = (k) => Math.hypot(B[j.id].x - sim.data[k * 9], B[j.id].y - sim.data[k * 9 + 1])
      let best = Math.min(16, away(i) - 8),
        who = -1
      for (const k of s.crew.keys())
        if (k !== i && free(s.jobs[k]) && !unwell(s, k) && !fleeing(k) && away(k) < best)
          if (qualified(s, j.id, k, j)) {
            best = away(k)
            who = k
          }
      if (who < 0) continue
      release(i)
      delete j.evacuated
      walk(who, j)
      note(names[who] + ' has taken over from ' + names[i] + ' at ' + title(j.id, sites[j.id]))
    }
  }
  const left = (kind) => spots.some((p) => p.kind === kind && grown(s, p.key, sim.tick))
  // Whether the land still gives something, now or within a day.
  const gives = (good) => {
    const some = kindsOf(good).filter((k) => !kinds[k].once || left(k))
    return some.length ? some : undefined
  }
  // The player has pressed a tree, a rock or a patch of crops.
  function want(key) {
    const p = spots[key]
    if (!p) return
    const kind = kinds[p.kind],
      who = worker(s, key)
    if (!grown(s, key, sim.tick))
      return note(
        kind.rest +
          (kind.once ? '. It will not grow back. Farms grow food' : '. It needs a day to come back'),
      )
    if (s.wanted.includes(key)) {
      s.wanted = s.wanted.filter((k) => k !== key)
      if (who >= 0) cancel(who)
      return
    }
    if (!reach(p)) return note('Nobody can get to that')
    const crew = Object.values(s.crews).reduce((a, b) => a + b, 0)
    if (s.wanted.length >= WANTED + crew) return note('That is plenty to be going on with')
    s.wanted.push(key)
    gather()
    if (worker(s, key) < 0)
      note(kind.title + ' marked. Somebody will go ' + (late() ? 'at first light' : 'when they are free'))
  }
  // Send free people to what has been marked, nearest first.
  function gather() {
    s.wanted = s.wanted.filter((k) => spots[k] && grown(s, k, sim.tick))
    crews()
    for (const k in s.cut) if (grown(s, k, sim.tick)) delete s.cut[k]
    if (late() || (s.habits.lock && homeOf(s) >= 0)) return
    for (const key of s.wanted) {
      if (worker(s, key) >= 0) continue
      const p = spots[key],
        { good, n, sec, label } = kinds[p.kind],
        at = reach(p)
      if (!at) continue
      const away = (b) => Math.hypot(b.x - p.x, b.y - p.y)
      let id = -1,
        near = Infinity
      for (const [k, q] of sites.entries()) {
        if (!table(k) || room(s, k) < n) continue
        // Home first, if they have been asked to bring everything there.
        const r = away(B[k]) + (protectedSite(q) ? 0 : 20) - (s.habits.haul && k === homeOf(s) ? 60 : 0)
        if (r < near) {
          near = r
          id = k
        }
      }
      if (id < 0) continue
      // The field crew go first, then whoever is waiting about at a base.
      const who = handiest((c, x, y) => away({ x, y }) + (c.home < 0 ? 0 : 60))
      if (who < 0) return
      const j = {
        op: 'gather',
        id,
        spot: key,
        at,
        good,
        n,
        label,
        role: 'Supply runner',
        total: sec * 10,
        done: 0,
      }
      s.jobs[who] = j
      Object.assign(sim.agents[who], { busy: true, safe: false, until: 0 })
      path(j, who, id, at)
      j.arrived = false
    }
  }
  // Which place a tree or a rock is in.
  const homes = new Map()
  const zoneFor = (key) => {
    if (!homes.has(key)) homes.set(key, spots[key] ? zoneAt(spots[key].x, spots[key].y).key : '')
    return homes.get(key)
  }
  // Keep as many spots marked in each place as there are people set to gather
  // there: first whatever is shortest at home, then whatever is closest.
  function crews() {
    const base = B[homeOf(s) >= 0 ? s.hub : s.cache]
    for (const [zone, n] of Object.entries(s.crews)) {
      let have = s.wanted.filter((k) => zoneFor(k) === zone).length
      if (have >= n) continue
      const asked = new Set(s.wanted),
        list = spots
          .filter(
            (p) =>
              !asked.has(p.key) &&
              zoneFor(p.key) === zone &&
              !s.junk.includes(kinds[p.kind].good) &&
              grown(s, p.key, sim.tick) &&
              reach(p),
          )
          .map((p) => ({
            key: p.key,
            good: kinds[p.kind].good,
            far: Math.hypot(p.x - base.x, p.y - base.y) * 0.05,
          })),
        // Nobody is sent for more of what is already being fetched.
        coming = {}
      for (const k of s.wanted) {
        const good = kinds[spots[k].kind].good
        coming[good] = (coming[good] || 0) + kinds[spots[k].kind].n
      }
      while (have < n && list.length) {
        let best = Infinity,
          at = 0
        list.forEach((p, i) => {
          const score = p.far - 14 * scarcity(s, p.good, (s.stock[p.good] || 0) + (coming[p.good] || 0))
          if (score < best) {
            best = score
            at = i
          }
        })
        const [p] = list.splice(at, 1)
        coming[p.good] = (coming[p.good] || 0) + kinds[spots[p.key].kind].n
        s.wanted.push(p.key)
        have++
      }
    }
  }

  // ------------------------------------------------------------ the open field
  const plan = (kind, n) =>
    (n === 1
      ? 'A ' + shapes[kind].title.toLowerCase() + ' is'
      : n + ' ' + shapes[kind].title.toLowerCase() + (kind === 'wall' ? ' pieces' : 's') + ' are') +
    ' marked out in the open field'
  function place(kind, keys, tier = 1) {
    if (!shapes[kind]) return
    const { pieces } = s.field,
      rank = strong(kind) && (tier === 1 || s.learned[tiers[tier]?.study]) ? tier : 1
    let n = 0,
      why = ''
    for (const key of keys.slice(0, 60)) {
      const no = problem(s.field, kind, key, rank)
      if (no) {
        why = no
        continue
      }
      if (kind === 'cabin') {
        why = crowded(s)
        if (why) break
      }
      const p = pieces[key]
      if (!p) pieces[key] = { kind, tier: rank, hp: 0, done: false }
      else if (p.drop) {
        delete p.drop
        if (p.kind !== kind || rank > p.tier) p.want = [kind, Math.max(rank, p.tier)]
      } else if (!p.done) Object.assign(p, { kind, tier: rank })
      // What stands there keeps standing until the change is made, and is never
      // swapped for something weaker.
      else if (p.kind === kind && rank <= p.tier) delete p.want
      else p.want = [kind, Math.max(rank, p.tier)]
      n++
    }
    if (n) {
      note(plan(kind, n))
      schedule()
    } else if (why) note(why)
  }
  function unplace(keys) {
    const { pieces } = s.field
    let gone = 0,
      down = 0,
      stays = ''
    for (const key of keys.slice(0, 600)) {
      const p = pieces[key]
      if (!p) continue
      if (p.done && p.kind === 'cabin') {
        stays = p.camp ? 'A camp' : 'A cabin'
        continue
      }
      if (!p.done) {
        delete pieces[key]
        gone++
      } else {
        delete p.want
        p.drop = true
        down++
      }
    }
    if (down) note((down === 1 ? 'A piece is' : down + ' pieces are') + ' coming down in the open field')
    else if (gone) note(gone === 1 ? 'That plan is gone' : gone + ' plans are gone')
    else if (stays) note(stays + ' stays put once it is up')
    schedule()
  }
  // Every wall, gate and tower that is not as good as this yet.
  function strengthen(tier) {
    if (!tiers[tier] || (tiers[tier].study && !s.learned[tiers[tier].study])) return
    let n = 0
    for (const p of Object.values(s.field.pieces)) {
      if (!strong(p.kind) || p.drop || (p.want?.[1] ?? p.tier) >= tier) continue
      if (p.done) p.want = [p.want?.[0] ?? p.kind, tier]
      else p.tier = tier
      n++
    }
    if (n)
      note(
        (n === 1 ? 'A piece is' : n + ' pieces are') + ' to be rebuilt in ' + tiers[tier].title.toLowerCase(),
      )
    schedule()
  }
  // Somewhere to stand while working on a piece, on the nearest side of it.
  function alongside(key, x, y) {
    const [u, v] = middle(key),
      { mark } = parse(key),
      off = { h: 1.3, v: 1.3, t: 1.3, c: 2.6, b: 4 }[mark],
      ways =
        mark === 'h'
          ? [
              [0, 1],
              [0, -1],
            ]
          : mark === 'v'
            ? [
                [1, 0],
                [-1, 0],
              ]
            : [
                [0, 1],
                [0, -1],
                [1, 0],
                [-1, 0],
              ]
    const list = ways
      .map(([a, b]) => [u + a * off + (mark === 't' ? 0.9 : 0), v + b * off])
      .sort((a, b) => Math.hypot(a[0] - x, a[1] - y) - Math.hypot(b[0] - x, b[1] - y))
    return list.find(footing) || list[0]
  }
  // Send builders out with as much as they can carry, each to a few pieces that
  // are close together.
  function raiseWalls() {
    const { pieces } = s.field
    // Knocked down before anybody could take it down, so there is nothing left to do.
    for (const k in pieces) if (pieces[k].drop && !pieces[k].done) delete pieces[k]
    if (late() || (s.habits.lock && homeOf(s) >= 0)) return
    const out = s.jobs.filter((j) => j?.op === 'raise'),
      taken = new Set(out.flatMap((j) => j.keys)),
      todo = Object.keys(pieces).filter((k) => !taken.has(k) && due(pieces[k]))
    if (!todo.length) return
    // What others are already on their way to pick up.
    const left = new Map()
    const stock = (id, k) => {
      const key = id + k
      if (!left.has(key))
        left.set(
          key,
          (sites[id].local[k] || 0) -
            kept(s, id, k) -
            reserved(s, id, k) -
            out.reduce((n, j) => n + (j.fetch && j.id === id ? j.load[k] || 0 : 0), 0),
        )
      return left.get(key)
    }
    const stores = sites.flatMap((q, id) => (table(id) && !q.threat ? [id] : []))
    let teams = out.length
    const most = Math.max(2, Math.ceil(population(s) / 3))
    for (const first of todo) {
      if (teams >= most) return
      if (taken.has(first)) continue
      const [x, y] = middle(first),
        needs = Object.entries(bill(pieces[first])),
        id = [...stores]
          .sort((a, b) => Math.hypot(B[a].x - x, B[a].y - y) - Math.hypot(B[b].x - x, B[b].y - y))
          .find((id) => needs.every(([k, n]) => stock(id, k) >= n))
      if (id === undefined) continue
      const start = needs.length ? B[id] : { x, y },
        who = handiest(
          (c, u, v) =>
            Math.hypot(u - start.x, v - start.y) + (c.home < 0 ? 0 : 60) - (c.role === 'Builder' ? 25 : 0),
        )
      if (who < 0) return
      const keys = [],
        goods = {},
        room = load(s.crew[who])
      let at = [x, y]
      const near = todo
        .filter((k) => !taken.has(k))
        .map((k) => [k, middle(k)])
        .filter(([, m]) => Math.hypot(m[0] - x, m[1] - y) < 18)
      while (keys.length < 6 && near.length) {
        near.sort(
          (a, b) =>
            Math.hypot(a[1][0] - at[0], a[1][1] - at[1]) - Math.hypot(b[1][0] - at[0], b[1][1] - at[1]),
        )
        const [key, mid] = keys.length
            ? near.shift()
            : near.splice(
                near.findIndex(([k]) => k === first),
                1,
              )[0],
          cost = Object.entries(bill(pieces[key]))
        // A cabin takes more than anybody can carry at once, but is one job.
        if (keys.length && count(goods) + cost.reduce((n, [, m]) => n + m, 0) > room) break
        if (!cost.every(([k, n]) => stock(id, k) >= n)) continue
        for (const [k, n] of cost) {
          goods[k] = (goods[k] || 0) + n
          left.set(id + k, stock(id, k) - n)
        }
        keys.push(key)
        taken.add(key)
        at = mid
      }
      const j = {
        op: 'raise',
        id,
        keys,
        load: goods,
        fetch: count(goods) > 0,
        label: 'Building in the open field',
        role: 'Builder',
        total: 0,
        done: 0,
      }
      s.jobs[who] = j
      Object.assign(sim.agents[who], { busy: true, safe: false, until: 0 })
      if (j.fetch) path(j, who, id)
      else {
        j.cost = {}
        onward(who, j)
      }
      j.arrived = false
      teams++
    }
  }
  // On to the next piece they have the materials for.
  function onward(i, j) {
    const { pieces } = s.field
    while (j.keys.length && !(pieces[j.keys[0]] && due(pieces[j.keys[0]]))) j.keys.shift()
    const key = j.keys[0]
    if (!key) {
      // Anything over goes back where it came from.
      credit(sites[j.id].local, j.cost || {})
      j.cost = {}
      return release(i)
    }
    const p = pieces[key],
      what = due(p),
      [kind, tier] = p.want || [p.kind, p.tier]
    j.total = Math.round(10 * (what === 'drop' || what === 'mend' ? 2.5 : effort(kind, tier)))
    j.done = 0
    j.arrived = false
    j.at = alongside(key, sim.data[i * 9], sim.data[i * 9 + 1])
    path(j, i, j.id, j.at)
  }
  function erect(i, j) {
    const c = s.crew[i],
      q = sites[j.id]
    sim.agents[i].safe = false
    if (j.fetch) {
      // Somebody else has had the last of it.
      if (Object.entries(j.load).some(([k, n]) => !has(q, k, n))) return release(i)
      credit(q.local, j.load, -1)
      j.cost = j.load
      j.fetch = false
      j.load = {}
      return onward(i, j)
    }
    const key = j.keys[0],
      p = s.field.pieces[key]
    if (!p || !due(p)) return onward(i, j)
    j.arrived = true
    turnTo(i, ...middle(key))
    j.done +=
      strength(i, j) * (1 + hope(s)) * (1 + 0.06 * s.charter.craft) * (1 + 0.12 * (skill(c, 'Builder') - 1))
    if (j.done < j.total) return
    const paid = Object.entries(bill(p))
    // It was knocked down while they were on the way with only enough to mend it.
    if (paid.some(([k, n]) => (j.cost[k] || 0) < n)) {
      j.keys.shift()
      return onward(i, j)
    }
    for (const [k, n] of paid) j.cost[k] -= n
    finish(key, p, j.id)
    award(c, 'Builder', 1)
    j.keys.shift()
    onward(i, j)
  }
  function finish(key, p, id) {
    const what = due(p)
    s.field.rev++
    if (what === 'drop') {
      // Half of it is good enough to use again.
      const back = Object.fromEntries(
        Object.entries(price(p.kind, p.tier)).map(([k, n]) => [k, Math.floor(n / 2)]),
      )
      credit(sites[id].local, back)
      const [x, y] = middle(key)
      gain({ x, y }, back)
      delete s.field.pieces[key]
      return
    }
    if (what === 'change') {
      ;[p.kind, p.tier] = p.want
      delete p.want
    }
    if (what !== 'mend') s.tale.built++
    if (what !== 'mend') sim.event('built', ...middle(key))
    p.done = true
    p.hp = toughness(p.kind, p.tier)
    if (p.kind !== 'cabin' || what !== 'build') return
    found(key, number(s.field))
    note('A cabin is ready in the open field. Give it any work you like')
  }
  // A new building in the open field, with a number of its own from now on.
  function found(key, id, more) {
    Object.assign(s.field.pieces[key], { site: id, ...more })
    Object.assign(sites[id], {
      absent: false,
      owned: true,
      looted: true,
      stripped: true,
      sleeps: SLEEPS,
      ...more,
    })
    moved(id, ...middle(key))
  }
  // Walls in the open field that go all the way round become home. People live in
  // the cabin that is there, and where there is none they pitch a camp.
  function encamp([x, y]) {
    const ring = (s.yards || []).find((v) => v.field && within(v.line, x, y))
    if (!ring) return note('The walls in the open field have to go all the way round first')
    const far = (id) => Math.hypot(B[id].x - x, B[id].y - y)
    if (ring.ids.length) return settle([...ring.ids].sort((a, b) => far(a) - far(b))[0])
    const key = pitch(s.field, ring),
      id = number(s.field)
    if (!key) return note('There is no room for a camp in there. It takes two squares by two, kept clear')
    if (id < 0) return note('There is no room for another camp in the open field')
    s.field.pieces[key] = { kind: 'cabin', tier: 1, hp: toughness('cabin', 1), done: true }
    s.field.rev++
    found(key, id, { camp: true })
    sim.event('built', ...middle(key))
    settle(id)
  }
  // How much one of them gets done in a tick, with whoever lends a hand. The hungry
  // and the thirsty are slower, and those who are well looked after a little quicker.
  function strength(i, j) {
    const c = s.crew[i]
    return (
      (1 + 0.5 * Math.min(HANDS, helpers(i, j))) *
      (c.hungry ? 0.5 : 1) *
      (c.dry ? 0.8 : 1) *
      (1 + ((c.happiness ?? 65) - 65) / 400)
    )
  }
  // Free members of their group who are with them lend a hand.
  const helpers = (i, j) =>
    (groupOf(s, i)?.members || []).filter(
      (k) =>
        k !== i &&
        s.hp[k] &&
        !unwell(s, k) &&
        !s.jobs[k] &&
        (sim.agents[k].helping === j.id ||
          Math.hypot(sim.data[k * 9] - sim.data[i * 9], sim.data[k * 9 + 1] - sim.data[i * 9 + 1]) < 8),
    ).length
  // Face what they are working on.
  const turnTo = (i, x, y) =>
    (sim.agents[i].facing = Math.round(Math.atan2(sim.data[i * 9 + 1] - y, x - sim.data[i * 9]) * 100) / 100)
  // At the spot. Once it is done they carry it home like any other load.
  function reap(i, j) {
    const c = s.crew[i]
    sim.agents[i].safe = false
    if (!grown(s, j.spot, sim.tick)) return release(i)
    j.arrived = true
    turnTo(i, spots[j.spot].x, spots[j.spot].y)
    j.done += strength(i, j) * (1 + hope(s)) * (1 + 0.12 * (skill(c, 'Supply runner') - 1))
    if (j.done < j.total) return
    useUp(s, spots[j.spot], sim.tick)
    gain(spots[j.spot], { [j.good]: j.n })
    s.tale.gathered += j.n
    visited(s, spots[j.spot].x, spots[j.spot].y)
    if (spots[j.spot].kind === 'tree') sim.event('tree', spots[j.spot].x, spots[j.spot].y, 0, i)
    if (kinds[spots[j.spot].kind].once && !left(spots[j.spot].kind))
      note('The last wild crops are picked. From now on food comes from farms')
    s.wanted = s.wanted.filter((k) => k !== j.spot)
    award(c, 'Supply runner', 1)
    // Whatever they and their helpers cannot carry waits there for another trip.
    const n = Math.min(j.n, load(c) * (1 + helpers(i, j)))
    if (n < j.n)
      s.drops.push({
        key: s.nextDrop++,
        pos: j.at.slice(),
        id: j.id,
        to: j.id,
        good: j.good,
        cargo: j.n - n,
        auto: sim.tick + 50,
      })
    walk(i, {
      op: 'trade',
      id: j.id,
      to: j.id,
      good: j.good,
      cargo: n,
      planned: 0,
      label: 'Deliver ' + j.good,
    })
  }
  // Anyone with nothing to eat or drink in reach goes to a base that has some.
  // After dark only somebody already wasting away will risk it. Whoever keeps a post
  // holds out longer, and comes back to it.
  function fetchMeals() {
    const t = sim.tick,
      { night } = daytime(t, s.clockOffset)
    for (const [i, c] of s.crew.entries()) {
      const j = s.jobs[i],
        post = j?.arrived && ['guard', 'hide'].includes(j.op) ? { op: j.op, id: j.id, label: j.label } : null
      if (!s.hp[i] || unwell(s, i) || j?.op === 'equip' || !(post || ready(i))) continue
      const brink = night ? 0 : post ? 0.1 : 0.35
      for (const [due, goods, label] of [
        [c.drink, ['Water'], 'Get some water'],
        [c.meal, ['Food', 'Rations'], 'Get something to eat'],
      ]) {
        if (fed(due, t) > brink) continue
        let best = Infinity,
          id = -1
        for (const [k, q] of sites.entries()) {
          if (!table(k) || q.threat || !goods.some((g) => has(q, g))) continue
          const r = Math.hypot(B[k].x - sim.data[i * 9], B[k].y - sim.data[i * 9 + 1])
          if (r < best) {
            best = r
            id = k
          }
        }
        if (id < 0 || best < TABLE) continue
        walk(i, { id, op: 'equip', label, total: 0, done: 0, ...(post ? { post, told: true } : {}) })
        break
      }
    }
  }
  // People with nothing better to do go and pick up a weapon or armour.
  function outfit() {
    const going = sites.map((_, id) => s.jobs.filter((j) => j?.op === 'equip' && j.id === id).length)
    for (const [i, c] of s.crew.entries()) {
      if (!ready(i) || unwell(s, i) || s.jobs[i]?.op === 'equip') continue
      let best = Infinity,
        id = -1
      for (const [k, q] of sites.entries()) {
        if (!table(k) || q.threat || going[k]) continue
        const r = Math.hypot(B[k].x - sim.data[i * 9], B[k].y - sim.data[i * 9 + 1])
        if (r < best && wants(c.kit, q)) {
          best = r
          id = k
        }
      }
      if (id < 0) continue
      going[id]++
      walk(i, { id, op: 'equip', label: 'Collect ' + word(wants(c.kit, sites[id])), total: 0, done: 0 })
    }
  }
  function transport(i, j) {
    const { id, to, good } = j,
      q = sites[id],
      dest = sites[to],
      r = s.routes.find((a) => a.key === j.routeKey)
    if (j.pickup) {
      const drop = s.drops.find((d) => d.key === j.pickup)
      if (!drop) return release(i)
      j.cargo = Math.min(drop.cargo, load(s.crew[i]))
      drop.cargo -= j.cargo
      // Too much for one, so the rest waits for somebody else.
      if (drop.cargo) Object.assign(drop, { assigned: null, auto: sim.tick + 20 })
      else s.drops.splice(s.drops.indexOf(drop), 1)
      delete j.pickup
    } else if (j.collectVehicle) {
      const g = sites[j.garage]
      if (g.sector !== 10 || !g.vehicle || (g.vehicle > 1 && !use(g, 'Fuel'))) {
        // Somebody has had the last of the fuel, so they go on foot.
        delete j.garage
        delete j.vehicle
        j.planned = Math.min(j.planned, load(s.crew[i]))
      } else {
        g.condition = Math.max(0, g.condition - (g.vehicle === 1 ? 3 : 6) / (g.tuned ? 2 : 1))
        j.motor = g.vehicle >= 2
        j.vehicle = g.vehicle
      }
      j.collectVehicle = false
      j.label = 'Collect ' + good
      return walk(i, j, id)
    } else if (j.cargo) {
      if (count(dest.local) + reservedOutput(s, to) + j.cargo > cap(dest)) return noRoom(i, j)
      dest.local[good] = (dest.local[good] || 0) + j.cargo
      award(s.crew[i], 'Supply runner', 2)
      note(names[i] + ' delivered ' + j.cargo + ' ' + plain(good) + ' to ' + title(to, dest))
      gain(B[to], { [good]: j.cargo })
      if (j.routeKey !== undefined) s.tale.carried += j.cargo
      j.cargo = 0
      release(i)
      // Whatever they were told to do with their hands full.
      if (j.then) tell([i], j.then)
      return
    } else {
      const n = Math.min(
        j.planned ?? 5,
        Math.max(0, (q.local[good] || 0) - kept(s, id, good)),
        room(s, to) + (j.planned || 0),
      )
      if (n <= 0) return release(i)
      use(q, good, n)
      j.planned = 0
      j.cargo = n
      if (r?.once) {
        r.target -= n
        if (r.target <= 0) s.routes.splice(s.routes.indexOf(r), 1)
      }
    }
    j.label = 'Deliver ' + good
    walk(i, j, to)
  }
  // The shelves are full. After a little while they try the closest base that has
  // room, and in the end they leave it outside, because there is other work to do.
  function noRoom(i, j) {
    const { to, good } = j,
      waited = sim.tick - (j.since ??= sim.tick)
    j.label = 'Waiting for space'
    if (waited < PATIENCE || waited % 10) return
    let best = Infinity,
      id = -1
    for (const [k, q] of sites.entries()) {
      const r = dist(B[to], B[k])
      if (k === to || r >= best || !table(k) || q.threat || q.manual || room(s, k) < j.cargo) continue
      best = r
      id = k
    }
    if (id >= 0) {
      note(
        title(to, sites[to]) +
          ' is full, so ' +
          names[i] +
          ' is taking the ' +
          plain(good) +
          ' to ' +
          title(id, sites[id]),
      )
      delete j.since
      return walk(i, Object.assign(j, { to: id, label: 'Deliver ' + good }), id)
    }
    if (waited < FED_UP) return
    s.drops.push({
      key: s.nextDrop++,
      pos: [sim.data[i * 9], sim.data[i * 9 + 1]],
      id: to,
      to,
      good,
      cargo: j.cargo,
      auto: sim.tick + 2 * FED_UP,
    })
    note(
      'No store has room, so ' +
        names[i] +
        ' has left ' +
        j.cargo +
        ' ' +
        plain(good) +
        ' outside ' +
        title(to, sites[to]),
    )
    j.cargo = 0
    release(i)
  }
  // Once a minute the village takes stock, so that it can tell what is running out.
  // Room that was only there for what the last workplace left behind goes with it.
  function stocktake() {
    s.past.push({ at: sim.tick, had: amounts(s) })
    if (s.past.length > PAST) s.past.shift()
    for (const [id, q] of sites.entries())
      if (q.floor) q.floor = Math.min(q.floor, count(q.local) + incoming(s, id))
  }
  // Once a minute, fresh food that is not kept cool goes off. Only what is over a
  // sensible amount, so a small store is always safe.
  function rot() {
    for (const [id, q] of sites.entries()) {
      const n = spoils(q)
      if (!n) continue
      q.rot = (q.rot || 0) + n
      const gone = Math.floor(q.rot)
      if (!gone) continue
      q.rot -= gone
      use(q, 'Food', gone)
      gain(B[id], { Food: -gone })
    }
  }
  // Another camp comes to the gate by day, waits a while, and goes home.
  function traders() {
    const t = sim.tick,
      home = homeOf(s),
      { hour, night } = daytime(t, s.clockOffset)
    if (s.trader) {
      if (t < s.trader.until && home === s.trader.id && !night) return
      note('The traders from ' + s.trader.from + ' have moved on')
      s.trader = null
      s.nextTrader = t + 6000 + Math.floor(sim.rand() * 5000)
      return
    }
    if (t < s.nextTrader || home < 0 || night || hour > 16) return
    const offers = bargain(s, home, totals(s), sim.rand)
    if (!offers.length) {
      s.nextTrader = t + 600
      return
    }
    s.trader = { id: home, from: camps[Math.floor(sim.rand() * camps.length)], until: t + STAY, offers }
    note('Traders from ' + s.trader.from + ' are at the gate of ' + title(home, sites[home]))
  }
  function swap(key) {
    const o = s.trader?.offers.find((o) => o.key === key),
      id = s.trader?.id,
      q = sites[id]
    if (!o || !o.left) return
    const [give, n] = o.give,
      [want, m] = o.want
    if ((q.local[want] || 0) - reserved(s, id, want) < m)
      return note('There is not enough ' + plain(want) + ' at ' + title(id, q))
    if (n > m && room(s, id) + m < n) return note('There is no room for it at ' + title(id, q))
    use(q, want, m)
    credit(q.local, { [give]: n })
    gain(B[id], { [give]: n, [want]: -m })
    o.left--
    note('Traded ' + m + ' ' + plain(want) + ' for ' + n + ' ' + plain(give))
  }
  // How dangerous each route is just now, and whether anybody is set upon.
  function roads() {
    const { night } = daytime(sim.tick, s.clockOffset),
      out = []
    for (let z = sim.people; z < sim.count; z++)
      if (!sim.agents[z].dead) out.push([sim.data[z * 9], sim.data[z * 9 + 1]])
    const peril = (id, to) => danger(dist(B[id], B[to]), night, along(B[id], B[to], out))
    for (const r of s.routes) r.risk = Math.round(peril(r.id, r.to) * 100) / 100
    // Nobody is surprised with a pair of eyes in the sky.
    if (sim.tick < s.nextAmbush || s.recon > sim.tick) return
    for (const [i, j] of s.jobs.entries()) {
      if (j?.op !== 'trade' || !j.cargo || j.arrived || !s.hp[i] || j.id === j.to) continue
      if (dist(B[j.id], B[j.to]) < SHORT) continue
      const x = sim.data[i * 9],
        y = sim.data[i * 9 + 1],
        far = (id) => Math.hypot(B[id].x - x, B[id].y - y) > 14
      if (!far(j.id) || !far(j.to)) continue
      if (yardAt(s.yards, x, y) >= 0 || (s.yards || []).some((v) => beside(v.line, x, y).r < 12)) continue
      const chance =
        0.02 *
        peril(j.id, j.to) *
        (escorts(i, j).length ? 0.4 : 1) *
        (s.scout > sim.tick || s.radio ? 0.4 : 1)
      if (sim.rand() >= chance) continue
      const n = ambush(i, 2 + Math.floor(sim.rand() * 2))
      if (!n) continue
      s.nextAmbush = sim.tick + (night ? 1500 : 2600)
      note(names[i] + ' has been ambushed on the way to ' + title(j.to, sites[j.to]))
      return
    }
  }
  // Those of the escort who are with the courier now.
  const escorts = (i, j, within = 12) =>
    j.escort == null
      ? []
      : (s.groups.find((g) => g.key === j.escort)?.members || []).filter(
          (k) =>
            k !== i &&
            s.hp[k] &&
            !unwell(s, k) &&
            !s.jobs[k] &&
            Math.hypot(sim.data[k * 9] - sim.data[i * 9], sim.data[k * 9 + 1] - sim.data[i * 9 + 1]) < within,
        )
  // How fast a load can go: slower by hand when it is heavy, and in step with
  // an escort that has fallen a little behind.
  function pace(i) {
    const j = s.jobs[i]
    if (j?.op !== 'trade') return 1
    return burden(j) * (!escorts(i, j, 5).length && escorts(i, j, 30).length ? 0.55 : 1)
  }
  function utilities(burn) {
    const generators = [],
      far = (a, g) => !g.q.grid && dist(B[a], B[g.id]) > 26 + 14 * g.q.bench[1]
    s.radio = false
    for (const [id, q] of sites.entries()) {
      q.staffed = s.crew.filter((c, i) => at(i, id)).length
      q.demand =
        (q.rank >= 3 ? Math.max(1, q.rank - 2) : 0) + (q.mods.Lights ? 1 : 0) + (q.mods.PoweredGates ? 1 : 0)
      q.powered = !q.off && q.demand === 0
    }
    for (const [id, q] of sites.entries()) {
      if (q.sector !== 8) continue
      q.demand = 0
      q.supply = 0
      q.spare = 0
      if (q.off || !protectedSite(q)) {
        q.powered = false
        continue
      }
      // It only runs while something needs it, and stands ready the rest of the time.
      const needed = sites.some((v, k) => v.demand && !v.off && !far(k, { q, id }))
      if (burn && needed && !(q.until > sim.tick) && !q.turbine && use(q, 'Fuel'))
        q.until = sim.tick + 600 + 240 * (q.bench[0] - 1)
      const live = q.turbine || q.until > sim.tick || (!needed && has(q, 'Fuel'))
      q.supply = live
        ? 4 * q.bench[0] + (q.turbine ? 4 : 0)
        : q.battery
          ? Math.min(q.charge, 2 * q.bench[2])
          : 0
      q.spare = q.supply
      q.powered = !!q.supply
      generators.push({ q, id, live, on: q.turbine || q.until > sim.tick })
    }
    for (const [i, q] of sites.entries())
      if (q.demand && !q.off) {
        const g = generators.find((g) => g.q.spare >= q.demand && !far(i, g))
        if (g) {
          g.q.spare -= q.demand
          q.powered = true
          q.source = g.id
        } else delete q.source
      }
    if (burn)
      for (const { q, live, on } of generators)
        if (q.battery)
          q.charge = Math.min(
            q.bench[2] * 200,
            Math.max(0, q.charge + (on ? q.spare : live ? 0 : q.spare - q.supply)),
          )
    s.radio = sites.some((q) => q.sector === 11 && q.relay && q.powered)
  }
  // Everyone eats and drinks on their own clock, wherever there is something
  // within reach. A minute late and it starts to tell.
  function meals() {
    const t = sim.tick
    for (const [i, c] of s.crew.entries()) {
      if (!s.hp[i]) continue
      const x = sim.data[i * 9],
        y = sim.data[i * 9 + 1]
      const take = (good) => {
        let best = TABLE,
          q = null
        for (const [id, v] of sites.entries()) {
          if (!has(v, good) || !table(id)) continue
          const r = Math.hypot(B[id].x - x, B[id].y - y)
          if (r < best) {
            best = r
            q = v
          }
        }
        return !!q && use(q, good)
      }
      c.meal ??= t + ((i * 97) % MEAL)
      c.drink ??= t + ((i * 97 + 400) % MEAL)
      if (t >= c.meal) {
        if (take('Food')) c.meal = t + MEAL
        else if (take('Rations')) c.meal = t + 2 * MEAL
        c.hungry = t > c.meal + 600
      }
      if (t >= c.drink) {
        if (take('Water')) c.drink = t + MEAL
        c.dry = t > c.drink + 600
      }
      if (c.hungry && c.dry && !s.care[i] && t % 600 < 10 && sim.rand() < 0.12) {
        s.care[i] = { sick: true }
        note(names[i] + ' is ill from hunger and thirst')
      }
    }
  }
  // Somebody whose bar is empty wastes away, faster from thirst than hunger.
  function starve() {
    const t = sim.tick
    for (const [i, c] of s.crew.entries()) {
      if (!s.hp[i]) continue
      const thirst = !fed(c.drink, t),
        hunger = !fed(c.meal, t)
      const harm = (thirst && t % 50 === 0 ? 1 : 0) + (hunger && t % 100 === 0 ? 1 : 0)
      if (!harm) continue
      s.hp[i] = Math.max(0, s.hp[i] - harm)
      if (!s.hp[i]) lost(i, false, thirst ? 'thirst' : 'hunger')
    }
  }
  // Room for one more, or why there is not.
  const spare = () => Math.max(0, capacity(s) - reservedPeople(s))
  // People who had been hiding in a building come out once it has been searched.
  // If there is no bed for them yet, they wait there until there is.
  function comeOut(id) {
    const q = sites[id],
      n = Math.min(q.people || 0, spare())
    if (!q.people) return
    for (let k = 0; k < n; k++) recruit(id, null, true)
    q.people -= n
    const left = q.people
    if (n)
      note(
        (n === 1 ? names[s.last] + ' was' : plenty(n) + ' people were') +
          ' hiding in ' +
          title(id, q) +
          (n === 1 ? ' and has joined you' : ' and have joined you') +
          (left ? '. ' + plenty(left) + ' more will come when there are beds' : ''),
      )
    else
      note(
        plenty(left) +
          (left === 1 ? ' person is' : ' people are') +
          ' hiding in ' +
          title(id, q) +
          '. They will come when there are beds',
      )
  }
  // Those still waiting are asked again every so often.
  function waiting() {
    if (!spare()) return
    const id = sites.findIndex((q) => q.people && (q.looted || q.owned))
    if (id >= 0) comeOut(id)
  }
  // Once a day somebody on the road may ask to stay, if there is a safe base
  // with a bed, food and water for them. The more people there are, the further
  // word gets round, and the more turn up together.
  function visitor() {
    const t = sim.tick
    s.visit ??= t + 3000 + Math.floor(sim.rand() * 3000)
    if (t < s.visit) return
    s.visit = t + 8200 + Math.floor(sim.rand() * 4000)
    const base = sites.findIndex((q, id) => protectedSite(q) && (id === s.cache || q.sector >= 0))
    if (base < 0) return
    const short =
      reservedPeople(s) >= capacity(s)
        ? 'there is no spare bed'
        : mealsIn(s.stock) < population(s)
          ? 'food is short'
          : s.stock.Water < population(s)
            ? 'water is short'
            : ''
    if (short) return note('A stranger asked to stay, but ' + short)
    const party = Math.min(spare(), Math.max(1, Math.round(population(s) * WORD)))
    if (party === 1) return recruit(base)
    for (let k = 0; k < party; k++) recruit(base, null, true)
    note(
      plenty(party) + ' people on the road have asked to stay, and joined you at ' + title(base, sites[base]),
    )
  }
  function recruit(id, child, quiet) {
    if (child ? population(s) >= SURVIVORS : reservedPeople(s) >= capacity(s)) return false
    // Nobody takes the name of somebody who has died while there are others left.
    let i = sim.people < SURVIVORS ? -1 : s.hp.indexOf(0)
    if (i < 0) {
      i = sim.people
      const zombies = sim.count - sim.people
      sim.data.copyWithin((i + 1) * 9, i * 9, sim.count * 9)
      for (let n = sim.count; n > i; n--) sim.agents[n] = sim.agents[n - 1]
      for (let k = 0; k < i; k++) if (sim.agents[k].threat >= i) sim.agents[k].threat++
      sim.people++
      sim.resize(zombies)
    }
    const b = B[id],
      r = road([b.x, b.y])
    sim.agents[i] = {
      a: r.a,
      b: r.b,
      progress: r.t,
      goal: -1,
      mode: 0,
      speed: 1,
      until: 0,
      disperse: 0,
      threat: -1,
      cool: sim.tick + 120,
    }
    sim.data.set([...r.q, 0, 0, 0, 0, 0, 0, 0], i * 9)
    s.hp[i] = 100
    s.care[i] = s.jobs[i] = null
    const role = professions[(child?.uid ?? i) % professions.length]
    s.crew[i] = {
      role,
      xp: { [role]: child ? 6 + Math.min(30, child.lessons * 3) : 12 },
      home: -1,
      adult: true,
      uid: child?.uid ?? s.uid++,
      ...(child ? { parents: child.parents } : {}),
      known: [...new Set([id, ...(s.hub >= 0 ? [s.hub] : [])])],
      born: atTime(s, sim.tick) - 18 * 365 * 1440,
      happiness: 70,
    }
    s.last = i
    if (!child) s.tale.joined++
    gain(b, { People: 1 })
    if (!quiet) note(names[i] + ' has joined you at ' + title(id, sites[id]))
    return true
  }
  function complete(i, j, q) {
    const { op, id, action: a } = j,
      c = s.crew[i]
    if (op === 'clear') {
      q.threat = 0
      scuffle(i)
    }
    if (op === 'claim') q.owned = true
    if (op.startsWith('town:')) s.charter[op.slice(5)] = Math.min(4, s.charter[op.slice(5)] + 1)
    if (op === 'wall') {
      q.wall++
      q.integrity = wallHP(q)
    }
    if (op === 'repair') q.integrity = wallHP(q)
    if (op === 'scavenge') {
      q.looted = true
      comeOut(id)
    }
    if (op === 'strip') q.stripped = true
    if (op === 'scavenge' || op === 'strip') q.lootedAt = sim.tick - (c.forage ? 900 : 0)
    if (['residence', 'nursery', 'school'].includes(op)) q[op] = true
    if (op === 'bed') q.beds = (q.beds || 0) + 1
    if (op === 'crate') q.extra += 40
    if (op.startsWith('study:')) s.learned[op.slice(6)] = true
    if (op.startsWith('fit:')) {
      const k = op.slice(4)
      q.mods[k] = true
      q.integrity = wallHP(q)
    }
    if (op.startsWith('sector')) {
      q.off = false
      if (q.sector >= 0) q.archive[q.sector] = { rank: q.rank, bench: q.bench }
      q.sector = +op.slice(6)
      const old = q.archive[q.sector]
      q.rank = old?.rank || 1
      q.bench = old?.bench || sectors[q.sector].stations.map(() => 1)
      q.floor = Math.max(q.floor || 0, count(q.local) + incoming(s, id))
    }
    if (op === 'upgrade') q.rank++
    if (/^(wall|repair|fit:|sector|upgrade|bench|residence|nursery|school|bed|crate)/.test(op))
      sim.event('built', B[id].x, B[id].y, 0, i)
    if (op.startsWith('bench')) q.bench[+op.slice(5)]++
    if (j.train) {
      c.role = j.role
      c.xp[j.role] = Math.max(c.xp[j.role] || 0, thresholds[Math.min(4, skill(c, j.role))])
    } else award(c, j.role, Math.max(1, Math.min(8, Math.round(j.sec / 5))))
    if (j.out) {
      credit(q.local, j.out)
      gain(B[id], j.out)
    }
    finished(s, j, B[id])
    if (a) {
      if (['recruit', 'rescue'].includes(a)) {
        if ((a === 'rescue' && !s.signals) || !spare()) {
          credit(q.local, j.cost)
          note('Nobody came to ' + title(id, q) + '. There is no spare bed for them')
          return release(i)
        }
        const n = Math.min(arriving(a, q), spare())
        if (n === 1) recruit(id)
        else {
          for (let k = 0; k < n; k++) recruit(id, null, true)
          note(plenty(n) + ' people have joined you at ' + title(id, q))
        }
        if (a === 'rescue') s.signals--
      } else if (a === 'signal') s.signals++
      else if (a === 'scout') s.scout = Math.max(s.scout || 0, sim.tick + 900)
      else if (a === 'recon') s.scout = s.recon = sim.tick + 3000
      else if (['drill', 'officer', 'master'].includes(a)) {
        for (const k of staff(s, id))
          if (at(k, id)) award(s.crew[k], s.crew[k].role, { drill: 12, officer: 26, master: 45 }[a])
      } else if (a === 'expand' || a === 'shelves') q.extra += a === 'expand' ? 100 : 300
      else if (['rack', 'trailer', 'grid', 'battery', 'turbine', 'dispatch', 'relay'].includes(a)) q[a] = true
      else if (['cart', 'van', 'truck'].includes(a)) {
        q.vehicle = { cart: 1, van: 2, truck: 3 }[a]
        q.condition = 100
        delete q.tuned
      } else if (a === 'service') q.condition = 100
      else if (a === 'overhaul') {
        q.condition = 100
        q.tuned = true
      } else if (a !== 'guard')
        s.buffs[a] = {
          id,
          until:
            sim.tick +
            ({ organise: 120, expedite: 180, watch: 180, oversight: 240, command: 300, patrol: 180 }[a] ||
              120) *
              10,
        }
    }
    note(
      title(id, q) +
        ': ' +
        (count(j.out || {}) ? describe(j.out) + ' ready' : j.label.toLowerCase() + ' finished'),
    )
    if (j.repeat || j.target || j.amount > 1)
      list(id, {
        op,
        priority: j.priority,
        repeat: j.repeat,
        target: j.target,
        amount: Math.max(1, (j.amount || 1) - 1),
      })
    release(i)
    if (a === 'guard') sentries(id, q.rank)
  }
  // A guard for every base that has none, the weakest walls first. Those posted at the
  // Barracks go before anybody else, and somebody with a weapon if there is one.
  function sentries(from, n) {
    const bare = sites
      .flatMap((q, k) =>
        protectedSite(q) && !s.jobs.some((j) => j?.op === 'guard' && j.id === k) ? [k] : [],
      )
      .sort((a, b) => sites[a].integrity - sites[b].integrity || a - b)
    for (const id of bare.slice(0, n)) {
      const who = handiest((c, x, y) =>
        c.home >= 0 && c.home !== from
          ? Infinity
          : Math.hypot(x - B[id].x, y - B[id].y) + (c.home === from ? 0 : 60) - (armed(c.kit) ? 90 : 0),
      )
      if (who < 0) return
      onSite(who, id, 'guard')
      note(names[who] + ' is on guard at ' + title(id, sites[id]))
    }
  }
  function advance(i, j) {
    if (j.op === 'gather') return reap(i, j)
    if (j.op === 'raise') return erect(i, j)
    const q = sites[j.id],
      a = sim.agents[i],
      c = s.crew[i]
    j.arrived = true
    // Whoever has business at a base takes what they need from its stores.
    if (sim.tick % 10 === i % 10 && table(j.id)) equip(c, q)
    a.safe = (!!protectedSite(q) && !perimeterJob(j)) || j.op === 'hide'
    if (j.op === 'trade') return transport(i, j)
    if (j.op === 'equip') {
      const got = equip(c, q)
      if (got.length) note(names[i] + ' has picked up ' + got.map(word).join(' and '))
      // Told to eat, they do, whether or not it was time for it.
      if (j.eat)
        for (const [due, goods] of [
          ['meal', ['Food', 'Rations']],
          ['drink', ['Water']],
        ])
          if (fed(c[due], sim.tick) < 0.95 && goods.some((g) => use(q, g))) c[due] = sim.tick + MEAL
      release(i)
      if (j.post) walk(i, { ...j.post, total: 0, done: 0 })
      return
    }
    if (j.op === 'clear') {
      // Resolve each indoor encounter during the timed sweep. Cleared rooms
      // stay clear if the survivor has to withdraw before the final room.
      j.initialThreat ??= q.threat
      const left = Math.max(1, j.initialThreat - Math.floor(j.done / 40))
      if (q.threat > left) {
        q.threat = left
        note('Clearing ' + title(j.id, q) + ', ' + left + ' left')
        scuffle(i)
        if (s.care[i] || !s.hp[i]) return
      }
    }
    if (j.op === 'standby' || j.op === 'hide' || j.op === 'guard') {
      if (j.op === 'guard' && sim.tick % 100 === 0) award(c, 'Guard', 1)
      return
    }
    if (j.station != null && (q.off || (j.rank >= 3 && !q.powered && q.sector !== 8))) {
      j.stalled = 'Restore power'
      return
    }
    // The walls come first. What was being done here waits on the list.
    if (q.wall && !q.integrity && j.op !== 'repair') return putDown(i)
    j.stalled = ''
    const tier = skill(c, j.role)
    j.done +=
      strength(i, j) *
      (1 + efficiency(s, j.id)) *
      (1 + hope(s)) *
      (1 + 0.06 * s.charter.craft) *
      (1 + (q.sector >= 0 ? LEARNED * studied(s, sectors[q.sector].branch) : 0)) *
      (j.op === 'clear' && !armed(c.kit) ? 0.65 : 1) *
      (1 +
        0.12 * (tier - 1) +
        0.08 * ((q.bench[j.station] || 1) - 1) +
        (c.role === j.role ? 0.13 : 0) +
        (q.local.FineTools ? 0.12 : 0) +
        (buff('organise', j.id) || buff('command', j.id) ? 0.24 : 0) +
        ((j.op.startsWith('town:') || j.op.startsWith('study:')) && buff('oversight', j.id) ? 0.45 : 0))
    if (j.done >= j.total) complete(i, j, q)
  }
  function settle(id) {
    s.hub = id
    for (const [i, c] of s.crew.entries()) {
      // Everybody is told where it is.
      if (s.hp[i] && !c.known?.includes(id)) (c.known ??= []).push(id)
      if (sim.agents[i].escape?.rest) sim.agents[i].escape = sim.agents[i].travel = null
    }
    note(
      title(id, sites[id]) +
        ' is now the main settlement' +
        (isPlot(id) || protectedSite(sites[id]) ? '' : '. It needs walls next'),
    )
  }
  function tick() {
    starve()
    // Only the player says where home is. If it is lost, they choose again.
    if (s.hub >= 0 && !sites[s.hub]?.owned) {
      s.hub = -1
      note('The main settlement is lost. Choose another under Settlement, then Buildings')
    }
    if (sim.tick % 10 === 0) {
      // Crops in the open need nothing from the stores while it rains.
      s.wet = weather(s, sim.tick).rain > 0.5
      utilities(true)
      meals()
      visitor()
      if (s.scout > sim.tick || s.radio)
        for (const [id, q] of sites.entries()) {
          let n = 0
          for (let k = sim.people; k < sim.count; k++)
            if (
              !sim.agents[k].dead &&
              Math.hypot(sim.data[k * 9] - B[id].x, sim.data[k * 9 + 1] - B[id].y) < 15
            )
              n++
          q.intel = n
        }
    }
    if (sim.tick % 10 === 1) schedule()
    if (sim.tick % 10 === 5) roads()
    if (sim.tick % 100 === 7) traders()
    if (sim.tick % 600 === 9) {
      rot()
      stocktake()
    }
    if (sim.tick % 300 === 3) waiting()
  }
  return { command, tick, utilities, advance, buff, pace, choose, schedule, recruit, putDown }
}
export function leaveGroup(s, who) {
  s.groups ??= []
  for (const g of s.groups) g.members = g.members.filter((i) => i !== who)
}
// Bench work, and anything done in the rooms of a building nobody has walled.
// Out of sight of the street, so a passing zombie does not stop it.
export const indoors = (j) =>
  !!j && !j.cargo && (j.station != null || ['clear', 'scavenge', 'strip', 'claim', 'hide'].includes(j.op))
export function workPoint(b, n) {
  const x = (n % 2 ? 1 : -1) * b.w * 0.22,
    y = (n >= 2 ? 1 : -1) * b.h * 0.22
  return [
    b.x + x * Math.cos(b.angle) - y * Math.sin(b.angle),
    b.y + x * Math.sin(b.angle) + y * Math.cos(b.angle),
  ]
}
