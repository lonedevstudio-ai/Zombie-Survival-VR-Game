// What there is, where it is, how long it will last, and which shelves are full. The
// village sends its couriers by these sums and the menus read from them, so that both
// always give the same answer.
import { sectors, defences, mealsIn, MEAL } from './economy.mjs'
import { remedies, installations, studies } from './catalog.mjs'
import { hands, guns, armour } from './kit.mjs'
import { isPlot } from './zones.mjs'
import { shopping, price, kinds as shapes, tiers } from './field.mjs'
import {
  count,
  cap,
  busy,
  spec,
  lock,
  kept,
  incoming,
  reserved,
  homeOf,
  population,
  credit,
  charter,
  charge,
  nextCosts,
  benchCosts,
} from './rules.mjs'

// How far people will go for a meal, in metres.
export const TABLE = 45
const has = (q, k, n = 1) => (q.local[k] || 0) >= n
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

// ------------------------------------------------------------- what a place needs
// Whatever the open field is waiting for is brought to one place: a cabin out there,
// or home.
export function wanting(s) {
  const out = s.sites.findIndex((q, id) => isPlot(id) && q.owned)
  return { id: out >= 0 ? out : homeOf(s) >= 0 ? s.hub : s.cache, goods: shopping(s.field).goods }
}
// An order to keep so many in stock, when there are that many.
export const met = (q, o, r) => o.target > 0 && has(q, Object.keys(r.out)[0], o.target)
// Two goes at everything that can be made there now, and enough to mend the walls.
export function stockFor(s, id) {
  const q = s.sites[id],
    out = {}
  if (!q.owned) return out
  if (q.wall && !isPlot(id)) Object.assign(out, { Wood: 3, Stone: 1 })
  sectors[q.sector]?.recipes.forEach((r, k) => {
    if (r.action || lock(s, id, 'recipe' + k, r)) return
    for (const [good, n] of Object.entries(r.cost)) out[good] = Math.max(out[good] || 0, 2 * n)
  })
  return out
}
// What each building has to have by it, and how much that matters.
export function demands(s, B, id, field = wanting(s)) {
  const q = s.sites[id],
    out = {}
  function ask(k, n, p) {
    if (n > 0)
      out[k] = { target: Math.max(n, out[k]?.target || 0), priority: Math.max(p, out[k]?.priority || 0) }
  }
  for (const k in q.min) ask(k, q.min[k], q.priority[k] || 2)
  if (id === field.id) for (const k in field.goods) ask(k, Math.min(40, field.goods[k]), 2)
  if (id === homeOf(s)) for (const k in s.rules) ask(k, Math.min(s.rules[k], cap(q)), 1)
  for (const o of q.queue) {
    const r = spec(s, id, o.op)
    if (!r || lock(s, id, o.op, r) || met(q, o, r)) continue
    // A workshop leaves the reserve alone, so it needs its own on top.
    for (const k in r.cost) ask(k, r.cost[k] + (o.op.startsWith('recipe') ? kept(s, id, k) : 0), o.priority)
  }
  // The player has asked for it to be stocked up.
  if (q.fill) for (const [k, n] of Object.entries(stockFor(s, id))) ask(k, n, 2)
  if (!q.owned || q.manual) return out
  if (q.nursery) {
    ask('Food', 6, 3)
    ask('Water', 6, 3)
  }
  // One trip that brings a proper stock, not a string of small ones, unless there is
  // somewhere within reach to get a meal or a drink.
  const served = (goods) =>
    s.sites.some(
      (v, k) =>
        k !== id &&
        (v.owned || k === s.cache) &&
        dist(B[k], B[id]) < TABLE &&
        goods.some((g) => has(v, g, 3)),
    )
  if (q.staffed || busy(s, id) || id === s.cache || id === s.hub)
    for (const goods of [['Food', 'Rations'], ['Water']])
      if (!goods.some((g) => has(q, g, 3)) && !served(goods)) ask(goods[0], 10, 2)
  if (q.sector === 8 && !q.turbine && !q.off) ask('Fuel', 3, 3)
  if (q.sector === 10 && q.vehicle > 1) ask('Fuel', 2, 2)
  if (q.sector === 2 || s.care.some((c) => c?.id === id)) ask('Medicine', 3, 3)
  if (q.mods.Posts || s.jobs.some((j) => j?.op === 'guard' && j.id === id)) ask('Ammo', 8, 2)
  return out
}
// What could go without anybody there missing it.
export function spare(s, B, id, field) {
  const q = s.sites[id],
    need = demands(s, B, id, field),
    stock = stockFor(s, id),
    out = {}
  // Goods it has been told to keep in stock would only be made again.
  const made = {}
  for (const o of [...q.queue, busy(s, id)])
    if (o?.target) made[Object.keys(spec(s, id, o.op)?.out || {})[0]] = o.target
  for (const [k, n] of Object.entries(q.local)) {
    const over =
      n - Math.max(need[k]?.target || 0, stock[k] || 0, kept(s, id, k), made[k] || 0) - reserved(s, id, k)
    if (over > 0) out[k] = over
  }
  return out
}
// What it has not got of what it needs, leaving out what is on its way.
export function lacking(s, B, id, field) {
  const q = s.sites[id],
    want = { ...stockFor(s, id) },
    out = {}
  for (const [k, { target }] of Object.entries(demands(s, B, id, field)))
    want[k] = Math.max(want[k] || 0, target)
  for (const [k, n] of Object.entries(want)) {
    const left = n - (q.local[k] || 0) - incoming(s, id, k)
    if (left > 0) out[k] = left
  }
  return out
}

