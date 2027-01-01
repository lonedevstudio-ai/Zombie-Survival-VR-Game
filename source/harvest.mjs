// What the land gives. Every tree, rock and patch of crops on the map is a spot
// that somebody can be sent to. It is used up, leaves a trace, and grows back
// over a game day. Food is the exception: wild crops are picked once and then
// gone for good, so in the end everybody eats what the farms grow. `s.cut` holds when each was last used, and `s.wanted` the
// ones the player has asked for.
export const DAY = 10200
// A time that never comes, for what does not grow back.
const NEVER = 1e15
// On the map a spot is pointed at like a building, with numbers from here up.
export const SPOT = 1000
// And the signpost at the way in to each place, from here.
export const PLACE = 4000
export const kinds = {
  tree: ['Tree', 'Wood', 6, 6, 'Chop it down', 'Chopping down a tree', 'Stump', 'wood'],
  rock: ['Rocks', 'Stone', 5, 8, 'Break them up', 'Breaking up rocks', 'Broken rocks', 'iron'],
  crop: ['Crops', 'Food', 8, 7, 'Harvest them', 'Harvesting crops', 'Bare earth', 'search'],
  herb: ['Wild herbs', 'Herbs', 4, 5, 'Pick them', 'Picking herbs', 'Picked bushes', 'search'],
  spring: ['Spring', 'Water', 10, 5, 'Draw water', 'Drawing water', 'Dry spring', ''],
  scrap: [
    'Scrap heap',
    'Scrap',
    6,
    7,
    'Pick through it',
    'Picking through scrap',
    'Picked-over heap',
    'iron',
  ],
  metal: [
    'Old machine',
    'Metal',
    3,
    8,
    'Take it apart',
    'Taking a machine apart',
    'Stripped machine',
    'iron',
  ],
  cloth: ['Old tent', 'Cloth', 3, 5, 'Cut it up', 'Cutting up a tent', 'Bare tent poles', 'search'],
  planks: ['Stacked planks', 'Planks', 4, 5, 'Collect them', 'Collecting planks', 'Empty stack', 'wood'],
  tools: ['Tool chest', 'Tools', 2, 5, 'Empty it', 'Emptying a tool chest', 'Empty chest', 'search'],
  // These are only found out in the country, each in the places it belongs.
  girders: ['Steel girders', 'Metal', 8, 9, 'Cut them up', 'Cutting up girders', 'Bare trestles', 'iron'],
  bricks: ['Pallet of bricks', 'Stone', 8, 6, 'Load them up', 'Loading bricks', 'Empty pallet', 'search'],
  fuel: ['Fuel drums', 'Fuel', 5, 6, 'Siphon them', 'Siphoning fuel', 'Empty drums', 'search'],
  car: ['Wrecked car', 'Scrap', 9, 8, 'Strip it', 'Stripping a car', 'Bare shell', 'iron'],
  ambulance: [
    'Ambulance',
    'Medicine',
    5,
    6,
    'Search it',
    'Searching an ambulance',
    'Empty ambulance',
    'search',
  ],
  patrol: ['Police car', 'Ammo', 10, 6, 'Search it', 'Searching a police car', 'Empty police car', 'search'],
  signal: ['Traffic lights', 'Circuits', 2, 7, 'Take the wiring', 'Taking out wiring', 'Dead lights', 'iron'],
  coal: ['Coal seam', 'Charcoal', 6, 8, 'Dig it out', 'Digging coal', 'Worked-out seam', 'iron'],
  sulfur: ['Sulfur seam', 'Sulfur', 5, 8, 'Dig it out', 'Digging sulfur', 'Worked-out seam', 'iron'],
  reeds: ['Reeds', 'Cloth', 3, 5, 'Cut them', 'Cutting reeds', 'Cut reeds', 'search'],
}
// What several of them are called.
const several = {
  tree: 'trees',
  rock: 'rocks',
  crop: 'patches of crops',
  herb: 'patches of herbs',
  spring: 'springs',
  scrap: 'scrap heaps',
  metal: 'old machines',
  cloth: 'old tents',
  planks: 'stacks of planks',
  tools: 'tool chests',
  girders: 'stacks of girders',
  bricks: 'pallets of bricks',
  fuel: 'lots of fuel drums',
  car: 'wrecked cars',
  ambulance: 'ambulances',
  patrol: 'police cars',
  signal: 'traffic lights',
  coal: 'coal seams',
  sulfur: 'sulfur seams',
  reeds: 'reed beds',
}
for (const [kind, [title, good, n, sec, order, label, rest, sound]] of Object.entries(kinds))
  kinds[kind] = { title, good, n, sec, order, label, rest, sound, once: kind === 'crop', many: several[kind] }
// Somebody has just used one up.
export const use = (s, p, tick) => (s.cut[p.key] = kinds[p.kind].once ? NEVER : tick)
export const kindOf = (good) => Object.values(kinds).find((k) => k.good === good)
// Every kind of spot that gives it. Metal is in old machines and in girders.
export const kindsOf = (good) => Object.keys(kinds).filter((k) => kinds[k].good === good)
// How far one has grown back, from 0 to 1.
export const growth = (s, key, tick) =>
  s.cut?.[key] === undefined ? 1 : Math.max(0, Math.min(1, (tick - s.cut[key]) / DAY))
export const grown = (s, key, tick) => growth(s, key, tick) >= 1
export const worker = (s, key) => s.jobs.findIndex((j) => j?.op === 'gather' && j.spot === key)
// The name, state and next move for whatever is being pointed at.
export function survey(s, spot, tick, names) {
  const kind = kinds[spot.kind],
    g = growth(s, spot.key, tick),
    who = worker(s, spot.key),
    hours = Math.ceil((1 - g) * 24)
  return {
    title: g < 1 ? kind.rest : kind.title,
    icon: g < 1 ? (kind.once ? 'farm' : 'clock') : null,
    good: kind.good,
    tint: g < 1 ? '#a7b6ae' : '#61edce',
    tone: '',
    rank: '',
    line:
      g < 1
        ? kind.once
          ? 'Gone for good. Farms grow more'
          : 'Back in ' + hours + (hours === 1 ? ' hour' : ' hours')
        : who >= 0
          ? names[who] + ' is on it. Press to stop'
          : s.wanted?.includes(spot.key)
            ? 'Waiting for someone. Press to cancel'
            : kind.order + ' for ' + kind.n + ' ' + kind.good.toLowerCase(),
  }
}
