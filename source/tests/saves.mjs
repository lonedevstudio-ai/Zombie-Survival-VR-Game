// Five slots, old saves, copies from other devices, and browsers that refuse.
import assert from 'node:assert/strict'
import { m, start, msg, read } from './harness.mjs'
import { vault, check, keys } from '../saves.mjs'
import { squeeze } from '../pack.mjs'

const box = () => {
  const data = new Map()
  return {
    data,
    full: false,
    getItem: (k) => data.get(k) ?? null,
    setItem(k, v) {
      if (this.full) throw new DOMException('Full', 'QuotaExceededError')
      data.set(k, String(v))
    },
    removeItem: (k) => data.delete(k),
  }
}
start()
msg({ save: true })
const text = m.save,
  meta = m.meta
const store = box()
let trouble = 0
const saves = vault(
  () => store,
  () => trouble++,
)
assert.equal(saves.latest(), undefined)
assert.equal(saves.free(), keys[0])
assert(saves.save(keys[0], text, meta))
assert.deepEqual(saves.summary(keys[0]), meta)
assert.equal(saves.latest().k, keys[0])
assert.equal(saves.free(), keys[1])
// The village comes back exactly as it was.
start(saves.load(keys[0]))
const again = read()
delete again.time
const first = JSON.parse(text)
delete first.time
assert.deepEqual(again, first)

// A save written by an earlier version has no summary. One is made from it.
const old = JSON.parse(text)
old.time = 1700000000000
store.setItem(keys[2], JSON.stringify(old))
const later = vault(() => store)
assert.equal(later.summary(keys[2]).time, old.time)
assert.equal(later.summary(keys[2]).people, 5)
// If a game was replaced by another tab, its old summary is not believed.
store.setItem(keys[0], JSON.stringify({ ...JSON.parse(text), time: 1800000000000 }))
assert.equal(vault(() => store).summary(keys[0]).time, 1800000000000)

// Copies from another device never overwrite a game, and are checked first.
const put = (t) => saves.restore(t)
assert.equal(put(text).k, keys[1])
assert.match(put('nonsense').error, /not an Alderwick save/)
assert.match(put('{"s":{}}').error, /not an Alderwick save/)
assert.match(put(JSON.stringify({ ...first, agents: [] })).error, /not an Alderwick save/)
assert.equal(put(text).k, keys[3])
assert.equal(put(text).k, keys[4])
assert.match(put(text).error, /full/)
assert.equal(saves.free(), undefined)
assert(check(saves.load(keys[4])))
assert(saves.remove(keys[4]))
assert.equal(saves.summary(keys[4]), null)
assert.equal(saves.free(), keys[4])

// A damaged one is known for what it is, and can still be deleted.
store.setItem(keys[4], 'z1:5:AAAA')
assert(saves.damaged(keys[4]) && !saves.damaged(keys[0]))
assert.equal(saves.load(keys[4]), null)
assert.equal(saves.text(keys[4]), null)
assert.notEqual(saves.free(), keys[4])
assert(saves.remove(keys[4]) && !saves.damaged(keys[4]))
// Packed or not, it is the same game.
{
  const packed = await squeeze(text, meta.time)
  assert(saves.save(keys[4], packed, meta))
  assert.deepEqual(saves.summary(keys[4]), meta)
  assert.equal(saves.text(keys[4]), text)
  assert.deepEqual(saves.load(keys[4]), JSON.parse(text))
  assert.deepEqual(vault(() => store).summary(keys[4]), meta)
  saves.remove(keys[4])
}

// A full or forbidden store is reported, and the last good save survives.
store.full = true
const before = store.getItem(keys[0])
assert(!saves.save(keys[0], text, meta))
assert(saves.failed && trouble === 1)
assert.equal(store.getItem(keys[0]), before)
store.full = false
assert(saves.save(keys[0], text, meta))
assert(!saves.failed)
const shut = vault(() => {
  throw new DOMException('Denied', 'SecurityError')
})
assert.equal(shut.summary(keys[0]), null)
assert.deepEqual(shut.prefs(), {})
assert(!shut.keep({ speed: 2 }))
store.setItem('alderwick-prefs', '{broken')
assert.deepEqual(saves.prefs(), {})
assert(saves.keep({ speed: 2 }))
assert.equal(saves.prefs().speed, 2)
// One copy is kept from each dawn, to go back to when everybody is lost.
{
  const shelf = new Map()
  let room = 1e9
  const store = {
      getItem: (k) => shelf.get(k) ?? null,
      removeItem: (k) => shelf.delete(k),
      setItem(k, text) {
        const size = [...shelf].reduce((n, [q, v]) => n + (q === k ? 0 : v.length), text.length)
        if (size > room) throw Error('full')
        shelf.set(k, text)
      },
    },
    v = vault(() => store),
    [one, two] = v.keys,
    text = (n) => JSON.stringify({ s: { n }, time: n })
  assert.equal(v.dawn(one), null)
  v.keepDawn(one, 1, text(1), { people: 8, when: 'Day 2, 06:01' })
  v.keepDawn(one, 1, text(2), { people: 8 })
  assert.equal(v.atDawn().s.n, 1, 'only the first of the day')
  v.keepDawn(one, 2, text(3), { people: 5 })
  assert.equal(v.atDawn().s.n, 3)
  v.keepDawn(one, 3, text(4), { people: 2 })
  assert.equal(v.atDawn().s.n, 3, 'not once most of them are gone')
  v.keepDawn(one, 5, text(5), { people: 2 })
  assert.equal(v.atDawn().s.n, 5, 'unless the old one is out of date')
  assert.equal(v.dawn(two), null, 'it belongs to one game')
  assert.equal(v.dawn(one).day, 5)
  // The game itself comes first when there is no room for both.
  room = [...shelf.values()].join('').length + 60
  assert(v.save(one, text(6) + ' '.repeat(40), { time: 6 }))
  assert(!v.failed && v.dawn(one) === null)
  room = 1e9
  v.keepDawn(one, 6, text(7), { people: 3 })
  v.remove(one)
  assert.equal(v.dawn(one), null, 'and goes when the game is deleted')
}
console.log('Slots, old saves, copies, damaged files and full browsers pass')
process.exit(0)
