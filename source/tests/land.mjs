// Gathering from the map: sent, used up, carried home, and back in a day. Then
// the places that replace a house, and the tabs that join the menus together.
import { W, H, U } from '../layout.mjs'
import assert from 'node:assert/strict'
import * as T from '../three.mjs'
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
  spots,
  buildings as B,
} from './harness.mjs'
import { DAY, growth, kinds, survey } from '../harvest.mjs'
import { buildBoard } from '../board.mjs'
import { SurfaceIndex } from '../surface.mjs'
import { management } from '../management.mjs'
import { neighbours, sectors, names } from '../economy.mjs'
import { efficiency } from '../rules.mjs'

const gather = (spot) => msg({ command: { op: 'gather', spot } })
const far = (p) => Math.hypot(p.x - B[5].x, p.y - B[5].y)
const nearest = (kind) => spots.filter((p) => p.kind === kind).sort((a, b) => far(a) - far(b))[0]
function quiet() {
  const v = fixture(),
    n = v.s.hp.length
  v.agents.length = n + 1
  v.data.length = v.agents.length * 9
  v.data.splice(n * 9, 2, 180, 118)
  v.agents[n].dead = true
  v.s.nextSpawn = 1e9
  site(v, 5, -1, 1, { Food: 40, Water: 40 })
  v.s.hp.forEach((_, i) => {
    v.data.splice(i * 9, 2, B[5].x + 8 + i * 0.4, B[5].y + 8)
    v.s.crew[i].known = [5]
  })
  return v
}
start(quiet())
// Everything on the map can be reached by somebody.
for (const p of spots) {
  gather(p.key)
  assert.notEqual(m.s.log[0], 'Nobody can get to that', p.kind + ' ' + p.key)
  gather(p.key)
}
assert.deepEqual(m.s.wanted, [])
assert(
  m.s.jobs.every((j) => j?.op !== 'gather'),
  'a second press calls them off',
)
// One of each kind comes home, and is gone until the same time tomorrow.
for (const kind of Object.keys(kinds)) {
  start(quiet())
  const p = nearest(kind),
    { good, n } = kinds[kind],
    // It goes to whichever store is closest, which may not be the base.
    held = () => m.s.sites.reduce((n, q) => n + (q.local[good] || 0), 0),
    had = held()
  gather(p.key)
  assert(
    m.s.jobs.some((j) => j?.op === 'gather'),
    kind,
  )
  // Some of it is a long walk away.
  until(() => m.s.cut[p.key] !== undefined, 6000)
  assert.equal(growth(m.s, p.key, m.tick) < 0.01, true)
  // What is too much for one trip is left, and fetched after.
  const all = () => !m.s.drops.length && !m.s.jobs.some((j) => j?.op === 'trade' && j.good === good)
  until(all, 9000)
  assert(good === 'Food' || good === 'Water' || held() === had + n, kind)
  gather(p.key)
  assert.deepEqual(m.s.wanted, [], 'not twice in a day')
  const w = read()
  // Food is picked once. However long anyone waits, only farms have more.
  if (kinds[kind].once) {
    assert.equal(good, 'Food')
    w.tick += 40 * DAY
    assert.equal(growth(w.s, p.key, w.tick), 0)
    assert.match(survey(w.s, p, w.tick, names).line, /Gone for good/)
    start(read())
    advance(60)
    assert.equal(growth(m.s, p.key, m.tick), 0, 'still gone after a save')
    continue
  }
  w.s.cut[p.key] = w.tick - DAY + 40
  start(w)
  assert.match(survey(m.s, p, m.tick, names).line, /Back in 1 hour/)
  advance(60)
  assert.equal(m.s.cut[p.key], undefined, 'grown back')
  gather(p.key)
  assert.deepEqual(m.s.wanted, [p.key])
}
console.log(
  spots.length,
  'spots of',
  Object.keys(kinds).length,
  'kinds, all in reach. All but the crops grow back in a day',
)

// Halfway through, a save carries on, and a dead gatherer leaves the job to others.
{
  start(quiet())
  const p = nearest('tree')
  gather(p.key)
  until(() => m.s.jobs.some((j) => j?.op === 'gather' && j.arrived))
  start(read())
  const who = m.s.jobs.findIndex((j) => j?.op === 'gather')
  assert(who >= 0)
  const w = read()
  w.s.hp[who] = 0
  w.s.jobs[who] = null
  w.agents[who].dead = true
  start(w)
  until(() => m.s.jobs.some((j) => j?.op === 'gather'), 60)
  until(() => m.s.cut[p.key] !== undefined, 1500)
  console.log('Saved half way, and taken over by somebody else')
}

