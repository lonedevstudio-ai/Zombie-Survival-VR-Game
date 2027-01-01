// Comfort and access without a browser: captions, the size of the text in the
// headset, and colours that can be told apart.
import assert from 'node:assert/strict'
import { m, start, fixture, site, msg, advance, buildings, spots } from './harness.mjs'
import { captions, way, MOST } from '../captions.mjs'
import { paintMenu, paintTag, paintFeed, paintCaptions, wear, WIDE, TAG, FEED } from '../hologram.mjs'
import { management } from '../management.mjs'
import { neighbours, sectors, names, title } from '../economy.mjs'
import { zoneOf } from '../zones.mjs'

// ------------------------------------------------------------------ captions
start()
const { s } = m,
  home = buildings[s.cache],
  ears = captions(buildings),
  at = (kind, x, y, who = 0) => [kind, x, y, 0, who, 0]
let now = 1000
const hear = (...events) => (ears.hear(events.flat(), s, (now += 1000)), ears.lines(now))
assert.deepEqual(ears.lines(now), [])
const farm = buildings.find((b) => !b.absent && b.id !== s.cache && b.id < 46)
assert.deepEqual(hear(at('shot', farm.x + 1, farm.y)), ['Gunfire near ' + title(farm.id, s.sites[farm.id])])
// The same again is held back, and nothing stays for ever.
assert.equal(hear(at('shot', farm.x + 1, farm.y)).length, 1)
now += 6000
assert.deepEqual(ears.lines(now), [])
assert.deepEqual(hear(at('shot', farm.x, farm.y)), [], 'not yet')
now += 12000
assert.equal(hear(at('shot', farm.x, farm.y)).length, 1, 'but once it has been quiet for a while')
now += 20000
// Which way, from home, and by name once it is out of the village.
assert.equal(way(0, -5), 'north')
assert.equal(way(5, 0), 'east')
assert.equal(way(-5, 5), 'south west')
const north = [home.x, Math.max(2, home.y - 40)]
if (home.y > 42) assert.deepEqual(hear(at('scream', ...north)), ['A scream to the north'])
now += 20000
const [l, t, r, b] = zoneOf.forest.at
assert.deepEqual(hear(at('thunder', (l + r) / 2, (t + b) / 2)), ['Thunder in the forest'])
now += 20000
// Whose walls, and who it is that cries out.
Object.assign(s.sites[s.cache], { owned: true, wall: 1, integrity: 50 })
assert.deepEqual(hear(at('wall', home.x + 9, home.y)), [
  'Something is beating on the walls of ' + title(s.cache, s.sites[s.cache]),
])
assert.match(hear(at('bite', home.x, home.y, 3)).at(-1), new RegExp('^' + names[3] + ' cries out near '))
// Two at most. What matters more pushes out what matters less, never the other way.
assert.equal(ears.lines(now).length, MOST)
assert(!hear(at('blow', 100, 100)).some((l) => /Fighting/.test(l)))
assert(hear(at('scream', 150, 20)).some((l) => /scream/.test(l)))
assert(ears.lines(now).length <= MOST)
// Whoever falls is in the messages already, and is not said twice.
ears.clear()
now += 60000
assert.deepEqual(hear(at('lost', 90, 90), at('fell', 90, 90)), [])
// A whole night of fighting is a couple of short lines, not a wall of words.
let shown = 0,
  last = ''
for (let n = 0; n < 600; n++) {
  const list = []
  for (const kind of ['shot', 'blow', 'wall', 'bite', 'scream', 'fell'])
    if ((n * 7 + kind.length) % 3) list.push(at(kind, 60 + ((n * 13) % 50), 50 + ((n * 7) % 40), n % 5))
  ears.hear(list.flat(), s, (now += 100))
  const lines = ears.lines(now)
  assert(lines.length <= MOST)
  assert.equal(new Set(lines).size, lines.length)
  for (const line of lines) assert(!/undefined|null|NaN|  /.test(line) && line.length < 64, line)
  if (lines.join() !== last) shown++
  last = lines.join()
}
assert(shown > 8 && shown < 90, shown + ' changes in a minute')
console.log('Captions say what and where, in turn, and never more than', MOST, 'at once')

