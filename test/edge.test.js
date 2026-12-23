import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { edgeTest, edgeSentence, independentBets, logEvidence } from '../lib/edge.js'
import { example } from '../lib/examples.js'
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

test('signals open together count as one bet', () => {
  const together = Array.from({ length: 5 }, (_, i) => ({ net: 1, from: i, to: 10 }))
  assert.deepEqual(independentBets(together), [1])
  assert.deepEqual(independentBets([{ net: 1, from: 0, to: 5 }, { net: -1, from: 5, to: 9 }]), [1, -1])
  assert.equal(independentBets([{ net: 1 }, { net: 2 }]).length, 2, 'without times every result counts')
})

test('evidence is a fair game: with no edge the average pile stays at 1', () => {
  // Every sequence of 8 coin flips, equally likely, so this is exact rather than sampled.
  let total = 0
  for (let bits = 0; bits < 256; bits++) total += Math.exp(logEvidence(Array.from({ length: 8 }, (_, i) => bits >> i & 1 ? 1 : -1)))
  assert.ok(Math.abs(total / 256 - 1) < 1e-12)
})

test('a loss too large to survive destroys the evidence instead of being ignored', () => {
  const before = repeat([2, -1, 1.5], 30)
  assert.ok(logEvidence([...before, -10]) < logEvidence(before) - 5)
  assert.equal(logEvidence([-1e9]), -Infinity)
  assert.equal(edgeTest(apart([-1e9, 2e9])).luck, 1)
})

test('--require-edge fails an unproven result and passes a proven one', () => {
  assert.equal(runCli('audit', '--demo', 'XAUUSD', '--quiet', '--require-edge').status, 0)
  const lab = runCli('audit', '--demo', 'XAUUSD', '--view', 'lab', '--rule', 'breakout', '--format', 'text', '--require-edge')
  assert.equal(lab.status, 3)
  assert.match(lab.stdout, /Verdict\s+FAIL/)
  assert.match(lab.stderr, /Could be luck: 472 signals \(\d+ independent bets\)/)
  const plain = runCli('audit', '--demo', 'XAUUSD', '--view', 'lab', '--rule', 'breakout', '--format', 'markdown')
  assert.equal(plain.status, 0, 'without the flag an unproven result warns but does not fail')
  assert.match(plain.stdout, /UNPROVEN/)
  assert.equal(runCli('audit', '--demo', 'XAUUSD', '--quiet', '--require-edge', '--trials', '1000').status, 3)
  assert.equal(runCli('audit', '--demo', 'XAUUSD', '--quiet', '--trials', '0').status, 1)
  const journal = runCli('audit', '--demo', 'XAUUSD', '--view', 'journal', '--quiet', '--require-edge')
  assert.equal(journal.status, 3)
  assert.match(journal.stderr, /requires signals or lab view/)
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
