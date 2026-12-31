// What the land gives. Every tree, rock and patch of crops on the map is a spot
// that somebody can be sent to. It is used up, leaves a trace, and grows back
// over a game day. `s.cut` holds when each was last used, and `s.wanted` the
// ones the player has asked for.
export const DAY = 10200
// On the map a spot is pointed at like a building, with numbers from here up.
export const SPOT = 1000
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
}
for (const [kind, [title, good, n, sec, order, label, rest, sound]] of Object.entries(kinds))
  kinds[kind] = { title, good, n, sec, order, label, rest, sound }
export const kindOf = (good) => Object.values(kinds).find((k) => k.good === good)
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
    icon: g < 1 ? 'clock' : null,
    good: kind.good,
    tint: g < 1 ? '#a7b6ae' : '#61edce',
    tone: '',
    rank: '',
    line:
      g < 1
        ? 'Back in ' + hours + (hours === 1 ? ' hour' : ' hours')
        : who >= 0
          ? names[who] + ' is on it. Press to stop'
          : s.wanted?.includes(spot.key)
            ? 'Waiting for someone. Press to cancel'
            : kind.order + ' for ' + kind.n + ' ' + kind.good.toLowerCase(),
  }
}
