// How everybody is seen to move: the same after a reload, never through anything,
// never in jumps, and never in each other. And zombies that look for people where
// they last saw or heard them, and come at a fence all along it.
import assert from 'node:assert/strict'
import * as H from './harness.mjs'
import { terrain } from '../navigation.mjs'
import { yardAt, beside, along, within, crossing } from '../yards.mjs'
import { VillageSim } from '../sim.mjs'
const { start, advance, fixture, read, site, msg, buildings: B, trees } = H
Date.now = () => 13821
const T = terrain(B, trees)
const frame = () => ({ people: [...H.m.frame.people], zombies: [...H.m.frame.zombies] })
const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a))
// Only so many zombies, where they are wanted.
function only(v, list) {
  const n = v.s.hp.length,
    one = v.agents[n]
  v.agents.length = n
  v.data.length = n * 9
  v.s.nextSpawn = 1e9
  v.s.settings.weather = false
  for (const [x, y, more] of list) {
    v.agents.push({
      ...structuredClone(one),
      dead: false,
      busy: false,
      safe: false,
      free: true,
      mode: 2,
      ...more,
    })
    v.data.push(x, y, more?.vx || 0, more?.vy || 0, 0, 0, 0, 0, 0)
  }
  if (!list.length) {
    v.agents.push({ ...structuredClone(one), dead: true, busy: true, safe: true })
    v.data.push(180, 118, 0, 0, 0, 0, 0, 0, 0)
  }
  return v
}
const bare = (v) => {
  for (const c of v.s.crew) c.kit = {}
  for (const q of v.s.sites) q.local = { ...q.local, Melee: 0 }
  return v
}
// ----------------------------------------------------------- the same picture
{
  start(fixture())
  advance(150)
  const kept = read(),
    live = frame()
  start(structuredClone(kept))
  assert.deepEqual(frame(), live, 'the first picture after a reload is the last one before it')
  const next = () => (H.step(), frame())
  const then = Array.from({ length: 40 }, next)
  start(kept)
  assert.deepEqual(Array.from({ length: 40 }, next), then)
  console.log('A reloaded game is drawn just as it was')
}
{
  // Somebody joins, which moves every zombie up one place in the list.
  const v = only(fixture(), [
    [60, 62, { facing: 0 }],
    [66, 62, { facing: 3 }],
    [72, 62, { facing: 1.5 }],
  ])
  v.agents.slice(5).forEach((a) => (a.stun = 1e9))
  site(v, 5, 11, 2, { Food: 9, Water: 9, Beds: 3 })
  v.s.visit = v.tick + 25
  v.s.sites.forEach((q) => (q.beds = 4))
  start(v)
  const n = H.m.people
  let was = frame().zombies
  for (let t = 0; t < 60 && H.m.people === n; t++) {
    was = frame().zombies
    H.step()
  }
  assert(H.m.people > n, 'somebody joined')
  for (const z of [0, 1, 2])
    assert(
      Math.abs(turn(H.m.frame.zombies[z * 4 + 2] - was[z * 4 + 2])) < 0.1,
      'zombie ' + z + ' was spun round',
    )
  console.log('Nobody is spun round when somebody joins')
}
// ---------------------------------------------------- never through, never in jumps
{
  const v = only(fixture(), [])
  for (const [id, good] of [
    [0, 'Wood'],
    [5, 'Food'],
    [9, 'Water'],
  ])
    site(v, id, -1, 1, { Food: 9, Water: 9, [good]: 90 }).manual = true
  v.s.crew.forEach((c) => (c.known = [0, 5, 9]))
  start(v)
  for (const [id, to, good] of [
    [0, 5, 'Wood'],
    [5, 9, 'Food'],
    [9, 0, 'Water'],
  ])
    msg({ command: { op: 'trade', id, to, good, target: 80, vehicle: false } })
  let was = frame().people,
    walked = 0,
    worst = 0,
    close = 0,
    out = 0
  for (let t = 0; t < 1500; t++) {
    H.step()
    const now = frame().people
    for (let i = 0; i < 5; i++) {
      const k = i * 4
      if (now[k + 3] < 0 || was[k + 3] < 0) continue
      const [x, y, u, w] = [was[k], was[k + 1], now[k], now[k + 1]],
        far = Math.hypot(u - x, w - y)
      out++
      walked += far
      worst = Math.max(worst, far)
      assert(T.within(u, w) < 0, 'drawn inside a building')
      for (const yard of H.m.s.yards)
        yard.line.forEach((a, n) => {
          const b = yard.line[(n + 1) % yard.line.length],
            at = crossing([x, y], [u, w], a, b)
          if (at < 0) return
          const p = [x + (u - x) * at, y + (w - y) * at]
          assert(
            yard.gates.some((g) => Math.hypot(g.x - p[0], g.y - p[1]) < g.wide / 2 + 0.8),
            'drawn through a fence at ' + p + ', gates ' + JSON.stringify(yard.gates),
          )
        })
      for (let j = 0; j < i; j++)
        if (now[j * 4 + 3] >= 0 && Math.hypot(now[j * 4] - u, now[j * 4 + 1] - w) < 0.4) close++
    }
    was = now
  }
  assert(walked > 300, 'they went somewhere: ' + walked)
  assert(worst < 1.2, 'a jump of ' + worst.toFixed(2) + ' m')
  assert(close < out * 0.02, close + ' of ' + out + ' in somebody else')
  console.log(
    'Seen to walk',
    walked.toFixed(0),
    'm through gates and round houses, never more than',
    worst.toFixed(2),
  )
}
{
  // Two hundred people in one place move apart, and it costs next to nothing.
  const sim = new VillageSim(5, 200)
  for (let i = 0; i < 200; i++) sim.data.set([60 + (i % 10) * 0.2, 60 + Math.floor(i / 10) * 0.2], i * 9)
  sim.follow()
  const from = performance.now()
  for (let t = 0; t < 200; t++) sim.follow()
  const ms = (performance.now() - from) / 200
  let least = Infinity
  for (let i = 0; i < 200; i++)
    for (let j = 0; j < i; j++)
      least = Math.min(
        least,
        Math.hypot(
          sim.agents[i].seen[0] - sim.agents[j].seen[0],
          sim.agents[i].seen[1] - sim.agents[j].seen[1],
        ),
      )
  assert(ms < 1.5, ms + ' ms')
  assert(
    sim.agents
      .slice(0, 200)
      .every((a, i) => Math.hypot(a.seen[0] - sim.data[i * 9], a.seen[1] - sim.data[i * 9 + 1]) < 1.6),
  )
  console.log(
    'Two hundred people are eased apart in',
    ms.toFixed(2),
    'ms a picture, the closest pair',
    least.toFixed(2),
  )
}
// ------------------------------------------------------------ zombies on the hunt
let from, to
search: for (let y = 20; y < 110; y += 3)
  for (let x = 20; x < 110; x += 3) {
    if (!T.clear(x, y, x + 20, y) || !T.sight(x, y, x + 20, y)) continue
    from = [x, y]
    to = [x + 13, y]
    break search
  }
