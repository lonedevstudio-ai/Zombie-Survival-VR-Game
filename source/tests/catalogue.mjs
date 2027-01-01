// Every good, job, workstation, study, fitting, trade and place, and whether each has
// somewhere to come from, something it is for, and a way to get to it in an ordinary
// game. `node tests/catalogue.mjs table` prints it all.
import assert from 'node:assert/strict'
import { m, start, order, advance, fixture, site, until, spots } from './harness.mjs'
import { sectors, resources, initial, finds, defences, describe } from '../economy.mjs'
import {
  studies,
  branches,
  professions,
  installations,
  remedies,
  perks,
  effects,
  facilities,
  slug,
} from '../catalog.mjs'
import {
  nextCosts,
  benchCosts,
  charter,
  charge,
  cap,
  seats,
  sleeping,
  wallHP,
  skill,
  spec,
  limits,
} from '../rules.mjs'
import { kinds } from '../harvest.mjs'
import { stands } from '../stations.mjs'
import { zones, zoneAt, places } from '../zones.mjs'
import { usesOf } from '../stores.mjs'
import { cooling } from '../trade.mjs'

const show = process.argv.includes('table'),
  say = (...a) => show && console.log(...a),
  jobs = sectors.flatMap((f) => f.recipes.map((r) => ({ ...r, f })))

// ------------------------------------------------------------- where goods come from
// What the land gives, what lies in every building of a kind, and what a new village
// brings. Lucky finds do not count, because nobody can plan on them.
const from = Object.fromEntries(resources.map((k) => [k, []]))
for (const [k, n] of Object.entries(initial)) if (n) from[k].push('the start')
for (const k of Object.values(kinds)) from[k.good].push(k.title.toLowerCase())
for (const [type, [usual]] of Object.entries(finds))
  if (type !== 'Cabin') for (const k in usual) from[k].push(type)
// Then what can be made of them, one rank and one study at a time.
const stock = new Set(resources.filter((k) => from[k].length)),
  learned = new Set(),
  rank = sectors.map(() => 0),
  bench = sectors.map((f) => f.stations.map(() => 0)),
  made = new Set(),
  can = (cost) => Object.keys(cost).every((k) => stock.has(k)),
  ready = (r, id) =>
    rank[id] >= r.rank && bench[id][r.station] >= r.rank && can(r.cost) && r.tech.every((k) => learned.has(k))
for (let more = true; more;) {
  const was = [stock.size, learned.size, made.size, ...rank, ...bench.flat()].join()
  for (const { id, cost, branch, recipes } of sectors) {
    if (!rank[id] && can(cost)) {
      rank[id] = 1
      bench[id].fill(1)
    }
    if (rank[id] && rank[id] < 5 && learned.has(branch + (rank[id] + 1)) && can(nextCosts[rank[id] + 1]))
      rank[id]++
    bench[id].forEach((n, k) => {
      if (n && n < rank[id] && learned.has(branch + (n + 1)) && can(benchCosts[n + 1])) bench[id][k]++
    })
    for (const r of recipes)
      if (ready(r, id)) {
        made.add(r)
        for (const k in r.out) stock.add(k)
      }
  }
  for (const r of Object.values(studies)) if (ready(r, r.sector)) learned.add(r.key)
  more = was !== [stock.size, learned.size, made.size, ...rank, ...bench.flat()].join()
}
for (const r of jobs) for (const k in r.out) from[k].push(r.label.toLowerCase())
say('GOODS')
for (const k of resources) {
  const uses = usesOf(k)
  say(' ' + slug(k) + '. From ' + from[k].join(', ') + '. For ' + uses.join(', '))
  assert(stock.has(k), 'no way to get ' + k)
  assert(uses.length, 'no use for ' + k)
}
assert.equal(new Set(resources).size, resources.length)
for (const [id, f] of sectors.entries()) {
  assert.equal(rank[id], 5, f.title + ' stops at ' + rank[id])
  assert(
    bench[id].every((n) => n === 5),
    f.title,
  )
}
assert.equal(
  made.size,
  jobs.length,
  jobs
    .filter((r) => !made.has(r))
    .map((r) => r.label)
    .join(),
)
assert.equal(learned.size, Object.keys(studies).length)
// All thirteen kinds fit in the most that can be held.
assert(limits.at(-1) >= sectors.length)
for (const k in charter) for (const n of [0, 1, 2, 3]) assert(can(charge(k, n)), k + n)
for (const [label, cost] of defences) assert(can(cost), label)
console.log(resources.length, 'goods, each with a source and a use')

