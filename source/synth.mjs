// This short-lived worker makes every sound in the game out of numbers, once, and
// never touches the village's own random numbers. The mixer places each of them as
// the map moves.
//
// Each step works through a whole stretch of sound in one plain loop, which is many
// times quicker than passing every sample through a chain of functions.
const { sin, cos, exp, min, max, abs, tan, tanh, floor, ceil, PI } = Math,
  tau = PI * 2
// Hiss and sharp edges need the full rate. Voices and music get by on less, and
// whatever is low on less still, which saves room and time.
export const FULL = 22050,
  VOICE = 16000,
  LOW = 11025
const ramp = (x) => max(0, min(1, x)),
  fade = (t, d, a, b) => ramp(t / a) * ramp((d - t) / b),
  dies = (fall) => (t) => exp((-6.9 * t) / fall),
  hump = (d) => (t) => sin(PI * ramp(t / d)) ** 2
const vowels = [
  [450, 1040, 2450],
  [550, 1680, 2440],
  [320, 2150, 2890],
  [700, 1230, 2610],
  [330, 850, 2100],
  [460, 1920, 2650],
  [280, 1170, 2070],
]
export function generate(emit, seed = Date.now()) {
  let hz = FULL,
    grain = 0
  // One long stretch of noise, read from a different place each time.
  const dust = new Float32Array(1 << 18),
    mask = dust.length - 1
  for (let i = 0; i <= mask; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    dust[i] = seed / 2147483648
  }
  const rnd = () => 0.5 + 0.5 * dust[(grain = (grain + 7919) & mask)],
    between = (lo, hi) => lo + (hi - lo) * rnd(),
    about = (x, by = 0.06) => x * between(1 - by, 1 + by),
    times = (n, fn) => {
      for (let i = 0; i < n; i++) fn(i)
    }

  // -------------------------------------------------------------------- tools
  const empty = (sec) => new Float32Array(ceil(sec * hz))
  function hiss(sec) {
    const x = empty(sec),
      from = floor(rnd() * mask)
    for (let i = 0; i < x.length; i++) x[i] = dust[(from + i) & mask]
    return x
  }
  // Lets through what lies round one pitch, which may move.
  function band(x, f, width) {
    const out = new Float32Array(x.length),
      moves = typeof f === 'function',
      b = tan((PI * min(width, hz * 0.4)) / hz),
      n = 1 / (1 + b),
      q = (1 - b) * n
    let p = 0,
      x1 = 0,
      x2 = 0,
      y1 = 0,
      y2 = 0
    for (let i = 0; i < x.length; i++) {
      if (!i || (moves && i % 32 === 0)) p = 2 * n * cos((tau * min(moves ? f(i / hz) : f, hz * 0.45)) / hz)
      const y = b * n * (x[i] - x2) + p * y1 - q * y2
      x2 = x1
      x1 = x[i]
      y2 = y1
      y1 = out[i] = y
    }
    return out
  }
  // Takes away everything above a pitch, or everything below it.
  function pass(x, f, up) {
    const out = new Float32Array(x.length),
      w = (tau * f) / hz,
      a = sin(w) / 1.4142,
      n = 1 / (1 + a),
      b = ((up ? 1 + cos(w) : 1 - cos(w)) / 2) * n,
      m = up ? -2 * b : 2 * b,
      p = 2 * cos(w) * n,
      q = (1 - a) * n
    let x1 = 0,
      x2 = 0,
      y1 = 0,
      y2 = 0
    for (let i = 0; i < x.length; i++) {
      const y = b * (x[i] + x2) + m * x1 + p * y1 - q * y2
      x2 = x1
      x1 = x[i]
      y2 = y1
      y1 = out[i] = y
    }
    return out
  }
  const low = (x, f) => pass(x, f, false),
    high = (x, f) => pass(x, f, true)
  // Swells and fades. `how` gives the loudness at a time in seconds.
  function shape(x, how) {
    let a = how(0)
    for (let i = 0; i < x.length; i += 16) {
      const b = how((i + 16) / hz),
        n = min(16, x.length - i)
      for (let k = 0; k < n; k++) x[i + k] *= a + ((b - a) * k) / 16
      a = b
    }
    return x
  }
  function add(out, x, at = 0, gain = 1) {
    let k = floor(at * hz)
    for (let i = 0; i < x.length && k < out.length; i++) out[k++] += x[i] * gain
    return out
  }
  // The same for a loop: what runs over the end goes on at the beginning.
  function lap(out, x, at, gain = 1) {
    const from = floor(at * hz)
    for (let i = 0; i < x.length; i++) out[(from + i) % out.length] += x[i] * gain
    return out
  }
  // Breaks a smooth hiss into gravel, a random step every so many seconds.
  function crunch(x, size, depth = 1) {
    let a = 1,
      i = 0
    while (i < x.length) {
      const n = max(2, floor(size * hz * between(0.5, 1.5))),
        b = 1 - depth + depth * 2.4 * rnd() ** 3
      for (let k = 0; k < n && i < x.length; k++) x[i++] *= a + ((b - a) * k) / n
      a = b
    }
    return x
  }
  // Whatever is struck rings at a few pitches of its own. Three numbers to each: how
  // high, how loud, and how many seconds it takes to die away.
  function knock(sec, modes, x = empty(sec)) {
    for (let m = 0; m < modes.length; m += 3) {
      const [f, gain, fall] = modes.slice(m, m + 3),
        r = exp(-6.9 / (fall * hz)),
        w = (tau * f) / hz,
        p = 2 * r * cos(w),
        q = r * r,
        n = min(x.length, ceil(fall * hz * 1.15))
      let y2 = 0,
        y1 = gain * r * sin(w)
      for (let i = 1; i < n; i++) {
        x[i] += y1
        const y = p * y1 - q * y2
        y2 = y1
        y1 = y
      }
    }
    return x
  }
  const puff = (f, width, fall) => shape(band(hiss(fall * 1.1), f, width), dies(fall))
  // One turn of a wave with these overtones, then sung at a pitch that may move.
  function wave(...overtones) {
    const x = new Float32Array(2049)
    overtones.forEach((g, h) => {
      if (g) for (let i = 0; i < 2049; i++) x[i] += g * sin((tau * i * (h + 1)) / 2048)
    })
    return x
  }
  function sing(sec, f, form) {
    const x = empty(sec)
    let at = 0,
      go = 0
    for (let i = 0; i < x.length; i++) {
      if (i % 16 === 0) go = f(i / hz) / hz
      at += go
      if (at >= 1) at -= 1
      const k = at * 2048,
        n = k | 0
      x[i] = form[n] + (form[n + 1] - form[n]) * (k - n)
    }
    return x
  }
  // A bubble of air in water, which rises in pitch as it closes.
  function bubble(f, len) {
    const x = empty(len)
    let at = 0
    for (let i = 0; i < x.length; i++) {
      const u = i / x.length
      at += (tau * f * (1 + 0.4 * u)) / hz
      x[i] = sin(at) * exp(-5 * u) * min(1, u * 14) * (1 - u)
    }
    return x
  }
  // Something that sticks and slips: ticks that come at a changing rate.
  function friction(sec, rate, modes) {
    const x = empty(sec),
      tick = knock(0.05, modes)
    for (let t = 0.001; t < sec - 0.05; t += about(1, 0.16) / rate(t / sec)) add(x, tick, t, between(0.5, 1))
    return x
  }
  // A hall far behind it, made once here so that it costs nothing to play.
  function hall(x, amount, tail) {
    const out = new Float32Array(x.length + ceil(tail * hz))
    out.set(x)
    ;[0.0497, 0.0611, 0.0743, 0.0867].forEach((lag, i) => {
      const n = floor(lag * hz),
        line = new Float32Array(n),
        back = 0.78 - 0.03 * i
      let k = 0,
        soft = 0
      for (let i = 0; i < out.length; i++) {
        const y = line[k]
        soft += (y - soft) * 0.42
        line[k] = (i < x.length ? x[i] : 0) + soft * back
        out[i] += y * amount
        if (++k === n) k = 0
      }
    })
    return out
  }
  // The end is laid under the beginning, so that it can go round for ever.
  function endless(x, join = 0.7) {
    const n = floor(join * hz),
      out = x.slice(0, x.length - n)
    for (let i = 0; i < n; i++) {
      const a = (PI / 2) * (i / n)
      out[i] = x[i] * sin(a) + x[out.length + i] * cos(a)
    }
    return out
  }
  // Makes them all as loud as one another, going by the loudest tenth of a second
  // and leaving out what small speakers cannot play. What each is worth is decided
  // in the mixer. Loops go by the whole of it, and have no ends to fade.
  function keep(key, x, { edge = [0.0015, 0.02], loop = false } = {}) {
    const step = floor(hz / 100),
      sums = [],
      slow = exp((-tau * 150) / hz),
      calm = exp((-tau * 24) / hz)
    let peak = 0.001,
      under = 0,
      rest = 0
    if (!loop)
      for (let i = 0; i < x.length; i++) {
        rest = calm * rest + (1 - calm) * x[i]
        x[i] = (x[i] - rest) * fade(i / hz, (x.length - 1) / hz, ...edge)
      }
    for (let i = 0; i < x.length; i++) {
      under = slow * under + (1 - slow) * x[i]
      const y = x[i] - under,
        k = floor(i / step)
      sums[k] = (sums[k] || 0) + y * y
      peak = max(peak, abs(x[i]))
    }
    let best = 0,
      sum = 0
    if (loop) best = (sums.reduce((a, b) => a + b, 0) / x.length) * step * 10
    else
      for (let k = 0; k < sums.length; k++) {
        sum += sums[k] - (sums[k - 10] || 0)
        best = max(best, sum)
      }
    // A knock is all edge, so its very tip is rounded off a little to be heard.
    const gain = min(0.2 / Math.sqrt(best / (step * 10)), (loop ? 0.97 : 2.1) / peak),
      hard = gain * peak > 0.97
    for (let i = 0; i < x.length; i++) x[i] = hard ? 0.98 * tanh((gain * x[i]) / 0.98) : gain * x[i]
    emit(key, x, hz)
  }

  // ------------------------------------------------------------------- voices
  // A throat: pulses of breath through three resonances that move as a mouth does,
  // with the chest under them and air over them.
  function voice(parts, d, { size, dead, bend, open, air, edge, drive, rough = dead ? 1 : 0 }) {
    const x = empty(d),
      wide = [dead ? 135 : 92, 151, 235, 110, 1480].map((w) => exp((-PI * w) / hz)),
      gain = [1, 2.1, 2.3, dead ? 0.17 : 0.085],
      push = (9 * hz) / FULL,
      k = new Float64Array(5),
      a = new Float64Array(5),
      b = new Float64Array(5)
    k[3] = 2 * wide[3] * cos((tau * (dead ? 210 : 330)) / hz)
    k[4] = 2 * wide[4] * cos((tau * 3150) / hz)
    let ph = 0,
      before = 0,
      jitter = 0,
      cycle = 0,
      n = 0,
      from = floor(rnd() * mask)
    for (let i = 0; i < x.length; i++) {
      const t = i / hz
      if (n + 1 < parts.length && t >= parts[n + 1].at) n++
      const p = parts[n],
        dt = t - p.at,
        u = ramp(dt / p.len),
        noise = dust[from++ & mask]
      ph += (p.f * bend(u, t, n === parts.length - 1) * (1 + jitter)) / hz
      if (ph >= 1) {
        ph -= 1
        cycle++
        jitter = dust[from++ & mask] * (dead ? 0.16 : 0.018 + 0.1 * rough)
      }
      // Asymmetric glottal pulse. Mouths pass on changes in the flow, not the flow.
      const pulse =
          ph < 0.38
            ? 0.5 - 0.5 * cos((PI * ph) / 0.38)
            : ph < 0.435
              ? 0.5 + 0.5 * cos((PI * (ph - 0.38)) / 0.055)
              : 0,
        torn = (0.76 + 0.22 * sin(t * 47) + 0.12 * sin(t * 109)) * (cycle % 2 ? 0.51 : 1),
        src = (pulse - before) * push * (1 - rough + rough * torn) + noise * air
      before = pulse
      if (i % 16 === 0) {
        const o = open(u)
        for (let m = 0; m < 3; m++)
          k[m] = 2 * wide[m] * cos((tau * (p.v[m] + (p.end[m] - p.v[m]) * o) * size) / hz)
      }
      let tone = 0
      for (let m = 0; m < 5; m++) {
        const y = (m === 4 ? noise : src) * (1 - wide[m]) + k[m] * a[m] - wide[m] * wide[m] * b[m]
        b[m] = a[m]
        a[m] = y
        if (m < 4) tone += y * gain[m]
      }
      const said = tone * fade(dt, p.len, ...edge),
        breath = a[4] * p.breath * (dead ? 0.24 : 0.48 * fade(dt, 0.056, 0.01, 0.035))
      x[i] = p.accent * tanh((said + breath) * drive)
      if (dead) x[i] *= fade(dt, p.len, edge[0] * 0.56, edge[1] * 0.56)
    }
    return x
  }
  function talk(index) {
    const pitch = [117, 192, 148, 211, 102, 178, 136, 165][index],
      parts = [],
      n = 3 + floor(rnd() * 5)
    let d = 0
    times(n, (j) => {
      const len = between(0.095, 0.24) * (j === n - 1 ? 1.5 : 1)
      parts.push({
        at: d,
        len,
        v: vowels[floor(rnd() * 6.99)],
        end: vowels[floor(rnd() * 6.99)],
        f: pitch * between(0.85, 1.14),
        accent: between(0.48, 1),
        breath: rnd(),
      })
      d += len + between(-0.009, 0.043) + (j === 2 && rnd() < 0.5 ? 0.11 : 0)
    })
    return voice(parts, d, {
      size: 0.91 + pitch * 0.00066,
      air: 0.032,
      edge: [0.032, 0.04],
      drive: 1.9,
      open: (u) => 0.15 + 0.7 * ramp((u - 0.16) * 1.5),
      bend: (u, t, last) => 1 + 0.09 * sin(4 * u) - (0.12 * t) / d + (last && index % 2 === 0 ? 0.31 * u : 0),
    })
  }
  const one = (len, f, v, end, breath = 1) => [{ at: 0, len, f, v, end, breath, accent: 1 }]
  // The dead: idle and drawn out, or short and sharp once they have seen somebody.
  const moan = (pitch, len, index, { v, end, air = 0.2, edge = [0.32, 0.55] } = {}) =>
    voice(
      one(
        len,
        pitch,
        v || [between(355, 480), between(800, 1150), 1910],
        end || [between(520, 830), between(1100, 1620), 2280],
        rnd(),
      ),
      len,
      {
        size: 0.77,
        dead: true,
        air,
        edge,
        drive: 2.4,
        open: (u) => sin(PI * u) ** 1.2,
        bend: (u, t) => 1 + 0.28 * sin((3.8 + index * 0.5) * u) - 0.18 * u + 0.04 * sin(26 * t),
      },
    )
  // Somebody caught. Short, and cut off.
  const cry = (pitch) =>
    voice(one(0.66, pitch, [800, 1290, 2650], [540, 980, 2400]), 0.66, {
      size: 0.9 + pitch * 0.0005,
      air: 0.09,
      rough: 0.35,
      edge: [0.02, 0.3],
      drive: 2.6,
      open: (u) => ramp((u - 0.4) * 1.6),
      bend: (u) => 1 + 0.42 * sin(PI * u ** 0.55) - 0.3 * u,
    })
  // High, torn and rasping, with its voice breaking from one pitch to another, and
  // the hills giving some of it back. Ears cannot ignore a flutter this fast.
  function scream(lift) {
    const when = [0, 0.16, 0.52, 0.53, 0.98, 0.99, 1.5, 2.25, 9],
      pitch = [520, 1130, 1210, 1490, 1390, 1040, 1620, 640, 640],
      at = (t) => {
        const k = when.findLastIndex((s) => s <= t),
          u = (t - when[k]) / (when[k + 1] - when[k])
        return lift * (pitch[k] + (pitch[k + 1] - pitch[k]) * u) * (1 + 0.026 * sin(tau * 11.3 * t))
      },
      torn = (t) => (t > 0.53 && t < 0.98 ? 1 : t > 1.25 ? 0.75 : 0.3),
      x = sing(2.3, at, wave(1, 0.8, 0.62, 0.5, 0.36, 0.24, 0.14)),
      split = sing(2.3, (t) => at(t) / 2, wave(0.9, 0, 0.8, 0, 0.6, 0, 0.5, 0, 0.3))
    add(x, shape(split, torn))
    shape(x, (t) => 0.62 + 0.38 * sin(tau * (68 + 9 * sin(t * 5)) * t) * torn(t))
    add(
      x,
      shape(high(hiss(2.3), 2300), (t) => 0.3 + 0.3 * torn(t)),
    )
    const mouth = band(x, 1350, 500)
    add(mouth, band(x, 2900, 800), 0, 0.95)
    add(mouth, band(x, 4300, 1000), 0, 0.6)
    add(mouth, x, 0, 0.14)
    shape(mouth, (t) => fade(t, 2.3, 0.05, 0.55))
    for (let i = 0; i < mouth.length; i++) mouth[i] = tanh(mouth[i] * 1.9)
    const out = add(empty(3.1), mouth),
      far = low(mouth, 1900)
    add(out, far, 0.23, 0.2)
    add(out, far, 0.41, 0.13)
    return add(out, far, 0.72, 0.07)
  }

  // ------------------------------------------------------------- work and blows
  function plank(f, long = 1) {
    const x = knock(0.3, [f, 1, 0.17 * long, f * 1.83, 0.85, 0.13 * long, f * 2.95, 0.65, 0.1 * long])
    knock(0, [f * 4.4, 0.5, 0.07, f * 6.7, 0.35, 0.05, f * 10.4, 0.22, 0.03], x)
    return add(x, puff(2600, 3000, 0.02), 0, 0.7)
  }
  const chip = () => knock(0.05, [between(1100, 2700), 1, 0.04]),
    clod = () => puff(between(260, 1100), 500, between(0.015, 0.045)),
    crackle = () => puff(between(1300, 4200), 1800, between(0.006, 0.02))
  // So many small things between two times, thinning out if `late` is over 1.
  function strew(x, make, n, from, to, gain, late = 1, put = add) {
    times(n, () => put(x, make(), from + (to - from) * rnd() ** late, gain * between(0.3, 1)))
    return x
  }
  const hammer = (f) => knock(0, [about(2870), 0.17, 0.13, about(4420), 0.1, 0.09], plank(f))
  function chop() {
    const x = knock(0.42, [about(118), 1, 0.24, about(205), 0.9, 0.18, about(390), 0.7, 0.11])
    knock(0, [about(720), 0.5, 0.07, about(1350), 0.4, 0.05], x)
    add(x, puff(1900, 1900, 0.055), 0, 1.7)
    return strew(x, chip, 6, 0.05, 0.26, 0.12)
  }
  function pick() {
    const x = knock(0.5, [about(2130), 0.5, 0.2, about(3370), 0.42, 0.15, about(4710), 0.3, 0.1])
    knock(0, [about(640), 0.6, 0.06, 310, 0.6, 0.07], x)
    add(x, puff(3400, 3600, 0.03), 0, 1.1)
    return strew(x, crackle, 11, 0.05, 0.42, 0.24, 1.5)
  }
  function anvil() {
    const f = about(1178, 0.05),
      x = knock(0.95, [f, 0.5, 0.95, f * 1.898, 0.42, 0.8, f * 1.911, 0.22, 0.75, f * 2.82, 0.3, 0.5])
    knock(0, [f * 3.98, 0.22, 0.34, f * 5.2, 0.12, 0.2, 420, 0.5, 0.07, 170, 0.6, 0.06], x)
    return add(x, puff(4000, 4000, 0.012), 0, 0.8)
  }
  function clank() {
    const x = empty(0.5),
      f = about(523, 0.12),
      strike = (k) =>
        knock(
          0.3,
          [1, 1.67, 2.66, 4.08, 5.77, 8.4].flatMap((m, i) => [f * m * k, 0.7 - i * 0.1, 0.24 - i * 0.03]),
        )
    add(x, strike(1))
    add(x, strike(1.06), 0.09, 0.5)
    add(x, strike(0.97), 0.16, 0.25)
    return add(x, puff(3600, 3000, 0.02), 0, 0.5)
  }
  function saw() {
    const x = empty(0.84),
      stroke = (at, len, m, g) => {
        const teeth = crunch(hiss(len), 0.0035),
          cut = band(teeth, 880 * m, 320)
        add(cut, band(teeth, 1950 * m, 600), 0, 0.7)
        add(cut, band(teeth, 3500 * m, 1300), 0, 0.35)
        add(
          x,
          shape(cut, (s) => fade(s, len, 0.05, 0.09) * (0.75 + 0.25 * sin(s * 190))),
          at,
          g,
        )
      }
    stroke(0.01, 0.36, 1, 1)
    stroke(0.44, 0.38, 0.85, 0.72)
    return x
  }
  function dig() {
    const x = knock(1.05, [96, 0.7, 0.13, 165, 0.6, 0.1, 300, 0.4, 0.06]),
      push = crunch(band(hiss(0.27), 1500, 1900), 0.004, 0.9)
    add(
      x,
      shape(push, (t) => fade(t, 0.27, 0.12, 0.05)),
      0.01,
      1.2,
    )
    return strew(x, clod, 34, 0.5, 0.95, 0.8, 1.6)
  }
  function leaves() {
    const x = empty(0.75)
    for (const t of [0, 0.17, 0.38, 0.52]) {
      const len = between(0.1, 0.19)
      add(x, shape(crunch(high(hiss(len), 2100), 0.006, 0.8), hump(len)), t, between(0.4, 0.9))
    }
    return add(x, knock(0.04, [1900, 0.7, 0.03, 3150, 0.5, 0.02]), 0.33)
  }
  function rummage() {
    const x = empty(1),
      cloth = () => shape(crunch(band(hiss(0.26), 1000, 1000), 0.012, 0.6), hump(0.26))
    for (const t of [0.02, 0.3, 0.61]) add(x, cloth(), t, 0.7)
    times(5, () => {
      const f = between(520, 2500)
      add(x, knock(0.12, [f, 0.5, 0.07, f * 2.7, 0.3, 0.05]), between(0.05, 0.85), between(0.4, 1))
    })
    for (const t of [0.12, 0.55]) add(x, knock(0.16, [135, 0.8, 0.1, 260, 0.6, 0.07]), t)
    return x
  }
  function pour() {
    const stream = (t) => 0.3 * fade(t, 1.5, 0.12, 0.35) * (0.8 + 0.2 * sin(t * 21)),
      x = shape(band(hiss(1.5), 1700, 2200), stream)
    times(85, () => add(x, bubble(between(420, 1700), between(0.02, 0.07)), 1.3 * rnd(), between(0.1, 0.5)))
    return x
  }
  // Pestle and mortar.
  function stir() {
    const x = empty(1),
      grind = () => shape(crunch(band(hiss(0.42), 2300, 1500), 0.005, 0.5), hump(0.42)),
      clink = () => knock(0.1, [about(2750), 0.5, 0.16, about(4120), 0.4, 0.12, 900, 0.5, 0.05])
    ;[0.03, 0.5].forEach((t, i) => add(x, grind(), t, 0.6 - 0.12 * i))
    ;[0.01, 0.46, 0.9].forEach((t, i) => add(x, clink(), t, 1 - 0.33 * i))
    return x
  }
  // Cloth torn or cut.
  function rip() {
    let at = 0
    return shape(band(hiss(0.55), 2600, 3000), (t) => {
      at += (16 / hz) * (60 + 230 * t)
      return fade(t, 0.55, 0.05, 0.07) * (0.25 + 0.75 * (1 - (at % 1)) ** 2)
    })
  }
  function write() {
    const x = add(band(hiss(0.95), 3500, 2500), band(hiss(0.95), 900, 300), 0, 0.5)
    return shape(x, (t) => fade(t, 0.95, 0.03, 0.05) * abs(sin(t * 24 + 1.3 * sin(t * 7))) ** 0.7)
  }
  function bellows() {
    const x = add(band(hiss(1.3), 420, 520), band(hiss(1.3), 1400, 1000), 0, 0.4)
    return strew(shape(x, hump(1.3)), crackle, 9, 0.35, 1.15, 0.35)
  }
  function crate() {
    const x = knock(0.55, [about(98), 1, 0.2, about(151), 1, 0.17, about(247), 0.8, 0.13, 431, 0.5, 0.08])
    add(x, puff(700, 800, 0.06), 0, 1.4)
    return add(
      x,
      friction(0.24, (u) => 62 - 24 * u, [640, 0.5, 0.03, 1130, 0.4, 0.02]),
      0.2,
      0.35,
    )
  }
  function ratchet() {
    const x = empty(0.66),
      click = () => knock(0.04, [about(2600), 0.6, 0.03, 4100, 0.4, 0.02, about(1250), 0.6, 0.03])
    times(8, (i) => add(x, click(), 0.005 + i * 0.06, 0.6 + 0.05 * i))
    return add(x, knock(0.12, [420, 0.8, 0.08, 930, 0.6, 0.06]), 0.52)
  }
  // Somebody feeling along the dial.
  function radio() {
    const x = shape(crunch(band(hiss(1.3), 1900, 1700), 0.03, 0.4), (t) => 0.7 * fade(t, 1.3, 0.05, 0.12)),
      whistle = sing(1.3, (t) => 930 + 330 * sin(1.6 * t + 0.4) + 40 * sin(t * 13), wave(1))
    add(x, shape(whistle, hump(1.3)), 0, 0.16)
    for (const t of [0.22, 0.39, 0.47, 0.86]) {
      const len = between(0.05, 0.13),
        beep = sing(len, () => 655, wave(1, 0, 0.2))
      add(
        x,
        shape(beep, (s) => fade(s, len, 0.008, 0.008)),
        t,
        0.3,
      )
    }
    return x
  }
  function blow() {
    const x = shape(
      sing(0.32, (t) => 88 + 120 * exp(-t * 38), wave(1, 0.4, 0.15)),
      dies(0.2),
    )
    add(x, puff(about(820, 0.15), 900, 0.07), 0, 3.4)
    return add(x, puff(2500, 2200, 0.03), 0.002, 1.5)
  }
  function shot() {
    const x = shape(hiss(1.15), dies(0.05))
    add(x, puff(1150, 1700, 0.13), 0, 2.2)
    knock(0, [162, 1, 0.2, 95, 0.8, 0.24, 330, 0.7, 0.12], x)
    const clap = low(x.slice(0, floor(0.2 * hz)), 1500)
    ;[0.085, 0.17, 0.3, 0.47].forEach((t, i) => add(x, clap, t, 0.3 - 0.08 * i))
    return add(x, shape(low(hiss(1.1), 1300), dies(1)), 0.02, 0.24)
  }
  function pound() {
    const x = knock(0.42, [about(97), 0.8, 0.2, about(152), 1, 0.19, about(244), 0.95, 0.15])
    knock(0, [about(405), 0.7, 0.11, about(660), 0.5, 0.07], x)
    add(x, puff(720, 800, 0.05), 0, 1.6)
    return strew(x, () => plank(between(300, 520), 0.5), 3, 0.05, 0.17, 0.13)
  }
  // The same wall with something far heavier behind the blow.
  function slam() {
    const x = knock(1.25, [58, 1, 0.55, 97, 1.2, 0.46, 149, 1.2, 0.34, 226, 1, 0.26, 371, 0.7, 0.16])
    add(x, puff(420, 600, 0.17), 0, 2.4)
    for (const t of [0.012, 0.07]) add(x, puff(2100, 1900, 0.045), t, 1.1)
    strew(x, () => plank(between(230, 480), 0.7), 8, 0.09, 0.62, 0.3, 1.5)
    return add(x, moan(57, 0.62, 1, { air: 0.3, edge: [0.05, 0.35] }), 0.1, 0.42)
  }
  function crash() {
    const x = knock(2.1, [72, 1.1, 0.6, 118, 1, 0.45, 190, 0.8, 0.3])
    strew(x, () => plank(between(140, 430), 1.4), 17, 0, 1.15, 0.95, 1.7)
    strew(x, () => puff(between(1500, 2700), 1900, 0.06), 9, 0, 0.8, 1.6, 1.5)
    add(
      x,
      shape(low(hiss(1.7), 260), (t) => fade(t, 1.7, 0.04, 1.4)),
      0,
      1.1,
    )
    return strew(x, clod, 40, 0.5, 1.95, 0.7, 1.4)
  }
  // Knees first, and then the rest.
  function tumble() {
    const x = knock(0.72, [84, 0.6, 0.15, 133, 0.6, 0.12])
    add(x, puff(560, 700, 0.1), 0, 1.4)
    add(x, knock(0.3, [66, 1, 0.22, 107, 1.1, 0.19, 176, 0.9, 0.13, 290, 0.5, 0.08]), 0.18, 1.3)
    add(x, puff(480, 700, 0.14), 0.18, 2.6)
    return add(x, shape(crunch(band(hiss(0.3), 1600, 1500), 0.006), hump(0.3)), 0.3, 0.3)
  }
  function maul() {
    const x = strew(empty(0.62), crackle, 15, 0, 0.23, 1.6)
    times(12, () => add(x, bubble(between(260, 900), between(0.02, 0.06)), between(0.02, 0.36), 0.35))
    add(x, puff(700, 800, 0.09), 0, 1.3)
    return add(x, moan(78, 0.52, 3, { air: 0.32, edge: [0.03, 0.4], v: [520, 1150, 2200] }), 0.05, 0.6)
  }
  // Nails in the soil, a heave, and something under it that has not got out yet.
  function unearth() {
    const x = shape(
      low(hiss(2.1), 190),
      (t) => 1.5 * fade(t, 2.1, 0.5, 0.6) * (0.6 + 0.4 * sin(t * 8.5) ** 2),
    )
    for (const t of [0.06, 0.42, 0.74, 1.08, 1.4]) {
      const len = between(0.2, 0.3),
        claw = crunch(band(hiss(len), between(800, 1500), 1500), 0.005)
      add(
        x,
        shape(claw, (s) => fade(s, len, 0.08, 0.07)),
        t,
        1.3,
      )
    }
    strew(x, clod, 60, 0.15, 1.95, 0.7, 0.8)
    return add(x, low(moan(61, 1.7, 2, { air: 0.3 }), 520), 0.3, 0.75)
  }
  // A tree gives, a little at first and then all at once, and comes down.
  function timber() {
    const x = add(
      empty(3.3),
      friction(1.35, (u) => 7 + 44 * u * u, [312, 0.8, 0.05, 655, 0.7, 0.04, 1240, 0.5, 0.03]),
    )
    shape(x, (t) => 0.3 + 0.7 * ramp(t / 1.3))
    add(x, puff(1700, 2000, 0.12), 1.33, 2.2)
    add(x, plank(150, 1.8), 1.33, 0.9)
    add(
      x,
      shape(
        band(hiss(0.85), (t) => 2700 - 1700 * t, 1900),
        (t) => ramp(t / 0.8) ** 2,
      ),
      1.38,
      1.1,
    )
    add(x, knock(0.6, [61, 1.1, 0.5, 102, 1.2, 0.4, 165, 1, 0.28, 280, 0.6, 0.16]), 2.16, 1.3)
    add(x, puff(600, 900, 0.4), 2.16, 2.4)
    strew(x, () => plank(between(260, 700), 0.6), 11, 2.16, 2.7, 0.4, 1.6)
    return add(x, shape(crunch(high(hiss(1.1), 1800), 0.01, 0.6), dies(1.2)), 2.18, 0.35)
  }
  // Three firm taps, and a bar of wood that rings to say it is done.
  function done() {
    const x = empty(1.25)
    ;[300, 318, 378].forEach((f, i) => add(x, hammer(f), i * 0.17, 0.7 + 0.15 * i))
    return add(x, knock(0.75, [523, 0.5, 0.75, 784, 0.36, 0.6, 2092, 0.12, 0.2]), 0.52, 0.9)
  }

  // ------------------------------------------------------------- out in the open
  // Syllables of a call: when, how long, how loud, and the pitches it goes through.
  function call(sec, list, form, wobble = 0) {
    const x = empty(sec)
    for (const [t, len, g, ...f] of list) {
      const at = (s) => {
        const u = (s / len) * (f.length - 1),
          k = min(f.length - 1, floor(u))
        return (f[k] + ((f[k + 1] ?? f[k]) - f[k]) * (u - k)) * (1 + wobble * sin(s * 82))
      }
      add(
        x,
        shape(sing(len, at, form), (s) => sin(PI * ramp(s / len)) ** 0.7),
        t,
        g,
      )
    }
    return x
  }
  const pure = wave(1, 0.16, 0.04)
  // A blackbird, a sparrow, a chiffchaff and a robin, more or less.
  const blackbird = [
    [0.01, 0.17, 0.9, 2050, 1960, 1790],
    [0.2, 0.13, 0.8, 2320, 2500],
    [0.36, 0.25, 1, 1740, 2130, 1660],
    [0.66, 0.11, 0.8, 2720, 2300],
    [0.81, 0.31, 0.9, 1880, 2010, 1850, 1980],
    [1.2, 0.09, 0.3, 4200, 5200],
    [1.31, 0.08, 0.3, 5600, 4700],
    [1.42, 0.1, 0.25, 4500, 5700, 4900],
  ]
  function sparrow() {
    const list = []
    for (let t = 0.01; t < 1.35; t += between(0.17, 0.31))
      list.push([t, between(0.06, 0.1), between(0.5, 1), about(3300), about(5000), about(2900)])
    return call(1.5, list, wave(1, 0.35, 0.1))
  }
  function chiffchaff() {
    const list = []
    times(8, (i) => list.push([0.01 + i * 0.185, 0.105, 0.9, ...(i % 2 ? [3950, 3600] : [5150, 4700])]))
    return call(1.55, list, pure)
  }
  function robin() {
    const list = []
    for (let t = 0.01; t < 1.5;) {
      const f = between(2900, 6200),
        len = between(0.045, 0.13)
      list.push([t, len, between(0.35, 1), f, f * between(0.75, 1.3), f * between(0.8, 1.1)])
      t += len + between(0.005, 0.06)
    }
    return call(1.7, list, pure, 0.02)
  }
  function crow(f, list) {
    const x = empty(1.5),
      rasp = wave(1, 0.9, 0.9, 0.8, 0.7, 0.55, 0.4, 0.3, 0.2)
    for (const t of list) {
      const len = between(0.27, 0.36),
        caw = sing(len, (s) => f * (0.92 + 0.14 * sin((PI * s) / len)), rasp)
      shape(caw, (s) => fade(s, len, 0.03, 0.12) * (0.65 + 0.35 * sin(tau * 84 * s)))
      add(caw, shape(hiss(len), hump(len)), 0, 0.5)
      add(x, band(caw, 1450, 700), t)
      add(x, band(caw, 2500, 900), t, 0.8)
    }
    return x
  }
  const hoot = wave(1, 0.13, 0.05)
  function owl(answer) {
    if (!answer) return call(1.1, [[0.02, 0.95, 1, 745, 815, 800, 760]], hoot)
    const x = call(2.1, [[0.02, 0.17, 0.5, 770, 800]], hoot),
      // The long one shakes as it runs out of breath.
      last = sing(1.4, (t) => (780 + 42 * sin(t * 2.2)) * (1 + 0.012 * sin(t * 82)), hoot)
    return add(
      x,
      shape(last, (t) => hump(1.4)(t) ** 0.6 * (0.72 + 0.28 * sin(t * 82))),
      0.62,
    )
  }
  // Rusty iron swinging: the crane, a shop sign, a gate nobody shut.
  function squeal(f) {
    const x = band(hiss(1.7), f * 3, 260),
      rust = wave(1, 0.5, 0.6, 0.3, 0.3),
      swing = (at, len, a, b) => {
        const cry = sing(len, (s) => f * (a + ((b - a) * s) / len) * (1 + 0.02 * sin(s * 61)), rust)
        add(
          x,
          shape(cry, (s) => hump(len)(s) * (0.55 + 0.45 * sin(s * 230))),
          at,
        )
      }
    shape(x, () => 0.02)
    swing(0.02, 0.62, 1, 1.14)
    swing(0.86, 0.7, 1.09, 0.9)
    return x
  }
  // Thunder close by is torn, and further off it only rolls.
  function rend() {
    const x = shape(low(hiss(2), 420), (t) => 1.6 * fade(t, 2, 0.02, 1.8) ** 1.5)
    strew(x, () => puff(between(700, 3000), 2600, between(0.03, 0.12)), 34, 0, 0.75, 1.9, 1.5)
    return add(x, puff(1300, 2400, 0.16), 0, 3)
  }
  function roll() {
    const x = add(band(hiss(6.4), 95, 90), band(hiss(6.4), 210, 180), 0, 0.55),
      lumps = Array.from({ length: 9 }, (_, i) => [0.15 + i * 0.5 + rnd() * 0.4, between(0.35, 0.9)])
    return shape(x, (t) => {
      let g = 0
      lumps.forEach(([at, wide], i) => (g += (1 - i * 0.09) * exp(-(((t - at) / wide) ** 2))))
      return g * fade(t, 6.4, 0.08, 2)
    })
  }

  // -------------------------------------------------------------------- loops
  // A slow swell that has come full circle when the loop has.
  const around =
    (sec, n, by = 0) =>
    (t) =>
      sin((tau * n * t) / sec + by)
  function wind() {
    const a = around(13, 2),
      b = around(13, 5, 1.3),
      x = add(band(hiss(13.7), 210, 300), band(hiss(13.7), 640, 700), 0, 0.4)
    return shape(endless(x), (t) => 0.62 + 0.2 * a(t) + 0.13 * b(t))
  }
  // What a gale does at the corner of a house.
  function howl() {
    const a = around(9, 1),
      b = around(9, 3, 2),
      f = (t) => 470 + 120 * a(t) + 45 * b(t),
      x = add(
        band(hiss(9.7), f, 38),
        band(hiss(9.7), (t) => 1.51 * f(t), 60),
        0,
        0.45,
      )
    return shape(endless(x), (t) => 0.55 + 0.3 * b(t) + 0.12 * a(t))
  }
  function rain() {
    const x = endless(add(band(hiss(7.7), 5200, 7000), band(hiss(7.7), 1500, 1600), 0, 0.5))
    return strew(x, () => bubble(between(1500, 4600), between(0.004, 0.012)), 620, 0, 6.99, 0.5, 1, lap)
  }
  function river() {
    const a = around(8, 3),
      b = around(8, 7, 2),
      x = endless(add(band(hiss(8.7), 520, 700), band(hiss(8.7), 1700, 1700), 0, 0.42))
    shape(x, (t) => 0.37 + 0.08 * a(t) + 0.05 * b(t))
    times(330, () => lap(x, bubble(between(330, 1300), between(0.025, 0.09)), 8 * rnd(), between(0.04, 0.3)))
    return x
  }
  function fire() {
    const a = around(6, 5),
      b = around(6, 17, 1),
      x = shape(endless(band(hiss(6.7), 330, 520)), (t) => 0.5 + 0.2 * a(t) + 0.14 * b(t))
    // Mostly small snaps, and now and then a good one.
    times(95, () => lap(x, crackle(), 6 * rnd(), 0.12 + 1.5 * rnd() ** 5))
    return strew(x, () => knock(0.06, [between(700, 1900), 0.6, 0.035]), 7, 0, 6, 0.5, 1, lap)
  }
  function crickets() {
    const x = empty(8),
      // Each keeps to its own pitch and its own time.
      one = (f, n, pulses, g) => {
        const pulse = shape(
          sing(0.017, () => f, pure),
          hump(0.017),
        )
        times(n, (i) =>
          times(pulses, (k) =>
            lap(x, pulse, (i * 8) / n + between(0, 0.03) + k * 0.027, g * (0.6 + 0.2 * k)),
          ),
        )
      }
    one(4180, 17, 3, 1)
    one(4390, 21, 4, 0.55)
    one(4620, 14, 3, 0.8)
    one(4290, 26, 3, 0.3)
    one(4760, 19, 4, 0.22)
    return x
  }

  // --------------------------------------------------------------------- music
  // All of it is put together from these four, tuned to D.
  function bow() {
    const strings = wave(1, 0.62, 0.46, 0.3, 0.24, 0.15, 0.11, 0.07, 0.05, 0.03, 0.02),
      x = band(hiss(5.2), 2100, 1600)
    shape(x, () => 0.05)
    ;[1, 1.0034, 0.9971].forEach((k, i) => {
      const f = (t) => 146.83 * k * (1 + 0.0032 * ramp((t - 1) / 1.5) * sin(t * 30 + 2 * i))
      add(x, sing(5.2, f, strings), 0, 0.4)
    })
    shape(x, (t) => hump(3.2)(min(t, 1.6)) * hump(5.4)(max(t, 2.7)))
    return hall(low(x, 2300), 0.16, 1.5)
  }
  function pluck() {
    const turn = hz / 293.66 - 0.5,
      n = floor(turn),
      part = turn - n,
      soft = low(hiss(n / hz), 3600),
      // Strings are plucked somewhere along them, not at the end.
      line = soft.map((v, i) => v - 0.8 * soft[(i + floor(n * 0.27)) % n]),
      x = empty(2.6)
    let k = 0,
      prev = 0,
      held = 0
    for (let i = 0; i < x.length; i++) {
      const y = line[k],
        mean = 0.5 * (y + prev)
      line[k] = 0.9965 * (mean * (1 - part) + held * part)
      prev = y
      held = mean
      x[i] = y
      if (++k === n) k = 0
    }
    knock(0, [219, 0.05, 0.12, 410, 0.04, 0.08], x)
    return hall(
      shape(x, (t) => fade(t, 2.6, 0.002, 1)),
      0.11,
      1,
    )
  }
  function drum() {
    const x = shape(
      sing(1.3, (t) => 73.4 * (1 + 0.55 * exp(-t * 26)), wave(1, 0.35, 0.16, 0.06)),
      dies(1.15),
    )
    knock(0, [149, 0.35, 0.4, 213, 0.25, 0.28], x)
    return hall(add(x, puff(380, 500, 0.05), 0, 1.1), 0.13, 0.9)
  }
  // A wet finger round the rim.
  function glass() {
    const x = sing(4.6, (t) => 587.33 * (1 + 0.0015 * sin(t * 17)), pure)
    add(
      x,
      sing(4.6, () => 588.9, pure),
      0,
      0.7,
    )
    add(
      x,
      sing(4.6, () => 1716, pure),
      0,
      0.07,
    )
    return hall(
      shape(x, (t) => hump(4.8)(t) * (0.85 + 0.15 * sin(t * 9))),
      0.14,
      1.4,
    )
  }

  // --------------------------------------------------------------------- order
  const some = (key, n, make, more) => times(n, (i) => keep(key + i, make(i), more)),
    loop = { loop: true },
    soft = { edge: [0.02, 0.08] },
    long = { edge: [0.02, 0.5] },
    struck = { edge: [0.001, 0.4] }
  // What carries news comes first, so that nothing important is ever missing.
  some('pound', 2, pound)
  some('hit', 2, blow)
  keep('shot', shot())
  keep('bite', maul())
  some('scream', 2, (i) => scream(1 + 0.13 * i))
  keep('slam', slam())
  keep('crash', crash())
  keep('fall', tumble())
  hz = VOICE
  some('cry', 2, (i) => cry([205, 318][i]))
  some('talk', 8, talk)
  some('groan', 6, (i) => moan(between(59, 94), between(1.45, 3.2), i))
  const hungry = { v: [540, 1250, 2300], end: [860, 1640, 2500], air: 0.3, edge: [0.09, 0.4] }
  some('snarl', 3, (i) => moan(between(96, 132), between(0.75, 1.2), i, hungry))
  keep('gasp', moan(47, 1, 5, { air: 0.5, edge: [0.06, 0.85], end: [330, 850, 1900] }))
  hz = LOW
  keep('wind', wind(), loop)
  hz = FULL
  some('wood', 3, (i) => hammer(232 + 30 * i))
  some('chop', 2, chop)
  some('pick', 2, pick)
  some('iron', 2, anvil)
  some('clank', 2, clank)
  keep('saw', saw())
  keep('search', rummage())
  keep('leaves', leaves())
  keep('dig', dig())
  keep('pour', pour(), soft)
  keep('earth', unearth(), soft)
  keep('timber', timber(), soft)
  keep('done', done())
  keep('rain', rain(), loop)
  keep('crack', rend(), struck)
  keep(
    'bird0',
    call(
      1.75,
      blackbird.map(([t, len, g, ...f]) => [t, len, g, ...f.map((v) => about(v, 0.03))]),
      pure,
    ),
  )
  ;[sparrow, chiffchaff, robin].forEach((bird, i) => keep('bird' + (i + 1), bird()))
  hz = VOICE
  keep('river', river(), loop)
  keep('fire', fire(), loop)
  keep('crickets', crickets(), loop)
  keep('pluck', pluck(), struck)
  hz = LOW
  keep('bow', bow(), long)
  keep('glass', glass(), long)
  keep('drum', drum(), struck)
  keep('roll', roll(), long)
  keep('howl', howl(), loop)
  some('owl', 2, owl, soft)
  hz = FULL
  some('crow', 2, (i) => crow(505 + 55 * i, i ? [0.01, 0.5] : [0.01, 0.46, 0.93]))
  some('creak', 2, (i) => squeal(610 - 195 * i), soft)
  keep('stir', stir())
  keep('rip', rip())
  keep('write', write())
  keep('bellows', bellows(), soft)
  keep('crate', crate())
  keep('ratchet', ratchet())
  keep('radio', radio(), soft)
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  generate((key, buf, rate) => self.postMessage({ key, buf, rate }, [buf.buffer]))
  self.postMessage({ done: true })
  self.close()
}
