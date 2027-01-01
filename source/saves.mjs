// Five save slots and the player's settings, kept by this browser. The slot
// keys and the contents of a save are unchanged from earlier versions.
import { summarise } from './advice.mjs'
import { SURVIVORS, ZOMBIES } from './layout.mjs'
import { FIRST, SITES } from './zones.mjs'
import { expand, MARK } from './pack.mjs'

const INDEX = 'alderwick-v4-index',
  PREFS = 'alderwick-prefs',
  // One copy of the game being played, from the last dawn, and a line about it.
  DAWN = 'alderwick-dawn',
  OF = 'alderwick-dawn-of'
export const keys = [1, 2, 3, 4, 5].map((n) => 'alderwick-v4-' + n)
const parse = (text) => {
  try {
    return JSON.parse(expand(text))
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
      // That copy gives up its place to the game itself.
      if (forget()) return put(k, text)
      failed = true
      trouble?.()
    }
    return !failed
  }
  function forget() {
    if (get(DAWN) === null) return false
    try {
      store().removeItem(DAWN)
      store().removeItem(OF)
    } catch {
      return false
    }
    return get(DAWN) === null
  }
  const dawn = (k) => {
    const v = parse(get(OF))
    return v?.k === k && get(DAWN) !== null ? v : null
  }
  let index = parse(get(INDEX)) || {}
  // Older versions never wrote the index. Trust an entry only if the save it
  // describes still ends with the same time stamp.
  const stamp = (text) =>
    text.startsWith(MARK)
      ? parseInt(text.slice(MARK.length, MARK.length + 16))
      : Number(/"time":(\d+)\}$/.exec(text.slice(-40))?.[1]) || 0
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
    // Something is there, and it cannot be opened any more.
    damaged: (k) => !!get(k) && !summary(k),
    load: (k) => parse(get(k)),
    // As plain text, which any version can open.
    text(k) {
      try {
        return expand(get(k))
      } catch {
        return null
      }
    },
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
        if (dawn(k)) forget()
        put(INDEX, JSON.stringify(index))
        return true
      } catch {
        return false
      }
    },
    // Something to go back to when everybody has been lost. A new copy is made each
    // dawn, but not once half of them are gone, unless it is getting old.
    dawn,
    atDawn: () => parse(get(DAWN)),
    keepDawn(k, day, text, meta) {
      const old = dawn(k)
      if (old && !(day > old.day && (meta.people * 2 >= old.people || day > old.day + 2))) return
      try {
        store().setItem(DAWN, text)
        store().setItem(OF, JSON.stringify({ ...meta, k, day }))
      } catch {
        forget()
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
