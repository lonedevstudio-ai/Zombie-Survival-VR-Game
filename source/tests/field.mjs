// The open field: where pieces may go, what closes a ring of walls, and a whole
// base put up by hand, lived in, attacked, strengthened and taken down again.
import assert from 'node:assert/strict'
import {
  m,
  msg,
  start,
  read,
  advance,
  fixture,
  site,
  until,
  buildings as B,
  spots,
  trees,
  order,
} from './harness.mjs'
import * as F from '../field.mjs'
import { field, PLOT, isPlot } from '../zones.mjs'
import { within } from '../yards.mjs'
import { count, holding, mostBuildings, crowded, beds } from '../rules.mjs'
import { terrain } from '../navigation.mjs'

const place = (kind, keys, tier = 1) => msg({ command: { op: 'place', kind, keys, tier } }),
  unplace = (keys) => msg({ command: { op: 'unplace', keys } }),
  box = (a, b, c, d) => {
    const out = []
    for (let i = a; i < c; i++) out.push('h' + i + ',' + b, 'h' + i + ',' + d)
    for (let j = b; j < d; j++) out.push('v' + a + ',' + j, 'v' + c + ',' + j)
    return out
  },
  built = (keys, gates = []) => {
    const f = F.blank()
    for (const k of keys)
      f.pieces[k] = { kind: gates.includes(k) ? 'gate' : 'wall', tier: 1, hp: 80, done: true }
    return f
  }

// The same village and the same clear night every time.
Date.now = () => 13821
// ------------------------------------------------------------- where things go
// Whatever is pressed, the piece nearest to it is the one that is chosen.
for (const key of ['h0,0', 'h23,14', 'v0,0', 'v24,13', 'h7,3', 'v9,8']) {
  const [x, y] = F.middle(key)
  assert.equal(F.snap('wall', x, y), key)
  assert.equal(F.snap('gate', x + 0.7, y - 0.6), key)
}
assert.equal(F.snap('tower', field.x + 4 * 6.4, field.y + 4 * 2.6), 't6,3')
assert.equal(F.snap('tent', field.x + 25, field.y + 9), 'c6,2')
assert.equal(F.snap('cabin', field.x, field.y), 'b0,0')
assert.equal(F.snap('cabin', field.x + 999, field.y + 999), 'b22,12')
for (const kind of Object.keys(F.kinds))
  for (const [x, y] of [
    [-50, -50],
    [field.x, field.y],
    [400, 400],
    [50, 160],
  ])
    assert(F.exists(F.snap(kind, x, y)), kind + ' stays in the field')
