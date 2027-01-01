// Weapons people carry, fights in the street and at the walls, bites and what
// follows them, and the bell.
import { within, along } from '../yards.mjs'
import assert from 'node:assert/strict'
import { nodes, edges } from '../layout.mjs'
import { equip, wants, wear, armed, fires, carrying, hands, guns } from '../kit.mjs'
import {
  m,
  last,
  start,
  step,
  order,
  advance,
  fixture,
  read,
  site,
  until,
  msg,
  buildings as B,
} from './harness.mjs'
let seed = 13821
Date.now = () => seed

// ------------------------------------------------------------- what is carried
{
  const c = {},
    q = { local: { Melee: 1, Gear: 1, Weapons: 1, Armour: 2 }, min: {} }
  assert(!armed(c.kit))
  assert.deepEqual(equip(c, q), ['Gear', 'Armour'], 'a gun is no use without ammo')
  assert.equal(q.local.Melee, 1)
  assert.equal(q.local.Armour, 1)
  assert.equal(wants(c.kit, q), undefined)
  q.local.Ammo = 11
  assert.equal(wants(c.kit, q), 'Weapons')
  assert.deepEqual(equip(c, q), ['Weapons'])
  assert.deepEqual([c.kit.ammo, q.local.Ammo], [8, 3])
  assert(fires(c.kit))
  assert.equal(carrying(c.kit), 'gun with 8 ammo, improved weapon, armour')
  // Something better goes in their hands and the old one back on the shelf, as
  // long as there is wear left in it. What is held in reserve is left alone.
  q.local.EliteGear = 1
  q.min.EliteGear = 1
  assert.deepEqual(equip(c, q), [])
  q.min.EliteGear = 0
  assert.deepEqual(equip(c, q), ['EliteGear'])
  assert.equal(q.local.Weapons, 1)
  c.kit.hand = ['Melee', 2]
  assert.equal(wear(c.kit, 'hand'), undefined)
  assert.equal(wear(c.kit, 'hand'), 'Melee')
  assert.equal(c.kit.hand, undefined)
  for (const list of [hands, guns])
    Object.values(list).reduce((a, b) => {
      assert(b.blow >= a.blow && b.uses > a.uses, 'each is better than the last')
      return b
    })
  console.log('One each from the stores, best first, reserves kept, worn out with use')
}
const bare = (v) => v.s.crew.forEach((c) => (c.kit = {}))
// Just outside the fence round a building, away from someone.
function wallside(id, from = [B[id].x, B[id].y + 9]) {
  const { line } = m.s.yards.find((v) => v.ids.includes(id))
  return Array.from({ length: 32 }, (_, k) => (k * Math.PI) / 16)
    .map((a) => {
      let r = 0
      const at = () => [B[id].x + r * Math.cos(a), B[id].y + r * Math.sin(a)]
      while (within(line, ...at())) r += 0.1
      r += 0.5
      return at()
    })
    .sort(
      (p, q) => Math.hypot(q[0] - from[0], q[1] - from[1]) - Math.hypot(p[0] - from[0], p[1] - from[1]),
    )[0]
}
const quiet = (v) => {
  for (const a of v.agents.slice(v.s.hp.length)) Object.assign(a, { dead: true, safe: true, busy: true })
  v.s.nextSpawn = 1e9
  v.s.visit = 1e9
}
{
  // Nobody has to hand them out.
  const v = fixture()
  bare(v)
  quiet(v)
  v.s.sites[0].local.Melee = 0
  site(v, 5, -1, 1, { Melee: 3 })
  start(v)
  until(() => m.s.crew.filter((c) => armed(c.kit)).length === 3, 900)
  assert.equal(m.s.sites[5].local.Melee, 0)
  assert(
    m.s.jobs.every((j) => !j),
    'and carry on as before',
  )
  console.log('Free people collect weapons by themselves')
}
// ------------------------------------------------------------------ at the walls
function siege(kit, guard) {
  const v = fixture()
  bare(v)
  quiet(v)
  site(v, 5, -1, 1, {}).manual = true
  for (let i = 1; i < 5; i++) {
    v.s.hp[i] = 0
    Object.assign(v.agents[i], { dead: true, safe: true, busy: true })
  }
  v.s.crew[0].kit = structuredClone(kit)
  start(v)
  order(5, guard ? 'guard' : 'hide')
  until(() => m.s.jobs[0]?.arrived, 900)
  const w = read()
  w.data.splice(45, 4, ...wallside(5, w.data.slice(0, 2)), 0, 0)
  w.agents[5] = { ...w.agents[6], dead: false, safe: false, busy: false, a: 0, b: 1, progress: 0.5, goal: 1 }
  Object.assign(w.agents[5], { baseHealth: 1e6, maxHP: 1e6, hp: 1e6, free: true })
  start(w)
  // Count what it does to the wall in one go.
  let blows = 0,
    hits = 0
  for (let n = 0; n < 60; n++) {
    step()
    for (let k = 0; k < (last.events || []).length; k += 3) {
      if (last.events[k] === 'wall') blows++
      if (['blow', 'shot'].includes(last.events[k])) hits++
    }
  }
  assert(blows > 0, 'beats on the wall')
  return { each: (150 - m.s.sites[5].integrity) / blows, hits }
}
{
  const alone = siege({}),
    club = siege({ hand: ['Melee', 99] }),
    guard = siege({ gun: ['Weapons', 99], ammo: 99 }, true)
  assert.equal(alone.hits, 0)
  assert(club.hits > 0, 'whoever is inside hits back')
  assert(guard.hits > club.hits, 'a guard is quicker')
  assert(Math.abs(alone.each - 1.5) < 1e-6)
  assert(Math.abs(guard.each - 0.75) < 1e-6, 'and halves the damage')
  console.log('Walls are beaten on, and defended from inside', club.hits, guard.hits)
}
// ------------------------------------------------------------ rooms with zombies
function clearing(kit) {
  let hurt = 0,
    time = 0
  for (let k = 0; k < 24; k++) {
    seed = 13821 + k * 7919
    const v = fixture()
    bare(v)
    quiet(v)
    v.s.sites[3].threat = 4
    v.s.crew.forEach((c) => (c.kit = structuredClone(kit)))
    start(v)
    order(3, 'clear')
    until(() => m.s.jobs.some((j) => j?.op === 'clear' && j.arrived), 900)
    const from = m.tick
    until(() => m.s.hp.some((hp) => hp < 100) || !m.s.sites[3].threat, 900)
    if (m.s.hp.some((hp) => hp < 100)) hurt++
    else time = Math.max(time, m.tick - from)
  }
  seed = 13821
  return { hurt, time }
}
{
  const none = clearing({}),
    club = clearing({ hand: ['Melee', 99] }),
    gun = clearing({ gun: ['Weapons', 99], ammo: 99 })
  assert(none.hurt > club.hurt && club.hurt > gun.hurt, [none, club, gun].map((r) => r.hurt).join())
  assert(!none.time || none.time > club.time, 'and slower')
  console.log('Clearing rooms, times hurt out of 24:', none.hurt, club.hurt, gun.hurt)
}
// ----------------------------------------------------------------------- bites
{
  // An infection does harm until it is treated, and the dead get up again.
  const v = fixture()
  bare(v)
  quiet(v)
  v.s.care[0] = { infected: true, since: 0 }
  v.s.hp[0] = 100
  v.s.crew[0].known = []
  start(v)
  advance(200)
  assert.equal(m.s.hp[0], 100, 'not at once')
  advance(400)
  assert(m.s.hp[0] <= 91 && m.s.hp[0] >= 88, String(m.s.hp[0]))
  const w = read()
  w.s.hp[0] = 1
  start(w)
  until(() => !m.s.hp[0], 60)
  assert(m.s.log.some((l) => /died of an infection/.test(l)))
  const rising = () =>
    read()
      .agents.slice(5)
      .findIndex((a) => !a.dead)
  const z = rising()
  assert(z >= 0)
  const at = read().data.slice((5 + z) * 9, (5 + z) * 9 + 2)
  const body = read().data.slice(0, 2)
  assert(Math.hypot(at[0] - body[0], at[1] - body[1]) < 1, 'where they fell')
  assert.equal(m.frame.zombies[z * 4 + 3], 6, 'still down')
  advance(110)
  assert(m.frame.zombies[z * 4 + 3] < 6, 'and then up')
  console.log('Untreated infections drain health, and those who die rise')
}
{
  // Medicine matters, and a clinic matters more.
  const cure = (sector, goods) => {
    const v = fixture()
    bare(v)
    quiet(v)
    for (const q of v.s.sites) q.local.Medicine = 0
    site(v, 5, sector, 1, goods).manual = true
    v.s.sites[0].manual = true
    v.s.crew[0].known = [5]
    v.s.care[0] = { infected: true }
    start(v)
    until(() => m.s.care[0].arrived, 900)
    const from = m.tick
    until(() => !m.s.care[0], 1500)
    return m.tick - from
  }
  const times = [
    cure(-1, {}),
    cure(-1, { Medicine: 1 }),
    cure(2, { Medicine: 1 }),
    cure(2, { Suppressants: 1 }),
  ]
  times.reduce((a, b) => (assert(b < a, times.join()), b))
  assert(times[0] > 2.5 * times[1])
  console.log(
    'Seconds to recover: bare base, with medicine, clinic, best treatment:',
    times.map((t) => t / 10).join(),
  )
}
{
  // Held by one, freed by a friend.
  const v = fixture()
  bare(v)
  quiet(v)
  v.s.sites[0].local.Melee = 0
  v.s.crew[1].kit = { hand: ['Melee', 24] }
  v.data.splice(0, 2, 60, 62)
  v.data.splice(9, 2, 61.5, 62)
  v.data.splice(45, 4, 60.8, 62.6, 0, 0)
  v.agents[5] = {
    ...v.agents[6],
    dead: false,
    safe: false,
    busy: false,
    free: true,
    a: 11,
    b: 26,
    progress: 0.4,
    goal: 26,
  }
  for (let i = 0; i < 2; i++) v.agents[i].cool = 0
  // The friend has only just swung, and cannot help yet.
  v.agents[1].ready = 1e9
  start(v)
  until(() => m.s.hp[0] < 100, 10)
  assert.equal(m.s.hp[0], 85)
  const held = read()
  assert(held.agents[0].held > held.tick + 5)
  assert.equal(held.agents[5].grip, 0)
  held.agents[1].ready = 0
  held.data.splice(9, 2, held.data[45] + 0.6, held.data[46])
  start(held)
  step()
  const freed = read()
  assert(freed.agents[5].wounded && !freed.agents[5].dead, 'hit, not killed')
  assert(!(freed.agents[0].held > freed.tick), 'let go')
  console.log('A blow from a friend breaks the grip')
}
// Zombies where they are wanted, and the first two people with nothing in their hands.
function grapple(people, zombies, kits = []) {
  const v = fixture()
  bare(v)
  quiet(v)
  v.s.sites[0].local.Melee = 0
  v.s.settings.weather = false
  people.forEach((p, i) => {
    v.data.splice(i * 9, 2, ...p)
    v.s.crew[i].kit = structuredClone(kits[i] || {})
  })
  for (let i = people.length; i < 5; i++) {
    v.s.hp[i] = 0
    Object.assign(v.agents[i], { dead: true, safe: true, busy: true })
  }
  zombies.forEach((p, z) => {
    v.data.splice(45 + z * 9, 4, ...p, 0, 0)
    Object.assign(v.agents[5 + z], { dead: false, safe: false, busy: false, free: true, riseUntil: 0 })
  })
  return v
}
const holding = (z) => Math.round(m.frame.zombies[z * 4 + 2] / (2 * Math.PI)) === 2
{
  // One that has lost its grip is not drawn with its arms round somebody for ever.
  const v = grapple([[60, 62]], [[60.8, 62.6]])
  v.agents[0].cool = 0
  start(v)
  until(() => m.s.hp[0] < 100, 10)
  assert(holding(0))
  const w = read()
  w.data.splice(0, 2, 170, 100)
  start(w)
  advance(30)
  assert.equal(read().agents[5].grip, -1)
  assert(!holding(0), 'still holding on to nobody')
  console.log('A grip ends when they get away')
}
{
  // Knocking back one that bit them long ago does not free them from another.
  const v = grapple(
    [
      [60, 62],
      [66, 62],
    ],
    [
      [60.8, 62.4],
      [67.2, 62.4],
    ],
    [{}, { hand: ['Melee', 24] }],
  )
  v.agents[0].cool = 0
  v.agents[1].ready = 1e9
  Object.assign(v.agents[6], { grip: 0, bite: v.tick - 90 })
  start(v)
  until(() => read().agents[0].held > m.tick, 10)
  const w = read()
  w.agents[1].ready = 0
  start(w)
  step()
  const now = read()
  assert(now.agents[6].wounded, 'the other one was hit')
  assert(now.agents[0].held > now.tick, 'and the first still has hold of them')
  // Two at once: one blow frees them from one of the two.
  const two = read()
  Object.assign(two.agents[5], { grip: 0, bite: two.tick + 22 })
  Object.assign(two.agents[6], { grip: 0, bite: two.tick + 20, hp: 100, stun: 0 })
  two.agents[1].ready = 0
  two.agents[0].held = two.tick + 10
  start(two)
  step()
  assert(read().agents[0].held > m.tick, 'one of the two still holds on')
  console.log('Only the one that lets go lets go')
}
{
  // With somebody at its elbow it leaves the fence alone.
  const v = grapple([[60, 62]], [[170, 100]])
  site(v, 5).manual = true
  start(v)
  step()
  const { line } = m.s.yards.find((y) => y.ids.includes(5)),
    mid = [(line[0][0] + line[1][0]) / 2, (line[0][1] + line[1][1]) / 2],
    w = read()
  w.data.splice(0, 2, ...along(line, ...mid, 0, 2.3))
  Object.assign(w.agents[0], { cool: 0, held: 1e9, yard: -1 })
  w.data.splice(45, 4, ...along(line, ...mid, 0, 0.9), 1, 0)
  w.agents[5].last_ = null
  start(w)
  let wall = 0
  for (let t = 0; t < 6; t++) {
    step()
    wall += (last.events || []).filter((e) => e === 'wall').length
  }
  assert.equal(wall, 0, 'beat on the fence first')
  assert(m.s.hp[0] < 100)
  console.log('Somebody within reach comes before the fence')
}
{
  // An empty gun is still a club at arm's length.
  const v = fixture()
  bare(v)
  quiet(v)
  v.s.sites[0].local.Melee = 0
  v.s.crew[0].kit = { gun: ['Weapons', 80], ammo: 0 }
  for (let i = 1; i < 5; i++) {
    v.s.hp[i] = 0
    Object.assign(v.agents[i], { dead: true, safe: true, busy: true })
  }
  v.data.splice(0, 2, 60, 62)
  v.data.splice(45, 4, 61.6, 62, 0, 0)
  Object.assign(v.agents[5], {
    dead: false,
    safe: false,
    busy: false,
    free: true,
    a: 11,
    b: 26,
    progress: 0.4,
  })
  start(v)
  step()
  const { hp, maxHP } = read().agents[5]
  assert.equal(maxHP - hp, guns.Weapons.blow)
  assert.equal(m.s.crew[0].kit.gun[1], 79, 'and it wears')
  console.log('An empty gun makes a club')
}
// ------------------------------------------------------- bells, builders, sleep
{
  const v = fixture()
  start(v)
  msg({ bell: true })
  assert.equal(m.bell, 180)
  advance(200)
  msg({ bell: true })
  assert.equal(m.bell, 0, 'still getting their breath back')
  assert(m.rest > 500 && m.rest < 600, String(m.rest))
  start(read())
  assert(m.rest > 500, 'remembered in a save')
  advance(m.rest)
  msg({ bell: true })
  assert.equal(m.bell, 180)
  console.log('The bell needs a minute between rings')
}
{
  // Whoever is at the gate takes over from a builder who has been chased off.
  const v = fixture()
  bare(v)
  quiet(v)
  const q = site(v, 5, -1, 1, { Wood: 8, Stone: 3 })
  q.wall = q.integrity = 0
  q.manual = v.s.sites[0].manual = true
  v.s.sites[0].local.Melee = 0
  start(v)
  order(5, 'wall')
  until(() => m.s.jobs.some((j) => j?.op === 'wall' && j.done > 20), 900)
  const w = read(),
    i = w.s.jobs.findIndex((j) => j?.op === 'wall'),
    k = i ? 0 : 1,
    gate = w.data.slice(i * 9, i * 9 + 2),
    done = w.s.jobs[i].done
  Object.assign(w.s.jobs[i], { arrived: false, evacuated: true, route: [gate] })
  w.data.splice(i * 9, 2, 170, 100)
  w.s.jobs[i].pos = [170, 100]
  w.data.splice(k * 9, 2, gate[0] + 2, gate[1])
  start(w)
  advance(12)
  assert.equal(m.s.jobs[k]?.op, 'wall')
  assert(m.s.jobs[k].done >= done, 'nothing is lost')
  assert(!m.s.jobs[i])
  until(() => m.s.sites[5].wall, 200)
  console.log('A free person at the gate takes over from a builder who was driven off')
}
{
  const v = fixture()
  bare(v)
  quiet(v)
  v.tick = 6100
  const q = site(v, 5)
  q.integrity = 1
  start(v)
  order(0, 'sleep')
  assert(m.s.sleeping)
  const w = read()
  w.data.splice(45, 4, ...wallside(5), 0, 0)
  w.agents[5] = {
    ...w.agents[6],
    dead: false,
    safe: false,
    busy: false,
    free: true,
    a: 0,
    b: 1,
    progress: 0.5,
    goal: 1,
  }
  start(w)
  until(() => !m.s.sleeping, 40)
  assert.equal(m.s.sites[5].integrity, 0)
  assert(m.tick < 10000, 'long before dawn')
  assert(m.s.log.some((l) => /^Woken/.test(l)))
  console.log('Trouble in the night wakes everyone')
}
{
  // After dark more than half of those close enough to hear of your bases head for
  // the streets beside them, from the first moment a save is opened. The rest of
  // the map is too far off to come.
  const drawn = (tick, far = false) => {
    start(undefined, 'Hard')
    const v = read()
    v.tick = tick
    for (const id of [0, 5, 7]) site(v, id)
    const corner = (b) =>
      nodes.reduce((k, q, i) => {
        const r = (p) => Math.hypot(p[0] - b.x, p[1] - b.y)
        return r(q) < r(nodes[k]) ? i : k
      }, 0)
    const beside = [...new Set([0, 5, 7].map((id) => corner(B[id])))],
      people = v.s.hp.length
    // Spread them over the whole map.
    for (const [z, a] of v.agents.slice(people).entries()) {
      Object.assign(a, { a: edges[(z * 7) % edges.length][0], b: edges[(z * 7) % edges.length][1], goal: -1 })
      const k = (people + z) * 9
      v.data[k] = nodes[a.a][0]
      v.data[k + 1] = nodes[a.a][1]
    }
    start(v, 'Hard')
    step()
    const some = read().agents.filter((a, i) => {
      if (i < people || a.goal < 0) return false
      const r = beside.map((k) => Math.hypot(nodes[a.a][0] - nodes[k][0], nodes[a.a][1] - nodes[k][1]))
      return far ? Math.min(...r) > 125 : Math.max(...r) < 95
    })
    assert(some.length > 5, some.length + ' to go by')
    return some.filter((a) => beside.includes(a.goal)).length / some.length
  }
  const day = drawn(1200),
    night = drawn(7201)
  assert(day < 0.4 && night > 0.25 && night < 0.9 && night > 1.5 * day, [day, night].join())
  assert(drawn(7201, true) < 0.2, 'and nobody comes from the other end of the country')
  console.log('Share of zombies heading for a base by day and by night:', day, night)
}
{
  // Loading a save carries on exactly as if nothing had happened.
  start(undefined, 'Hard')
  const v = read()
  v.tick = 6900
  for (const id of [0, 5, 7]) site(v, id, id ? 3 : 0, 1, { Food: 20, Water: 20, Wood: 20, Melee: 2 })
  start(v, 'Hard')
  advance(201)
  const kept = read()
  const later = () => {
    advance(400)
    const { data, agents, s } = read()
    return JSON.stringify([data, agents, s])
  }
  const first = later()
  start(kept, 'Hard')
  assert.equal(later(), first)
  console.log('A reload changes nothing')
}
process.exit(0)
