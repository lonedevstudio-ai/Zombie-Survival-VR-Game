// The country round the village: every place can be reached, holds what it says
// it does, hides who it should, and keeps its gatherers busy. Then the bigger
// village: two hundred people, and games saved before any of this existed.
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
} from './harness.mjs'
import {
  zones,
  zoneAt,
  zoneOf,
  places,
  FIRST,
  PLOT,
  PLOTS,
  SITES,
  signs,
  wet,
  solids,
  field,
} from '../zones.mjs'
import { W, H, nodes, edges, old, SURVIVORS, ZOMBIES } from '../layout.mjs'
import { kinds, kindsOf } from '../harvest.mjs'
import { terrain, distance } from '../navigation.mjs'
import { title, names, untouched, populationLimit, levels, typeOf, nest } from '../economy.mjs'
import { defaults, widen } from '../chronicle.mjs'
import { beds, population } from '../rules.mjs'
import { vault } from '../saves.mjs'

// ----------------------------------------------------------------- the places
assert.equal(W * H, 2 * 1.125 * 192 * 128, 'more than twice the old village')
assert.equal(B.length, SITES)
assert.equal(SITES, 46 + places.length + PLOTS)
for (const key of ['site', 'forest', 'quarry', 'farm', 'hospital', 'police', 'marsh', 'city', 'field'])
  assert(zoneOf[key]?.sign, key)
const T = terrain(B, trees),
  home = [78, 53],
  away = (p) => {
    const way = T.plan(home, p, [])
    return way && way.length ? way.at(-1) : null
  }
for (const [i, b] of B.entries()) {
  if (b.plot) continue
  assert(T.doors[i].length, title(i, {}))
  for (const d of T.doors[i]) {
    const end = away(d)
    assert(end && distance(end, d) < 1.5, 'nobody can walk to ' + title(i, {}))
  }
}
places.forEach((p, k) => {
  const b = B[FIRST + k]
  assert.equal(typeOf(FIRST + k), p.type)
  assert.equal(zoneAt(b.x, b.y).key, p.zone, p.type)
  assert(!wet(b.x, b.y))
})
// What each place is for is really there, and nothing grows in water or a wall.
const there = {}
for (const p of spots) {
  const key = zoneAt(p.x, p.y).key
  ;(there[key] ??= {})[p.kind] = (there[key]?.[p.kind] || 0) + 1
  assert(!wet(p.x, p.y, 5.1), p.kind + ' in the water at ' + p.x + ',' + p.y)
  assert(kinds[p.kind], p.kind)
}
for (const [key, wants] of Object.entries({
  site: ['girders', 'bricks', 'planks', 'tools'],
  forest: ['tree', 'herb'],
  quarry: ['rock', 'coal', 'sulfur'],
  farm: ['crop'],
  hospital: ['ambulance'],
  police: ['patrol'],
  marsh: ['spring', 'reeds'],
  city: ['car', 'signal'],
}))
  for (const kind of wants) assert(there[key][kind] > 1, kind + ' in ' + key)
assert(!there.field, 'the open field is empty')
assert(there.forest.tree > 100)
for (const good of ['Fuel', 'Medicine', 'Ammo', 'Circuits', 'Charcoal', 'Sulfur'])
  assert(kindsOf(good).length)
for (const { sign } of signs) {
  assert(!wet(...sign), 'dry signposts')
  assert(sign[0] > 0 && sign[0] < W && sign[1] > 0 && sign[1] < H)
}
// The old roads and houses are exactly where they were, for games already saved.
assert.deepEqual([nodes.length > old.nodes, edges.length > old.edges], [true, true])
assert(edges.slice(0, old.edges).every(([a, b]) => a < old.nodes && b < old.nodes))
for (const [x, y, w, h, a] of solids)
  assert(w > 0 && h > 0 && x > 0 && y > 0 && x < W && y < H && isFinite(a))
console.log(places.length + ' buildings and ' + spots.length + ' things to gather, and a way to all of them')