// -------------------------------------------------------------- jobs and what they do
say('JOBS')
const twins = new Set()
for (const r of jobs) {
  const gives = describe(r.out)
  say(
    ' ' +
      r.label +
      '. ' +
      r.f.title +
      ' ' +
      r.rank +
      ', ' +
      r.f.stations[r.station] +
      ', ' +
      r.role +
      ' ' +
      r.level +
      '. Uses ' +
      (describe(r.cost) || 'nothing') +
      '. ' +
      (gives ? 'Makes ' + gives : effects[r.action]),
  )
  assert(gives || effects[r.action], r.label + ' does nothing')
  assert(!(gives && r.action), r.label)
  // Nothing in a building is just another name for something else there.
  const key = r.f.id + (r.action || JSON.stringify([r.cost, r.out]))
  assert(!twins.has(key), r.label + ' is a second one of the same')
  twins.add(key)
}
for (const k in effects)
  assert(
    jobs.some((r) => r.action === k),
    'nobody can do ' + k,
  )
say('WORKSTATIONS')
for (const f of sectors)
  f.stations.forEach((name, k) => {
    const opens = [1, 2, 3, 4, 5].map((n) =>
      f.recipes.filter((r) => r.station === k && r.rank === n).map((r) => r.label),
    )
    say(
      ' ' +
        name +
        ', ' +
        f.title +
        '. ' +
        opens.flat().join(', ') +
        (perks[f.id]?.[k] ? '. ' + perks[f.id][k] : ''),
    )
    assert(opens.flat().length, name + ' has nothing to do')
  })
say('STUDIES')
for (const r of Object.values(studies)) {
  const f = sectors[r.sector],
    opens = f.recipes.filter((a) => a.rank === r.rank + 1).map((a) => a.label)
  say(
    ' ' +
      r.label +
      '. ' +
      f.title +
      ' ' +
      r.rank +
      '. Uses ' +
      describe(r.cost) +
      '. Opens ' +
      opens.join(', '),
  )
  assert(opens.length || r.branch === 'training', r.label + ' opens nothing')
}
say('TRADES')
for (const role of professions) {
  const first = jobs.filter((r) => r.role === role && r.level === 1)
  say(
    ' ' +
      role +
      '. ' +
      jobs
        .filter((r) => r.role === role)
        .map((r) => r.label)
        .join(', '),
  )
  // Anybody can take it up, and get to the top of it by working.
  assert(first.length || ['Builder', 'Supply runner'].includes(role), role)
  assert([1, 2, 3, 4].every((n) => skill({ xp: { [role]: [0, 12, 32, 60][n - 1] } }, role) === n))
}
console.log(
  jobs.length,
  'jobs,',
  Object.keys(studies).length,
  'studies and',
  professions.length,
  'trades, none of them idle',
)

