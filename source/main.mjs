import * as T from './three.mjs'
import { MapGrab, SurfaceIndex } from './surface.mjs'
import { buildBoard, interiors, defences } from './board.mjs'
import { movingMarks } from './marks.mjs'
import { Crowd } from './crowd.mjs'
import { controllers, pointerControls } from './controls.mjs'
import { immersive } from './xr.mjs'
import { habitat } from './habitat.mjs'
import { SPOT, survey } from './harvest.mjs'
import { governor } from './quality.mjs'
import { makeRenderer } from './flat.mjs'
import { neutral } from './laser.mjs'
import { setupPages } from './readout.mjs'
import { soundscape, volumes } from './sound.mjs'
import { daytime, neighbours, names } from './economy.mjs'
import { defaults as scenarioDefaults } from './chronicle.mjs'
import { management, lists } from './management.mjs'
import { explain, placeTip, badgeTip } from './tips.mjs'
import { hoverTips } from './hints.mjs'
import { W, H, U } from './layout.mjs'
import { screens } from './screens.mjs'
import { pagePanel } from './panel.mjs'
import { status, warnings, nextStep, profile, plural, words } from './advice.mjs'
import { svgGlyph, goodIcon } from './glyphs.mjs'
import { vault } from './saves.mjs'

const $ = (id) => document.getElementById(id),
  params = new URLSearchParams(location.search),
  write = (node, value) => {
    if (node.textContent !== value) node.textContent = value
  }
for (const b of document.querySelectorAll('[data-icon]'))
  if (b.tagName === 'BUTTON') b.prepend(svgGlyph(b.dataset.icon))

// ---------------------------------------------------------------- the picture
const view = $('view'),
  scene = new T.Scene(),
  desktop = new T.OrthographicCamera(),
  closeup = new T.OrthographicCamera(),
  head = new T.PerspectiveCamera(65, 1, 0.03, 160)
const renderer = makeRenderer(params.get('map') === '2d'),
  presenting = () => renderer.xr.isPresenting
view.append(renderer.domElement)
if (!renderer.flat) {
  renderer.xr.enabled = true
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.domElement.addEventListener('webglcontextlost', () =>
    notice(
      'The picture stopped. If the map stays blank, reload with ?map=2d on the end of the address.',
      true,
    ),
  )
  renderer.domElement.addEventListener('webglcontextrestored', () => notice('The picture is back.'))
}
scene.add(head, new T.HemisphereLight(0xf6fbff, 0x879daa, 1.9))
const sun = new T.DirectionalLight(0xffebdc, 2.3)
sun.position.set(-2, 4, 1)
scene.add(sun)
const board = buildBoard(),
  root = board.root,
  B = board.buildings,
  near = neighbours(B),
  interior = interiors(board),
  marks = movingMarks(board),
  walls = defences(board)
root.add(walls.mesh)
scene.add(root)
const grab = new MapGrab(root),
  index = new SurfaceIndex(root, board.colliders, 0.026),
  surroundings = habitat(scene)
const shadow = new T.Mesh(
  new T.PlaneGeometry(0.775, 0.585),
  new T.ShaderMaterial({
    vertexShader:
      'varying vec2 xy; void main(){xy=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:
      'varying vec2 xy;void main(){vec2 d=max(vec2(0.),abs(xy-.5)*vec2(.775,.585)-vec2(.266,.17));gl_FragColor=vec4(.008,.02,.018,.62*exp(-dot(d,d)*710.));}',
    depthWrite: false,
    transparent: true,
  }),
)
shadow.position.set(0.006, 0, -0.027)
root.add(shadow)

// ------------------------------------------------------------------ settings
const saves = vault(
  () => localStorage,
  () =>
    notice('This browser would not store your progress. Free some space, or save a copy as a file.', true),
)
const watchDefaults = () => ({ side: 0, v: [0, 0, 0, 0, 0, 0] })
const prefs = {
  speed: 1,
  vibration: true,
  dwell: true,
  near: false,
  picture: 'auto',
  watch: watchDefaults(),
  lasers: [neutral(), neutral()],
  ...saves.prefs(),
}
prefs.scenario ??= scenarioDefaults()
prefs.audio = { ...volumes, ...prefs.audio }
const speeds = [
  [0.5, '½×'],
  [1, '1×'],
  [2, '2×'],
  [3, '3×'],
]
if (!speeds.some(([n]) => n === prefs.speed)) prefs.speed = 1

// --------------------------------------------------------------------- state
let worker,
  crowd,
  s = null,
  tick = 0,
  gameTime = daytime(0),
  slot = '',
  mode = 'home',
  id = -1,
  paused = false,
  running = false,
  fallen = false,
  fortKey = '',
  saved = '',
  pendingSave = null,
  chosenSlot = '',
  lesson = 'start',
  scenario = structuredClone(prefs.scenario),
  setup = {
    lasers: structuredClone(prefs.lasers),
    watch: structuredClone(prefs.watch),
    axis: 0,
    side: 1,
    fine: true,
  },
  support = { vr: false, room: false },
  level = true
const trail = []

let noticeTimer
function notice(text, sticky = false) {
  clearTimeout(noticeTimer)
  $('notice').hidden = false
  $('notice').textContent = text
  if (!sticky) noticeTimer = setTimeout(() => ($('notice').hidden = true), 5500)
  vr?.say(text)
}
function embedded(code, name) {
  const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
  try {
    return new Worker(url, { name })
  } finally {
    URL.revokeObjectURL(url)
  }
}
const createWorker = () =>
  typeof EMBEDDED_AGENT_CODE !== 'undefined'
    ? embedded(EMBEDDED_AGENT_CODE, 'Alderwick AI')
    : new Worker(new URL('./worker.mjs', import.meta.url), { type: 'module', name: 'Alderwick AI' })
