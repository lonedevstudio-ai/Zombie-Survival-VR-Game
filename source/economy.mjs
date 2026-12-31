// Shared by the simulation and the flat / immersive menus.
// What one bite takes on the first day, before the level and the night count.
export const BITE_DAMAGE = 15
export const levels = {
  // sight: how far a zombie can see. growth: how many more may roam each dawn.
  // gap: ticks before a fallen zombie is replaced on the first day. dusk: ticks
  // for the streets to fill up after dark. armed: people who set out with a weapon.
  Easy: { people: 5, zombies: 5, speed: 1, damage: 1, sight: 16, growth: 3, gap: 1200, dusk: 3000, armed: 2 },
  Normal: {
    people: 8,
    zombies: 15,
    speed: 1,
    damage: 1,
    sight: 18,
    growth: 5,
    gap: 800,
    dusk: 1800,
    armed: 3,
  },
  Hard: {
    people: 12,
    zombies: 40,
    speed: 1.25,
    damage: 1.25,
    sight: 21,
    growth: 7,
    gap: 400,
    dusk: 3000,
    armed: 5,
  },
}
// Ticks between arrivals. Streets cleared by day stay clear for a while. After
// dark they fill up again within a few minutes, however many fell.
export const refill = (level, night, cap) =>
  Math.round(
    night ? Math.max(12, levels[level].dusk / cap) : (levels[level].gap * levels[level].zombies) / cap,
  )
export const names = [
  'Mae',
  'Arthur',
  'Jude',
  'Priya',
  'Finn',
  'Nina',
  'Cal',
  'Rosa',
  'Ezra',
  'Bea',
  'Tom',
  'Ada',
  'Mo',
  'Kim',
  'Ash',
  'Pat',
  'Lucy',
  'Lin',
  'Jay',
  'Sam',
  'Eli',
  'Vic',
  'Robin',
  'Ali',
  'Anya',
  'Joel',
  'Ben',
  'Sky',
  'Gus',
  'Mel',
  'Dan',
  'Jo',
  'Leo',
  'Ian',
  'Eve',
  'Kit',
]
const originalResources = [
  'Wood',
  'Stone',
  'Metal',
  'Scrap',
  'Cloth',
  'Food',
  'Herbs',
  'Sulfur',
  'Charcoal',
  'Gunpowder',
  'Planks',
  'Tools',
  'Medicine',
  'Ammo',
  'Weapons',
]
export const initial = {
  Wood: 12,
  Stone: 6,
  Metal: 3,
  Scrap: 4,
  Cloth: 3,
  Food: 16,
  Herbs: 2,
  Sulfur: 1,
  Charcoal: 2,
  Gunpowder: 1,
  Planks: 2,
  Tools: 1,
  Medicine: 2,
  Ammo: 0,
  Weapons: 0,
}
const oldSectors = [
  {
    title: 'Workshop',
    group: 'Materials & defence',
    icon: 'wood',
    cost: { Wood: 4, Stone: 2 },
    recipes: [
      ['Gather timber', {}, { Wood: 8 }, 10],
      ['Quarry stone', {}, { Stone: 6 }, 10],
      ['Mill planks', { Wood: 3 }, { Planks: 4 }, 8],
      ['Gather scrap', {}, { Scrap: 5 }, 9],
    ],
  },
  {
    title: 'Forge',
    group: 'Metalwork',
    icon: 'metal',
    cost: { Stone: 8, Wood: 4, Metal: 2 },
    recipes: [
      ['Fire the kiln', { Wood: 3 }, { Charcoal: 4 }, 8],
      ['Smelt metal', { Scrap: 3, Charcoal: 1 }, { Metal: 6 }, 9],
      ['Forge tools', { Metal: 1, Stone: 2, Wood: 1 }, { Tools: 3 }, 9],
      ['Mine sulfur', {}, { Sulfur: 3 }, 12],
    ],
  },
  {
    title: 'Infirmary',
    group: 'Healthcare',
    icon: 'cross',
    cost: { Wood: 6, Cloth: 2, Herbs: 1 },
    recipes: [
      ['Gather herbs', {}, { Herbs: 4 }, 10],
      ['Prepare medicine', { Herbs: 2, Cloth: 1 }, { Medicine: 3 }, 9],
      ['Salvage cloth', {}, { Cloth: 4 }, 10],
    ],
  },
  {
    title: 'Farm',
    group: 'Provisions',
    icon: 'food',
    cost: { Wood: 6, Stone: 3 },
    recipes: [
      ['Harvest food', {}, { Food: 8 }, 12],
      ['Weave cloth', {}, { Cloth: 4 }, 9],
      ['Grow herbs', {}, { Herbs: 4 }, 9],
    ],
  },
  {
    title: 'Armoury',
    group: 'Weapons & ammunition',
    icon: 'shield',
    cost: { Metal: 6, Planks: 5, Tools: 2 },
    recipes: [
      ['Recover powder', { Scrap: 2, Sulfur: 1 }, { Gunpowder: 3 }, 12],
      ['Restock ammo', { Gunpowder: 1, Metal: 1 }, { Ammo: 6 }, 9],
      ['Restore weapons', { Metal: 2, Planks: 2, Tools: 1 }, { Weapons: 1 }, 14],
    ],
  },
]
import { populate, facilities, slug } from './catalog.mjs'
export const resources = populate(oldSectors, originalResources)
export const sectors = facilities
export const tech = {
  arms: [
    [
      'Field sights',
      { Weapons: 2, Tools: 4, Metal: 8, Ammo: 10 },
      45,
      'Guns reach 9 m, and hits stun for longer.',
    ],
    [
      'Precision optics',
      { Weapons: 4, Tools: 8, Metal: 16, Ammo: 24, Gunpowder: 6 },
      100,
      'Guns reach 12 m, and hits stun for longer still.',
    ],
    [
      'Elite arsenal',
      { Weapons: 6, Metal: 30, Tools: 16, Ammo: 50, Gunpowder: 12 },
      180,
      'Guns reach 16 m. One shot stops a whole group.',
    ],
  ],
  walls: [
    ['Stonework', { Stone: 20, Planks: 8, Tools: 4 }, 45, 'Unlock stone walls with a 4 m safe zone.'],
    [
      'Steel plating',
      { Stone: 36, Metal: 24, Tools: 10, Charcoal: 12 },
      100,
      'Unlock steel walls with a 6 m safe zone.',
    ],
    [
      'Citadel walls',
      { Stone: 60, Metal: 48, Planks: 30, Tools: 18 },
      180,
      'Unlock bastions with a 9 m safe zone.',
    ],
  ],
}
export const defences = [
  ['Build barricade', { Wood: 8, Stone: 3 }, {}, 8],
  ['Stone wall', { Stone: 12, Planks: 3 }, {}, 15],
  ['Steel wall', { Metal: 12, Tools: 3 }, {}, 22],
  ['Bastion', { Metal: 24, Stone: 18, Tools: 6 }, {}, 32],
]
export const wallNames = ['Unfortified', 'Timber', 'Stone', 'Steel', 'Bastion']
export const types = [
  'Chapel',
  'Farmhouse',
  'Manor',
  'Cottage',
  'Barn',
  'Store',
  'House',
  'Garage',
  'Lodge',
  'Mill',
]
export const title = (id, site) =>
  (sectors[site?.sector]?.title || typeOf(id)) + ' ' + String(id + 1).padStart(2, '0')
