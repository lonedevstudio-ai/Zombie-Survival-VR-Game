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
  MEAL,
  fed,
} from './economy.mjs'
import { armed } from './kit.mjs'
import {
  busy,
  spec,
  protectedSite,
  operational,
  population,
  wallHP,
  holding,
  mostBuildings,
  studied,
} from './rules.mjs'
import { trades, paints, css } from './glyphs.mjs'
import { roman, studies } from './catalog.mjs'
import { kindOf } from './harvest.mjs'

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
    guns = s.crew.filter((c, i) => s.hp[i] > 0 && c.kit?.gun).length
  return {
    ...time,
    // To the nearest ten minutes, for signs that should not flicker.
    short: time.label.replace(/\d$/, '0'),
    people,
    // Real minutes that what is in store will last.
    lasts: { Food: minutesOf(meals, people), Water: minutesOf(Water, people) },
    change: change(tick, s.clockOffset, time),
    zombies: s.alive,
    armed: fighters(s).length,
    free: s.jobs.filter((j, i) => !j && !s.care[i]?.route && s.hp[i]).length,
    claimed: s.sites.filter((q) => q.owned).length,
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
const wanted = [
  [0, 'a Construction Workshop', 'It cuts timber, stone and planks for everything else.'],
  [3, 'an Agricultural Facility', 'It grows the food your survivors eat.'],
  [9, 'a Water Treatment Plant', 'It keeps everyone in clean water.'],
  [1, 'a Forge', 'It turns scrap into metal, nails and tools.'],
  [5, 'a Research Laboratory', 'It unlocks better buildings, walls and gear.'],
  [4, 'a Weapons Workshop', 'It arms everyone, and makes guns and ammo later on.'],
  [2, 'a Medical Facility', 'It heals bites and wounds much faster.'],
  [8, 'a Power Station', 'Advanced workshops need its electricity.'],
  [6, 'a Barracks', 'It adds beds and teaches new skills.'],
  [11, 'a Communications Centre', 'It calls other survivors to the village.'],
]
// A single next step for a player who is not sure what to do.
export function nextStep(s, near, B) {
  if (!population(s)) return null
  const doing = (id, op) => busy(s, id)?.op === op || s.sites[id].queue.some((o) => o.op === op)
  const step = (id, op, text, why, page) => {
    const r = spec(s, id, op),
      missing = r ? shortage(s.stock, r.cost) : {}
    const [k] = Object.entries(missing)[0] || []
    return {
      id,
      op,
      page,
      text,
      busy: doing(id, op),
      why: k
        ? 'You are short of ' +
          k.toLowerCase() +
          '. ' +
          (k === 'Food'
            ? 'Grow it on a farm, or press any crops left on the map.'
            : kindOf(k)
              ? 'Press ' + pressing[k] + ' on the map.'
              : 'See Stores for how to get more.')
        : why,
    }
  }
  // Take a building, one stage at a time.
  const secure = (id, why) => {
    const q = s.sites[id],
      name = title(id, q)
    if (q.threat) return step(id, 'clear', 'Clear the zombies out of ' + name, why)
    if (!q.looted) return step(id, 'scavenge', 'Search ' + name + ' for supplies', why)
    return step(id, 'claim', 'Take over ' + name, why)
  }
  const owned = s.sites.flatMap((q, i) => (q.owned ? [i] : []))
  if (!owned.length)
    return secure(s.cache, 'This will be your first base, where people run when zombies come.')
  const breach = owned.find((i) => s.sites[i].wall && !s.sites[i].integrity)
  if (breach !== undefined)
    return step(
      breach,
      'repair',
      'Repair the walls at ' + title(breach, s.sites[breach]),
      'Zombies can walk straight in.',
    )
  const walled = owned.filter((i) => protectedSite(s.sites[i])),
    bare = owned.find((i) => !s.sites[i].wall)
  if (!walled.length || (bare !== undefined && doing(bare, 'wall')))
    return step(
      bare,
      'wall',
      'Build a barricade at ' + title(bare, s.sites[bare]),
      'Walls keep zombies out and give people somewhere safe.',
    )
  const has = (k) => owned.some((i) => s.sites[i].sector === k || doing(i, 'sector' + k))
  // People with weapons can hold a street. People without them have to run.
  const bench = walled.find((i) => s.sites[i].sector === 0),
    rough = sectors[0].recipes.findIndex((r) => r.out.Melee)
  if (bench !== undefined && fighters(s).length < Math.min(population(s), 3) && !s.stock.Melee)
    return step(
      bench,
      'recipe' + rough,
      'Make rough weapons at ' + title(bench, s.sites[bench]),
      'Armed people stand and fight instead of running.',
    )
  const next = wanted.find(([k]) => !has(k))
  if (next) {
    const [k, what, why] = next,
      blank = walled.find((i) => s.sites[i].sector < 0)
    const building = owned.find((i) => doing(i, 'sector' + k))
    if (blank !== undefined || building !== undefined) {
      const id = building ?? blank
      return step(id, 'sector' + k, 'Turn ' + title(id, s.sites[id]) + ' into ' + what, why, 'convert')
    }
    if (bare !== undefined)
      return step(
        bare,
        'wall',
        'Build a barricade at ' + title(bare, s.sites[bare]),
        'Then it can become ' + what + '.',
      )
    if (holding(s) >= mostBuildings(s)) {
      if (s.hub < 0 || !s.sites[s.hub].owned || mostBuildings(s) >= 13) return null
      return step(
        s.hub,
        'town:expand',
        'Study Expansion at the main settlement',
        'It lets you hold more buildings.',
        'charter',
      )
    }
    let best = Infinity,
      pick
    for (const q of B)
      if (!s.sites[q.id].owned && !s.sites[q.id].absent)
        for (const i of owned) {
          const away = Math.hypot(q.x - B[i].x, q.y - B[i].y) - (near[i].includes(q.id) ? 6 : 0)
          if (away < best) {
            best = away
            pick = q.id
          }
        }
    if (pick !== undefined) return secure(pick, 'It can become ' + what + '. ' + why)
  }
  // Then the next study wherever there is one to do, the least advanced tree first.
  const trees = walled
    .filter((i) => s.sites[i].sector >= 0)
    .map((i) => [studied(s, sectors[s.sites[i].sector].branch), i])
    .filter(([n, i]) => n < 4 && n < s.sites[i].rank)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
  if (trees.length) {
    const [n, i] = trees[0],
      r = studies[sectors[s.sites[i].sector].branch + (n + 2)]
    return step(
      i,
      'study:' + r.key,
      'Study ' + r.label + ' at ' + title(i, s.sites[i]),
      'It makes the building better, and lets you upgrade it.',
      'branch',
    )
  }
  if (!Object.keys(s.field?.pieces || {}).length)
    return {
      page: 'field',
      text: 'Start a base in the open field',
      why: 'Put the walls wherever you like. A cabin inside them makes it a home.',
    }
  return null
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