// ------------------------------------------------------------- what things are for
// Uses that are not a matter of one good going into another.
const plain = {
  Food: ['meals'],
  Rations: ['meals'],
  Water: ['drinking'],
  Ammo: ['every shot'],
  Mods: ['making guns better'],
  Fuel: ['generators', 'vans and trucks'],
  RepairKits: ['mending walls'],
  FineTools: ['faster work wherever they are kept'],
  Beds: ['beds and nurseries'],
  Crates: ['storage'],
  Notes: ['courses', 'schoolrooms'],
}
// Everything a good is used for, the most direct first.
export function usesOf(good) {
  const out = [...(plain[good] || [])],
    some = (list, text) => list.some((cost) => cost && good in cost) && out.push(text)
  if (good in remedies.wound) out.push('wounds')
  if (good in remedies.illness) out.push('illness')
  if (good in remedies.infection) out.push('infected bites')
  if (good in hands || good in guns) out.push('fighting')
  if (good in armour) out.push('protection')
  if (good in installations) out.push('defences')
  for (const f of sectors) for (const r of f.recipes) if (good in r.cost) out.push(r.label.toLowerCase())
  some(
    defences.map(([, cost]) => cost),
    'walls',
  )
  some(
    Object.keys(shapes).flatMap((k) => tiers.flatMap((t, n) => (t ? [price(k, n)] : []))),
    'building in the open field',
  )
  some(
    sectors.map((f) => f.cost),
    'new workplaces',
  )
  some([...nextCosts, ...benchCosts], 'upgrades')
  some(
    [
      ...Object.values(studies).map((r) => r.cost),
      ...Object.keys(charter).flatMap((k) => [0, 1, 2, 3].map((n) => charge(k, n))),
    ],
    'research',
  )
  return [...new Set(out)]
}

// ------------------------------------------------------------------- running out
// Once a minute the village writes down how much it has of everything, on the
// shelves and on the road, and keeps the last few.
export const PAST = 5
export function amounts(s) {
  const out = {}
  for (const q of s.sites) credit(out, q.local)
  for (const j of [...s.jobs, ...s.drops]) if (j?.cargo) credit(out, { [j.good]: j.cargo })
  for (const k in out) if (!out[k]) delete out[k]
  return out
}
// How many more or fewer there are each minute, going by the last few.
export function trend(s, good, tick, now = amounts(s)) {
  const from = s.past?.[0]
  if (!from || tick - from.at < 300) return 0
  return (((now[good] || 0) - (from.had[good] || 0)) / (tick - from.at)) * 600
}
// Minutes until there is none left, if things go on as they are.
export function lasts(s, good, tick, now) {
  const mouths = (population(s) * 600) / MEAL
  if (good === 'Food') return mouths ? mealsIn(s.stock) / mouths : Infinity
  if (good === 'Water') return mouths ? (s.stock.Water || 0) / mouths : Infinity
  const a = trend(s, good, tick, now)
  return a < 0 ? (s.stock[good] || 0) / -a : Infinity
}

// ------------------------------------------------------------------ full shelves
export const full = (s, id) => count(s.sites[id].local) + incoming(s, id) >= cap(s.sites[id])
// What it costs that there is no room: work that cannot start and loads that cannot
// be put down.
export function heldUp(s, id) {
  const q = s.sites[id],
    out = []
  for (const o of q.queue) {
    const r = spec(s, id, o.op)
    if (!r || !count(r.out) || lock(s, id, o.op, r) || met(q, o, r)) continue
    if (count(q.local) - count(r.cost) + count(r.out) > cap(q)) out.push(r.label + ' cannot start')
  }
  const stuck = s.jobs.filter((j) => j?.op === 'trade' && j.to === id && j.cargo && j.arrived).length
  if (stuck) out.push(stuck === 1 ? 'A courier cannot unload' : stuck + ' couriers cannot unload')
  return out
}
