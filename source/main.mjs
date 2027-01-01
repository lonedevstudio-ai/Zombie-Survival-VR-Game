import * as T from './three.mjs'
import { MapGrab, SurfaceIndex } from './surface.mjs'
import { buildBoard, interiors, defences } from './board.mjs'
import { movingMarks } from './marks.mjs'
import { Crowd } from './crowd.mjs'
import { controllers, pointerControls } from './controls.mjs'
import { immersive } from './xr.mjs'
import { habitat } from './habitat.mjs'
import { SPOT, PLACE, survey } from './harvest.mjs'
import { governor, PAGE } from './quality.mjs'
import { makeRenderer } from './flat.mjs'
import { neutral } from './laser.mjs'
import { setupPages } from './readout.mjs'
import { soundscape, volumes } from './sound.mjs'
import { daytime, neighbours, names } from './economy.mjs'
import { defaults as scenarioDefaults, widen } from './chronicle.mjs'
import { management, lists } from './management.mjs'
import { explain, placeTip, badgeTip } from './tips.mjs'
import { hoverTips } from './hints.mjs'
import { W, H, U, WHOLE } from './layout.mjs'
import { screens } from './screens.mjs'
import { captions } from './captions.mjs'
import { wear } from './hologram.mjs'
import { pagePanel, byKeys } from './panel.mjs'
import { status, warnings, nextStep, profile, plural, words } from './advice.mjs'
import { svgGlyph, goodIcon } from './glyphs.mjs'
import { vault } from './saves.mjs'
import { brush, chooser } from './brush.mjs'
import { choices } from './homes.mjs'
import { blank, toughness, middle, inField } from './field.mjs'
import { signs, zoneOf, field } from './zones.mjs'
import { crowded } from './rules.mjs'
import { sky as heaven, heavens, flash, shadows, kindle, detail } from './light.mjs'
import { weather } from './weather.mjs'
import { effects, hearths } from './effects.mjs'
import { goalOf, cheer } from './goals.mjs'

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
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    shade.lost()
    notice('The picture is back.')
  })
}
scene.add(head, new T.HemisphereLight(0xf6fbff, 0x879daa, 1.9))
const sun = new T.DirectionalLight(0xffebdc, 2.3)
sun.position.set(-2, 4, 1)
scene.add(sun)
const board = buildBoard({ painted: !!renderer.flat }),
  root = board.root,
  B = board.buildings,
  near = neighbours(B),
  interior = interiors(board),
  marks = movingMarks(board),
  walls = defences(board)
root.add(walls.mesh)
scene.add(root)
const fx = effects(root),
  shade = shadows([...board.casters, { mesh: walls.mesh, depth: walls.boxes.depth }])
const grab = new MapGrab(root, { min: 0.62 * WHOLE }),
  index = new SurfaceIndex(root, board.colliders, 0.026),
  surroundings = habitat(scene)