const createBank = () =>
  typeof EMBEDDED_SOUND_CODE !== 'undefined'
    ? embedded(EMBEDDED_SOUND_CODE, 'Village sounds')
    : new Worker(new URL('./synth.mjs', import.meta.url), { type: 'module', name: 'Village sounds' })
const audio = soundscape(prefs.audio, B, createBank)
// Unlock in the trusted event itself. Polled XR gamepad presses alone may
// not grant autoplay permission once the immersive session has started.
for (const event of ['pointerdown', 'touchend', 'click', 'keydown'])
  document.addEventListener(event, audio.wake, { capture: true, passive: true })

// ------------------------------------------------------------- starting a game
function start(level, key, save) {
  if (!key) return go('load')
  audio.wake()
  $('notice').hidden = true
  worker = createWorker()
  slot = key
  paused = fallen = false
  fortKey = ''
  saved = ''
  worker.onerror = () =>
    notice('The village stopped working. Reload the page to carry on from your last save.', true)
  crowd = new Crowd(root, worker, report)
  marks.attach(crowd)
  scenario = structuredClone(save?.s.settings || prefs.scenario)
  worker.postMessage({
    start: true,
    level,
    trees: board.trees,
    spots: board.spots.map(({ key, kind, x, y, r }) => ({ key, kind, x, y, r })),
    buildings: B,
    save,
    settings: scenario,
  })
  pointer.home()
  hands.start()
  document.body.classList.remove('opening')
  go('')
  resize()
  if (presenting() && !prefs.met) {
    prefs.met = true
    saves.keep(prefs)
    vr.say(
      hands.hands.some((h) => h.bare)
        ? 'Pinch on a roof to open it. Tap your watch for the menu'
        : 'Pull the trigger on a roof to open it. Press B for the menu',
      15000,
      'hand',
    )
  }
}
function load(k) {
  const save = saves.load(k)
  if (!save?.s) return notice('That game could not be opened.')
  start(save.s.level, k, save)
}
// The simulation has news. Positions come every tick, the rest less often.
function report(d) {
  tick = d.tick
  const before = s?.hp
  if (d.s) s = d.s
  if (!s) return
  if (d.save) keepSave(d)
  if (d.exiting)
    return saves.failed
      ? notice('Not saved, so the game is still open. Save a copy as a file first.', true)
      : close()
  gameTime = daytime(tick, s.clockOffset)
  audio.update(d, gameTime.night)
  if (d.frame) marks.move(d.frame.people)
  if (!d.s) return
  marks.update(s, tick)
  board.tend(s, tick)
  board.develop(s)
  if (!s.hp.some(Boolean) && !fallen) {
    fallen = paused = true
    go('lost')
  } else if (before) mourn(before)
  buildWalls()
  headUp(d)
  draw()
}
// Losing someone should never pass unnoticed.
function mourn(before) {
  const lost = s.hp.flatMap((hp, i) => (!hp && before[i] > 0 ? [names[i]] : []))
  if (!lost.length) return
  notice(
    lost.length === 1
      ? lost[0] + ' was killed'
      : lost.slice(0, -1).join(', ') + ' and ' + lost.at(-1) + ' were killed',
  )
  audio.cue('alert')
}
const worn = () => renderer.xr.getSession()?.visibilityState === 'visible'
function keepSave(d) {
  // In a headset, wait for the gap after the next picture. Once it has been
  // taken off there is no next picture, so write straight away.
  if (presenting() && worn() && !d.exiting) pendingSave = d
  else storeSave(d)
}
function storeSave(d) {
  pendingSave = null
  saved = saves.save(slot, d.save, d.meta) ? 'Saved' : 'Not saved'
}
function buildWalls() {
  const key = JSON.stringify([
    s.yards,
    s.hub,
    s.drops.map((v) => v.key),
    s.sites.map((q) =>
      q.owned
        ? [
            q.wall,
            q.integrity > 0,
            q.sector,
            q.rank,
            q.mods,
            q.turbine,
            q.vehicle,
            q.residence,
            q.nursery,
            q.school,
            q.powered,
          ]
        : 0,
    ),
  ])
  if (key === fortKey) return
  fortKey = key
  walls.update(s)
}
// Leave the game and go back to the title.
function close() {
  if (pendingSave) storeSave(pendingSave)
  audio.reset()
  worker.onmessage = null
  crowd.dispose()
  worker = crowd = s = heard = null
  walls.update(null)
  title()
}
function title() {
  scenario = structuredClone(prefs.scenario)
  marks.hide()
  board.tend(null)
  board.develop(null)
  tick = 0
  gameTime = daytime(0)
  document.body.classList.add('opening')
  pointer.home()
  hands.start()
  go('home')
  resize()
}

