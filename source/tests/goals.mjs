// Milestones: reached once each, worth something, kept in the save, and counted
// for villages that were there before milestones were.
import assert from 'node:assert/strict'
import {
  m,
  last,
  step,
  start,
  order,
  advance,
  fixture,
  read,
  site,
  until,
  msg,
  buildings,
  trees,
  spots,
} from './harness.mjs'
import * as G from '../goals.mjs'
import { beds, population } from '../rules.mjs'
import { defaults } from '../chronicle.mjs'
import { PLOT, places, FIRST } from '../zones.mjs'
import { toughness } from '../field.mjs'
import { glyphs } from '../glyphs.mjs'

// The same village every time, so that nothing here depends on luck.
Date.now = () => 1700000013821
const { goals, hope, HOPE, progress } = G,
  keys = (s) => Object.keys(s.goals)
// Every milestone sent to the page since the last look.
let sent = []
const run = (n) => {
  for (let k = 0; k < n; k++) {
    step()
    const e = last.events || []
    for (let i = 0; i < e.length; i += 6) if (e[i] === 'goal') sent.push(e[i + 3])
  }
}
const took = () => sent.splice(0)

// ------------------------------------------------------------------- the list
assert(goals.length >= 16 && goals.length <= 20)
assert.equal(new Set(goals.map((g) => g.key)).size, goals.length)
assert(goals.length * HOPE <= 0.4 + 1e-9, 'never more than two fifths faster')
start()
for (const g of goals) {
  for (const text of [g.title, g.how, g.says, G.cheer(g), G.gift(g), g.so?.(m.s) || 'x'])
    assert(!/undefined|NaN|[!()–—]|\.\./.test(text), g.key + ': ' + text)
  assert(g.how.endsWith('.') && g.says.endsWith('.'), g.key)
  const { n, of } = progress(m.s, g)
  assert(n >= 0 && n < of, g.key + ' is still ahead in a new village: ' + n + ' of ' + of)
}
assert(glyphs.hope)
assert.deepEqual(keys(m.s), [], 'nothing has been done yet')
assert.equal(hope(m.s), 0)
console.log(goals.length, 'milestones, all of them still ahead in a new village')

