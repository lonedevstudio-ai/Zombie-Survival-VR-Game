// Five save slots and the player's settings, kept by this browser. The slot
// keys and the contents of a save are unchanged from earlier versions.
import { summarise } from './advice.mjs'
import { SURVIVORS, ZOMBIES } from './layout.mjs'
import { FIRST, SITES } from './zones.mjs'

const INDEX = 'alderwick-v4-index',
  PREFS = 'alderwick-prefs'
export const keys = [1, 2, 3, 4, 5].map((n) => 'alderwick-v4-' + n)
const parse = (text) => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}
// A save must be complete before it can replace anything.
export function check(v) {
  const s = v?.s
  return !!(
    s &&
    Array.isArray(s.sites) &&
    (s.sites.length === FIRST || s.sites.length === SITES) &&
    Array.isArray(s.hp) &&
    s.hp.length > 0 &&
    s.hp.length <= SURVIVORS &&
    Array.isArray(s.jobs) &&
    ['Easy', 'Normal', 'Hard'].includes(s.level) &&
    Number.isFinite(v.tick) &&
    Array.isArray(v.agents) &&
    v.agents.length > s.hp.length &&
    v.agents.length <= s.hp.length + ZOMBIES &&
    Array.isArray(v.data) &&
    v.data.length === v.agents.length * 9 &&
    v.data.every(Number.isFinite)
  )
}
export function vault(store, trouble) {
  let failed = false
  const get = (k) => {
    try {
      return store().getItem(k)
    } catch {
      return null
    }
  }
  function put(k, text) {
    try {
      store().setItem(k, text)
      failed = false
    } catch {
      failed = true
      trouble?.()
    }
    return !failed
  }
  let index = parse(get(INDEX)) || {}
  // Older versions never wrote the index. Trust an entry only if the save it
  // describes still ends with the same time stamp.
  const stamp = (text) => Number(/"time":(\d+)\}$/.exec(text.slice(-40))?.[1]) || 0
  function summary(k) {
    const text = get(k)
    if (!text) return null
    if (index[k]?.time && index[k].time === stamp(text)) return index[k]
    const v = parse(text)
    if (!v?.s?.sites) return null
    index[k] = summarise(v)
    put(INDEX, JSON.stringify(index))
    return index[k]
  }
  return {
    get failed() {
      return failed
    },
    keys,
    summary,
    load: (k) => parse(get(k)),
    text: (k) => get(k),
    free: () => keys.find((k) => !get(k)),
    latest: () =>
      keys
        .map((k) => ({ k, v: summary(k) }))
        .filter((a) => a.v?.people)
        .sort((a, b) => b.v.time - a.v.time)[0],
    save(k, text, meta) {
      if (!put(k, text)) return false
      index = { ...index, [k]: meta }
      return put(INDEX, JSON.stringify(index))
    },
    remove(k) {
      try {
        store().removeItem(k)
        delete index[k]
        put(INDEX, JSON.stringify(index))
        return true
      } catch {
        return false
      }
    },
    // Bring in a save made on another device. It never overwrites a game.
    restore(text) {
      const v = parse(text)
      if (!check(v)) return { error: 'That file is not an Alderwick save.' }
      const k = this.free()
      if (!k) return { error: 'All five slots are full. Delete a game first.' }
      v.time = Number.isFinite(v.time) ? v.time : Date.now()
      const { time, ...rest } = v
      if (!this.save(k, JSON.stringify({ ...rest, time }), summarise(v)))
        return { error: 'There is no room left in this browser.' }
      return { k }
    },
    prefs: () => parse(get(PREFS)) || {},
    keep: (value) => put(PREFS, JSON.stringify(value)),
  }
}
