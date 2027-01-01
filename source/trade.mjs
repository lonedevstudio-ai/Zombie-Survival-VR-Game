// What things are worth, how safe a road is, what goes off, and what the
// traders who turn up at the gate have to offer.
import { sectors, resources } from './economy.mjs'
import { count, protectedSite, population } from './rules.mjs'

// ------------------------------------------------------------------- worth
// Plain goods are priced by hand, about one for a log. Anything made costs what
// went into it and a little for the work.
const plain = {
  Wood: 1,
  Stone: 1.2,
  Food: 1,
  Water: 0.8,
  Rainwater: 0.4,
  Herbs: 1.4,
  Scrap: 1.2,
  Metal: 2.2,
  Cloth: 2.2,
  Sulfur: 2,
  Charcoal: 1.5,
  Fuel: 2,
  Tools: 5,
  Medicine: 4,
  Ammo: 1,
  Weapons: 14,
  Notes: 1.6,
  Circuits: 3.5,
}
// The least anything from a better workshop is worth, however quick it is to make.
const floor = [0, 0.6, 1.5, 4, 9, 18]
const price = { ...plain },
  tier = Object.fromEntries(Object.keys(plain).map((k) => [k, 1]))
for (let pass = 0; pass < 12; pass++)
  for (const f of sectors)
    for (const r of f.recipes) {
      const made = count(r.out)
      if (!made || Object.keys(r.cost).some((k) => price[k] === undefined)) continue
      const cost = Object.entries(r.cost).reduce((n, [k, m]) => n + m * price[k], 0) + r.sec * 0.06 * r.rank
      for (const k of Object.keys(r.out)) {
        const own = Math.max(r.rank, ...Object.keys(r.cost).map((c) => tier[c]))
        if (!(k in plain)) price[k] = Math.min(price[k] ?? Infinity, Math.max(floor[own], cost / made))
        tier[k] = Math.min(tier[k] ?? 9, own)
      }
    }
export const base = (good) => price[good] ?? 6
// The rank of workshop it takes to make one, or 1 for what the land gives.
export const grade = (good) => tier[good] ?? 5
// How many a village this size would like to have by it.
const enough = (s, good) => {
  if (good === 'Food' || good === 'Water') return 6 * population(s)
  return base(good) < 3 ? 20 : base(good) < 8 ? 8 : 3
}
// Twice the usual when there is none, the usual when there is enough, and down
// to half when there is far more than anyone needs.
export function scarcity(s, good, have = s.stock?.[good] || 0) {
  const want = enough(s, good) + s.sites.reduce((n, q) => n + (q.requests?.[good] || 0), 0)
  return Math.max(0.5, Math.min(2, (2 * want) / (want + have)))
}
export const worth = (s, good, have) => base(good) * scarcity(s, good, have)

// -------------------------------------------------------------------- risk
// Short trips are never troubled. From there it grows with the distance.
export const SHORT = 30
export const RISKY = ['Low', 'Medium', 'High']
// From 0 to 1. `near` is how many zombies are close to the way.
export const danger = (length, night, near = 0) =>
  length < SHORT
    ? 0
    : Math.min(
        1,
        0.1 + Math.min(0.4, (length - SHORT) / 150) + (night ? 0.25 : 0) + Math.min(0.3, near * 0.1),
      )
export const riskName = (n) => RISKY[n < 0.25 ? 0 : n < 0.5 ? 1 : 2]
// How many are within twelve metres of the straight line between two places.
export function along(a, b, zombies) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    len = dx * dx + dy * dy || 1
  return zombies.filter(([x, y]) => {
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / len))
    return Math.hypot(a.x + dx * t - x, a.y + dy * t - y) < 12
  }).length
}
// A heavy load slows whoever carries it by hand.
export const LIGHT = 4
export const burden = (j) =>
  j?.op === 'trade' && j.cargo > LIGHT && !j.vehicle ? Math.max(0.7, 1 - 0.03 * (j.cargo - LIGHT)) : 1

// ---------------------------------------------------------------- spoilage
// Fresh food keeps up to here. What is over it goes off a little at a time.
export const KEEPS = 40,
  ROT = 0.03
const cool = [1, 0.5, 0.35, 0.2, 0.1, 0]
// How much of the usual rate is left, thanks to proper storage.
export const cooling = (q) =>
  !protectedSite(q) ? 1 : q.sector === 7 ? cool[q.bench[2] || 1] : q.sector === 3 ? cool[q.bench[2] || 1] : 1
// Food lost each minute.
export const spoils = (q) => Math.max(0, (q.local.Food || 0) - KEEPS) * ROT * cooling(q)

// ----------------------------------------------------------------- traders
export const camps = [
  'Millbrook',
  'the river folk',
  'Harrow Farm',
  'the quarry camp',
  'Saltmarsh',
  'the rail yard',
]
export const STAY = 3000
const SHARE = 0.8
// Swaps that suit both sides. They take what home has plenty of, and bring what
// it is short of. Better goods are seldom brought and never cheap, and the best
// are not for sale.
export function bargain(s, home, stock, rand) {
  const q = s.sites[home],
    spare = (k) =>
      (q.local[k] || 0) -
      Math.max(q.min[k] || 0, s.rules[k] || 0, k === 'Food' || k === 'Water' ? 3 * population(s) : 0)
  const weigh = (k) => worth(s, k, stock[k] || 0)
  const wants = resources
    .filter((k) => spare(k) >= 2 && weigh(k) * spare(k) >= 5)
    .sort((a, b) => weigh(b) * spare(b) - weigh(a) * spare(a) || (a < b ? -1 : 1))
    .slice(0, 5)
  // Nobody has food to spare. That has to be farmed.
  const brings = resources.filter((k) => grade(k) <= 3 && !['Rainwater', 'Food', 'Rations'].includes(k))
  const offers = []
  for (let n = 0; n < 40 && offers.length < 4 && wants.length; n++) {
    const want = wants[Math.floor(rand() * wants.length)],
      give = brings[Math.floor(rand() * brings.length)],
      luck = rand()
    if (give === want || offers.some((o) => o.give[0] === give)) continue
    // Usually plain goods, sometimes good ones, and once in a while the finest.
    if (luck > [0, 1, 0.35, 0.08][grade(give)] * (0.3 + 0.35 * scarcity(s, give, stock[give] || 0))) continue
    const dear = grade(give) === 3 ? 2 : 1,
      pays = Math.min(Math.max(8, 1.05 * dear * (weigh(give) / SHARE)), weigh(want) * spare(want)),
      amount = Math.floor(Math.min(20, (pays * SHARE) / (weigh(give) * dear))),
      asked = Math.ceil((amount * weigh(give) * dear) / SHARE / weigh(want))
    if (amount < 1 || asked < 1 || asked > spare(want)) continue
    offers.push({ key: offers.length + 1, give: [give, amount], want: [want, asked], left: 2 })
  }
  return offers
}
