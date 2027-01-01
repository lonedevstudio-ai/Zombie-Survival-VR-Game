// Stock rules, what people can carry, dangerous roads, food that goes off, what
// things are worth, and the traders at the gate.
import assert from 'node:assert/strict'
import {
  m,
  start,
  step,
  advance,
  fixture,
  read,
  site,
  order,
  until,
  msg,
  spots,
  buildings as B,
} from './harness.mjs'
import * as trade from '../trade.mjs'
import { load } from '../town.mjs'
import { count, spec, lock } from '../rules.mjs'
import { resources, sectors } from '../economy.mjs'
import { warnings } from '../advice.mjs'

const say = (command) => msg({ command })
const all = (good) =>
  m.s.sites.reduce((n, q) => n + (q.local[good] || 0), 0) +
  m.s.jobs.reduce((n, j) => n + (j?.op === 'trade' && j.good === good ? j.cargo || 0 : 0), 0) +
  m.s.drops.reduce((n, d) => n + (d.good === good ? d.cargo : 0), 0)
function calm(home, posts = []) {
  const v = fixture()
  v.agents.forEach((a, z) => z >= v.s.hp.length && Object.assign(a, { dead: true, busy: true }))
  v.s.nextSpawn = 1e9
  v.s.sites[0].local = {}
  site(v, 5, -1, 1, { Food: 30, Water: 30, ...home })
  for (const id of posts) site(v, id, -1, 1, { Food: 12, Water: 12 })
  v.s.hub = 5
  // Nobody makes or fetches anything of their own accord here.
  v.s.habits = { provide: false }
  v.s.crew.forEach((c) => (c.known = [5, ...posts]))
  return v
}
{
  // ------------------------------------------------------------ stock rules
  start(calm({ Wood: 60 }, [7, 41]))
  say({ op: 'rule', good: 'Wood', keep: 20 })
  assert.equal(m.s.rules.Wood, 20)
  advance(5000)
  const at = (id) => m.s.sites[id].local.Wood || 0
  assert.equal(all('Wood'), 60, 'none lost on the way')
  assert(at(5) >= 20 && at(5) < 26, 'home keeps ' + at(5))
  assert(Math.abs(at(7) - at(41)) <= 6, 'shared out ' + at(7) + ' ' + at(41))
  // Once it is shared out nothing goes round in circles.
  const log = JSON.stringify([5, 7, 41].map(at))
  for (let t = 0; t < 1500; t++) {
    step()
    assert(!m.s.jobs.some((j) => j?.op === 'trade' && j.good === 'Wood'), 'going in circles')
  }
  assert.equal(JSON.stringify([5, 7, 41].map(at)), log)
  // Below the rule, some comes back.
  const v = read()
  v.s.sites[5].local.Wood = 0
  start(v)
  until(() => at(5) >= 10, 4000)
  start(read())
  assert.equal(m.s.rules.Wood, 20)
  say({ op: 'rule', good: 'Wood', keep: null })
  assert.equal(m.s.rules.Wood, undefined)
  // A reserve and a queued job are never undercut.
  const w = calm({ Wood: 40 }, [7])
  w.s.sites[5].min = { Wood: 35 }
  w.s.rules = { Wood: 5 }
  start(w)
  advance(2500)
  assert(m.s.sites[5].local.Wood >= 35, 'the reserve holds')
  console.log('Stock rules: kept at home, shared out evenly, and still')
}
{
  // ---------------------------------------------------------- what they carry
  start(calm({}))
  const p = spots
    .filter((p) => p.kind === 'spring')
    .sort((a, b) => Math.hypot(a.x - B[5].x, a.y - B[5].y) - Math.hypot(b.x - B[5].x, b.y - B[5].y))[0]
  const had = all('Water')
  say({ op: 'gather', spot: p.key })
  let most = 0,
    left = 0
  for (let t = 0; t < 2500; t++) {
    step()
    m.s.jobs.forEach((j, i) => {
      if (j?.op !== 'trade' || j.good !== 'Water') return
      most = Math.max(most, j.cargo)
      assert(j.cargo <= load(m.s.crew[i]), 'more than they can carry')
    })
    left = Math.max(left, count(Object.fromEntries(m.s.drops.map((d) => [d.key, d.cargo]))))
  }
  assert(most > 0 && left > 0, 'the rest waited for a second trip')
  assert(!m.s.drops.length, 'and was fetched')
  assert(all('Water') <= had + 10)
  assert.equal(trade.burden({ op: 'trade', cargo: 4 }), 1)
  assert(trade.burden({ op: 'trade', cargo: 9 }) < 0.9)
  assert.equal(trade.burden({ op: 'trade', cargo: 9, vehicle: 1 }), 1)
  // Carts and the rest come from the Garage's own research.
  const v = calm({})
  site(v, 7, 10, 2, {})
  for (const [name, n] of [
    ['cart', 2],
    ['van', 3],
    ['truck', 5],
  ]) {
    const k = sectors[10].recipes.findIndex((r) => r.action === name)
    assert.deepEqual(sectors[10].recipes[k].tech, ['transport' + n])
    assert(lock(v.s, 7, 'recipe' + k, spec(v.s, 7, 'recipe' + k)))
  }
  console.log('Loads: nobody carries more than they can, and the rest is fetched')
}
{
  // ------------------------------------------------------------ risky roads
  assert.equal(trade.danger(20, true, 5), 0, 'short trips are safe')
  assert(trade.danger(120, false) > trade.danger(40, false))
  assert(trade.danger(80, true) > trade.danger(80, false))
  assert(trade.danger(80, false, 3) > trade.danger(80, false))
  assert.equal(trade.riskName(trade.danger(35, false)), 'Low')
  assert.equal(trade.riskName(trade.danger(180, true, 3)), 'High')
  // The same long trip over and over, with and without somebody beside them.
  const far = B.map((b) => [b.id, Math.hypot(b.x - B[5].x, b.y - B[5].y)]).sort((a, b) => b[1] - a[1])[0][0]
  let set = 0,
    runs = 0
  for (let n = 1; n <= 36; n++) {
    const v = calm({ Wood: 30 }, [far])
    v.seed = n * 7717
    v.tick = 6300
    v.s.nextAmbush = 0
    v.s.level = 'Normal'
    v.s.limit = 30
    start(v)
    order(5, 'trade', { who: 0, to: far, good: 'Wood', once: true, vehicle: false, target: 5 })
    let hit = false
    const alive = () => m.s.alive
    let was = new Set()
    for (let t = 0; t < 1800 && m.s.jobs[0] && m.s.hp[0] && !hit; t++) {
      step()
      hit = m.s.log.some((l) => l.includes('ambushed'))
      if (!hit) continue
      const v = read(),
        N = v.s.hp.length
      const near = v.agents.slice(N).flatMap((a, z) => {
        // Only those just coming up for this, not the usual ones of a night.
        if (a.dead || !a.riseUntil || a.riseUntil - v.tick > 25) return []
        return [Math.hypot(v.data[(z + N) * 9] - v.data[0], v.data[(z + N) * 9 + 1] - v.data[1])]
      })
      assert(near.length >= 1 && near.length <= 4, 'a few, not ' + near.length)
      assert(
        near.every((r) => r > 13),
        'never at their feet: ' + near,
      )
      assert(alive() <= 30)
      assert(v.s.nextAmbush > v.tick + 1000, 'and not again for a while')
      assert(m.s.yards.every((y) => y.line.length))
    }
    runs++
    set += hit
  }
  assert(set > 0 && set < runs, set + ' of ' + runs)
  // An escort walks with them.
  const v = calm({ Wood: 30 }, [far])
  v.s.groups = [{ key: 1, members: [1, 2] }]
  start(v)
  order(5, 'trade', { who: 0, to: far, good: 'Wood', once: true, vehicle: false, target: 5 })
  const key = m.s.routes[0]?.key
  assert(key !== undefined)
  assert(m.s.routes[0].risk === undefined || m.s.routes[0].risk >= 0)
  say({ op: 'escort', key, group: 1 })
  assert.equal(m.s.routes[0].escort, 1)
  const saved = read()
  saved.s.jobs = saved.s.jobs.map((j) => (j?.op === 'trade' ? null : j))
  start(saved)
  until(() => m.s.jobs[0]?.op === 'trade' && m.s.jobs[0].cargo, 900)
  assert.equal(m.s.jobs[0].escort, 1)
  let beside = 0,
    ticks = 0
  while (m.s.jobs[0]?.cargo && ticks < 1500) {
    step()
    ticks++
    const p = m.frame.people
    if ([1, 2].some((k) => Math.hypot(p[k * 4] - p[0], p[k * 4 + 1] - p[1]) < 12)) beside++
  }
  assert(beside / ticks > 0.7, 'with them ' + beside + ' of ' + ticks)
  say({ op: 'escort', key, group: 9 })
  console.log('Roads:', set, 'of', runs, 'long lone trips set upon, and an escort that keeps up')
}
{
  // -------------------------------------------------------------- spoilage
  const q = (Food, more) => ({ wall: 1, integrity: 9, sector: -1, bench: [], local: { Food }, ...more })
  assert.equal(trade.spoils(q(40)), 0, 'a small store keeps')
  assert(trade.spoils(q(140)) > 0)
  assert(trade.spoils(q(140, { sector: 7, bench: [1, 1, 1] })) < trade.spoils(q(140)))
  assert(
    trade.spoils(q(140, { sector: 3, bench: [1, 1, 3] })) <
      trade.spoils(q(140, { sector: 3, bench: [1, 1, 1] })),
  )
  assert.equal(trade.spoils(q(140, { sector: 7, bench: [1, 1, 5] })), 0)
  const v = calm({ Rations: 90 })
  v.s.sites[5].local.Food = 200
  v.s.crew.forEach((c) => (c.meal = c.drink = 1e9))
  start(v)
  advance(3000)
  const left = m.s.sites[5].local
  assert(left.Food < 200 && left.Food > 160, 'gently: ' + left.Food)
  assert.equal(left.Rations, 90)
  console.log('Spoilage: 200 fresh food is', left.Food, 'after five minutes, and rations keep')
}
{
  // ----------------------------------------------------------------- worth
  start(calm({}))
  for (const k of resources) {
    const none = trade.worth(m.s, k, 0),
      lots = trade.worth(m.s, k, 500)
    assert(Number.isFinite(none) && none > lots && lots > 0, k)
    assert(Math.abs(none / trade.base(k) - 2) < 1e-9 && lots >= trade.base(k) / 2 - 1e-9, k)
  }
  assert(trade.base('Alloy') > trade.base('Steel') && trade.base('Steel') > trade.base('Metal'))
  assert(trade.base('Planks') < trade.base('Circuits'))
  console.log('Worth: every good has a price that follows how scarce it is')
}
{
  // --------------------------------------------------------------- traders
  const v = calm({ Wood: 90, Stone: 60, Metal: 20 })
  v.tick = 600
  v.s.nextTrader = 0
  // Room for whatever they bring. A full store turns a swap down.
  v.s.sites[5].extra = 400
  start(v)
  until(() => m.s.trader, 400)
  const { offers, from, id, until: end } = m.s.trader
  assert.equal(id, 5)
  assert(offers.length > 0 && offers.length < 5 && trade.camps.includes(from))
  assert(warnings(m.s, m.tick).some((a) => a.page === 'trader'))
  const deal = offers[0],
    q = () => m.s.sites[5].local
  const before = { ...q() }
  say({ op: 'swap', key: deal.key })
  assert.equal(q()[deal.want[0]], before[deal.want[0]] - deal.want[1])
  assert.equal(q()[deal.give[0]], (before[deal.give[0]] || 0) + deal.give[1])
  say({ op: 'swap', key: deal.key })
  const twice = JSON.stringify(q())
  say({ op: 'swap', key: deal.key })
  say({ op: 'swap', key: 99 })
  assert.equal(JSON.stringify(q()), twice, 'only two of each')
  assert(Object.values(q()).every((n) => n >= 0))
  start(read())
  assert.equal(m.s.trader.until, end)
  advance(end - m.tick + 120)
  assert.equal(m.s.trader, null)
  assert(m.s.nextTrader > m.tick)
  // Over many visits nothing advanced is ever on the cart, and nobody is robbed.
  const seen = {}
  let n = 0
  const rich = { ...m.s, stock: Object.fromEntries(Object.entries(q())) }
  let r = 1
  const rand = () => (r = (r * 48271) % 2147483647) / 2147483647
  for (let k = 0; k < 400; k++)
    for (const o of trade.bargain(rich, 5, rich.stock, rand)) {
      n++
      const [give, a] = o.give,
        [want, b] = o.want
      seen[trade.grade(give)] = (seen[trade.grade(give)] || 0) + 1
      assert(!['Food', 'Rations'].includes(give), 'food is only farmed')
      assert(trade.grade(give) <= 3 && give !== want && a >= 1 && b <= q()[want])
      const ratio = (a * trade.worth(rich, give, rich.stock[give] || 0)) / (b * trade.worth(rich, want))
      assert(ratio > 0.2 && ratio < 1, give + ' for ' + want + ' ' + ratio)
    }
  assert((seen[3] || 0) < 0.1 * n, JSON.stringify(seen))
  console.log('Traders: swaps go through once paid for, two of each, and nothing advanced', seen)
}
{
  // Nobody calls after dark, or where there is no home.
  const v = calm({ Wood: 90 })
  v.tick = 6200
  v.s.nextTrader = 0
  start(v)
  advance(600)
  assert(!m.s.trader)
  // An old save has none of this, and a reload changes nothing.
  const old = calm({ Wood: 90 }, [7])
  for (const k of ['rules', 'trader', 'nextTrader', 'nextAmbush']) delete old.s[k]
  old.seed = 99
  start(old)
  assert.deepEqual(m.s.rules, {})
  assert(m.s.nextTrader > m.tick && m.s.nextAmbush > m.tick)
  const w = read()
  Object.assign(w.s, { nextTrader: 0, rules: { Wood: 10 } })
  w.s.sites[5].local.Food = 150
  start(w)
  advance(700)
  const half = read()
  advance(700)
  const straight = JSON.stringify([m.s.sites, m.s.jobs, m.s.trader, m.s.hp])
  start(half)
  advance(700)
  assert.equal(JSON.stringify([m.s.sites, m.s.jobs, m.s.trader, m.s.hp]), straight)
  console.log('Old saves take it all up, and a reload changes nothing')
}
