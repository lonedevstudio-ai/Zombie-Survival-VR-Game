import {
  sectors,
  defences,
  loot,
  likely,
  describe,
  shortage,
  resources,
  wallNames,
  names,
} from './economy.mjs'
import {
  thresholds,
  studies,
  installations,
  ranks,
  roman,
  professions,
  slug,
  effects,
  perks,
  folded,
} from './catalog.mjs'
import { fresh } from './mindset.mjs'
import { SURVIVORS } from './layout.mjs'
import { isPlot, PLOTS } from './zones.mjs'
import { blank } from './field.mjs'
export const count = (bag) => Object.values(bag).reduce((a, b) => a + b, 0)
export function credit(bag, goods, sign = 1) {
  for (const [k, n] of Object.entries(goods)) bag[k] = (bag[k] || 0) + n * sign
}
export function totals(s) {
  const a = Object.fromEntries(resources.map((k) => [k, 0]))
  for (const q of s.sites) credit(a, q.local)
  return a
}
// How many are held back at a building: what the player has asked to keep there, and
// at home what the stock rule for it says. Couriers, workshops, builders in the open
// field and traders leave that many alone. Building work and repairs may use them.
export const kept = (s, id, good) =>
  Math.max(s.sites[id].min[good] || 0, id === homeOf(s) ? s.rules[good] || 0 : 0)
// What a job there may use.
export const usable = (s, id, op) => {
  const { local } = s.sites[id]
  if (!op.startsWith('recipe')) return local
  return Object.fromEntries(Object.entries(local).map(([k, n]) => [k, Math.max(0, n - kept(s, id, k))]))
}
export function skill(c, role) {
  if (!role) return 1
  let xp = c.xp[role] || 0
  if (role === 'Doctor' || role === 'Nurse')
    xp = Math.max(xp, (c.xp[role === 'Doctor' ? 'Nurse' : 'Doctor'] || 0) * 0.6)
  return thresholds.filter((t) => xp >= t).length
}
export const rankName = (n) => roman[n] + ' ' + ranks[n]
// Hurt, and being looked after or on the way to it. Whoever hides a bite goes on
// as if nothing had happened.
export const unwell = (s, i) => !!s.care[i] && !s.care[i].hidden
// The others know, so the bite can be treated.
export const reveal = (s, i) => (s.care[i] = { infected: true, since: s.care[i].since, shown: true })
export const groupOf = (s, i) => s.groups?.find((g) => g.members.includes(i))
export const staff = (s, id) => s.crew.flatMap((c, i) => (c.home === id && s.hp[i] ? [i] : []))
// What somebody posted to a specialist building adds to all the work done there.
// Their skill in its trade counts for most, and those whose trade it is for more.
export function boost(s, id, i) {
  const f = sectors[s.sites[id].sector]
  if (!f) return 0
  return 0.05 + 0.03 * skill(s.crew[i], f.role) + (s.crew[i].role === f.role ? 0.06 : 0)
}
// Only while they are there, and fit to work.
export const present = (s, id, i) =>
  s.crew[i].home === id && s.hp[i] > 0 && !unwell(s, i) && !!s.jobs[i]?.arrived && s.jobs[i].id === id
export const efficiency = (s, id) =>
  Math.min(
    MOST_BOOST,
    staff(s, id).reduce((n, i) => n + (present(s, id, i) ? boost(s, id, i) : 0), 0),
  )
export const MOST_BOOST = 1
export const cap = (q) =>
  Math.max(
    q.floor || 0,
    100 +
      60 * q.rank +
      (q.extra || 0) +
      (q.sector === 7 ? 220 * q.rank + 60 * q.bench[2] : q.sector === 9 ? 30 * q.bench[2] : 0),
  )
export const wallHP = (q) =>
  [0, 150, 350, 700, 1250][q.wall] + Object.keys(q.mods).reduce((n, k) => n + installations[k][2], 0)