// ------------------------------------------------------------- on the board
const board = buildBoard(),
  index = new SurfaceIndex(board.root, board.colliders, 0.026),
  at = (x, y) => new T.Ray(new T.Vector3((x - W / 2) * U, (H / 2 - y) * U, 0.2), new T.Vector3(0, 0, -1)),
  hit = new T.Vector3()
{
  const p = board.spots.find((p) => p.kind === 'crop')
  const face = () => index.trace(at(p.x + 0.01, p.y + 0.01), hit)
  assert.equal(board.spotAt(face().vertex), p)
  const tall = hit.z
  board.tend({ cut: { [p.key]: 0 } }, 10)
  assert.equal(board.spotAt(face().vertex), p, 'what is left can still be pointed at')
  assert(hit.z < tall, 'and is lower')
  board.tend({ cut: {} }, DAY + 1)
  face()
  assert.equal(hit.z, tall)
  board.hover(0, 1000 + p.key)
  assert(board.rings[0].ring.visible)
  board.clearHover()
  assert(!board.rings[0].ring.visible)
}
{
  const was = B.map((b) => b.height),
    sites = B.map((b) => ({ owned: true, sector: b.id % sectors.length, rank: 1 + (b.id % 5) }))
  board.develop({ sites })
  assert(board.works.visible)
  const pos = board.works.geometry.attributes.position.array
  assert(pos.every(Number.isFinite))
  assert(pos.length / 9 < 26000, pos.length / 9 + ' triangles')
  const index = board.town.geometry.index,
    drawn = (id) => {
      const from = id ? board.buildings[id - 1].end : board.firstBuilding
      return index.getX(from + 1) !== index.getX(from)
    }
  assert(!drawn(3), 'the old house has gone')
  const all = pos.length
  board.lift(3)
  assert(board.works.geometry.attributes.position.array.length < all, 'roof off')
  board.lift(-1)
  assert.equal(board.works.geometry.attributes.position.array.length, all)
  board.develop(null)
  assert(!board.works.visible && drawn(3), 'and a new game starts with the old houses')
  assert.deepEqual(
    board.buildings.map((b) => b.height),
    was,
  )
  console.log('Thirteen purpose-built places,', all / 9, 'triangles for a whole village of them')
}
// ------------------------------------------------------------------- tabs
{
  start(quiet())
  let drawn = 0
  const mgr = management({ refresh: () => drawn++, select() {}, go() {}, send() {} }),
    show = (mode = 'overview') =>
      mgr.render({
        s: m.s,
        id: 5,
        mode,
        tick: m.tick,
        near: neighbours(B),
        buildings: B,
        health: () => 'Healthy',
        xr: true,
      })
  const names = show().tabs.map((t) => t.label)
  for (const [i, label] of names.entries()) {
    show().tabs[i].fn()
    const v = show()
    assert.deepEqual(
      v.tabs.filter((t) => t.on).map((t) => t.label),
      [label],
    )
    assert.equal(v.depth, i ? 1 : 0, 'one press back to the start')
  }
  assert.deepEqual(
    show('building')
      .tabs.filter((t) => t.on)
      .map((t) => t.label),
    ['Buildings'],
  )
  assert.equal(drawn, names.length)
  console.log('Tabs:', names.join(', '))
}
// --------------------------------------------------------- posted crews
{
  const build = (crew) => {
    const v = quiet()
    site(v, 5, 0, 1, { Food: 40, Water: 40, Wood: 40 })
    // One Carpenter does the work. The others are only there to speed it up.
    v.s.crew.forEach((c, i) => Object.assign(c, { role: i > 1 ? 'Farmer' : 'Carpenter', home: -1 }))
    v.s.crew.forEach((c) => (c.xp = { [c.role]: 12 }))
    start(v)
    for (const who of crew) msg({ command: { op: 'assign', id: 5, who } })
    until(() => crew.every((i) => m.s.jobs[i]?.arrived), 600)
    const now = efficiency(m.s, 5)
    msg({ command: { op: 'recipe1', id: 5 } })
    until(() => m.s.jobs.some((j) => j?.op === 'recipe1' && j.arrived), 600)
    const j = m.s.jobs.find((j) => j?.op === 'recipe1'),
      from = j.done
    step()
    return { now, pace: m.s.jobs.find((j) => j?.op === 'recipe1').done - from }
  }
  const none = build([]),
    one = build([0]),
    pair = build([0, 1]),
    mixed = build([0, 2])
  assert.equal(none.now, 0)
  assert(one.now > 0 && one.pace > none.pace, JSON.stringify([none, one]))
  assert(pair.now > mixed.now && mixed.now > one.now, 'their own trade counts for more')
  assert(Math.abs(pair.pace / none.pace - (1 + pair.now)) < 0.01, JSON.stringify([none, pair]))
  msg({ command: { op: 'assign', id: -1, who: 1 } })
  assert(efficiency(m.s, 5) < pair.now, 'nothing from anyone who has left')
  console.log('Crews speed up their building', none, one, mixed, pair)
}