const zombie = (z = 0) => read().data.slice((H.m.people + z) * 9, (H.m.people + z) * 9 + 2)
{
  // It goes to where it last saw them, looks about there, and gives up.
  const v = bare(only(fixture(), [[...from, { vx: 1 }]]))
  v.data.splice(0, 2, ...to)
  for (let i = 1; i < 5; i++) {
    v.s.hp[i] = 0
    Object.assign(v.agents[i], { dead: true, safe: true, busy: true })
  }
  start(v)
  H.step()
  const w = read(),
    { seek } = w.agents[5]
  assert(Math.hypot(seek[0] - to[0], seek[1] - to[1]) < 1.5)
  w.data.splice(0, 2, 170, 100)
  start(w)
  let least = Infinity,
    turned = 0
  for (let t = 0; t < 240; t++) {
    H.step()
    const [x, y] = zombie()
    least = Math.min(least, Math.hypot(x - seek[0], y - seek[1]))
    if (least < 1.2) turned = Math.max(turned, Math.abs(turn(H.m.frame.zombies[2])))
  }
  assert(least < 1.2, 'never got closer than ' + least.toFixed(1))
  H.until(() => !read().agents[5].seek && !read().agents[5].free, 900)
  console.log('A zombie searches where it last saw somebody, then goes back to the streets')
}
{
  // A noise that is not on a street corner brings it to the place itself.
  const sim = new VillageSim(5, 1)
  sim.resize(1)
  sim.agents[0].safe = sim.agents[0].busy = true
  sim.ground = { clear: T.shut, walk: T.clear, prowl: T.prowl, fence: () => null, road: () => ({ q: from }) }
  sim.sight = T.sight
  sim.data.set([...from, 0, 0], 9)
  Object.assign(sim.agents[1], { free: true })
  sim.noise(...to, 30, 200)
  for (let t = 0; t < 90; t++) sim.advance()
  assert(Math.hypot(sim.data[9] - to[0], sim.data[10] - to[1]) < 1.2)
  console.log('It comes to where the noise was')
}
{
  // Five of them see somebody behind a fence. They come up against it side by side,
  // on their own side of it, and do not queue at the gate.
  const v = bare(only(fixture(), []))
  site(v, 5).manual = true
  start(v)
  H.step()
  const y = H.m.s.yards.find((q) => q.ids.includes(5)),
    door = T.doors[5].find((p) => within(y.line, ...p)),
    n = y.line.length,
    side = y.line
      .map((a, i) => [Math.hypot(y.line[(i + 1) % n][0] - a[0], y.line[(i + 1) % n][1] - a[1]), i])
      .sort((a, b) => b[0] - a[0])
      .map(([, i]) => i)
      .find((i) => {
        const a = y.line[i],
          b = y.line[(i + 1) % n],
          at = along(y.line, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0, 7)
        return T.sight(...at, ...door) && T.shut(...at, ...along(y.line, ...at, 0, 1))
      })
  const a = y.line[side],
    b = y.line[(side + 1) % n],
    mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
    w = read()
  only(
    w,
    [0, 1, 2, 3, 4].map((k) => {
      const [x, z] = along(y.line, ...mid, (k - 2) * 0.8, 6)
      return [x, z, { hp: 1e6, baseHealth: 1e6, maxHP: 1e6, vx: door[0] - x, vy: door[1] - z }]
    }),
  )
  w.data.splice(0, 2, ...door)
  Object.assign(w.agents[0], { held: 1e9, cool: 1e9, escape: null, travel: null })
  for (let i = 1; i < 5; i++) {
    w.s.hp[i] = 0
    Object.assign(w.agents[i], { dead: true, safe: true, busy: true })
  }
  start(w)
  advance(90)
  const at = [0, 1, 2, 3, 4].map((z) => zombie(z))
  assert(at.every((p) => yardAt(H.m.s.yards, ...p) < 0))
  assert(at.filter((p) => beside(y.line, ...p).r < 2.5).length > 3, 'up against it')
  let least = Infinity
  at.forEach((p, i) =>
    at.slice(0, i).forEach((q) => (least = Math.min(least, Math.hypot(p[0] - q[0], p[1] - q[1])))),
  )
  assert(least > 0.7, 'heaped up ' + least.toFixed(2))
  assert(H.m.s.sites[5].integrity < 150, 'and beating on it')
  console.log('Zombies come at a fence side by side, the closest two', least.toFixed(1), 'm apart')
}
{
  // One that stands exactly on the line as a fence goes up is put outside it.
  const v = only(fixture(), [])
  site(v, 5).manual = true
  start(v)
  H.step()
  const { line } = H.m.s.yards.find((q) => q.ids.includes(5)),
    mid = [(line[0][0] + line[1][0]) / 2, (line[0][1] + line[1][1]) / 2],
    w = only(fixture(), [[...mid, {}]])
  site(w, 5).manual = true
  start(w)
  const p = zombie()
  assert(yardAt(H.m.s.yards, ...p) < 0 && beside(line, ...p).r > 1, 'left on the line')
  console.log('Nothing is left standing in a new fence')
}
{
  // Pushed into the edge of the river, it can still walk out.
  let wet
  for (let x = 110; x < 150 && !wet; x += 0.25)
    if (!T.clear(x, 60, x, 60) && T.clear(x - 0.6, 60, x - 0.6, 60)) wet = [x + 0.1, 60]
  start(only(fixture(), [wet.concat({ goal: 3 })]))
  advance(200)
  const p = zombie()
  assert(Math.hypot(p[0] - wet[0], p[1] - wet[1]) > 3, 'stuck at ' + p)
  console.log('A zombie at the water walks out of it')
}
{
  // Inside a fence nobody runs out of it to reach another base.
  const v = only(bare(fixture()), [])
  for (const id of [5, 9]) site(v, id, -1, 1, { Food: 50, Water: 50 }).manual = true
  v.s.habits.stay = false
  v.s.hub = 9
  start(v)
  H.step()
  const y = H.m.s.yards.findIndex((q) => q.ids.includes(5)),
    { line } = H.m.s.yards[y],
    door = T.doors[5].find((p) => within(line, ...p)),
    w = read(),
    spot = along(line, ...door, 0, 3)
  only(w, [[...spot, { vx: door[0] - spot[0], vy: door[1] - spot[1] }]])
  for (let i = 0; i < 5; i++) {
    w.data.splice(i * 9, 2, door[0] + 0.2 * i, door[1])
    w.s.crew[i].known = [5, 9]
    w.agents[i].escape = w.agents[i].travel = w.agents[i].patrol = null
  }
  start(w)
  for (let t = 0; t < 120; t++) {
    H.step()
    const { data, agents } = read()
    for (let i = 0; i < 5; i++)
      if (agents[i].mode === 1)
        assert(yardAt(H.m.s.yards, data[i * 9], data[i * 9 + 1]) === y, 'ran out of a safe yard')
  }
  console.log('Whoever is behind a fence stays behind it')
}
process.exit(0)
