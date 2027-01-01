// Where the main settlement could be: any building of the player's own, and any
// ring of walls in the open field that goes all the way round. The menu lists
// them, and the map lights them up, from the same few lines.
import { title } from './economy.mjs'
import { protectedSite } from './rules.mjs'
import { pitch } from './field.mjs'
import { within } from './yards.mjs'

// Each has a name and a middle. A ring has its outline as well, and `no` says why
// a place will not do. `at` is what the order needs for a ring with nobody in it.
export function choices(s, B) {
  const rings = (s.yards || []).filter((v) => v.field),
    out = []
  s.sites.forEach((q, id) => {
    if (!q.owned || q.absent) return
    const b = B[id],
      ring = rings.find((v) => v.ids.includes(id))
    out.push({
      id,
      title: title(id, q),
      x: b.x,
      y: b.y,
      tall: b.height || 5,
      line: ring?.line,
      safe: !!protectedSite(q),
      now: s.hub === id,
      no: '',
    })
  })
  for (const v of rings) {
    if (v.ids.length) continue
    const [l, t, r, b] = v.box,
      // The middle of an odd shape can lie outside it.
      mid = [(l + r) / 2, (t + b) / 2],
      [x, y] = within(v.line, ...mid) ? mid : heart(v)
    out.push({
      at: [x, y],
      title: 'Open field',
      x,
      y,
      tall: 3,
      line: v.line,
      safe: true,
      now: false,
      no: pitch(s.field, v) ? '' : 'No room for a camp. It takes two squares by two, kept clear',
    })
  }
  return out
}
// Somewhere well inside a ring, whatever its shape.
function heart({ line, box }) {
  for (const k of [0.25, 0.75, 0.12, 0.88, 0.06, 0.94])
    for (const m of [0.5, 0.25, 0.75, 0.12, 0.88, 0.06, 0.94]) {
      const at = [box[0] + (box[2] - box[0]) * k, box[1] + (box[3] - box[1]) * m]
      if (within(line, ...at)) return at
    }
  return [line[0][0], line[0][1]]
}
// The order that makes one of them home.
export const settling = (c) => (c.id === undefined ? { op: 'hub', at: c.at } : { op: 'hub', id: c.id })
