// Captions: what there is to hear in the village, in a few words, and where. They
// are made from what happens and not from what is played, so they are there with
// the sound off too.
import { title, names } from './economy.mjs'
import { zoneAt } from './zones.mjs'

// How much each matters, and how long before the same words may come again.
const kinds = {
  scream: [5, 7000],
  bite: [4, 9000],
  wall: [3, 15000],
  shot: [2, 10000],
  thunder: [2, 5000],
  blow: [1, 10000],
}
// At most this many at once, and never one on the heels of another.
export const MOST = 2
const STAY = 4500,
  GAP = 900,
  // How far off a building can be and still be what a place is called after.
  BESIDE = 14
const points = ['east', 'south east', 'south', 'south west', 'west', 'north west', 'north', 'north east']
export const way = (x, y) => points[Math.round((Math.atan2(y, x) / Math.PI) * 4 + 8) % 8]

export function captions(buildings) {
  const said = new Map()
  let lines = [],
    quiet = -Infinity
  function closest(x, y, s, reach, fits = () => true) {
    let best = reach,
      id = -1
    for (const b of buildings) {
      if (b.absent || s.sites[b.id]?.absent || !fits(s.sites[b.id])) continue
      const r = Math.hypot(b.x - x, b.y - y)
      if (r < best) {
        best = r
        id = b.id
      }
    }
    return id
  }
  // A place outside the village has a name. In it, which way from home will do.
  function towards(x, y, s) {
    const z = zoneAt(x, y)
    if (z.key !== 'village') return z.where
    const home = buildings[s.hub >= 0 ? s.hub : s.cache],
      [u, v] = [x - home.x, y - home.y]
    return Math.hypot(u, v) < 25 ? 'close to home' : 'to the ' + way(u, v)
  }
  function near(x, y, s) {
    const id = closest(x, y, s, BESIDE)
    return id < 0 ? towards(x, y, s) : 'near ' + title(id, s.sites[id])
  }
  const words = {
    shot: (x, y, s) => 'Gunfire ' + near(x, y, s),
    blow: (x, y, s) => 'Fighting ' + near(x, y, s),
    bite: (x, y, s, who) => names[who] + ' cries out ' + near(x, y, s),
    scream: (x, y, s) => 'A scream ' + towards(x, y, s),
    thunder: (x, y, s) => 'Thunder ' + towards(x, y, s),
    wall(x, y, s) {
      if (zoneAt(x, y).key === 'field') return 'Something is beating on the walls in the open field'
      const id = closest(x, y, s, 60, (q) => q.owned && q.wall)
      return 'Something is beating on ' + (id < 0 ? 'a wall' : 'the walls of ' + title(id, s.sites[id]))
    },
  }
  return {
    // `events` is as the village sends it: kind, x, y, angle, who and how far, over
    // and over. `patience` stretches how long the words stay.
    hear(events, s, now, patience = 1) {
      if (now < quiet) return
      let best = null
      for (let i = 0; i < events.length; i += 6) {
        const [kind, x, y, , who] = events.slice(i, i + 6),
          [rank, rest] = kinds[kind] || [0]
        if (!rank || rank <= (best?.rank || 0)) continue
        const text = words[kind](x, y, s, who)
        if (!(said.get(text) > now)) best = { rank, rest, text }
      }
      if (!best) return
      lines = lines.filter((l) => l.until > now)
      if (lines.length === MOST) {
        // Only something that matters more may push another off early.
        const least = lines.reduce((a, b) => (b.rank < a.rank ? b : a))
        if (least.rank >= best.rank) return
        lines = lines.filter((l) => l !== least)
      }
      lines.push({ rank: best.rank, text: best.text, until: now + STAY * patience })
      for (const [text, until] of said) if (until < now) said.delete(text)
      said.set(best.text, now + best.rest)
      quiet = now + GAP
    },
    lines: (now) => lines.filter((l) => l.until > now).map((l) => l.text),
    clear() {
      lines = []
      said.clear()
      quiet = -Infinity
    },
  }
}
