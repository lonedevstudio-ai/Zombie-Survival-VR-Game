// Groups, going indoors, noise, quiet weapons, hunger, thirst and hidden bites.
import { GROUPS } from '../town.mjs'
import assert from 'node:assert/strict'
import { m, start, order, advance, fixture, read, site, until, last, buildings as B } from './harness.mjs'
import { MEAL, fed } from '../economy.mjs'
import { VillageSim } from '../sim.mjs'

const FAR = [180, 118]
// Zombies out of the way, everybody together beside a building of theirs.
function calm(v, id = 5, beside = 12) {
  v.agents.length = v.s.hp.length + 1
  v.data.length = v.agents.length * 9
  const z = v.s.hp.length
  v.data.splice(z * 9, 2, ...FAR)
  v.agents[z].dead = true
  v.s.nextSpawn = 1e9
  v.s.hp.forEach((_, i) => {
    v.data.splice(i * 9, 2, B[id].x + beside + i * 0.4, B[id].y + beside)
    v.s.crew[i].known = [id]
  })
  return v
}
const at = (v, i) => [v.data[i * 9], v.data[i * 9 + 1]]
const apart = (v, i, k) => Math.hypot(at(v, i)[0] - at(v, k)[0], at(v, i)[1] - at(v, k)[1])

