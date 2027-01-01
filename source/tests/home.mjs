// The main settlement is wherever the player says: any building of theirs, or a ring
// of walls of their own in the open field, where a camp goes up. Never by itself.
import assert from 'node:assert/strict'
import { m, start, read, advance, fixture, site, until, order, msg, buildings as B } from './harness.mjs'
import * as F from '../field.mjs'
import { field, PLOT, isPlot } from '../zones.mjs'
import { within } from '../yards.mjs'
import { homeOf, holding, mostBuildings, crowded, lock, camp, protectedSite } from '../rules.mjs'
import { title } from '../economy.mjs'
import { choices, settling } from '../homes.mjs'

Date.now = () => 13821
const box = (a, b, c, d) => {
    const out = []
    for (let i = a; i < c; i++) out.push('h' + i + ',' + b, 'h' + i + ',' + d)
    for (let j = b; j < d; j++) out.push('v' + a + ',' + j, 'v' + c + ',' + j)
    return out
  },
  walls = (s, keys, gate) => {
    for (const k of keys)
      s.field.pieces[k] = { kind: k === gate ? 'gate' : 'wall', tier: 1, hp: 80, done: true }
    s.field.rev++
  },
  at = (i, j) => [field.x + i * 4, field.y + j * 4],
  hub = (c) => msg({ command: settling(c) }),
  // Nobody about but the people, on a clear day.
  quiet = (v) => {
    v.s.nextSpawn = 1e9
    v.s.settings.weather = false
    v.agents.forEach((a, z) => z >= v.s.hp.length && Object.assign(a, { dead: true, busy: true }))
    return v
  }

// ------------------------------------------------------------------ a building
{
  const v = quiet(fixture())
  site(v, 5, -1, 1, { Food: 80, Water: 80 })
  site(v, 9, -1, 1, { Food: 20 })
  Object.assign(site(v, 20), { wall: 0, integrity: 0 })
  start(v)
  advance(120)
  assert.equal(m.s.hub, -1, 'the first place taken over is a place like any other')
  const list = choices(m.s, B)
  assert.deepEqual(
    list.map((c) => c.id),
    [5, 9, 20],
  )
  assert(list.every((c) => !c.now && !c.no) && list[0].safe && !list[2].safe)
  // Somebody else's house will not do.
  order(7, 'hub')
  assert.equal(m.s.hub, -1)
  assert.match(m.s.log[0], /Take a building over first/)
  // One without walls will, though nobody can live there until it has some.
  hub(list[2])
  assert.equal(m.s.hub, 20)
  assert.equal(homeOf(m.s), -1)
  assert.match(m.s.log[0], /main settlement\. It needs walls next/)
  hub(list[1])
  assert.equal(homeOf(m.s), 9)
  assert(choices(m.s, B).find((c) => c.id === 9).now)
  until(() => m.s.inside[9] >= 3, 2500)
  console.log('Any building can be home, and people go there')
  // If it is lost, nobody else decides where to go next.
  const w = read()
  Object.assign(w.s.sites[9], { owned: false, wall: 0, integrity: 0 })
  start(w)
  advance(60)
  assert.equal(m.s.hub, -1)
  assert(m.s.log.some((t) => /main settlement is lost/.test(t)))
  console.log('If it is lost, the player chooses again')
}

