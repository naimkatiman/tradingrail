import test from 'node:test'
import assert from 'node:assert/strict'
import { tradeChecks } from '../app/trade-checks.js'
import { example } from '../lib/examples.js'
import { chartSymbol } from '../app/trade-import.js'

const chips = html => [...html.matchAll(/data-ev="(\w+)" data-tone="(\w+)"/g)].map(m => m.slice(1))

test('the Checkup shows the unseen-Sharpe, resampled-drawdown and random-trades checks', () => {
  const data = example()
  const html = tradeChecks({ data })
  assert.deepEqual(chips(html).map(c => c[0]), ['sharpe', 'stress', 'random'])
  assert.match(html, /Too little unseen data/)
  assert.doesNotMatch(html, /so it fails/) // no gate was set in the browser
  assert.match(html, /Drawdown past -710\.85 in 5%/) // same seed as the command-line audit
  assert.match(html, /random sets did as well/)
  // Cached per trade list, so a second render returns the same answer without recomputing.
  assert.equal(tradeChecks({ data }), html)
})

test('without matching candles the random chip says what to add', () => {
  const data = example()
  const none = tradeChecks({ data: { ...data, market: null } })
  assert.match(none, /Add prices to compare/)
  assert.match(none, /candles for XAUUSD beside the trades/)
  const other = tradeChecks({ data: { ...data, market: { ...data.market, symbol: 'EURUSD' } } })
  assert.match(other, /The price file is for EURUSD, and these trades are for XAUUSD/)
})

test('fewer than 30 trades cannot be resampled, and broker demos show no checks', () => {
  const data = example()
  const few = tradeChecks({ data: { ...data, trades: data.trades.slice(0, 12), market: null } })
  assert.match(few, /Needs 30 trades/)
  assert.equal(tradeChecks({ data: { ...data, broker: { currency: 'USD' } } }), '')
  assert.equal(tradeChecks({ data: { ...data, trades: [] } }), '')
})

test('TradingView chart export names its market in the file name', () => {
  assert.equal(chartSymbol('OANDA_XAUUSD, 60.csv'), 'XAUUSD')
  assert.equal(chartSymbol('BINANCE_BTCUSDT, 1D_8f3a1.csv'), 'BTCUSDT')
  assert.equal(chartSymbol('C:\\Downloads\\FX_EURUSD, 15 (1).csv'), 'EURUSD')
  assert.equal(chartSymbol('FX_IDC_EURUSD, 60.CSV'), 'EURUSD')
  assert.equal(chartSymbol('oanda_xauusd, 60.csv'), 'XAUUSD')
  assert.equal(chartSymbol('prices.csv'), null)
  assert.equal(chartSymbol('RSI_Strategy_BINANCE_BTCUSDT_2026-01-05.csv'), null)
})

test('a trade list on another clock than its candles gets a warning above the chips', async () => {
  const { tradeList } = await import('../app/trade-import.js')
  const { loadFiles } = await import('../lib/workspace.js')
  // Hourly candles whose price is the hour number, so each fill names the candle it belongs to.
  const t0 = Date.UTC(2025, 10, 3), bars = ['time,open,high,low,close']
  for (let i = 0; i < 400; i++) { const p = 1000 + i; bars.push(`${new Date(t0 + i * 36e5).toISOString()},${p},${p + 0.4},${p - 0.4},${p}`) }
  const stamp = ms => new Date(ms).toISOString().slice(0, 16).replace('T', ' ')
  const list = shift => {
    const rows = ['Trade #,Type,Date/Time,Signal,Price USD,Position size (qty),Net P&L USD']
    for (let n = 1; n <= 30; n++) {
      const a = 10 * n, b = a + 3
      rows.push(`${n},Entry long,${stamp(t0 + (a + shift) * 36e5 + 6e5)},L,${1000 + a},1,${b - a}`, `${n},Exit long,${stamp(t0 + (b + shift) * 36e5 + 6e5)},X,${1000 + b},1,${b - a}`)
    }
    return rows.join('\n')
  }
  const run = shift => {
    const converted = tradeList(list(shift), 'XAUUSD', 'list.csv')
    const data = loadFiles({ trades: converted.csv, prices: bars.join('\n') }, { symbol: 'XAUUSD' })
    data.fills = converted.fills
    return tradeChecks({ data })
  }
  const same = run(0)
  assert.doesNotMatch(same, /ev-warn/)
  assert.match(same, /<b>Clock\.<\/b> 100% of 60 trade prices sit inside their candles/)
  assert.match(same, /the market itself moved \+/)
  const off = run(8)
  assert.match(off, /class="ev-warn"/)
  assert.match(off, /if the trade times move \d+ hours earlier/)
})

test('the command line can read the market from a price file name too', async () => {
  const lib = await import('../lib/trade-lists.js')
  assert.equal(lib.chartSymbol('OANDA_XAUUSD, 60.csv'), 'XAUUSD')
  assert.equal(lib.chartSymbol, chartSymbol)
})
