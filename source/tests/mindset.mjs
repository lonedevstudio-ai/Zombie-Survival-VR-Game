// What armed people learn from their fights, and what anyone does when there is
// nowhere left to run.
import assert from 'node:assert/strict'
import { terrain, distance } from '../navigation.mjs'
import { names } from '../economy.mjs'
import { fresh, mourn, win, outlook, WIN, FLOOR, LAST_STAND, SOON } from '../mindset.mjs'
import { m, last, start, step, advance, fixture, read, until, buildings, trees } from './harness.mjs'
Date.now = () => 13821

// ------------------------------------------------------------------- the lessons
{
  const mind = fresh()
  assert.equal(outlook(mind).title, 'Confident')
  // One dies alone, and nobody fights alone after that. Two still would.
  assert.match(mourn(mind, 100, 0, []), new RegExp('^' + names[0] + ' fell with nobody to help'))
  assert.deepEqual([mind.alone, mind.together], [0, 1])
  assert.equal(outlook(mind).title, 'Careful')
  assert.match(outlook(mind).alone, new RegExp('^Since ' + names[0] + ' fell alone, they run to someone'))
  assert.equal(mourn(mind, 3000, 1, []), undefined, 'nothing new to say')
  // Two side by side. The first is not a lesson while the second still stands.
  assert.equal(mourn(mind, 9000, 2, [3]), undefined)
  assert.equal(mind.together, 1)
  assert.match(
    mourn(mind, 9050, 3, []),
    new RegExp('^' + names[2] + ' and ' + names[3] + ' fell side by side'),
  )
  assert.equal(mind.together, 0.5, 'even chances')
  assert.equal(outlook(mind).title, 'Shaken')
  assert.match(outlook(mind).together, /only half the time$/)
  // It halves each time, and never runs out altogether.
  for (let n = 1; n < 6; n++) {
    mourn(mind, 9050 + n * 5000, 4, [5])
    mourn(mind, 9060 + n * 5000, 5, [])
  }
  assert.equal(mind.together, FLOOR)
  console.log('One lost alone, two lost together, and again')
}
{
  // Three go down in one fight. That is one lesson, not two.
  const mind = fresh()
  mourn(mind, 0, 0, [1, 2])
  mourn(mind, 10, 1, [2])
  mourn(mind, 20, 2, [])
  assert.equal(mind.together, 0.5)
  // One of two falls and the other lives. Much later the other dies alone.
  const calm = fresh()
  mourn(calm, 0, 0, [1])
  assert.deepEqual([calm.alone, calm.together], [1, 1])
  mourn(calm, SOON + 1, 1, [])
  assert.deepEqual([calm.alone, calm.together], [0, 1])
  // Winning brings back trust in each other first, then the nerve to go alone.
  let wins = 0,
    news = []
  while (mind.alone < 1 && wins < 500) {
    const before = mind.alone,
      said = win(mind)
    if (said) news.push(said)
    wins++
    assert(mind.alone <= mind.together, 'never braver alone')
    if (mind.together < 1) assert.equal(mind.alone, before)
  }
  assert.equal(wins, Math.round(0.5 / WIN + 1 / WIN))
  assert.equal(news.length, 2)
  assert.equal(outlook(mind).title, 'Confident')
  assert.equal(win(mind), undefined)
  console.log('Won back after', wins, 'zombies beaten in the open')
}

// --------------------------------------------------------------------- in the game
const map = terrain(buildings, trees),
  CLUB = { hand: ['Melee', 24] },
  open = [],
  lanes = []
for (let y = 20; y < 110; y += 2)
  for (let x = 20; x < 172; x += 2) {
    if (
      Array.from({ length: 24 }, (_, n) => (n * Math.PI) / 12).every((a) =>
        map.clear(x, y, x + 8 * Math.cos(a), y + 8 * Math.sin(a)),
      )
    )
      open.push([x, y])
    if (map.clear(x - 12, y, x + 24, y) && map.clear(x - 12, y + 1.5, x + 24, y + 1.5)) lanes.push([x, y])
  }
