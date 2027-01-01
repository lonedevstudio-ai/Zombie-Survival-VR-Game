// What becomes of an order when something gets in its way: whoever has it dies or is
// told something else, the shelves are full, the walls are shut, or a limit is near.
import assert from 'node:assert/strict'
import {
  m,
  msg,
  start,
  step,
  advance,
  read,
  fixture,
  site,
  until,
  order,
  buildings as B,
  spots,
} from './harness.mjs'
import { busy, cap, mostBuildings, count, staying } from '../rules.mjs'
import { fed, names, neighbours, sectors } from '../economy.mjs'
import { field, PLOT, PLOTS } from '../zones.mjs'
import { yardAt } from '../yards.mjs'
import { pens, shutIn, blank } from '../field.mjs'
import { management } from '../management.mjs'

const say = (command) => msg({ command })
const all = (good) =>
  m.s.sites.reduce((n, q) => n + (q.local[good] || 0), 0) +
  m.s.jobs.reduce((n, j) => n + (j?.good === good ? j.cargo || 0 : 0) + (j?.cost?.[good] || 0), 0) +
  m.s.drops.reduce((n, d) => n + (d.good === good ? d.cargo : 0), 0)
const far = (a, b) => Math.hypot(B[a].x - B[b].x, B[a].y - B[b].y)
// One walled base, everybody beside it, and nothing going on.
function calm(local = {}, more = {}, habits = {}) {
  const v = fixture()
  v.agents.forEach((a, z) => z >= v.s.hp.length && Object.assign(a, { dead: true, busy: true }))
  v.s.nextSpawn = 1e9
  v.s.settings.weather = false
  v.s.sites[0].local = {}
  Object.assign(site(v, 5, -1, 1, { Food: 60, Water: 60, ...local }), { extra: 300 }, more)
  v.s.hub = 5
  v.s.habits = { provide: false, ...habits }
  v.s.hp.forEach((_, i) => {
    v.s.crew[i].known = [5]
    v.data.splice(i * 9, 2, B[5].x + 8 + i * 0.4, B[5].y + 8)
  })
  return v
}
const shop = { sector: 0, rank: 1, bench: [1, 1, 1] }
const doing = (op) => m.s.jobs.findIndex((j) => j?.op === op)

