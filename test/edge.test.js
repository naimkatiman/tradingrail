import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { asBets, edgeTest, edgeSentence, judge, pile } from '../lib/edge.js'
import { example } from '../lib/examples.js'
import { verifySignals } from '../lib/proof.js'
import { report, checkReport } from '../lib/reports.js'
import { callMcpTool } from '../mcp.js'

const apart = results => results.map((net, i) => ({ net, from: 2 * i, to: 2 * i + 1 }))
const repeat = (pattern, times) => Array.from({ length: times }, () => pattern).flat()
const runCli = (...args) => spawnSync(process.execPath, ['bin/tradingrail.js', ...args], { encoding: 'utf8' })

test('thirty wins in a row with no loss is not proof', () => {
  const perfect = edgeTest(apart(Array(30).fill(0.05)))
  assert.equal(perfect.status, 'unproven')
  assert.ok(perfect.luck > 0.05)
  assert.match(edgeSentence(perfect), /^Could be luck: 30 signals are not enough to tell/)
})

test('a strong steady edge is proven and a losing record never is', () => {
  const good = edgeTest(apart(repeat([2, -1, 1.5, -1, 2], 30)))
  assert.equal(good.status, 'proven')
  assert.ok(good.luck <= 0.05)
  assert.equal(edgeTest(apart(repeat([1, -1.1], 200))).status, 'losing')
  assert.equal(edgeTest([]).status, 'none')
  assert.equal(edgeTest([{ net: null }]).status, 'none')
})

test('trying more versions needs more evidence', () => {
  const rows = apart(repeat([2, -1, 1, -1], 80))
  const one = edgeTest(rows), many = edgeTest(rows, { trials: 100000 })
  assert.equal(one.status, 'proven')
  assert.equal(many.status, 'unproven')
  assert.ok(many.more > 0)
  assert.throws(() => edgeTest(rows, { trials: 0 }), /whole number/)
  assert.throws(() => edgeTest(rows, { trials: 1.5 }), /whole number/)
})

test('signals published together share one stake, in any order', () => {
  const copies = [1, 1, 1].map(net => ({ net, from: 0, to: 5 }))
  assert.ok(Math.abs(pile(copies) - pile([copies[0]])) < 1e-12, 'copying a row adds no evidence')
  const split = [{ net: 0.25, from: 0, to: 1 }, { net: -1, from: 0, to: 9 }, { net: 1, from: 4, to: 6 }]
  assert.ok(Math.abs(pile(split) - pile([split[1], split[2], split[0]])) < 1e-12)
})

test('a stake stays locked until its signal closes', () => {
  // Two +1R wins. One after the other, the second bets with the first one's profit; together it cannot.
  const inTurn = pile([{ net: 1, from: 0, to: 5 }, { net: 1, from: 5, to: 9 }])
  const together = pile([{ net: 1, from: 0, to: 6 }, { net: 1, from: 5, to: 9 }])
  assert.ok(inTurn > together && together > 1)
})

test('a trade with no known result counts as a loss, and one never entered does not', () => {
  const rows = apart(repeat([1, -1, 1], 20))
  const open = edgeTest([...rows, { net: null, unknown: true, from: 1000, to: null }])
  const unfilled = edgeTest([...rows, { net: null, from: 1000, to: 1001 }])
  assert.ok(open.pile < edgeTest(rows).pile)
  assert.equal(open.unknown, 1)
  assert.match(edgeSentence({ ...open, status: 'proven' }), /over 60 signals, with 1 edited or unfinished counted as losses/)
  assert.ok(Math.abs(unfilled.pile - edgeTest(rows).pile) < 1e-9)
})

test('evidence is a fair game: with no edge the average pile stays at 1', () => {
  // Every sequence of 8 coin flips, equally likely, so this is exact rather than sampled.
  let total = 0
  for (let bits = 0; bits < 256; bits++) total += pile(apart(Array.from({ length: 8 }, (_, i) => bits >> i & 1 ? 1 : -1)))
  assert.ok(Math.abs(total / 256 - 1) < 1e-12)
})

