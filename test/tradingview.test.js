import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readTrades } from '../lib/inputs.js'
import { loadFiles, analyze } from '../lib/workspace.js'

const older = readFileSync(new URL('./fixtures/tradingview-list-of-trades.csv', import.meta.url), 'utf8')
// The newer export renames the size and profit columns and puts entries first.
const newer = `Trade #,Type,Date/Time,Signal,Price USD,Position size (qty),Position size (value),Net P&L USD,Net P&L %,Cumulative P&L USD
1,Entry long,2026-01-05 09:30,Breakout,2045.00,2,4090,12.40,0.30,12.40
1,Exit long,2026-01-05 14:00,Close,2051.20,2,4102.4,12.40,0.30,12.40
2,Entry short,2026-01-06 10:00,Fade,2052.00,1,2052,-8.10,-0.39,4.30
2,Exit short,2026-01-06 11:15,Stop,2060.10,1,2060.1,-8.10,-0.39,4.30`

test('a TradingView List of trades export reads as closed trades in either column layout', () => {
  for (const text of [older, newer]) {
    const trades = readTrades(text, 0)
    // Trade 3 is still open at the end of the test, so it is left out.
    assert.deepEqual(trades.map(t => [t.id, t.symbol, t.dir, t.lots, t.net]), [['TV1', 'STRATEGY', 1, 2, 12.4], ['TV2', 'STRATEGY', -1, 1, -8.1]])
    assert.equal(trades[0].open, Date.UTC(2026, 0, 5, 9, 30))
    assert.equal(trades[0].t, Date.UTC(2026, 0, 5, 14, 0))
  }
})

test('the chart clock and the symbol setting apply, and Checkup opens on it', () => {
  const data = loadFiles({ trades: older }, { offset: 480, symbol: 'XAUUSD' })
  assert.equal(data.trades[0].symbol, 'XAUUSD')
  assert.equal(data.trades[0].open, Date.UTC(2026, 0, 5, 1, 30))
  const r = analyze('journal', data)
  assert.equal(r.rows.length, 2)
  assert.ok(Math.abs(r.net - 4.3) < 1e-9)
})

test('an export without its profit column asks for a fresh one', () => {
  const broken = older.split('\n').map(l => l.split(',').filter((_, i) => i !== 6).join(',')).join('\n')
  assert.throws(() => readTrades(broken), /size or profit column/)
})
