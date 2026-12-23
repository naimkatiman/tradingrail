import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readTrades } from '../lib/inputs.js'
import { isMt4Statement, mt4Positions } from '../lib/detailed-statement.js'
import { loadFiles, analyze } from '../lib/workspace.js'

const statement = readFileSync(new URL('./fixtures/mt4-statement.htm', import.meta.url), 'utf8')

test('an MT4 Detailed Statement reads closed buy and sell trades only', () => {
  assert.equal(isMt4Statement(statement), true)
  const rows = mt4Positions(statement)
  // The deposit, the cancelled buy limit and the open trade are not closed trades.
  assert.deepEqual(rows.map(r => r.position), ['90002', '90003'])
  assert.equal(rows[0].volume, '0.50')
  assert.equal(rows[0].s_l, '2040.00')
})

test('MT4 trades keep their charges and the broker clock offset', () => {
  const trades = readTrades(statement, 120)
  assert.equal(trades.length, 2)
  const [gold, euro] = trades
  assert.deepEqual([gold.id, gold.symbol, gold.dir, gold.lots, gold.hasStop], ['90002', 'XAUUSD', 1, 0.5, true])
  assert.equal(gold.open, Date.UTC(2026, 0, 5, 7, 15))
  assert.equal(gold.t, Date.UTC(2026, 0, 5, 9, 40, 12))
  assert.deepEqual(gold.charges, { commission: -3.5, swap: 0, fee: 0 })
  assert.equal(gold.net, 206.5)
  assert.deepEqual([euro.dir, euro.hasStop, euro.net], [-1, false, -218.25])
  // Minutes-only times parse too.
  assert.equal(euro.open, Date.UTC(2026, 0, 6, 12, 2))
})

test('a Checkup opens from an MT4 statement like any other trade file', () => {
  const data = loadFiles({ trades: statement }, { offset: 120 })
  const r = analyze('journal', data)
  assert.equal(r.rows.length, 2)
  assert.ok(Math.abs(r.net - (206.5 - 218.25)) < 1e-9)
})

test('MT4 statements without closed trades or in another layout fail with a way forward', () => {
  const empty = statement.replace(/<tr[^>]*><td(?: title="[^"]*")?>9000[23]<\/td>[\s\S]*?<\/tr>/g, '')
  assert.throws(() => mt4Positions(empty), /No closed buy or sell trades/)
  const odd = statement.replace('<td>Profit</td></tr>', '<td>Gewinn</td></tr>')
  assert.throws(() => mt4Positions(odd), /English/)
  // An MT5 report is not mistaken for MT4.
  assert.equal(isMt4Statement('<table><tr><td>Positions</td></tr><tr><td>Time</td><td>Position</td></tr></table>'), false)
})

test('an MT4 statement saved as Windows ANSI decodes and reads', async () => {
  const { decode } = await import('../lib/files.js')
  // "Soci\xe9t\xe9" is Société in Windows-1252 and is not valid UTF-8.
  const ansi = statement.replace('Demo Broker Ltd.', 'Soci\u00e9t\u00e9 Demo')
  const bytes = Uint8Array.from(ansi, c => c.charCodeAt(0))
  const text = decode(bytes.buffer)
  assert.match(text, /Société Demo/)
  assert.equal(readTrades(text, 120).length, 2)
  // A CSV that is not UTF-8 still asks for a clean export.
  assert.throws(() => decode(Uint8Array.from('id,profit\n1,caf\xe9', c => c.charCodeAt(0)).buffer), /UTF-8/)
})
