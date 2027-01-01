// Packed saves: smaller, the same again afterwards, and never quietly damaged.
import assert from 'node:assert/strict'
import { gzipSync } from 'node:zlib'
import { squeeze, expand, MARK } from '../pack.mjs'
import { randomSeed } from '../layout.mjs'

const rand = randomSeed(77),
  some = (n, of) => Array.from({ length: n }, () => of[Math.floor(rand() * of.length)]).join('')
const texts = [
  '',
  'a',
  '{}',
  'x'.repeat(70000),
  some(3000, 'ab'),
  some(200000, '0123456789.,"{}[]:abcdefghijklmnop'),
  // Names and notes can be in any language.
  some(5000, ['é', 'ß', '東', '🧟', 'a', '\u0000', '\n', '"']),
  JSON.stringify(Array.from({ length: 4000 }, (_, i) => ({ id: i, x: rand() * 300, y: rand() * 200 }))),
]
for (const t of texts) {
  const packed = await squeeze(t, 1234567890123)
  assert(packed.startsWith(MARK + '1234567890123:'))
  assert.equal(expand(packed), t)
  // However hard it was packed, and even if it was only wrapped up.
  for (const level of [0, 1, 6, 9])
    assert.equal(expand(MARK + '1:' + gzipSync(t, { level }).toString('base64')), t)
}
assert.equal(expand('{"s":1}'), '{"s":1}', 'an old save is left as it is')
assert.equal(expand(null), null)
// One wrong letter anywhere, or the end cut off, is noticed.
const good = await squeeze(texts[7], 5)
for (let i = 0; i < 300; i++) {
  const at = 5 + Math.floor(rand() * (good.length - 8)),
    other = good[at] === 'A' ? 'B' : 'A'
  assert.throws(() => expand(good.slice(0, at) + other + good.slice(at + 1)))
}
for (const n of [1, 4, 100, 5000, good.length - 12]) assert.throws(() => expand(good.slice(0, -n)))
console.log('Packed and opened again, in any language and at any strength. Damage is always noticed')
