// What is worth reaching, from a first roof to a village that is safe again, and
// the story so far. Everything here is worked out from the saved state, so the
// village, the page and the headset always agree on how far along it is.
import { names, nest, describe, daytime, title } from './economy.mjs'
import { population, homeOf, protectedSite, credit, count, room, camp } from './rules.mjs'
import { armed } from './kit.mjs'
import { zones, zoneAt, zoneOf, isPlot, PLOT } from './zones.mjs'

// How much faster all work goes for every milestone reached, for good.
export const HOPE = 0.02
// When a milestone was reached before anybody kept count.
const EARLIER = -1,
  // Ticks between one milestone and the next, so that each has its moment.
  APART = 80

// ------------------------------------------------------------ the story so far
// `most` is the most people there have been at once, `lost` who died of what,
// `made` every good from a workplace, `carried` what went along supply routes,
// `cured` the bitten who got better at a clinic, `seen` the places outside the
// village that somebody has been to, and `camped` the nights spent with the main
// settlement out in the open field.
export const blank = () => ({
  most: 0,
  joined: 0,
  born: 0,
  lost: {},
  built: 0,
  made: {},
  found: 0,
  gathered: 0,
  carried: 0,
  cured: 0,
  seen: [],
  dawns: 0,
  camped: 0,
})
// Everywhere there is a signpost, but for the empty field.
export const outside = zones.filter((z) => z.sign && z.key !== 'field').map((z) => z.key)
export function visited(s, x, y) {
  const { key } = zoneAt(x, y)
  if (outside.includes(key) && !s.tale.seen.includes(key)) s.tale.seen.push(key)
}
const work = /^(wall|sector|upgrade|bench|fit:|residence|nursery|school|bed$|crate)/
// What a finished job adds to the story.
export function finished(s, j, b) {
  const { tale } = s
  if (work.test(j.op)) tale.built++
  if (j.op.startsWith('recipe')) credit(tale.made, j.out)
  if (j.op === 'scavenge' || j.op === 'strip') tale.found += count(j.out)
  if (/^(clear|scavenge|strip|claim)$/.test(j.op)) visited(s, b.x, b.y)
}
// How somebody died, and whether they were the last.
export function buried(s, tick, i, how, x, y) {
  s.tale.lost[how] = (s.tale.lost[how] || 0) + 1
  s.tale.last = { who: i, how, tick, at: zoneAt(x, y).key }
}

// ----------------------------------------------------------------- milestones
const held = (s) => s.sites.filter((q) => q.owned && !camp(q)).length
const trades = (s) => new Set(s.sites.flatMap((q) => (q.owned && q.sector >= 0 ? [q.sector] : []))).size
const studies = (s) =>
  Object.keys(s.learned).length + Object.values(s.charter || {}).reduce((n, k) => n + k, 0)