// People standing where we want them, and zombies already after them.
function scene(people, zombies, mind, seed = 1) {
  const v = fixture()
  v.seed = seed * 104729
  v.s.nextSpawn = 1e9
  // Rain would hide them from each other.
  v.s.settings.weather = false
  Object.assign(v.s.mind, mind)
  for (const q of v.s.sites) q.local = {}
  v.s.hp.forEach((_, i) => {
    const p = people[i]
    v.agents[i].cool = 0
    v.s.crew[i].known = []
    if (!p) {
      v.s.hp[i] = 0
      Object.assign(v.agents[i], { dead: true, safe: true, busy: true })
      return
    }
    v.data.splice(9 * i, 4, ...p.at, 0, 0)
    v.s.crew[i].kit = structuredClone(p.kit || {})
    v.s.hp[i] = p.hp || 100
  })
  const one = v.agents[5]
  v.agents.length = 5
  v.data.length = 45
  for (const [x, y] of zombies) {
    v.agents.push({
      ...structuredClone(one),
      dead: false,
      safe: false,
      busy: false,
      free: true,
      mode: 2,
      goal: -1,
      cool: 0,
    })
    v.data.push(x, y, people[0].at[0] - x, people[0].at[1] - y, 0, 0, 0, 0, 0)
  }
  start(v)
}
const intent = (i) => m.s.crew[i].intent,
  standing = (i) => intent(i) === 'Standing ground'
