import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { generate } from '../synth.mjs'
import { soundscape, volumes, happens, gathering, stations } from '../sound.mjs'
import { composer } from '../music.mjs'
import { effects } from '../effects.mjs'
import { kinds as gathered } from '../harvest.mjs'
import { facilities } from '../catalog.mjs'
import { spell, SPELL } from '../weather.mjs'
import { river } from '../layout.mjs'
import { Group, PerspectiveCamera, OrthographicCamera, Vector3 } from '../three.mjs'

const bank = new Map()
generate((key, x, rate) => {
  assert(!bank.has(key), key)
  bank.set(key, { x, rate })
}, 83)
const loops = ['wind', 'howl', 'rain', 'river', 'fire', 'crickets'],
  tunes = ['bow', 'pluck', 'glass', 'drum'],
  has = (name) => bank.has(name) || bank.has(name + 0),
  read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')
// How loud each tenth of a second is, without what a small speaker cannot play.
function loudness(x, rate) {
  const n = Math.floor(rate / 10),
    out = [],
    keep = Math.exp((-2 * Math.PI * 150) / rate)
  let low = 0,
    sum = 0
  x.forEach((v, i) => {
    low = keep * low + (1 - keep) * v
    sum += (v - low) ** 2
    if (i % n < n - 1) return
    out.push(Math.sqrt(sum / n))
    sum = 0
  })
  return out.length ? out : [Math.sqrt(sum / n)]
}

test('Samples are bounded, begin and end in silence, and are all about as loud', () => {
  let bytes = 0
  for (const [key, { x, rate }] of bank) {
    bytes += x.byteLength
    assert(
      x.every((v) => Math.abs(v) <= 1),
      key + ' is too loud, or not a number',
    )
    if (loops.includes(key)) continue
    assert(Math.abs(x[0]) < 0.01 && Math.abs(x.at(-1)) < 0.01, key + ' would click')
    const most = Math.max(...loudness(x, rate))
    assert(most > 0.07 && most < 0.26, key + ' is out of step with the others at ' + most.toFixed(3))
  }
  assert(bytes < 10.5 * 1024 * 1024, (bytes / 1048576).toFixed(1) + ' MB')
})

test('Loops have no join', () => {
  for (const key of loops) {
    const { x, rate } = bank.get(key),
      steps = x.slice(1).map((v, i) => Math.abs(v - x[i])),
      twice = new Float32Array(x.length * 2)
    assert(
      steps.some((v) => v >= Math.abs(x[0] - x.at(-1))),
      key + ' steps at the join',
    )
    twice.set(x)
    twice.set(x, x.length)
    // Start a little early, so that one stretch lies right across it.
    const all = loudness(twice.slice(Math.floor(rate * 0.05)), rate),
      at = Math.round((x.length / rate - 0.05) * 10),
      rest = [...all.slice(2, at - 2), ...all.slice(at + 2, -2)]
    if (key === 'crickets') continue
    assert(
      all[at] >= Math.min(...rest) * 0.95 && all[at] <= Math.max(...rest) * 1.05,
      key + ' swells at the join',
    )
  }
})