// ---------------------------------------------------------------- reaching one
{
  const v = fixture()
  Object.assign(v.s.sites[5], { threat: 0, looted: true, local: { Wood: 40, Stone: 20 } })
  start(v)
  order(5, 'claim')
  run(400)
  assert.deepEqual(took(), ['roof'], 'said once')
  assert.equal(m.s.goals.roof > 0, true)
  assert.equal(m.s.log.filter((l) => l === 'Milestone reached: A roof of our own').length, 1)
  assert.equal(hope(m.s), HOPE)
  order(5, 'wall')
  run(700)
  assert.deepEqual(took(), ['walls'])
  assert(m.s.goals.walls - m.s.goals.roof >= 80, 'each has its moment')
  // It counts for good, even once the walls are down again.
  const w = read()
  w.s.sites[5].integrity = 0
  start(w)
  run(60)
  assert(m.s.goals.walls > 0)
  assert.deepEqual(took(), [])
  console.log('The first roof and the first wall, once each, and for good')
}
// What it brings goes to the stores, and newcomers come when there is a bed.
{
  const v = fixture()
  site(v, 5, 3, 1, {})
  v.s.hub = 5
  v.s.tale.made = { Food: 39, Water: 60 }
  v.s.goals = { roof: 1, walls: 2 }
  start(v)
  order(5, 'recipe0')
  until(() => m.s.goals.table !== undefined, 1500)
  assert.equal(m.s.sites[5].local.PlantBeds, 4)
  assert.equal(m.s.sites[5].local.Filters, 3)
  assert.equal(m.s.tale.made.Food, 47)
  const w = read(),
    people = population(w.s)
  // Morning, and every bed is taken.
  w.tick = 10199
  w.s.initialPeople = people - 3
  assert.equal(beds(w.s), people)
  start(w)
  took()
  run(30)
  assert(m.s.goals.night > 0 && took().includes('night'))
  assert.equal(m.s.guests, 1, 'waiting for a bed')
  assert.equal(population(m.s), people)
  m.s.sites[5].beds = 2
  run(20)
  assert.equal(m.s.guests, 0)
  assert.equal(population(m.s), people + 1)
  assert.equal(m.s.tale.joined, 1)
  assert(m.s.log.some((l) => /has heard about you, and joined you at/.test(l)))
  console.log('Goods found, and newcomers who wait for a bed')
}
// Hope makes all work faster, by just as much as it says.
{
  const rate = (n, prepare, job) => {
    const v = fixture()
    site(v, 5, 0, 1, { Wood: 30, Stone: 30 })
    for (const g of goals.slice(0, n)) v.s.goals[g.key] = 1
    // Whoever goes, they are all equally good at it.
    for (const c of v.s.crew) Object.assign(c, { role: 'Builder', xp: {} })
    // Nothing new is reached while this is being timed.
    v.s.goals.far = 1e9
    prepare(v)
    start(v)
    job()
    // Somebody may be chased off for a moment, so wait until work is going on.
    let rate = 0
    until(() => {
      const j = m.s.jobs.find((j) => j?.arrived && j.total),
        was = j?.done
      step()
      rate = j?.arrived ? j.done - was : 0
      return rate > 0
    }, 2500)
    return rate
  }
  const spot = spots.filter((p) => p.kind === 'tree').sort((a, b) => away(a) - away(b))[0]
  function away(p) {
    return Math.hypot(p.x - buildings[5].x, p.y - buildings[5].y)
  }
  for (const [name, prepare, job] of [
    ['a workshop', () => {}, () => order(5, 'recipe0')],
    ['a tree', () => {}, () => msg({ command: { op: 'gather', spot: spot.key } })],
    [
      'the open field',
      () => {},
      () => msg({ command: { op: 'place', kind: 'wall', keys: ['h6,1'], tier: 1 } }),
    ],
  ]) {
    const [none, ten] = [0, 10].map((n) => rate(n, prepare, job))
    assert(none > 0 && Math.abs(ten / none - (1 + 10 * HOPE)) < 1e-6, name + ' ' + none + ' ' + ten)
  }
  console.log('Ten milestones make work in a workshop, at a tree and in the field 20% faster')
}

// ------------------------------------------------------------------ the story
{
  const v = fixture()
  site(v, 5, 2, 1, { Food: 50, Water: 50, Wood: 40, Stone: 20, Cloth: 9 })
  site(v, 7, 0, 1, { Wood: 30 })
  start(v)
  const { tale } = m.s
  order(7, 'recipe0')
  order(5, 'recipe2')
  msg({ command: { op: 'trade', id: 7, to: 5, good: 'Wood', target: 44 } })
  until(() => tale.made.Wood && tale.made.Cloth && tale.carried, 6000)
  assert.equal(tale.made.Wood, 8)
  assert.equal(tale.carried % 1, 0)
  // Somewhere outside the village.
  const ranger = FIRST + places.findIndex((p) => p.type === 'Ranger station')
  const w = read()
  Object.assign(w.s.sites[ranger], { threat: 0 })
  w.data[0] = buildings[ranger].x + 9
  w.data[1] = buildings[ranger].y + 9
  start(w)
  order(ranger, 'scavenge')
  until(() => m.s.sites[ranger].looted, 4000)
  assert.deepEqual(m.s.tale.seen, ['forest'])
  assert(m.s.tale.found > 0)
  // Everybody dies, one of an infection and the rest of thirst.
  const x = read()
  x.s.hp = x.s.hp.map((hp) => (hp ? 1 : 0))
  x.s.care[1] = { infected: true, since: x.tick - 1000, hidden: true }
  for (const c of x.s.crew) c.drink = c.meal = x.tick - 5000
  for (const q of x.s.sites) q.local = {}
  start(x)
  until(() => !population(m.s), 900)
  const { lost, last: end } = m.s.tale
  assert.equal(G.gone(m.s), 5 + (m.s.crew.length - 5))
  assert(lost.thirst >= 1 && end.how)
  const { says, lesson } = G.ending(m.s)
  assert.match(says, /^[A-Z][a-z]+ was the last, .+ (in|at|round) .+ at \d\d:\d\d on day \d+\.$/)
  assert.match(lesson, /Water Treatment Plant/)
  const was = keys(m.s).length
  run(200)
  assert.equal(keys(m.s).length, was, 'nothing more is reached once everybody is gone')
  for (const [label, icon, n, more = ''] of G.figures(m.s)) {
    assert(glyphs[icon], label)
    assert(n > 0 && !/undefined|NaN/.test(label + more))
  }
  console.log('What was made, found, carried and seen, and how it ended:', says)
}