// ---------------------------------------------------------------- time and play
const still = [
  'pause',
  'options',
  'headset',
  'guide',
  'lesson',
  'difficulty',
  'population',
  'sound',
  'lost',
  ...setupPages,
]
function active() {
  const hidden = presenting() ? !worn() : document.hidden
  if (hidden && pendingSave) storeSave(pendingSave)
  if (crowd) crowd.speed = prefs.speed
  running = !!worker && !paused && !hidden && !still.includes(mode)
  worker?.postMessage({ active: running, speed: prefs.speed })
  audio.enable(running, hidden, mode === 'sound')
  const b = $('toggle')
  if (b.dataset.now !== String(paused)) {
    b.dataset.now = paused
    b.replaceChildren(svgGlyph(paused ? 'play' : 'pause'), paused ? 'Resume' : 'Pause')
  }
  write($('pace').lastChild, speeds.find(([n]) => n === prefs.speed)[1])
}
function toggle() {
  if (!worker || fallen) return
  paused = !paused
  active()
  headUp()
  draw()
}
function setSpeed(n) {
  prefs.speed = n
  keepPrefs()
}
function keepPrefs() {
  saves.keep(prefs)
  active()
  headUp()
  draw()
}
function bell() {
  if (mode === 'sound') return audio.bell(true)
  if (!running) return
  if (bellRest) return audio.cue('deny')
  worker.postMessage({ bell: true })
  audio.bell()
}
document.addEventListener('visibilitychange', () => {
  active()
  // The tab may never come back, so do not wait for the next autosave.
  if (document.hidden) worker?.postMessage({ save: true })
})

// ---------------------------------------------------------------- finding a menu
const settled = (m) => m === 'overview' || m === 'building' || m === 'quick'
function arrive(next, returning = false) {
  if (setupPages.includes(mode) || setupPages.includes(next)) {
    // Live edits are a preview until explicitly saved.
    setup.lasers = structuredClone(prefs.lasers)
    setup.watch = structuredClone(prefs.watch)
  }
  mode = next
  if (mode !== 'building' && !still.includes(mode)) id = -1
  interior.close()
  inspectRoom(false)
  board.highlight(mode === 'building' ? id : -1)
  pointer.clear()
  vr.reset()
  active()
  draw(returning)
  if (mode === 'building') reveal(id)
}
function go(next) {
  if (!next || next === 'home') trail.length = 0
  else if (mode) trail.push({ mode, id, pages: mgr.pages() })
  mgr.reset()
  arrive(next)
}
function select(i) {
  if (!s) return
  if (mode) trail.push({ mode, id, pages: mgr.pages() })
  mgr.reset()
  id = i
  arrive('building')
}
// Choosing a roof on the map starts afresh, so Back closes its menu instead of
// touring every roof looked at before it.
function choose(i) {
  if (i >= SPOT) return worker?.postMessage({ command: { op: 'gather', spot: i - SPOT } })
  if (mode === 'building') {
    if (id === i) return
    trail.length = 0
    mode = ''
  }
  select(i)
}
function visit(a) {
  if (a.who !== undefined || a.id === undefined) {
    go('overview')
    mgr.open(a.who !== undefined ? 'person' : a.page, a.who !== undefined ? { who: a.who } : {})
  } else {
    select(a.id)
    if (a.page) mgr.open(a.page)
  }
}
function back() {
  if (settled(mode) && mgr.back()) return
  const last = trail.pop()
  if (last) {
    id = last.id
    mgr.reset(last.pages)
    return arrive(last.mode, true)
  }
  if (!mode) return s && go('overview')
  go(worker ? '' : 'home')
}
function adjustments() {
  if (setupPages.includes(mode)) {
    while (setupPages.includes(mode)) back()
    return
  }
  go('adjust')
}