test('Every sound that is asked for has been made', () => {
  const mixer = read('sound.mjs'),
    asked = new Set([
      ...Object.values(happens).map((v) => v[0]),
      ...Object.values(gathering),
      ...stations.flat(),
      ...[...mixer.matchAll(/play\(\s*'(\w+)'/g)].map((v) => v[1]),
      ...[...mixer.matchAll(/bed\('[\w ]+', '(\w+)'/g)].map((v) => v[1]),
      ...tunes,
      'snarl',
      'groan',
      'talk',
      'bird',
      'owl',
      'crow',
      'creak',
    ])
  assert(asked.size > 40)
  for (const name of asked) assert(has(name), 'nobody has made ' + name)
  // And the other way round: nothing is made that is never played.
  for (const key of bank.keys()) assert(asked.has(key.replace(/\d+$/, '')) || loops.includes(key), key)
  // Every kind of spot and every station has a sound of its own.
  for (const kind of Object.keys(gathered)) assert(gathering[kind], kind)
  facilities.forEach((f, i) => assert.equal(stations[i].length, f.stations.length, f.title))
  const cues = new Set(
    ['main.mjs', 'xr.mjs', 'panel.mjs', 'laser.mjs']
      .flatMap((f) => [...read(f).matchAll(/\.cue\('(\w+)'\)/g)])
      .map((v) => v[1]),
  )
  assert(cues.size >= 6, [...cues].join())
  const table = mixer.match(/notes\] = \{([\s\S]*?)\}\[kind\]/)[1]
  for (const kind of cues) assert(new RegExp('\\b' + kind + ':').test(table), 'no sound for ' + kind)
})

test('The picture takes no notice of news it does not know', () => {
  let falls = 0
  const news = ['tree', 'built', 'breach', 'scream', 'thunder', 'nonsense', 'fell'].flatMap((k) => [
    k,
    5,
    5,
    0,
    0,
    0,
  ])
  effects(new Group()).show(news, { fall: () => falls++ })
  assert.equal(falls, 1)
})

// ------------------------------------------------------------------- the mixer
// An audio context made of numbers. Sources end when they should, and it can be
// asked what is playing and where.
function studio() {
  const sources = [],
    desk = { sources, now: 0, naps: 0 }
  const param = (value = 0) => ({
    value,
    calls: [],
    setTargetAtTime(v, t) {
      this.value = v
      this.calls.push(v, t)
    },
    setValueAtTime(v) {
      this.value = v
    },
    cancelScheduledValues() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
  })
  const node = (kind, more) => ({
    kind,
    to: [],
    gain: param(1),
    frequency: param(),
    playbackRate: param(1),
    connect(n) {
      this.to.push(n)
      return n
    },
    disconnect() {},
    start(at = desk.now) {
      this.began = Math.max(at, desk.now)
      sources.push(this)
    },
    stop(at = desk.now) {
      this.stopped = at
    },
    ...more,
  })
  desk.Context = class {
    state = 'running'
    constructor() {
      desk.made = (desk.made || 0) + 1
      desk.ctx = this
    }
    get currentTime() {
      return desk.now
    }
    createGain = () => node('gain')
    createBiquadFilter = () => node('filter')
    createDelay = () => node('delay', { delayTime: param() })
    createStereoPanner = () => node('stereo', { pan: param() })
    createPanner = () => node('panner', { positionX: param(), positionY: param(), positionZ: param() })
    createBufferSource = () => node('buffer')
    createOscillator = () => node('tone')
    createBuffer = () => ({
      copyToChannel(buf) {
        Object.assign(this, { key: buf.key, duration: buf.seconds })
      },
    })
    createDynamicsCompressor = () =>
      node('squeeze', {
        threshold: param(),
        knee: param(),
        ratio: param(),
        attack: param(),
        release: param(),
      })
    suspend() {
      this.state = 'suspended'
      return Promise.resolve()
    }
    resume() {
      this.state = 'running'
      return Promise.resolve()
    }
  }
  desk.at = (t) => {
    desk.now = t
    for (const s of sources) {
      const length = s.buffer ? s.buffer.duration / s.playbackRate.value : 9
      if (s.over || !(s.stopped <= t || (!s.loop && s.began + length <= t))) continue
      s.over = true
      s.onended?.()
    }
  }
  return desk
}
const name = (s) => s.buffer?.key?.replace(/\d+$/, '') || 'tone'
// Through whatever it goes until it is placed.
const place = (s) => {
  let n = s
  while (n && n.kind !== 'panner' && n.kind !== 'stereo') n = n.to[0]
  return n
}
const muffled = (s) => s.to[0].kind === 'filter'
function village({ vr = false, spots = [], people = 2, zombies = 1, more = {} } = {}) {
  const desk = studio(),
    worker = {},
    settings = { ...volumes },
    root = new Group(),
    camera = vr ? new PerspectiveCamera() : new OrthographicCamera(-0.35, 0.35, 0.23, -0.23, 0.01, 5)
  global.window = { AudioContext: desk.Context }
  const audio = soundscape(settings, [{ x: 18, y: 61 }], () => worker, spots)
  audio.wake()
  for (const [key, { x, rate }] of bank)
    worker.onmessage({ data: { key, buf: { key, seconds: x.length / rate, length: 4 }, rate } })
  worker.onmessage({ data: { done: true } })
  audio.enable(true, false)
  if (vr) {
    // On a table in front of the player, and a little below.
    root.position.set(0, -0.4, -0.5)
    root.rotation.x = -1
    root.scale.setScalar(0.8)
  } else camera.position.z = 1
  camera.updateMatrixWorld()
  const v = {
    audio,
    desk,
    settings,
    root,
    camera,
    people: new Float32Array(people * 4).map((_, i) => [36, 60, 0, 0][i % 4]),
    zombies: new Float32Array(zombies * 4).map((_, i) => [164, 69, 0, 2][i % 4]),
    s: {
      hp: Array(people).fill(100),
      jobs: Array(people).fill(null),
      care: Array(people).fill(null),
      sites: [],
      ...more,
    },
    night: false,
    tick: 0,
    say(t, d = {}) {
      desk.at(t)
      audio.orient(root, camera, vr, t * 1000)
      const { people, zombies, s } = v
      v.tick++
      audio.update(
        { tick: v.tick, count: zombies.length / 4, frame: { people, zombies }, s, hunting: 0, ...d },
        v.night,
      )
    },
    // So many seconds, ten messages to each, as the village sends them.
    pass(from, to, d) {
      for (let t = from; t < to - 1e-9; t += 0.1) v.say(t, typeof d === 'function' ? d(t) : d)
    },
    all: (k) => desk.sources.filter((s) => name(s) === k),
    // What takes up room: not the loops, nor the music.
    now: () =>
      desk.sources.filter((s) => !s.over && !(s.stopped >= 0) && !s.loop && !tunes.includes(name(s))),
  }
  v.say(0)
  v.close = () => {
    audio.reset()
    delete global.window
  }
  return v
}
const at = (v, x, y) =>
  new Vector3((x - 144) * 0.003, (96 - y) * 0.003, 0.01)
    .applyMatrix4(v.root.matrixWorld)
    .applyMatrix4(v.camera.matrixWorldInverse)

test('In a headset everything has a place round the head, from its first moment', () => {
  const v = village({ vr: true })
  v.say(1, { events: ['shot', 40, 60, 0, 0, 4, 'blow', 250, 60, 0, 1, 0] })
  for (const [k, x] of [
    ['shot', 40],
    ['hit', 250],
  ]) {
    const p = place(v.all(k)[0]),
      want = at(v, x, 60)
    assert.equal(p.panningModel, 'HRTF')
    assert.equal(p.rolloffFactor, 0)
    for (const c of ['X', 'Y', 'Z']) assert(Math.abs(p['position' + c].value - want[c.toLowerCase()]) < 1e-6)
  }
  assert(place(v.all('shot')[0]).positionX.value < -0.1 && place(v.all('hit')[0]).positionX.value > 0.1)
  // Turned round in the hands, everything changes sides.
  v.root.rotation.set(-1, 0, 0)
  v.root.rotateZ(Math.PI)
  v.root.updateMatrixWorld()
  v.say(1.1)
  assert(place(v.all('shot')[0]).positionX.value > 0.1)
  v.close()
})

test('On a page it is left and right, which costs less', () => {
  const v = village()
  v.say(1, { events: ['shot', 40, 60, 0, 0, 4, 'blow', 250, 60, 0, 1, 0] })
  const [shot, blow] = ['shot', 'hit'].map((k) => place(v.all(k)[0]))
  assert.deepEqual([shot.kind, blow.kind], ['stereo', 'stereo'])
  // Not in the middle first and then across, as it used to be.
  assert(shot.pan.value < -0.3 && blow.pan.value > 0.3)
  assert.equal(shot.pan.calls.length, 0)
  // Closer is louder.
  const quiet = v.all('shot')[0].to[0].gain.value
  v.root.scale.setScalar(3)
  v.root.position.x = 0.9
  v.root.position.y = -0.3
  v.pass(2, 2.2)
  v.say(2.4, { events: ['shot', 40, 60, 0, 0, 4] })
  assert(v.all('shot')[1].to[0].gain.value > quiet * 1.3)
  v.close()
})

test('A night at the walls stays bounded, and what matters always gets in', () => {
  const v = village({ vr: true, zombies: 300 })
  v.night = true
  const crush = Array.from({ length: 40 }, (_, i) => ['wall', 100 + i, 60, 0, i, 0]).flat()
  let most = 0
  for (let t = 1; t < 12; t += 0.1) {
    v.say(t, { events: [...crush, 'blow', 120, 60, 0, 1, 0, 'fell', 121, 60, 0, 9, 0], hunting: 40 })
    most = Math.max(most, v.now().length)
  }
  assert(most <= 10, 'at once: ' + most)
  const heard = v.desk.sources.filter(
    (s) => s.began >= 5 && s.began < 10 && !s.loop && !tunes.includes(name(s)),
  )
  assert(
    heard.length > 8 && heard.length < 32,
    'not silence, nor a wall of noise: ' + heard.length + ' in 5 s',
  )
  for (const k of ['pound', 'hit', 'fall']) assert(v.all(k).length, k)
  // In the thick of it.
  v.say(12, { events: [...crush, 'scream', 90, 60, 0, 3, 0] })
  assert.equal(v.all('scream').length, 1)
  v.say(12.1, { events: [...crush, 'lost', 90, 60, 0, 0, 0, 'breach', 100, 60, 0, 0, 0] })
  assert(v.all('cry').length === 1 && v.all('crash').length === 1)
  assert(v.now().length <= 10)
  assert(v.all('scream')[0].stopped === undefined, 'nothing less pushes it out')
  // The surroundings do not take up any of that room.
  assert(v.desk.sources.some((s) => s.loop && !s.over))
  v.close()
})

test('A brute can be told from the rest by ear, and so can its groan', () => {
  const v = village({ zombies: 2 })
  v.say(0.5, { breeds: new Float32Array([0, 2]) })
  v.say(1, { events: ['wall', 160, 70, 0, 0, 0] })
  assert.deepEqual([v.all('pound').length, v.all('slam').length], [1, 0])
  v.say(3, { events: ['wall', 160, 70, 0, 1, 0] })
  assert.deepEqual([v.all('pound').length, v.all('slam').length], [1, 1])
  v.close()
})

test('Voices only close by, through a wall from indoors, and never from the dead', () => {
  const v = village({ people: 2, zombies: 40 }),
    voices = () => ['talk', 'groan', 'snarl'].reduce((n, k) => n + v.all(k).length, 0)
  v.pass(0.1, 14)
  assert.equal(voices(), 0, 'not from up here')
  v.audio.setFullZoom(true)
  v.pass(14, 30)
  assert(v.all('talk').length >= 2 && v.all('groan').length >= 2)
  assert(!muffled(v.all('talk')[0]))
  // Off the map is indoors, which used to cut them off in the middle of a word.
  v.people[3] = v.people[7] = -2
  const before = v.all('talk').length
  v.pass(30, 41, (t) => ({ tick: t * 10 }))
  const inside = v.all('talk').slice(before + 1)
  assert(inside.length && inside.every((s) => muffled(s) && s.stopped === undefined))
  v.audio.setFullZoom(false)
  assert(
    v.desk.sources.filter((s) => /talk|groan/.test(name(s))).every((s) => s.over || s.stopped !== undefined),
  )
  const heard = voices()
  v.pass(41, 50, (t) => ({ tick: t * 10 }))
  assert.equal(voices(), heard)
  // Whoever is killed in the middle of a sentence does not finish it.
  v.audio.setFullZoom(true)
  v.people[3] = v.people[7] = 0
  v.pass(50, 51, (t) => ({ tick: t * 10 }))
  const last = v.all('talk').at(-1)
  assert(!last.over)
  v.people[3] = v.people[7] = -1
  v.say(51.1, { tick: 512 })
  assert(last.stopped >= 51)
  v.close()
})

test('Out of the ground: once for each, and not for those already on their way', () => {
  const v = village({ zombies: 3 }),
    up = (i, mode) => (v.zombies[i * 4 + 3] = mode)
  v.audio.enable(false, false)
  up(0, 6.4)
  v.audio.enable(true, false)
  v.pass(0.1, 1)
  assert.equal(v.all('earth').length, 0)
  up(1, 6)
  v.pass(1, 2)
  assert.equal(v.all('earth').length, 0, 'still lying there')
  for (let n = 1; n < 30; n++) (up(1, 6 + n / 30), v.say(2 + n / 10))
  assert.equal(v.all('earth').length, 1)
  up(1, 2)
  v.pass(6, 7)
  up(1, 6.2)
  v.say(8)
  assert.equal(v.all('earth').length, 2)
  v.close()
})

test('Each kind of work sounds like what it is, on the stroke that is seen', () => {
  const spots = Object.keys(gathered).map((kind, key) => ({ key, kind, x: 40, y: 60 })),
    chop = 2 * Math.PI,
    job = (j, act = 3 * chop, seconds = 9) => {
      const v = village({ spots, people: 1, more: { sites: [{ sector: 1, wall: 1 }] } })
      v.s.jobs[0] = { arrived: true, total: 90, id: 0, ...j }
      v.people[2] = act
      v.pass(0.1, seconds)
      const names = new Set(v.desk.sources.filter((s) => !s.loop && !tunes.includes(name(s))).map(name))
      for (const k of ['bird', 'crow', 'creak', 'owl']) names.delete(k)
      const out = { names: [...names], all: v.all([...names][0]) }
      v.close()
      return out
    }
  for (const { key, kind } of spots)
    assert.deepEqual(job({ op: 'gather', spot: key }).names, [gathering[kind]], kind)
  assert.deepEqual(job({ op: 'recipe5', station: 1 }).names, ['iron'], 'an anvil')
  assert.deepEqual(job({ op: 'recipe4', station: 0 }).names, ['bellows'], 'a furnace')
  assert.deepEqual(job({ op: 'wall' }).names, ['pick'], 'a stone wall')
  assert.deepEqual(job({ op: 'study:medicine2' }).names, ['write'])
  for (const op of ['guard', 'standby', 'hide']) assert.deepEqual(job({ op }).names, [], op)
  // An axe falls just over once a second, so those are a whole number of strokes apart.
  const { all } = job({ op: 'gather', spot: 0 }, chop, 20)
  assert(all.length >= 4)
  for (let i = 1; i < all.length; i++) {
    const strokes = (all[i].began - all[i - 1].began) * 1.1
    assert(Math.abs(strokes - Math.round(strokes)) < 0.02, 'out of step by ' + strokes)
  }
})

test('Wind, rain, crickets, water and fire come and go with the weather, the hour and the place', () => {
  let n = 5
  while (spell(0, n) !== 'rain' || spell(0, n + 1) !== 'rain') n++
  const loop = (v, k) =>
      v.desk.sources.filter((s) => name(s) === k && s.loop && !s.over && s.stopped === undefined),
    loud = (v, k) => Math.max(0, ...loop(v, k).map((s) => s.to[0].gain.value))
  // At one in the afternoon.
  const v = village({ more: { clockOffset: 3000 } })
  v.audio.burns([
    { kind: 'flame', x: 60, y: 90 },
    { kind: 'torch', x: 144, y: 96 },
    { kind: 'smoke', x: 144, y: 96 },
  ])
  v.pass(0.1, 2)
  assert(loop(v, 'wind').length === 2 && !loop(v, 'rain').length && !loop(v, 'crickets').length)
  const calm = loud(v, 'wind'),
    faint = loud(v, 'river')
  assert.equal(loud(v, 'fire'), 0, 'the torch is out by day')
  v.s.clockOffset = n * SPELL + 200
  v.pass(2, 4)
  assert(loop(v, 'rain').length === 2 && loud(v, 'wind') > calm)
  // Down by the river, with the map drawn close.
  v.root.scale.setScalar(3)
  v.root.position.set(-(river(96) - 144) * 0.009, 0, 0)
  v.pass(4, 5)
  assert(loud(v, 'river') > 0.15 && loud(v, 'river') > faint * 2)
  v.s.clockOffset = 0
  v.night = true
  v.pass(5, 7)
  assert(loud(v, 'crickets') > 0.01 && loud(v, 'fire') > 0.1)
  assert(loud(v, 'rain') < 0.004)
  v.pass(7, 14)
  assert.equal(loop(v, 'rain').length, 0, 'and is not kept going for nothing')
  v.close()
})

test('Nothing goes on once a game is paused or closed, and the whole thing sleeps when out of sight', async () => {
  const v = village({ zombies: 60 }),
    { desk, audio } = v
  audio.setFullZoom(true)
  v.pass(0.1, 40, (t) => ({ hunting: 5, events: t % 1 < 0.1 ? ['wall', 160, 70, 0, 0, 0] : undefined }))
  assert(desk.sources.some((s) => tunes.includes(name(s))) && desk.sources.some((s) => s.loop))
  audio.enable(false, false)
  const silent = () => desk.sources.every((s) => s.over || s.stopped !== undefined)
  assert(silent())
  desk.at(41)
  assert(desk.sources.every((s) => s.over))
  const n = desk.sources.length
  v.pass(41, 50)
  assert.equal(desk.sources.length, n)
  assert(!audio.bell())
  // The headset comes off, or the page goes behind another.
  audio.enable(true, false)
  v.pass(50, 52)
  audio.enable(false, true)
  assert(silent())
  await new Promise((ok) => setTimeout(ok, 450))
  assert.equal(desk.ctx.state, 'suspended')
  audio.enable(true, false)
  assert.equal(desk.ctx.state, 'running')
  audio.reset()
  assert(silent())
  assert.equal(desk.made, 1, 'the same context all along')
  v.close()
})

test('At thirty times the speed only what would wake somebody is heard', () => {
  const v = village({ people: 1, zombies: 30, more: { sites: [{ sector: 1 }], sleeping: true } })
  v.s.jobs[0] = { arrived: true, total: 900, id: 0, op: 'recipe', station: 1 }
  v.night = true
  v.audio.setFullZoom(true)
  const events = ['wall', 'blow', 'fell', 'built', 'tree', 'bite'].flatMap((k) => [k, 40, 60, 0, 0, 0])
  let tick = 0
  v.pass(0.1, 10, () => ({ tick: (tick += 30), events }))
  for (const k of ['pound', 'hit', 'fall', 'done', 'timber', 'iron', 'talk', 'groan', 'earth'])
    assert.equal(v.all(k).length, 0, k)
  assert(v.all('bite').length >= 2 && v.all('bite').length <= 8)
  v.close()
})

test('The bell rings with fifteen partials, minds its volume, and is not run together', () => {
  const v = village()
  assert(v.audio.bell())
  assert(!v.audio.bell())
  assert.equal(v.all('tone').length, 15)
  v.settings.effects = 0
  v.desk.at(1)
  assert(!v.audio.bell())
  v.audio.previewSound('music')
  assert(v.all('pluck').length >= 3, 'a few notes to try the volume with')
  v.settings.music = 0
  const n = v.desk.sources.length
  v.audio.previewSound('music')
  assert.equal(v.desk.sources.length, n)
  v.close()
})

// ------------------------------------------------------------------- the music
test('Music is mostly silence, never crowded, and follows the mood by degrees', () => {
  // Numbers that look random and are the same every time.
  const dice = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const long = (k) => bank.get(k).x.length / bank.get(k).rate
  function hours(mood, minutes, seed) {
    const notes = [],
      m = composer((sample, how) => notes.push({ sample, ...how }), dice(seed)),
      feel = []
    for (let t = 0; t < minutes * 60; t += 0.1) {
      m.tend(t, mood(t))
      feel.push(m.dread)
      while (notes.at(-1)?.heard === undefined && notes.length) {
        const n = notes.findLast((n) => n.heard === undefined)
        if (!n) break
        n.heard = t
        assert(n.at >= t - 0.05 && n.at < t + 0.45, 'a note is only settled just before it is due')
      }
    }
    return { notes, feel }
  }
  const quiet = (notes, from, to) => {
    let n = 0,
      all = 0
    for (let t = from; t < to; t += 0.5) {
      all++
      if (!notes.some((v) => v.at <= t && v.at + (0.6 * long(v.sample)) / v.rate > t)) n++
    }
    return n / all
  }
  const most = (notes) =>
    Math.max(
      ...notes.map((a) => notes.filter((b) => b.at <= a.at && b.at + long(b.sample) / b.rate > a.at).length),
    )
  const day = hours(() => ({ night: false, danger: 0 }), 20, 11),
    dark = hours(() => ({ night: true, danger: 0 }), 20, 12),
    fight = hours((t) => ({ night: true, danger: t > 60 && t < 220 ? 1 : 0 }), 6, 13)
  for (const [k, { notes }] of Object.entries({ day, dark, fight })) {
    assert(notes.length > 20, k)
    assert(most(notes) <= 12, k + ' is crowded: ' + most(notes))
    for (const n of notes)
      assert(n.rate > 0.35 && n.rate < 2.6 && n.gain > 0 && n.gain < 0.7, JSON.stringify(n))
  }
  assert(
    quiet(day.notes, 0, 1200) > 0.4 && quiet(day.notes, 0, 1200) < 0.85,
    'by day ' + quiet(day.notes, 0, 1200),
  )
  assert(quiet(dark.notes, 0, 1200) > 0.35, 'by night ' + quiet(dark.notes, 0, 1200))
  // Plucked by day, glass by night, and drums only when it matters.
  assert(day.notes.some((n) => n.sample === 'pluck') && !day.notes.some((n) => /glass|drum/.test(n.sample)))
  assert(dark.notes.some((n) => n.sample === 'glass') && !dark.notes.some((n) => n.sample === 'pluck'))
  const drums = fight.notes.filter((n) => n.sample === 'drum' && n.at > 60)
  assert(drums[0].at > 61 && drums[0].at < 66, 'it takes a few seconds to sink in')
  assert(drums.length > 40)
  // After most of a minute of it there is a rest, though the danger is still there.
  assert(drums.some((n, i) => i && n.at < 200 && n.at - drums[i - 1].at > 20))
  for (let i = 1; i < fight.feel.length; i++) assert(Math.abs(fight.feel[i] - fight.feel[i - 1]) < 0.03)
  assert(fight.feel.at(-1) < 0.05, 'and it is over in the end')
  // No two games are alike.
  const other = hours(() => ({ night: false, danger: 0 }), 5, 99).notes.map((n) => n.rate.toFixed(3)),
    first = day.notes.slice(0, other.length).map((n) => n.rate.toFixed(3))
  assert.notDeepEqual(other, first)
})