// ------------------------------------------------- games from before milestones
{
  const v = fixture()
  for (const [k, id] of [5, 7, 9, 11, 13, 15, 17].entries()) site(v, id, [0, 3, 9, 2, 5, 1, 4][k], 1, {})
  v.s.hub = 5
  v.s.uid = 107
  v.s.crew[4].parents = [1, 2]
  v.s.learned.construction2 = true
  v.s.routes = [{ key: 1, id: 5, to: 7, good: 'Wood', target: 5, priority: 2 }]
  v.tick = 10200 * 11 + 50
  // A base in the open field, with a cabin in it.
  const put = (list, kind, more) => {
    for (const k of list) v.s.field.pieces[k] = { kind, tier: 1, hp: toughness(kind, 1), done: true, ...more }
  }
  put(['h2,2', 'h3,2', 'h4,2', 'h2,5', 'h4,5', 'v2,2', 'v2,3', 'v2,4', 'v5,2', 'v5,3', 'v5,4'], 'wall')
  put(['h3,5'], 'gate')
  put(['b2,3'], 'cabin', { site: PLOT })
  Object.assign(v.s.sites[PLOT], { absent: false, owned: true, sleeps: 4, local: {} })
  for (const k of ['goals', 'tale', 'guests']) delete v.s[k]
  start(v)
  const log = m.s.log.join(),
    had = keys(m.s)
  for (const k of ['roof', 'walls', 'table', 'night', 'study', 'five', 'street', 'ward', 'road'])
    assert(had.includes(k), k + ' has been reached already')
  for (const k of ['field', 'child', 'ten']) assert(had.includes(k), k + ' has been reached already')
  for (const k of ['camp', 'twenty', 'hundred', 'thirty', 'trades', 'safe']) assert(!had.includes(k), k)
  assert(!log.includes('Milestone'), 'quietly')
  assert.equal(m.s.guests, 0, 'and with no gifts')
  assert.equal(m.s.sites[5].local.PlantBeds || 0, 0)
  assert.equal(G.since(m.s, 'five'), 'Before anybody kept count')
  assert.equal(m.s.tale.born, 1)
  assert.equal(m.s.tale.joined, 6)
  assert(m.s.tale.built > 12)
  took()
  run(400)
  assert(!took().some((k) => had.includes(k)), 'and never again')
  // Two hundred people to begin with are no achievement.
  msg({
    start: true,
    active: true,
    level: 'Easy',
    buildings,
    trees,
    spots,
    settings: { ...defaults(), start: { people: 200 } },
  })
  run(60)
  assert.deepEqual(took(), [])
  assert(m.s.goals.twenty < 0 && m.s.goals.hundred < 0)
  console.log('Older games keep what they had reached, quietly:', had.length)
}

