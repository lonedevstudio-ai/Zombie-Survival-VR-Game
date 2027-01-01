// Walk through every menu there is and press everything on it. Words must make
// sense, every button must do something, and the village must accept each order.
import { explain } from '../tips.mjs'
import assert from 'node:assert/strict'
import { m, step, start, advance, fixture, read, site, msg, buildings, spots, trees } from './harness.mjs'
import { management } from '../management.mjs'
import { screens } from '../screens.mjs'
import { neighbours, sectors, names } from '../economy.mjs'
import { defaults } from '../chronicle.mjs'
import { glyphs } from '../glyphs.mjs'
import { spans, visible } from '../rows.mjs'
import { pages } from '../hologram.mjs'
import { neutral } from '../laser.mjs'
import { vault } from '../saves.mjs'
import { toughness } from '../field.mjs'
import { PLOT } from '../zones.mjs'

const near = neighbours(buildings),
  canvas = { measureText: (t) => ({ width: t.length * 15 }) }
const kinds = {
  link: ['fn'],
  act: ['fn'],
  tile: ['fn'],
  toggle: ['fn'],
  stat: [],
  head: [],
  note: [],
  chips: [],
  pick: [],
  step: [],
}
const strange = /undefined|NaN|null|\[object|Infinity|·|—| ,|\.\.|  |,\.|^\s|\s$/
function check(screen, where) {
  const text = (t, what) => {
    assert.equal(typeof t, 'string', where + ' ' + what + ' ' + t)
    assert(!strange.test(t), where + ' ' + what + ': ' + t)
  }
  text(screen.title, 'title')
  if (screen.tabs) {
    assert(screen.tabs.filter((t) => t.on).length <= 1, where + ' tabs')
    for (const t of screen.tabs) assert(explain(t), where + ' tab ' + t.label)
  }
  assert(screen.title, where + ' has a title')
  text(screen.desc, 'desc')
  text(screen.foot, 'foot')
  assert(!screen.icon || glyphs[screen.icon], where + ' icon ' + screen.icon)
  for (const r of screen.rows) {
    assert(kinds[r.kind], where + ' kind ' + r.kind)
    text(r.label, 'label')
    text(r.sub, 'sub')
    if (r.tag !== undefined) text(r.tag, 'tag')
    if (r.icon) assert(glyphs[r.icon], where + ' icon ' + r.icon)
    // Anything that can be pressed says what it is, or can when it is rested on.
    if (screen.tabs && kinds[r.kind].length && r.icon && !r.sub && !/link|act|tile/.test(r.kind))
      assert(explain(r), where + ' has nothing to say about ' + r.label)
    for (const k of kinds[r.kind]) assert.equal(typeof r[k], 'function', where + ' ' + r.label)
    if (r.kind !== 'chips') assert(r.label, where + ' row without words')
    if (r.off) assert(r.sub, where + ' does not say why not: ' + r.label)
    const same = ['kind', 'label', 'sub', 'tag'],
      twin = (o) => o !== r && same.every((k) => o[k] === r[k])
    if (/act|link|toggle|pick/.test(r.kind)) assert(!screen.rows.some(twin), where + ' twice: ' + r.label)
    if (r.fill !== undefined) assert(r.fill >= 0 && r.fill <= 1.0001, where + ' ' + r.label + ' ' + r.fill)
    r.items?.forEach((i) => (text(i.text, 'chip'), assert(glyphs[i.icon], where + ' chip ' + i.icon)))
    if (r.options) {
      r.options.forEach((o) => text(o.text, 'choice'))
      assert(r.options.filter((o) => o.on).length <= 1)
    }
    if (r.kind === 'step') assert(r.less || r.more, where + ' ' + r.label + ' cannot move')
  }
  assert.equal(spans(screen.rows).length, screen.rows.length)
  JSON.stringify(visible(screen.rows))
  // In the headset every page has to fit on the glass.
  for (const page of pages(canvas, screen.rows, 760)) {
    const end = page.at(-1)
    if (page.length > 1) assert(end.y + end.h <= 760, where + ' overflows')
  }
}

// ------------------------------------------------------------ settlement menus
const orders = new Map()
// With a crowd, `few` is how many of them to open. One is much like another.
function crawl(state, xr, label, few = Infinity) {
  const seen = new Set()
  let mode, id, at, laying, shown
  const mgr = management({
    // What is in hand is part of the page.
    lay(kind, tier) {
      laying = { kind, tier }
    },
    focus: (key) => (shown = key),
    refresh() {},
    select(i) {
      mode = 'building'
      id = i
      mgr.reset()
    },
    go(next) {
      mode = next
    },
    send: (command) => orders.set(JSON.stringify(command), command),
  })
  const tick = state.tick
  const render = () =>
    mgr.render({
      s: state.s,
      id,
      mode,
      tick,
      near,
      buildings,
      health: () => 'Healthy',
      xr,
      spots,
      laying,
    })
  // A page is known by how it was reached: a start, then a stack of pages.
  const queue = [{ mode: 'overview', id: -1, stack: [] }]
  queue.push({ mode: 'quick', id: -1, stack: [] })
  // The tabs along the top.
  for (const page of ['crew', 'total', 'routes', 'sites'])
    queue.push({ mode: 'overview', id: -1, stack: [{ page, data: {} }] })
  state.s.sites.forEach((q, id) => q.absent || queue.push({ mode: 'building', id, stack: [] }))
  while (queue.length) {
    at = queue.shift()
    const visit = () => {
      ;({ mode, id, laying = {} } = at)
      mgr.reset(structuredClone(at.stack))
    }
    visit()
    const screen = render(),
      count = screen.rows.length
    check(screen, [label, at.mode, at.id, screen.page, screen.title].join(' / '))
    for (let n = 0; n < count; n++) {
      const row = screen.rows[n]
      for (const part of ['fn', 'quick', 'less', 'more', ...(row.options || []).keys()]) {
        visit()
        const live = render().rows[n]
        const fn =
          part === 'fn'
            ? live.fn
            : part === 'quick'
              ? live.quick?.fn
              : typeof part === 'number'
                ? live.options[part].fn
                : live[part]
        if (!fn || (part === 'fn' && live.kind === 'step')) continue
        fn()
        if (!['overview', 'building', 'quick'].includes(mode)) continue
        const stack = mgr.pages(),
          top = stack.at(-1)
        // Going round in circles is allowed for people, not for this test.
        const { op, who, good, key: item, k, n: bench, branch, lens, from } = top?.data || {},
          { show, span, role, crew, name } = top?.data || {}
        if (who >= few || (crew?.length === 1 && crew[0] >= few)) continue
        const key = JSON.stringify([
          ...[mode, id, top?.page, op, who, good, item, k, bench, branch, lens, from],
          ...[show, span, role, name, crew?.length, laying.kind, laying.tier],
        ])
        if (stack.length > 6 || seen.has(key)) continue
        seen.add(key)
        queue.push({ mode, id, stack: structuredClone(stack), laying })
        if (seen.size > 40000) throw Error('Menus never end')
      }
    }
  }
  assert(shown, label + ' never shows a place on the map')
  return seen.size
}
// A new village, a grown one with every kind of workplace, and one in trouble.
start()
const fresh = { s: structuredClone(m.s), tick: m.tick }
const v = fixture()
sectors.forEach((f, k) => {
  const q = site(v, 5 + k * 3, k, 1 + (k % 4), {
    Wood: 9,
    Stone: 4,
    Food: 12,
    Water: 6,
    Medicine: 2,
    Fuel: 1,
  })
  if (k % 3 === 0) Object.assign(q, { residence: true, nursery: true })
  if (k === 5) q.school = true
})
site(v, 4, -1, 1, { Wood: 30, Stone: 8 })
v.s.crew[1].home = 5
v.s.learned.construction2 = true
v.s.routes.push({
  key: 901,
  id: 5,
  to: 8,
  good: 'Wood',
  target: 6,
  priority: 2,
  once: false,
  vehicle: true,
  who: -1,
})
start(v)
msg({ command: { id: 5, op: 'recipe0', amount: 3, priority: 3 } })
msg({ command: { id: 8, op: 'recipe1', repeat: true } })
advance(60)
const grown = { s: structuredClone(m.s), tick: m.tick }
const w = read()
w.s.hp = w.s.hp.map((hp, i) => [0, 22, 60, 100, 100][i] ?? 100)
w.s.care[1] = { infected: true }
w.s.sites[5].integrity = 0
for (const q of w.s.sites) for (const k of ['Food', 'Water', 'Rations']) if (q.local[k]) q.local[k] = 0
w.s.drops = [{ key: 77, pos: [40, 40], good: 'Wood', cargo: 3, to: 8, t: 0 }]
start(w)
advance(30)
const trouble = { s: structuredClone(m.s), tick: 5700 }
// Two hundred people, some of them in trouble, and a base in the open field.
msg({
  start: true,
  active: true,
  level: 'Hard',
  buildings,
  trees,
  spots,
  settings: { ...defaults(), start: { people: 200 } },
})
const z = read()
z.s.hp = z.s.hp.map((hp, i) => (i % 9 === 4 ? 30 : i % 11 === 5 ? 55 : hp))
for (let i = 0; i < 200; i += 13) z.s.care[i] = { infected: true, treating: true }
for (const k of [2, 3]) z.s.learned['construction' + k] = true
z.s.charter.expand = 4
z.s.crews = { quarry: 5, forest: 12 }
z.s.groups = [
  { key: 1, members: Array.from({ length: 25 }, (_, i) => i) },
  { key: 2, members: [40, 41] },
]
site(z, 0, 0, 2, { Food: 300, Water: 300, Wood: 60, Stone: 40, Cloth: 20 })
z.s.hub = 0
const put = (keys, kind, more = {}) => {
  for (const key of keys)
    z.s.field.pieces[key] = { kind, tier: 1, hp: toughness(kind, 1), done: true, ...more }
}
put(['h3,3', 'h4,3', 'h5,3', 'h3,6', 'h5,6', 'v3,3', 'v3,4', 'v3,5', 'v6,3', 'v6,4', 'v6,5'], 'wall')
put(['h4,6'], 'gate', { want: ['gate', 2] })
put(['t3,3'], 'tower', { hp: 20 })
put(['c5,5'], 'tent')
put(['b3,4'], 'cabin', { site: PLOT })
put(['h9,9', 'h10,9'], 'wall', { done: false, hp: 0 })
Object.assign(z.s.sites[PLOT], { absent: false, owned: true, sleeps: 4, local: { Food: 5 } })
start(z)
advance(20)
assert(m.s.yards.some((v) => v.field) && m.s.hp.length === 200)
const crowd = { s: structuredClone(m.s), tick: m.tick }
for (const [label, state] of Object.entries({ fresh, grown, trouble, crowd }))
  for (const xr of [false, true]) {
    const n = crawl(state, xr, label + (xr ? ' headset' : ''), label === 'crowd' ? 3 : Infinity)
    assert(n > 200, label + ' only ' + n)
    console.log(label.padEnd(8), xr ? 'headset' : 'page   ', n, 'menus')
  }
// Everything those menus can ask for is understood by the village.
let run = 0
for (const command of orders.values()) {
  assert(command.op, JSON.stringify(command))
  if (run++ % 60 === 0) start(structuredClone(v))
  msg({ command })
  if (run % 7 === 0) step()
}
advance(200)
assert(m.frame.people.every(Number.isFinite))
console.log(orders.size, 'different orders accepted')

// ---------------------------------------------------------------- system menus
const store = new Map(),
  saves = vault(() => ({
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, t) => store.set(k, t),
    removeItem: (k) => store.delete(k),
  }))