const made = (s, good, most) => Math.min(most, s.tale.made[good] || 0)
const ring = (s) => (s.yards || []).filter((v) => v.field)
const camping = (s) => isPlot(s.hub) && !!protectedSite(s.sites[s.hub])
export const nests = Array.from({ length: PLOT }, (_, id) => id).filter((id) => nest(id) > 0)
// Each has a name, how to get there, how far along it is out of how many (`now`
// and `of`), what else it brings, and a line for the story once it is reached.
export const goals = [
  {
    key: 'roof',
    title: 'A roof of our own',
    how: 'Take over a building.',
    of: 1,
    now: held,
    says: 'The door shuts. It is a start.',
  },
  {
    key: 'walls',
    title: 'Behind walls',
    how: 'Build a barricade round a building of yours.',
    of: 1,
    now: (s) => s.sites.filter((q) => q.owned && protectedSite(q)).length,
    says: 'Something to stand behind at last.',
  },
  {
    key: 'table',
    title: 'Fed and watered',
    how: 'Make 40 food on a farm and 40 water at a water plant.',
    of: 80,
    now: (s) => made(s, 'Food', 40) + made(s, 'Water', 40),
    so: (s) => made(s, 'Food', 40) + ' food, ' + made(s, 'Water', 40) + ' water so far.',
    goods: { PlantBeds: 4, Filters: 3 },
    says: 'Nobody has to go to bed hungry.',
  },
  {
    key: 'arms',
    title: 'Ready to fight',
    how: 'Put a weapon in every hand, or in ten of them if there are more of you.',
    of: (s) => Math.min(10, Math.max(4, population(s))),
    now: (s) => s.crew.filter((c, i) => s.hp[i] > 0 && armed(c.kit)).length,
    goods: { Weapons: 1, Ammo: 8 },
    says: 'They used to run. Now they look round first.',
  },
  {
    key: 'night',
    title: 'First light',
    how: 'Get through a night.',
    of: 1,
    now: (s) => s.evolution.days,
    people: 1,
    says: 'The sun came up, and you were there to see it.',
  },
  {
    key: 'study',
    title: 'Something learned',
    how: 'Finish a study, in any of your buildings.',
    of: 1,
    now: studies,
    goods: { Notes: 8 },
    says: 'It is written down now, so nobody has to learn it twice.',
  },
  {
    key: 'five',
    title: 'Five roofs',
    how: 'Hold five buildings, which is as many as you can to begin with.',
    of: 5,
    now: held,
    goods: { Crates: 4 },
    says: 'It is beginning to look like a street.',
  },
  {
    key: 'street',
    title: 'A second street',
    how: 'Hold seven buildings. Study Expansion at home to make room for them.',
    of: 7,
    now: held,
    goods: { FineTools: 2 },
    says: 'Newcomers have to ask the way.',
  },
  {
    key: 'ward',
    title: 'A bed for the bitten',
    how: 'Cure three people of a bite at a Medical Facility.',
    of: 3,
    now: (s) => s.tale.cured,
    goods: { Medkits: 3 },
    says: 'A bite is not the end any more.',
  },
  {
    key: 'road',
    title: 'Open roads',
    how: 'Set up a supply route, and have 40 goods carried along it.',
    of: 40,
    now: (s) => s.tale.carried,
    goods: { Parts: 3, Fuel: 4 },
    says: 'Somebody is always on the road, and somebody is always waiting for them.',
  },
  {
    key: 'field',
    title: 'Walls of our own',
    how: 'Close a ring of walls in the open field, with a cabin or a camp inside it.',
    of: 2,
    now: (s) => (ring(s).length ? 1 : 0) + (ring(s).some((v) => v.ids.length) ? 1 : 0),
    so: (s) => (ring(s).length ? 'The walls are closed.' : ''),
    goods: { Cloth: 12 },
    says: 'Nobody lived here before you. You chose where every post went.',
  },
  {
    key: 'camp',
    title: 'Under our own sky',
    how: 'Make your walls in the open field the main settlement, and spend a night there.',
    of: 2,
    now: (s) => (s.tale.camped ? 2 : camping(s) ? 1 : 0),
    people: 2,
    says: 'It was quiet enough to hear the grass.',
  },
  {
    key: 'country',
    title: 'The country outside',
    how: 'Gather or search in all eight places outside the village.',
    of: outside.length,
    now: (s) => s.tale.seen.length,
    so(s) {
      const left = outside.filter((k) => !s.tale.seen.includes(k))
      return left.length && left.length < 3
        ? 'Still to see: ' + listed(left.map((k) => zoneOf[k].title.toLowerCase())) + '.'
        : ''
    },
    people: 2,
    says: 'There is not a signpost left that you have not stood under.',
  },
  {
    key: 'twenty',
    title: 'Twenty of us',
    how: 'Have twenty people.',
    of: 20,
    now: population,
    goods: { Beds: 4 },
    says: 'There are names you have to ask for twice.',
  },
  {
    key: 'child',
    title: 'Born in Alderwick',
    how: 'See a child born. That takes a nursery, and a clinic with somebody in it.',
    of: 1,
    now: (s) => s.tale.born,
    goods: { Beds: 1, Cloth: 6 },
    says: 'Somebody here has never known any other world.',
  },
  {
    key: 'ten',
    title: 'Ten nights',
    how: 'Hold out for ten nights.',
    of: 10,
    now: (s) => s.evolution.days,
    people: 3,
    says: 'Other camps have started to talk about you.',
  },
  {
    key: 'trades',
    title: 'Every trade',
    how: 'Have a workplace of every kind, all thirteen of them.',
    of: 13,
    now: trades,
    goods: { Cores: 2 },
    says: 'Whatever breaks, somebody here can mend it.',
  },
  {
    key: 'hundred',
    title: 'A hundred of us',
    how: 'Have a hundred people.',
    of: 100,
    now: population,
    people: 5,
    says: 'It is a town again.',
  },
  {
    key: 'thirty',
    title: 'Thirty nights',
    how: 'Hold out for thirty nights.',
    of: 30,
    now: (s) => s.evolution.days,
    people: 5,
    says: 'Nobody counts the nights any more.',
  },
  {
    key: 'safe',
    title: 'Alderwick is safe',
    how: 'Clear the zombies out of every building there is.',
    of: nests.length,
    now: (s) => nests.filter((id) => !s.sites[id]?.threat).length,
    says: 'Every door in Alderwick can be opened without a weapon in your hand.',
  },
]
export const goalOf = Object.fromEntries(goals.map((g) => [g.key, g]))
export const has = (s, key) => s.goals?.[key] !== undefined
export const reached = (s) => goals.filter((g) => has(s, g.key))
// What is still to do, in the order it makes sense to do it.
export const ahead = (s) => goals.filter((g) => !has(s, g.key))
// How far along one is: `n` out of `of`.
export function progress(s, g) {
  const of = typeof g.of === 'function' ? g.of(s) : g.of
  return { n: Math.min(of, g.now(s)), of }
}
// How much faster everybody works, because of what they have managed so far.
export const hope = (s) => HOPE * reached(s).length

