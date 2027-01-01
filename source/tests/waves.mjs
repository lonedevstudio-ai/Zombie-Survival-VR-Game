import assert from 'node:assert/strict'
import { buildBoard } from '../board.mjs'
import { RUN } from '../sim.mjs'
import { levels, populationLimit, refill } from '../economy.mjs'
import { ZOMBIES } from '../layout.mjs'
global.document = { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => {} }) }) }
const buildings = buildBoard().buildings
let m, step
global.self = global
global.setInterval = (fn) => (step = fn)
global.postMessage = (v) => (m = { ...m, save: undefined, ...v })
await import('../worker.mjs')
function start(level, save) {
  onmessage({ data: { start: true, active: true, level, save, buildings } })
}
const save = () => {
  onmessage({ data: { save: true } })
  return JSON.parse(m.save)
}
// Counts reach the page within half a second, or at once when asked.
const msgSave = () => onmessage({ data: { save: true } })
// Empty hands, and nothing to pick up, so nobody kills anything.
const disarm = (v) => {
  for (const c of v.s.crew) c.kit = {}
  v.s.sites[0].local.Melee = 0
}
const NIGHT = 6000,
  DAY = 10200
for (const [level, { people, zombies, growth, dusk: fills }] of Object.entries(levels)) {
  const mult = level === 'Hard' ? 1.25 : 1
  for (const t of [0, NIGHT - 1, DAY - 1]) {
    start(level)
    const v = save()
    v.tick = t
    // Somebody with empty hands, and a zombie standing right in front of them.
    v.s.crew[0].kit = {}
    v.agents[people] = { ...v.agents[0], mode: 2 }
    v.data[9 * people] = v.data[0]
    v.data[9 * people + 1] = v.data[1]
    start(level, v)
    step()
    const night = t === NIGHT - 1,
      dawn = t === DAY - 1 ? 1.05 : 1
    assert.equal(m.s.hp[0], Math.round((100 - (night ? 30 : 15) * mult * dawn) * 100) / 100)
    let cur = save()
    assert(Math.abs(cur.agents[people].speed - RUN * levels[level].speed * (dawn > 1 ? 1.03 : 1)) < 1e-6)
    // It has hold of them, then lets go.
    assert.equal(m.s.crew[0].intent, 'Grabbed by a zombie')
    assert(cur.agents[0].held > cur.tick)
  }
  start(level)
  const v = save()
  v.tick = DAY - 2
  disarm(v)
  start(level, v)
  step()
  assert.equal(m.s.limit, zombies)
  step()
  assert.equal(m.s.alive, zombies + 1)
  assert.equal(m.s.limit, zombies + growth)
  assert.equal(m.frame.zombies[zombies * 4 + 3], 6)
  for (let i = 0; i < 15; i++) step()
  const reload = save()
  start(level, reload)
  assert.equal(m.frame.zombies[zombies * 4 + 3], 6.5)
  // By day they come back one at a time.
  const wait = refill(level, false, zombies + growth)
  for (let i = 0; i < wait - 17; i++) step()
  assert.equal(m.s.alive, zombies + 1)
  for (let i = 0; i < 3; i++) step()
  assert(m.frame.zombies[zombies * 4 + 3] < 6)
  msgSave()
  assert.equal(m.s.alive, zombies + 2)
  for (let d = 0; d < 80; d++)
    assert.equal(populationLimit(level, d * DAY), Math.min(ZOMBIES, zombies + growth * d))
  // After dark the streets are full again within a few minutes, however many fell.
  const dusk = save()
  dusk.tick = NIGHT
  for (let z = 0; z < dusk.agents.length - people; z++)
    if (z % 5) Object.assign(dusk.agents[people + z], { dead: true, busy: true, safe: true, riseUntil: 0 })
  dusk.s.nextSpawn = NIGHT + 5000
  disarm(dusk)
  start(level, dusk)
  const few = m.s.alive
  assert(few < zombies / 2 + 2)
  for (let n = 0; n < fills; n++) step()
  msgSave()
  assert(m.s.alive >= zombies, level + ' ' + few + ' to ' + m.s.alive)
  console.log(level, 'bites, grip, dawn, daytime trickle, nightfall refill, mid-rise save OK')
}
start('Hard')
const v = save()
v.tick = DAY * 80
// Nobody about, because even empty hands fight back when they are cornered.
v.s.hp.fill(0)
for (const a of v.agents.slice(0, v.s.hp.length)) Object.assign(a, { dead: true, safe: true, busy: true })
start('Hard', v)
for (let n = 0; n < 10100; n++) step()
assert.equal(m.s.alive, ZOMBIES)
assert.equal(m.count, ZOMBIES)
assert(m.frame.zombies.every(Number.isFinite))
const max = save()
max.agents[12].dead = max.agents[12].busy = max.agents[12].safe = true
start('Hard', max)
assert.equal(m.s.alive, ZOMBIES - 1)
for (let n = 0; n < 60; n++) step()
msgSave()
assert.equal(m.s.alive, ZOMBIES)
assert.equal(m.count, ZOMBIES)
console.log('300 cap and refill passed')