// Which buildings have zombies inside when the game begins, and how many.
export const nest = (id) => (id > 2 && id % 3 === 0 ? 1 + (id % 4) : 0)
export const typeOf = (id) => types[id === 0 ? 0 : 1 + ((id - 1) % 9)]
// What is lying about in each kind of building, and what might turn up when
// someone goes through every room.
export const finds = {
  Chapel: [{ Cloth: 4, Wood: 5, Medicine: 2 }, [{ Notes: 6 }, { Bandages: 4 }]],
  Farmhouse: [{ Food: 9, Herbs: 3, Water: 4, Tools: 1 }, [{ Tools: 2 }, { PlantBeds: 4 }, { Rations: 6 }]],
  Manor: [
    { Cloth: 5, Food: 5, Tools: 2, Medicine: 2 },
    [{ Weapons: 1, Ammo: 4 }, { Circuits: 4 }, { FineTools: 1 }],
  ],
  Cottage: [{ Food: 6, Cloth: 4, Herbs: 3, Bandages: 3 }, [{ Medkits: 2 }, { Medicine: 4 }, { Melee: 2 }]],
  Barn: [{ Wood: 14, Planks: 5, Tools: 1 }, [{ Fuel: 6 }, { Tools: 3 }, { Nails: 8, Panels: 2 }]],
  Store: [{ Food: 8, Water: 8, Crates: 2, Cloth: 2 }, [{ Medkits: 2 }, { Fuel: 6 }, { Rations: 8 }]],
  House: [{ Cloth: 5, Food: 5, Scrap: 5, Medicine: 2 }, [{ Beds: 2 }, { Circuits: 4 }, { Melee: 2 }]],
  Garage: [{ Scrap: 8, Metal: 5, Parts: 2, Fuel: 3 }, [{ Tools: 3 }, { Plates: 4 }, { Circuits: 4 }]],
  Lodge: [
    { Melee: 2, Ammo: 5, Food: 4, Cloth: 2 },
    [{ Weapons: 1, Ammo: 6 }, { Armour: 1 }, { Melee: 2, Rations: 4 }],
  ],
  Mill: [{ Planks: 6, Metal: 5, Stone: 6, Charcoal: 4 }, [{ Steel: 3 }, { Tools: 4 }, { Gunpowder: 5 }]],
}
// Broken furniture and loose stone, enough to make a start on a barricade.
const rubble = { Wood: 4, Stone: 3 }
const chance = (seed) => {
  const x = Math.sin(seed * 12.9898 + 4.1414) * 43758.5453
  return x - Math.floor(x)
}
// Bigger buildings hold more. Nobody else has dared to go through the ones with
// zombies in them, so those hold half as much again. `salt` differs by village.
export function loot(id, { size = 27, salt = 0, rooms = false } = {}) {
  const [plain, rare] = finds[typeOf(id)],
    scale = Math.sqrt(size / 27) * (nest(id) ? 1.5 : 1),
    out = {}
  Object.entries(plain).forEach(([k, n], i) => {
    const m = n * scale * (0.7 + 0.6 * chance(salt + id * 17 + i * 5)) * (rooms ? 0.5 : 1)
    if (Math.round(m)) out[k] = Math.round(m)
  })
  if (!rooms) for (const [k, n] of Object.entries(rubble)) out[k] = Math.max(out[k] || 0, n)
  if (rooms && (nest(id) || chance(salt + id * 31) < 0.6))
    for (const [k, n] of Object.entries(rare[Math.floor(chance(salt + id * 7 + 3) * rare.length)]))
      out[k] = (out[k] || 0) + n
  return out
}
// Whether a kind of building usually holds something, or might.
export const holds = (id, good) => {
  const [plain, rare] = finds[typeOf(id)]
  return good in plain ? 2 : rare.some((bag) => good in bag) ? 1 : 0
}
// 'food, herbs and tools', for a building nobody has looked in yet.
export const likely = (id) => {
  const list = Object.keys(finds[typeOf(id)][0]).map((k) => slug(k).toLowerCase().replace('melee', 'weapons'))
  return list.slice(0, -1).join(', ') + ' and ' + list.at(-1)
}
export const describe = (bag) =>
  Object.entries(bag)
    .filter(([, n]) => n > 0)
    .map(([name, n]) => n + ' ' + (n === 1 ? slug(name).replace(/([^s])s$/, '$1') : slug(name)).toLowerCase())
    .join(', ')