// ----------------------------------------------------------------------- words
export const listed = (words) =>
  words.length < 2 ? words.join('') : words.slice(0, -1).join(', ') + ' and ' + words.at(-1)
export const percent = (n) => Math.round(n * 100) + '%'
// '4 plant beds and 3 filters', or '2 newcomers', or nothing at all.
export const gift = (g) =>
  listed(
    [
      ...(g.goods ? describe(g.goods).split(', ') : []),
      g.people && g.people + (g.people === 1 ? ' newcomer' : ' newcomers'),
    ].filter(Boolean),
  )
export const cheer = (g) =>
  'Milestone: ' +
  g.title +
  '. All work goes ' +
  percent(HOPE) +
  ' faster' +
  (g.people
    ? ', and ' + g.people + (g.people === 1 ? ' person is' : ' people are') + ' on the way to join you'
    : g.goods
      ? ', and ' +
        gift(g) +
        (gift(g).startsWith('1 ') && !/,| and /.test(gift(g)) ? ' has' : ' have') +
        ' turned up'
      : '')
// The day it was reached, if anybody was counting.
export const since = (s, key) =>
  s.goals[key] === EARLIER
    ? 'Before anybody kept count'
    : daytime(s.goals[key], s.clockOffset).label.split(' · ')[0]
const how = {
  zombie: ['killed by zombies', 'killed by a zombie'],
  infection: ['of infected bites', 'and died of an infected bite'],
  thirst: ['of thirst', 'and died of thirst'],
  hunger: ['of hunger', 'and died of hunger'],
}
const lesson = {
  zombie: 'Walls with armed people behind them, and a guard after dark, are what keeps zombies out.',
  infection: 'Medicine in store cures a bite in half a minute, and a Medical Facility is quicker still.',
  thirst: 'A Water Treatment Plant told to keep 40 in stock looks after itself.',
  hunger: 'An Agricultural Facility told to keep 40 in stock looks after itself.',
}
const worst = (s) => Object.keys(s.tale.lost).sort((a, b) => s.tale.lost[b] - s.tale.lost[a])
export const gone = (s) => count(s.tale.lost)
// '7 killed by zombies, 2 of thirst'
export const causes = (s) =>
  worst(s)
    .map((k) => s.tale.lost[k] + ' ' + how[k][0])
    .join(', ')
// How it ended, and what might have gone differently.
export function ending(s) {
  const { last, lost } = s.tale
  if (!last) return { says: 'Your last survivor is gone.', lesson: '' }
  const [day, hour] = daytime(last.tick, s.clockOffset).label.split(' · ')
  return {
    says:
      names[last.who] +
      ' was the last, ' +
      how[last.how][1] +
      ' ' +
      zoneOf[last.at].where +
      ' at ' +
      hour +
      ' on ' +
      day.toLowerCase() +
      '.',
    lesson: count(lost) ? lesson[worst(s)[0]] : '',
  }
}
// The numbers worth telling. Whatever has not happened yet is left out.
export function figures(s) {
  const { tale } = s,
    [most] = Object.keys(tale.made).sort((a, b) => tale.made[b] - tale.made[a])
  return [
    ['Nights survived', 'moon', s.evolution.days],
    ['Most people at once', 'people', tale.most],
    ['Joined you', 'plus', tale.joined],
    ['Born here', 'family', tale.born],
    ['Lost', 'heart', gone(s), causes(s)],
    ['Zombies brought down', 'weapon', s.kills || 0],
    ['Things built', 'wall', tale.built],
    ['Goods made', 'craft', count(tale.made), most && 'Most of all ' + describe({ [most]: 2 }).slice(2)],
    ['Goods found', 'scavenge', tale.found],
    ['Goods gathered', 'hand', tale.gathered],
    ['Carried on routes', 'route', tale.carried],
    ['Bites cured', 'medical', tale.cured],
  ].filter(([, , n]) => n > 0)
}

