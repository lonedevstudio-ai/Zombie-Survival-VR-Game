// The weather: the same for a village every time it is asked, changing gently,
// and felt by everybody under it.
import assert from 'node:assert/strict'
import * as H from './harness.mjs'
import { weather, spell, skies, SPELL, sight, hearing, lookout } from '../weather.mjs'
import { levels, cycle } from '../economy.mjs'
import { status } from '../advice.mjs'

// The same villages every time.
Date.now = () => 13821
// How often each kind comes, over many villages.
{
  const seen = {},
    from = 4,
    to = 200
  for (let salt = 1; salt <= 60; salt++)
    for (let n = 0; n < to; n++) {
      const key = spell(salt * 7919, n),
        hour = (6 + 3 * n) % 24
      assert.equal(key, spell(salt * 7919, n))
      if (n < from) assert.equal(key, 'clear', 'a fine first morning')
      if (key === 'fog') assert(hour < 9, 'fog is gone by nine')
      if (n >= from) seen[key] = (seen[key] || 0) + 1
    }
  const share = (k) => seen[k] / (60 * (to - from))
  assert(share('clear') > 0.35 && share('clear') < 0.6, 'clear ' + share('clear'))
  assert(share('rain') > 0.15 && share('rain') < 0.32, 'rain ' + share('rain'))
  assert(share('storm') > 0.03 && share('storm') < 0.08, 'storm ' + share('storm'))
  assert(share('fog') > 0.03 && share('fog') < 0.12, 'fog ' + share('fog'))
}
// It changes gently, wherever in the day a village started its clock.
{
  const s = { salt: 4242, clockOffset: 137 }
  let before = weather(s, 0)
  for (let t = 1; t < cycle * 6; t++) {
    const now = weather(s, t)
    for (const k of ['cloud', 'rain', 'fog', 'wind'])
      assert(Math.abs(now[k] - before[k]) < 0.02, k + ' jumps at ' + t)
    assert(skies[now.key])
    before = now
  }
}
// Rain dulls zombies, fog hides everybody, and a clear day changes nothing.
for (const f of [sight, hearing, lookout]) assert.equal(f({ ...skies.clear, rain: 0, fog: 0 }), 1)
assert(sight(skies.rain) < 0.75 && hearing(skies.rain) < 0.7 && lookout(skies.rain) > 0.9)
assert(sight(skies.fog) < 0.6 && lookout(skies.fog) < 0.7 && hearing(skies.fog) === 1)

// A village that is about to get the weather one asks for.
function under(key, more) {
  const v = H.fixture()
  let n = 4
  while (spell(v.s.salt, n) !== key || spell(v.s.salt, n + 1) !== key) {
    if (n++ > 400) {
      n = 4
      v.s.salt++
    }
  }
  v.tick = Math.ceil(n * SPELL) - (v.s.clockOffset || 0)
  more?.(v)
  H.start(v)
  return v
}
// Barrels fill at every base with room for it, and nowhere else.
{
  const v = under('rain', (v) => {
      H.site(v, 0, -1, 1, { Water: 3 })
      H.site(v, 5, -1, 1, {})
      v.s.settings.family.growth = false
    }),
    wet = () => [0, 5, 7].map((id) => H.m.s.sites[id].local.Water || 0)
  H.read()
  const before = wet()
  assert(status(H.m.s, H.m.tick).sky.matters)
  H.advance(400)
  H.read()
  const after = wet()
  assert.equal(after[1] - before[1], 2, 'two barrels in forty seconds')
  assert.equal(after[2], 0)
  v.s.settings.weather = false
  H.start(v)
  H.read()
  const dry = wet()
  H.advance(400)
  H.read()
  assert.equal(wet()[1], dry[1], 'none with the weather switched off')
  assert.equal(status(H.m.s, H.m.tick).sky.key, 'clear')
}
// It says so when it starts to rain, and not when a game is opened in the rain.
{
  under('rain')
  H.advance(30)
  assert(!H.m.s.log.join().includes('started to rain'), H.m.s.log.join('|'))
  const v = under('rain', (v) => (v.tick -= 400))
  H.start(v)
  H.advance(600)
  // It may have been raining already, if two wet spells came one after the other.
  const said = H.m.s.log.join('|')
  assert(/started to rain/.test(said) || weather(H.m.s, v.tick).key === 'rain', said)
}
// Thunder calls whoever is close to it, and leaves the rest alone.
{
  under('storm')
  let strikes = 0,
    seen
  for (let t = 0; t < 1200; t++) {
    H.step()
    if (H.last === seen) continue
    seen = H.last
    const e = seen.events || []
    for (let i = 0; i < e.length; i += 6) if (e[i] === 'thunder') strikes++
  }
  assert(strikes >= 1 && strikes < 14, strikes + ' strikes in two minutes')
}
// A game saved in the middle of a storm carries on exactly as it would have.
{
  under('storm')
  H.advance(57)
  const a = H.read(),
    run = () => {
      H.advance(300)
      return { ...H.read(), time: 0 }
    },
    live = run()
  H.start(structuredClone(a))
  assert.deepEqual(run(), live)
}
assert(levels.Normal.sight > 0)
console.log(
  'The same sky for the same village, gentle changes, rain, fog and thunder that matter, exact reloads',
)
process.exit(0)