export const shortage = (stock, cost) =>
  Object.fromEntries(
    Object.entries(cost)
      .filter(([k, n]) => (stock[k] || 0) < n)
      .map(([k, n]) => [k, n - (stock[k] || 0)]),
  )
export const researchFor = (sector) => (sector === 0 ? 'walls' : sector === 4 ? 'arms' : null)
export const clock = (tick) =>
  [Math.floor(tick / 36000), Math.floor(tick / 600) % 60, Math.floor(tick / 10) % 60]
    .map((v) => String(v).padStart(2, '0'))
    .join(':')
// Everyone needs a meal and a drink this often. Rations last twice as long.
export const MEAL = 1200
// How full somebody is, from 1 down to 0. The bar empties a whole MEAL after
// the next one was due, and only then does going without start to hurt.
export const fed = (due, t) => Math.max(0, Math.min(1, ((due ?? t) + MEAL - t) / (2 * MEAL)))
export const mealsIn = (stock) => (stock.Food || 0) + 2 * (stock.Rations || 0)
// How close two walled buildings must be to share one fence. Far enough to reach
// over a road.
export const JOIN = 18
export function neighbours(buildings) {
  return buildings.map((b) =>
    buildings.filter((q) => b !== q && Math.hypot(b.x - q.x, b.y - q.y) <= JOIN).map((q) => q.id),
  )
}
export function forts(sites, near) {
  const result = [],
    seen = new Set()
  for (let i = 0; i < sites.length; i++)
    if (sites[i].wall && !seen.has(i)) {
      const ids = [i]
      seen.add(i)
      for (const id of ids)
        for (const j of near[id])
          if (sites[j].wall && !seen.has(j)) {
            ids.push(j)
            seen.add(j)
          }
      result.push(ids)
    }
  return result
}
import { TICK, ZOMBIES } from './layout.mjs'
const lightTicks = (10 * 60000) / TICK,
  darkTicks = (7 * 60000) / TICK,
  cycle = lightTicks + darkTicks
// Preserve the old 08:00-based clock without changing any job or combat deadlines.
export function legacyOffset(t) {
  const elapsed = 120 + Math.floor(t / 5),
    minute = elapsed % 1440
  return (
    Math.floor(elapsed / 1440) * cycle +
    (minute < 840
      ? Math.ceil((minute * lightTicks) / 840)
      : lightTicks + Math.ceil(((minute - 840) * darkTicks) / 600)) -
    t
  )
}
export function populationLimit(level, t, offset = 0) {
  return Math.min(ZOMBIES, levels[level].zombies + levels[level].growth * Math.floor((t + offset) / cycle))
}
// Monotonic minutes since the first 06:00. Daylight and night have different rates.
export function gameMinutes(t, offset = 0) {
  const elapsed = t + offset,
    phase = elapsed % cycle
  return (
    1440 * Math.floor(elapsed / cycle) +
    (phase < lightTicks ? (phase * 840) / lightTicks : 840 + ((phase - lightTicks) * 600) / darkTicks)
  )
}
export function daytime(t, offset = 0) {
  const elapsed = t + offset
  const minutes = 360 + Math.floor(gameMinutes(t, offset)),
    hour = (minutes % 1440) / 60
  return {
    hour,
    night: hour >= 20 || hour < 6,
    label:
      'Day ' +
      (1 + Math.floor(elapsed / cycle)) +
      ' · ' +
      String(Math.floor(hour)).padStart(2, '0') +
      ':' +
      String(minutes % 60).padStart(2, '0'),
  }
}