// ---------------------------------------------------------------- drawing a menu
const mgr = management({
  tab(pages) {
    trail.length = 0
    mode = 'overview'
    mgr.reset(pages)
    arrive('overview')
  },
  refresh: (returning = false) => {
    vr.reset()
    draw(returning)
  },
  select,
  go,
  send: (command) => worker?.postMessage({ command }),
})
const game = {
  prefs,
  saves,
  go,
  start,
  load,
  speeds,
  setSpeed,
  get s() {
    return s
  },
  get slot() {
    return chosenSlot
  },
  get lesson() {
    return lesson
  },
  get scenario() {
    return scenario
  },
  get setup() {
    return setup
  },
  get setupChanged() {
    return JSON.stringify([setup.lasers, setup.watch]) !== JSON.stringify([prefs.lasers, prefs.watch])
  },
  get presenting() {
    return presenting()
  },
  get passthrough() {
    return support.room
  },
  get headset() {
    return support.vr
  },
  // In AR the room can be swapped for the hellscape and back at any time.
  get mixed() {
    return presenting() && renderer.xr.getEnvironmentBlendMode() !== 'opaque'
  },
  get around() {
    return surroundings.group.visible ? 'hell' : 'room'
  },
  surround(kind) {
    surroundings.show(kind, level)
    draw()
  },
  get when() {
    return gameTime.label.replace(' · ', ', ')
  },
  get night() {
    return gameTime.night
  },
  get saved() {
    return saves.failed ? 'Your progress could not be saved.' : saved ? 'Your progress is saved.' : ''
  },
  inspect(k) {
    chosenSlot = k
    go('slot')
  },
  erase(k) {
    if (!saves.remove(k)) return notice('That game could not be deleted.')
    trail.length = 0
    mode = 'home'
    go('load')
  },
  exportSave(k) {
    const text = saves.text(k),
      v = saves.summary(k)
    if (!text) return
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
    a.download =
      'alderwick ' + v.level.toLowerCase() + ' ' + v.when.toLowerCase().replace(/[^a-z0-9]+/g, ' ') + '.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 4000)
    notice('Look for the file in your downloads.')
  },
  importSave: () => $('file').click(),
  learn(k) {
    lesson = k
    go('lesson')
  },
  resume() {
    paused = false
    go('')
  },
  sleep() {
    worker.postMessage({ command: { op: 'sleep' } })
    paused = false
    go('')
  },
  save() {
    worker.postMessage({ save: true })
    notice('Game saved.')
  },
  quit: () => worker.postMessage({ exiting: true }),
  leave: () => renderer.xr.getSession()?.end(),
  setVolume(k, v) {
    // Muting remembers how loud it was.
    if (k === 'master' && !v) prefs.audio.kept = prefs.audio.master
    prefs.audio[k] = v
    audio.previewSound(k)
    keepPrefs()
  },
  testBell() {
    audio.bell(true)
    draw()
  },
  audioStatus: audio.status,
  prefer(k, v) {
    prefs[k] = v
    if (k === 'near') vr.reset(true)
    keepPrefs()
  },
  setScenario(obj, k, v) {
    obj[k] = v
    prefs.scenario = structuredClone(scenario)
    worker?.postMessage({ settings: scenario })
    keepPrefs()
  },
  tune(change) {
    change(setup)
    draw()
  },
  resetSetup(beam) {
    if (beam) setup.lasers[setup.side] = neutral()
    else setup.watch = watchDefaults()
    draw()
  },
  keepSetup() {
    prefs.lasers = structuredClone(setup.lasers)
    prefs.watch = structuredClone(setup.watch)
    if (saves.keep(prefs)) back()
    else draw()
  },
}
const system = screens(game)
const page = pagePanel($('page'), {
  back: () => {
    audio.cue('back')
    back()
  },
  close: () => {
    audio.cue('back')
    go(worker ? '' : 'home')
  },
  used: () => audio.cue('press'),
})
function health(i) {
  if (!s.hp[i]) return 'Lost'
  const a = s.care[i]
  if (!a) return 'Healthy'
  if (a.hidden) return 'Hiding a bite'
  if (!a.route) return 'Hurt, and knows no base'
  if (!a.arrived) return 'Hurt, going home'
  return (
    (a.treating ? (a.treated ? 'Being treated' : 'Infected') : 'Being checked') +
    ', ' +
    Math.max(0, Math.ceil((a.until - tick) / 10)) +
    's'
  )
}
// In a headset the list something was chosen from stays on the left, and what was
// chosen is on the right. Without a list, that is the main menu.
const nameOf = (m, i, v) => [m, i, v.page, v.depth, m === 'lesson' ? lesson : ''].join('/')
const deepest = (pages, top) => pages.findLastIndex((v, i) => i < top && lists.has(v.page)) + 1
function companion(screen, ctx) {
  // Everybody on the left, and what to tell whoever was chosen on the right.
  if (mode === 'quick') {
    if (!mgr.pages().length) return
    const list = mgr.beside(ctx, [], () => mgr.reset())
    const chosen = list.rows.find((r) => r.kind === 'tile' && r.label === screen.title)
    if (chosen) chosen.chosen = true
    Object.assign(list, {
      canBack: false,
      canClose: !!worker,
      returning: true,
      id: nameOf('quick', -1, list),
    })
    return Object.assign(screen, { list, canClose: false })
  }
  const all = mgr.pages(),
    from = trail.at(-1)
  let pages = [{ page: 'sites', data: {} }],
    leave = () => (trail.length = 0)
  if (mode === 'overview') {
    if (all.length === 1 && lists.has(all[0].page)) return
    if (!all.length) {
      // Beside the main menu, whatever needs attention.
      const news = [{ page: 'history', data: {} }],
        view = mgr.beside(ctx, news, () => mgr.reset([...news]))
      return Object.assign(view, { list: screen, tabs: null, canBack: false, canClose: false })
    }
    pages = all.slice(0, deepest(all, all.length - 1))
    leave = () => {}
  } else if (from?.mode === 'overview') {
    const n = deepest(from.pages, from.pages.length)
    if (n) {
      pages = from.pages.slice(0, n)
      leave = () => trail.pop()
    }
  }
  const list = mgr.beside({ ...ctx, mode: 'overview', id: -1 }, pages, () => {
    leave()
    mode = 'overview'
    id = -1
    board.highlight(-1)
    mgr.reset([...pages])
  })
  const chosen = list.rows.find(
    (r) =>
      ['link', 'tile', 'act'].includes(r.kind) &&
      (r.label === screen.title || r.label.startsWith(screen.title + ',') || (r.tip ?? '') === screen.title),
  )
  if (chosen) chosen.chosen = true
  Object.assign(list, {
    canBack: false,
    canClose: !!worker,
    returning: true,
    id: nameOf('overview', -1, list),
  })
  return Object.assign(screen, { list, tabs: null, canClose: false })
}
function draw(returning = false) {
  if (mode && settled(mode) && !s) return
  let screen = null
  const ctx = { s, id, mode, tick, near, buildings: B, health, xr: presenting() }
  if (settled(mode)) screen = mgr.render(ctx)
  else if (mode) screen = system(mode)
  marks.follow(screen?.lit || [])
  if (screen) {
    inspectRoom(!!screen.inside)
    if (screen.inside) interior.show(id, s.sites[id])
    else interior.close()
    screen.id = nameOf(mode, id, screen)
    screen.name = mode
    screen.canBack = trail.length > 0 || !!screen.depth
    screen.canClose = !!worker
    screen.returning = returning
  }
  if (screen && presenting() && settled(mode)) {
    const pair = companion(screen, ctx)
    if (pair && pair !== screen) {
      pair.id = nameOf('overview', -1, pair)
      screen = pair
    }
  }
  // Nobody can see the page from inside the headset, so leave it alone.
  if (!presenting()) {
    document.body.classList.toggle('panel', !!screen)
    page.draw(screen)
  }
  vr.draw(
    screen,
    setupPages.includes(mode) ? { ...setup, mode, changed: game.setupChanged, failed: saves.failed } : null,
  )
}

// ----------------------------------------------------------- what is on the map
const goods = new Map()
let bellRest = 0,
  heard = null,
  posted = ''