// A row runs straight, whichever way it is drawn.
const at = (i, j) => [field.x + i * 4, field.y + j * 4]
assert.deepEqual(F.row(at(2, 3), at(5, 3.4)), ['h2,3', 'h3,3', 'h4,3'])
assert.deepEqual(F.row(at(5, 3), at(2, 3)), ['h2,3', 'h3,3', 'h4,3'])
assert.deepEqual(F.row(at(5, 6), at(5.3, 3)), ['v5,3', 'v5,4', 'v5,5'])
assert.deepEqual(F.row(at(5, 6), at(5.2, 6.3)), [])
{
  const f = built(box(3, 3, 8, 7))
  assert(F.problem(f, 'wall', 'h3,3'), 'one there already')
  assert(!F.problem(f, 'gate', 'h3,3'), 'a gate can take the place of a wall')
  assert(!F.problem(f, 'wall', 'h3,3', 2), 'and so can a stronger wall')
  assert(F.problem(f, 'cabin', 'b2,4'), 'a wall would go through it')
  assert(!F.problem(f, 'cabin', 'b4,4'))
  assert(!F.problem(f, 'cabin', 'b3,3'), 'it can stand against a wall')
  f.pieces['b4,4'] = { kind: 'cabin', tier: 1, hp: 60, done: true }
  for (const [kind, key] of [
    ['cabin', 'b5,5'],
    ['tent', 'c4,4'],
    ['tent', 'c5,5'],
    ['wall', 'h4,5'],
    ['wall', 'v5,4'],
    ['tower', 't5,5'],
  ])
    assert.match(F.problem(f, kind, key), /cabin/, kind + ' ' + key)
  for (const [kind, key] of [
    ['tent', 'c6,4'],
    ['wall', 'h4,4'],
    ['wall', 'v6,4'],
    ['tower', 't4,4'],
  ])
    assert.equal(F.problem(f, kind, key), '', kind + ' ' + key)
  assert(F.problem(f, 'wall', 'h24,3') && F.problem(f, 'wall', 'c3,3') && F.problem(f, 'boat', 'h1,1'))
}
// A ring counts once it closes, whatever shape it is.
{
  const ring = F.pens(built(box(3, 3, 8, 7), ['h5,7']))
  assert.equal(ring.length, 1)
  assert.equal(ring[0].squares, 20)
  assert.equal(ring[0].line.length, 4)
  assert.equal(ring[0].gates.length, 1)
  assert.equal(F.pens(built(box(3, 3, 8, 7).slice(1))).length, 0, 'one gap and it is no ring')
  const two = F.pens(built([...box(3, 3, 8, 7), 'v5,3', 'v5,4', 'v5,5', 'v5,6']))
  assert.deepEqual(
    two.map((v) => v.squares).sort((a, b) => a - b),
    [8, 12],
  )
  // Inside out, and right up to the edge of the field.
  assert.equal(F.pens(built(box(0, 0, 24, 14)))[0].squares, 24 * 14)
  const L = 'h2,2 h3,2 h4,2 h5,2 v6,2 v6,3 h5,4 h4,4 v4,4 v4,5 h3,6 h2,6 v2,2 v2,3 v2,4 v2,5'.split(' ')
  const [bent] = F.pens(built(L))
  assert.equal(bent.squares, 12)
  assert.equal(bent.line.length, 6)
  assert(within(bent.line, ...at(3, 5)) && !within(bent.line, ...at(5, 5)))
}
// What each piece costs, and what the next strength adds.
F.tiers.forEach((t, i) => {
  if (i < 2) return
  assert(F.toughness('wall', i) > 1.6 * F.toughness('wall', i - 1))
  assert(count(F.price('gate', i)) === 2 * count(F.price('wall', i)))
})
console.log('Snapping, rows, clashes, rings and strengths')

// ------------------------------------------------------------- a base of our own
const v = fixture()
site(v, 35, -1, 1, { Food: 80, Water: 80, Wood: 160, Stone: 40, Cloth: 30 })
v.s.hub = 35
v.s.nextSpawn = 1e9
v.s.settings.weather = false
v.agents.forEach((a, z) => z >= v.s.hp.length && Object.assign(a, { dead: true, busy: true }))
start(v)
// Every log is somewhere: on a shelf, in somebody's arms, or in what has been built.
const wood = () => {
  const s = m.s
  return (
    s.sites.reduce((n, q) => n + (q.local.Wood || 0), 0) +
    s.jobs.reduce(
      (n, j) => n + (j?.op === 'raise' ? j.cost?.Wood || 0 : j?.good === 'Wood' ? j.cargo || 0 : 0),
      0,
    ) +
    s.drops.reduce((n, d) => n + (d.good === 'Wood' ? d.cargo : 0), 0)
  )
}
const used = () =>
  Object.values(m.s.field.pieces).reduce((n, p) => n + (p.done ? F.price(p.kind, p.tier).Wood || 0 : 0), 0)
