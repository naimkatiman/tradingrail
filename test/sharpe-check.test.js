import test from 'node:test'
import assert from 'node:assert/strict'
import { checkSharpe } from '../lib/sharpe-check.js'
import { normal, expectedMax } from '../lib/sharpe-gate.js'

test('check_sharpe matches the deflated Sharpe formula by hand', () => {
  const r = checkSharpe({ sharpe: 1.8, years: 3, trials: 40 })
  const sr = 1.8 / Math.sqrt(252), n = 756, luck = expectedMax(40) / Math.sqrt(n - 1)
  const spread = Math.sqrt(1 + 0.5 * sr * sr)
  assert.equal(r.numbers.confidence_pct, Math.round(normal((sr - luck) * Math.sqrt(n - 1) / spread) * 100))
  assert.equal(r.numbers.luck_level, Math.round(luck * Math.sqrt(252) * 100) / 100)
  assert.equal(r.verdict, 'could be luck')
  assert.ok(r.numbers.returns_needed_at_this_sharpe > 756)
})

test('more versions tried or a shorter test makes luck likelier; fat tails too', () => {
  const base = checkSharpe({ sharpe: 1.5, years: 4, trials: 5 }).numbers.confidence_pct
  assert.ok(checkSharpe({ sharpe: 1.5, years: 4, trials: 200 }).numbers.confidence_pct < base)
  assert.ok(checkSharpe({ sharpe: 1.5, years: 1, trials: 5 }).numbers.confidence_pct < base)
  const monthly = { sharpe: 1.2, years: 10, periodsPerYear: 12, trials: 3 }
  assert.ok(checkSharpe({ ...monthly, skew: -1.5, kurtosis: 10 }).numbers.confidence_pct < checkSharpe(monthly).numbers.confidence_pct)
  assert.equal(checkSharpe({ sharpe: 2.5, years: 5 }).verdict, 'clears luck')
  assert.equal(checkSharpe({ sharpe: 2.5, years: 5, minSharpe: 3 }).verdict, 'below the bar')
  assert.equal(checkSharpe({ sharpe: 2, days: 500, periodsPerYear: 365 }).numbers.returns, 500)
})

test('check_sharpe explains bad input', () => {
  assert.throws(() => checkSharpe({ sharpe: 1.8 }), /days .* or years/)
  assert.throws(() => checkSharpe({ sharpe: 1.8, years: 1, days: 200 }), /not both/)
  assert.throws(() => checkSharpe({ sharpe: 1.8, years: 3, trials: 0 }), /whole number/)
  assert.throws(() => checkSharpe({ sharpe: 'high', years: 3 }), /yearly Sharpe/)
})
