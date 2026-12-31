// Zombies run only at survivors they can see. Survivors go the other way, unless
// they are armed and the odds are fair. What they learn from it is in mindset.mjs.
import assert from 'node:assert/strict'
import { distance, terrain } from '../navigation.mjs'
import { RUN, SHAMBLE } from '../sim.mjs'
import { levels } from '../economy.mjs'
import { m, start, step, advance, fixture, read, site, buildings as B, trees } from './harness.mjs'
Date.now = () => 13821
const map = terrain(B, trees)
const person = (i) => read().data.slice(9 * i, 9 * i + 2)
const zombie = () => read().data.slice(45, 47)
// One live zombie, and only the first `people` survivors.
function scene(people, at, z, facing) {
  const v = fixture()
  for (let i = 0; i < 5; i++) {
    if (i < people) v.data.splice(9 * i, 4, at[0] + i * 1.5, at[1], 0, 0)
    else {
      v.s.hp[i] = 0
      Object.assign(v.agents[i], { dead: true, safe: true, busy: true })
    }
  }
  for (let i = 6; i < 10; i++) Object.assign(v.agents[i], { dead: true, safe: true, busy: true })
  for (const c of v.s.crew) c.kit = {}
  v.s.sites[0].local.Melee = 0
  v.s.nextSpawn = 1e9
  v.data.splice(45, 5, ...z, ...facing, 0)
  Object.assign(v.agents[5], { busy: false, free: true, mode: 2, goal: -1 })
  return v
}
// Chase across open ground, then lose sight behind the chapel.
let from, to
search: for (let y = 20; y < 110; y += 3)
  for (let x = 20; x < 110; x += 3) {
    if (!map.clear(x, y, x + 20, y) || !map.sight(x, y, x + 20, y)) continue
    from = [x, y]
    to = [x + 14, y]
    break search
  }
{
  start(scene(1, to, from, [1, 0]))
  step()
  let a = read().agents[5]
  assert.equal(a.mode, 3)
  assert.equal(a.speed, RUN)
  const z = zombie()
  advance(6)
  assert(distance(zombie(), z) > 1.5, 'runs')
  assert(zombie()[0] > z[0], 'towards the survivor')
  const v = read()
  // Out of sight: run stops on the very next tick, then it shambles to a road.
  v.s.hp[0] = 100
  v.data.splice(0, 2, 170, 100)
  start(v)
  step()
  a = read().agents[5]
  assert.equal(a.mode, 2)
  assert.equal(a.speed, SHAMBLE)
  for (let t = 0; t < 900 && read().agents[5].free; t++) {
    const p = zombie()
    step()
    assert(distance(p, zombie()) < 0.45, 'no jump back to the road')
  }
  assert(!read().agents[5].free, 'returns to the streets')
  console.log('Runs in sight, across open ground, and shambles the moment sight is lost')
}
// They see further on the harder levels, and never through a wall.
for (const level in levels)
  for (const [gap, seen] of [
    [levels[level].sight - 0.5, true],
    [levels[level].sight + 0.5, false],
  ]) {
    const v = scene(1, [from[0] + gap, from[1]], from, [1, 0])
    v.s.level = level
    start(v)
    step()
    assert.equal(read().agents[5].mode === 3, seen, level + ' at ' + gap + ' m')
  }
console.log(
  'Sight reaches',
  Object.values(levels)
    .map((l) => l.sight)
    .join(', '),
  'm by level',
)
{
  // Either side of the chapel, well within range, neither knows the other is there.
  const v = scene(1, [78, 45], [78, 57], [0, -1])
  assert(!map.sight(78, 45, 78, 57))
  start(v)
  step()
  assert.notEqual(read().agents[5].mode, 3, 'no seeing through walls')
  console.log('A building in between hides them from each other')
}
{
  // Facing away, still seen, still avoided. Every house has zombies in it, so
  // there is nowhere to hide.
  const v = scene(1, to, from, [-1, 0])
  v.s.sites.forEach((q) => (q.threat = 1))
  start(v)
  const before = distance(person(0), zombie())
  advance(12)
  assert.equal(read().agents[0].mode, 1)
  assert(distance(person(0), zombie()) > before, 'goes the other way')
  console.log('Survivor turns away from a zombie that has not noticed them')
}
const id = 5,
  door = map.doors[id][0]
