// What the village has learned from its fights. One memory, shared by everyone
// and kept in the save, sets how likely armed people are to stand and fight.
//   alone     the chance for one armed person with nobody beside them
//   together  the chance for two or more, side by side
// Nobody is ever braver alone than together.
import { names } from './economy.mjs'

// With nowhere left to run, how often everyone there turns and fights.
export const LAST_STAND = 0.6
// Two people this many metres apart are side by side when one of them falls,
// and have fallen together if the other follows within this many ticks.
export const BESIDE = 12,
  SOON = 900
// What one zombie beaten in the open is worth, and the least hope ever left.
export const WIN = 0.0125,
  FLOOR = 0.1
const tidy = (n) => Math.round(n * 10000) / 10000
export const fresh = () => ({ alone: 1, together: 1, fell: [] })

// Somebody armed has been killed. `beside` lists the armed people who were with
// them. Returns what the others take from it, if they learned anything.
export function mourn(mind, tick, i, beside) {
  mind.fell = mind.fell.filter((f) => f.t > tick - SOON)
  const friends = mind.fell.filter((f) => f.beside.includes(i)),
    // However many go down in one fight, it is one lesson.
    known = friends.some((f) => f.learned),
    now = { t: tick, who: i, beside, learned: known }
  mind.fell.push(now)
  if (known) return
  if (friends.length) {
    for (const f of [...friends, now]) f.learned = true
    mind.together = tidy(Math.max(FLOOR, mind.together / 2))
    mind.alone = 0
    mind.lost = [friends.at(-1).who, i]
    return names[mind.lost[0]] + ' and ' + names[i] + ' fell side by side. It has shaken everyone'
  }
  // Someone is still standing beside them, so it is not over yet.
  if (beside.length) return
  const news = mind.alone > 0
  mind.alone = 0
  if (mind.together === 1) mind.lost = [i]
  return news ? names[i] + ' fell with nobody to help. Armed people will wait for company now' : undefined
}
// A zombie beaten by someone who stood their ground. Trust in each other comes
// back first, and only then the nerve to stand alone.
export function win(mind, weight = 1) {
  const what = mind.together < 1 ? 'together' : 'alone'
  if (mind[what] >= 1) return
  mind[what] = tidy(Math.min(1, mind[what] + WIN * weight))
  if (mind[what] < 1) return
  if (what === 'alone') delete mind.lost
  return what === 'alone'
    ? 'Armed people are ready to fight alone again'
    : 'Armed people trust each other to stand again'
}

const often = (n) => 'about ' + Math.round(n * 10) + ' times in 10'
// The same thing in words, for the menus.
export function outlook(mind = fresh()) {
  const { alone, together, lost = [] } = mind,
    who = lost.map((i) => names[i]).join(' and '),
    since = who && 'Since ' + who + ' fell' + (lost.length > 1 ? ' side by side' : ' alone') + ', '
  return {
    title: together < 1 ? 'Shaken' : alone < 1 ? 'Careful' : 'Confident',
    tone: together < 1 ? 'bad' : alone < 1 ? 'warn' : 'good',
    alone:
      alone >= 1
        ? 'One armed person will stand and fight'
        : alone > 0
          ? 'They stand and fight ' + often(alone)
          : (lost.length === 1 ? since + 'they' : 'They') + ' run to someone else who is armed',
    together:
      together >= 1
        ? 'Two or more will stand and fight'
        : (since ? since + 'they stand ' : 'They stand ') +
          (together === 0.5 ? 'only half the time' : often(together)),
  }
}