function headUp(d) {
  if (!s) return
  const now = status(s, tick),
    alerts = warnings(s, tick).slice(0, 4),
    step = nextStep(s, near, B),
    bell = d?.bell || 0
  bellRest = bell ? 0 : d?.rest || 0
  // Something new and serious is worth a sound, once.
  const bad = alerts.filter((a) => a.tone === 'bad').map((a) => a.text)
  if (heard && bad.some((text) => !heard.includes(text))) audio.cue('alert')
  heard = bad
  vr.status({
    now,
    alerts,
    step,
    log: s.log[0],
    paused,
    speed: speeds.find(([n]) => n === prefs.speed)[1],
    sleeping: s.sleeping,
    bell,
    rest: bellRest,
  })
  if (!presenting()) strip(now, alerts.slice(0, 3), step, bell)
}
// The readings around the edge of the page.
function strip(now, alerts, step, bell) {
  const info = $('info')
  if (info.dataset.night !== String(now.night)) {
    info.dataset.night = now.night
    info.className = now.night ? 'night' : ''
    info.replaceChildren(
      svgGlyph(now.night ? 'moon' : 'sun'),
      document.createElement('span'),
      document.createElement('small'),
    )
  }
  write(info.children[1], now.label.replace(' · ', ', '))
  write(
    info.children[2],
    paused ? 'Paused' : s.sleeping ? 'Sleeping, 30× speed' : now.night ? 'Night, double damage' : '',
  )
  for (const g of now.goods) {
    let li = goods.get(g.key)
    if (!li) {
      li = document.createElement('li')
      li.dataset.tip = explain({ label: g.key, icon: g.icon })
      li.dataset.good = g.key
      li.append(svgGlyph(g.icon), document.createElement('span'))
      goods.set(g.key, li)
      $('goods').append(li)
    }
    li.className = g.tone || ''
    write(li.lastChild, String(g.n))
    li.setAttribute(
      'aria-label',
      g.n + ' ' + g.key.toLowerCase() + (words[g.tone] ? ', ' + words[g.tone] : ''),
    )
  }
  const count = $('count')
  if (!count.firstChild) count.append(document.createElement('b'), document.createElement('span'))
  write(
    count.firstChild,
    plural(now.people, 'survivor') + (s.young.length ? ' and ' + s.young.length + ' young' : ''),
  )
  write(count.lastChild, now.free + ' free, ' + plural(now.zombies, 'zombie'))
  const key = JSON.stringify(alerts)
  if (key !== posted) {
    posted = key
    $('alerts').replaceChildren(
      ...alerts.map((a) => {
        const b = document.createElement('button')
        b.type = 'button'
        b.className = a.tone
        b.append(svgGlyph(a.icon), a.text)
        b.onclick = () => {
          audio.cue('press')
          if (a.id !== undefined || a.who !== undefined || a.page) visit(a)
        }
        return b
      }),
    )
  }
  write(
    $('ring').lastChild,
    bell
      ? 'Bell ' + Math.ceil(bell / 10) + 's'
      : bellRest
        ? 'Rest ' + Math.ceil(bellRest / 10) + 's'
        : 'Ring bell',
  )
  $('ring').classList.toggle('resting', bellRest > 0)
  write($('hint'), mode ? '' : step && !step.busy ? 'Next: ' + step.text : s.log[0])
}

// ------------------------------------------------------------ pointing at the map
const hitPoint = new T.Vector3()
function target(ray) {
  const hit = index.trace(ray.ray, hitPoint)
  if (hit?.mesh === board.town) return board.buildingAt(hit.vertex)?.id
  if (hit?.mesh === board.land) return SPOT + board.spotAt(hit.vertex).key
}
// People are numbered from here up when they are pointed at.
const PERSON = 5000
// A few words on whatever is being pointed at.
function about(i) {
  if (i >= PERSON) {
    const who = i - PERSON,
      need = marks.badge(who),
      at = marks.place(who)
    return {
      title: names[who] + ', ' + s.crew[who].role,
      line: s.hp[who] + ' HP. ' + (s.crew[who].intent || s.jobs[who]?.label || health(who)),
      icon: need?.[0] || 'people',
      tint: need?.[1] || '#40ffde',
      tone: s.hp[who] > 70 ? '' : s.hp[who] > 35 ? 'warn' : 'bad',
      rank: '',
      tip: badgeTip[need?.[0]] || 'Bars: health, then food, then water.',
      at: at && { x: at[0], y: at[1], tall: 5 },
    }
  }
  if (i < SPOT) return { ...profile(s, i), tip: placeTip(s.sites[i], s.hub === i) }
  const p = survey(s, board.spots[i - SPOT], tick, names)
  return { ...p, icon: p.icon || goodIcon(p.good) }
}
function hover(ray, e) {
  const b = ray && s && (!mode || mode === 'building') && !presenting() ? target(ray) : undefined,
    label = $('label')
  if (b === undefined) {
    board.clearHover()
    label.hidden = true
    return
  }
  board.hover(0, b)
  // A finger covers what it points at, so only a mouse gets the name tag.
  label.hidden = e?.pointerType !== 'mouse'
  if (label.hidden) return
  const p = about(b)
  if (label.dataset.for !== p.title + p.line + p.tip) {
    label.dataset.for = p.title + p.line + p.tip
    const name = document.createElement('b'),
      line = document.createElement('span')
    name.textContent = p.title
    line.textContent = p.line
    label.replaceChildren(name, line)
    if (p.tip) {
      const tip = document.createElement('i')
      tip.textContent = p.tip
      label.append(tip)
    }
  }
  const r = view.getBoundingClientRect(),
    x = Math.min(e.clientX - r.left + 16, r.width - label.offsetWidth - 8),
    y = Math.max(8, e.clientY - r.top - label.offsetHeight - 14)
  label.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)'
}
function pick(ray) {
  if (!s) return
  const b = target(ray)
  if (b !== undefined) {
    audio.cue('press')
    choose(b)
  } else if (mode === 'building') go('')
}