// Perimeter crews are on the exposed side, even during upgrades.
export const perimeterJob = (j) => j?.op === 'wall' || j?.op === 'repair' || !!j?.op?.startsWith('fit:')
// Out on the land, away from any building.
export const afield = (j) => j?.op === 'gather' || j?.op === 'raise'
export const outdoors = (j) => perimeterJob(j) || afield(j)
export const protectedSite = (q) => q.wall && q.integrity > 0
// The main settlement, while its walls are up. Everything else is an outpost.
export const homeOf = (s) => (s.hub >= 0 && protectedSite(s.sites[s.hub]) ? s.hub : -1)
// What the player can ask of the people who live there.
export const HABITS = {
  stay: true,
  hide: true,
  haul: true,
  provide: true,
  spare: false,
  late: false,
  lock: false,
}
export const seats = (q) => (q.sector === 6 ? 3 + q.rank + q.bench[0] : 2 + q.rank)
// Studied only at the main settlement, and good for the whole village.
export const charter = {
  expand: {
    title: 'Expansion',
    icon: 'site',
    names: ['A second street', 'Outlying yards', 'Village council', 'A town of your own'],
    gives: (n) => 'Up to ' + limits[n] + ' buildings',
    extra: 'Stone',
  },
  fences: {
    title: 'Fences',
    icon: 'wall',
    names: ['Deeper posts', 'Cross bracing', 'Iron straps', 'Double palisade'],
    gives: (n) => 'Zombies do ' + n * 12 + '% less damage to every fence',
    extra: 'Stone',
  },
  quarters: {
    title: 'Living quarters',
    icon: 'bed',
    names: ['Shared rooms', 'Loft beds', 'Family rooms', 'A full house'],
    gives: (n) => n * ROOMS + ' more beds',
    extra: 'Cloth',
  },
  craft: {
    title: 'Working together',
    icon: 'craft',
    names: ['Shared tools', 'Work rota', 'Good habits', 'Old hands'],
    gives: (n) => 'All work ' + n * 6 + '% faster',
    extra: 'Scrap',
  },
}
// What each stage of it costs.
export const charge = (key, n) => {
  const { extra } = charter[key]
  return [
    { Wood: 10, [extra]: 5 },
    { Planks: 8, [extra]: 8 },
    { Planks: 10, [extra]: 10, Metal: 5, Tools: 1 },
    { Planks: 14, [extra]: 12, Metal: 10, Tools: 3 },
  ][n]
}
// The most buildings that can be held at each stage of Expansion.
export const limits = [5, 7, 9, 11, 13]
export const mostBuildings = (s) => limits[s.charter?.expand || 0]
const cabins = (s, done) =>
  Object.values(s.field?.pieces || {}).filter((p) => p.kind === 'cabin' && !!p.done === done).length
// A camp in the open field is somewhere to live, and does not count as a building
// until it is given other work.
export const camp = (q) => !!q.camp && q.sector < 0
const turning = (s, id) =>
  [busy(s, id), ...s.sites[id].queue].some((o) => typeof o?.op === 'string' && o.op.startsWith('sector'))
// Those already held, those somebody is on the way to take, and cabins that are
// marked out but not up yet.
export const holding = (s) =>
  s.sites.filter(
    (q, id) =>
      (q.owned && (!camp(q) || turning(s, id))) ||
      q.queue.some((o) => o.op === 'claim') ||
      s.jobs.some((j) => j?.op === 'claim' && j.id === id),
  ).length + cabins(s, false)
// Why no more can be taken over, or nothing if there can.
const atLimit = (s) =>
  holding(s) < mostBuildings(s)
    ? ''
    : 'You have ' +
      holding(s) +
      ' of ' +
      mostBuildings(s) +
      ' buildings. ' +
      (mostBuildings(s) < limits.at(-1)
        ? s.hub < 0
          ? 'Choose a main settlement, and study Expansion there for more'
          : 'Study Expansion at the main settlement for more'
        : 'That is the most there can be')
