import { Vector3 } from './three.mjs'
import { W, H, U, river } from './layout.mjs'
import { daytime } from './economy.mjs'
import { kinds } from './horde.mjs'
import { weather } from './weather.mjs'
import { zoneAt } from './zones.mjs'
import { BEAT, STRUCK, beat } from './crowd.mjs'
import { composer } from './music.mjs'

export const volumes = { master: 75, effects: 100, people: 75, zombies: 75, ambience: 75, music: 35 }
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
const range = (a, b) => a + (b - a) * Math.random()
const pick = (list) => list[Math.floor(Math.random() * list.length)]
// How many sounds may have a place at once. Placing one round the head is several
// times the work of placing it on a page. The loops that make up the surroundings
// are not counted.
const MOST = { headset: 10, page: 16 },
  BRUTE = kinds.indexOf('Brute')
// What each thing that happens sounds like: the sample and the volume it goes by,
// how much it matters, how loud, the lowest and highest pitch, and the least time
// before the same again.
export const happens = {
  scream: ['scream', 'zombies', 9, 1.1, 0.94, 1.06, 1.2],
  lost: ['cry', 'people', 8, 0.85, 0.92, 1.12, 0.3],
  breach: ['crash', 'effects', 8, 0.85, 0.92, 1.05, 0.6],
  bite: ['bite', 'effects', 7, 0.62, 0.9, 1.1, 0.4],
  slam: ['slam', 'effects', 6, 0.75, 0.88, 1.04, 0.9],
  shot: ['shot', 'effects', 6, 0.6, 0.92, 1.12, 0.12],
  blow: ['hit', 'effects', 5, 0.4, 0.92, 1.2, 0.2],
  fell: ['fall', 'effects', 5, 0.42, 0.9, 1.15, 0.3],
  tree: ['timber', 'effects', 4, 0.5, 0.9, 1.08, 1.5],
  built: ['done', 'effects', 4, 0.42, 0.96, 1.04, 2.5],
  wall: ['pound', 'effects', 3, 0.4, 0.86, 1.12, 0.75],
}
// Work goes by what is being worked on. In a workshop that is whatever stands at
// each of its stations, in the order they have in catalog.mjs.
export const gathering = {
  tree: 'chop',
  rock: 'pick',
  coal: 'pick',
  sulfur: 'pick',
  crop: 'leaves',
  herb: 'leaves',
  reeds: 'leaves',
  spring: 'pour',
  fuel: 'pour',
  scrap: 'clank',
  car: 'clank',
  metal: 'ratchet',
  signal: 'ratchet',
  girders: 'iron',
  cloth: 'rip',
  planks: 'crate',
  bricks: 'crate',
  tools: 'search',
  ambulance: 'search',
  patrol: 'search',
}
export const stations = [
  ['saw', 'crate', 'wood'],
  ['bellows', 'iron', 'clank', 'pick'],
  ['stir', 'stir', 'search', 'stir'],
  ['dig', 'stir', 'crate'],
  ['clank', 'ratchet', 'crate'],
  ['write', 'stir', 'ratchet'],
  ['rip', 'wood', 'write'],
  ['crate', 'search', 'crate'],
  ['ratchet', 'ratchet', 'clank'],
  ['pour', 'pour', 'pour'],
  ['clank', 'ratchet', 'crate'],
  ['radio', 'clank', 'radio'],
  ['write', 'write', 'write'],
]
const quieter = { write: 0.4, leaves: 0.55, radio: 0.6, stir: 0.6, rip: 0.65, search: 0.7, bellows: 0.7 }
// How often each is heard out in the open. By day songbirds, more of them among the
// trees, and crows where there is nobody to chase them off. By night an owl.
const songs = { forest: 6, city: 1, quarry: 1, site: 1, hospital: 1, police: 1 },
  crows = { farm: 2, quarry: 2, city: 2, site: 2 },
  owls = { forest: 3, village: 2, farm: 2, field: 1.5, marsh: 1.5 },
  rust = { site: 2.5, city: 2, police: 1.5, hospital: 1.5, quarry: 1.5, farm: 1 }
// Where somebody is, or nothing once they are dead. People indoors are off the map,
// but they can still be heard through the wall.
function whereabouts(frame, loc) {
  if (!loc.kind) return loc
  const list = frame?.[loc.kind],
    k = 4 * loc.i
  if (!list || k + 3 >= list.length || list[k + 3] === -1) return null
  return { x: list[k], y: list[k + 1], indoors: list[k + 3] < -1 }
}

