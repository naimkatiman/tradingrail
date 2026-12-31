import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clockCheck, clockSentence } from '../lib/clock-check.js'

const HOUR = 36e5
const start = Date.UTC(2026, 0, 1)
const bars = Array.from({ length: 2000 }, (_, i) => {
  const base = 100 + i // a steady climb, so each hour's range is its own
  return { t: start + i * HOUR, o: base, h: base + 0.8, l: base - 0.2, c: base + 0.6 }
})
const market = { symbol: 'BTCUSDT', bars }
const trades = Array.from({ length: 40 }, (_, k) => ({ id: 'T' + k, symbol: 'BTCUSDT', open: start + (10 + k * 40) * HOUR + 600e3, t: start + (15 + k * 40) * HOUR + 600e3 }))
const fills = Object.fromEntries(trades.map((t, k) => [t.id, { entry: 100 + 10 + k * 40 + 0.3, exit: 100 + 15 + k * 40 + 0.3 }]))

test('trade prices inside their candles match the clock', () => {
  const c = clockCheck(trades, fills, market)
  assert.equal(c.status, 'match')
  assert.equal(c.fits, 80)
})

test('a list exported eight hours ahead is caught and the shift named', () => {
  const shifted = trades.map(t => ({ ...t, open: t.open + 8 * HOUR, t: t.t + 8 * HOUR }))
  const c = clockCheck(shifted, fills, market)
  assert.equal(c.status, 'off')
  assert.equal(c.shiftHours, -8)
  assert.match(clockSentence(c), /move 8 hours earlier/)
})

test('prices from another market are unclear, and too few points give no answer', () => {
  const wrong = Object.fromEntries(Object.entries(fills).map(([id, f]) => [id, { entry: f.entry * 3, exit: f.exit * 3 }]))
  assert.equal(clockCheck(trades, wrong, market).status, 'unclear')
  assert.equal(clockCheck(trades.slice(0, 3), fills, market), null)
  assert.equal(clockCheck(trades, null, market), null)
})
