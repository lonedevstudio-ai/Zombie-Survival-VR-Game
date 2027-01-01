// Monotone closure of production, research and expansion. No seed of advanced goods.
import assert from 'node:assert/strict'
import { sectors, resources, initial } from '../economy.mjs'
import { SURVIVORS, ZOMBIES } from '../layout.mjs'
import { studies, branches, professions, installations } from '../catalog.mjs'
import { nextCosts, benchCosts, cap, count, needs, spec, room, skill } from '../rules.mjs'
import { field } from './byhand.mjs'
import { m, step, order, advance, start, fixture, site, until, read, buildings } from './harness.mjs'
const stock = new Set([
  ...Object.keys(initial).filter((k) => initial[k]),
  'Fuel',
  'Water',
  ...field.flatMap(([, out]) => Object.keys(out)),
])
const learned = new Set(),
  built = sectors.map(() => 0),
  benches = sectors.map((f) => f.stations.map(() => 0)),
  plans = new Set()
const can = (cost) => Object.keys(cost).every((k) => stock.has(k))
const ok = (id, r) =>
  built[id] >= r.rank &&
  benches[id][r.station] >= r.rank &&
  can(r.cost) &&
  r.tech.every((k) => learned.has(k))
for (let pass = 0; pass < 48; pass++) {
  for (const f of sectors) {
    const i = f.id
    if (!built[i] && can(f.cost)) {
      built[i] = 1
      benches[i].fill(1)
    }
    if (!built[i]) continue
    const next = built[i] + 1
    if (next <= 5 && can(nextCosts[next]) && learned.has(f.branch + next)) built[i]++
    for (const [j, b] of benches[i].entries())
      if (b < built[i] && can(benchCosts[b + 1]) && learned.has(f.branch + (b + 1))) benches[i][j]++
    for (const r of f.recipes)
      if (ok(i, r)) {
        plans.add(r)
        for (const k of Object.keys(r.out)) stock.add(k)
      }
  }
  for (const r of Object.values(studies)) if (ok(r.sector, r)) learned.add(r.key)
}
assert.deepEqual(
  resources.filter((k) => !stock.has(k)),
  [],
)
assert.deepEqual(
  Object.keys(studies).filter((k) => !learned.has(k)),
  [],
)
assert(built.every((i) => i === 5))
assert(benches.flat().every((i) => i === 5))
assert.equal(plans.size, sectors.flatMap((f) => f.recipes).length)
for (const k of Object.keys(installations)) assert(stock.has(k))
console.log(
  'Materials and prerequisite closure',
  stock.size,
  'resources',
  learned.size,
  'projects',
  benches.flat().length,
  'stations at V',
)
const v = fixture()
start(v)
order(0, 'scavenge')
until(() => m.s.sites[0].looted)
order(0, 'claim')
until(() => m.s.sites[0].owned)
order(0, 'wall')
until(() => m.s.sites[0].wall)
order(0, 'sector0')
until(() => m.s.sites[0].sector === 0)
order(0, 'recipe0', { amount: 5 })
until(() => !m.s.sites[0].queue.length && !m.s.jobs.some((j) => j?.op === 'recipe0'))
const had = m.s.sites[0].local.Wood
assert(had >= 22)
order(3, 'claim')
assert(!m.s.sites[3].owned && m.s.sites[3].threat)
order(3, 'clear')
until(() => !m.s.sites[3].threat)
order(3, 'claim')
until(() => m.s.sites[3].owned)
order(3, 'wall')
until(() => m.s.sites[3].wall)
assert(m.s.sites[0].local.Wood < had, 'the first building paid for the second')
console.log('Opening play from field supplies, room clearing, first specialist, physical second-site wall')
const stress = fixture()
stress.tick = 100 * 10200
stress.s.settings.family.capacity = 60
for (let i = 0; i < 46; i++) {
  const q = site(stress, i, i % 13, 3, { Food: 15, Water: 15, Wood: 10, Metal: 3, Fuel: 4, Cloth: 8 })
  q.queue.push({ op: 'recipe0', repeat: true, priority: 2, key: ++stress.s.serial })
  if (q.sector === 8) {
    q.turbine = true
    q.grid = true
  }
}
start(stress)
advance(9001)
assert.equal(m.count, ZOMBIES)
let temp = read()
console.log('People after recruiting', temp.s.hp.length)
for (let i = temp.s.hp.length; i < SURVIVORS; i++) {
  temp.data.splice(i * 9, 0, ...temp.data.slice(0, 9))
  temp.agents.splice(i, 0, structuredClone(temp.agents[0]))
  temp.s.hp.push(100)
  temp.s.care.push(null)
  temp.s.jobs.push(null)
  temp.s.crew.push({ ...structuredClone(temp.s.crew[0]), uid: 50 + i, home: i < 46 ? i : -1 })
}
start(temp)
let begin = performance.now()
advance(1200)
console.log(
  '46 occupied sites, ' +
    SURVIVORS +
    ' people and ' +
    ZOMBIES +
    ' zombies · mean host simulation milliseconds',
  ((performance.now() - begin) / 1200).toFixed(2),
)
assert(m.frame.people.every(Number.isFinite) && m.frame.zombies.every(Number.isFinite))
for (const [i, q] of m.s.sites.entries()) {
  // Loads that were left outside for want of room wait there, and do not count.
  const outside = m.s.drops.reduce((n, d) => n + (d.to === i ? d.cargo : 0), 0)
  assert(room(m.s, i) + outside >= 0, 'more is promised to ' + i + ' than fits')
  assert(count(q.local) <= cap(q), 'overflow at ' + i)
  assert(Object.values(q.local).every((v) => v >= 0 && Number.isInteger(v)))
}
assert.equal(m.people, SURVIVORS)
console.log('stress save chars', JSON.stringify(read()).length)