// ------------------------------------------------------------------- groups
{
  const v = calm(fixture())
  site(v, 5, 0, 1, { Food: 40, Water: 40 })
  v.data.splice(2 * 9, 2, B[5].x + 40, B[5].y + 12)
  start(v)
  for (const who of [0, 1, 2]) order(-1, 'group', { who, key: 1 })
  assert.deepEqual(m.s.groups, [{ key: 1, members: [0, 1, 2] }])
  advance(400)
  let far = 0
  for (let n = 0; n < 20; n++) {
    advance(20)
    const w = read()
    far = Math.max(far, apart(w, 0, 1), apart(w, 0, 2))
  }
  assert(far < 14, 'a group keeps together, but got ' + far.toFixed(1) + ' m apart')
  order(-1, 'group', { who: 1, key: 2 })
  assert.deepEqual(
    m.s.groups.map((g) => g.members),
    [[0, 2], [1]],
    'nobody is in two groups',
  )
  order(-1, 'group', { who: 1, key: null })
  assert.deepEqual(m.s.groups[1], { key: 2, members: [] }, 'an empty group waits for people')
  // Plus and minus.
  order(-1, 'groups', { n: 4 })
  assert.deepEqual(
    m.s.groups.map((g) => g.key),
    [1, 2, 3, 4],
  )
  order(-1, 'group', { who: 1, key: 4 })
  order(-1, 'groups', { n: 2 })
  assert.deepEqual(
    m.s.groups.map((g) => g.key),
    [1, 4],
    'empty ones go first',
  )
  order(-1, 'disband', { key: 1 })
  assert.deepEqual(m.s.groups, [{ key: 4, members: [1] }])
  order(-1, 'groups', { n: 99 })
  assert.equal(m.s.groups.length, GROUPS)
  order(-1, 'groups', { n: 0 })
  assert.deepEqual(m.s.groups, [])
  advance(50)
  console.log('Groups keep together, and nobody is in two')
}
// Sent to scavenge, they work through everything close by and bring it home.
for (const grouped of [false, true]) {
  const v = calm(fixture())
  site(v, 5, 0, 1, { Food: 60, Water: 60 })
  v.s.sites.forEach((q) => (q.threat = 0))
  v.s.sites[6].threat = 2
  start(v)
  const crew = grouped ? [0, 1, 2] : [0]
  if (grouped) for (const who of crew) order(-1, 'group', { who, key: 1 })
  order(-1, 'tell', { crew, what: 'scavenge' })
  assert(crew.every((i) => m.s.crew[i].forage))
  assert.equal(
    m.s.jobs.filter((j) => j?.op === 'scavenge').length,
    1,
    'one building at a time, together or alone',
  )
  until(() => m.s.sites.filter((q) => q.stripped).length >= 2, 6000)
  start(read())
  assert(m.s.crew[0].forage, 'kept in a save')
  assert(!m.s.sites[6].looted, 'not where there are zombies')
  until(() => Object.keys(m.s.sites[5].local).some((k) => !['Food', 'Water'].includes(k)), 9000)
  order(-1, 'tell', { crew, what: 'free' })
  assert(crew.every((i) => !m.s.crew[i].forage))
  console.log(grouped ? 'A group scavenges together' : 'One person scavenges by themselves')
}
{
  // Nothing left close by: they say so, and are free again.
  const v = calm(fixture())
  site(v, 5, 0, 1, { Food: 60, Water: 60 })
  v.s.sites.forEach((q, id) => id !== 9 && Object.assign(q, { looted: true, stripped: true, threat: 0 }))
  Object.assign(v.s.sites[9], { owned: false, looted: true, stripped: false, threat: 0 })
  start(v)
  order(-1, 'tell', { crew: [1], what: 'scavenge' })
  until(() => m.s.sites[9].stripped && !m.s.crew[1].forage, 6000)
  order(-1, 'tell', { crew: [1], what: 'scavenge' })
  assert(!m.s.crew[1].forage)
}
// Working together is quicker, and helpers go inside too.
function search(grouped) {
  const v = calm(fixture(), 9)
  v.s.sites[9].threat = 0
  v.s.sites[9].owned = false
  start(v)
  if (grouped) for (const who of v.s.hp.keys()) order(-1, 'group', { who, key: 1 })
  order(9, 'scavenge')
  until(() => m.s.jobs.some((j) => j?.id === 9 && j.arrived))
  // A long job, so that everyone has time to get there.
  const w = read()
  w.s.jobs.find((j) => j?.id === 9).total = 300
  start(w)
  let n = 0,
    inside = 0
  while (!m.s.sites[9].looted && n < 3000) {
    advance(1)
    n++
    inside = Math.max(inside, m.s.inside[9])
  }
  return { n, inside }
}
{
  const alone = search(false),
    group = search(true)
  assert(group.n < alone.n * 0.8, group.n + ' against ' + alone.n)
  assert(alone.inside >= 1 && group.inside > alone.inside, JSON.stringify([alone, group]))
  console.log('A group searches in', group.n, 'ticks,', group.inside, 'inside. One alone takes', alone.n)
}
// Whoever is inside is off the map, and comes back on leaving.
{
  const v = calm(fixture(), 9)
  v.s.sites[9].threat = 0
  start(v)
  order(9, 'scavenge')
  until(() => m.s.jobs.some((j) => j?.id === 9 && j.arrived))
  advance(6)
  const who = m.s.jobs.findIndex((j) => j?.id === 9)
  assert(m.frame.people[who * 4 + 3] < -1, 'off the map, but not dead')
  assert(m.s.inside[9] >= 1)
  until(() => m.s.sites[9].looted)
  until(() => m.frame.people[who * 4 + 3] >= 0, 400)
  console.log('Indoors they leave the map, and the building counts them')
}
// ------------------------------------------------------------------- noise
{
  const sim = new VillageSim(5, 1)
  sim.resize(3)
  sim.agents[0].safe = sim.agents[0].busy = true
  sim.data.set([90, 60], 0)
  for (const [z, x] of [
    [1, 110],
    [2, 170],
  ]) {
    sim.data.set([x, 60], z * 9)
  }
  sim.noise(90, 60, 35, 90)
  sim.plan()
  assert.equal(sim.agents[1].mode, 4, 'one within earshot comes to look')
  assert.notEqual(sim.agents[2].mode, 4, 'one out of earshot does not')
  console.log('Noise brings those within earshot')
}
// With a blade as well as a gun: quiet when others are about, loud when hurt.
function duel({ hp = 100, others = 0, hand = ['Gear', 50] }) {
  const v = calm(fixture(), 5)
  const n = v.s.hp.length,
    p = [B[5].x + 12, B[5].y + 12]
  v.s.hp = v.s.hp.map((_, i) => (i ? 0 : hp))
  v.agents.forEach((a, i) => i && i < n && Object.assign(a, { dead: true, safe: true, busy: true }))
  v.s.crew[0].kit = { gun: ['Weapons', 80], ammo: 8, hand }
  v.s.mind = { ...v.s.mind, alone: 1, together: 1 }
  const z = { ...structuredClone(v.agents[n]), dead: false, safe: false, busy: false, free: true, hp: 100 }
  v.agents.length = n
  v.data.length = n * 9
  const put = (x, y) => (v.agents.push(structuredClone(z)), v.data.push(x, y, 0, 0, 0, 0, 0, 0, 0))
  put(p[0] + 4, p[1])
  for (let k = 0; k < others; k++) put(p[0] + 20 + k * 2, p[1] + 14)
  start(v)
  let shots = 0,
    blows = 0
  for (let k = 0; k < 120; k++) {
    advance(1)
    for (let e = 0; e < (last.events || []).length; e += 3) {
      if (last.events[e] === 'shot') shots++
      if (last.events[e] === 'blow') blows++
    }
  }
  return { shots, blows }
}
{
  const quiet = duel({ others: 3 }),
    hurt = duel({ others: 3, hp: 38 }),
    bare = duel({ others: 3, hand: null })
  console.log('Quiet', quiet, 'hurt', hurt, 'gun only', bare)
  assert(quiet.blows > 0 && quiet.shots === 0, 'uses the blade')
  assert(hurt.shots > 0, 'fires when hurt')
  assert(bare.shots > 0, 'fires with nothing else')
}
// --------------------------------------------------------- hunger and thirst
{
  assert.equal(fed(1000 + MEAL, 1000), 1)
  assert.equal(fed(1000 - MEAL, 1000), 0)
  const v = calm(fixture())
  for (const q of v.s.sites) q.local = {}
  v.s.sites.forEach((q) => (q.owned = false))
  for (const c of v.s.crew) c.meal = c.drink = v.tick
  start(v)
  advance(MEAL - 20)
  assert(
    m.s.hp.every((hp) => hp === 100),
    'an empty stomach alone does no harm at first',
  )
  advance(520)
  assert(
    m.s.hp.every((hp) => hp < 100 && hp > 60),
    'then it hurts, slowly: ' + m.s.hp,
  )
  until(() => m.s.hp.every((hp) => !hp), 9000)
  assert(m.s.log.some((l) => /died of (thirst|hunger)/.test(l)))
  console.log('Going without food and water kills slowly')
}
// Someone hungry with nothing in reach walks to where there is some.
{
  const v = calm(fixture(), 5)
  const far = B.reduce((a, b) =>
    Math.hypot(b.x - B[5].x, b.y - B[5].y) > Math.hypot(a.x - B[5].x, a.y - B[5].y) ? b : a,
  ).id
  v.s.sites.forEach((q) => Object.assign(q, { owned: false, local: {} }))
  v.s.cache = far
  site(v, far, -1, 1, { Food: 40, Water: 40 })
  for (const c of v.s.crew) {
    c.meal = c.drink = v.tick - 500
    c.known = [far]
  }
  start(v)
  until(() => m.s.jobs.some((j) => j?.label === 'Get some water'), 60)
  until(() => m.s.crew.some((c) => c.meal > m.tick && c.drink > m.tick), 2500)
  console.log('Hungry people walk to a meal')
}
// ------------------------------------------------------------- hidden bites
function bitten() {
  const v = calm(fixture())
  // Nothing anywhere else, so that nobody is called away.
  for (const q of v.s.sites) q.local = {}
  site(v, 5, 0, 1, { Food: 80, Water: 80 })
  for (const i of [0, 1, 2]) {
    v.s.jobs[i] = null
    v.s.crew[i].kit = i ? { hand: ['Gear', 50] } : {}
  }
  // Two of them are indoors already when the third gets home.
  v.data.splice(0, 2, B[5].x + 30, B[5].y + 12)
  v.s.care[0] = { infected: true, since: v.tick - 300 }
  start(v)
  for (const who of [1, 2]) order(5, 'assign', { who })
  until(() => m.s.care[0]?.shown !== undefined || m.s.care[0]?.hidden || !m.s.hp[0], 1500)
  return m.s.care[0]
}
{
  const seen = { shown: 0, hidden: 0 }
  let secret, owned
  for (let n = 0; n < 40 && !(secret && owned); n++) {
    const care = bitten()
    if (!care) continue
    seen[care.hidden ? 'hidden' : 'shown']++
    if (care.hidden) secret ??= read()
    else owned ??= read()
  }
  assert(secret && owned, JSON.stringify(seen))
  // Whoever owns up is looked after.
  owned.s.sites[5].local.Medicine = 5
  start(owned)
  until(() => !m.s.care[0], 1500)
  assert(m.s.hp[0] > 60, 'treated')
  // Whoever hides it is not, and carries on as if nothing had happened.
  start(secret)
  order(5, 'assign', { who: 0 })
  const before = m.s.hp[0]
  advance(400)
  assert(m.s.care[0].hidden && !m.s.care[0].route && m.s.hp[0] < before, 'getting worse, unseen')
  assert(m.s.jobs[0], 'and still at work')
  const late = read()
  // The others can still be told in time.
  late.s.sites[5].local.Medicine = 5
  start(late)
  order(-1, 'check', { who: 0 })
  assert(!m.s.care[0].hidden)
  until(() => !m.s.care[0], 2500)
  assert(m.s.hp[0] > 60, 'told in time')
  // Or not. Then it turns among them, and is on them before they know.
  const turn = (v, hidden) => {
    const w = structuredClone(v)
    // Enough health for the one who owned up to get indoors and be seen to.
    w.s.hp[0] = hidden ? 1 : 8
    w.s.care[0] = { infected: true, since: -1e4, ...(hidden ? { hidden } : { shown: true }) }
    delete w.s.sites[5].local.Medicine
    start(w)
    until(() => !m.s.hp[0], 800)
    assert.equal(m.s.loose.length, 1, 'it gets up indoors')
    const { from, bite } = m.s.loose[0]
    until(() => !m.s.loose.length, 1500)
    return bite - from
  }
  until(() => m.s.inside[5] > 2, 3000)
  const together = read()
  // As it gets worse the others may notice, or may not.
  let noticed = 0
  for (let n = 0; n < 24; n++) {
    const w = structuredClone(together)
    w.seed = 1 + n * 7919
    w.s.hp[0] = 31
    w.s.care[0] = { infected: true, since: -1e4, hidden: true }
    start(w)
    until(() => m.s.hp[0] < 30, 400)
    if (m.s.care[0].shown) noticed++
  }
  assert(noticed > 1 && noticed < 22, noticed + ' noticed of 24')
  assert.equal(turn(together, true), 0, 'a hidden bite takes them by surprise')
  assert(turn(together, false) > 0, 'a known one does not')
  assert(m.s.hp[1] || m.s.hp[2], 'two armed people can deal with one')
  console.log('Bites are shown or hidden, and whoever turns does so indoors', seen)
}
// A group that was there when it happened always knows. A stranger may not be told.
function attack(grouped, seed) {
  const v = calm(fixture()),
    n = v.s.hp.length
  site(v, 5, 0, 1, { Food: 80, Water: 80 })
  v.seed = seed
  for (const c of v.s.crew) c.kit = {}
  v.agents.forEach((a, i) => i < n && (a.cool = i ? 1e8 : 0))
  const z = v.agents[n]
  Object.assign(z, { dead: false, safe: false, busy: false, free: true, hp: 1e6 })
  v.data.splice(n * 9, 2, v.data[0] - 1, v.data[1])
  if (grouped) v.s.groups = [{ key: 1, members: [0, 1, 2] }]
  start(v)
  for (let k = 0; k < 600 && m.s.hp[0] && !m.s.care[0]?.infected; k++) advance(1)
  const care = m.s.care[0]
  return m.s.hp[0] && care?.infected ? care.shown : null
}
{
  const seen = [0, 0]
  for (let n = 1; n <= 20; n++) {
    const known = attack(true, n * 7919),
      alone = attack(false, n * 7919)
    if (known !== null) assert.equal(known, true, 'the group knows') || seen[0]++
    if (alone !== null) assert.equal(alone, undefined, 'nobody else has been told yet') || seen[1]++
  }
  assert(seen[0] > 3 && seen[1] > 3, String(seen))
  console.log('A group sees its own bitten', seen)
}
