import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lowest, highest } from '../lib/extent.js'

test('lowest and highest answer as Math.min and Math.max do', () => {
  for (const list of [[3, -1, 2], [5], [], [1, NaN, 2], [-Infinity, 4]]) {
    assert.equal(Object.is(lowest(list), Math.min(...list)), true, `lowest ${list}`)
    assert.equal(Object.is(highest(list), Math.max(...list)), true, `highest ${list}`)
  }
})

test('a list too long to spread into Math.min still has a lowest and highest', () => {
  const list = Array.from({ length: 300000 }, (_, i) => Math.sin(i))
  assert.throws(() => Math.min(...list), RangeError)
  assert.ok(lowest(list) < -0.999999)
  assert.ok(highest(list) > 0.999999)
})