// ----------------------------------------------- keeping the map beside the menu
// The camera slides and zooms so the map sits in whatever space is left.
const lens = { x: 0, y: 0, zoom: 1, to: { x: 0, y: 0, zoom: 1 }, unit: 1, w: 1, h: 1, freeW: 1, freeH: 1 }
const calm = matchMedia('(prefers-reduced-motion: reduce)')
let glide = null
function frameMap(now = false) {
  const w = view.clientWidth || 1,
    h = view.clientHeight || 1,
    panel = $('page')
  let right = w,
    bottom = h
  if (worker && !panel.hidden) {
    const a = panel.getBoundingClientRect(),
      v = view.getBoundingClientRect()
    if (a.width > v.width * 0.8) bottom = Math.max(90, a.top - v.top)
    else right = Math.max(120, a.left - v.left)
  }
  lens.freeW = right
  lens.freeH = bottom
  const covered = worker && (right < w || bottom < h)
  lens.to.x = right / 2 - w / 2
  lens.to.y = h / 2 - bottom / 2
  lens.to.zoom = covered
    ? T.MathUtils.clamp(Math.min(right / (0.62 / lens.unit), bottom / (0.44 / lens.unit)), 0.5, 1)
    : 1
  if (now || calm.matches) Object.assign(lens, lens.to)
}
function aimCamera(camera, zoom) {
  const cx = (-lens.x * lens.unit) / zoom,
    cy = (-lens.y * lens.unit) / zoom,
    hw = (lens.w * lens.unit) / 2,
    hh = (lens.h * lens.unit) / 2
  camera.left = cx - hw
  camera.right = cx + hw
  camera.top = cy + hh
  camera.bottom = cy - hh
  camera.zoom = zoom
  camera.updateProjectionMatrix()
}
function slide(dt) {
  const t = Math.min(1, 1 - Math.exp(-dt * 13))
  const moving =
    Math.abs(lens.to.x - lens.x) + Math.abs(lens.to.y - lens.y) + 400 * Math.abs(lens.to.zoom - lens.zoom) >
    0.3
  if (moving) for (const k of ['x', 'y', 'zoom']) lens[k] += (lens.to[k] - lens[k]) * t
  if (moving) aimCamera(desktop, lens.zoom)
  if (glide) {
    if (grab.count) glide = null
    else {
      root.position.lerp(glide, t)
      if (root.position.distanceTo(glide) < 0.0005) glide = null
    }
  }
}
// Bring a building into view if a menu or the edge of the screen hides it.
function reveal(i) {
  const b = B[i]
  if (!b || presenting()) return
  frameMap()
  root.updateMatrixWorld()
  const p = root.localToWorld(hitPoint.set((b.x - 96) * 0.003, (64 - b.y) * 0.003, b.height * 0.0015))
  const inView = p.clone().applyMatrix4(desktop.matrixWorldInverse),
    k = lens.to.zoom / lens.unit,
    x = inView.x * k,
    y = inView.y * k
  if (Math.abs(x) < lens.freeW / 2 - 40 && Math.abs(y) < lens.freeH / 2 - 40) return
  glide = root.position
    .clone()
    .sub(p.applyMatrix4(root.parent.matrixWorld.clone().invert()))
    .setZ(root.position.z)
  if (calm.matches) root.position.copy(glide)
}
function resize() {
  if (presenting()) return
  const w = view.clientWidth || 1,
    h = view.clientHeight || 1
  renderer.setSize(w, h)
  const span = worker
    ? Math.max((0.58 * h) / w / 0.92, 0.36 / Math.max(0.48, 1 - 200 / h))
    : w < 720
      ? 0.56
      : 0.51
  Object.assign(lens, { w, h, unit: span / h })
  desktop.near = 0.01
  desktop.far = 5
  desktop.position.set(0, renderer.flat ? 0 : -0.58, 1.12)
  desktop.up.set(0, renderer.flat ? 1 : 0, renderer.flat ? 0 : 1)
  desktop.lookAt(0, 0, 0)
  frameMap(true)
  aimCamera(desktop, lens.zoom)
  desktop.updateMatrixWorld()
  if (!worker) {
    root.position.set(w < 720 ? 0 : (0.21 * span * w) / h, w < 720 ? 0.165 : 0, 0)
    root.rotation.z = -0.32
    root.scale.setScalar(w < 720 ? 0.86 : 1.26)
  }
}
let inspect = false
function inspectRoom(flag) {
  if (inspect === flag) return
  inspect = flag
  pointer.clear()
  renderer.domElement.style.pointerEvents = flag ? 'none' : ''
}
const focus = new T.Vector3()
function inspectionCamera() {
  const b = B[id]
  closeup.copy(desktop)
  const extent = Math.hypot(b.w, b.h) * 0.003 * root.scale.x
  aimCamera(closeup, (0.72 * Math.min(lens.freeW, lens.freeH) * lens.unit) / extent)
  closeup.position.add(root.localToWorld(focus.set((b.x - 96) * 0.003, (64 - b.y) * 0.003, 0.003)))
  closeup.updateMatrixWorld()
  return closeup
}