// The same for another cabin in the open field.
export const crowded = (s) =>
  atLimit(s) ||
  (cabins(s, true) + cabins(s, false) < PLOTS ? '' : 'The open field has room for ' + PLOTS + ' cabins')
// How many of a tree's four studies are done.
export const studied = (s, branch) => [2, 3, 4, 5].filter((n) => s.learned[branch + n]).length
// How much faster a kind of building works for what has been studied there.
export const LEARNED = 0.05
// Better sights and longer reach, from the first three weapon studies.
export const arms = (s) => Math.min(3, studied(s, 'equipment'))
const list = (a) => a.join(' and ')
// How many one building sleeps. A Barracks holds far more as it is improved, and
// the big places out in the country came with rooms of their own.
export const sleeping = (q) =>
  (q.sector === 6 ? 5 * q.rank + 4 * q.bench[0] - 5 : 0) +
  (q.beds || 0) +
  (q.residence ? 2 : 0) +
  (q.owned ? q.sleeps || 0 : 0)
// What each stage of Living quarters adds.
export const ROOMS = 4
// How many beds there is floor space for. Six in a cottage, and many in a hall.
export const bunks = (q) => Math.max(3, Math.round((q.size || 27) / 6))
export const beds = (s) =>
  s.initialPeople +
  3 +
  ROOMS * (s.charter?.quarters || 0) +
  s.sites.reduce((n, q) => n + sleeping(q), 0) +
  (s.field?.beds || 0)
