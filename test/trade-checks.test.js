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
