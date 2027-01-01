// What a player needs to know right now, worked out from the saved state alone.
// The page, the headset sign and the menus all read the same answers.
import {
  names,
  title,
  daytime,
  gameMinutes,
  legacyOffset,
  shortage,
  mealsIn,
  sectors,
  wallNames,
  MEAL,
  fed,
} from './economy.mjs'
import { armed } from './kit.mjs'
import {
  busy,
  spec,
  lock,
  qualified,
  idle,
  unwell,
  staff,
  boost,
  beds,
  count,
  crowded,
  charter,
  homeOf,
  protectedSite,
  operational,
  population,
  wallHP,
  holding,
  mostBuildings,
  studied,
  camp,
} from './rules.mjs'
import { capacity, reservedPeople, suitability } from './chronicle.mjs'
import { trades, paints, css } from './glyphs.mjs'
import { roman, studies, slug } from './catalog.mjs'
import { kindOf, kindsOf, grown } from './harvest.mjs'
import { weather, news as omens } from './weather.mjs'
import { zoneAt, zoneOf, isPlot } from './zones.mjs'
import { tiers } from './field.mjs'
import { ahead } from './goals.mjs'

export const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many)
// Everyone eats and drinks once every couple of minutes.
export const minutesOf = (n, people) => (people ? (n * MEAL) / 600 / people : Infinity)
export const fighters = (s) => s.crew.flatMap((c, i) => (s.hp[i] && armed(c.kit) ? [i] : []))
const low = (n, people) => {
  const left = minutesOf(n, people)
  return left < 1 ? 'bad' : left < 4 ? 'warn' : 'good'
}
// Seconds until it gets dark, or light again. Day and night pass at different speeds.
function change(tick, offset, { night, hour }) {
  const left = ((night ? 30 : 20) - hour + 24) % 24,
    pace = (gameMinutes(tick + 10, offset) - gameMinutes(tick, offset)) / 10
  return Math.round((left * 60) / pace / 10)
}
// A colour never says it alone, so every tone has a word to go with it.
export const words = { bad: 'very low', warn: 'low' }
export function status(s, tick) {
  const time = daytime(tick, s.clockOffset),
    people = population(s),
    { Wood, Stone, Metal, Food, Rations = 0, Water, Ammo = 0 } = s.stock,
    meals = mealsIn(s.stock),
    guns = s.crew.filter((c, i) => s.hp[i] > 0 && c.kit?.gun).length,
    { key, title: name, icon } = weather(s, tick)
  return {
    ...time,
    // Only some of it makes a difference to anybody.
    sky: { key, title: name, icon, matters: key in omens },
    // To the nearest ten minutes, for signs that should not flicker.
    short: time.label.replace(/\d$/, '0'),
    people,
    // Real minutes that what is in store will last.
    lasts: { Food: minutesOf(meals, people), Water: minutesOf(Water, people) },
    change: change(tick, s.clockOffset, time),
    zombies: s.alive,
    armed: fighters(s).length,
    free: s.jobs.filter((j, i) => !j && !s.care[i]?.route && s.hp[i]).length,
    claimed: s.sites.filter((q) => q.owned && !camp(q)).length,
    most: mostBuildings(s),
    goods: [
      { key: 'Wood', icon: 'wood', n: Wood },
      { key: 'Stone', icon: 'stone', n: Stone },
      { key: 'Metal', icon: 'metal', n: Metal },
      { key: 'Food', icon: 'food', n: Food + Rations, tone: low(meals, people) },
      { key: 'Water', icon: 'water', n: Water, tone: low(Water, people) },
      {
        key: 'Ammo',
        icon: 'ammo',
        n: Ammo,
        tone: !guns ? '' : !Ammo ? 'bad' : Ammo < guns * 6 ? 'warn' : 'good',
      },
    ],
  }
}
// Worst first. Each entry says what is wrong and where to go about it.
export function warnings(s, tick) {
  const out = [],
    people = population(s)
  const add = (tone, icon, text, where = {}) => out.push({ tone, icon, text, ...where })
  if (!people) return out
  s.sites.forEach((q, id) => {
    if (q.owned && q.wall && !q.integrity) add('bad', 'danger', 'Walls down at ' + title(id, q), { id })
  })
  for (const z of s.loose || [])
    if (tick >= z.from)
      add('bad', 'zombie', 'A zombie is loose inside ' + title(z.id, s.sites[z.id]), { id: z.id })
  // One line each, until there are so many that they would hide everything else.
  const hurt = new Map(),
    ill = (tone, icon, one, all, who) => {
      if (!hurt.has(all)) hurt.set(all, [])
      hurt.get(all).push({ tone, icon, one, who })
    }
  s.hp.forEach((hp, who) => {
    if (!hp) return
    const care = s.care[who]
    if (care?.hidden)
      ill(hp <= 35 ? 'bad' : 'warn', 'medical', ' is hiding a bite', ' people are hiding bites', who)
    else if (hp <= 35) ill('bad', 'heart', ' is badly hurt', ' people are badly hurt', who)
    else if (care && !care.route)
      ill('warn', 'heart', ' is hurt and knows no base', ' people are hurt and know no base', who)
    else if (care?.infected && !care.treated && hp <= 60)
      ill(
        'warn',
        'medical',
        ' is getting worse from an infection',
        ' people are getting worse from infections',
        who,
      )
    else if (care?.treating && !care.treated)
      ill('warn', 'medical', ' is infected', ' people are infected', who)
  })
  for (const [all, list] of hurt)
    if (list.length < 4)
      for (const { tone, icon, one, who } of list) add(tone, icon, names[who] + one, { who })
    else
      add(list.some((v) => v.tone === 'bad') ? 'bad' : 'warn', list[0].icon, list.length + all, {
        page: 'people',
        data: { show: 'trouble' },
      })
  const base = s.sites.findIndex((q) => q.owned && q.wall),
    ready = fighters(s)
  if (base >= 0 && people > 1 && ready.length < 2)
    add(
      'warn',
      'weapon',
      ready.length
        ? 'Only ' +
            names[ready[0]] +
            ' has a weapon' +
            (s.mind?.alone < 1 ? '. It takes two to stand now' : '')
        : 'Nobody has a weapon. Make some, or search for them',
      { page: 'arms' },
    )
  const food = mealsIn(s.stock)
  for (const [n, icon, name] of [
    [food, 'food', 'food'],
    [s.stock.Water, 'water', 'water'],
  ]) {
    const key = name === 'food' ? 'meal' : 'drink',
      empty = s.hp.flatMap((hp, i) => (hp && !fed(s.crew[i][key], tick) ? [i] : []))
    if (!n)
      add('bad', icon, 'No ' + name + ' left. People ' + (empty.length ? 'are dying' : 'will start to die'), {
        page: 'total',
      })
    else if (empty.length > 3)
      add(
        'bad',
        icon,
        empty.length + (key === 'meal' ? ' people are starving' : ' people are dying of thirst'),
        {
          page: 'people',
          data: { show: 'trouble' },
        },
      )
    else if (empty.length)
      add('bad', icon, names[empty[0]] + (key === 'meal' ? ' is starving' : ' is dying of thirst'), {
        who: empty[0],
      })
    else if (minutesOf(n, people) < 4)
      add(
        'warn',
        icon,
        'Only ' + plural(Math.max(1, Math.round(minutesOf(n, people))), 'minute') + ' of ' + name + ' left',
        { page: 'total' },
      )
  }
  s.jobs.forEach((j, i) => {
    if (j?.op === 'trade' && j.cargo && j.arrived)
      add('warn', 'stores', title(j.to, s.sites[j.to]) + ' is full. ' + names[i] + ' cannot unload', {
        id: j.to,
      })
    else if (j?.stalled) add('warn', 'power', title(j.id, s.sites[j.id]) + ' has no power', { id: j.id })
  })
  if (s.trader) add('good', 'route', 'Traders from ' + s.trader.from + ' are at the gate', { page: 'trader' })
  const time = daytime(tick, s.clockOffset)
  if (!time.night && time.hour >= 19)
    add('warn', 'moon', 'Night is close. The streets fill up, and zombies hit twice as hard')
  return out.sort((a, b) => (a.tone === 'bad' ? 0 : 1) - (b.tone === 'bad' ? 0 : 1))
}
const pressing = {
  Food: 'any crops left',
  Wood: 'some trees',
  Stone: 'some rocks',
  Herbs: 'some wild herbs',
  Water: 'a spring',
  Scrap: 'a scrap heap',
  Metal: 'an old machine',
  Cloth: 'an old tent',
  Planks: 'some stacked planks',
  Tools: 'a tool chest',
  Fuel: 'some fuel drums',
  Medicine: 'an ambulance',
  Ammo: 'a police car',
  Circuits: 'some traffic lights',
  Charcoal: 'a coal seam',
  Sulfur: 'a sulfur seam',
}
// Which building to add next. The first few keep everybody alive, and each of the
// others opens up another part of the game.
const wanted = [
  [0, 'a Construction Workshop', 'It cuts timber, stone and planks for everything else.'],
  [3, 'an Agricultural Facility', 'It grows the food your survivors eat.'],
  [9, 'a Water Treatment Plant', 'It keeps everyone in clean water.'],
  [2, 'a Medical Facility', 'It heals bites and wounds much faster.'],
  [5, 'a Research Laboratory', 'It writes the notes that later studies need.'],
  [1, 'a Forge', 'It turns scrap into metal, nails and tools.'],
  [4, 'a Weapons Workshop', 'It makes better weapons, and guns and ammo later on.'],
  [6, 'a Barracks', 'It adds beds and teaches new skills.'],
  [11, 'a Communications Centre', 'It calls other survivors to the village.'],
  [8, 'a Power Station', 'Advanced workshops need its electricity.'],
  [7, 'a Warehouse', 'It holds far more, and keeps food from going off.'],
  [10, 'a Garage', 'Its carts and vans carry far more than a pair of hands.'],
  [12, 'a Command Centre', 'Its orders speed up work all round it.'],
]
// The safest places outside the village come first.
const trips = ['forest', 'site', 'farm', 'marsh', 'quarry', 'city', 'hospital', 'police']
// People with nothing to do, less one for every order that is only waiting for
// somebody. One that waits for goods keeps nobody busy.
const hands = (s) =>
  s.jobs.filter((j, i) => s.hp[i] > 0 && idle(j) && s.crew[i].home < 0 && !unwell(s, i) && !s.crew[i].forage)
    .length -
  s.sites.reduce(
    (n, q, id) =>
      n +
      q.queue.filter(
        (o) =>
          !o.target && !o.repeat && !Object.keys(shortage(s.stock, spec(s, id, o.op)?.cost || {})).length,
      ).length,
    0,
  )