// -------------------------------------------------------- somebody is in there
{
  const hospital = FIRST + places.findIndex((p) => p.type === 'Hospital'),
    v = fixture()
  v.s.sites[hospital].threat = 0
  const inside = v.s.sites[hospital].hiding ?? places[hospital - FIRST].people
  assert(inside >= 3)
  assert(nest(hospital) > 4, 'and patients who never left')
  site(v, 35, -1, 1, { Food: 80, Water: 80 })
  v.s.sites[35].beds = 40
  v.s.hub = 35
  v.agents.forEach((a, z) => z >= v.s.hp.length && Object.assign(a, { dead: true, busy: true }))
  v.s.nextSpawn = 1e9
  // Somebody is already standing at the door.
  const [x, y] = T.doors[hospital][0]
  v.data.splice(0, 2, x, y)
  start(v)
  const before = population(m.s)
  msg({ command: { op: 'scavenge', id: hospital } })
  until(() => m.s.sites[hospital].looted, 3000)
  advance(20)
  assert(population(m.s) > before, 'they come out: ' + m.s.log.slice(0, 3).join('|'))
  assert(
    m.s.log.some((l) => /hiding|hidden|joined/i.test(l)),
    m.s.log.join('|'),
  )
}
// Somebody told to gather in the quarry goes on doing it, and brings it home.
{
  const v = fixture()
  site(v, 35, -1, 1, { Food: 90, Water: 90 })
  v.s.hub = 35
  v.agents.forEach((a, z) => z >= v.s.hp.length && Object.assign(a, { dead: true, busy: true }))
  v.s.nextSpawn = 1e9
  start(v)
  msg({ command: { op: 'crew', zone: 'quarry', n: 2 } })
  assert.equal(m.s.crews.quarry, 2)
  const at = () => m.s.jobs.filter((j) => j?.op === 'gather' && zoneAt(...j.at).key === 'quarry').length
  until(() => at() === 2, 400)
  until(() => (m.s.stock.Stone || 0) + (m.s.stock.Charcoal || 0) + (m.s.stock.Sulfur || 0) > 0, 6000)
  until(() => at() >= 1, 1500)
  const saved = read()
  assert.equal(saved.s.crews.quarry, 2, 'and it is in the save')
  msg({ command: { op: 'crew', zone: 'quarry', n: 0 } })
  advance(5)
  assert(!m.s.crews.quarry)
  // Whoever had started finishes, and nobody goes back.
  until(() => !at(), 3000)
  advance(200)
  assert(!at() && !m.s.wanted.some((k) => zoneAt(spots[k].x, spots[k].y).key === 'quarry'), 'told to stop')
}
console.log('People hiding in the hospital join, and quarry crews keep at it')

// ------------------------------------------------------------- two hundred people
assert.equal(SURVIVORS, 200)
assert.equal(new Set(names).size, 200, 'everybody has a name of their own')
assert(names.length === SURVIVORS && names.every((n) => /^[A-Z][a-z]+$/.test(n)))
assert.equal(widen({ ...defaults(), family: { ...defaults().family, capacity: 36 } }).family.capacity, 200)
{
  const settings = structuredClone(defaults())
  settings.start = { people: 200 }
  msg({ start: true, active: true, level: 'Normal', buildings: B, trees, spots, settings })
  assert.equal(population(m.s), 200)
  assert(m.s.stock.Food >= 200 && m.s.stock.Water >= 200, 'with something to eat')
  const t = performance.now()
  advance(600)
  const each = (performance.now() - t) / 600
  assert(population(m.s) >= 195, 'the first minute is quiet')
  assert(each < 25, 'a tick took ' + each.toFixed(1) + ' ms')
  const zombies = m.s.alive
  assert(zombies <= ZOMBIES)
  const v = read()
  start(v)
  assert.equal(m.s.hp.length, 200, 'and it all comes back')
  console.log('200 people, ' + zombies + ' zombies, ' + each.toFixed(2) + ' ms a tick')
}
// More people draw more zombies, but never more than there is room for.
for (const level of Object.keys(levels)) {
  let last = 0
  for (const drawn of [0, 20, 60, 120, 200]) {
    const n = populationLimit(level, 20 * 10200, 0, drawn)
    assert(n >= last && n <= ZOMBIES, level + ' ' + n)
    last = n
  }
}

// --------------------------------------------------------------- an older game
{
  const v = fixture()
  // Make it look the way it did: 46 buildings, no field and no crews.
  v.s.sites.length = 46
  for (const k of ['field', 'crews', 'drawn', 'hidden']) delete v.s[k]
  v.s.settings.family.capacity = 36
  delete v.s.settings.start
  for (const c of v.s.crew) delete c.forage
  const text = JSON.stringify(v),
    drawer = {},
    saves = vault(() => ({
      getItem: (k) => drawer[k] ?? null,
      setItem: (k, t) => (drawer[k] = t),
      removeItem: (k) => delete drawer[k],
    }))
  const { k, error } = saves.restore(text)
  assert(!error, error)
  const back = saves.load(k)
  assert.equal(back.s.sites.length, 46)
  start(back)
  assert.equal(m.s.sites.length, SITES)
  places.forEach((p, i) => {
    const q = m.s.sites[FIRST + i]
    assert(!q.owned && !q.looted && !q.absent, p.type)
    assert.equal(q.threat, nest(FIRST + i))
  })
  for (let i = PLOT; i < SITES; i++) assert(m.s.sites[i].absent)
  assert.deepEqual(m.s.field.pieces, {})
  advance(200)
  assert(m.s.hp.filter(Boolean).length > 3)
  assert(untouched(FIRST, B[FIRST].w * B[FIRST].h))
  assert(beds(m.s) >= 0)
}
console.log('Older games open on the bigger map')
assert(field.x + field.cols * field.cell < 104.5 && field.y + field.rows * field.cell < H)
assert(zones.length === 10)
