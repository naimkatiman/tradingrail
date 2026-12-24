import test from 'node:test'
import assert from 'node:assert/strict'
import { sharpeGate, sharpeSentence, normal, quantile, expectedMax } from '../lib/sharpe-gate.js'

// One seeded year of signals held one to three days. Each wins 1.5R with chance p, else loses 1R,
// so p = 0.4 has no edge at all.
function strategy(u, p, n = 300) {
  const t0 = Date.UTC(2026, 0, 1), day = 864e5
  return Array.from({ length: n }, () => {
    const t = t0 + Math.floor(u() * 365 * day)
    return { t, at: t + day * (1 + Math.floor(u() * 3)), net: u() < p ? 1.5 : -1 }
  })
}
function seeded(s) {
  return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
}

test('the normal distribution helpers match known values', () => {
  assert.ok(Math.abs(normal(1.96) - 0.975) < 1e-4)
  assert.ok(Math.abs(quantile(0.975) - 1.959964) < 1e-5)
  assert.ok(Math.abs(quantile(0.001) + 3.090232) < 1e-5)
  assert.equal(expectedMax(1), 0)
  assert.ok(expectedMax(20) > 1.8 && expectedMax(20) < 2)
})

test('trying 20 no-edge rules and keeping any that passes is caught once the tries are counted', () => {
  const u = seeded(3)
  let counted = 0, ignored = 0
  for (let family = 0; family < 60; family++) {
    const rules = Array.from({ length: 20 }, () => strategy(u, 0.4))
    if (rules.some(rows => sharpeGate(rows, { trials: 20 }).status === 'pass')) counted++
    if (rules.some(rows => sharpeGate(rows, { trials: 1 }).status === 'pass')) ignored++
  }
  assert.ok(counted <= 3, `with tries counted, ${counted} of 60 families let a no-edge rule through`)
  assert.ok(ignored >= 25, `ignoring tries lets ${ignored} of 60 through, the reason the count matters`)
})

test('a real edge passes the 1.5 bar most of the time, a weak one rarely', () => {
  const u = seeded(9)
  let strong = 0, weak = 0
  for (let k = 0; k < 60; k++) {
    if (sharpeGate(strategy(u, 0.5)).status === 'pass') strong++
    if (sharpeGate(strategy(u, 0.4)).status === 'pass') weak++
  }
  assert.ok(strong >= 25, 'a +0.25R edge passed ' + strong + ' of 60')
  assert.ok(weak <= 6, 'no edge passed ' + weak + ' of 60')
})

test('too little unseen data fails closed, and every outcome reads plainly', () => {
  const u = seeded(4)
  const few = sharpeGate(strategy(u, 0.5, 40))
  assert.equal(few.status, 'too-few')
  assert.match(sharpeSentence(few), /^Too little unseen data to judge: \d+ signals over \d+ days after the split\. .* so it fails\.$/)
  const lose = sharpeGate(strategy(u, 0.3))
  assert.equal(lose.status, 'below')
  assert.match(sharpeSentence(lose), /below the bar of 1\.50, so it fails\.$/)
  let win
  do win = sharpeGate(strategy(u, 0.55)); while (win.status !== 'pass')
  assert.match(sharpeSentence(win), /It clears the bar of 1\.50 and, with one version tried, a \d+% chance of beating the luck level of 0\.00\. It passes\./)
  const tried = sharpeGate(strategy(u, 0.47), { trials: 1000, minSharpe: 0.5 })
  if (tried.status === 'luck') assert.match(sharpeSentence(tried), /with 1,000 versions tried luck alone would show about/)
  assert.throws(() => sharpeGate([], { trials: 0 }), /Trials/)
  assert.throws(() => sharpeGate([], { minSharpe: -1 }), /bar/)
})

test('the same cutoff as the Lab split can be passed in', () => {
  const rows = strategy(seeded(5), 0.5)
  const at = [...rows].sort((a, b) => a.t - b.t)[200].t
  assert.equal(sharpeGate(rows, { cutoff: at }).signals, rows.filter(r => r.t >= at).length)
})
