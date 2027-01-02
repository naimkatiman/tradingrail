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

// Real prices move continuously, so a fill at a candle's open also sits in the candle before.
function walk(n, step) {
  let p = 100
  return Array.from({ length: n }, (_, i) => {
    const o = p, c = o + (Math.sin(i * 1.7) * 0.6 + 0.7)
    p = c
    return { t: start + i * step, o, h: Math.max(o, c) + 0.1, l: Math.min(o, c) - 0.1, c }
  })
}

test('fills at the next candle open name the true hour, behind or ahead of UTC', () => {
  const hourly = { symbol: 'BTCUSDT', bars: walk(3000, HOUR) }
  const at = i => ({ time: hourly.bars[i].t, price: hourly.bars[i].o })
  const list = Array.from({ length: 60 }, (_, k) => ({ id: 'F' + k, a: at(20 + k * 45), b: at(26 + k * 45) }))
  const fl = Object.fromEntries(list.map(x => [x.id, { entry: x.a.price, exit: x.b.price }]))
  for (const d of [-5, 8]) {
    const tr = list.map(x => ({ id: x.id, symbol: 'BTCUSDT', open: x.a.time + d * HOUR, t: x.b.time + d * HOUR }))
    const c = clockCheck(tr, fl, hourly)
    assert.equal(c.status, 'off')
    assert.equal(c.shiftHours, -d, `list ${d} hours off`)
  }
})

test('on 4-hour candles the shift is given as a range that holds the true hours', () => {
  const four = { symbol: 'BTCUSDT', bars: walk(1500, 4 * HOUR) }
  const list = Array.from({ length: 60 }, (_, k) => {
    const a = four.bars[10 + k * 20], b = four.bars[13 + k * 20]
    return { id: 'G' + k, open: a.t + 2 * HOUR + 8 * HOUR, t: b.t + 2 * HOUR + 8 * HOUR, symbol: 'BTCUSDT', fill: { entry: (a.h + a.l) / 2, exit: (b.h + b.l) / 2 } }
  })
  const c = clockCheck(list, Object.fromEntries(list.map(x => [x.id, x.fill])), four)
  assert.equal(c.status, 'off')
  const [lo, hi] = c.shiftRange
  assert.ok(lo <= -8 && -8 <= hi, JSON.stringify(c))
  assert.match(clockSentence(c), /between \d+ and \d+ hours earlier/)
})

test('the cost already in an export comes from prices, size and net, and is left out when units do not match', async () => {
  const { costInExport, costSentence } = await import('../lib/clock-check.js')
  const list = Array.from({ length: 20 }, (_, k) => ({ id: 'C' + k, dir: k % 4 ? 1 : -1, lots: 2, net: 0 }))
  const fl = {}
  list.forEach((t, k) => { const e = 100 + k, x = e + (k % 3 ? 1.5 : -1); fl[t.id] = { entry: e, exit: x }; t.net = t.dir * (x - e) * 2 - 0.4 })
  const c = costInExport(list, fl)
  assert.equal(c.trades, 20)
  assert.ok(Math.abs(c.cost - 8) < 1e-9)
  assert.ok(Math.abs(c.netAtDouble - (list.reduce((s, t) => s + t.net, 0) - 8)) < 1e-9)
  assert.match(costSentence(c), /about 8\.00 went to the commission, spread and slippage the backtest charged, over 20 trades \(0\.40 a trade\)/)
  // A futures list where net is in dollars at 50 a point: price times size is not net, so no guess.
  const futures = list.map(t => ({ ...t, net: (t.net + 0.4) * 50 }))
  assert.equal(costInExport(futures, fl), null)
  assert.equal(costInExport(list.slice(0, 5), fl), null)
})

test('no cost guess for an account in another currency, bad rows stay out of the total, and a free backtest is named', async () => {
  const { costInExport, costSentence } = await import('../lib/clock-check.js')
  // A USD account trading USDJPY: price moves in yen, net in dollars, mostly winners.
  const jpy = Array.from({ length: 50 }, (_, k) => ({ id: 'J' + k, dir: 1, lots: 10000, net: 0 }))
  const fj = {}
  jpy.forEach((t, k) => { const e = 150 + k * 0.01, x = e + (k % 13 ? 0.2 : -0.5); fj[t.id] = { entry: e, exit: x }; t.net = (x - e) * 10000 / x })
  assert.equal(costInExport(jpy, fj), null)
  const list = Array.from({ length: 41 }, (_, k) => ({ id: 'B' + k, dir: 1, lots: 1, net: 0 }))
  const fb = {}
  list.forEach((t, k) => { const e = 100 + k, x = e + (k % 3 ? 2 : -1); fb[t.id] = { entry: e, exit: x }; t.net = x - e - 0.1 })
  list[40].net -= 3 // a funding charge or partial exit the prices don't explain
  const c = costInExport(list, fb)
  assert.equal(c.trades, 40)
  assert.ok(Math.abs(c.cost - 4) < 1e-9)
  const free = list.slice(0, 40).map(t => ({ ...t, net: t.net + 0.1 - 0.0001 }))
  assert.match(costSentence(costInExport(free, fb)), /charged almost no costs/)
})