// How many answer the radio, or come back with a rescue party. A better mast
// reaches further.
export const arriving = (a, q) => (a === 'recruit' ? Math.max(1, q.rank) : 2 * Math.max(1, q.rank - 2))
// Waiting about, or only fetching a weapon: ready for a real job. Not if the player
// told them to fetch it.
export const idle = (j) => !j || j.op === 'standby' || (j.op === 'equip' && !j.told)
export const population = (s) => s.hp.filter(Boolean).length
// One job at a time is done in a building. These do not count, because they only
// start or end there, or because anybody can stay in while others work.
const aside = ['trade', 'guard', 'standby', 'hide', 'equip', 'gather', 'raise']
export const busy = (s, id) => s.jobs.find((j) => j?.id === id && !aside.includes(j.op))
// Those who have been told to stay in there.
export const staying = (s, id) => s.jobs.flatMap((j, i) => (j?.op === 'hide' && j.id === id ? [i] : []))
export function operational(q) {
  if (!q.owned) return q.threat ? 'Infested' : 'Unclaimed'
  if (!q.wall) return 'Claimed'
  if (!q.integrity) return 'Breached'
  if (q.sector < 0) return 'Secured'
  if (q.off) return 'Offline'
  if (!q.powered) return q.demand ? 'No grid power' : 'No fuel'
  if (!q.staffed) return 'Awaiting crew'
  return 'Operational'
}
export const nextCosts = [
  null,
  null,
  { Wood: 10, Stone: 6, Tools: 2 },
  { Planks: 10, Metal: 6, Fittings: 4 },
  { Steel: 8, Plates: 8, Circuits: 4 },
  { Reinforcement: 8, Steel: 8, Data: 6 },
]
export const benchCosts = [
  null,
  null,
  { Wood: 3, Metal: 1 },
  { Fittings: 3, Plates: 2 },
  { Steel: 3, Circuits: 3 },
  { Reinforcement: 3, FineTools: 2, Data: 2 },
]
export function spec(s, id, op) {
  const q = s.sites[id]
  // Nothing can be done to a cabin nobody has built. Its walls are put up a piece
  // at a time, and mended without being asked.
  if (!q || q.absent || typeof op !== 'string' || (isPlot(id) && ['wall', 'repair'].includes(op))) return
  const f = sectors[q.sector],
    n = q.rank + 1
  const job = (label, cost = {}, out = {}, sec = 10, role = 'Builder', level = 1, tech = [], extra = {}) => ({
    label,
    cost,
    out,
    sec,
    role,
    level,
    tech,
    ...extra,
  })
  if (op === 'clear' && !q.owned && q.threat)
    return job(
      'Clear out ' + (q.threat === 1 ? 'a zombie' : q.threat + ' zombies'),
      {},
      {},
      4 + q.threat * 4,
      'Guard',
      1,
      [],
      {
        info: 'Someone with a weapon goes if they can. Without one it is slower, and bites are likely',
      },
    )
  if (op === 'scavenge' && !q.looted)
    return job('Scavenge', {}, loot(id, { size: q.size, salt: s.salt }), 6, 'Supply runner', 1, [], {
      finds: likely(id),
    })
  if (op === 'strip' && q.looted && !q.stripped)
    return job(
      'Search every room',
      {},
      loot(id, { size: q.size, salt: s.salt, rooms: true }),
      18,
      'Supply runner',
      1,
      [],
      { finds: 'more ' + likely(id) + ', and perhaps something rare' },
    )
  if (op === 'claim' && !q.owned)
    return job('Take over', {}, {}, 6, 'Builder', 1, [], { info: 'Make it one of your bases' })
  if (op === 'hide')
    return job('Send someone to hide here', {}, {}, 0, 'Builder', 1, [], {
      info: 'They stay inside until you call them back',
    })
  if (!q.owned) return
  if (op.startsWith('town:')) {
    const c = charter[op.slice(5)],
      n = s.charter?.[op.slice(5)] || 0
    if (!c || id !== s.hub || n >= 4) return
    return job(c.names[n], charge(op.slice(5), n), {}, [20, 35, 55, 80][n], 'Builder', 1, [], {
      info: c.gives(n + 1),
    })
  }
  if (op === 'wall' && defences[q.wall]) {
    const [label, cost, out, sec] = defences[q.wall]
    return job(
      label,
      cost,
      out,
      sec,
      'Builder',
      Math.max(q.wall, 1),
      q.wall ? ['construction' + (q.wall + 1)] : [],
      {
        info: 'Strength ' + [150, 350, 700, 1250][q.wall],
      },
    )
  }
  if (op === 'repair' && q.wall && q.integrity < wallHP(q))
    return job(
      'Repair the walls',
      q.local.RepairKits ? { RepairKits: 1 } : { Wood: 3, Stone: 1 },
      {},
      q.local.RepairKits ? 4 : 8,
      'Builder',
      1,
      [],
      {
        info: 'Back to full strength',
      },
    )
  if (!q.wall) return
  if (op === 'residence' && !q.residence)
    return job('Build a residential wing', { Wood: 6, Cloth: 2 }, {}, 14, 'Builder', 1, [], {
      info: 'Two beds, and room for a family',
    })
  if (op === 'nursery' && (q.residence || q.sector === 6) && !q.nursery)
    return job('Build a nursery', { Beds: 1, Cloth: 2, Wood: 4 }, {}, 18, 'Nurse', 1, [], {
      info: 'Children can be cared for here',
    })
  if (op === 'school' && (q.residence || q.sector === 6) && !q.school)
    return job('Build a schoolroom', { Planks: 3, Notes: 3 }, {}, 20, 'Researcher', 1, [], {
      info: 'Children grow up more skilled',
    })
  if (op === 'bed' && (q.beds || 0) < bunks(q))
    return job('Install a bed', { Beds: 1 }, {}, 6, 'Builder', 1, [], { info: 'Room for one more' })
  if (op === 'crate' && (q.extra || 0) < 200) return job('Add storage for 40 more', { Crates: 1 }, {}, 6)
  if (op.startsWith('fit:')) {
    const key = op.slice(4),
      m = installations[key],
      apart = isPlot(id)
    if (m && !q.mods[key] && !(apart && !m[3]))
      return job(
        'Fit ' + m[0].toLowerCase(),
        { [key]: 1 },
        {},
        6 * m[1],
        'Builder',
        Math.max(1, m[1] - 1),
        m[1] > 1 ? ['construction' + m[1]] : [],
        { info: [!apart && 'Adds ' + m[2] + ' strength', m[3]].filter(Boolean).join('. ') },
      )
  }
  if (op === 'guard')
    return job('Guard the walls', {}, {}, 0, 'Guard', 1, [], {
      info: 'Halves the damage, and shoots if there are weapons and ammo',
    })
  if (/^sector\d+$/.test(op)) {
    const sec = sectors[+op.slice(6)]
    if (sec && f !== sec) return job('Build ' + sec.title, sec.cost, {}, 10)
  }
  if (!f) return
  if (op === 'upgrade' && n <= 5)
    return job(
      'Upgrade to ' + rankName(n),
      nextCosts[n],
      {},
      [0, 0, 14, 24, 40, 65][n],
      'Builder',
      n - 1,
      [f.branch + n],
      {
        info:
          f.tiers[n - 1] +
          '. Room for ' +
          (f.id === 7 ? 280 : 60) +
          ' more, ' +
          (f.id === 6 ? 'five more beds, ' : '') +
          'and one more place for crew' +
          (n > 2 && f.id !== 8 ? '. Needs ' + (n - 2) + ' kW' : ''),
      },
    )
  if (/^bench\d+$/.test(op)) {
    const station = +op.slice(5),
      k = q.bench[station] + 1
    if (k <= 5)
      return job(
        f.stations[station] + ' ' + roman[k],
        benchCosts[k],
        {},
        6 * k,
        f.role,
        k - 1,
        [f.branch + k],
        {
          rank: k,
          info: [
            perks[f.id]?.[station],
            ...f.recipes.filter((r) => r.station === station && r.rank === k).map((r) => r.label),
            'Work on it 8% faster',
          ]
            .filter(Boolean)
            .join(', '),
        },
      )
  }
  if (/^recipe\d+$/.test(op)) {
    const r = f.recipes[+op.slice(6)]
    if (!r?.open || !s.wet) return r
    // The rain sees to the watering.
    const { Water, ...cost } = r.cost
    return { ...r, cost, rained: true }
  }
  if (op.startsWith('study:')) {
    const r = studies[op.slice(6)]
    return r && r.sector === f.id && !s.learned[r.key] ? r : undefined
  }
  if (op.startsWith('train:') && f.id === 6) {
    const [, i, r] = op.split(':'),
      role = professions[r],
      who = s.crew[i]
    if (!who || !role || !s.hp[i]) return
    const level = skill(who, role)
    if (level >= 5 && who.role === role) return
    const tier = Math.min(level, 4)
    return job(
      'Train ' + names[i] + ' as ' + role,
      { Food: 2 * tier, Water: tier, Notes: tier },
      {},
      20 * tier,
      role,
      1,
      tier > 1 ? ['training' + tier] : [],
      { who: +i, rank: tier, station: 1, train: true },
    )
  }
}
export function lock(s, id, op, r = spec(s, id, op)) {
  const q = s.sites[id],
    f = sectors[q.sector],
    a = r?.action
  if (!r) return 'Already done, or not possible here'
  if (q.threat && ['claim', 'scavenge', 'strip', 'hide'].includes(op)) return 'Clear the building first'
  if (
    op === 'claim' &&
    !q.queue.some((o) => o.op === 'claim') &&
    !s.jobs.some((j) => j?.op === 'claim' && j.id === id) &&
    atLimit(s)
  )
    return atLimit(s)
  if (camp(q) && op.startsWith('sector') && !turning(s, id) && atLimit(s)) return atLimit(s)
  if (r.rank > q.rank) return 'Building must be rank ' + roman[r.rank]
  if (r.station != null && q.bench[r.station] < r.rank)
    return 'Improve the ' + f.stations[r.station].toLowerCase() + ' to rank ' + roman[r.rank]
  const missing = r.tech.filter((k) => !s.learned[k])
  if (missing.length)
    return (
      'Study ' +
      list(missing.map((k) => studies[k].label)) +
      (missing.every((k) => studies[k].sector === q.sector)
        ? ''
        : ' at a ' + sectors[studies[missing[0]].sector].title) +
      ' first'
    )
  if (r.key && s.jobs.some((j) => j?.op === op)) return 'Someone is already studying this'
  if (a === 'rescue' && !s.signals) return 'Detect a distress signal first'
  if (a === 'recruit' || a === 'rescue') {
    const need = a === 'recruit' ? 1 : 2,
      reserved = (s.young?.length || 0) + (s.pregnancies?.length || 0)
    if (population(s) + need + reserved > (s.settings?.family.capacity || SURVIVORS))
      return 'Population limit reached. See Family settings'
    if (population(s) + need + reserved > beds(s)) return 'Not enough beds. Install some or build a Barracks'
  }
  if (['rack', 'service', 'overhaul', 'trailer'].includes(a) && !q.vehicle)
    return 'Build transport here first'
  if (a === 'service' && q.condition >= 100) return 'Already serviced'
  if (a === 'overhaul' && q.tuned && q.condition >= 100) return 'Already overhauled'
  if (['cart', 'van', 'truck'].includes(a) && q.vehicle >= { cart: 1, van: 2, truck: 3 }[a])
    return 'You already have one at least as good'
  if (['rack', 'trailer', 'grid', 'battery', 'turbine', 'dispatch', 'relay'].includes(a) && q[a])
    return 'Already installed'
  if (['expand', 'shelves'].includes(a) && q.extra >= 1500)
    return 'This building cannot take any more shelves'
  if (q.wall && !q.integrity && !['repair', 'hide'].includes(op)) return 'Repair the walls first'
  if (r.station != null) {
    if (q.off) return 'Switch the power on here'
    if (r.rank >= 3 && !q.powered && q.sector !== 8) return 'Needs electricity'
  }
  if (r.train && s.crew[r.who].home !== id) return 'Post them here first'
  return ''
}
export function qualified(s, id, i, r) {
  if (!s.hp[i] || s.care[i]?.route) return false
  if (r.who != null && r.who !== i) return false
  const c = s.crew[i]
  return (c.home === id || c.home === -1) && skill(c, r.role) >= r.level
}
export function needs(s, id, op, r = spec(s, id, op)) {
  const l = lock(s, id, op, r)
  if (l) return l
  const q = s.sites[id],
    m = describe(shortage(usable(s, id, op), r.cost))
  if (m) return 'Short of ' + m + (describe(shortage(q.local, r.cost)) ? '' : ', with the reserve left alone')
  if (count(r.out) && count(q.local) - count(r.cost) + count(r.out) > cap(q))
    return 'No room here. Send something away first'
  if (!s.crew.some((c, i) => !c.forage && qualified(s, id, i, r) && idle(s.jobs[i])))
    return 'Waiting for a free ' + r.role + ' ' + roman[r.level]
  return ''
}
export const result = (r) => describe(r.out) || effects[r.action] || r.info || ''
export const incoming = (s, id, k) =>
  [...s.jobs, ...s.drops].reduce(
    (n, j) => n + (j?.to === id && (!k || j.good === k) ? j.cargo || j.planned || 0 : 0),
    0,
  )