// ---------------------------------------------------------------------- controls
const pointer = pointerControls(renderer.domElement, desktop, root, grab, pick, hover, () => [
  lens.freeW / lens.w - 1,
  1 - lens.freeH / lens.h,
])
const vr = immersive(scene, board, {
  look: () => ({
    mode,
    id,
    watch: setupPages.includes(mode) ? setup.watch : prefs.watch,
    lasers: setupPages.includes(mode) ? setup.lasers : prefs.lasers,
    setup: setupPages.includes(mode) ? { mode, side: setup.side } : null,
    dwell: prefs.dwell,
    near: prefs.near,
    live: !!s,
    xr: presenting(),
    vibration: prefs.vibration,
  }),
  describe: (i) => (s ? about(i) : null),
  // Who is under the dot, given a place on the map.
  person(point) {
    if (!s) return -1
    const at = root.worldToLocal(hitPoint.copy(point)),
      who = marks.near(at.x / U + W / 2, H / 2 - at.y / U)
    return who < 0 ? -1 : PERSON + who
  },
  cue: audio.cue,
  back,
  close: () => go(worker ? '' : 'home'),
  select: choose,
  visit,
  menu: () => (mode ? back() : go('overview')),
  bell,
  toggle,
  faster() {
    const i = speeds.findIndex(([n]) => n === prefs.speed)
    setSpeed(speeds[(i + 1) % speeds.length][0])
  },
})
// Everybody, and what to tell them. The Y button, or Y on a keyboard.
function quick() {
  if (!s) return
  audio.cue(mode === 'quick' ? 'back' : 'press')
  if (mode === 'quick') return go('')
  go('')
  go('quick')
}
const hands = controllers(scene, head, renderer, root, grab, index, bell, {
  map: () => !!s && !setupPages.includes(mode),
  menu: () => !!mode,
  vibrate: () => prefs.vibration,
  recenter: () => vr.reset(true),
  aim: vr.aim,
  adjust: adjustments,
  back() {
    audio.cue('back')
    if (mode || !s) return back()
    // Survivors come up first. B again goes back to the rest of Settlement.
    go('overview')
    mgr.open('crew')
  },
  quick,
  turnPage: vr.turnPage,
  carry: vr.carry,
  frame: vr.frame,
  hidePointers: vr.hidePointers,
})
hoverTips()
$('ring').onclick = bell
$('toggle').onclick = toggle
$('pace').onclick = () => {
  const i = speeds.findIndex(([n]) => n === prefs.speed)
  setSpeed(speeds[(i + 1) % speeds.length][0])
}
$('base').onclick = () => (mode === 'overview' && !trail.length ? go('') : (go(''), go('overview')))
$('settings').onclick = () => (mode === 'pause' ? go('') : (go(''), go('pause')))
$('file').onchange = async (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  if (file.size > 4e6) return notice('That file is too big to be an Alderwick save.')
  const { k, error } = saves.restore(await file.text())
  if (error) return notice(error)
  notice('Added to slot ' + (saves.keys.indexOf(k) + 1) + '.')
  draw()
}
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
  if (e.key === 'Escape') {
    if (mode) back()
    else if (worker) go('pause')
    return
  }
  // Space and Enter already press whatever button has the focus.
  if (!worker || (e.key === ' ' && document.activeElement?.closest?.('button'))) return
  const key = e.key.toLowerCase(),
    speed = speeds[+key - 1]
  if (key === ' ') toggle()
  else if (key === 'b') bell()
  else if (key === 'm') $('base').click()
  else if (key === 'y') quick()
  else if (speed) setSpeed(speed[0])
  else if (key === '+' || key === '=') $('more').click()
  else if (key === '-') $('less').click()
  else if (key === '0') $('home').click()
  else return
  e.preventDefault()
})
new ResizeObserver(resize).observe(view)
new ResizeObserver(() => frameMap()).observe($('page'))

// ---------------------------------------------------------------------- headset
const quality = governor({
  level({ foveation, scale }) {
    renderer.xr.setFoveation(foveation)
    vr.sharpness(scale)
  },
})
async function supported(kind) {
  try {
    return !!navigator.xr && isSecureContext && (await navigator.xr.isSessionSupported(kind))
  } catch {
    return false
  }
}
async function checkHeadset() {
  if (renderer.flat) {
    $('enter').hidden = false
    $('enter').className = 'plain'
    $('enter').replaceChildren('2D map')
    $('enter').title = 'Drawing without 3D graphics'
    return
  }
  // A phone can show the room too, but has no hands or controllers to play with.
  const phone = /Android.*Mobile/.test(navigator.userAgent) && !/OculusBrowser|VR/.test(navigator.userAgent)
  support = { vr: await supported('immersive-vr'), room: !phone && (await supported('immersive-ar')) }
  $('enter').hidden = !support.vr
  $('room').hidden = !support.room
  draw()
}
// VR puts the hellscape round the map. AR leaves the player's own room there.
async function enterHeadset(room) {
  if (renderer.flat)
    return notice('This is the 2D map. For VR or AR, open the normal link in the Meta Quest Browser.')
  const wants = { optionalFeatures: ['local-floor', 'hand-tracking'] }
  let session
  try {
    session = await navigator.xr.requestSession(room ? 'immersive-ar' : 'immersive-vr', wants)
    let floor = true
    try {
      await session.requestReferenceSpace('local-floor')
    } catch {
      floor = false
    }
    renderer.xr.setReferenceSpaceType(floor ? 'local-floor' : 'local')
    renderer.xr.setFramebufferScaleFactor(quality.begin(prefs.picture, prefs.scale))
    surroundings.show(room ? 'room' : 'hell', floor)
    level = floor
    await renderer.xr.setSession(session)
    // A steady 72 matters more than a higher number that slips.
    if (session.supportedFrameRates?.includes(72)) await session.updateTargetFrameRate?.(72).catch(() => {})
  } catch (e) {
    if (session) await session.end().catch(() => {})
    notice(
      (room ? 'AR' : 'VR') +
        ' did not start. Check that this site is allowed to use the headset, then try again.',
    )
    console.warn(e)
  }
}
$('enter').onclick = () => enterHeadset(false)
$('room').onclick = () => enterHeadset(true)
// A copy of the game opened as a file has no handbook beside it.
if (location.protocol === 'file:')
  $('manual').href = 'https://lonedevstudio-ai.github.io/Zombie-Survival-VR-Game/handbook.html'
