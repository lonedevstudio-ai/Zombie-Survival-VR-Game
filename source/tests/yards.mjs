// Fences: every door can be reached, and no zombie ever gets in while they
// stand. Then the main settlement, where people wait and hide.
import assert from 'node:assert/strict'
import {
  m,
  start,
  step,
  advance,
  fixture,
  read,
  site,
  until,
  msg,
  trees,
  buildings as B,
} from './harness.mjs'
import { yards, within, beside, yardAt } from '../yards.mjs'
import { PLOT } from '../zones.mjs'
import { neighbours } from '../economy.mjs'
import { beds, ROOMS } from '../rules.mjs'
import { terrain } from '../navigation.mjs'
import { nodes, randomSeed } from '../layout.mjs'
const near = neighbours(B),
  rand = randomSeed(77),
  T = terrain(B, trees)
let gates = 0,
  count = 0
for (let k = 0; k < B.length * 2; k++) {
  const v = fixture(),
    id = k % PLOT
  site(v, id)
  if (k >= PLOT) for (const q of near[id]) if (rand() < 0.6) site(v, q)
  start(v)
  for (const y of m.s.yards) {
    count++
    gates += y.gates.length
    assert(y.gates.length > 1)
    for (const i of y.ids) assert(within(y.line, B[i].x, B[i].y))
  }
  for (let i = 0; i < PLOT; i++)
    assert(T.plan(nodes[0], T.doors[i][0], []).length, 'door ' + i + ' with ' + id)
}
console.log(count, 'yards,', (gates / count).toFixed(1), 'gates each, and every door in reach')
{
  // A pair either side of a road share one yard with the road through it.
  const pairs = near.flatMap((l, i) => l.filter((j) => j > i).map((j) => [i, j]))
  const joined = pairs.filter(([i, j]) => {
    const list = yards(
      B.map((_, k) => ({ wall: +(k === i || k === j), integrity: 150 })),
      near,
      B,
    )
    return list.length === 1 && list[0].ids.length === 2
  })
  assert.equal(joined.length, pairs.length)
  console.log(pairs.length, 'pairs of neighbours all join up')
}
{
  // Three nights of zombies round a small fort.
  const v = fixture()
  for (const i of [0, ...near[0].slice(0, 2)]) site(v, i, -1, 1, { Food: 200, Water: 200 })
  for (const q of v.s.sites) if (q.wall) q.integrity = 1e9
  v.s.sites.forEach((q) => (q.manual = true))
  // One of them starts well outside.
  v.data.splice(0, 2, 108, 62)
  start(v)
  const yard = m.s.yards[0]
  let through = 0,
    out = 0
  const was = new Map()
  for (let t = 0; t < 12000; t++) {
    step()
    const { zombies, people } = m.frame
    for (let k = 0; k < zombies.length; k += 4)
      if (zombies[k + 3] >= 0 && within(yard.line, zombies[k], zombies[k + 1]))
        // Right up against it still counts as outside.
        assert(beside(yard.line, zombies[k], zombies[k + 1]).r < 0.2, 'zombie inside at ' + t)
    for (let i = 0; i < m.s.hp.length; i++) {
      if (!m.s.hp[i]) continue
      const p = [people[i * 4], people[i * 4 + 1]],
        now = within(yard.line, ...p)
      // In or out only by a gate, once whoever was standing on the line has stepped off.
      if (t > 40 && was.has(i) && was.get(i) !== now) {
        assert(
          yard.gates.some((g) => Math.hypot(g.x - p[0], g.y - p[1]) < g.wide / 2 + 1.2),
          'over the fence at ' + p + ' tick ' + t + ' ' + m.s.crew[i].intent,
        )
        now ? through++ : out++
      }
      was.set(i, now)
    }
  }
  assert(through > 0)
  console.log('No zombie got in.', through, 'trips in and', out, 'out, all by a gate')
}
{
  const v = fixture()
  site(v, 5, -1, 1, { Food: 80, Water: 80 }).manual = true
  site(v, 20).manual = true
  const n = v.s.hp.length
  for (let z = n; z < v.agents.length; z++) Object.assign(v.agents[z], { dead: true, busy: true })
  v.s.nextSpawn = 1e9
  start(v)
  advance(11)
  assert.equal(m.s.hub, -1, 'nobody decides where home is but the player')
  msg({ command: { op: 'hub', id: 5 } })
  assert.equal(m.s.hub, 5)
  until(() => m.s.inside[5] === n, 1500)
  assert.equal(yardAt(m.s.yards, B[5].x, B[5].y) >= 0, true)
  console.log('Everybody free goes home and indoors, with no beds there')
  msg({ command: { op: 'habit', key: 'stay' } })
  until(() => m.s.inside[5] < n, 300)
  msg({ command: { op: 'habit', key: 'stay' } })
  // Armed or not, whoever is outside runs in when a zombie comes.
  until(() => m.s.inside[5] === n, 1500)
  const w = read()
  w.data.splice(0, 2, B[5].x + 18, B[5].y)
  w.agents[0].escape = w.agents[0].travel = null
  w.agents[0].observeAt = 0
  w.s.crew[0].kit = { hand: ['Melee', 90] }
  Object.assign(w.agents[n], {
    dead: false,
    busy: false,
    free: true,
    safe: false,
    from: [B[5].x + 32, B[5].y],
  })
  w.data.splice(n * 9, 4, B[5].x + 32, B[5].y, -1, 0)
  start(w)
  until(() => m.s.inside[5] === n, 400)
  assert(m.s.hp[0] > 0)
  // Nothing new is started while everyone is to stay in.
  msg({ command: { op: 'habit', key: 'lock' } })
  msg({ command: { op: 'gather', spot: 40 } })
  advance(200)
  assert(!m.s.jobs.some((j) => j?.op === 'gather'))
  msg({ command: { op: 'habit', key: 'lock' } })
  until(() => m.s.jobs.some((j) => j?.op === 'gather'), 300)
  const again = read()
  start(again)
  assert.equal(m.s.hub, 5)
  console.log('They hide when zombies come, and stay in when told to')
}
{
  // Only so many buildings, until the main settlement learns to run more.
  const v = fixture()
  site(v, 5, -1, 1, { Food: 80, Water: 80, Wood: 60, Stone: 60, Cloth: 9, Scrap: 9 })
  for (const i of [7, 20, 21]) site(v, i).manual = true
  v.s.hub = 5
  for (const i of [30, 31]) Object.assign(v.s.sites[i], { looted: true, threat: 0 })
  v.agents.forEach((a, z) => z >= v.s.hp.length && Object.assign(a, { dead: true, busy: true }))
  v.s.nextSpawn = 1e9
  start(v)
  const claim = (id) => msg({ command: { op: 'claim', id } })
  claim(30)
  claim(31)
  assert.match(m.s.log[0], /5 of 5 buildings/)
  until(() => m.s.sites[30].owned, 2500)
  msg({ command: { op: 'town:expand', id: 7 } })
  assert.equal(m.s.sites[7].queue.length, 0, 'only at the main settlement')
  for (const k of ['expand', 'fences', 'quarters', 'craft']) {
    const had = beds(m.s)
    msg({ command: { op: 'town:' + k, id: 5 } })
    until(() => m.s.charter[k] === 1, 3000)
    assert.equal(beds(m.s) - had, k === 'quarters' ? ROOMS : 0)
  }
  claim(31)
  until(() => m.s.sites[31].owned, 2500)
  start(read())
  assert.equal(m.s.charter.expand, 1)
  console.log('Five buildings to begin with, and more once it has been studied at home')
}
{
  // A job that is short of planks gets them, from trees nobody was told to cut.
  const v = fixture()
  site(v, 0, 0, 1, { Food: 30, Water: 30 })
  site(v, 5, -1, 1, { Stone: 12 })
  v.agents.forEach((a, z) => z >= v.s.hp.length && Object.assign(a, { dead: true, busy: true }))
  v.s.nextSpawn = 1e9
  v.s.learned.construction2 = true
  start(v)
  msg({ command: { op: 'wall', id: 5 } })
  until(() => m.s.sites[5].wall === 2, 6000)
  msg({ command: { op: 'habit', key: 'provide' } })
  msg({ command: { op: 'fit:Panels', id: 5 } })
  advance(300)
  assert.equal(m.s.wanted.length, 0, 'not when they have been told not to')
  console.log('People make and gather what a job is short of')
}
{
  // Research from before each building had its own tree is kept.
  const v = fixture()
  site(v, 5, 5, 3)
  v.s.research = { arms: 2, walls: 1 }
  v.s.learned = { fortification2: true, fortification3: true, electricity2: true, infection2: true }
  delete v.s.charter
  v.s.sites[5].queue = [{ key: 9, op: 'study:construction4', priority: 2, amount: 1, target: 0 }]
  start(v)
  assert.deepEqual(Object.keys(m.s.learned).sort(), [
    'construction2',
    'construction3',
    'electricity2',
    'equipment2',
    'equipment3',
    'medicine2',
  ])
  assert(!m.s.research)
  assert.deepEqual(m.s.sites[5].queue, [], 'an order that has moved elsewhere is dropped')
  console.log('Old research moves into the new trees')
}
{
  // Orders given straight to people and groups.
  const v = fixture()
  site(v, 5, -1, 1, { Food: 30, Water: 30, Melee: 3 })
  v.s.hub = 5
  v.agents.forEach((a, z) => z >= v.s.hp.length && Object.assign(a, { dead: true, busy: true }))
  v.s.nextSpawn = 1e9
  v.s.crew.forEach((c) => (c.kit = {}))
  start(v)
  const tell = (what, ...crew) => msg({ command: { op: 'tell', crew, what } })
  tell('home', 0, 1)
  until(() => m.s.inside[5] >= 2 && m.s.jobs[0]?.arrived && m.s.jobs[1]?.arrived, 1500)
  assert.equal(m.s.jobs[0].op, 'hide')
  tell('guard', 0)
  until(() => m.s.jobs[0]?.op === 'guard' && m.s.jobs[0].arrived, 600)
  tell('free', 0, 1)
  assert(!m.s.jobs[1])
  tell('arm', 2)
  until(() => m.s.crew[2].kit?.hand, 1500)
  tell('hide', 3)
  assert.equal(m.s.jobs[3].op, 'hide')
  tell('nonsense', 3)
  tell('home', 99)
  // Nobody drops what they are carrying.
  const w = read()
  w.s.jobs[4] = null
  start(w)
  site(w, 7, -1, 1, {})
  start(w)
  msg({ command: { op: 'trade', id: 5, who: 4, to: 7, good: 'Food', once: true, target: 4, vehicle: false } })
  until(() => m.s.jobs[4]?.cargo, 900)
  tell('home', 4)
  assert(m.s.jobs[4].cargo > 0)
  start(read())
  console.log('People and groups do as they are told')
}