// -------------------------------------------------------------- the open field
{
  const v = quiet(fixture())
  site(v, 35, -1, 1, { Food: 80, Water: 80, Wood: 60 })
  walls(v.s, box(3, 2, 9, 7).slice(1), 'h5,7')
  start(v)
  advance(12)
  // One piece short of a ring.
  assert(!choices(m.s, B).some((c) => c.line))
  msg({ command: { op: 'hub', at: at(6, 4) } })
  assert.equal(m.s.hub, -1)
  assert.match(m.s.log[0], /go all the way round first/)
  const w = read()
  walls(w.s, ['h3,2'])
  start(w)
  advance(12)
  const ring = choices(m.s, B).find((c) => c.line)
  assert(ring && ring.id === undefined && ring.safe && !ring.no)
  assert(within(ring.line, ring.x, ring.y))
  const held = holding(m.s)
  hub(ring)
  assert.equal(m.s.hub, PLOT)
  advance(12)
  const q = m.s.sites[PLOT]
  assert(isPlot(m.s.hub) && q.owned && !q.absent && q.camp && camp(q) && protectedSite(q))
  assert.equal(homeOf(m.s), PLOT)
  assert.match(title(PLOT, q), /^Camp \d+$/)
  const [[key, piece]] = Object.entries(m.s.field.pieces).filter(([, p]) => p.kind === 'cabin')
  assert(piece.camp && piece.done && piece.site === PLOT && within(ring.line, ...F.middle(key)))
  assert.equal(holding(m.s), held, 'it does not use up one of the buildings that can be held')
  until(() => m.s.inside[PLOT] >= 3, 3500)
  // Asking again changes nothing, and there is never a second camp in one ring.
  msg({ command: { op: 'hub', at: at(6, 4) } })
  assert.equal(Object.values(m.s.field.pieces).filter((p) => p.kind === 'cabin').length, 1)
  assert(choices(m.s, B).find((c) => c.id === PLOT).now)
  // A reloaded game carries on just the same.
  const kept = read()
  const ahead = (n) => (advance(n), JSON.stringify([m.s.hub, m.s.inside, m.s.sites[PLOT], m.s.stock]))
  start(structuredClone(kept))
  const then = ahead(200)
  start(kept)
  assert.equal(ahead(200), then)
  console.log('A ring of walls in the open field can be home, and a camp goes up in it')
  // Given other work it counts as a building, so there has to be room for one.
  const full = read()
  let n = 0
  for (let id = 1; holding(full.s) < mostBuildings(full.s); id++)
    if (!full.s.sites[id].owned && !full.s.sites[id].absent && ++n) full.s.sites[id].owned = true
  assert(n > 0 && crowded(full.s))
  assert.match(lock(full.s, PLOT, 'sector3'), /buildings/)
  full.s.sites[PLOT].queue.push({ op: 'sector3', key: 1, priority: 2 })
  assert.doesNotMatch(lock(full.s, PLOT, 'sector3') || '', /buildings/, 'one that has begun goes on')
  assert.equal(holding(full.s), mostBuildings(full.s) + 1)
}
{
  // Small rings, odd ones and full ones.
  const fits = (keys, more = {}) => {
    const s = { field: F.blank() }
    walls(s, keys)
    Object.assign(s.field.pieces, more)
    return F.pens(s.field).map((v) => F.pitch(s.field, v))
  }
  assert.deepEqual(fits(box(4, 4, 6, 6)), ['b4,4'])
  assert.deepEqual(fits(box(4, 4, 5, 9)), [''], 'one square wide is too narrow')
  const tent = { kind: 'tent', tier: 1, hp: 60, done: true }
  assert.deepEqual(fits(box(4, 4, 6, 6), { 'c5,5': tent }), [''])
  assert.deepEqual(fits(box(4, 4, 8, 6), { 'c5,5': tent }), ['b6,4'])
  const v = quiet(fixture())
  site(v, 35)
  walls(v.s, box(4, 4, 6, 6), 'h4,6')
  v.s.field.pieces['c5,5'] = tent
  start(v)
  advance(12)
  const [c] = choices(m.s, B).filter((c) => c.line)
  assert.match(c.no, /No room for a camp/)
  hub(c)
  assert.equal(m.s.hub, -1)
  assert.match(m.s.log[0], /no room for a camp/)
  // Nor does anything else that could arrive do any harm.
  for (const at of [null, [], ['x', 'y'], [NaN, 1], [1e9, -5], {}, 'home'])
    msg({ command: { op: 'hub', at } })
  msg({ command: { op: 'hub', id: 9999 } })
  msg({ command: { op: 'hub', id: PLOT + 3 } })
  assert.equal(m.s.hub, -1)
  // In the smallest ring there is, people can still get to the door.
  const w = read()
  delete w.s.field.pieces['c5,5']
  w.s.field.rev++
  start(w)
  advance(12)
  hub(choices(m.s, B).find((c) => c.line))
  until(() => m.s.inside[PLOT] >= 3, 3500)
  console.log('It takes two squares by two, and no more')
}