renderer.xr.addEventListener('sessionstart', () => {
  const session = renderer.xr.getSession()
  pointer.clear()
  hands.start()
  shadow.visible = false
  session.addEventListener('visibilitychange', active)
  for (const event of ['selectstart', 'squeezestart']) session.addEventListener(event, audio.wake)
  // Holding the Meta button moves the origin. Bring the table back with it.
  renderer.xr.getReferenceSpace().addEventListener?.('reset', () => {
    hands.start()
    vr.reset(true)
  })
  quality.start()
  vr.clear()
  active()
  draw()
  headUp()
})
renderer.xr.addEventListener('sessionend', () => {
  const learned = quality.end()
  if (prefs.picture === 'auto') prefs.scale = learned
  surroundings.show('')
  shadow.visible = true
  root.visible = true
  hands.clear()
  vr.clear()
  if (pendingSave) storeSave(pendingSave)
  pointer.home()
  worker?.postMessage({ save: true })
  resize()
  keepPrefs()
})

// ------------------------------------------------------------------- night and day
const lamps = new T.InstancedMesh(
  new T.BoxGeometry(0.003, 0.001, 0.003),
  new T.MeshBasicMaterial({ color: 0xffcf74 }),
  B.length * 4,
)
let n = 0
for (const b of B)
  for (const side of [-1, 1])
    for (const x of [-0.32, 0.32]) {
      const a = b.angle,
        dx = x * b.w,
        dy = (b.h / 2 + 0.05) * side
      lamps.setMatrixAt(
        n++,
        new T.Matrix4()
          .makeRotationZ(-a)
          .setPosition(
            (b.x + dx * Math.cos(a) - dy * Math.sin(a) - 96) * 0.003,
            (64 - b.y - dx * Math.sin(a) - dy * Math.cos(a)) * 0.003,
            0.005,
          ),
      )
    }
root.add(lamps)
const pools = new T.InstancedMesh(
  new T.PlaneGeometry(0.047, 0.047),
  new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { intensity: { value: 0 } },
    vertexShader:
      'varying vec2 tc;void main(){tc=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
    fragmentShader:
      'varying vec2 tc;uniform float intensity;void main(){gl_FragColor=vec4(1.,.56,.18,intensity*exp(-dot(tc,tc)*25.));}',
  }),
  B.length,
)
for (const b of B)
  pools.setMatrixAt(b.id, new T.Matrix4().makeTranslation((b.x - 96) * 0.003, (64 - b.y) * 0.003, 0.00055))
root.add(pools)
const day = new T.Color(0xffffff),
  night = new T.Color(0x5876ac),
  gold = new T.Color(0xffc48e),
  light = new T.Color(),
  sky = new T.Color(),
  noon = new T.Color(0x2f4a4a),
  dusk = new T.Color(0x8a5f4c)
let lit = -1
function lighting() {
  const hour = s ? gameTime.hour : 12
  if (hour === lit) return
  lit = hour
  const elevation = Math.cos(((hour - 13) * Math.PI) / 12),
    bright = T.MathUtils.smoothstep(elevation, -0.32, 0.28),
    glow = Math.max(0, 1 - Math.abs(elevation + 0.12) * 3.4)
  light
    .copy(night)
    .lerp(day, bright)
    .lerp(gold, glow * 0.6)
  for (const m of [board.surface, board.town, board.land, board.works, walls.mesh])
    m.material.color.copy(light)
  lamps.visible = pools.visible = bright < 0.55
  pools.material.uniforms.intensity.value = Math.max(0, 0.55 - bright) * 0.52
  sky
    .setHex(0x050f24)
    .lerp(noon, bright)
    .lerp(dusk, glow * 0.42)
  surroundings.light(bright, glow, elevation)
  view.style.background =
    'radial-gradient(ellipse at 50% 44%,#' +
    sky.clone().multiplyScalar(1.5).getHexString() +
    ',#' +
    sky.getHexString() +
    ' 55%,#0c1719)'
}

// ------------------------------------------------------------------------ go
title()
checkHeadset()
let last = 0
renderer.setAnimationLoop((now, frame) => {
  const xr = !!frame && presenting(),
    dt = Math.min(0.25, (now - last) / 1000)
  if (xr) {
    quality.sample(now - last)
    hands.xr(frame, now, dt)
    surroundings.follow(head)
  } else slide(dt)
  last = now
  audio.setFullZoom(grab.fullyZoomed)
  root.visible = !(xr && setupPages.includes(mode))
  lighting()
  const clock = performance.now()
  crowd?.draw(clock)
  const detailed = inspect && !xr
  marks.draw(clock, !!s && !detailed)
  if (crowd) crowd.people.uniforms.open.value = detailed
  walls.mesh.visible = !detailed && walls.boxes.count > 0
  const camera = xr ? head : detailed ? inspectionCamera() : desktop
  if (renderer.flat) renderer.draw(camera, board, s, crowd, walls, light, marks)
  else renderer.render(scene, camera)
  audio.orient(root, camera, xr, now)
  // Writing a save takes a few milliseconds, so it goes after the picture.
  if (pendingSave) storeSave(pendingSave)
})
