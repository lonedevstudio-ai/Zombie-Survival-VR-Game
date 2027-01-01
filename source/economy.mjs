// Shared by the simulation and the flat / immersive menus.
// What one bite takes on the first day, before the level and the night count.
export const BITE_DAMAGE = 15
export const levels = {
  // sight: how far a zombie can see. growth: how many more may roam each dawn.
  // gap: ticks before a fallen zombie is replaced on the first day. dusk: ticks
  // for the streets to fill up after dark. armed: people who set out with a weapon.
  Easy: { people: 5, zombies: 8, speed: 1, damage: 1, sight: 16, growth: 4, gap: 1200, dusk: 3000, armed: 2 },
  Normal: {
    people: 8,
    zombies: 24,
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
    speed: 1.2,
    damage: 1.25,
    sight: 21,
    growth: 5,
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
export const names =
  'Mae Arthur Jude Priya Finn Nina Cal Rosa Ezra Bea Tom Ada Mo Kim Ash Pat Lucy Lin Jay Sam Eli Vic Robin Ali Anya Joel Ben Sky Gus Mel Dan Jo Leo Ian Eve Kit Zoe Owen Isla Hugo Tara Reed Nora Omar Ivy Seth Lena Kofi Ruth Theo Hana Cole Maya Luis Greta Dev Faye Abel Yara Finch Cleo Ravi Edie Bram Tess Nico Wren Amir Della Ross Suki Otis Lola Jonah Petra Ken Ines Miles Rhea Tariq Fern Alec Mina Cyrus Joan Hector Lara Idris Opal Dean Yuki Boris Kaya Neil Iris Emil Dora Rory Salma Felix Peg Anton Bess Kwame Jess Viktor Alma Dale Noor Curtis Myra Levi Gwen Tomas Elsa Hank Zara Ned Freya Paulo Vera Craig Lila Mateo Hope Ivan Thea Rex Nadia Clive Pearl Sven Asha Gil Marta Duke Sana Barney Willa Rashid Coral Lars Etta Marco Bella Enzo Jade Stan Aisha Ralph June Milo Farah Doug Skye Andre Heidi Roman Lottie Basil Ximena Glen Olga Tyrone Daisy Karim Trudy Axel Carmen Wade Mabel Hiro Selma Ferdy Ruby Conor Nell Jamal Agnes Piers Violet Sergei Dawn Luca Hazel Imran Bonnie Clark Tilda Yusuf Flora Dex Polly Malik Rowan Sylvie Brock Kira Gareth Maud'.split(
    ' ',
  )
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
import { places, FIRST, isPlot } from './zones.mjs'
export const resources = populate(oldSectors, originalResources)
export const sectors = facilities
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
// There is only one hospital, so that needs no number. There are nine barns.
const alone = (id) => places[id - FIRST] && places.filter((p) => p.type === typeOf(id)).length === 1
export const title = (id, site) => {
  const work = sectors[site?.sector]?.title
  if (!work && alone(id)) return typeOf(id)
  return (work || (site?.camp ? 'Camp' : typeOf(id))) + ' ' + String(id + 1).padStart(2, '0')
}
// Which buildings have zombies inside when the game begins, and how many.
export const nest = (id) =>
  id >= FIRST ? places[id - FIRST]?.nest || 0 : id > 2 && id % 3 === 0 ? 1 + (id % 4) : 0
export const typeOf = (id) =>
  places[id - FIRST]?.type || (isPlot(id) ? 'Cabin' : types[id === 0 ? 0 : 1 + ((id - 1) % 9)])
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
  // Out in the country. The big ones hold several times this.
  'Ranger station': [
    { Herbs: 4, Cloth: 4, Medicine: 2, Rations: 2 },
    [{ Weapons: 1, Ammo: 6 }, { Bandages: 4 }, { Notes: 6 }],
  ],
  Sawmill: [{ Wood: 14, Planks: 8, Tools: 1 }, [{ FineTools: 1 }, { Panels: 3, Nails: 8 }, { Fuel: 6 }]],
  'Hunting cabin': [{ Melee: 2, Ammo: 6, Cloth: 3, Food: 4 }, [{ Weapons: 1, Ammo: 6 }, { Armour: 1 }]],
  'Fire lookout': [{ Notes: 4, Water: 4, Food: 3 }, [{ Circuits: 4 }, { Gear: 1 }]],
  Hospital: [
    { Medicine: 5, Bandages: 6, Medkits: 2, Cloth: 4, Disinfectant: 2 },
    [{ SurgicalKits: 3 }, { Antibiotics: 5 }, { Beds: 4, Treatments: 1 }],
  ],
  'Police station': [
    { Ammo: 12, Weapons: 1, Melee: 2 },
    [
      { Weapons: 2, Ammo: 10 },
      { Armour: 3, Ammo: 6 },
      { HeavyArmour: 1, Mods: 1 },
    ],
  ],
  'Office tower': [
    { Notes: 5, Circuits: 2, Cloth: 3, Water: 3 },
    [{ Data: 3 }, { Circuits: 6 }, { Beds: 2 }],
  ],
  'City flats': [
    { Cloth: 5, Food: 5, Water: 4, Medicine: 1, Scrap: 3 },
    [{ Beds: 3 }, { Medkits: 2 }, { Melee: 2 }, { Rations: 6 }],
  ],
  Supermarket: [
    { Food: 12, Water: 9, Rations: 3, Crates: 1 },
    [{ Rations: 10 }, { Medicine: 5 }, { Crates: 3 }],
  ],
  Shops: [{ Cloth: 6, Food: 4, Scrap: 3, Tools: 1 }, [{ Armour: 1 }, { FineTools: 2 }, { Medicine: 4 }]],
  'City hall': [{ Notes: 8, Cloth: 4, Water: 3 }, [{ Data: 4 }, { Circuits: 5 }, { Relays: 1 }]],
  'Petrol station': [{ Fuel: 9, Food: 3, Water: 3, Tools: 1 }, [{ Fuel: 14 }, { Parts: 5 }]],
  'Fire station': [
    { Water: 5, Cloth: 3, Tools: 2, Medkits: 1, Melee: 1 },
    [{ Armour: 2 }, { Melee: 3 }, { Parts: 4 }],
  ],
  'Half-built tower': [
    { Stone: 7, Planks: 6, Metal: 5, Tools: 1 },
    [{ Steel: 3 }, { Fittings: 4, Nails: 8 }, { Panels: 4 }],
  ],
  'Site office': [{ Notes: 5, Water: 3, Tools: 2 }, [{ Circuits: 3 }, { FineTools: 2 }]],
  'Tool store': [{ Nails: 6, Tools: 4, Fittings: 2 }, [{ FineTools: 2 }, { WallKits: 2 }, { RepairKits: 4 }]],
  Farmstead: [{ Food: 10, Water: 5, Herbs: 3, Cloth: 3 }, [{ PlantBeds: 4 }, { Rations: 8 }, { Melee: 2 }]],
  'Great barn': [{ Food: 12, Wood: 8, Planks: 4 }, [{ PlantBeds: 6 }, { Fuel: 8 }, { Tools: 4 }]],
  Greenhouse: [{ Food: 8, Herbs: 6, Water: 5 }, [{ PlantBeds: 6 }, { Herbs: 10 }]],
  'Quarry works': [{ Stone: 16, Metal: 4, Scrap: 4 }, [{ Steel: 2 }, { Gunpowder: 8 }, { Parts: 5 }]],
  'Quarry office': [{ Gunpowder: 4, Notes: 3, Tools: 2 }, [{ Gunpowder: 10 }, { Medkits: 2 }]],
  Boathouse: [{ Planks: 4, Cloth: 4, Fuel: 2, Tools: 1 }, [{ Filters: 3 }, { Fuel: 8 }]],
  'Fishing hut': [{ Food: 6, Water: 5, Cloth: 2 }, [{ Filters: 2 }, { Rations: 5 }]],
  'Flooded cottage': [
    { Cloth: 4, Scrap: 3, Medicine: 2 },
    [{ Notes: 8 }, { Medicine: 5 }, { Weapons: 1, Ammo: 4 }],
  ],
  // Put up by the player, and empty.
  Cabin: [{ Wood: 1 }, [{ Wood: 1 }]],
}
// What stands in each place when a game begins.
export function untouched(id, size = 27) {
  const p = places[id - FIRST]
  if (isPlot(id)) return { sector: -1, wall: 0, threat: 0, looted: true, stripped: true, absent: true }
  if (!p) return { sector: -1, wall: 0, threat: nest(id) }
  // Big places have room for more, and somewhere to sleep once they are yours.
  return {
    sector: -1,
    wall: 0,
    threat: p.nest,
    extra: Math.round(size * 0.7),
    sleeps: p.beds,
    people: p.people,
  }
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
    buildings
      .filter((q) => b !== q && !b.plot && !q.plot && Math.hypot(b.x - q.x, b.y - q.y) <= JOIN)
      .map((q) => q.id),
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
export const lightTicks = (10 * 60000) / TICK,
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
export function populationLimit(level, t, offset = 0, drawn = 0) {
  return Math.min(
    ZOMBIES,
    levels[level].zombies + levels[level].growth * Math.floor((t + offset) / cycle) + drawn,
  )
}
// A big settlement is louder, and draws more of them in from outside. Counted
// each dawn.
export const drawn = (people) => Math.floor(Math.max(0, people - 12) / 2)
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
