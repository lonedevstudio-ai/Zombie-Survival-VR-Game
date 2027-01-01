// The kinds of zombie. The first is all there is on the first day. The others
// join it one at a time, so that every few nights bring something new.
import { BITE_DAMAGE } from './economy.mjs'
// `from` is the first day it is seen, counting from nought. `share` is how many
// in a hundred are of its kind that day, `more` how many are added each day
// after, and `most` where that stops. `wall` is how hard it hits walls, `steady`
// how much of a blow it shrugs off, and `calls` how far off it brings others.
export const breeds = {
  Shambler: {
    many: 'Shamblers',
    speed: 1,
    health: 100,
    damage: 1,
    wall: 1,
    steady: 0,
    says: 'The ordinary dead. Slow, until they see somebody.',
  },
  Runner: {
    many: 'Runners',
    from: 1,
    share: 6,
    more: 3,
    most: 18,
    speed: 1.3,
    health: 50,
    damage: 0.8,
    wall: 0.6,
    steady: 0,
    says: 'Thin and quick. One good blow stops it.',
    news: 'Runners are about. They are quick, but one good blow stops them',
  },
  Brute: {
    many: 'Brutes',
    from: 2,
    share: 2.5,
    more: 1,
    most: 7,
    speed: 0.78,
    health: 300,
    damage: 1.5,
    wall: 3,
    steady: 0.75,
    says: 'Huge and slow. It breaks walls, and hardly feels a club. Shoot it.',
    news: 'Brutes are about. They break walls, and it takes guns to stop them',
  },
  Screamer: {
    many: 'Screamers',
    from: 4,
    share: 3,
    more: 1,
    most: 7,
    speed: 0.95,
    health: 70,
    damage: 0.6,
    wall: 0.5,
    steady: 0,
    calls: 42,
    says: 'Weak, but its scream brings every zombie near it. Deal with it first.',
    news: 'Screamers are about. Their screams bring others, so stop them first',
  },
}
export const kinds = Object.keys(breeds)
// How common each of the others is on a day, out of a hundred. There are none
// when the player has turned evolution off.
const often = { Easy: 0.6, Normal: 1, Hard: 1.25 }
export function shares(level, days, on = true) {
  return Object.fromEntries(
    kinds.slice(1).map((k) => {
      const { from, share, more, most } = breeds[k]
      return [k, on && days >= from ? Math.min(most, share + more * (days - from)) * (often[level] ?? 1) : 0]
    }),
  )
}
export function choose(level, days, on, roll) {
  let left = roll * 100
  for (const [k, n] of Object.entries(shares(level, days, on))) if ((left -= n) < 0) return k
  return kinds[0]
}
// What the simulation keeps about one of them.
export const born = (type) => ({
  type,
  baseSpeed: breeds[type].speed,
  baseHealth: breeds[type].health,
  baseDamage: BITE_DAMAGE * breeds[type].damage,
})
export const breed = (a) => breeds[a.type] || breeds.Shambler