start()
msg({ save: true })
for (const filled of [0, 1, 5])
  for (const presenting of [false, true])
    for (const s of [null, grown.s]) {
      store.clear()
      const vaulted = vault(() => ({
        getItem: (k) => store.get(k) ?? null,
        setItem: (k, t) => store.set(k, t),
        removeItem: (k) => store.delete(k),
      }))
      for (const k of vaulted.keys.slice(0, filled)) vaulted.save(k, m.save || '{}', m.meta)
      const went = [],
        done = []
      const nothing =
        (name) =>
        (...a) =>
          done.push([name, ...a])
      const game = {
        prefs: {
          speed: 1,
          near: false,
          picture: 'auto',
          dwell: true,
          vibration: true,
          audio: { master: 75, effects: 0, people: 100, zombies: 50, ambience: 50, music: 35 },
        },
        saves: vaulted,
        go: (mode) => went.push(mode),
        speeds: [
          [0.5, '½×'],
          [1, '1×'],
          [2, '2×'],
          [3, '3×'],
        ],
        s,
        slot: vaulted.keys[0],
        lesson: 'start',
        scenario: defaults(),
        setup: {
          lasers: [neutral(), neutral()],
          watch: { side: 0, v: neutral() },
          axis: 0,
          side: 1,
          fine: true,
        },
        setupChanged: true,
        presenting,
        passthrough: true,
        mixed: presenting && filled === 1,
        around: 'room',
        headset: true,
        when: 'Day 2, 09:14',
        night: true,
        dawn: filled ? { when: 'Day 2, 06:01', people: 4, day: 1 } : null,
        saved: 'Your progress is saved.',
        audioStatus: () => 'Sound is on.',
        tune: (change) => change(game.setup),
      }
      for (const name of [
        'start',
        'load',
        'setSpeed',
        'inspect',
        'erase',
        'exportSave',
        'importSave',
        'learn',
        'resume',
        'sleep',
        'save',
        'quit',
        'leave',
        'setVolume',
        'testBell',
        'prefer',
        'surround',
        'setScenario',
        'resetSetup',
        'keepSetup',
        'again',
        'rewind',
      ])
        game[name] = nothing(name)
      const render = screens(game)
      const modes = [
        'home',
        'new',
        'load',
        'slot',
        'delete',
        'options',
        'comfort',
        'sound',
        'headset',
        'difficulty',
        'population',
        'guide',
        'adjust',
        'laser',
        'watch',
        ...(s ? ['pause', 'lost'] : []),
      ]
      for (const mode of modes) {
        const screen = render(mode)
        check(screen, [filled, presenting, mode].join(' / '))
        for (const r of screen.rows)
          for (const fn of [r.fn, r.less, r.more, ...(r.options || []).map((o) => o.fn)]) {
            const n = went.length + done.length
            fn?.()
            // Steppers for the dot and watch change the setup in place.
            if (fn && !['laser', 'watch'].includes(mode))
              assert(went.length + done.length > n, mode + ' ' + r.label + ' does nothing')
          }
      }
      for (const lesson of [
        ...['start', 'zombies', 'country', 'field', 'groups', 'weapons', 'mindset', 'scavenging'],
        ...['gathering', 'supplies', 'controllers', 'hands', 'screen'],
      ]) {
        game.lesson = lesson
        const screen = render('lesson')
        check(screen, 'lesson ' + lesson)
        assert(screen.rows.length > 2)
      }
      for (const mode of went)
        assert([...modes, 'pause', 'lost', 'lesson', ''].includes(mode), 'unknown menu ' + mode)
    }
assert(names.length >= 36)
console.log('Every title, option, save, help and alignment menu reads well and responds')
process.exit(0)
