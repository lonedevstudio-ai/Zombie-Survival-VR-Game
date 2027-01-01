// What buildings hold, how it gets home, and how people are fed.
import { places, PLOT } from '../zones.mjs'
import assert from 'node:assert/strict'
import { loot, likely, holds, nest, typeOf, types, resources, mealsIn, MEAL } from '../economy.mjs'
import { spec, lock, count, beds, population } from '../rules.mjs'
import { TABLE } from '../town.mjs'
import { m, start, order, advance, fixture, read, site, until, buildings as B } from './harness.mjs'
let seed = 13821
Date.now = () => seed

{
  // Every kind of building has its own finds, bigger ones have more, and no two
  // villages are quite the same.
  const sample = (id, more) => loot(id, { size: 27, salt: 7, ...more })
  const total = (id, more) => {
    let n = 0
    for (let salt = 0; salt < 200; salt++) n += count(sample(id, { salt, ...more }))
    return n / 200
  }
  const kinds = new Set()
  // Everything but the cabins people put up for themselves.
  for (let id = 0; id < PLOT; id++) {
    kinds.add(typeOf(id))
    for (const rooms of [false, true])
      for (let salt = 0; salt < 60; salt++)
        for (const [k, n] of Object.entries(sample(id, { salt, rooms }))) {
          assert(resources.includes(k), k)
          assert(Number.isInteger(n) && n > 0)
        }
    // A start on a barricade is always there.
    assert(sample(id).Wood >= 4 && sample(id).Stone >= 3)
    for (const k of Object.keys(sample(id, { rooms: true }))) assert(holds(id, k), typeOf(id) + ' ' + k)
    assert.match(likely(id), /^[a-z ,]+ and [a-z ]+$/)
  }
  assert.deepEqual([...kinds].sort(), [...types, ...new Set(places.map((p) => p.type))].sort())
  assert(total(1, { size: 78 }) > 1.4 * total(1), 'size')
  assert.deepEqual(sample(4), sample(4))
  assert.notDeepEqual(sample(4), sample(4, { salt: 8 }))
  // Zombies inside are worth the trouble.
  const guarded = B.filter((b) => nest(b.id)),
    open = B.filter((b) => !nest(b.id))
  const mean = (list) => list.reduce((n, b) => n + total(b.id), 0) / list.length
  assert(guarded.length > 10 && mean(guarded) > 1.3 * mean(open))
  // A second look finds less of the ordinary things, and sometimes a rare one.
  assert(holds(8, 'Weapons') === 1 && holds(8, 'Ammo') === 2 && !holds(8, 'Steel'))
  const guns = Array.from({ length: 400 }, (_, salt) => sample(8, { salt, rooms: true })).filter(
    (b) => b.Weapons,
  )
  assert(guns.length > 40 && guns.length < 160, String(guns.length))
  console.log('Finds fit the building, its size and its dangers')
}
{
  const v = fixture()
  v.s.visit = 1e9
  v.s.sites[0].local = { Wood: 40, Stone: 20 }
  start(v)
  assert.match(spec(m.s, 7, 'scavenge').finds, /scrap, metal/)
  assert.equal(spec(m.s, 7, 'strip'), undefined, 'not before a first look')
  order(7, 'scavenge')
  until(() => m.s.sites[7].looted, 900)
  assert.deepEqual(
    Object.fromEntries(Object.entries(m.s.sites[7].local).filter(([, n]) => n)),
    loot(7, { size: m.s.sites[7].size, salt: m.s.salt }),
  )
  order(7, 'strip')
  until(() => m.s.sites[7].stripped, 900)
  assert.equal(spec(m.s, 7, 'strip'), undefined, 'only once')
  assert.match(lock(m.s, 7, 'strip'), /Already done/)
  // It stays there while the building might be wanted, then goes to the nearest base.
  const w = read()
  site(w, 5, -1, 1, {})
  start(w)
  const found = count(m.s.sites[7].local)
  advance(600)
  assert.equal(count(m.s.sites[7].local), found)
  assert(!m.s.jobs.some((j) => j?.home))
  until(() => m.s.jobs.some((j) => j?.home), 900)
  assert(m.s.jobs.filter((j) => j?.home).length <= Math.max(1, Math.floor(population(m.s) / 4)))
  const scrap = m.s.sites[7].local.Scrap
  until(() => !count(m.s.sites[7].local) && !m.s.jobs.some((j) => j?.home), 6000)
  assert.equal(m.s.sites[5].local.Scrap, scrap)
  console.log('A first look, every room, then finds are carried home')
}
{
  // One meal and one drink each every two minutes, from any base near enough.
  const v = fixture()
  v.s.visit = 1e9
  v.s.sites[0].local = {}
  // Rain would fill their barrels, and nobody else is to come and eat with them.
  v.s.settings.weather = false
  v.s.guests = -1e9
  const near = B.findIndex((b) => b.id && Math.hypot(b.x - B[5].x, b.y - B[5].y) < TABLE - 12)
  site(v, 5, -1, 1, { Food: 40, Water: 60 }).manual = true
  site(v, near, -1, 1, {}).manual = true
  for (let i = 0; i < 5; i++) v.s.crew[i].home = near
  for (const a of v.agents.slice(5)) Object.assign(a, { dead: true, safe: true, busy: true })
  v.s.nextSpawn = 1e9
  start(v)
  advance(MEAL * 4)
  assert.equal(40 - m.s.sites[5].local.Food, 20)
  assert.equal(60 - m.s.sites[5].local.Water, 20)
  assert(m.s.crew.every((c) => !c.hungry && !c.dry))
  // Rations keep them going for twice as long.
  const r = read()
  r.s.sites[5].local = { Rations: 40, Water: 60 }
  start(r)
  advance(MEAL * 8)
  assert.equal(40 - m.s.sites[5].local.Rations, 20)
  assert.equal(mealsIn({ Food: 3, Rations: 2 }), 7)
  // With nothing left they last a minute more, then slow down until they eat.
  const w = read()
  w.s.sites[5].local = {}
  start(w)
  until(() => m.s.crew.every((c) => c.hungry && c.dry), MEAL * 3 + 700)
  const x = read()
  x.s.sites[5].local = { Food: 9, Water: 9 }
  start(x)
  advance(12)
  assert(
    m.s.crew.every((c) => !c.hungry && !c.dry),
    'and recover at the next meal',
  )
  console.log('Everyone eats on their own clock, from any base within reach')
}
{
  // Somebody asks to stay about once a day, if there is a bed, food and water.
  const v = fixture()
  delete v.s.visit
  v.s.guests = -1e9
  site(v, 5, 0, 1, { Food: 200, Water: 200, Wood: 5 })
  for (const a of v.agents.slice(5)) Object.assign(a, { dead: true, safe: true, busy: true })
  v.s.nextSpawn = 1e9
  start(v)
  until(() => population(m.s) === 6, 6100)
  const first = m.tick
  until(() => population(m.s) === 7, 13000)
  assert(m.tick - first > 8000)
  const w = read()
  w.s.visit = w.tick
  w.s.settings.family.capacity = 7
  start(w)
  advance(20)
  assert.equal(population(m.s), 7)
  assert(m.s.log.some((l) => /no spare bed/.test(l)))
  assert(beds(m.s) >= 8)
  console.log('Newcomers arrive about once a day while there is room for them')
}
process.exit(0)
