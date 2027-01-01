// Looking after the stores: what can be spared, what is short, what is running out,
// which shelves are full, and one press to put each of them right.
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
import { kept, count, cap, needs } from '../rules.mjs'
import { spare, lacking, stockFor, trend, lasts, amounts, full, heldUp, usesOf, PAST } from '../stores.mjs'
import { KEEPS, cooling } from '../trade.mjs'
import { sectors, neighbours } from '../economy.mjs'
import { management } from '../management.mjs'
import { zoneAt } from '../zones.mjs'
import { kinds } from '../harvest.mjs'

const say = (command) => msg({ command }),
  at = (id, good) => m.s.sites[id].local[good] || 0,
  all = (good) => amounts(m.s)[good] || 0
// Home at 5, and an outpost or two, with nothing else going on.
function village(home, posts, habits = {}) {
  const v = fixture()
  v.agents.forEach((a, z) => z >= v.s.hp.length && Object.assign(a, { dead: true, busy: true }))
  v.s.nextSpawn = 1e9
  v.s.settings.weather = false
  v.s.sites[0].local = {}
  site(v, 5, -1, 1, { Food: 30, Water: 30, ...home }).extra = 400
  for (const [id, sector, local, more] of posts)
    Object.assign(site(v, id, sector, 1, { Food: 10, Water: 10, ...local }), { extra: 200 }, more)
  v.s.hub = 5
  v.s.habits = { provide: false, ...habits }
  v.s.crew.forEach((c) => Object.assign(c, { known: [5, ...posts.map(([id]) => id)], meal: 1e9, drink: 1e9 }))
  return v
}
{
  // One press sends home whatever nobody there needs, and nothing that somebody does.
  const v = village({}, [[7, 0, { Wood: 60, Stone: 20, Metal: 9, Scrap: 12 }, { min: { Stone: 8 } }]])
  v.s.junk = ['Scrap']
  v.s.rules = { Metal: 2 }
  start(v)
  const want = stockFor(m.s, 7)
  assert(want.Wood >= 6 && want.Stone >= 1, JSON.stringify(want))
  assert.equal(spare(m.s, B, 7).Stone, 12, 'the reserve stays')
  order(7, 'sendHome')
  const total = all('Wood')
  until(() => !m.s.sites[7].send, 9000)
  assert.match(m.s.log.join('|'), /has sent all it can spare/)
  const still = () => !m.s.jobs.some((j) => j?.op === 'trade')
  until(still, 900)
  assert.equal(at(7, 'Wood'), want.Wood)
  assert.equal(at(7, 'Stone'), 8)
  assert.equal(at(7, 'Scrap'), 12, 'junk is not worth the walk')
  assert.equal(all('Wood'), total)
  assert.equal(at(5, 'Wood'), total - want.Wood)
  // And there it stays.
  const was = JSON.stringify([5, 7].map((id) => m.s.sites[id].local))
  for (let k = 0; k < 900; k++) {
    step()
    assert(!m.s.jobs.some((j) => j?.op === 'trade'), 'going in circles')
  }
  assert.equal(JSON.stringify([5, 7].map((id) => m.s.sites[id].local)), was)
  // One thing only, asked for by name.
  order(7, 'sendHome', { good: 'Scrap' })
  until(() => !m.s.sites[7].send && still(), 3000)
  assert(at(7, 'Scrap') <= (stockFor(m.s, 7).Scrap || 0) && at(5, 'Scrap') >= 10)
  console.log('Spare goods go home at one press, and what is needed stays')
}
{
  // Or all the time. Home takes as much food as it can eat while it is fresh.
  const v = village({ Food: 5 }, [
    [7, 3, { Food: 90, Wood: 30, Stone: 9 }],
    [41, -1, { Cloth: 20 }, { manual: true }],
  ])
  start(v)
  say({ op: 'habit', key: 'spare' })
  until(() => at(5, 'Food') >= KEEPS - 4 && at(5, 'Stone') >= 8, 9000)
  advance(1500)
  assert(at(5, 'Food') <= KEEPS, String(at(5, 'Food')))
  assert(at(7, 'Food') >= 10)
  assert.equal(at(41, 'Cloth'), 20, 'not from a place that looks after itself')
  const half = read()
  advance(300)
  const live = JSON.stringify([m.s.sites, m.s.jobs, m.s.past])
  start(half)
  advance(300)
  assert.equal(JSON.stringify([m.s.sites, m.s.jobs, m.s.past]), live, 'and a save carries on the same')
}
{
  // Stock somewhere up. What nobody has is named in the end.
  const v = village({ Wood: 80, Metal: 30, Cloth: 9, Stone: 20 }, [[7, 1, {}]])
  start(v)
  const short = lacking(m.s, B, 7)
  assert(short.Metal && short.Scrap, JSON.stringify(short))
  order(7, 'supply')
  until(() => !m.s.sites[7].fill, 4000)
  const { Scrap, Charcoal, ...had } = stockFor(m.s, 7)
  for (const [k, n] of Object.entries(had)) assert(at(7, k) >= n, k + ' ' + at(7, k))
  assert.match(m.s.log.join('|'), /still short of .*scrap/)
  console.log('And what somewhere needs is brought')
}
{
  // Food that is going off is taken somewhere cool, and what is fresh stays.
  const v = village({ Food: 120 }, [[7, 7, {}]])
  start(v)
  assert(cooling(m.s.sites[7]) < 1)
  say({ op: 'cool' })
  until(() => !m.s.sites[5].send && !m.s.jobs.some((j) => j?.op === 'trade'), 6000)
  assert(at(5, 'Food') <= KEEPS && at(5, 'Food') > KEEPS - 9, String(at(5, 'Food')))
  assert(at(7, 'Food') > 60)
}
{
  // Junk stays where it is found, and crews do not go out for it.
  const v = village({}, [])
  Object.assign(v.s.sites[7], { looted: true, lootedAt: -1e4, threat: 0, local: { Cloth: 6, Scrap: 20 } })
  start(v)
  say({ op: 'junk', good: 'Scrap' })
  until(() => !at(7, 'Cloth') && !m.s.jobs.some((j) => j?.cargo), 3000)
  advance(300)
  assert.equal(at(7, 'Scrap'), 20)
  say({ op: 'junk', good: 'Stone' })
  say({ op: 'crew', zone: 'quarry', n: 3 })
  advance(40)
  const marks = m.s.wanted.filter((k) => zoneAt(spots[k].x, spots[k].y).key === 'quarry')
  assert(marks.length && marks.every((k) => kinds[spots[k].kind].good !== 'Stone'))
  say({ op: 'crew', zone: 'quarry', n: 0 })
  say({ op: 'junk', good: 'Scrap' })
  until(() => !at(7, 'Scrap'), 3000)
  console.log('Food is kept cool, and junk is left behind')
}
{
  // What is running out, and when. Meals are counted in mouths.
  const v = village({ Wood: 100 }, [])
  start(v)
  assert.equal(lasts(m.s, 'Wood', m.tick), Infinity)
  for (let k = 0; k < 4; k++) {
    advance(600)
    m.s.sites[5].local.Wood -= 10
  }
  advance(20)
  msg({ save: true })
  const a = trend(m.s, 'Wood', m.tick)
  assert(a < -8 && a > -16, String(a))
  assert(lasts(m.s, 'Wood', m.tick) > 3 && lasts(m.s, 'Wood', m.tick) < 8)
  assert.equal(lasts(m.s, 'Water', m.tick), (m.s.stock.Water * 2) / 5)
  advance(4000)
  assert.equal(m.s.past.length, PAST)
}
{
  // Full shelves, what that stops, and how it reads on the page.
  const v = village({ Wood: 20 }, [[7, 0, { Stone: 135 }, { extra: 0 }]])
  start(v)
  order(7, 'recipe0')
  assert(full(m.s, 7) || count(m.s.sites[7].local) + 8 > cap(m.s.sites[7]))
  assert.deepEqual(heldUp(m.s, 7), ['Gather timber cannot start'])
  const sent = [],
    mgr = management({ refresh() {}, select() {}, go() {}, send: (c) => sent.push(c), tab() {} }),
    page = (pages, id = -1) => {
      mgr.reset(pages)
      const ctx = { s: m.s, id, mode: 'overview', tick: m.tick, near: neighbours(B), buildings: B, spots }
      return mgr.render({ ...ctx, health: () => '' })
    }
  const { rows } = page([{ page: 'total', data: { lens: 'shelves' } }]),
    row = rows.find((r) => r.tag === '155 / 160')
  assert(
    row && row.fill > 0.9 && /135 stone/.test(row.sub),
    JSON.stringify(rows.map((r) => [r.label, r.tag, r.sub])),
  )
  row.quick.fn()
  assert.deepEqual(sent, [{ op: 'sendHome', id: 7 }])
  say(sent[0])
  until(() => at(7, 'Wood') >= 8, 4000)
  until(() => at(5, 'Stone') > 20, 4000)
  // A reserve is kept from the workshop, and the page says that is why.
  say({ op: 'minimum', id: 7, good: 'Wood', target: 40 })
  assert.match(needs(m.s, 7, 'recipe2'), /Short of 3 wood, with the reserve left alone/)
  assert.equal(kept(m.s, 7, 'Wood'), 40)
  for (const k of ['Steel', 'Food', 'Bandages']) assert(usesOf(k).length, k)
  assert(sectors.length)
}
console.log('What is running out, what is full, and what that holds up')
process.exit(0)