test('it stays fair when losers are held longer than winners, at every look', () => {
  // 80% win +0.25R and close at once; 20% lose 1R and stay open across the next four signals.
  // The average of all 2^10 outcomes, weighted by their chance, may never exceed 1.
  const N = 10
  for (const looks of [N, 6, 3]) {
    let total = 0, shown = 0
    for (let bits = 0; bits < 2 ** N; bits++) {
      let chance = 1
      const now = 2 * looks
      const rows = Array.from({ length: looks }, (_, i) => {
        const win = bits >> i & 1, from = 2 * i, to = from + (win ? 1 : 9)
        return to <= now ? { net: win ? 0.25 : -1, from, to } : { net: null, unknown: true, from, to: null }
      })
      for (let i = 0; i < N; i++) chance *= bits >> i & 1 ? 0.8 : 0.2
      total += chance * pile(rows)
      shown += chance
    }
    assert.ok(Math.abs(shown - 1) < 1e-12)
    assert.ok(total <= 1 + 1e-12, `looking after ${looks} signals gives ${total}`)
  }
})

test('a bet is measured by what the trade really risked at its fill', () => {
  // Filled 4R from its stop, a coin flip wins or loses 4R. Counted per planned R it would look wild.
  const late = apart(repeat([4, -4], 20)).map(r => ({ ...r, unit: 4 })), even = apart(repeat([1, -1], 20))
  assert.ok(Math.abs(edgeTest(late).pile - edgeTest(even).pile) < 1e-9)
  const open = { net: null, unknown: true, unit: 4, from: 1000, to: null }
  assert.ok(Math.abs(edgeTest([...late, open]).pile - edgeTest([...even, { ...open, unit: 1 }]).pile) < 1e-9)
  assert.equal(edgeTest(late).avg, 0, 'the average stays in planned R')
})

test('a loss worse than assumed makes every bet small enough to survive it', () => {
  const before = repeat([2, -1, 1.5], 30), e = edgeTest(apart([...before, -10]))
  assert.equal(e.maxLoss, 10)
  assert.ok(e.pile < edgeTest(apart(before)).pile / 100)
  assert.deepEqual(judge(e, { trials: 7 }), edgeTest(apart([...before, -10]), { trials: 7 }), 'the verdict can be rebuilt')
})

test('no choice of edits, made after seeing the results, can raise the evidence', () => {
  let seed = 7
  const rnd = () => (seed = seed * 48271 % 2147483647) / 2147483647
  for (let run = 0; run < 300; run++) {
    const rows = Array.from({ length: 7 }, () => {
      const from = Math.floor(rnd() * 8), to = from + Math.floor(rnd() * 6)
      return { net: rnd() < 0.5 ? -1 : 2 * rnd() - 0.8, from, to, latest: to + Math.floor(rnd() * 6) }
    })
    const honest = pile(rows)
    for (let set = 1; set < 2 ** 7; set++) {
      const changed = rows.map((r, i) => set >> i & 1 ? { net: null, edited: true, from: r.from, to: r.latest } : r)
      assert.ok(pile(changed) <= honest * (1 + 1e-12))
    }
  }
})

test('a loss that swamps everything leaves no evidence', () => {
  assert.ok(pile(apart([-1e9])) < 1)
  assert.equal(edgeTest(apart([-1e9, 2e9])).luck, 1)
})

test('a very long winning record does not overflow', () => {
  const e = edgeTest(apart(Array(5000).fill(10)))
  assert.deepEqual([e.status, Number.isFinite(e.pile), e.luck < 1e-100], ['proven', true, true])
})

test('--require-edge fails an unproven result and passes a proven one', () => {
  assert.equal(runCli('audit', '--demo', 'XAUUSD', '--quiet', '--require-edge').status, 0)
  const lab = runCli('audit', '--demo', 'XAUUSD', '--view', 'lab', '--rule', 'breakout', '--format', 'text', '--require-edge')
  assert.equal(lab.status, 3)
  assert.match(lab.stdout, /Verdict\s+FAIL/)
  assert.match(lab.stdout, /Could be luck: 472 signals, .* are not enough to tell/)
  assert.match(lab.stdout, /✗ Luck test: failed \(see above\)/)
  assert.match(lab.stderr, /TradingRail check failed \(1 of the gates you set\)/)
  const plain = runCli('audit', '--demo', 'XAUUSD', '--view', 'lab', '--rule', 'breakout', '--format', 'markdown')
  assert.equal(plain.status, 0, 'without the flag an unproven result warns but does not fail')
  assert.match(plain.stdout, /UNPROVEN/)
  assert.equal(runCli('audit', '--demo', 'XAUUSD', '--quiet', '--require-edge', '--trials', '1000').status, 3)
  assert.equal(runCli('audit', '--demo', 'XAUUSD', '--quiet', '--trials', '0').status, 1)
  const journal = runCli('audit', '--demo', 'XAUUSD', '--view', 'journal', '--quiet', '--require-edge')
  assert.equal(journal.status, 1, 'a gate that cannot apply is a usage error, not a failed strategy')
  assert.match(journal.stderr, /--require-edge needs signals with stops and prices/)
})

