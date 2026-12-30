// Every new village gives people a moment before the first zombie reaches them.
import assert from 'node:assert/strict'
import { m, start, read, buildings } from './harness.mjs'
import { levels } from '../economy.mjs'

for (const level in levels) {
  let nearest = Infinity
  const seeds = new Set()
  for (let k = 0; k < 40; k++) {
    Date.now = () => 1767000000000 + k * 104729
    start(undefined, level)
    const { data, s } = read(),
      people = s.hp.length
    assert.equal(people, levels[level].people)
    assert.equal(m.count, levels[level].zombies)
    // They set out together, round the chapel, and a few of them are armed.
    const { x, y } = buildings[0]
    for (let i = 0; i < people; i++) assert(Math.hypot(data[i * 9] - x, data[i * 9 + 1] - y) < 30)
    assert.equal(s.crew.filter((c) => c.kit?.hand).length, levels[level].armed)
    assert(levels[level].armed >= 2)
    seeds.add(data.slice(0, 9).join())
    for (let i = 0; i < people; i++)
      for (let z = people; z * 9 < data.length; z++)
        nearest = Math.min(nearest, Math.hypot(data[i * 9] - data[z * 9], data[i * 9 + 1] - data[z * 9 + 1]))
  }
  assert(seeds.size > 30, 'villages differ')
  assert(nearest > 50, level + ' starts with a zombie ' + nearest.toFixed(1) + ' m away')
  console.log(level, 'closest zombie at the start of 40 villages:', nearest.toFixed(1), 'm')
}
process.exit(0)
