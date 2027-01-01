// The warnings and the next step a player is shown, at each stage of a village.
import assert from 'node:assert/strict'
import { m, start, fixture, site, buildings } from './harness.mjs'
import { nextStep, warnings, status, profile, summarise, minutesOf } from '../advice.mjs'
import { neighbours } from '../economy.mjs'
import { branches } from '../catalog.mjs'

const near = neighbours(buildings)
const next = (s) => nextStep(s, near, buildings)
start()
const s = m.s
// From nothing to a first safe base.
const chapel = s.cache
assert.equal(next(s).id, chapel)
assert.match(next(s).text, /^Search /)
s.sites[chapel].threat = 2
assert.match(next(s).text, /^Clear the zombies out of /)
s.sites[chapel].threat = 0
s.sites[chapel].looted = true
assert.match(next(s).text, /^Take over /)
s.sites[chapel].owned = true
assert.match(next(s).text, /^Build a barricade at /)
s.stock.Wood = 0
assert.match(next(s).why, /short of wood/)
s.stock.Wood = 40
Object.assign(s.sites[chapel], { wall: 1, integrity: 150 })
assert.equal(next(s).op, 'sector0')
assert.equal(next(s).page, 'convert')
// Then food, in a building close by, taken one stage at a time.
s.sites[chapel].sector = 0
s.sites[chapel].rank = 1
const step = next(s)
assert(!s.sites[step.id].owned && step.id !== chapel)
assert.match(step.why, /Agricultural Facility/)
// Work already under way is said to be under way.
s.jobs[0] = { op: 'scavenge', id: step.id, label: 'Scavenge', total: 50, done: 5, arrived: true }
s.sites[step.id].threat = 0
assert(next(s).busy)
s.jobs[0] = null
// A breach comes before anything new.
s.sites[chapel].integrity = 0
assert.match(next(s).text, /^Repair the walls at /)
s.hp.fill(0)
assert.equal(next(s), null)
assert.deepEqual(warnings(s, 0), [])

const v = fixture()
site(v, 5, 0)
start(v)
const t = m.s
t.stock.Food = t.stock.Water = 100
assert.deepEqual(warnings(t, 100), [])
t.hp[2] = 20
t.stock.Water = 0
t.stock.Food = 3
t.stock.Rations = 1
const list = warnings(t, 100)
assert(list.length === 3 && list[0].tone === 'bad' && list.at(-1).tone === 'warn', 'worst first')
assert.equal(list.find((a) => a.who === 2).icon, 'heart')
assert(list.some((a) => /^No water left/.test(a.text)))
assert(
  list.some((a) => a.text === 'Only 2 minutes of food left'),
  list.map((a) => a.text).join(),
)
// Five people eat five meals every two minutes, and a ration is two meals.
assert.equal(minutesOf(5, 5), 2)
// Dusk is announced once it is near, never at night.
t.hp[2] = 100
t.stock.Food = t.stock.Water = 100
const dusk = (tick) => warnings(t, tick).some((a) => a.icon === 'moon')
assert(!dusk(100) && dusk(5800) && !dusk(6500))
const now = status(t, 100)
assert.equal(now.people, 5)
assert.equal(now.goods.length, 6)
assert(
  now.goods.every((g) => !g.tone || g.tone === 'good'),
  'nothing is low',
)
assert(now.change > 0 && now.change < 1020 && now.lasts.Food > 1)
assert.equal(profile(t, 5).rank, 'I')
assert.match(profile(t, 9).line, /Not searched yet|zombies? inside/)
assert.deepEqual(Object.keys(summarise({ s: t, tick: 0, time: 1 })), [
  'level',
  'when',
  'people',
  'claimed',
  'time',
])
// It takes two to stand and fight, so say when there are not two.
const armedText = () => warnings(t, 100).find((a) => a.icon === 'weapon')?.text
assert.equal(now.armed, 2)
assert.equal(armedText(), undefined)
delete t.crew[1].kit
assert.match(armedText(), /^Only Mae has a weapon/)
delete t.crew[0].kit
t.stock.Melee = 0
assert.match(armedText(), /^Nobody has a weapon/)
assert.match(next(t).text, /^Make rough weapons at /)
t.stock.Melee = 1
assert.doesNotMatch(next(t).text, /weapons at/, 'one is already waiting to be picked up')
// Three people hurt are three lines. Thirty are one, which opens the list of them.
{
  const hurt = (n) => {
    const s = structuredClone(t)
    while (s.hp.length < 40) {
      s.hp.push(100)
      for (const k of ['care', 'jobs']) s[k].push(null)
      s.crew.push(structuredClone(s.crew[0]))
    }
    s.hp.fill(20, 0, n)
    return warnings(s, 100).filter((a) => a.icon === 'heart')
  }
  assert.deepEqual(
    hurt(3).map((a) => a.who),
    [0, 1, 2],
  )
  const [one, ...rest] = hurt(30)
  assert(!rest.length && one.text === '30 people are badly hurt' && one.tone === 'bad')
  assert.deepEqual([one.who, one.page, one.data], [undefined, 'people', { show: 'trouble' }])
}
// A cabin nobody has built is never offered, and in the end there is the field.
{
  const s = structuredClone(t)
  s.sites.forEach((q, i) => q.absent || i === 5 || Object.assign(q, { owned: true, sector: i % 13, wall: 1 }))
  for (const q of s.sites) if (q.owned) Object.assign(q, { integrity: 100, rank: 1, looted: true, threat: 0 })
  s.sites[5].sector = 0
  s.charter.expand = 4
  for (const k of [2, 3, 4, 5]) for (const b of Object.keys(branches)) s.learned[b + k] = true
  const last = next(s)
  assert.equal(last.page, 'field')
  s.field.pieces['h1,1'] = { kind: 'wall', tier: 1, hp: 0, done: false }
  assert.equal(next(s), null)
}
console.log('Next steps and warnings follow the state of the village')
process.exit(0)
