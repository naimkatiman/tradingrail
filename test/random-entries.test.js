import test from 'node:test'
import assert from 'node:assert/strict'
import { verifySignals } from '../lib/proof.js'
import { edgeTest, asBets } from '../lib/edge.js'
import { randomEntries, randomSentence } from '../lib/random-entries.js'

// A small seeded world: hourly gold candles that drift by `annual` a year, and signals that
// either buy at random or, with probability `peek`, take the side of the next two days.
function world(seed, annual, { side = 'buy', peek = 0, n = 126 } = {}) {
  let s = seed
  const u = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
  const g = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u())
  const step = 36e5, dt = 1 / (252 * 24), vol = 0.18, mu = Math.log(1 + annual) - vol * vol / 2, t0 = Date.UTC(2026, 0, 1)
  const bars = []
  let x = Math.log(2000)
  for (let i = 0; i < 126 * 24; i++) {
    const o = Math.exp(x); let hi = o, lo = o
    for (let k = 0; k < 4; k++) { x += mu * dt / 4 + vol * Math.sqrt(dt / 4) * g(); hi = Math.max(hi, Math.exp(x)); lo = Math.min(lo, Math.exp(x)) }
    bars.push({ t: t0 + i * step, o, h: hi, l: lo, c: Math.exp(x) })
  }
  const market = { bars, step, symbol: 'XAUUSD' }
  const signals = Array.from({ length: n }, (_, k) => {
    const i = 24 + Math.floor(u() * (bars.length - 24 * 12))
    let dir = side === 'buy' ? 1 : u() < 0.5 ? 1 : -1
    if (peek && u() < peek) dir = bars[i + 48].c > bars[i].o ? 1 : -1
    const e = bars[i].o
    return { id: 'S' + k, t: bars[i].t, symbol: 'XAUUSD', dir, kind: 'market', entry: e,
      stop: e * (1 - dir * 0.02), target: e * (1 + dir * 0.03), until: bars[i].t + 10 * 864e5, edited: false }
  }).sort((a, b) => a.t - b.t)
  const costs = { minutes: 43200 }
  return { market, costs, rows: verifySignals(signals, market, costs) }
}

test('random buys in a market up 60% a year pass the luck test but not the random-entry test', () => {
  let luck = 0, beat = 0, yours = 0, random = 0
  for (let seed = 1; seed <= 20; seed++) {
    const { market, costs, rows } = world(seed, 0.6)
    if (edgeTest(asBets(rows)).status === 'proven') luck++
    const e = randomEntries(rows, market, costs, { rounds: 200 })
    if (e.status === 'beats') beat++
    yours += e.yours / 20; random += e.random / 20
  }
  // On average the random set rode the same rise as the random buys.
  assert.ok(random > 0.2 && Math.abs(random - yours) < 0.05, `${random} vs ${yours}`)
  assert.ok(luck >= 2, 'the gap this test closes: random buys pass the luck test ' + luck + ' of 20')
  assert.ok(beat <= 2, 'random buys beat random entries ' + beat + ' of 20')
})

test('signals that really see ahead beat random entries', () => {
  let beat = 0
  for (let seed = 101; seed <= 110; seed++) {
    const { market, costs, rows } = world(seed, 0, { side: 'both', peek: 0.6 })
    if (randomEntries(rows, market, costs, { rounds: 200 }).status === 'beats') beat++
  }
  assert.ok(beat >= 7, 'a planted edge passed ' + beat + ' of 10')
})

test('the same files give the same answer, with a plain sentence', () => {
  let seed = 1, w
  do w = world(seed++, 0.6); while (!(w.rows.filter(r => Number.isFinite(r.net)).reduce((s, r) => s + r.net, 0) > 0))
  const { market, costs, rows } = w
  const a = randomEntries(rows, market, costs, { rounds: 200 }), b = randomEntries(rows, market, costs, { rounds: 200 })
  assert.deepEqual(a, b)
  assert.equal(a.rounds, 200)
  assert.match(randomSentence(a), /^Random entries in the same market made \+\d\.\d\dR a signal on average; these made \+\d\.\d\dR\. (\d+%|Fewer than 1%) of 200 random sets did as well/)
  assert.equal(randomSentence(randomEntries(rows.slice(0, 1), market, costs)), 'Too few scored signals to compare with random entries.')
})