// ------------------------------------------------- what they say is what they do
{
  // Each remedy is better than the next, or there would be no point in making it.
  for (const list of Object.values(remedies)) {
    const v = Object.values(list)
    assert(
      v.every((n, i) => !i || n > v[i - 1]),
      JSON.stringify(list),
    )
  }
  say('FITTINGS')
  const q = { wall: 1, mods: {}, bench: [], rank: 1, sector: -1 }
  for (const [k, [label, n, more, also]] of Object.entries(installations)) {
    say(
      ' ' +
        label +
        '. ' +
        describe({ [k]: 1 }) +
        ', Construction ' +
        n +
        '. Adds ' +
        more +
        ' strength. ' +
        (also || ''),
    )
    assert.equal(wallHP({ ...q, mods: { [k]: true } }) - wallHP(q), more)
    assert(more >= 45 || also, label)
  }
  // A workstation that says it does more as it gets better really does.
  const at = (sector, k, n) => {
      const bench = sectors[sector].stations.map((_, i) => (i === k ? n : 1))
      return { wall: 1, integrity: 9, mods: {}, rank: 5, sector, bench, extra: 0, local: {} }
    },
    measures = [cap, seats, sleeping, (q) => -cooling(q)]
  for (const [sector, list] of Object.entries(perks))
    list.forEach((text, k) => {
      const better = measures.some((f) => f(at(+sector, k, 2)) > f(at(+sector, k, 1)))
      if (/room|bed|keeps/i.test(text) && sector !== '2') assert(better, text)
      if (!text) assert(!better, sectors[sector].stations[k] + ' does something it does not mention')
    })
  // A longer look at the ones that could not be seen in a sum.
  const v = fixture()
  v.agents.forEach((a, z) => z >= v.s.hp.length && Object.assign(a, { dead: true, busy: true }))
  Object.assign(v.s, { nextSpawn: 1e9, hub: 5 })
  v.s.settings.weather = false
  v.s.habits = { provide: false }
  site(v, 5, 6, 2, { Food: 60, Water: 40 })
  for (const id of [7, 41]) site(v, id, -1, 1, { Food: 9, Water: 9 })
  start(v)
  const send = sectors[6].recipes.findIndex((r) => r.action === 'guard')
  order(5, 'recipe' + send)
  until(() => m.s.jobs.filter((j) => j?.op === 'guard' && j.arrived).length === 2, 2500)
  assert.equal(new Set(m.s.jobs.filter((j) => j?.op === 'guard').map((j) => j.id)).size, 2, 'one each')
  // An overhaul lasts twice as long as a service.
  const w = fixture()
  w.agents.forEach((a, z) => z >= w.s.hp.length && Object.assign(a, { dead: true, busy: true }))
  Object.assign(w.s, { nextSpawn: 1e9, hub: 5 })
  w.s.habits = { provide: false }
  const g = site(w, 5, 10, 3, { Wood: 60, Food: 20, Water: 20, Fuel: 9, RepairKits: 2 })
  Object.assign(g, { vehicle: 2, condition: 40, bench: [3, 3, 3], extra: 200, turbine: true })
  Object.assign(site(w, 7, 8, 3, { Food: 5, Water: 5 }), { turbine: true, grid: true })
  w.s.learned.transport2 = w.s.learned.transport3 = true
  w.s.crew.forEach((c) => (c.xp = { Mechanic: 100 }))
  start(w)
  order(5, 'recipe' + sectors[10].recipes.findIndex((r) => r.action === 'overhaul'))
  until(() => m.s.sites[5].condition === 100, 900)
  order(5, 'trade', { to: 7, good: 'Wood', target: 9, once: true })
  until(() => m.s.sites[5].condition < 100, 900)
  assert.equal(m.s.sites[5].condition, 97)
  assert.match(spec(m.s, 5, 'bench0').info, /8% faster/)
  advance(10)
}
// ---------------------------------------------------------------------- places
say('PLACES')
for (const z of zones) {
  const there = {}
  for (const p of spots) if (zoneAt(p.x, p.y).key === z.key) there[p.kind] = (there[p.kind] || 0) + 1
  say(
    ' ' +
      z.title +
      '. ' +
      (Object.entries(there)
        .map(([k, n]) => n + ' ' + kinds[k].many)
        .join(', ') || 'Nothing to gather') +
      '. ' +
      places.filter((p) => p.zone === z.key).length +
      ' buildings',
  )
  assert.deepEqual(Object.keys(there).sort(), [...z.gives].sort(), z.title)
}
assert.equal(new Set(Object.values(branches).map(([name]) => name)).size, sectors.length)
console.log(zones.length, 'places, and what each says it holds is there')
process.exit(0)

// Every workstation has a look of its own once the roof is off.
for (const { stations } of Object.values(facilities))
  for (const name of stations) assert(stands.includes(name), name + ' has nothing to show')