// -------------------------------------------------------- told something else
{
  // On the way to a dropped load. Somebody else goes for it.
  const v = calm()
  v.s.drops = [{ key: 9, pos: [B[5].x + 30, B[5].y + 6], id: 5, to: 5, good: 'Wood', cargo: 4, auto: 0 }]
  v.s.nextDrop = 10
  start(v)
  until(() => m.s.jobs.some((j) => j?.pickup), 50)
  say({ op: 'tell', crew: [m.s.jobs.findIndex((j) => j?.pickup)], what: 'home' })
  until(() => !m.s.drops.length && !m.s.jobs.some((j) => j?.cargo), 1500)
  assert.equal(m.s.sites[5].local.Wood, 4)
}
{
  // Everybody takes cover in the middle of a job that repeats, and it is still there
  // afterwards, with what they had done already. So it is if whoever did it dies.
  start(calm({ Wood: 30 }, shop))
  say({ op: 'recipe0', id: 5, repeat: true, priority: 3 })
  until(() => busy(m.s, 5)?.done > 20, 600)
  say({ op: 'tell', crew: [0, 1, 2, 3, 4], what: 'hide' })
  const [o] = m.s.sites[5].queue
  assert(o?.repeat && o.priority === 3 && o.done > 20, JSON.stringify(m.s.sites[5].queue))
  assert.equal(staying(m.s, 5).length, 5, 'and none of them blocks the workshop')
  say({ op: 'tell', crew: [0, 1], what: 'free' })
  until(() => busy(m.s, 5)?.arrived, 300)
  assert(busy(m.s, 5).done > 20)
  const w = read(),
    who = w.s.jobs.findIndex((j) => j?.op === 'recipe0')
  w.s.hp[who] = 1
  w.s.care[who] = { infected: true, since: -1e6, hidden: true }
  start(w)
  until(() => !m.s.hp[who], 200)
  until(() => busy(m.s, 5)?.op === 'recipe0', 200)
  // Somebody called back does not take it straight up again. The order is gone.
  say({ op: 'recall', who: doing('recipe0') })
  advance(60)
  assert(!busy(m.s, 5) && !m.s.sites[5].queue.length)
}
{
  // Somebody staying in does not stop others from working there.
  start(calm({ Wood: 30 }, shop))
  say({ op: 'tell', crew: [0], what: 'home' })
  until(() => m.s.jobs[0]?.arrived, 400)
  say({ op: 'recipe0', id: 5 })
  until(() => (m.s.sites[5].local.Wood || 0) > 30, 600)
  assert.equal(m.s.jobs[0].op, 'hide')
}
{
  // With their hands full they deliver first, and then do as they were told.
  const v = calm({ Wood: 30 })
  site(v, 7, -1, 1, { Food: 5, Water: 5 })
  start(v)
  order(5, 'trade', { to: 7, good: 'Wood', target: 5, once: true, who: 0 })
  until(() => m.s.jobs[0]?.cargo, 600)
  say({ op: 'tell', crew: [0], what: 'guard' })
  start(read())
  until(() => m.s.jobs[0]?.op === 'guard' && m.s.jobs[0].arrived, 1200)
  assert.equal(m.s.sites[7].local.Wood, 5)
  // Told to do what cannot be done, they say why.
  for (const q of m.s.sites) q.local = {}
  say({ op: 'tell', crew: [1], what: 'eat' })
  assert.match(m.s.log[0], /nothing to eat/)
}
{
  // Told to eat, they do, and a guard with nothing in reach goes and comes back.
  const v = calm()
  const post = B.filter((b) => b.id < 46).sort((a, b) => far(5, b.id) - far(5, a.id))[0].id
  site(v, post, -1, 1, {}).manual = true
  v.s.crew.forEach((c) => Object.assign(c, { known: [5, post], meal: 400, drink: 400 }))
  start(v)
  say({ op: 'tell', crew: [0], what: 'eat' })
  until(() => !m.s.jobs[0], 600)
  assert(fed(m.s.crew[0].meal, m.tick) > 0.95 && fed(m.s.crew[0].drink, m.tick) > 0.95)
  const w = read()
  w.data.splice(9, 2, B[post].x + 5, B[post].y + 5)
  Object.assign(w.s.crew[1], { meal: w.tick - 1100, drink: w.tick - 1100 })
  w.s.jobs[1] = null
  start(w)
  order(post, 'guard')
  const who = doing('guard')
  assert.equal(who, 1)
  until(() => fed(m.s.crew[1].meal, m.tick) > 0.5 && fed(m.s.crew[1].drink, m.tick) > 0.5, 2500)
  until(() => m.s.jobs[1]?.op === 'guard' && m.s.jobs[1].arrived, 2500)
  assert.equal(m.s.jobs[1].id, post)
}
{
  // Keep everyone in, with builders and gatherers out on the land.
  const v = calm({ Wood: 60 })
  start(v)
  say({ op: 'place', kind: 'wall', keys: ['h3,8', 'h4,8', 'h5,8', 'h6,8', 'h7,8', 'h8,8'] })
  say({ op: 'gather', spot: spots.find((p) => p.kind === 'rock').key })
  until(() => m.s.jobs.some((j) => j?.op === 'raise' && !j.fetch), 900)
  const wood = all('Wood')
  say({ op: 'habit', key: 'lock' })
  assert(!m.s.jobs.some((j) => ['raise', 'gather'].includes(j?.op)))
  assert.equal(all('Wood'), wood, 'and what they carried is back')
  say({ op: 'habit', key: 'lock' })
  until(() => m.s.jobs.some((j) => j?.op === 'raise'), 60)
}
console.log('Orders outlive whoever had them, and nobody forgets what they were told')

