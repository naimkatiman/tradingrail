import test from 'node:test'
import assert from 'node:assert/strict'
import { evidenceStrip } from '../app/evidence.js'
import { compareRandom } from '../app/random-cache.js'
import { example } from '../lib/examples.js'
import { analyze } from '../lib/workspace.js'

test('a SignalProof result shows the luck, random-entry and unseen-Sharpe checks as three chips', () => {
  const data = example(), r = analyze('signals', data)
  const before = evidenceStrip(r)
  const chips = [...before.matchAll(/data-ev="(\w+)" data-tone="(\w+)"/g)].map(m => m.slice(1))
  assert.deepEqual(chips.map(c => c[0]), ['luck', 'random', 'sharpe'])
  // Random entries wait until the screen settles; the other two are immediate.
  assert.match(before, /Checking…/)
  assert.equal(chips[1][1], 'flat')
  compareRandom(r, data.market)
  const after = evidenceStrip(r)
  assert.doesNotMatch(after, /Checking…/)
  assert.match(after, /Random entries in the same market made/)
  assert.match(after, /Unseen Sharpe\.<\/b> (Too little unseen data|Unseen-part Sharpe)/)
})