test('the return on the average position is left out when trades overlap or few trades have prices', async () => {
  const { costInExport } = await import('../lib/clock-check.js')
  const HOUR = 36e5
  const list = Array.from({ length: 20 }, (_, k) => ({ id: 'R' + k, dir: 1, lots: 1, open: k * 10 * HOUR, t: (k * 10 + 5) * HOUR, net: 0 }))
  const fl = {}
  list.forEach((t, k) => { const e = 100, x = 100 + (k % 4 ? 2 : -1); fl[t.id] = { entry: e, exit: x }; t.net = x - e - 0.1 })
  const alone = costInExport(list, fl)
  assert.ok(Math.abs(alone.returnOnPosition - list.reduce((s, t) => s + t.net, 0) / 100) < 1e-9)
  const overlapping = list.map(t => ({ ...t, t: t.t + 20 * HOUR }))
  assert.equal(costInExport(overlapping, fl).returnOnPosition, null)
  const extra = [...list, ...Array.from({ length: 5 }, (_, k) => ({ id: 'X' + k, dir: 1, lots: 1, open: (300 + k * 10) * HOUR, t: (305 + k * 10) * HOUR, net: 1 }))]
  assert.equal(costInExport(extra, fl).returnOnPosition, null, 'five of 25 trades have no prices')
})

test('costs are found when every trade makes a similar move, as long as they are a small share of the amount traded', async () => {
  const { costInExport } = await import('../lib/clock-check.js')
  // A steadily rising market: each move is about 1.5% of the price, so gross and the amount traded
  // rise together and the fit can't separate them.
  const list = Array.from({ length: 40 }, (_, k) => ({ id: 'S' + k, dir: 1, lots: 0.1, open: k * 10 * 36e5, t: (k * 10 + 6) * 36e5, net: 0 }))
  const fl = {}
  list.forEach((t, k) => { const e = 60000 * 1.01 ** k, x = e * 1.0155; fl[t.id] = { entry: e, exit: x }; t.net = (x - e) * 0.1 - 0.001 * 0.1 * (e + x) })
  const c = costInExport(list, fl)
  const fees = list.reduce((s, t) => s + 0.001 * 0.1 * (fl[t.id].entry + fl[t.id].exit), 0)
  assert.ok(Math.abs(c.cost - fees) < 1e-6)
  // The same moves in a USD account trading a yen pair: net is the move divided by about 150.
  const yen = list.map(t => ({ ...t, net: ((fl[t.id].exit - fl[t.id].entry) * 0.1) / 150 }))
  assert.equal(costInExport(yen, fl), null)
})

test('a tight take-profit list in another unit gets no cost guess, even when every trade wins', async () => {
  const { costInExport } = await import('../lib/clock-check.js')
  // USD account on a yen pair, 0.3% target every time, varied sizes: net is the move divided by the price.
  const list = Array.from({ length: 40 }, (_, k) => ({ id: 'Y' + k, dir: 1, lots: 10000 * (1 + (k % 5)), open: k * 10 * 36e5, t: (k * 10 + 6) * 36e5, net: 0 }))
  const fl = {}
  list.forEach((t, k) => { const e = 150 + (k % 7) * 0.4, x = e * 1.003; fl[t.id] = { entry: e, exit: x }; t.net = (x - e) * t.lots / x })
  assert.equal(costInExport(list, fl), null)
  // Futures with a point value of 0.5 and a 0.4% target: net is half the price move.
  const fut = list.map(t => { const e = 5000 + Number(t.id.slice(1)) * 3; fl['F' + t.id] = { entry: e, exit: e * 1.004 }; return { ...t, id: 'F' + t.id, lots: 1 + (Number(t.id.slice(1)) % 3), net: 0 } })
  fut.forEach(t => { t.net = (fl[t.id].exit - fl[t.id].entry) * t.lots * 0.5 })
  assert.equal(costInExport(fut, fl), null)
})