// ------------------------------------------------------------- exact reloads
{
  const v = fixture()
  site(v, 5, 3, 1, { Wood: 60, Stone: 40, Food: 30, Water: 30 })
  site(v, 7, 9, 1, { Wood: 60, Stone: 40 })
  v.s.sites[5].beds = 4
  v.s.tale.made = { Food: 40, Water: 40 }
  v.tick = 9600
  start(v)
  for (const id of [5, 7]) order(id, 'recipe' + (id === 5 ? 0 : 2), { repeat: true })
  order(9, 'scavenge')
  let compared = 0
  for (let n = 0; n < 6; n++) {
    const saved = read()
    advance(230)
    const live = structuredClone(m.s)
    start(saved)
    advance(230)
    assert.deepEqual(m.s, live)
    compared++
  }
  assert(m.s.goals.night > 0 && m.s.goals.table > 0)
  assert(compared === 6 && m.s.tale.joined >= 1)
  console.log('A reloaded game reaches the same milestones on the same tick:', keys(m.s).join(', '))
}
// --------------------------------------------------------- numbers on the map
{
  const T = await import('../three.mjs'),
    { movingMarks } = await import('../marks.mjs'),
    root = new T.Group()
  let clock = 1000
  performance.now = () => clock
  const marks = movingMarks({ root, buildings, spots }),
    mesh = root.getObjectByName('Coming in'),
    crowdOf = (n) => ({
      ...structuredClone(m.s),
      hp: Array(n).fill(100),
      crew: Array.from({ length: n }, () => m.s.crew[0]),
      care: Array(n).fill(null),
      jobs: Array(n).fill(null),
    }),
    pass = (ms) => {
      clock += ms
      marks.draw(clock, true)
      return marks.rising(clock)
    },
    [a, b] = [buildings[5], buildings[20]]
  marks.update(crowdOf(8), 100)
  pass(20)
  assert(!mesh.visible, 'nothing to draw while nothing comes in')
  marks.gain(a.x, a.y, 'Wood', 6)
  marks.gain(a.x + 1, a.y, 'Wood', 2)
  marks.gain(a.x, a.y, 'Stone', 3)
  marks.gain(b.x, b.y, 'Food', -2)
  assert.deepEqual(
    pass(20).map((p) => p.text),
    ['+8', '−2'],
    'gathered into one, and one at a time from each place',
  )
  assert(mesh.visible)
  marks.gain(a.x, a.y, 'Wood', 4)
  const later = pass(500)
  assert.deepEqual(
    later.map((p) => p.icon + p.text),
    ['wood+12', 'food−2', 'stone+3'],
  )
  const [now] = later,
    [then] = pass(500)
  assert(then.y < now.y, 'they rise')
  pass(3000)
  assert(!mesh.visible && !marks.rising(clock).length, 'and are gone')
  // However much happens, only a few show, and what waits too long is dropped.
  for (let k = 0; k < 40; k++) marks.gain(buildings[k].x, buildings[k].y, 'Wood', 1)
  assert.equal(pass(20).length, 6)
  let most = 0,
    total = new Set()
  for (let k = 0; k < 400; k++) {
    const list = pass(33)
    most = Math.max(most, list.length)
    for (const p of list) total.add(p.x)
  }
  assert(most <= 6 && total.size <= 16, most + ' ' + total.size)
  // Quiet from far away, and with a whole town about.
  root.scale.setScalar(0.42)
  marks.gain(a.x, a.y, 'Wood', 6)
  root.scale.setScalar(2.6)
  assert.equal(pass(20).length, 0)
  marks.update(crowdOf(200), 100)
  marks.gain(a.x, a.y, 'Wood', 6)
  assert.equal(pass(20).length, 0)
  marks.update(crowdOf(40), 100)
  marks.gain(a.x, a.y, 'People', 1)
  assert.equal(pass(20)[0].icon, 'people', 'a small crowd up close is fine')
  console.log('Numbers float up a few at a time, in one draw, and keep quiet in a crowd')
}
process.exit(0)
