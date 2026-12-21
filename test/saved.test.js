import test from 'node:test'
import assert from 'node:assert/strict'
import { template } from '../lib/examples.js'
import { loadFiles } from '../lib/workspace.js'
import { snapshot, restore, viewFor, SAVED_VERSION } from '../lib/saved.js'

test('a remembered workspace reopens to the same data and view', () => {
  const files = { trades: template('trades') }
  const record = snapshot(files, { offset: 480, interval: 0, symbol: '' }, 'all', 1766300000000)
  assert.equal(record.version, SAVED_VERSION)
  assert.equal(record.savedAt, 1766300000000)
  // Survives a structured-clone round trip, as IndexedDB stores it.
  const back = restore(structuredClone(record))
  assert.deepEqual(back.data, loadFiles(files, { offset: 480 }))
  assert.equal(back.view, 'journal')
  assert.equal(back.savedAt, 1766300000000)
})

test('the clock offset travels with the files', () => {
  const files = { trades: template('trades') }
  const record = snapshot(files, { offset: 480 })
  assert.equal(record.options.offset, 480)
  assert.deepEqual(restore(record).data, loadFiles(files, { offset: 480 }))
})

test('only file texts are kept, never parsed rows', () => {
  const record = snapshot({ trades: template('trades'), junk: 'x', prices: 42 }, {}, 'journal')
  assert.deepEqual(Object.keys(record.files), ['trades'])
  assert.equal(record.route, 'journal')
  assert.equal(snapshot({ trades: template('trades') }, {}, 'nonsense').route, 'all')
  assert.throws(() => snapshot({}, {}), /Nothing/)
})

test('unknown or broken records are ignored or rejected, never half loaded', () => {
  assert.equal(restore(null), null)
  assert.equal(restore({ version: 99, files: { trades: template('trades') } }), null)
  assert.equal(restore({ version: SAVED_VERSION, files: {} }), null)
  assert.equal(restore({ version: SAVED_VERSION, files: { trades: 7 } }), null)
  assert.throws(() => restore({ version: SAVED_VERSION, files: { trades: 'id,symbol\n1,XAUUSD' } }))
})

test('the first view matches a fresh import', () => {
  const prices = loadFiles({ prices: template('prices') })
  assert.equal(viewFor('all', prices), 'lab')
  assert.equal(viewFor('all', loadFiles({ prices: template('prices'), signals: template('signals') })), 'signals')
  assert.equal(viewFor('risk', prices), 'risk')
})