// -------------------------------------------------------------- in the village
// What can still be seen of what an older game did, before there were milestones.
function recall(s, B, spots) {
  const tale = { ...blank(), dawns: s.evolution.days },
    farms = (k) => s.sites.some((q) => q.owned && q.sector === k),
    grown = s.crew.filter((c) => c.parents).length
  s.tale = tale
  tale.born = grown + s.young.length
  tale.joined = Math.max(0, s.uid - 100 - tale.born)
  const ever = s.initialPeople + tale.joined + grown,
    dead = ever - population(s)
  if (dead > 0) tale.lost.zombie = dead
  for (const q of s.sites)
    if (q.owned) tale.built += (q.wall || 0) + (q.sector >= 0 ? q.rank : 0) + Object.keys(q.mods || {}).length
  tale.built += Object.values(s.field.pieces).filter((p) => p.done).length
  // Anybody who has had both for a night has eaten from them.
  if (tale.dawns)
    for (const [good, k] of [
      ['Food', 3],
      ['Water', 9],
    ])
      if (farms(k)) tale.made[good] = 40
  if (tale.dawns && farms(2)) tale.cured = 3
  if (s.routes.some((r) => !r.once)) tale.carried = 40
  if (camping(s)) tale.camped = 1
  s.sites.forEach((q, id) => (id && (q.looted || q.owned) && !q.absent ? visited(s, B[id].x, B[id].y) : 0))
  for (const k of Object.keys(s.cut)) if (spots[k]) visited(s, spots[k].x, spots[k].y)
  return tale
}
// Whatever is there to begin with counts, without any fuss and without a gift.
export function begin(s, B, spots, fresh) {
  s.guests ??= 0
  if (s.goals) {
    s.tale = { ...blank(), ...s.tale }
    return
  }
  s.tale = fresh ? blank() : recall(s, B, spots)
  s.tale.most = Math.max(population(s), s.initialPeople)
  s.goals = {}
  for (const g of goals) {
    const { n, of } = progress(s, g)
    if (n >= of) s.goals[g.key] = EARLIER
  }
}
export function milestones(s, sim, B, { note, town, door }) {
  const store = () => (s.sites[s.hub]?.owned ? s.hub : s.cache)
  function reach(g) {
    const id = store()
    s.goals[g.key] = sim.tick
    // Onto the shelves, and whatever does not fit is left by the door.
    for (const [good, n] of Object.entries(g.goods || {})) {
      const some = Math.max(0, Math.min(n, Math.floor(room(s, id))))
      credit(s.sites[id].local, { [good]: some })
      if (n > some)
        s.drops.push({
          key: s.nextDrop++,
          pos: door(id),
          id,
          to: id,
          good,
          cargo: n - some,
          auto: sim.tick + 50,
        })
      sim.event('gain', B[id].x, B[id].y, good, n)
    }
    s.guests += g.people || 0
    note('Milestone reached: ' + g.title)
    sim.event('goal', B[id].x, B[id].y, g.key)
  }
  // Those who have heard of the place turn up by day, once there are beds.
  function welcome() {
    const base = homeOf(s) >= 0 ? s.hub : s.sites.findIndex((q) => q.owned && protectedSite(q) && !q.absent)
    if (base < 0 || daytime(sim.tick, s.clockOffset).night) return
    let n = 0
    while (s.guests > 0 && town.recruit(base, null, true)) {
      s.guests--
      n++
    }
    if (n)
      note(
        (n === 1 ? names[s.last] + ' has' : n + ' people have') +
          ' heard about you, and joined you at ' +
          title(base, s.sites[base]),
      )
  }
  return function tick() {
    if (sim.tick % 10 !== 8) return
    const people = population(s),
      { tale } = s
    if (!people) return
    tale.most = Math.max(tale.most, people)
    if (s.evolution.days > tale.dawns) {
      tale.dawns = s.evolution.days
      if (camping(s) && s.inside?.[s.hub]) tale.camped++
    }
    if (s.guests > 0) welcome()
    if (sim.tick < Math.max(0, ...Object.values(s.goals)) + APART) return
    const next = ahead(s).find((g) => {
      const { n, of } = progress(s, g)
      return n >= of
    })
    if (next) reach(next)
  }
}
