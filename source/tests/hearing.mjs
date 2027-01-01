// What the village tells the page about, for the ear: a tree coming down, building
// work finished, and a wall giving way.
import assert from 'node:assert/strict'
import { m, last, step, start, order, msg, read, fixture, site, buildings, spots } from './harness.mjs'

// Runs until something happens, and says where and to whom.
function hear(kind, most = 3000) {
  for (let n = 0; n < most; n++) {
    step()
    const e = last.events || []
    for (let k = 0; k < e.length; k += 6) if (e[k] === kind) return e.slice(k + 1, k + 6)
  }
  assert.fail('no ' + kind + ' in ' + most + ' ticks. ' + m.s.log.slice(0, 4).join(' | '))
}
{
  start(fixture())
  const [x, y] = [0, 1].map((k) => read().data[k]),
    tree = spots
      .filter((p) => p.kind === 'tree')
      .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))
      .slice(0, 4)
  for (const { key } of tree) msg({ command: { op: 'gather', spot: key } })
  const [u, v] = hear('tree')
  assert(tree.some((p) => p.x === u && p.y === v && m.s.cut[p.key] !== undefined))
}
{
  const v = fixture()
  site(v, 5, -1, 1, { Wood: 60, Stone: 30 })
  Object.assign(v.s.sites[5], { wall: 0, integrity: 0 })
  start(v)
  order(5, 'wall')
  const [x, y] = hear('built')
  assert.deepEqual([x, y], [buildings[5].x, buildings[5].y])
  assert.equal(m.s.sites[5].wall, 1)
  // Mending a wall that somebody has beaten on is building work too.
  const w = read()
  w.s.sites[5].integrity = 40
  start(w)
  order(5, 'repair')
  hear('built')
  // One zombie in front of it, and a wall that will not take another blow.
  const z = read(),
    { line } = m.s.yards.find((q) => q.ids.includes(5)),
    [a, b] = line,
    mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
    out = Math.hypot(mid[0] - buildings[5].x, mid[1] - buildings[5].y),
    people = z.s.hp.length
  z.s.sites[5].integrity = 0.5
  z.data.splice(
    people * 9,
    4,
    mid[0] + ((mid[0] - buildings[5].x) / out) * 0.6,
    mid[1] + ((mid[1] - buildings[5].y) / out) * 0.6,
    0,
    0,
  )
  // Standing there now, whatever it was doing before.
  const tough = { baseHealth: 1e6, maxHP: 1e6, hp: 1e6 }
  z.agents[people] = { ...z.agents[people], ...tough, dead: false, safe: false, busy: false, free: true }
  for (const k of ['from', 'trail', 'last_', 'yard', 'siege', 'riseUntil', 'disperse', 'stun', 'hold'])
    delete z.agents[people][k]
  start(z)
  const [p, q] = hear('breach', 400)
  assert(Math.hypot(p - mid[0], q - mid[1]) < 12)
  assert.equal(m.s.sites[5].integrity, 0)
}
console.log('A tree falling, work finished and a wall giving way are all told to the page')