// Physical bell modes, including the low hum, minor third, upper partials and
// split resonances. The first strike can play before the sample worker is ready.
function toll(ctx, bus, when, register) {
  const modes = [
    [165, 0.094, 4.8],
    [166.1, 0.052, 4.6],
    [330, 0.17, 4.3],
    [331.4, 0.087, 4],
    [396, 0.095, 3.2],
    [494, 0.051, 2.6],
    [659, 0.109, 2.65],
    [668, 0.028, 2.3],
    [883, 0.054, 1.6],
    [1117, 0.044, 1.23],
    [1490, 0.042, 0.8],
    [1931, 0.033, 0.5],
    [2620, 0.036, 0.21],
    [3761, 0.035, 0.11],
    [5041, 0.022, 0.055],
  ]
  for (const [freq, gain, duration] of modes) {
    const osc = ctx.createOscillator(),
      env = ctx.createGain()
    osc.frequency.value = freq
    env.gain.setValueAtTime(0, when)
    env.gain.linearRampToValueAtTime(gain, when + 0.003)
    env.gain.exponentialRampToValueAtTime(gain * 0.001, when + duration)
    osc.connect(env).connect(bus)
    register(osc)
    osc.start(when)
    osc.stop(when + duration + 0.005)
  }
}
export function soundscape(settings, buildings, createBank, spots = []) {
  let ctx,
    master,
    aside,
    worker,
    active = false,
    fullZoom = false,
    hidden = false,
    preview = false,
    failed = false,
    asleep = 0
  let frame,
    state,
    breeds = [],
    fires = [],
    sky = weather(null, 0),
    night = false,
    lastTick = -1,
    lastPan = -1,
    lastBell = -1,
    lastNews = 0,
    next = {},
    reply = null,
    // How the map lay when it was last drawn, and where that puts the player's ears
    // over it, in village metres.
    lie = null
  const ear = { x: W / 2, y: H / 2, z: 90, scale: 1 }
  // How much is going on: blows and shots in the last moment, zombies at the walls,
  // something to be afraid of, and something for the crows.
  let crowd = 0,
    crowdAt = 0,
    siege = 0,
    alarm = 0,
    carrion = 0
  const pool = new Map(),
    buses = {},
    playing = new Set(),
    beds = new Map(),
    heard = new Map(),
    rising = new Uint8Array(1024),
    spot = new Vector3()
  const trees = spots.filter((p) => p.kind === 'tree')
  const level = (k) => clamp(Number(settings[k]) / 100, 0, 1)
  const ready = () => ctx && ctx.state !== 'closed'
  const available = (k) => ready() && level('master') && level(k) && !hidden
  function mix() {
    if (!ready()) return
    for (const [key, node] of Object.entries(buses))
      node.gain.setTargetAtTime(hidden ? 0 : level(key), ctx.currentTime, 0.018)
  }
  function wake() {
    if (hidden || !level('master') || failed) return
    clearTimeout(asleep)
    try {
      if (!ready()) {
        const Context = window.AudioContext || window.webkitAudioContext
        ctx = new Context({ latencyHint: 'interactive' })
        master = buses.master = ctx.createGain()
        const compressor = ctx.createDynamicsCompressor()
        compressor.threshold.value = -10
        compressor.knee.value = 8
        compressor.ratio.value = 6
        compressor.attack.value = 0.004
        compressor.release.value = 0.27
        master.connect(compressor).connect(ctx.destination)
        // The music stands aside when there is something to listen for.
        aside = ctx.createGain()
        aside.connect(master)
        for (const k of Object.keys(volumes))
          if (k !== 'master') {
            buses[k] = ctx.createGain()
            buses[k].connect(k === 'music' ? aside : master)
          }
        // Two quiet, filtered reflections from opposite sides of the street.
        // A single pair of delays is shared by every source, even at the horde cap.
        if (ctx.createDelay && ctx.createStereoPanner) {
          const walls = ctx.createBiquadFilter()
          walls.type = 'lowpass'
          walls.frequency.value = 2400
          for (const key of ['effects', 'people', 'zombies']) buses[key].connect(walls)
          for (const [lag, pan, amount] of [
            [0.057, -0.65, 0.115],
            [0.114, 0.7, 0.078],
          ]) {
            const delay = ctx.createDelay(0.2),
              bounce = ctx.createStereoPanner(),
              volume = ctx.createGain()
            delay.delayTime.value = lag
            bounce.pan.value = pan
            volume.gain.value = amount
            walls.connect(delay).connect(bounce).connect(volume).connect(master)
          }
        }
        mix()
        if (!pool.size) stock()
      }
      if (ctx.state !== 'running') ctx.resume().catch(() => {})
    } catch (err) {
      failed = true
      console.warn('Sound unavailable', err)
    }
  }
  // The samples arrive one by one. `wood0` and `wood1` are both kinds of `wood`.
  function stock() {
    try {
      worker = createBank()
      worker.onmessage = ({ data }) => {
        if (data.done) return void (worker = null)
        const b = ctx.createBuffer(1, data.buf.length, data.rate),
          name = data.key.replace(/\d+$/, '')
        b.copyToChannel(data.buf, 0)
        if (!pool.has(name)) pool.set(name, [])
        pool.get(name).push(b)
      }
      worker.onerror = () => {
        worker = null
      }
    } catch {
      worker = null
    }
  }

  // ------------------------------------------------------------------- placing
  // Where the ears are. In a headset that is where the head is. On a page it is the
  // middle of the picture, and further off the more of the map can be seen.
  function listen() {
    const { root, camera, vr } = lie
    root.updateWorldMatrix(true, false)
    if (vr) {
      root.worldToLocal(spot.setFromMatrixPosition(camera.matrixWorld))
      // A table at arm's length sounds as near as it looks, not as far as it would be.
      return void Object.assign(ear, {
        x: spot.x / U + W / 2,
        y: H / 2 - spot.y / U,
        z: spot.z / U,
        scale: 0.45,
      })
    }
    const seen = (x, y) => {
      spot.set((x - W / 2) * U, (H / 2 - y) * U, 0).applyMatrix4(root.matrixWorld)
      return spot.project(camera)
    }
    const { x: a, y: b } = seen(W / 2, H / 2),
      { x: c, y: d } = seen(W / 2 + 1, H / 2),
      { x: e, y: f } = seen(W / 2, H / 2 + 1),
      size = (c - a) * (f - b) - (e - a) * (d - b) || 1e-9
    ear.x = W / 2 + (b * (e - a) - a * (f - b)) / size
    ear.y = H / 2 + (a * (d - b) - b * (c - a)) / size
    ear.z = 0.6 / Math.sqrt(Math.abs(size))
    ear.scale = 1
  }
  const far = (x, y) => ear.scale * Math.hypot(x - ear.x, y - ear.y, ear.z)
  // How loud something is from there. What has to carry fades less.
  const fades = (r, carry) => clamp((60 / Math.max(r, 1)) ** (0.6 / carry), 0.22, 1.2)
  // A place round the head in a headset, and left or right on a page.
  function aim() {
    if (!lie?.vr || !ctx.createPanner) return ctx.createStereoPanner?.() || ctx.createGain()
    const p = ctx.createPanner()
    p.panningModel = 'HRTF'
    // How loud it is has been seen to already.
    p.rolloffFactor = 0
    return p
  }
  function put(v, at, first) {
    const t = ctx.currentTime,
      { p } = v
    if (lie) {
      spot.set((at.x - W / 2) * U, (H / 2 - at.y) * U, 0.01).applyMatrix4(lie.root.matrixWorld)
      let side
      if (lie.vr || p.positionX) {
        spot.applyMatrix4(lie.camera.matrixWorldInverse)
        side = spot.x / Math.max(0.19, Math.hypot(spot.x, spot.z) * 0.74)
      } else side = spot.project(lie.camera).x
      side = clamp(side, -0.87, 0.87)
      if (p.positionX) {
        p.positionX.value = spot.x
        p.positionY.value = spot.y
        p.positionZ.value = spot.z
      } else if (first && p.pan) p.pan.value = side
      else p.pan?.setTargetAtTime(side, t, 0.04)
    }
    if (v.bed) return
    const gain = v.gain * fades(far(at.x, at.y), v.carry)
    if (first) v.g.gain.value = gain
    else v.g.gain.setTargetAtTime(gain, t, 0.05)
  }

  // ------------------------------------------------------------------- playing
  function stop(v) {
    if (v.ended) return
    v.ended = true
    const now = ctx.currentTime
    v.g.gain.cancelScheduledValues(now)
    v.g.gain.setTargetAtTime(0, now, 0.013)
    for (const s of v.sources) s.stop(now + 0.07)
  }
  function stopAll() {
    for (const v of playing) stop(v)
    for (const name of beds.keys()) unmake(name, 0.09)
    heard.clear()
    music.hush()
    reply = null
  }
  function setFullZoom(on) {
    if (on === fullZoom) return
    fullZoom = on
    if (on) return
    // Cancel the conversation, including any pending reply. Sound-menu
    // previews have no map location and remain available at any zoom.
    reply = null
    delete next.chat
    delete next.moan
    for (const v of playing) if (v.loc && v.chatter) stop(v)
  }
  // When there are as many as there may be, the least of them makes way.
  function room(rank) {
    let n = 0,
      least
    for (const v of playing) {
      if (v.ended) continue
      n++
      if (!least || v.rank < least.rank || (v.rank === least.rank && v.began < least.began)) least = v
    }
    if (n < (lie?.vr ? MOST.headset : MOST.page)) return true
    if (least.rank > rank || (least.rank === rank && ctx.currentTime - least.began < 0.5)) return false
    stop(least)
    return true
  }
  function channel(name, { group, gain, loc, rank = 1, carry = 1, chatter, pan = 0 }) {
    const g = ctx.createGain(),
      p = loc ? aim() : ctx.createStereoPanner?.() || ctx.createGain()
    const v = {
      name,
      group,
      g,
      p,
      loc,
      gain,
      rank,
      carry,
      chatter,
      sources: new Set(),
      began: ctx.currentTime,
    }
    g.connect(p).connect(buses[group])
    g.gain.value = gain
    if (p.pan) p.pan.value = pan
    // In its place from the first moment, or the edge of it is heard from elsewhere.
    if (loc) put(v, whereabouts(frame, loc) || ear, true)
    v.add = (source) => {
      v.sources.add(source)
      source.onended = () => {
        v.sources.delete(source)
        if (v.sources.size) return
        g.disconnect()
        p.disconnect()
        playing.delete(v)
      }
    }
    playing.add(v)
    return v
  }
  // Says how long it lasts, or nothing if it cannot be heard.
  function play(name, how) {
    const { group, loc, rate = 1, delay = 0, rank = 1 } = how,
      buffer = available(group) && pool.has(name) && pick(pool.get(name)),
      at = loc && whereabouts(frame, loc)
    if (!buffer || (loc && !at) || !room(rank)) return
    const source = ctx.createBufferSource(),
      // Through a wall, unless the roof is off and the player is looking in.
      muffled = at?.indoors && ctx.createBiquadFilter && far(at.x, at.y) > 14,
      v = channel(name, muffled ? { ...how, gain: how.gain * 0.75 } : how)
    source.buffer = buffer
    source.playbackRate.value = rate
    if (muffled) {
      const wall = ctx.createBiquadFilter()
      wall.type = 'lowpass'
      wall.frequency.value = 750
      source.connect(wall).connect(v.g)
    } else source.connect(v.g)
    v.add(source)
    source.start(ctx.currentTime + delay)
    return buffer.duration / rate
  }
  function bell(test = false) {
    wake()
    if (!available('effects') || (!active && !test)) return false
    const now = ctx.currentTime
    if (now - lastBell < 0.18) return false
    lastBell = now
    const ringing = [...playing].filter((v) => !v.ended && v.name === 'bell')
    if (ringing.length >= 2) stop(ringing[0])
    room(10)
    const { x, y } = buildings[0],
      loc = test ? null : { x, y },
      v = channel('bell', { group: 'effects', gain: 1, rank: 10, carry: 4, loc })
    toll(ctx, v.g, now + 0.004, v.add)
    return true
  }
  // One note, at a time still to come.
  const notes = new Set()
  function sound(name, { at, rate, gain, pan = 0, bend = 1 }) {
    if (!available('music') || !pool.has(name) || notes.size >= 8) return
    const source = ctx.createBufferSource(),
      g = ctx.createGain(),
      p = ctx.createStereoPanner?.() || ctx.createGain()
    source.buffer = pick(pool.get(name))
    source.playbackRate.value = rate
    if (bend !== 1) {
      source.playbackRate.setValueAtTime(rate, at)
      source.playbackRate.linearRampToValueAtTime(rate * bend, at + source.buffer.duration / rate)
    }
    g.gain.value = gain
    if (p.pan) p.pan.value = pan
    source.connect(g).connect(p).connect(buses.music)
    const n = { g, stop: (t) => source.stop(t) }
    source.onended = () => {
      p.disconnect()
      notes.delete(n)
    }
    notes.add(n)
    source.start(Math.max(at, ctx.currentTime))
  }
  const tune = composer(sound),
    music = {
      ...tune,
      // Whatever is still ringing dies away with it.
      hush() {
        tune.hush()
        for (const { g, stop } of notes) {
          g.gain.setTargetAtTime(0, ctx.currentTime, 0.12)
          stop(ctx.currentTime + 0.7)
        }
      },
    }
  function makeWay(t, rank) {
    aside.gain.cancelScheduledValues?.(t)
    aside.gain.setTargetAtTime(rank > 5 ? 0.3 : 0.6, t, 0.05)
    aside.gain.setTargetAtTime(1, t + 1.4, 1.3)
  }

  // -------------------------------------------------------------- surroundings
  // A loop that comes and goes slowly, and is only there while it can be heard.
  function bed(name, sample, want, { rate = 1, pan = 0, loc } = {}) {
    let v = beds.get(name)
    const t = ctx.currentTime
    if (!v) {
      if (want < 0.004 || !pool.has(sample)) return
      const source = ctx.createBufferSource(),
        g = ctx.createGain(),
        p = loc ? aim() : ctx.createStereoPanner?.() || ctx.createGain()
      source.buffer = pool.get(sample)[0]
      source.loop = true
      source.playbackRate.value = rate
      g.gain.value = 0
      if (p.pan) p.pan.value = pan
      source.connect(g).connect(p).connect(buses.ambience)
      source.onended = () => p.disconnect()
      source.start(t, range(0, source.buffer.duration))
      beds.set(name, (v = { bed: true, source, g, p, loc, needed: t }))
      if (loc) put(v, loc, true)
    }
    v.loc = loc
    if (want >= 0.004) v.needed = t
    else if (t - v.needed > 6) return unmake(name, 0.1)
    v.g.gain.setTargetAtTime(want, t, 1.1)
  }
  function unmake(name, slow) {
    const v = beds.get(name),
      t = ctx.currentTime
    if (!v) return
    beds.delete(name)
    v.g.gain.cancelScheduledValues(t)
    v.g.gain.setTargetAtTime(0, t, slow)
    v.source.stop(t + slow * 7)
  }
  function air(t, hour) {
    if (t < next.air || !available('ambience')) return
    next.air = t + 0.25
    const x = clamp(ear.x, 0, W),
      y = clamp(ear.y, 0, H),
      // The closer the map is held, or the further in the page is zoomed, the louder.
      close = fades(far(x, y), 1) / 1.2,
      { rain, wind } = sky,
      within = (r, reach) => clamp(1 - r / reach, 0, 1) ** 2
    for (const [k, side] of [
      ['left', -1],
      ['right', 1],
    ]) {
      bed('wind ' + k, 'wind', 0.13 * wind * close, { pan: 0.7 * side, rate: side < 0 ? 1 : 0.87 })
      bed('rain ' + k, 'rain', 0.2 * rain * (0.4 + 0.6 * close), {
        pan: 0.8 * side,
        rate: side < 0 ? 1 : 0.94,
      })
    }
    bed('howl', 'howl', 0.13 * Math.max(0, wind - 1.2) * close)
    const dark = night || hour < 6.5 || hour > 19.5,
      grass = /city|quarry|site|hospital|police/.test(zoneAt(x, y).key) ? 0.25 : 1
    bed('crickets', 'crickets', night ? 0.045 * close * grass * clamp(1 - 1.6 * rain, 0, 1) : 0)
    // The nearest bend of the river.
    let bend = y
    for (const n of [-12, -6, 0, 6, 12])
      if (far(river(y + n), y + n) < far(river(bend), bend)) bend = clamp(y + n, 0, H)
    const bank = { x: river(bend), y: bend }
    bed('river', 'river', 0.42 * within(far(bank.x, bank.y), 150), { loc: bank })
    // And the nearest fire. Torches are only lit after dark.
    let hearth = null
    for (const f of fires)
      if ((dark || f.kind !== 'torch') && (!hearth || far(f.x, f.y) < far(hearth.x, hearth.y))) hearth = f
    bed('fire', 'fire', hearth ? 0.4 * within(far(hearth.x, hearth.y), 95) : 0, {
      loc: hearth || beds.get('fire')?.loc || bank,
    })
  }
  // A bird, a crow, an owl, or something rusty moving in the wind.
  function wildlife(t, hour) {
    if (t < next.field || !available('ambience')) return
    const dawn = hour > 4.5 && hour < 8,
      zone = zoneAt(clamp(ear.x, 0, W), clamp(ear.y, 0, H)).key,
      wet = 1 - 0.85 * Math.min(1, sky.rain),
      list = night
        ? [['owl', (owls[zone] ?? 0.6) * wet, 0.2]]
        : [
            ['bird', (songs[zone] ?? 3) * wet * (1 - 0.5 * sky.fog), 0.17],
            ['crow', (crows[zone] ?? 1) * (0.3 + 0.8 * sky.cloud + carrion), 0.2],
          ]
    if (dawn) list.push(['bird', 3 * wet, 0.17])
    list.push(['creak', (rust[zone] ?? 0.2) * sky.wind * 0.6, 0.11])
    next.field = t + range(5, 12) * (dawn ? 0.5 : 1) * (1 + 0.6 * sky.rain)
    let roll = Math.random() * list.reduce((n, v) => n + v[1], 0)
    const [name, , gain] = list.find((v) => (roll -= v[1]) < 0) || list[0]
    // Out of the nearest of a few trees. The crane does its own creaking.
    let loc = { x: ear.x + range(-60, 60), y: ear.y + range(-45, 45) }
    if (name === 'creak' && zone === 'site') loc = { x: 173, y: 171.4 }
    else if (name !== 'creak' && trees.length)
      loc = Array.from({ length: 6 }, () => pick(trees)).reduce((a, b) =>
        far(b.x, b.y) < far(a.x, a.y) ? b : a,
      )
    const { x, y } = loc
    play(name, { group: 'ambience', gain, loc: { x, y }, rank: 0, carry: 1.6, rate: range(0.9, 1.1) })
  }

  // -------------------------------------------------------- people and the dead
  // One of them, and more likely somebody close by than somebody across the map.
  function nearby(kind, total, weigh) {
    const list = frame[kind]
    let sum = 0,
      out = -1
    for (let i = 0; i < total; i++) {
      const w = weigh(i, list[4 * i + 3])
      if (!w) continue
      const chance = w / (25 + far(list[4 * i], list[4 * i + 1])) ** 2
      sum += chance
      if (Math.random() * sum < chance) out = i
    }
    return out
  }
  const canSpeak = (i) =>
    state.hp[i] > 0 && !state.care[i] && frame.people[i * 4 + 3] !== -1 && state.jobs[i]?.op !== 'hide'
  function talk(i, answer) {
    const hurry = frame.people[i * 4 + 3] === 1
    return play('talk', {
      group: 'people',
      gain: hurry ? 0.42 : 0.3,
      loc: { kind: 'people', i },
      rank: 2,
      chatter: true,
      rate: (0.94 + (i % 5) * 0.026) * (hurry ? 1.22 : 1) * range(0.97, 1.03) * (answer ? 0.96 : 1),
    })
  }
  function conversation(t) {
    if (!available('people') || !pool.has('talk')) return
    if (reply && t >= reply.time) {
      if (canSpeak(reply.i) && canSpeak(reply.from)) talk(reply.i, true)
      reply = null
    }
    if (t < next.chat) return
    next.chat = t + range(6, 10)
    const total = state.hp.length,
      p = frame.people,
      i = nearby('people', total, (k) => canSpeak(k)),
      duration = i >= 0 && talk(i, false)
    if (!duration) return
    let dist = Infinity,
      other = -1
    for (let k = 0; k < total; k++) {
      const d = (p[4 * i] - p[4 * k]) ** 2 + (p[4 * i + 1] - p[4 * k + 1]) ** 2
      if (k === i || d >= dist || !canSpeak(k)) continue
      dist = d
      other = k
    }
    if (other >= 0) reply = { time: t + duration + range(0.14, 0.56), i: other, from: i }
  }
  function moan(t, total) {
    if (t < next.moan || !available('zombies') || !pool.has('groan')) return
    // One of those about, more often one that is after somebody. A full horde uses
    // the same number of sound nodes as a small opening wave.
    const who = nearby('zombies', total, (_, mode) => (mode < 0 || mode >= 6 ? 0 : mode === 3 ? 5 : 1))
    if (who < 0) return
    const hunts = frame.zombies[4 * who + 3] === 3
    play(hunts && pool.has('snarl') ? 'snarl' : 'groan', {
      group: 'zombies',
      gain: hunts ? 0.42 : 0.3,
      loc: { kind: 'zombies', i: who },
      rank: 2,
      chatter: true,
      // Big ones are deeper, and quick ones higher.
      rate: range(0.88, 1.1) * ({ Brute: 0.72, Runner: 1.14, Screamer: 1.25 }[kinds[breeds[who]]] || 1),
    })
    next.moan = t + range(3.5, 6.8) * (night ? 0.71 : 1) * (total > 50 ? 0.79 : 1)
  }
  // Nails in the soil, a moment before they can be seen.
  function risers(t, total) {
    const z = frame.zombies
    let best = -1
    for (let i = 0; i < total; i++) {
      const mode = z[i * 4 + 3],
        out = mode > 6.01
      if (
        out &&
        !rising[i] &&
        next.begun &&
        (best < 0 || far(z[4 * i], z[4 * i + 1]) < far(z[4 * best], z[4 * best + 1]))
      )
        best = i
      rising[i] = out ? 1 : 0
    }
    if (best < 0 || t < next.rise || !through(3, t - next.rise)) return
    next.rise = t + 2.8
    play('earth', {
      group: 'zombies',
      gain: 0.42,
      loc: { kind: 'zombies', i: best },
      rank: 3,
      rate: range(0.9, 1.1),
    })
  }

  // ---------------------------------------------------------------------- work
  function craft(i) {
    const j = state.jobs[i]
    if (!j?.arrived || !j.total || j.stalled || !state.hp[i] || state.care[i]) return
    if (j.op === 'gather') return gathering[spots[j.spot]?.kind] || 'search'
    const q = state.sites?.[j.id]
    // Every wall is made of what comes next: timber, stone, and then steel.
    if (j.op === 'wall') return ['wood', 'pick', 'iron', 'iron'][q?.wall || 0]
    if (/^(raise|repair|fit:|upgrade|sector|residence|nursery|school|bed|crate|claim)/.test(j.op))
      return 'wood'
    if (/^(scavenge|strip)/.test(j.op)) return 'search'
    if (j.op.startsWith('bench')) return 'clank'
    if (j.op === 'clear') return 'hit'
    if (/^(town|study):/.test(j.op)) return 'write'
    if (j.op.startsWith('train:')) return 'wood'
    return stations[q?.sector]?.[j.station]
  }
  // Two people at most are listened to at a time, for a few strokes each, and those
  // land when they are seen to.
  function work(t, tick, lag) {
    if (!available('effects')) return
    if (t >= next.work && heard.size < 2) {
      const taken = [...heard.values()].map((w) => w.what),
        i = nearby('people', state.jobs.length, (k) => {
          const what = !heard.has(k) && craft(k)
          return what && !taken.includes(what)
        })
      next.work = t + (i < 0 ? 0.7 : range(1.4, 3.6))
      if (i >= 0) heard.set(i, { what: craft(i), left: 3 + Math.floor(Math.random() * 5), next: 0 })
    }
    for (const [i, w] of heard) {
      if (w.left <= 0 || craft(i) !== w.what) {
        heard.delete(i)
        continue
      }
      const seen = Math.floor((frame.people[i * 4 + 2] + Math.PI) / (2 * Math.PI)),
        act = BEAT[seen] ? seen : 3,
        now = beat(act, i, tick * 0.1) - STRUCK,
        was = now - BEAT[act] * 0.1,
        stroke = Math.floor(now)
      if (stroke === Math.floor(was) || t < w.next || crowd > 1.3) continue
      const length = play(w.what, {
        group: 'effects',
        gain: 0.3 * (quieter[w.what] || 1) * range(0.75, 1),
        loc: { kind: 'people', i },
        rate: range(0.93, 1.07),
        delay: ((stroke - was) / (now - was)) * lag,
      })
      w.next = t + Math.max(0.32, 0.85 * (length || 0))
      // What takes a second and a half is not done seven times over.
      w.left -= length > 0.8 ? 2 : 1
    }
  }

  // ---------------------------------------------------------------------- news
  // Every blow and shot adds to the crowd, which thins out by itself. The more
  // something matters, the more of a crowd it can still get through, and so can
  // whatever has not been heard for a while. Or a fight would drown out the walls.
  // A scream, a death or a wall giving way is never held back.
  function through(rank, waited) {
    if (rank < 8 && crowd > rank * 0.36 + clamp(waited, 0, 3) * 0.5) return false
    crowd++
    return true
  }
  function thunder(x, y, t) {
    if (t < (next.thunder || 0)) return
    next.thunder = t + (state.sleeping ? 15 : 2)
    const r = Math.hypot(x - ear.x, y - ear.y),
      close = clamp(1.15 - r / 140, 0, 1),
      // It takes a moment to get here.
      how = { group: 'ambience', loc: { x, y }, carry: 3, delay: r / 340 }
    if (close > 0.2) play('crack', { ...how, gain: 0.9 * close, rank: 7, rate: range(0.85, 1.05) })
    play('roll', { ...how, gain: 0.8, rank: 6, rate: range(0.78, 1.05) })
  }
  function happen(events, t) {
    const list = [],
      resting = state.sleeping
    for (let i = 0; i < events.length; i += 6) {
      const [event, x, y, , who] = events.slice(i, i + 6)
      if (event === 'thunder') thunder(x, y, t)
      if (event === 'wall') siege++
      if (event === 'lost' || event === 'fell') carrion = Math.min(3, carrion + 0.4)
      const kind = event === 'wall' && breeds[who] === BRUTE ? 'slam' : event
      if (happens[kind]) list.push({ kind, x, y, r: far(x, y) })
    }
    // What matters most first, and the nearest of those.
    list.sort((a, b) => happens[b.kind][2] - happens[a.kind][2] || a.r - b.r)
    for (const { kind, x, y } of list) {
      const [name, group, rank, gain, low, high, gap] = happens[kind]
      // Through the night at thirty times the speed, only what might wake somebody.
      if ((resting && rank < 6) || t < (next[kind] || 0) || !through(rank, t - (next[kind] || 0))) continue
      next[kind] = t + (resting ? 4 * gap : kind === 'wall' ? gap / Math.sqrt(1 + siege / 4) : gap)
      const how = { group, loc: { x, y }, rank, carry: rank > 7 ? 2.5 : 1.3 }
      play(name, { ...how, gain, rate: range(low, high) })
      if (kind === 'lost') play('fall', { ...how, group: 'effects', gain: 0.4, rank: 5, delay: 0.5 })
      if (kind === 'fell' && Math.random() < 0.5)
        play('gasp', { ...how, group: 'zombies', gain: 0.32, rank: 4, rate: range(0.85, 1.2) })
      if (rank > 7) alarm = 1
      if (rank > 4) makeWay(t, rank)
    }
  }
  function update(d, isNight) {
    if (d.breeds) breeds = d.breeds
    if (!d.frame) return
    frame = d.frame
    state = d.s || state
    if (!state) return
    const advancing = d.tick > lastTick
    lastTick = d.tick
    if (!active || !advancing || hidden || !ready() || ctx.state !== 'running' || !level('master')) return
    const t = ctx.currentTime,
      lag = clamp(t - lastNews, 0, 0.12),
      { hour } = daytime(d.tick, state.clockOffset)
    lastNews = t
    crowd = Math.max(0, crowd - (t - crowdAt) * 2)
    siege *= Math.exp((crowdAt - t) / 3)
    alarm *= Math.exp((crowdAt - t) / 6)
    carrion *= Math.exp((crowdAt - t) / 90)
    crowdAt = t
    if (next.field === undefined) next = { field: t + 1.35, work: 0, rise: 0, air: 0, sky: 0 }
    if (night !== isNight) next.field = t + 0.36
    night = isNight
    if (t >= next.sky) {
      next.sky = t + 0.5
      sky = weather(state, d.tick)
    }
    if (d.events) happen(d.events, t)
    air(t, hour)
    // Whoever is halfway out of the ground when a game is opened has been heard.
    if (!state.sleeping) risers(t, d.count)
    next.begun = true
    wildlife(t, hour)
    music.tend(t, {
      night,
      danger: state.sleeping ? 0 : clamp(0.2 * (d.hunting || 0) + 0.12 * siege + alarm, 0, 1),
    })
    if (state.sleeping) return
    if (fullZoom) {
      next.chat ??= t + 0.68
      next.moan ??= t + 2.63
      conversation(t)
      moan(t, d.count)
    }
    work(t, d.tick, lag)
  }
  function orient(root, camera, vr, now) {
    const moved = lie && lie.vr !== vr
    lie = { root, camera, vr }
    if (!active || !ready() || now - lastPan < 45) return
    lastPan = now
    listen()
    // Going into the headset or out of it, fire and water start again, placed the
    // other way. Anything shorter is over before it matters.
    if (moved) for (const [name, v] of beds) if (v.loc) unmake(name, 0.1)
    for (const v of beds.values()) if (v.loc) put(v, v.loc)
    for (const v of playing) {
      if (!v.loc || v.ended) continue
      const at = whereabouts(frame, v.loc)
      if (at) put(v, at)
      else stop(v)
    }
  }

  // -------------------------------------------------------------------- outside
  function enable(on, obscured, inPreview = false) {
    const changed = active !== on || hidden !== obscured || preview !== inPreview
    hidden = obscured
    preview = inPreview
    active = on
    if (changed) {
      stopAll()
      lastBell = -1
      next = {}
    }
    if (!hidden && ready() && (on || inPreview)) wake()
    mix()
    // Nobody is there to hear it, so the whole thing rests once it has faded.
    clearTimeout(asleep)
    if (hidden && ready()) asleep = setTimeout(() => ctx.suspend?.().catch(() => {}), 400)
  }
  function reset() {
    stopAll()
    state = frame = null
    lastTick = -1
    next = {}
    breeds = []
    rising.fill(0)
    crowd = siege = alarm = carrion = 0
  }
  function previewSound(key) {
    wake()
    mix()
    if (!ready()) return
    for (const v of playing) if (v.group === key || key === 'master') stop(v)
    if (key === 'master' || key === 'effects') return bell(true)
    if (key === 'music') {
      music.hush()
      return music.taste(ctx.currentTime + 0.05)
    }
    const [name, gain] = { zombies: ['groan', 0.42], people: ['talk', 0.4], ambience: ['bird', 0.25] }[key]
    play(name, { group: key, gain, rank: 3 })
  }
  // Quiet wooden taps for the menus, and a low toll for the very end. Made once,
  // then replayed from memory.
  const taps = new Map()
  let lastTap = -1
  function cue(kind) {
    wake()
    if (!available('effects') || !ctx.createBuffer) return
    const now = ctx.currentTime,
      [length, amount, notes] = {
        press: [0.07, 0.2, [[0, 640, 480, 62]]],
        back: [0.08, 0.17, [[0, 430, 320, 55]]],
        move: [0.05, 0.12, [[0, 760, 690, 95]]],
        deny: [
          0.17,
          0.2,
          [
            [0, 230, 205, 44],
            [0.075, 196, 172, 40],
          ],
        ],
        alert: [
          0.5,
          0.24,
          [
            [0, 520, 515, 11],
            [0.17, 392, 388, 10],
          ],
        ],
        // Three notes going up, for a milestone.
        goal: [
          1.5,
          0.26,
          [
            [0, 523, 522, 4.5],
            [0.16, 659, 658, 4.2],
            [0.32, 784, 783, 3.2],
          ],
        ],
        fallen: [
          4.2,
          0.34,
          [
            [0, 174, 173, 1.7],
            [1.3, 130, 129.4, 1.6],
          ],
        ],
      }[kind]
    if (now - lastTap < 0.045 && lastTap >= 0) return
    lastTap = now
    if (!taps.has(kind)) {
      const rate = 22050,
        data = new Float32Array(Math.ceil(length * rate))
      for (const [from, high, low, fall] of notes) {
        let phase = 0
        for (let i = Math.floor(from * rate); i < data.length; i++) {
          const t = i / rate - from
          phase += (Math.PI * 2 * (low + (high - low) * Math.exp(-t * 40))) / rate
          const knock = t < 0.004 ? (Math.random() * 2 - 1) * (1 - t / 0.004) * 0.5 : 0
          data[i] +=
            (Math.sin(phase) + 0.28 * Math.sin(phase * 2.76) + knock) *
            Math.exp(-t * fall) *
            Math.min(1, t * 900)
        }
      }
      for (let i = 0; i < 80; i++) data[data.length - 1 - i] *= i / 80
      const buffer = ctx.createBuffer(1, data.length, rate)
      buffer.copyToChannel(data, 0)
      taps.set(kind, buffer)
    }
    const source = ctx.createBufferSource(),
      gain = ctx.createGain()
    source.buffer = taps.get(kind)
    gain.gain.value = amount
    source.connect(gain).connect(buses.effects)
    source.onended = () => gain.disconnect()
    source.start(now)
  }
  function status() {
    if (!level('master')) return 'Everything is switched off.'
    if (failed) return 'This browser cannot play sound.'
    if (ctx?.state !== 'running') return 'Test the bell to start the sound.'
    return !pool.size && !worker
      ? 'Only the bell is working. Reopen the game to hear the village.'
      : 'Saved on this device.'
  }
  return {
    wake,
    enable,
    reset,
    setFullZoom,
    update,
    orient,
    // Whatever is burning, and where, from the list the flames are drawn from.
    burns: (flames) => (fires = flames.filter((f) => f.kind === 'flame' || f.kind === 'torch')),
    previewSound,
    bell,
    cue,
    status,
  }
}