const all = wood()
place('cabin', ['b12,2'])
place('wall', box(10, 1, 17, 6))
place('gate', ['h13,1'])
place('tower', ['t10,1', 't17,1'])
place('tent', ['c15,2', 'c15,3'])
assert.equal(Object.keys(m.s.field.pieces).length, 1 + 24 + 2 + 2)
assert.equal(m.s.field.pieces['h13,1'].kind, 'gate')
// What will not fit is refused, and says so.
place('wall', ['h12,3'])
assert.match(m.s.log[0], /cabin in the way/)
place('wall', ['h99,1', 'x1,1', '', 'h1'])
assert.equal(Object.keys(m.s.field.pieces).length, 29)
// Nobody can build in stone before they have studied it.
place('wall', ['h2,12'], 2)
assert.equal(m.s.field.pieces['h2,12'].tier, 1)
unplace(['h2,12'])
assert(!m.s.field.pieces['h2,12'])
let half = null
for (let k = 0; k < 6000 && Object.values(m.s.field.pieces).some((p) => !p.done); k++) {
  advance(1)
  if (k % 20 === 0) assert.equal(wood() + used(), all, 'logs at ' + k)
  // Put it away and pick it up again with everybody in the middle of something.
  if (!half && k > 300 && m.s.jobs.some((j) => j?.op === 'raise' && j.arrived)) {
    half = read()
    start(half)
    assert.equal(wood() + used(), all, 'and across a save')
  }
}
assert(half && Object.values(m.s.field.pieces).every((p) => p.done), m.s.log.join('|'))
advance(20)
const yard = () => m.s.yards.find((v) => v.field)
assert(yard()?.gates.length === 1, 'the walls are closed')
assert.equal(yard().towers, 2)
assert.deepEqual(yard().ids, [PLOT])
const cabin = m.s.sites[PLOT]
assert(isPlot(PLOT) && cabin.owned && !cabin.absent && cabin.wall === 1 && cabin.integrity > 0)
assert.equal(m.s.field.beds, 2 * F.SLEEPS)
assert.equal(beds(m.s), beds({ ...m.s, field: { ...m.s.field, beds: 0 } }) + 8)
// It is a building like any other, and can be home.
order(PLOT, 'hub')
assert.equal(m.s.hub, PLOT)
order(PLOT, 'wall')
assert.equal(m.s.sites[PLOT].wall, 1, 'its walls are the ones in the field')
until(() => m.s.inside[PLOT] >= 3, 2500)
console.log('A cabin, tents, towers and a ring of walls went up, and people moved in')

// ----------------------------------------------------------------- at night
{
  const w = read()
  w.tick = 6400
  const n = w.s.hp.length
  while (w.agents.length < n + 34) {
    w.agents.push(structuredClone(w.agents.at(-1)))
    w.data.push(...w.data.slice(-9))
  }
  for (let z = n, k = 0; z < w.agents.length; z++, k++) {
    Object.assign(w.agents[z], { dead: false, busy: false, safe: false, free: true, hp: 100, a: 0, b: 1 })
    // The clock has been put back, so nothing they were in the middle of may last.
    Object.assign(w.agents[z], {
      mode: 2,
      riseUntil: 0,
      stun: 0,
      hold: 0,
      disperse: 0,
      hearUntil: 0,
      until: 0,
    })
    Object.assign(w.agents[z], { siege: null, trail: null })
    w.data.splice(z * 9, 2, 44 + (k % 12) * 3, 130 - Math.floor(k / 12) * 2)
  }
  start(w)
  const strength = () =>
    Object.values(m.s.field.pieces).reduce((n, p) => n + (F.strong(p.kind) ? p.hp : 0), 0)
  let inside = 0,
    least = strength()
  const whole = least,
    fallen = m.s.kills || 0
  for (let k = 0; k < 2600; k++) {
    advance(1)
    least = Math.min(least, strength())
    const y = yard(),
      z = m.frame.zombies
    if (y) for (let i = 0; i < z.length; i += 4) if (z[i + 3] >= 0 && within(y.line, z[i], z[i + 1])) inside++
  }
  assert(least < whole || m.s.kills - fallen > 15, 'they came to the walls, and some beat on them')
  assert.equal(inside, 0, 'and none got in')
  assert(m.s.hp.filter(Boolean).length >= n - 1, 'nobody indoors is in danger')
}
// Break a stretch. The ring is open, home is not safe, and a builder sees to it.
{
  const w = read()
  w.agents.forEach((a, z) => z >= w.s.hp.length && Object.assign(a, { dead: true, busy: true }))
  w.s.nextSpawn = 1e9
  w.tick = 10700
  w.s.field.pieces['h12,6'].hp = 20
  Object.assign(w.s.field.pieces['v17,3'], { hp: 0, done: false })
  const stock = w.s.sites[PLOT].local
  stock.Wood = (stock.Wood || 0) + 20
  start(w)
  advance(10)
  assert(!yard() && !m.s.sites[PLOT].integrity, 'one gap is enough to let them in')
  assert(F.due(m.s.field.pieces['h12,6']) === 'mend' && F.due(m.s.field.pieces['v17,3']) === 'build')
  until(() => m.s.field.pieces['v17,3'].done && m.s.field.pieces['h12,6'].hp > 70, 2500)
  advance(10)
  assert(yard() && m.s.sites[PLOT].integrity > 0, 'and it closes again')
}
console.log('A night outside the walls, a breach, and the repair')