// ----------------------------------------------------------- goods and couriers
{
  // The reserve is left alone by workshops and by builders in the field, and what a
  // job needs is brought on top of it.
  const v = calm({ Wood: 20 }, { ...shop, min: { Wood: 20 } })
  start(v)
  say({ op: 'place', kind: 'wall', keys: ['h3,1', 'h4,1'] })
  order(5, 'recipe2')
  advance(900)
  assert.equal(m.s.sites[5].local.Wood, 20)
  const w = read()
  site(w, 7, -1, 1, { Food: 5, Water: 5, Wood: 9 })
  start(w)
  until(() => m.s.sites[5].local.Planks >= 4, 1500)
  assert.equal(m.s.sites[5].local.Wood >= 20, true)
}
{
  // No room where the load was going, so it goes somewhere else.
  const v = calm({ Wood: 20 })
  for (const id of [7, 41]) site(v, id, -1, 1, { Food: 5, Water: 5 })
  start(v)
  order(5, 'trade', { to: 7, good: 'Wood', target: 5, once: true, who: 0 })
  until(() => m.s.jobs[0]?.cargo, 600)
  const w = read()
  w.s.sites[7].local.Stone = 153
  const x = structuredClone(w)
  start(w)
  until(() => !m.s.jobs[0]?.cargo, 1200)
  assert.equal(all('Wood'), 20)
  assert(m.s.log.some((l) => /is full, so/.test(l)))
  // With no room anywhere it is left outside, and nobody waits for ever.
  for (const id of [5, 41]) x.s.sites[id].local.Stone = 400
  x.s.cache = 5
  start(x)
  until(() => !m.s.jobs[0]?.cargo, 1500)
  assert.equal(all('Wood'), 20)
  assert(m.s.drops.length === 1 && m.s.drops[0].auto > m.tick + 1000)
}
{
  // Next door it is quicker to walk than to fetch the cart. For a big load it is not.
  const by = B.filter((b) => b.id < 46 && b.id !== 5).sort((a, b) => far(5, a.id) - far(5, b.id)),
    next = by[0].id,
    shed = by[25].id,
    away = by[40].id
  const v = calm({ Wood: 80 }, { extra: 200 })
  site(v, next, -1, 1, { Food: 5, Water: 5 })
  site(v, away, -1, 1, { Food: 5, Water: 5 })
  Object.assign(site(v, shed, 10, 2, { Food: 5, Water: 5 }), { vehicle: 1, condition: 100 })
  start(v)
  order(5, 'trade', { to: next, good: 'Wood', target: 1, once: true, who: 0 })
  assert.equal(m.s.jobs[0].garage, -1)
  order(5, 'trade', { to: away, good: 'Wood', target: 60, once: true, who: 1 })
  assert.equal(m.s.jobs[1].garage, shed)
  // An errand for something that is not there comes off the list in the end.
  order(5, 'trade', { to: next, good: 'Steel', target: 5, once: true })
  const key = m.s.routes.at(-1).key
  until(() => !m.s.routes.some((r) => r.key === key), 900)
  assert.match(m.s.log.join('|'), /no more steel/)
}
{
  // Room that came with a Warehouse goes with it, but never from under the goods.
  const v = calm({ Scrap: 1500, Wood: 9, Stone: 9 }, { sector: 7, rank: 5, bench: [1, 1, 5], extra: 0 })
  start(v)
  order(5, 'sector0')
  until(() => m.s.sites[5].sector === 0, 600)
  assert(cap(m.s.sites[5]) >= count(m.s.sites[5].local))
  const w = read()
  w.s.sites[5].local.Scrap = 0
  start(w)
  advance(610)
  assert(cap(m.s.sites[5]) < 300, String(cap(m.s.sites[5])))
}
{
  // A workshop that is changing over is given nothing new to make.
  const v = calm({ Wood: 60, Stone: 20, Metal: 9 }, shop, { provide: true })
  site(v, 7, 1, 1, { Food: 20, Water: 20 })
  start(v)
  order(5, 'sector3')
  order(7, 'recipe5')
  for (let k = 0; k < 400 && m.s.sites[5].sector !== 3; k++) {
    step()
    assert(!m.s.sites[5].queue.some((o) => o.op.startsWith('recipe')))
  }
}
console.log('Reserves hold, couriers find room, and carts are only fetched when they save time')