let post
for (let k = 0; k < 64 && !post; k++) {
  const a = (k * Math.PI) / 32,
    p = [door[0] + 13 * Math.cos(a), door[1] + 13 * Math.sin(a)]
  if (
    map.clear(...p, ...door, true) &&
    map.sight(...p, ...door) &&
    map.clear(...door, door[0] + 1.5, door[1], true)
  )
    post = p
}
assert(post)
const CLUB = { hand: ['Melee', 24] },
  GUN = { gun: ['Weapons', 80], ammo: 8 }
// People outside a building, a zombie coming at them, and what they carry.
function meeting(kits, zombies = 1) {
  const v = scene(kits.length, door, post, [door[0] - post[0], door[1] - post[1]])
  const q = site(v, id)
  q.wall = q.integrity = 0
  v.s.sites[0].manual = q.manual = true
  v.s.sites[0].local.Melee = 0
  for (let i = 0; i < 5; i++) v.s.crew[i].kit = structuredClone(kits[i] || {})
  for (let z = 1; z < zombies; z++) {
    v.data.splice(9 * (5 + z), 4, post[0] + 0.4 * z, post[1], door[0] - post[0], door[1] - post[1])
    v.agents[5 + z] = { ...structuredClone(v.agents[5]), dead: false, safe: false }
  }
  return v
}
for (const [label, kits, stands] of [
  ['two with clubs', [CLUB, CLUB], [true, true]],
  ['two with guns', [GUN, GUN], [true, true]],
  ['a club and a gun', [CLUB, GUN], [true, true]],
  ['one alone with a club', [CLUB], [true]],
  ['one with a club, one with nothing', [CLUB, {}], [true, false]],
  ['one alone with nothing', [{}], [false]],
  ['two with nothing', [{}, {}], [false, false]],
  ['two with guns and no ammo', [{ gun: ['Weapons', 80] }, { gun: ['Weapons', 80] }], [false, false]],
]) {
  start(meeting(kits))
  const before = kits.map((_, i) => person(i))
  advance(8)
  stands.forEach((stays, i) => {
    assert.equal(m.s.crew[i].intent === 'Standing ground', stays, label + ': ' + m.s.crew[i].intent)
    assert.equal(distance(person(i), before[i]) < 0.5, stays, label)
    if (!stays) assert.equal(read().agents[i].mode, 1, label)
    else {
      // And they turn to face it.
      const [x, y] = zombie().map((v, k) => v - person(i)[k])
      assert(Math.cos(m.frame.people[4 * i + 2] - Math.atan2(-y, x)) > 0.9, label + ' looks the wrong way')
    }
  })
  if (stands[0]) {
    let n = 0
    while (!m.s.kills && n++ < 200) step()
    assert(m.s.kills, label + ' win')
    // What they used is used up.
    const used = read().s.crew.slice(0, 2)
    assert(used.some(({ kit }) => kit.hand?.[1] < 24 || kit.ammo < 8))
  }
  console.log(label + ':', stands.map((stays) => (stays ? 'stands' : 'runs')).join(' and '))
}
{
  // One club is enough for one zombie, and two for three, but not for five.
  start(meeting([CLUB], 2))
  advance(8)
  assert.notEqual(m.s.crew[0].intent, 'Standing ground')
  start(meeting([CLUB, CLUB], 3))
  advance(8)
  assert.equal(m.s.crew[0].intent, 'Standing ground')
  start(meeting([CLUB, CLUB], 5))
  advance(8)
  assert.notEqual(m.s.crew[0].intent, 'Standing ground')
  console.log('Outnumbered people run, armed or not')
}
{
  // Someone who has lost sight of trouble indoors stays put until it has moved on.
  const v = scene(1, to, from, [1, 0])
  v.s.sites.forEach((q) => (q.threat = 0))
  start(v)
  const hidden = () => /^Hiding in /.test(m.s.crew[0].intent)
  for (let n = 0; n < 400 && !hidden(); n++) step()
  assert(hidden(), m.s.crew[0].intent)
  const w = read()
  assert(w.agents[0].safe && w.agents[0].escape.indoors)
  // Parked outside the door, it keeps them there. Gone, they come out.
  const near = map.doors[w.agents[0].escape.house][0]
  w.data.splice(45, 4, ...near, 0, 0)
  Object.assign(w.agents[5], { busy: true, safe: false, dead: false })
  start(w)
  advance(150)
  assert(hidden(), 'waits it out')
  const x = read()
  x.data.splice(45, 2, 186, 120)
  start(x)
  advance(40)
  assert(!hidden(), 'comes out')
  assert.equal(m.s.hp[0], 100)
  console.log('Ducks into the nearest house and comes out once it is clear')
}