// Everything worth doing now, the most pressing first. `busy` means somebody is
// seeing to it. A step may open a page, or `send` an order there and then.
function* ideas(s, near, B, tick, spots) {
  const people = population(s),
    name = (id) => title(id, s.sites[id]),
    hour = tick === undefined ? 12 : daytime(tick, s.clockOffset).hour,
    night = hour >= 20 || hour < 6,
    owned = s.sites.flatMap((q, i) => (q.owned ? [i] : [])),
    walled = owned.filter((i) => protectedSite(s.sites[i])),
    home = homeOf(s),
    base = B[home >= 0 ? home : s.cache],
    far = (p) => Math.hypot(p.x - base.x, p.y - base.y),
    doing = (id, op) => busy(s, id)?.op === op || s.sites[id].queue.some((o) => o.op === op),
    changing = (i) => sectors.findIndex((_, k) => doing(i, 'sector' + k)),
    at = (k) => walled.find((i) => s.sites[i].sector === k) ?? -1,
    first = (idea) => idea && { ...idea, urgent: true }
  const lacking = (r) => {
    const [k] = Object.keys(shortage(s.stock, r?.cost || {}))
    if (!k) return ''
    return (
      'You are short of ' +
      slug(k).toLowerCase() +
      '. ' +
      (k === 'Food'
        ? 'Grow it on a farm, or press any crops left on the map.'
        : kindOf(k)
          ? 'Press ' + pressing[k] + ' on the map.'
          : s.habits?.provide
            ? 'Give the order, and somebody makes what is missing first.'
            : 'See Stores for how to get more.')
    )
  }
  // An order at one building, or nothing at all if it could not be given there.
  function order(id, op, text, why, more) {
    const r = spec(s, id, op),
      on = doing(id, op)
    // While a building changes over it takes no orders, and it cannot start to
    // change until it has finished everything else.
    if (!on && (changing(id) >= 0 || (/^sector/.test(op) && (busy(s, id) || s.sites[id].queue.length))))
      return null
    if (!on && (!r || lock(s, id, op, r) || !s.crew.some((_, i) => qualified(s, id, i, r)))) return null
    return { id, op, text, why: (!on && lacking(r)) || why, busy: on, ...more }
  }
  // An order to keep so many of something in stock, which then looks after itself.
  function keep(k, good, target, text, why) {
    const id = at(k),
      gives = (o) => /^recipe/.test(o?.op) && sectors[k].recipes[o.op.slice(6)]?.out[good]
    if (id < 0) return null
    if (
      s.sites.some(
        (q, i) =>
          q.sector === k && [busy(s, i), ...q.queue].some((o) => gives(o) && (o.target > 0 || o.repeat)),
      )
    )
      return null
    const [pick] = sectors[k].recipes
      .flatMap((r, i) => (r.out[good] && !lock(s, id, 'recipe' + i, r) ? [[i, r]] : []))
      .sort(([, a], [, b]) => count(a.cost) - count(b.cost) || b.out[good] / b.sec - a.out[good] / a.sec)
    const op = 'recipe' + pick?.[0]
    return order(id, op, text + ' at ' + name(id), why, {
      page: 'order',
      data: { op, amount: 1, priority: 2, target, repeat: false },
    })
  }
  // Somebody to go out on the map. Pressing it sends them to the nearest.
  function fetch(kinds, text, why, zone) {
    const some = spots.filter(
        (p) => kinds.includes(p.kind) && (!zone || zoneAt(p.x, p.y).key === zone) && grown(s, p.key, tick),
      ),
      out = some.filter((p) => s.wanted.includes(p.key)).length,
      [p] = some.filter((p) => !s.wanted.includes(p.key)).sort((a, b) => far(a) - far(b))
    if (spots.length && !p) return null
    return {
      text,
      why,
      busy: out >= (zone ? 1 : 3),
      ...(p
        ? { send: { op: 'gather', spot: p.key } }
        : zone
          ? { page: 'zone', data: { key: zone } }
          : { page: 'total' }),
    }
  }
  // Take a building, one stage at a time.
  const secure = (id, why) =>
    s.sites[id].threat
      ? order(id, 'clear', 'Clear the zombies out of ' + name(id), why)
      : !s.sites[id].looted
        ? order(id, 'scavenge', 'Search ' + name(id) + ' for supplies', why)
        : order(id, 'claim', 'Take over ' + name(id), why)
  // The nearest building that nobody has been through and nothing is waiting in.
  function search() {
    if (hour >= 17 || s.sites.filter((q) => q.looted && !q.absent).length > 10) return null
    const [b] = B.filter((b) => {
      const q = s.sites[b.id]
      return !q.absent && !q.owned && !q.threat && !q.looted && b.id !== s.cache && far(b) < 45
    }).sort((a, b) => far(a) - far(b))
    return (
      b &&
      order(
        b.id,
        'scavenge',
        'Search ' + name(b.id) + ' for supplies',
        'Free people carry home whatever is found.',
      )
    )
  }
  const roomier = () => {
    if (beds(s) >= s.settings.family.capacity) return null
    const why = 'Newcomers only stay if there is a bed for them.',
      id = [home, ...walled].find((i) => i >= 0 && !s.sites[i].residence)
    return id === undefined
      ? order(
          home >= 0 ? home : walled[0],
          'bed',
          'Put another bed in ' + name(home >= 0 ? home : walled[0]),
          why,
        )
      : order(id, 'residence', 'Build a residential wing at ' + name(id), 'Two more beds. ' + why)
  }
  const expand = () =>
    s.hub >= 0 &&
    order(
      s.hub,
      'town:expand',
      'Study Expansion at the main settlement',
      'It lets you hold more buildings.',
      { page: 'charter' },
    )

  // ------------------------------------------------------------- the first base
  // Where home is, is up to the player. Somebody who is putting up walls of their own
  // is left to finish them first.
  const closed = (s.yards || []).some((v) => v.field),
    begun = Object.keys(s.field?.pieces || {}).length > 0
  if (s.hub < 0 && (closed || (walled.length && !begun)))
    yield first({
      page: 'home',
      text: 'Choose your main settlement',
      why: 'People live there, and run there when zombies come.',
    })
  if (!owned.length) {
    yield secure(s.cache, 'This will be your first base, where people run when zombies come.')
    yield search()
    return
  }
  const down = owned.filter((i) => s.sites[i].wall && !s.sites[i].integrity)
  for (const i of down.sort((a, b) => (b === s.hub) - (a === s.hub)))
    // After dark, only where there is somebody behind those walls.
    if (!night || i === s.hub || s.inside?.[i])
      yield first(order(i, 'repair', 'Repair the walls at ' + name(i), 'Zombies can walk straight in.'))
  const bare = owned.find((i) => !s.sites[i].wall && !isPlot(i))
  if (!walled.length) {
    if (bare !== undefined)
      yield first(
        order(
          bare,
          'wall',
          'Build a barricade at ' + name(bare),
          'Walls keep zombies out and give people somewhere safe.',
        ),
      )
    yield search()
    return
  }
  // -------------------------------------- food, water, weapons, and the evening
  for (const [good, k, n, verb, plenty] of [
    [
      'Water',
      9,
      s.stock.Water || 0,
      'Collect water',
      'It goes on by itself. Everybody drinks once every two minutes.',
    ],
    [
      'Food',
      3,
      mealsIn(s.stock),
      'Grow food',
      'It goes on by itself. Everybody eats once every two minutes.',
    ],
  ]) {
    yield first(keep(k, good, Math.min(120, Math.max(40, 5 * people)), verb, plenty))
    if (minutesOf(n, people) < 3)
      yield first(
        fetch(
          kindsOf(good),
          'Fetch some ' + good.toLowerCase(),
          'There is less than three minutes of it left. Press this, or ' + pressing[good] + ' on the map.',
        ),
      )
  }
  yield first(
    keep(
      0,
      'Melee',
      2,
      'Make rough weapons',
      'Armed people stand and fight instead of running. Two are kept ready for whoever needs one.',
    ),
  )
  if (hour >= 16 && hour < 20 && home >= 0) {
    if (s.sites[home].integrity < 0.7 * wallHP(s.sites[home]))
      yield first(
        order(
          home,
          'repair',
          'Mend the walls at ' + name(home) + ' before dark',
          'Zombies come to the walls at night, and hit twice as hard.',
        ),
      )
    if (people > 5 && !s.jobs.some((j) => j?.op === 'guard' && j.id === home))
      yield order(
        home,
        'guard',
        'Put somebody on guard at ' + name(home),
        'It halves the damage to the walls. They stay on guard until you call them back.',
        { page: 'build' },
      )
  }
  // Nothing new is started after dark.
  if (night) {
    if (!s.sleeping)
      yield first({
        text: 'Sleep until morning',
        why: 'Time runs 30 times faster, and you wake up if anything goes wrong.',
        send: { op: 'sleep' },
      })
    return
  }
  yield keep(
    2,
    'Medicine',
    6,
    'Make medicine',
    'It cures an infected bite in half a minute. Without it, bites kill.',
  )

  // Orders nobody can start, because the whole village is out of something.
  for (const i of owned)
    for (const o of s.sites[i].queue) {
      const r = spec(s, i, o.op),
        [k] = o.target || o.repeat ? [] : Object.keys(shortage(s.stock, r?.cost || {}))
      if (k && kindOf(k) && !s.jobs.some((j) => j?.out?.[k] || j?.good === k))
        yield first(
          fetch(
            kindsOf(k),
            'Fetch some ' + slug(k).toLowerCase(),
            name(i) + ' is waiting for it. Press this, or ' + pressing[k] + ' on the map.',
          ),
        )
    }

  // ------------------------------------------------------------- more buildings
  const has = (k) => owned.some((i) => s.sites[i].sector === k || changing(i) === k),
    turning = owned.find((i) => changing(i) >= 0),
    blank = walled.find((i) => s.sites[i].sector < 0 && changing(i) < 0 && !s.sites[i].queue.length),
    next = wanted.find(([k]) => !has(k)),
    // No more than there are people to look after.
    enough = Math.max(5, Math.floor(people * 0.6))
  if (turning !== undefined) {
    const [k, what, why] = wanted.find(([k]) => k === changing(turning))
    yield order(turning, 'sector' + k, 'Turn ' + name(turning) + ' into ' + what, why, { page: 'convert' })
  }
  if (next) {
    const [k, what, why] = next
    if (blank !== undefined)
      yield order(blank, 'sector' + k, 'Turn ' + name(blank) + ' into ' + what, why, { page: 'convert' })
    else if (bare !== undefined)
      yield order(bare, 'wall', 'Build a barricade at ' + name(bare), 'Then it can become ' + what + '.')
    else if (holding(s) >= mostBuildings(s)) {
      if (enough > mostBuildings(s)) yield expand()
    } else if (holding(s) < enough) {
      // Close by, next door if possible, and with nothing inside if there is a choice.
      const cost = (b) =>
        Math.min(
          ...owned
            .filter((i) => !isPlot(i))
            .map((i) => Math.hypot(b.x - B[i].x, b.y - B[i].y) - (near[i].includes(b.id) ? 6 : 0)),
        ) +
        s.sites[b.id].threat * (fighters(s).length > 1 ? 8 : 40)
      const [pick] = B.filter((b) => !s.sites[b.id].owned && !s.sites[b.id].absent)
        .map((b) => [cost(b), b.id])
        .sort((a, b) => a[0] - b[0])
      if (pick) yield secure(pick[1], 'It can become ' + what + '. ' + why)
    }
  }
  yield search()
  if (s.guests > 0 || capacity(s) - reservedPeople(s) < 1) yield roomier()

  // ------------------------------------------- people, studies and better places
  const loose = s.hp.flatMap((hp, i) =>
    hp && s.crew[i].home < 0 && idle(s.jobs[i]) && !unwell(s, i) && !s.crew[i].forage ? [i] : [],
  )
  const post = (id) => {
    const [who] = [...loose].sort((a, b) => boost(s, id, b) - boost(s, id, a))
    return (
      who !== undefined && {
        id,
        text: 'Post ' + names[who] + ' to ' + name(id),
        why: 'Whoever is posted there speeds up all its work, and stays behind the walls.',
        page: 'assign',
      }
    )
  }
  if (s.crew.filter((c, i) => s.hp[i] && c.home < 0).length > 4) {
    const id = [3, 9, 2, 0, 5].map(at).find((i) => i >= 0 && !staff(s, i).length)
    if (id !== undefined) yield post(id)
  }
  yield keep(5, 'Notes', 20, 'Write notes', 'Every study after the first needs them.')
  if (walled.some((i) => s.sites[i].demand))
    yield keep(8, 'Fuel', 6, 'Make fuel', 'The generator burns it. A wind turbine needs none.')
  // What each building could do next, the least advanced first.
  const better = walled
    .flatMap((i) => {
      const q = s.sites[i],
        f = sectors[q.sector]
      if (!f) return []
      const n = studied(s, f.branch),
        study = studies[f.branch + (n + 2)]
      const idea =
        n >= q.rank
          ? q.rank < 5 &&
            order(
              i,
              'upgrade',
              'Upgrade ' + name(i),
              'It has learned enough for the next rank, with better work to do.',
              {
                page: 'build',
              },
            )
          : study &&
            (q.bench[0] > n
              ? order(
                  i,
                  'study:' + study.key,
                  'Study ' + study.label + ' at ' + name(i),
                  'It makes the building better, and lets you upgrade it.',
                  { page: 'branch' },
                )
              : order(
                  i,
                  'bench0',
                  'Improve the ' + f.stations[0].toLowerCase() + ' at ' + name(i),
                  'The next study there needs it.',
                  { page: 'benches' },
                ))
      return idea ? [[n + q.rank, i, idea]] : []
    })
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .map(([, , idea]) => idea)
  if (home >= 0 && s.sites[home].wall < 4)
    yield order(
      home,
      'wall',
      'Put ' + wallNames[s.sites[home].wall + 1].toLowerCase() + ' walls round ' + name(home),
      'They last about twice as long as the ones there now.',
      { page: 'build' },
    )
  yield better[0]

  // ---------------------------------------------------------- towards milestones
  const rings = (s.yards || []).filter((v) => v.field),
    cabin = rings.flatMap((v) => v.ids)[0]
  const more = () => {
    if (capacity(s) - reservedPeople(s) < 2) return roomier()
    const id = at(11)
    // Nobody is asked to come and go hungry.
    return id < 0 || Math.min(minutesOf(mealsIn(s.stock), people), minutesOf(s.stock.Water || 0, people)) < 5
      ? null
      : order(id, 'recipe0', 'Call for people by radio', 'One more joins you for each rank of the building.')
  }
  const lead = {
    road() {
      const from = [3, 9].map(at).find((i) => i >= 0 && i !== home)
      if (home < 0 || from === undefined || s.routes.some((r) => !r.once)) return null
      const good = s.sites[from].sector === 3 ? 'Food' : 'Water',
        target = Math.min(80, (s.sites[home].local[good] || 0) + 20)
      return {
        page: 'route',
        data: { id: from, to: home, good, target, priority: 2, once: false, vehicle: true, who: -1 },
        text: 'Set up a route for ' + good.toLowerCase() + ' to ' + name(home),
        why: 'It keeps one building stocked from another, without being asked.',
      }
    },
    field() {
      const all = Object.values(s.field?.pieces || {})
      // Not on the first day, nor late in any other.
      if (all.some((p) => !p.done) || (!all.length && (!s.evolution?.days || people < 7 || hour > 15)))
        return null
      if (!rings.length && (s.stock.Wood || 0) < 30)
        return fetch(
          ['tree'],
          'Chop down some trees',
          'Walls in the open field take about 30 wood. Press this, or any trees on the map.',
        )
      if (rings.length && cabin === undefined && crowded(s)) return expand()
      return {
        page: 'field',
        text: !all.length
          ? 'Start a base in the open field'
          : !rings.length
            ? 'Close the walls in the open field'
            : 'Put a cabin inside your walls in the open field',
        why: !all.length
          ? 'Choose Wall, then hold and draw. Put the walls wherever you like.'
          : !rings.length
            ? 'They keep nothing out until they go all the way round.'
            : 'It is a building like any other. Give it whatever work you need.',
      }
    },
    camp() {
      if (cabin === undefined || cabin === s.hub || fighters(s).length < 5) return null
      // Timber is no match for a bad night.
      if (s.sites[cabin].wall < 2)
        return s.learned[tiers[2].study] && !Object.values(s.field.pieces).some((p) => p.want)
          ? {
              page: 'field',
              text: 'Rebuild the walls in the open field in stone',
              why: 'The old walls stand until each new piece is ready.',
            }
          : null
      return {
        page: 'home',
        text: 'Make ' + name(cabin) + ' your main settlement',
        why: 'After one night there you can move back if you like.',
      }
    },
    country() {
      const key = trips.find((k) => !s.tale.seen.includes(k)),
        // One trip at a time, and the worst places only once the village is strong.
        out = s.wanted.some(
          (k) => spots[k] && !['village', 'field'].includes(zoneAt(spots[k].x, spots[k].y).key),
        )
      if (!key || out || hour >= 14 || fighters(s).length < 3) return null
      if (trips.indexOf(key) > 4 && (s.evolution.days < 3 || fighters(s).length < 6)) return null
      const { title, says, gives } = zoneOf[key]
      return fetch(gives, 'Send somebody to the ' + title.toLowerCase(), says, key)
    },
    twenty: more,
    hundred: more,
    child() {
      if (!s.settings.family.growth || home < 0 || !s.evolution?.days) return null
      const id = walled.find((i) => s.sites[i].residence || s.sites[i].sector === 6) ?? home,
        q = s.sites[id],
        clinic = at(2),
        why = 'A couple may start a family once there is room and care for a child.'
      if (!q.residence && q.sector !== 6)
        return order(id, 'residence', 'Build a residential wing at ' + name(id), why)
      if (!q.nursery) return order(id, 'nursery', 'Build a nursery at ' + name(id), why)
      if (clinic >= 0 && !staff(s, clinic).length) return post(clinic)
      return /beds here$/.test(suitability(s, id))
        ? order(id, 'bed', 'Put another bed in ' + name(id), why)
        : null
    },
    safe() {
      if (hour >= 14 || s.evolution.days < 3) return null
      const [b] = B.filter((b) => s.sites[b.id].threat && !s.sites[b.id].absent).sort(
        (a, b) => far(a) - far(b),
      )
      return (
        b &&
        fighters(s).length >= 4 + s.sites[b.id].threat &&
        order(
          b.id,
          'clear',
          'Clear the zombies out of ' + name(b.id),
          'Somebody with a weapon goes. Nobody has touched what is in there.',
        )
      )
    },
  }
  for (const g of ahead(s)) {
    const idea = lead[g.key]?.()
    if (idea) yield { ...idea, why: idea.why + ' It counts towards ' + g.title + '.' }
  }
  yield* better.slice(1)
  if (s.hub >= 0)
    for (const k of ['quarters', 'craft', 'fences', 'expand'].sort((a, b) => s.charter[a] - s.charter[b])) {
      const n = s.charter[k]
      if (n < 4)
        yield order(
          s.hub,
          'town:' + k,
          'Study ' + charter[k].names[n] + ' at the main settlement',
          charter[k].gives(n + 1) + '.',
          { page: 'charter' },
        )
    }
}
// A single next step for a player who is not sure what to do. Once somebody is
// seeing to it, and others have nothing to do, it goes on to the one after.
export function nextStep(s, near, B, { tick, spots = [] } = {}) {
  if (!population(s)) return null
  const free = hands(s)
  let under = null
  for (const idea of ideas(s, near, B, tick, spots)) {
    if (!idea) continue
    if (idea.busy) under ??= idea
    else if (!under || idea.urgent || free > 0) return idea
  }
  return under
}
// The mark, colour and one-line state of any building, claimed or not.
export function profile(s, id) {
  const q = s.sites[id],
    j = busy(s, id)
  const line = !q.owned
    ? q.threat
      ? plural(q.threat, 'zombie') + ' inside'
      : q.looted
        ? 'Empty and unclaimed'
        : 'Not searched yet'
    : operational(q)
  return {
    title: title(id, q),
    icon: q.sector >= 0 ? trades[q.sector] : q.owned ? 'shelter' : q.threat ? 'zombie' : 'site',
    tint: q.sector >= 0 ? css(paints[q.sector]) : q.threat ? '#ff8a70' : q.owned ? '#61edce' : '#a7b6ae',
    line: j ? j.label : line,
    state: line,
    tone: q.threat || (q.wall && !q.integrity) ? 'bad' : '',
    rank: q.sector >= 0 ? roman[q.rank] : '',
    job: j,
    wall: q.wall ? q.integrity / wallHP(q) : 0,
  }
}
// A few words about a saved game, small enough to keep beside it.
export function summarise({ s, tick, time }) {
  return {
    level: s.level,
    when: daytime(tick, s.clockOffset ?? legacyOffset(tick)).label.replace(' · ', ', '),
    people: population(s),
    claimed: s.sites.filter((q) => q.owned).length,
    time,
  }
}