// -------------------------------------------------------------------- limits
{
  // Cabins on the plan count towards the most that can be held.
  const v = calm({ Wood: 200, Stone: 60 })
  for (const id of [7, 41]) site(v, id, -1, 1, { Food: 5, Water: 5 })
  start(v)
  say({ op: 'place', kind: 'cabin', keys: ['b2,2', 'b6,2', 'b10,2'] })
  assert.equal(Object.keys(m.s.field.pieces).length, 2)
  order(8, 'claim')
  assert.match(m.s.log[0], /You have 5 of 5 buildings/)
  // And there is only so much ground.
  const w = calm({ Wood: 60, Stone: 60 })
  w.s.charter = { expand: 4 }
  w.s.sites[5].owned = false
  Object.assign(w.s, { hub: -1, cache: 5 })
  const keys = []
  for (let j = 0; j < 12; j += 3) for (let i = 0; i < 22; i += 3) keys.push('b' + i + ',' + j)
  keys.slice(0, PLOTS - 1).forEach((k, n) => {
    w.s.field.pieces[k] = { kind: 'cabin', tier: 1, hp: 60, done: true, site: PLOT + n }
    Object.assign(w.s.sites[PLOT + n], { absent: false, owned: true })
  })
  start(w)
  say({ op: 'place', kind: 'cabin', keys: keys.slice(PLOTS - 1, PLOTS + 2) })
  until(() => Object.values(m.s.field.pieces).every((p) => p.done), 3000)
  assert.equal(Object.keys(m.s.field.pieces).length, PLOTS)
  assert(m.s.sites.filter((q) => q.owned).length <= mostBuildings(m.s))
}
{
  // A new group does not take on what the one before it was doing.
  const v = calm({ Wood: 30 })
  site(v, 40, -1, 1, { Food: 5, Water: 5 })
  v.s.groups = [{ key: 1, members: [1, 2] }]
  start(v)
  order(5, 'trade', { to: 40, good: 'Wood', target: 5, who: 0 })
  say({ op: 'escort', key: m.s.routes[0].key, group: 1 })
  const w = read()
  w.s.jobs = w.s.jobs.map(() => null)
  start(w)
  until(() => m.s.jobs[0]?.cargo && m.s.jobs[0].escort === 1, 900)
  say({ op: 'disband', key: 1 })
  assert.equal(m.s.jobs[0].escort, undefined)
  say({ op: 'group', crew: [3, 3, 4], key: 1 })
  assert(!m.s.groups.some((g) => new Set(g.members).size !== g.members.length))
}
{
  // Whoever joins has a name of their own while there are any left.
  const v = calm({ Food: 60, Water: 60 }, { ...shop, beds: 10 })
  v.s.hp[2] = 0
  v.agents[2].dead = true
  v.s.visit = v.tick
  start(v)
  until(() => m.s.hp.length === 6, 30)
  assert(!m.s.hp[2] && m.s.log[0].startsWith(names[5]))
}
console.log('Limits hold, whichever way they are reached')

// ------------------------------------------------------------------ the field
const wall = (kind = 'wall') => ({ kind, tier: 1, hp: 80, done: true })
{
  // Knocked down before it could be taken down: nothing comes back for it.
  const v = calm({ Wood: 40 })
  v.s.field.pieces = {
    'h3,3': { ...wall(), hp: 0, done: false, drop: true },
    'h9,3': { ...wall(), drop: true },
  }
  v.s.learned.construction2 = true
  start(v)
  say({ op: 'place', kind: 'wall', keys: ['h9,3'], tier: 2 })
  assert.deepEqual(m.s.field.pieces['h9,3'].want, ['wall', 2], 'and minds can be changed')
  advance(60)
  assert(!m.s.field.pieces['h3,3'])
  assert.equal(all('Wood'), 40)
}
{
  // Two rings side by side with a gate only between them, and one inside another.
  const f = blank()
  for (let i = 3; i < 11; i++) for (const j of [3, 7]) f.pieces['h' + i + ',' + j] = wall()
  for (let j = 3; j < 7; j++) for (const i of [3, 7, 11]) f.pieces['v' + i + ',' + j] = wall()
  f.pieces['v7,5'] = wall('gate')
  assert.equal(shutIn(pens(f)).length, 2)
  f.pieces['h4,3'] = wall('gate')
  assert.equal(shutIn(pens(f)).length, 0, 'one way out serves both')
  f.pieces['h4,3'] = wall()
  const v = calm()
  v.s.field = { ...f, rev: 3 }
  v.data.splice(0, 2, field.x + 4.5 * field.cell, field.y + 4.5 * field.cell)
  start(v)
  advance(5)
  say({ op: 'tell', crew: [0], what: 'home' })
  const own = () => m.s.yards.filter((y) => y.field)
  until(() => yardAt(own(), m.frame.people[0], m.frame.people[1]) < 0, 1500)
}
// Nothing can be fetched from a cabin that nobody has built.
{
  start(calm())
  const mgr = management({ refresh() {}, select() {}, go() {}, send() {}, tab() {} })
  mgr.reset([{ page: 'endpoint', data: { r: { id: -1, to: -1, good: 'Wood' }, from: true } }])
  const { rows } = mgr.render({
    ...{ s: m.s, id: -1, mode: 'overview', tick: m.tick, near: neighbours(B), buildings: B, spots },
    health: () => '',
  })
  assert(rows.length && !rows.some((r) => /Cabin/.test(r.label)))
  order(PLOT, 'trade', { to: 5, good: 'Wood', target: 5 })
  assert(!m.s.routes.length)
}
console.log('Walls that are gone give nothing back, and no ring is without a way out')