const shadow = new T.Mesh(
  new T.PlaneGeometry(W * U + 0.2, H * U + 0.2),
  new T.ShaderMaterial({
    vertexShader:
      'varying vec2 xy; void main(){xy=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 xy;void main(){vec2 d=max(vec2(0.),abs(xy-.5)*vec2(${W * U + 0.2},${H * U + 0.2})-vec2(${(W * U) / 2 - 0.022},${(H * U) / 2 - 0.022}));gl_FragColor=vec4(.008,.02,.018,.62*exp(-dot(d,d)*710.));}`,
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
  lefty: false,
  dwell: true,
  near: false,
  picture: 'auto',
  // Comfort and access. Text is a share of its usual size, and `patience` stretches
  // how long messages stay. `calm` is less movement, and `hold` stops the clock
  // while a menu is open.
  text: 1,
  patience: 1,
  contrast: false,
  colours: false,
  calm: false,
  captions: false,
  hold: false,
  watch: watchDefaults(),
  lasers: [neutral(), neutral()],
  ...saves.prefs(),
}
prefs.scenario = widen({ ...scenarioDefaults(), ...prefs.scenario })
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
// A few words on what has just happened. The longer they are, the longer they stay.
// One that matters stays until it is closed.
function notice(text, sticky = false, ms = 5500, icon) {
  const p = document.createElement('p'),
    time = Math.max(ms, 2500 + 65 * text.length) * prefs.patience
  p.append(text)
  if (sticky) {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = 'Close'
    b.onclick = hush
    p.append(b)
  }
  hush()
  $('notice').append(p)
  if (!sticky) noticeTimer = setTimeout(hush, time)
  vr?.say(text, time, icon)
}
function hush() {
  clearTimeout(noticeTimer)
  $('notice').replaceChildren()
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
const audio = soundscape(prefs.audio, B, createBank, board.spots)
// Unlock in the trusted event itself. Polled XR gamepad presses alone may
// not grant autoplay permission once the immersive session has started.
for (const event of ['pointerdown', 'touchend', 'click', 'keydown'])
  document.addEventListener(event, audio.wake, { capture: true, passive: true })

// ------------------------------------------------------------- starting a game
function start(level, key, save) {
  if (!key) return go('load')
  audio.wake()
  hush()
  worker = createWorker()
  slot = key
  paint.hold('', 1)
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
    pack: true,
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
        : 'Pull the trigger on a roof to open it. Press ' + (prefs.lefty ? 'Y' : 'B') + ' for the menu',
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
  if (d.save) keepSave(d)
  if (d.exiting)
    return saves.failed
      ? notice('Not saved, so the game is still open. Save a copy as a file first.', true)
      : close()
  // A save that had to be packed first comes by itself.
  if (d.save && !d.frame && !d.s) return
  tick = d.tick
  const before = s?.hp,
    opening = !s
  if (d.s) s = d.s
  if (!s) return
  // Only now is it known where home is.
  if (opening && !presenting()) pointer.home()
  gameTime = daytime(tick, s.clockOffset)
  audio.update(d, gameTime.night)
  if (d.frame) {
    marks.move(d.frame.people)
    if (d.events) {
      fx.show(d.events, crowd, calm.matches)
      if (prefs.captions) ears.hear(d.events, s, performance.now(), prefs.patience)
      for (let i = 0; i < d.events.length; i += 6) {
        const [kind, ...more] = d.events.slice(i, i + 5),
          [x, y] = more
        if (kind === 'scream' || kind === 'thunder') marks.pulse(x, y, 0xd8f4ff)
        if (kind === 'thunder' && !calm.matches) struck = performance.now()
        if (kind === 'goal') celebrate(...more)
        else if (kind === 'gain' && !calm.matches) marks.gain(...more)
      }
    }
    fx.stir(d, s, board.spots, tick * 0.1)
  }
  if (!d.s) return
  marks.update(s, tick)
  // A headset has a picture to draw every 14 ms, so there it sees to one of
  // these after each. A page can do them all at once. Whatever is still waiting
  // from last time keeps its turn, or a slow headset would never get to the end.
  news = d
  for (const chore of rounds) if (!chores.includes(chore)) chores.push(chore)
  if (!presenting()) while (chores.length) chores.shift()()
  if (!s.hp.some(Boolean) && !fallen) {
    fallen = paused = true
    go('lost')
    audio.cue('fallen')
  } else if (before) mourn(before)
}
const rounds = [
  () => {
    crowd.dress(s)
    board.tend(s, tick)
    board.settle(s)
    const changed = board.develop(s)
    // Dust flies when one building makes way for another, but not at the start.
    if (raised) for (const b of changed) fx.settle(b.x, b.y, Math.hypot(b.w, b.h) / 2, 18)
  },
  () => buildWalls(),
  () => warm(),
  () => headUp(news),
  () => draw(),
]
let news = null,
  chores = []
// A milestone has been reached. Say so, and what it brings, and let off a few
// sparks over the place, unless the player has asked for less movement.
function celebrate(x, y, key) {
  const g = goalOf[key]
  if (!g) return
  notice(cheer(g), false, 7500, 'hope')
  audio.cue('goal')
  if (prefs.calm || calm.matches) return
  marks.pulse(x, y, 0xffd24a)
  // Big enough to be seen when the whole map is in view.
  const k = Math.max(1, 1.6 / root.scale.x)
  for (const [wait, u, v] of [
    [0, 0, 0],
    [380, -5, 2],
    [760, 5, -1],
  ])
    setTimeout(() => {
      if (!worker) return
      const how = { out: 4.5 * k, up: 10 * k, life: 1.7, size: 0.4 * k }
      fx.burst('spark', x + u, y + v, 9, 26, how)
      fx.burst('ember', x + u, y + v, 9, 8, { ...how, up: 5 * k, life: 2.6 })
    }, wait)
}
// Losing someone should never pass unnoticed.
function mourn(before) {
  const lost = s.hp.flatMap((hp, i) => (!hp && before[i] > 0 ? [names[i]] : []))
  if (!lost.length) return
  notice(
    lost.length === 1
      ? lost[0] + ' was killed'
      : lost.length > 5
        ? lost.length + ' people were killed'
        : lost.slice(0, -1).join(', ') + ' and ' + lost.at(-1) + ' were killed',
  )
  alarm()
}
// Something serious: a sound, and a long slow shake in both hands.
function alarm() {
  audio.cue('alert')
  if (presenting()) for (const h of hands.hands) h.buzz(0.55, 260)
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
  const day = s?.evolution?.days
  if (day && d.meta.people) saves.keepDawn(slot, day, d.save, d.meta)
}
// Which windows are lit, and what burns and smokes.
let hearth = null
function warm() {
  const key =
    s &&
    JSON.stringify([
      fortKey,
      s.trader?.id,
      s.inside?.map((n) => Math.min(6, n)),
      s.sites.map((q) => q.owned && [q.sector, q.powered, q.mods?.Lights]),
    ])
  if (key === hearth) return
  hearth = key
  const { lit, lights, flames } = hearths(s, board)
  kindle(lit, lights)
  fx.keep(flames)
  audio.burns(flames)
}
// What stood in the open field at the last look, or nothing before the first.
let raised = null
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
    // As each piece in the field goes up, and loses its planks.
    Object.entries(s.field?.pieces || {}).map(
      ([k, p]) =>
        k + p.kind + p.tier + !!p.done + !!p.drop + Math.ceil((p.hp / toughness(p.kind, p.tier)) * 6),
    ),
  ])
  if (key === fortKey) return
  fortKey = key
  walls.update(s)
  const done = new Set(Object.keys(s.field?.pieces || {}).filter((k) => s.field.pieces[k].done))
  if (raised) for (const k of done) if (!raised.has(k)) fx.settle(...middle(k), 1.4, 7)
  raised = done
}
// From the page shown when everybody is lost: back to the last dawn, or a new
// village like this one in the same place.
function restart(level, save) {
  const k = slot
  prefs.scenario = structuredClone(scenario)
  if (!save) saves.remove(k)
  pendingSave = null
  close()
  start(level, k, save)
}
// Leave the game and go back to the title.
function close() {
  if (pendingSave) storeSave(pendingSave)
  audio.reset()
  worker.onmessage = null
  crowd.dispose()
  worker = crowd = s = heard = null
  chores = []
  ears.clear()
  walls.update(null)
  fx.clear()
  title()
}
function title() {
  scenario = structuredClone(prefs.scenario)
  marks.hide()
  board.tend(null)
  board.settle(null)
  board.develop(null)
  raised = null
  warm()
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
  'comfort',
  'headset',
  'guide',
  'lesson',
  'difficulty',
  'population',
  'sound',
  'lost',
  ...setupPages,
]
const waiting = () => prefs.hold && !!mode
function active() {
  const hidden = presenting() ? !worn() : document.hidden
  if (hidden && pendingSave) storeSave(pendingSave)
  if (crowd) crowd.speed = prefs.speed
  running = !!worker && !paused && !hidden && !still.includes(mode) && !waiting()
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
// How the player wants things to look, on the page and in the headset alike.
const sharper = matchMedia('(prefers-contrast: more)')
function dress() {
  const { style, dataset } = document.documentElement,
    contrast = prefs.contrast || sharper.matches
  style.fontSize = prefs.text * 100 + '%'
  for (const [k, on] of Object.entries({ contrast, colours: prefs.colours, calm: calm.matches }))
    if (on) dataset[k] = ''
    else delete dataset[k]
  wear({ ...prefs, contrast })
  marks.steady(calm.matches)
  vr.stale()
  if (!prefs.captions) ears.clear()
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
// The same game open twice would be saved by both, each over the other.
window.addEventListener('storage', (e) => {
  if (!worker || !e.newValue || e.key !== slot) return
  paused = true
  active()
  notice('This game is open in another window too. Close one of them, or they save over each other.', true)
})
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
  if (i >= PLACE) return goTo(signs[i - PLACE].key)
  if (i >= SPOT) return worker?.postMessage({ command: { op: 'gather', spot: i - SPOT } })
  if (mode === 'building') {
    if (id === i) return
    trail.length = 0
    mode = ''
  }
  select(i)
}
// One of the places outside the village, from its signpost.
function goTo(key) {
  go('')
  go('overview')
  mgr.open(key === 'field' ? 'field' : 'zone', { key })
  if (!presenting()) showPlace(key)
}
function showPlace(key) {
  if (key === 'field') return showField()
  if (key === 'homes') return showHomes()
  const [l, t, r, b] = zoneOf[key].at
  frameOn((l + r) / 2, (t + b) / 2, r - l, b - t)
}
// The open field, close enough to put a finger on one square of it. What has
// been built already comes first.
function showField() {
  const { x, y, cell, cols, rows } = field,
    all = Object.keys(s?.field?.pieces || {}).map(middle),
    mid = (k, a) => (all.length ? all.reduce((n, p) => n + p[k], 0) / all.length : a),
    small = !presenting() && view.clientWidth < 720,
    wide = small ? 12 * cell : cols * cell,
    deep = small ? 8 * cell : rows * cell,
    within = (at, from, size, seen) =>
      seen >= size ? from + size / 2 : Math.max(from + seen / 2, Math.min(from + size - seen / 2, at))
  frameOn(
    within(mid(0, x + (cols * cell) / 2), x, cols * cell, wide),
    within(mid(1, y + 6 * cell), y, rows * cell, deep),
    wide + cell,
    deep + cell,
  )
}
// Every place that could be the main settlement, all in one picture.
function showHomes() {
  const list = s ? choices(s, B) : []
  if (!list.length || presenting()) return
  const span = (k) => [Math.min(...list.map((c) => c[k])), Math.max(...list.map((c) => c[k]))],
    [l, r] = span('x'),
    [t, b] = span('y')
  frameOn((l + r) / 2, (t + b) / 2, Math.max(90, r - l + 44), Math.max(66, b - t + 40))
}
function visit(a) {
  if (a.send) return worker?.postMessage({ command: a.send })
  if (a.who !== undefined || a.id === undefined) {
    go('overview')
    mgr.open(a.who !== undefined ? 'person' : a.page, a.who !== undefined ? { who: a.who } : { ...a.data })
    if (a.page === 'home') showHomes()
  } else {
    select(a.id)
    if (a.page) mgr.open(a.page, { ...a.data })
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
// What is in the player's hand to put down in the open field.
const paint = brush(root, {
    state: () => s?.field || blank(),
    send: (command) => worker?.postMessage({ command }),
    cue: (k) => audio.cue(k),
    full: () => crowded(s),
  }),
  // And the places that could be the main settlement, while one is being chosen.
  homes = chooser(root, board.buildings, {
    state: () => s,
    send: (command) => worker?.postMessage({ command }),
    cue: (k) => audio.cue(k),
  }),
  laying = () => paint.on() && !!s && mode === 'overview' && mgr.top() === 'field',
  homing = () => !!s && mode === 'overview' && mgr.top() === 'home',
  // Whichever of the two a press on the map goes to first.
  tool = () => (laying() ? paint : homing() ? homes : null),
  toMap = (world) => {
    const at = root.worldToLocal(hitPoint.copy(world))
    return [at.x / U + W / 2, H / 2 - at.y / U]
  }
// The same few calls for both of them. A press that has begun stays with the one it
// began with, even if the menu has moved on since.
let using = null
const hand = {
  over: (x, y) => !!tool()?.over(x, y),
  hover: (x, y) => !!tool()?.hover(x, y),
  words: () => (using || tool())?.words() || null,
  begin(x, y) {
    using = tool()?.begin(x, y) ? tool() : null
    return !!using
  },
  move: (x, y) => using?.move(x, y),
  end(keep) {
    const n = using?.end(keep) || 0
    using = null
    return n
  },
  leave() {
    paint.leave()
    homes.leave()
  },
}
const mgr = management({
  focus: showPlace,
  lay(kind, tier) {
    const first = kind && !paint.on()
    paint.hold(kind, tier)
    draw()
    if (first && !presenting() && !inField(...middleOfView())) showField()
  },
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
    return surroundings.kind === 'hell' ? 'hell' : 'room'
  },
  surround(kind) {
    surroundings.show(kind, level, !calm.matches)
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
    if (!text) return notice('That game could not be opened, so there is no copy to save.')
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
  get dawn() {
    return saves.dawn(slot)
  },
  rewind() {
    const save = saves.atDawn()
    if (save?.s) restart(save.s.level, save)
  },
  again: () => restart(s.level),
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
  // The device itself can ask for less movement.
  get still() {
    return reduced.matches
  },
  prefer(k, v) {
    prefs[k] = v
    dress()
    if (k === 'near') vr.reset(true)
    if (k === 'picture' && !presenting()) sharpen()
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
  if (paint.on() && !(mode === 'overview' && mgr.top() === 'field')) paint.hold('')
  homes.show(homing())
  const ctx = {
    s,
    id,
    mode,
    tick,
    near,
    buildings: B,
    health,
    xr: presenting(),
    lefty: prefs.lefty,
    spots: board.spots,
    laying: { kind: paint.kind, tier: paint.tier },
  }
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
    setupPages.includes(mode)
      ? { ...setup, mode, lefty: prefs.lefty, changed: game.setupChanged, failed: saves.failed }
      : null,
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
    step = nextStep(s, near, B, { tick, spots: board.spots }),
    bell = d?.bell || 0
  bellRest = bell ? 0 : d?.rest || 0
  // Something new and serious is worth a sound, once.
  const bad = alerts.filter((a) => a.tone === 'bad').map((a) => a.text)
  if (heard && bad.some((text) => !heard.includes(text))) alarm()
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
    paused || waiting()
      ? 'Paused'
      : s.sleeping
        ? 'Sleeping, 30× speed'
        : (now.sky.matters ? now.sky.title + '. ' : '') + (now.night ? 'Night, double damage' : ''),
  )
  for (const g of [
    ...now.goods,
    { key: 'Buildings held', icon: 'shelter', n: now.claimed + '/' + now.most },
  ]) {
    let one = goods.get(g.key)
    if (!one) {
      one = document.createElement('span')
      one.dataset.tip = explain({ label: g.key, icon: g.icon })
      one.dataset.good = g.key
      one.append(svgGlyph(g.icon), document.createElement('span'))
      goods.set(g.key, one)
      $('goods').append(one)
    }
    if (one.className !== (g.tone || '')) one.className = g.tone || ''
    write(one.lastChild, String(g.n))
  }
  const told = [...now.goods, { key: 'buildings', n: now.claimed + ' of ' + now.most }]
      .map((g) => g.n + ' ' + g.key.toLowerCase() + (words[g.tone] ? ', ' + words[g.tone] : ''))
      .join('. '),
    button = $('goods')
  if (button.getAttribute('aria-label') !== told) button.setAttribute('aria-label', 'Stores. ' + told)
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
    // Whatever is still true stays where it is, so that only what is new gets read
    // out, and a button never goes from under a finger.
    const list = $('alerts'),
      same = (b, a) => b?.textContent === a.text && b.className === a.tone
    // Somebody going round with the keys does not lose their place when one goes.
    const at = [...list.children].indexOf(document.activeElement)
    for (const b of [...list.children]) if (!alerts.some((a) => same(b, a))) b.remove()
    alerts.forEach((a, i) => {
      let b = [...list.children].find((b) => same(b, a))
      if (!b) {
        b = document.createElement('button')
        b.type = 'button'
        b.className = a.tone
        b.append(svgGlyph(a.icon), a.text)
      }
      b.onclick = () => {
        audio.cue('press')
        visit(a.id !== undefined || a.who !== undefined || a.page ? a : { page: 'history' })
      }
      if (list.children[i] !== b) list.insertBefore(b, list.children[i] || null)
    })
    if (at >= 0 && !list.contains(document.activeElement))
      (list.children[Math.min(at, list.children.length - 1)] || $('goods')).focus()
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
  const hint = $('hint'),
    next = step && !step.busy
  hint.hidden = !!mode || !(next || s.log[0])
  hint.disabled = !next
  write(hint, next ? 'Next: ' + step.text : s.log[0] || '')
  hint.onclick = () => {
    audio.cue('press')
    visit(step)
  }
}

// ------------------------------------------------------------ pointing at the map
const hitPoint = new T.Vector3()
const localRay = new T.Ray(),
  toLocal = new T.Matrix4()
function target(ray) {
  const hit = index.trace(ray.ray, hitPoint)
  localRay.copy(ray.ray).applyMatrix4(toLocal.copy(root.matrixWorld).invert())
  const box = board.strike(
    localRay,
    hit ? root.worldToLocal(hitPoint).distanceTo(localRay.origin) + 0.0005 : Infinity,
  )
  if (box) return box.id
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
  if (i >= PLACE) {
    const z = signs[i - PLACE]
    return {
      title: z.title,
      line: z.says,
      icon: z.icon,
      tint: '#ffd674',
      tone: '',
      rank: '',
      tip: 'Press to see what is there',
      at: { x: z.sign[0], y: z.sign[1], tall: 4 },
    }
  }
  if (i < SPOT) return { ...profile(s, i), tip: placeTip(s.sites[i], s.hub === i) }
  const p = survey(s, board.spots[i - SPOT], tick, names)
  return { ...p, icon: p.icon || goodIcon(p.good) }
}
function hover(ray, e) {
  const free = ray && s && !presenting()
  // What is in hand comes first. Anywhere outside the field works as usual.
  const held = tool()
  if (free && held && index.trace(ray.ray, hitPoint) && held.hover(...toMap(hitPoint.clone()))) {
    board.clearHover()
    return label(held.words(), e)
  }
  for (const each of [paint, homes]) if (!each.drawing) each.leave()
  const b = free && (!mode || mode === 'building' || held) ? target(ray) : undefined
  if (b === undefined) {
    board.clearHover()
    return label(null)
  }
  board.hover(0, b)
  label(about(b), e)
}
// The name tag beside the mouse. A finger covers what it points at, so it only
// gets one while it is drawing a row of walls, and further up.
function label(p, e) {
  const label = $('label'),
    mouse = e?.pointerType === 'mouse'
  label.hidden = !p || !(mouse || paint.drawing)
  if (label.hidden) return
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
    x = Math.max(
      8,
      Math.min(e.clientX - r.left + (mouse ? 16 : -label.offsetWidth / 2), r.width - label.offsetWidth - 8),
    ),
    y = Math.max(8, e.clientY - r.top - label.offsetHeight - (mouse ? 14 : 48))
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
// Less movement, because the player asked for it or the device did.
const reduced = matchMedia('(prefers-reduced-motion: reduce)'),
  calm = {
    get matches() {
      return !!prefs.calm || reduced.matches
    },
  }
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
  // What stands at the foot of the map keeps clear of the menu too.
  const room = $('view').parentElement.style
  room.setProperty('--beside', w - right + 'px')
  room.setProperty('--under', h - bottom + 'px')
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
  const p = root.localToWorld(hitPoint.set((b.x - W / 2) * U, (H / 2 - b.y) * U, (b.height * U) / 2))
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
// Bring a whole stretch of country into view beside the menu, or in a headset
// within reach.
function frameOn(x, y, wide, deep) {
  if (presenting()) {
    vr.unpin()
    return hands.focus(x, y, wide, deep)
  }
  frameMap()
  const k = lens.to.zoom / lens.unit,
    fit = Math.min(lens.freeW / wide, lens.freeH / deep),
    scale = T.MathUtils.clamp((0.92 * fit) / (U * k), WHOLE, grab.max),
    // A place at the edge of the map need not be in the middle of the picture.
    keep = (at, size, seen) =>
      seen > size + 16 ? size / 2 : T.MathUtils.clamp(at, seen / 2 - 8, size - seen / 2 + 8)
  x = keep(x, W, lens.freeW / (U * k * scale))
  y = keep(y, H, lens.freeH / (U * k * scale))
  root.rotation.set(0, 0, 0)
  root.scale.setScalar(scale)
  pointer.labels()
  glide = new T.Vector3((W / 2 - x) * U * scale, (y - H / 2) * U * scale, 0)
  if (calm.matches) root.position.copy(glide)
}
// What part of the map is in the middle of the space beside the menu.
function middleOfView() {
  root.updateMatrixWorld()
  const at = root.worldToLocal(hitPoint.set(0, 0, 0))
  return [at.x / U + W / 2, H / 2 - at.y / U]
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
    root.scale.setScalar(w < 720 ? 0.62 : 0.92)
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
  const extent = Math.hypot(b.w, b.h) * U * root.scale.x
  aimCamera(closeup, (0.72 * Math.min(lens.freeW, lens.freeH) * lens.unit) / extent)
  closeup.position.add(root.localToWorld(focus.set((b.x - W / 2) * U, (H / 2 - b.y) * U, U)))
  closeup.updateMatrixWorld()
  return closeup
}

// ---------------------------------------------------------------------- controls
const pointer = pointerControls(
  renderer.domElement,
  desktop,
  root,
  grab,
  pick,
  hover,
  () => [lens.freeW / lens.w - 1, 1 - lens.freeH / lens.h],
  // A phone is too small for the whole map, so there it starts at home.
  () => {
    if (lens.w >= 720 || !s) return { x: W / 2, y: H / 2, scale: WHOLE }
    const b = B[s.hub >= 0 ? s.hub : s.cache]
    return {
      x: Math.max(80, Math.min(W - 80, b.x + 8)),
      y: Math.max(62, Math.min(H - 62, b.y + 8)),
      scale: 1,
    }
  },
  {
    on: () => !!tool(),
    begin: (p) => hand.begin(...toMap(p)),
    move(p, e) {
      hand.move(...toMap(p))
      label(hand.words(), e)
    },
    end(keep) {
      hand.end(keep)
      label(null)
    },
  },
)
const vr = immersive(scene, board, {
  look: () => ({
    mode,
    id,
    watch: setupPages.includes(mode) ? setup.watch : prefs.watch,
    lasers: setupPages.includes(mode) ? setup.lasers : prefs.lasers,
    setup: setupPages.includes(mode) ? { mode, side: setup.side } : null,
    dwell: prefs.dwell,
    near: prefs.near,
    calm: calm.matches,
    live: !!s,
    xr: presenting(),
    // Where the switch stands. Nothing without cameras to see the room.
    world: game.mixed ? game.around : '',
    laying: !!tool(),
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
  world: () => game.surround(game.around === 'hell' ? 'room' : 'hell'),
  brush: hand,
  toMap,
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
  lefty: () => prefs.lefty,
  calm: () => calm.matches,
  recenter: () => vr.reset(true),
  aim: vr.aim,
  drawing: vr.drawing,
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
$('goods').onclick = () => {
  audio.cue('press')
  visit({ page: 'total' })
}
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
// Whether the focus got where it is by keys.
let tabbed = false
document.addEventListener('focusin', () => (tabbed = byKeys()))
// With no menu open, the arrow keys look the other way across the map.
const arrows = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
function look([x, y]) {
  const within = (at, size) => T.MathUtils.clamp(at, -size, size),
    by = 60 * lens.unit,
    { position, scale } = root
  glide = null
  position.x = within(position.x + x * by, (W / 2) * U * scale.x)
  position.y = within(position.y + y * by, (H / 2) * U * scale.x)
}
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return
  if (arrows[e.key] && !presenting()) {
    if (!page.move(e.key) && s) look(arrows[e.key])
    return e.preventDefault()
  }
  if (e.repeat) return
  if (e.key === 'Escape') {
    if (mode) back()
    else if (worker) go('pause')
    return
  }
  // Space and Enter already press whatever button has the focus.
  // After a mouse or a finger has pressed one, it is the map they are looking at.
  if (!worker || (e.key === ' ' && tabbed && document.activeElement?.closest?.('button'))) return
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
let grassy = true
const quality = governor({
  level({ foveation, scale, detail: n }) {
    renderer.xr.setFoveation(foveation)
    vr.sharpness(scale)
    detail(n)
    grassy = n > 1
  },
})
// The same for a page, on a phone or a computer that finds it heavy going.
const drawing = governor({
  ...PAGE,
  level({ scale, detail: n }) {
    if (renderer.flat || presenting()) return
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * scale)
    renderer.setSize(view.clientWidth || 1, view.clientHeight || 1)
    detail(n)
    grassy = n > 1
  },
})
function sharpen() {
  drawing.begin(prefs.picture)
  drawing.start()
}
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
// A headset with cameras runs both as one kind of session, with the hellscape
// drawn over the room, because only that can swap without leaving the headset.
let entering = false
async function enterHeadset(room) {
  if (renderer.flat)
    return notice('This is the 2D map. For VR or AR, open the normal link in the Meta Quest Browser.')
  // Pressed again while the headset is still getting ready.
  if (entering || presenting()) return
  entering = true
  const wants = { optionalFeatures: ['local-floor', 'hand-tracking'] }
  let session
  try {
    const kinds = room ? ['immersive-ar'] : support.room ? ['immersive-ar', 'immersive-vr'] : ['immersive-vr']
    session = await navigator.xr.requestSession(kinds[0], wants).catch((e) => {
      if (!kinds[1]) throw e
      return navigator.xr.requestSession(kinds[1], wants)
    })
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
  } finally {
    entering = false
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
  // Only a finished press counts as leave to make a sound, if there is none yet.
  for (const event of ['selectstart', 'squeezestart', 'select', 'squeeze'])
    session.addEventListener(event, audio.wake)
  // Holding the Meta button moves the origin. Bring the table back with it, and
  // turn the country round it to face the player again.
  renderer.xr.getReferenceSpace().addEventListener?.('reset', () => {
    hands.start()
    vr.reset(true)
    surroundings.show(surroundings.kind, level)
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
  sharpen()
  keepPrefs()
})

// ------------------------------------------------------------------- night and day
let gust = 1
const day = new T.Color(0xffffff),
  night = new T.Color(0x5876ac),
  gold = new T.Color(0xffc48e),
  light = new T.Color(),
  sky = new T.Color(),
  noon = new T.Color(0x2f4a4a),
  dusk = new T.Color(0x8a5f4c),
  slate = new T.Color(0x39454d)
let lit = '',
  struck = -Infinity
function lighting(now) {
  const hour = s ? gameTime.hour : 12,
    air = weather(s, tick),
    { cloud, rain, fog, wind } = air,
    key = [hour, cloud, rain, fog].join()
  gust = wind
  // Lightning flickers twice, and is gone in under half a second.
  const since = now - struck
  if (struck > 0) {
    const n = since < 90 ? 0.9 : since < 130 ? 0.2 : Math.max(0, 0.8 * (1 - (since - 130) / 270))
    flash(n)
    surroundings.flash(n)
    if (!n) struck = -Infinity
  }
  if (key === lit) return
  lit = key
  const elevation = Math.cos(((hour - 13) * Math.PI) / 12),
    bright = T.MathUtils.smoothstep(elevation, -0.32, 0.28),
    glow = Math.max(0, 1 - Math.abs(elevation + 0.12) * 3.4)
  light
    .copy(night)
    .lerp(day, bright)
    .lerp(gold, glow * 0.6)
  heavens(hour, air)
  sky
    .setHex(0x050f24)
    .lerp(noon, bright)
    .lerp(dusk, glow * 0.42)
    .lerp(slate, 0.5 * bright * Math.max(rain, 0.7 * fog))
  surroundings.light(bright, glow, elevation, air)
  view.style.background =
    'radial-gradient(ellipse at 50% 44%,#' +
    sky.clone().multiplyScalar(1.5).getHexString() +
    ',#' +
    sky.getHexString() +
    ' 55%,#0c1719)'
}

// -------------------------------------------------------- what there is to hear
const ears = captions(B)
let seen = ''
function subtitle(now) {
  const lines = ears.lines(now),
    key = lines.join('/')
  if (key === seen) return
  seen = key
  const box = $('captions')
  for (const p of [...box.children]) if (!lines.includes(p.textContent)) p.remove()
  for (const text of lines)
    if (![...box.children].some((p) => p.textContent === text)) {
      const p = document.createElement('p')
      p.append(text)
      box.append(p)
    }
  vr.caption(lines)
}

// ------------------------------------------------------------------------ go
for (const asked of [reduced, sharper])
  asked.addEventListener('change', () => {
    dress()
    draw()
  })
dress()
title()
sharpen()
// Shaders for what is not on the map yet are made ready while the title is up, so
// that the first zombie, fire or shot does not hold up a picture.
setTimeout(() => renderer.compileAsync?.(scene, desktop).catch(() => {}), 600)
checkHeadset()
let last = 0
renderer.setAnimationLoop((now, frame) => {
  const xr = !!frame && presenting(),
    dt = Math.min(0.25, (now - last) / 1000)
  if (xr) {
    quality.sample(now - last)
    hands.xr(frame, now, dt)
    surroundings.follow(head, dt, calm.matches)
  } else {
    slide(dt)
    if (!renderer.flat && !document.hidden) drawing.sample(now - last)
  }
  last = now
  audio.setFullZoom(grab.fullyZoomed)
  root.visible = !(xr && setupPages.includes(mode))
  const clock = performance.now()
  subtitle(clock)
  lighting(clock)
  heaven.clock.value = (clock / 1000) % 3600
  heaven.wind.value = calm.matches ? 0 : gust
  crowd?.draw(clock)
  const detailed = inspect && !xr
  marks.draw(clock, !!s && !detailed)
  homes.draw(clock, calm.matches)
  fx.draw(heaven.clock.value, !detailed, root.scale.x)
  if (board.grass) board.grass.visible = grassy && root.scale.x > 0.95
  if (crowd) crowd.people.uniforms.open.value = detailed
  walls.mesh.visible = !detailed && walls.boxes.count > 0
  const camera = xr ? head : detailed ? inspectionCamera() : desktop
  if (renderer.flat) renderer.draw(camera, board, s, crowd, walls, light, marks, paint, homes)
  else {
    shade.refresh(renderer, clock)
    renderer.render(scene, camera)
  }
  audio.orient(root, camera, xr, now)
  // Writing a save takes a few milliseconds, so it goes after the picture, and
  // so does whatever the last news from the village has left to do.
  if (pendingSave) storeSave(pendingSave)
  else if (chores.length) chores.shift()()
})