const ring = ([x, y], n, r = 4.6, from = 0, to = 2 * Math.PI) =>
  Array.from({ length: n }, (_, k) => {
    const a = from + ((to - from) * k) / (to - from > 6 ? n : n - 1)
    return [x + r * Math.cos(a), y + r * Math.sin(a)]
  })
{
  // At first one armed person stands alone. Somebody with nothing runs.
  const [x, y] = lanes[0]
  scene([{ at: [x, y], kit: CLUB }], [[x - 11, y]])
  advance(12)
  assert(standing(0), intent(0))
  until(() => m.s.kills, 120)
  scene([{ at: [x, y] }], [[x - 11, y]])
  advance(12)
  assert(!standing(0) && read().agents[0].mode === 1, intent(0))
  console.log('A new village: armed people stand alone, and people with nothing run')
}
{
  // They finish what they started, unless about two more bites would kill them.
  // After dark a bite takes twice as much, so they go sooner.
  const [x, y] = lanes[0]
  const stays = (hp, tick = 0, kit = CLUB) => {
    scene([{ at: [x, y], kit, hp }], [[x - 11, y]])
    const v = read()
    v.tick = tick
    start(v)
    advance(12)
    return standing(0)
  }
  assert.deepEqual([stays(60), stays(25)], [true, false])
  assert.deepEqual([stays(100, 6500), stays(60, 6500)], [true, false], 'at night')
  assert(stays(60, 6500, { ...CLUB, armour: ['HeavyArmour', 18] }), 'armour keeps them in it')
  console.log('The badly hurt leave the fight, and sooner after dark')
}
{
  // Somebody armed with nothing to do runs to help.
  const [x, y] = lanes[0]
  scene(
    [
      { at: [x, y], kit: CLUB },
      { at: [x + 24, y], kit: CLUB },
    ],
    [[x - 11, y]],
  )
  until(() => standing(0), 20)
  until(() => intent(1) === 'Going to help ' + names[0], 30)
  const away = () => distance(read().data.slice(0, 2), read().data.slice(9, 11)),
    from = away()
  advance(10)
  assert(from - away() > 3, 'at a run')
  console.log('Somebody free and armed runs to help')
}
{
  // One of them is killed alone. It is remembered, and it is in the save.
  const at = open[0]
  scene([{ at, kit: CLUB, hp: 1 }], ring(at, 6))
  until(() => !m.s.hp[0], 100)
  assert.equal(m.s.mind.alone, 0)
  assert(m.s.log.some((l) => /fell with nobody to help/.test(l)))
  const { mind } = read().s
  assert.deepEqual([mind.alone, mind.together, mind.lost], [0, 1, [0]])
  // The next one runs from the same thing the first would have stood up to, and
  // runs to an armed friend. Together they turn and win.
  const [x, y] = lanes[0]
  scene([{ at: [x, y], kit: CLUB }], [[x - 11, y]], mind)
  advance(12)
  assert(!standing(0), intent(0))
  let joined = 0
  for (const [n, [x, y]] of lanes.slice(0, 40).entries()) {
    scene(
      [
        { at: [x, y], kit: CLUB },
        { at: [x + 20, y], kit: CLUB },
      ],
      [[x - 11, y]],
      mind,
      n + 1,
    )
    let ran = false
    for (let t = 0; t < 120 && !(standing(0) && standing(1)); t++) {
      step()
      ran ||= intent(0) === 'Running to ' + names[1]
      assert(!standing(0) || distance(read().data.slice(0, 2), read().data.slice(9, 11)) < 10.5, 'not alone')
    }
    if (ran && standing(0) && standing(1)) joined++
  }
  assert(joined > 20, 'joined ' + joined)
  // And beating it brings back a little nerve.
  until(() => m.s.kills, 200)
  assert.equal(m.s.mind.alone, m.s.kills * WIN)
  console.log('After one dies alone, the next runs to a friend and they stand together:', joined, 'of 40')
}
{
  // Two are killed side by side.
  const [x, y] = open[0]
  scene(
    [
      { at: [x, y], kit: CLUB, hp: 1 },
      { at: [x + 1.5, y], kit: CLUB, hp: 1 },
    ],
    ring([x + 0.75, y], 8),
  )
  until(() => !m.s.hp[0] && !m.s.hp[1], 200)
  const { mind } = read().s
  assert.deepEqual([mind.alone, mind.together], [0, 0.5])
  assert(m.s.log.some((l) => /fell side by side/.test(l)))
  // From then on it is a coin flip, and those together are of one mind.
  const tries = 160
  let stood = 0
  for (let k = 0; k < tries; k++) {
    const [x, y] = lanes[k % 40]
    scene(
      [
        { at: [x, y], kit: CLUB },
        { at: [x + 1.5, y], kit: CLUB },
      ],
      [[x - 11, y]],
      mind,
      k + 1,
    )
    advance(12)
    const both = [0, 1].map(standing)
    assert.equal(both[0], both[1], 'one stood and one ran')
    if (both[0]) stood++
    // Loading a save does not get them to think again.
    if (k < 12) {
      start(read())
      advance(5)
      assert.equal(standing(0) || !!m.s.kills, both[0], 'changed their minds')
    }
  }
  assert(stood > tries * 0.36 && stood < tries * 0.64, stood + ' of ' + tries)
  console.log('After two die together it is a coin flip: they stood', stood, 'times in', tries)
}
{
  // Boxed in on every side, everyone there does the same, armed or not.
  const tries = 160
  let made = 0,
    blows = 0
  for (let k = 0; k < tries; k++) {
    const [x, y] = open[k % open.length]
    scene(
      [{ at: [x, y] }, { at: [x + 1.4, y] }, { at: [x, y + 1.4], kit: k % 2 ? CLUB : {} }],
      ring([x + 0.4, y + 0.4], 8),
      { alone: 0, together: FLOOR },
      k + 1,
    )
    advance(4)
    const mood = read()
      .agents.slice(0, 3)
      .map((a) => a.last)
    assert.equal(new Set(mood).size, 1, mood.join())
    if (!mood[0]) continue
    made++
    assert.equal(intent(0), 'Making a last stand')
    for (let n = 0; n < 20; n++) {
      step()
      for (let e = 0; e < (last.events || []).length; e += 3) if (last.events[e] === 'blow') blows++
    }
  }
  assert(made > tries * (LAST_STAND - 0.13) && made < tries * (LAST_STAND + 0.13), made + ' of ' + tries)
  assert(blows > made, 'bare hands hit back')
  console.log('Surrounded, they all turn and fight', made, 'times in', tries)
}
{
  // With a way out they take it.
  for (let k = 0; k < 40; k++) {
    const [x, y] = open[k % open.length]
    scene([{ at: [x, y] }, { at: [x + 1.4, y] }], ring([x + 0.7, y], 5, 5.5, 2, 4.3), {}, k + 1)
    advance(3)
    assert(
      !read()
        .agents.slice(0, 2)
        .some((a) => a.last),
      'there was a way out',
    )
  }
  console.log('With a way out they run')
}
{
  // Villages from before any of this start out confident.
  const v = fixture()
  delete v.s.mind
  start(v)
  assert.deepEqual(m.s.mind, fresh())
  console.log('Older saves start confident')
}
process.exit(0)
