// The music. Nobody has written it down. It is put together as it goes along from a
// bowed string, a plucked one, a glass and a drum, so no two nights sound the same
// and there is no tune to get tired of. Most of the time there is none at all.
//
// `play(sample, { at, rate, gain, pan, bend })` is given one note at a time, a moment
// before it is due, so that a change of mood is never more than that far away.
const AHEAD = 0.3,
  // How much danger it takes before the drum begins.
  UNEASY = 0.35
// Steps of the scale in semitones: the old plain one of country songs, and one with
// all its corners turned down.
const scales = { day: [0, 2, 3, 5, 7, 9, 10], night: [0, 1, 3, 5, 6, 8, 10] }
const pitch = (scale, n) => 2 ** ((12 * Math.floor(n / 7) + scale[((n % 7) + 7) % 7]) / 12)
const near = (a, b, dt, slow) => b + (a - b) * Math.exp(-dt / slow)

export function composer(play, rnd = Math.random) {
  const range = (a, b) => a + (b - a) * rnd(),
    pick = (list) => list[Math.floor(rnd() * list.length)]
  let score = [],
    then = -1,
    rest = 0,
    pulse = 0,
    beats = 0,
    dread = 0,
    // When it became tense, and until when it is having a rest from that.
    since = -1,
    eased = 0
  const note = (at, sample, rate, gain, more) => score.push({ at, sample, rate, gain, ...more })
  // By day somebody might be playing on a doorstep: a few plucked notes that wander
  // off from home and come back, now and then over a long bowed one.
  function calm(t) {
    const go = range(0.42, 0.62)
    let n = pick([0, 2, 4, 7]),
      at = t
    if (rnd() < 0.7) note(at, 'bow', pick([1, 1, 1.498]), range(0.3, 0.42), { pan: range(-0.5, 0.5) })
    for (let k = 3 + Math.floor(rnd() * 6); k > 0; k--) {
      note(at, 'pluck', pitch(scales.day, n), range(0.32, 0.6), { pan: range(-0.35, 0.35) })
      at += go * pick([1, 1, 2, 2, 3, 4]) * range(0.96, 1.05)
      n = Math.max(-4, Math.min(8, n + pick([-2, -1, -1, 1, 1, 2, 3])))
    }
    note(at, 'pluck', pitch(scales.day, pick([0, 0, 4, -3])), 0.5)
    if (rnd() < 0.5) note(at, 'bow', pick([0.5, 0.749]), 0.32)
    return at + range(18, 44)
  }
  // After dark it is thin, slow, and never quite in tune with itself.
  function thin(t) {
    let n = pick([0, 1, 4, 5]),
      at = t
    if (rnd() < 0.55) note(at, 'bow', 0.5, range(0.26, 0.4), { bend: 0.985 })
    for (let k = 1 + Math.floor(rnd() * 3); k >= 0; k--) {
      note(at, 'glass', pitch(scales.night, n), range(0.2, 0.36), {
        pan: range(-0.7, 0.7),
        bend: rnd() < 0.4 ? range(0.955, 0.985) : 1,
      })
      at += range(1.9, 4.2)
      n = Math.max(-5, Math.min(7, n + pick([-3, -1, -1, 1, 1, 4])))
    }
    if (rnd() < 0.35) note(at, 'drum', range(0.7, 0.85), 0.4)
    return at + range(20, 52)
  }
  // Danger is a heartbeat, and low strings that rub against each other.
  function beat() {
    const hard = 0.22 + 0.42 * dread
    note(pulse, 'drum', 1, hard)
    note(pulse + 0.31, 'drum', 0.94, hard * 0.55)
    if (beats++ % 5 === 0) {
      note(pulse, 'bow', 0.5, 0.2 + 0.25 * dread, { pan: -0.4 })
      note(pulse + 0.4, 'bow', 0.53, 0.16 + 0.25 * dread, { pan: 0.4, bend: 1.02 })
    }
    if (dread > 0.75 && beats % 7 === 3) note(pulse, 'glass', pick([1.888, 2, 2.119]), 0.16, { bend: 1.04 })
    pulse += 1.95 - 0.95 * dread
  }
  return {
    // How frightened it is just now, from 0 to 1.
    get dread() {
      return dread
    },
    // Called several times a second. `danger` goes from 0 to 1.
    tend(t, { night, danger }) {
      const dt = then < 0 ? 0 : Math.min(1, t - then)
      if (then < 0) rest = t + range(5, 12)
      then = t
      dread = near(dread, danger, dt, danger > dread ? 5 : 16)
      // Nobody can be on edge all night. After most of a minute it lets go for a while.
      if (dread < UNEASY) since = -1
      else if (since < 0) since = t
      else if (t - since > 48) eased = since = t + 30
      const tense = dread > UNEASY && t >= eased
      if (tense) {
        if (pulse < t) {
          // It breaks off whatever was being played.
          score = []
          pulse = t + 0.1
          beats = 0
        }
        if (pulse < t + AHEAD) beat()
        rest = t + range(9, 16)
      } else if (t >= rest && !score.length) rest = night || dread > UNEASY ? thin(t + 0.1) : calm(t + 0.1)
      score.sort((a, b) => a.at - b.at)
      while (score.length && score[0].at < t + AHEAD) {
        const { sample, ...how } = score.shift()
        play(sample, how)
      }
    },
    // A few notes to try the volume with.
    taste(t) {
      note(t, 'bow', 1, 0.36)
      ;[0, 2, 4, 7].forEach((n, i) => note(t + 0.1 + i * 0.45, 'pluck', pitch(scales.day, n), 0.5))
      for (const { sample, ...how } of score.splice(0)) play(sample, how)
    },
    hush() {
      score = []
      then = -1
      pulse = beats = dread = eased = 0
      since = -1
    },
  }
}