test('MCP reports the luck test and can gate on it', async () => {
  const ok = await callMcpTool('audit_signals', { demo: 'XAUUSD', requireEdge: true })
  assert.equal(ok.evidence.status, 'proven')
  assert.equal(ok.gatePassed, true)
  const many = await callMcpTool('audit_signals', { demo: 'XAUUSD', requireEdge: true, trials: 1000 })
  assert.equal(many.gatePassed, false)
  assert.match(many.gateReasons[0], /Could be luck/)
  assert.equal((await callMcpTool('stress_test_strategy', { demo: 'XAUUSD', rule: 'breakout' })).evidence.status, 'unproven')
})

test('reports saved before the luck test still verify, and an edited one does not', async () => {
  const doc = await report('signals', example('XAUUSD'))
  assert.equal(doc.sha256, '03650372eb22518dc9ef838168fe5c1265f0d9a081441602277093705ba52ea7', 'digest unchanged from 1.5.0')
  const { evidence, ...old } = doc
  assert.equal((await checkReport(JSON.stringify(old), doc)).ok, true)
  assert.equal((await checkReport(JSON.stringify(doc), doc)).ok, true)
  const forged = await checkReport(JSON.stringify({ ...doc, evidence: { ...evidence, luck: 0 } }), doc)
  assert.equal(forged.ok, false)
  assert.match(forged.reason, /luck test/)
})

const bar = (t, o, h, l, c) => ({ t, o, h, l, c })
const free = { spread: 0, slip: 0, fee: 0, minutes: 2 }

test('a late fill stakes its real distance to the stop, and an edited signal counts as a loss', () => {
  const market = { symbol: 'X', step: 60000, bars: [0, 1, 2, 3, 4].map(i => bar(i * 60000, 104, 104, 104, 104)) }
  const base = { symbol: 'X', t: 60000, dir: 1, kind: 'market', entry: 100, stop: 99, target: 110, until: null }
  const rows = verifySignals([{ ...base, id: 'late' }, { ...base, id: 'edited', edited: true }, { ...base, id: 'other', symbol: 'Y', edited: true },
    { ...base, id: 'early', t: -60000, edited: true }], market, free)
  assert.deepEqual(rows.map(r => r.risked), [5, 1, 1, null], 'an edit can change the market, but not when it was published')
  assert.deepEqual(asBets(rows).map(({ unit, unknown, to }) => ({ unit, unknown, to })),
    [{ unit: 5, unknown: false, to: 180000 }, { unit: 1, unknown: true, to: 180000 }, { unit: 1, unknown: true, to: 180000 }])
  const costly = verifySignals([{ ...base, entry: 104, stop: 103 }], market, { ...free, fee: 100 })
  assert.ok(Math.abs(costly[0].risked - 2.04) < 1e-9, 'one R at the stop plus 1.04R of fees')
})

test('a channel cannot gain by editing its losing posts, even to another market', async () => {
  const data = example('XAUUSD'), honest = await report('signals', data)
  const losers = new Set(verifySignals(data.signals, data.market, {}).filter(r => r.net < 0).map(r => r.id))
  assert.ok(losers.size > 20)
  for (const change of [{ edited: true }, { edited: true, symbol: 'XAUEUR' }]) {
    const doctored = await report('signals', { ...data, signals: data.signals.map(s => losers.has(s.id) ? { ...s, ...change } : s) })
    assert.ok(doctored.evidence.avg > honest.evidence.avg, 'the average alone is fooled')
    assert.ok(doctored.evidence.pile <= honest.evidence.pile * 1.01)
    assert.ok(doctored.evidence.unknown >= losers.size)
  }
})

test('a report saved for 20 tried versions verifies, and a changed count does not', async () => {
  const data = example('XAUUSD'), current = await report('signals', data), saved = await report('signals', data, { trials: 20 })
  assert.equal(saved.evidence.trials, 20)
  assert.equal((await checkReport(JSON.stringify(saved), current)).ok, true)
  const lied = { ...saved, evidence: { ...saved.evidence, trials: 1 } }
  assert.equal((await checkReport(JSON.stringify(lied), current)).ok, false)
})