// ------------------------------------------------------------ stronger, then gone
{
  const w = read()
  w.s.learned.construction2 = true
  w.s.sites[PLOT].local.Stone = 60
  // Enough for some of it. The rest waits.
  w.s.sites[PLOT].local.Wood = 30
  start(w)
  msg({ command: { op: 'strengthen', tier: 3 } })
  assert(!Object.values(m.s.field.pieces).some((p) => p.want), 'steel has not been studied')
  msg({ command: { op: 'strengthen', tier: 2 } })
  const walls = () => Object.values(m.s.field.pieces).filter((p) => F.strong(p.kind))
  assert(
    walls().every((p) => p.want?.[1] === 2 && p.done),
    'the old wall stands meanwhile',
  )
  assert(yard())
  until(() => walls().filter((p) => p.tier === 2).length >= 6, 3000)
  assert(yard(), 'it never opened')
  // One stretch at a time works too, by drawing over it.
  {
    const w = read()
    for (const p of Object.values(w.s.field.pieces)) delete p.want
    const key = Object.keys(w.s.field.pieces).find((k) => {
      const p = w.s.field.pieces[k]
      return k[0] === 'h' && p.kind === 'wall' && p.tier === 1
    })
    w.s.field.pieces['h2,12'] = { kind: 'wall', tier: 1, hp: 0, done: false }
    start(w)
    place('wall', [key, 'h2,12'], 2)
    assert.deepEqual(m.s.field.pieces[key].want, ['wall', 2])
    assert.equal(m.s.field.pieces['h2,12'].tier, 2, 'a plan just changes')
    place('gate', [key], 1)
    assert.deepEqual(m.s.field.pieces[key].want, ['gate', 1])
    unplace(['h2,12'])
  }
  // Change of mind: take down a tent and a tower, and a plan nobody started.
  place('wall', ['h2,10', 'h3,10'])
  unplace(['h2,10', 'h3,10', 'c15,2', 't10,1', 'b12,2', 'nothing'])
  assert(!m.s.field.pieces['h2,10'] && m.s.field.pieces['b12,2'], 'cabins stay')
  until(() => !m.s.field.pieces['c15,2'] && !m.s.field.pieces['t10,1'], 2500)
  advance(10)
  assert.equal(m.s.field.beds, F.SLEEPS)
  assert.equal(yard().towers, 1)
}
// There are only so many buildings anybody can hold.
{
  const w = read(),
    room = mostBuildings(w.s) - holding(w.s)
  assert(room > 0 && !crowded(w.s))
  start(w)
  const free = ['b2,2', 'b5,2', 'b2,6', 'b5,6', 'b2,10', 'b5,10', 'b20,10']
  place('cabin', free)
  assert.equal(Object.values(m.s.field.pieces).filter((p) => p.kind === 'cabin').length, 1 + room)
  assert.match(m.s.log.slice(0, 2).join(), /You can hold|cabins are marked/)
  assert(crowded(m.s))
}
// Zombies cannot see or walk through the walls, and people only use the gates.
{
  const T = terrain(B, trees)
  T.fence([], () => false, F.standing(built(['h4,4', 'h5,4'], ['h5,4'])))
  const [x, y] = F.middle('h4,4'),
    [u, w] = F.middle('h5,4')
  assert(!T.clear(x, y - 3, x, y + 3), 'nobody goes through a wall')
  assert(T.clear(u, w - 3, u, w + 3), 'people go through a gate')
  assert(!T.shut(u, w - 3, u, w + 3), 'zombies do not')
}
assert(
  spots.every((p) => !F.inField(p.x, p.y)),
  'nothing grows where people will build',
)
console.log('Rebuilt in stone, taken down for parts, and no more cabins than research allows')