// ---------------------------------------- big text in the headset, on every page
// About what a headset's own letters measure, as a share of their size.
const wide = (text) => {
  let n = 0
  for (const ch of text)
    n += /[ilj.,:'’|!]/.test(ch)
      ? 0.27
      : /[ frt()/-]/.test(ch)
        ? 0.35
        : /[mwMW@%…]/.test(ch)
          ? 0.86
          : /[A-Z]/.test(ch)
            ? 0.66
            : 0.56
  return n
}
let drawn = []
const canvas = () => {
  let font = ''
  return new Proxy(
    {},
    {
      set: (o, k, v) => (k === 'font' && (font = v), (o[k] = v), true),
      get: (o, k) =>
        k === 'measureText'
          ? (text) => ({ width: wide(text) * +/(\d+)px/.exec(font)[1] * (/^600/.test(font) ? 1.04 : 1) })
          : k === 'fillText'
            ? (text) => drawn.push(text)
            : k in o
              ? o[k]
              : () => {},
    },
  )
}
const near = neighbours(buildings)
const v = fixture()
sectors.forEach((f, k) => {
  const q = site(v, 5 + k * 3, k, 1 + (k % 4), { Wood: 9, Stone: 4, Food: 12, Water: 6, Fuel: 1 })
  if (k % 3 === 0) Object.assign(q, { residence: true, nursery: true })
})
site(v, 4, -1, 1, { Wood: 30, Stone: 8 })
v.s.routes.push({
  ...{ key: 901, id: 5, to: 8, good: 'Wood', target: 6, priority: 2 },
  once: false,
  vehicle: true,
  who: -1,
})
start(v)
msg({ command: { id: 5, op: 'recipe0', amount: 3, priority: 3 } })
msg({ command: { op: 'groups', n: 2 } })
advance(40)
const state = { s: structuredClone(m.s), tick: m.tick }
let mode, id, laying
const mgr = management({
  lay: (kind, tier) => (laying = { kind, tier }),
  refresh() {},
  select(i) {
    mode = 'building'
    id = i
    mgr.reset()
  },
  go: (next) => (mode = next),
  send() {},
})
const render = () =>
  mgr.render({ ...state, id, mode, near, buildings, health: () => 'Healthy', xr: true, spots, laying })
const queue = ['overview', 'quick'].map((mode) => ({ mode, id: -1, stack: [] })),
  met = new Map()
for (const page of ['crew', 'total', 'routes', 'sites'])
  queue.push({ mode: 'overview', id: -1, stack: [{ page, data: {} }] })
for (const id of [0, 4, 5, 8, 11, 14, 20, 23, 30, 41]) queue.push({ mode: 'building', id, stack: [] })
let count = 0
const seen = new Set()
while (queue.length) {
  const page = queue.shift(),
    visit = () => {
      ;({ mode, id, laying = {} } = page)
      mgr.reset(structuredClone(page.stack))
      return render()
    }
  const view = visit()
  if ((met.get(view.page) || 0) > 14) continue
  met.set(view.page, (met.get(view.page) || 0) + 1)
  for (const look of [{ text: 1 }, { text: 1.25, colours: true }, { text: 1.5, contrast: true }]) {
    wear(look)
    for (let n = 0, all = 1; n < all; n++) {
      drawn = []
      const out = paintMenu(canvas(), { ...view, canBack: true, canClose: true }, n),
        where = view.title + ' at ' + look.text + ', page ' + (n + 1)
      all = out.pages
      count++
      assert(out.height <= WIDE && out.height > 100, where + ' is ' + out.height + ' high')
      const cut = drawn.filter((l) => l.endsWith('…'))
      assert.deepEqual(cut, [], where + ' is cut short')
      out.rects.forEach((a, i) => {
        assert(a.x > -9 && a.x + a.w < WIDE + 9 && a.y > -9, where + ' ' + (a.row.label || a.row))
        assert(a.y + a.h < out.height + 9, where + ' runs off the glass: ' + (a.row.label || a.row))
        assert(a.h > 38 * look.text, 'too thin to hit: ' + (a.row.label || a.row))
        // A few pixels more than what is seen is allowed, to make it easier to hit.
        for (const b of out.rects.slice(i + 1))
          if (!(a.row === b.row))
            assert(
              Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) < 14 ||
                Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) < 14,
              where + ': ' + (a.row.label || a.row) + ' lies on ' + (b.row.label || b.row),
            )
      })
    }
  }
  view.rows.forEach((_, k) => {
    const r = visit().rows[k]
    if (!r.fn || r.kind === 'step') return
    r.fn()
    if (!['overview', 'building', 'quick'].includes(mode)) return
    const stack = structuredClone(mgr.pages()),
      key = JSON.stringify([mode, mode === 'building' ? state.s.sites[id].sector : '', stack.at(-1)])
    if (stack.length > 4 || seen.has(key)) return
    seen.add(key)
    queue.push({ mode, id, stack, laying })
  })
}
assert(met.size > 35, met.size + ' kinds of page')
// The tag over a roof and the lines of the feed, at their longest.
wear()
drawn = []
paintTag(canvas(), {
  title: 'Communications Centre 41',
  line: '38 HP. Hungry and thirsty. Taking metal plates to Construction Workshop 06',
  rank: 'III',
  tip: 'Press to see what is there, and who could go',
  icon: 'site',
  tone: 'bad',
})
paintFeed(canvas(), [
  { tone: 'warn', icon: 'moon', text: 'Night is close. The streets fill up, and zombies hit twice as hard' },
  { tone: 'bad', icon: 'zombie', text: 'A zombie is loose inside Communications Centre 41', go: true },
])
paintCaptions(canvas(), ['Something is beating on the walls of Construction Workshop 06'])
assert.deepEqual(
  drawn.filter((l) => l.endsWith('…')),
  [],
)
assert(TAG.height < 360 && FEED.most === 3)
console.log(count, 'sheets of glass at three sizes of text, with every word on them')

// ------------------------------------------------- colours that differ in lightness
const light = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const ratio = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05)
const { readFileSync } = await import('node:fs'),
  css = readFileSync(new URL('../style.css', import.meta.url), 'utf8')
for (const block of [/:root \{([\s\S]*?)\n\}/, /:root\[data-colours\] \{([\s\S]*?)\n\}/]) {
  const own = Object.fromEntries(
      [...block.exec(css)[1].matchAll(/--([\w-]+): (#\w{6})/g)].map((v) => [v[1], v[2]]),
    ),
    { good, warn, bad } = own
  for (const [a, b] of [
    [good, warn],
    [warn, bad],
    [good, bad],
  ])
    assert(ratio(a, b) > 1.15, a + ' and ' + b + ' are as light as each other')
}
console.log('Good, a warning and trouble differ in lightness in both sets of colours')
process.exit(0)