export const reserved = (s, id, k) =>
  s.jobs.reduce((n, j) => n + (j?.id === id && j.good === k ? j.planned || 0 : 0), 0)
// What gatherers are on their way to fetch for a place, or bringing back.
const gathered = (s, id) => s.jobs.reduce((n, j) => n + (j?.op === 'gather' && j.id === id ? j.n : 0), 0)
export function room(s, id) {
  const q = s.sites[id],
    j = busy(s, id)
  return (
    cap(q) -
    count(q.local) -
    incoming(s, id) -
    gathered(s, id) -
    Math.max(count(j?.out || {}), count(j?.cost || {}))
  )
}
const fits = (s, o) => studies[o.op.slice(6)]?.sector === s.sites[o.id]?.sector
export function migrate(s) {
  const legacy = !s.version || s.version < 5
  s.initialPeople ??= s.hp.length
  s.crew ??= s.hp.map((_, i) => ({
    home: -1,
    role: professions[i % professions.length],
    xp: { [professions[i % professions.length]]: 12 },
  }))
  s.learned ??= {}
  // Research used to be split between the laboratory and two workshops. Whatever
  // was finished carries over, one study for each in the tree it now belongs to.
  if (s.research) {
    const had = {}
    for (const k of Object.keys(s.learned)) {
      const [, name, n] = k.match(/^(.*)(\d)$/)
      const branch = folded[name] || name
      had[branch] = Math.max(had[branch] || 0, +n)
    }
    had.command = had.logistics || 0
    if (s.research.walls) had.construction = Math.max(had.construction || 0, s.research.walls + 1)
    if (s.research.arms) had.equipment = Math.max(had.equipment || 0, s.research.arms + 1)
    s.learned = {}
    for (const [branch, n] of Object.entries(had)) for (let k = 2; k <= n; k++) s.learned[branch + k] = true
    const gone = (o) => o?.op === 'research' || (o?.op?.startsWith('study:') && !fits(s, o))
    for (const [id, q] of s.sites.entries()) q.queue = (q.queue || []).filter((o) => !gone({ ...o, id }))
    s.jobs.forEach((j, i) => {
      if (!gone(j)) return
      credit(s.sites[j.id].local, j.cost || {})
      s.jobs[i] = null
      if (s.crew?.[i]) s.crew[i].intent = ''
    })
    delete s.research
  }
  s.routes ??= []
  s.groups ??= []
  s.loose ??= []
  s.wanted ??= []
  s.hub ??= -1
  s.rules ??= {}
  s.trader ??= null
  // Goods to leave where they are found, and how much there was of everything.
  s.junk ??= []
  s.past ??= []
  // The open field, and how many people are to keep gathering in each place.
  s.field ??= blank()
  s.crews ??= {}
  s.charter = { expand: 0, fences: 0, quarters: 0, craft: 0, ...s.charter }
  s.habits = { ...HABITS, ...s.habits }
  s.cut ??= {}
  s.nextRoute ??= 1
  s.serial ??= 1
  s.buffs ??= {}
  s.signals ??= 0
  s.mind ??= fresh()
  s.cache ??= Math.max(
    0,
    s.sites.findIndex((q) => q.owned),
  )
  s.sites.forEach((q, id) => {
    q.local ??= {}
    q.queue ??= []
    q.min ??= {}
    q.priority ??= {}
    q.mods ??= {}
    q.extra ??= 0
    q.rank ??= q.sector >= 0 ? 1 : 0
    q.bench ??= sectors[q.sector]?.stations.map(() => 1) || []
    q.threat ??= 0
    q.integrity ??= wallHP(q)
    q.powered ??= true
    q.charge ??= 0
    q.archive ??= {}
    q.condition ??= 0
    q.vehicle ??= 0
  })
  if (legacy) {
    credit(s.sites[s.cache].local, s.stock || {})
    for (const [i, j] of s.jobs.entries()) {
      if (!j) continue
      if (j.op === 'trade') {
        const route = { key: s.nextRoute++, id: j.id, to: j.to, good: j.good, target: 6, priority: 2 }
        s.routes.push(route)
        j.routeKey = route.key
      }
      j.legacy = true
    }
    for (const [id, q] of s.sites.entries()) {
      const j = busy(s, id)
      q.floor = Math.max(
        cap(q),
        count(q.local) + incoming(s, id) + Math.max(count(j?.out || {}), count(j?.cost || {})),
      )
    }
  }
  s.version = 5
  s.stock = totals(s)
}
