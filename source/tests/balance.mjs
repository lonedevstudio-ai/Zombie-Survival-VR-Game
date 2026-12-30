// Every job should be worth doing. Costs are counted in seconds of one person's
// work, using only what can be made at the same rank or below.
import assert from 'node:assert/strict'
import { sectors, resources, defences, tech, levels, populationLimit, refill } from '../economy.mjs'
import { studies } from '../catalog.mjs'
import { field, nextCosts, benchCosts } from '../rules.mjs'

const all = sectors.flatMap((f) => f.recipes)
const byHand = field.map(([label, out]) => ({ label, cost: {}, out, sec: 14, rank: 0 }))
const entries = Object.entries
function worth(rank) {
  const each = Object.fromEntries(resources.map((k) => [k, Infinity]))
  const known = (k) => (isFinite(each[k]) ? each[k] : 2)
  for (let n = 0; n < 60; n++)
    for (const r of [...byHand, ...all.filter((r) => r.rank <= rank)]) {
      const spent = entries(r.cost).reduce((a, [k, v]) => a + v * each[k], 0) + r.sec
      if (!isFinite(spent)) continue
      // A job that makes several things shares its cost between them.
      const total = entries(r.out).reduce((a, [k, v]) => a + v * known(k), 0)
      for (const [k] of entries(r.out)) each[k] = Math.min(each[k], (spent * known(k)) / total)
    }
  return each
}
const ranks = [1, 2, 3, 4, 5].map(worth),
  price = (bag, rank) => entries(bag).reduce((a, [k, n]) => a + n * ranks[Math.max(1, rank) - 1][k], 0)
{
  const poor = []
  for (const r of all) {
    if (!entries(r.out).length) continue
    const ratio = price(r.out, r.rank) / (price(r.cost, r.rank) + r.sec)
    if (ratio < 0.84) poor.push(r.label)
  }
  // Rough weapons are a stopgap, from wood alone, until there is a proper workshop.
  assert.deepEqual(poor, ['Rough weapons'])
  console.log(all.length, 'recipes checked, none a waste of time')
}
{
  // Better buildings feed and water more people for the same work.
  const best = (good, rank) =>
    Math.max(
      ...all
        .filter((r) => r.rank === rank && r.out[good])
        .map((r) => r.out[good] / (price(r.cost, rank) + r.sec)),
    )
  for (const good of ['Food', 'Water']) {
    const made = [1, 2, 4, 5].map((rank) => best(good, rank))
    made.reduce((a, b) => (assert(b > a * 1.25, good + ' ' + made.map((x) => x.toFixed(2)).join()), b))
  }
  // Upgrades, studies and walls each cost clearly more than the one before.
  const rising = (list, by, name) => list.reduce((a, b) => (assert(b > a * by, name + ' ' + list), b))
  rising(
    [2, 3, 4, 5].map((n) => price(nextCosts[n], n - 1)),
    1.4,
    'buildings',
  )
  rising(
    [2, 3, 4, 5].map((n) => price(benchCosts[n], n - 1)),
    1.4,
    'workstations',
  )
  for (const branch of new Set(Object.values(studies).map((v) => v.branch)))
    rising(
      [2, 3, 4, 5].map((n) => price(studies[branch + n].cost, n - 1) + studies[branch + n].sec),
      1.4,
      branch,
    )
  rising(
    defences.map(([, cost, , sec], i) => price(cost, Math.max(1, i)) + sec),
    1.4,
    'walls',
  )
  for (const list of Object.values(tech))
    rising(
      list.map(([, cost, sec], i) => price(cost, i + 2) + sec),
      1.4,
      'workshop studies',
    )
  console.log('Each rank earns more and costs more than the last')
}
{
  // A gun and something to put in it arrive together.
  const first = (good) => Math.min(...all.filter((r) => r.out[good]).map((r) => r.rank))
  assert.equal(first('Weapons'), first('Ammo'))
  assert.equal(first('Melee'), 1)
  assert(sectors[0].recipes.some((r) => r.out.Melee && r.rank === 1 && !r.tech.length))
}
{
  // Harder means more of them, seeing further and growing faster.
  const [easy, normal, hard] = Object.values(levels)
  for (const k of ['people', 'zombies', 'sight', 'growth', 'armed'])
    assert(easy[k] < normal[k] && normal[k] < hard[k], k)
  for (const name in levels)
    for (const day of [0, 5, 20]) {
      const cap = populationLimit(name, day * 10200)
      // A night always brings them back faster than a day.
      assert(refill(name, true, cap) * 1.5 < refill(name, false, cap), name + ' day ' + day)
    }
  console.log('Easy, Normal and Hard are in order, and nights are busier than days')
}