// ----------------------------------------------------------------- what it costs
{
  // Nothing to power, nothing burnt. Something to power, and it is.
  const v = calm()
  site(v, 7, 8, 1, { Fuel: 10, Food: 9, Water: 9 })
  start(v)
  advance(1300)
  assert.equal(m.s.sites[7].local.Fuel, 10)
  assert(m.s.sites[7].powered, 'but it stands ready')
  const w = read()
  Object.assign(w.s.sites[5], { sector: 0, rank: 3, bench: [3, 3, 3] })
  start(w)
  advance(30)
  assert(m.s.sites[5].powered && m.s.sites[7].local.Fuel === 9)
}
{
  // Crops in the open are watered by the rain, and by nobody else.
  const k = sectors[3].recipes.findIndex((r) => r.open)
  const grow = (wet) => {
    const v = calm({ Water: 60, PlantBeds: 1 }, { sector: 3, rank: 2, bench: [2, 2, 2] })
    v.s.crew.forEach((c) => Object.assign(c, { xp: { Farmer: 100 }, meal: 1e9, drink: 1e9 }))
    v.s.learned.agriculture2 = true
    v.s.settings.weather = true
    // The first hour of this village's first rain, or a dry one.
    v.s.salt = wet
    v.tick = 5200
    start(v)
    until(() => !!m.s.wet === !!wet, 9000)
    const had = m.s.sites[5].local.Water
    order(5, 'recipe' + k)
    until(() => busy(m.s, 5), 60)
    return [had, m.s.sites[5].local.Water]
  }
  const [a, b] = grow(1)
  assert.equal(a, b, 'rain')
  const dry = calm({ Water: 60, PlantBeds: 1 }, { sector: 3, rank: 2, bench: [2, 2, 2] })
  dry.s.crew.forEach((c) => Object.assign(c, { xp: { Farmer: 100 }, meal: 1e9, drink: 1e9 }))
  dry.s.learned.agriculture2 = true
  start(dry)
  order(5, 'recipe' + k)
  assert.equal(m.s.sites[5].local.Water, 59)
}
{
  // A child who goes without grows slowly, and it weighs on its parents.
  const grow = (Food) => {
    const v = calm({ Food, Water: Food }, { residence: true, nursery: true, beds: 9 })
    v.s.crew.forEach((c, i) => Object.assign(c, { meal: 1e9, drink: 1e9, uid: i + 1 }))
    v.s.young = [{ uid: 500, id: 5, parents: [1, 2], born: 0, age: 0, last: 0, lessons: 0 }]
    v.tick = 60
    start(v)
    advance(13000)
    return [m.s.young[0].age, m.s.crew[0].happiness, m.s.crew[3].happiness]
  }
  const well = grow(60),
    ill = grow(0)
  assert(ill[0] < well[0] - 100, String([well, ill]))
  assert(ill[1] < ill[2] && well[1] === well[2])
}
console.log('Fuel, rain and neglect: what is used is what is needed')
process.exit(0)
