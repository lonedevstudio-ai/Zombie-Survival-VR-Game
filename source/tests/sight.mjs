// Zombies run only at survivors they can see. Survivors go the other way,
// unless two or more of them are armed and together.
import assert from 'node:assert/strict'
import { distance, terrain } from '../navigation.mjs'
import { RUN, SHAMBLE } from '../sim.mjs'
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
  v.s.nextSpawn = 1e9
  v.data.splice(45, 5, ...z, ...facing, 0)
  Object.assign(v.agents[5], { busy: false, free: true, mode: 2, goal: -1 })
  return v
}
// Chase across open ground, then lose sight behind the chapel.
let from, to
search: for (let y = 20; y < 110; y += 3)
  for (let x = 20; x < 110; x += 3) {
    if (!map.clear(x, y, x + 16, y) || !map.sight(x, y, x + 16, y)) continue
    from = [x, y]
    to = [x + 16, y]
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
{
  // Facing away, still seen, still avoided.
  const v = scene(1, to, from, [-1, 0])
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
for (const [people, gear, stands] of [
  [2, { Melee: 1 }, true],
  [2, { Weapons: 1, Ammo: 9 }, true],
  [1, { Melee: 1 }, false],
  [2, {}, false],
  [2, { Weapons: 1 }, false],
]) {
  const v = scene(people, door, post, [door[0] - post[0], door[1] - post[1]])
  const q = site(v, id, -1, 1, { ...gear })
  q.wall = q.integrity = 0
  v.s.sites[0].manual = q.manual = true
  start(v)
  const p = person(0)
  advance(8)
  const label = people + ' with ' + JSON.stringify(gear)
  assert.equal(m.s.crew[0].intent === 'Standing ground', stands, label + ' ' + m.s.crew[0].intent)
  assert.equal(read().agents[0].mode, stands ? 0 : 1, label)
  assert.equal(distance(person(0), p) < 0.5, stands, label)
  if (stands) {
    let n = 0
    while (!read().agents[5].wounded && n++ < 100) step()
    assert(read().agents[5].wounded, 'fights back')
    assert.equal(m.s.hp[0], 100)
  }
  console.log(label, stands ? 'stand and fight' : 'run')
}
