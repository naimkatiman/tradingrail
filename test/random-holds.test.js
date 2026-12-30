import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomHolds, holdsSentence } from '../lib/random-holds.js'

const H = 36e5
const cli = fileURLToPath(new URL('../bin/tradingrail.js', import.meta.url))

// A market that drifts up 0.05% an hour with a repeating wiggle.
function market(n = 2000) {
  let c = 100
  const bars = []
  for (let i = 0; i < n; i++) { c *= 1 + 0.0005 + 0.004 * Math.sin(i / 3); bars.push({ t: i * H, o: c, h: c, l: c, c }) }
  return { symbol: 'TEST', step: H, bars }
}

test('long trades at arbitrary times in a rising market only match random trades', () => {
  const m = market()
  const trades = Array.from({ length: 60 }, (_, k) => ({ symbol: 'TEST', dir: 1, open: (100 + k * 29) * H, t: (110 + k * 29) * H }))
  const r = randomHolds(trades, m)
  assert.ok(r.yours > 0)
  assert.equal(r.status, 'matches')
  assert.match(holdsSentence(r), /adds nothing clear/)
})

test('trades timed to the wiggle beat random trades, and the answer is the same every run', () => {
  const m = market()
  const trades = []
  for (let i = 100; i < 1900 && trades.length < 60; i++) {
    const rising = m.bars[i + 4].c > m.bars[i].c
    if (i % 25 === 0) trades.push({ symbol: 'TEST', dir: rising ? 1 : -1, open: i * H, t: (i + 4) * H })
  }
  const a = randomHolds(trades, m), b = randomHolds(trades, m)
  assert.deepEqual(a, b)
  assert.equal(a.status, 'beats')
  assert.match(holdsSentence(a), /adds something/)
})

test('too few trades, trades in other markets and losing trades', () => {
  const m = market()
  assert.equal(randomHolds([{ symbol: 'TEST', dir: 1, open: H, t: 5 * H }], m).status, 'none')
  const other = Array.from({ length: 20 }, (_, k) => ({ symbol: 'OTHER', dir: 1, open: k * 50 * H, t: (k * 50 + 5) * H }))
  const r = randomHolds(other, m)
  assert.equal(r.trades, 0)
  assert.equal(r.ignored, 20)
  assert.match(holdsSentence(r), /10 needed/)
  const shorts = Array.from({ length: 30 }, (_, k) => ({ symbol: 'TEST', dir: -1, open: (100 + k * 50) * H, t: (130 + k * 50) * H }))
  assert.equal(randomHolds(shorts, m).status, 'losing')
})

test('CLI: --prices beside --trades picks the journal view, prints random trades and gates on them', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tr-holds-'))
  const m = market(600)
  await writeFile(join(dir, 'prices.csv'), 'time,symbol,open,high,low,close\n' + m.bars.map(b => `${new Date(b.t).toISOString()},TEST,${b.o},${b.h},${b.l},${b.c}`).join('\n') + '\n')
  const rows = Array.from({ length: 40 }, (_, k) => `T${k},${new Date((20 + k * 13) * H).toISOString()},${new Date((26 + k * 13) * H).toISOString()},TEST,BUY,1,${k % 3 ? 5 : -4}`)
  await writeFile(join(dir, 'trades.csv'), 'id,open_time,close_time,symbol,side,lots,net\n' + rows.join('\n') + '\n')
  const run = args => spawnSync(process.execPath, [cli, 'audit', ...args], { encoding: 'utf8', cwd: dir })
  const text = run(['--trades', 'trades.csv', '--prices', 'prices.csv', '--format', 'text'])
  assert.equal(text.status, 0, text.stderr)
  assert.match(text.stdout, /closed trades/)
  assert.match(text.stdout, /Random trades\s+Random trades with the same sides and lengths/)
  const gate = run(['--trades', 'trades.csv', '--prices', 'prices.csv', '--beat-random', '--quiet'])
  assert.equal(gate.status, 3)
  assert.match(gate.stderr, /adds nothing clear|moved against/)
  const alone = run(['--trades', 'trades.csv', '--beat-random', '--quiet'])
  assert.equal(alone.status, 3)
  assert.match(alone.stderr, /needs --prices/)
  const { callMcpTool } = await import('../mcp.js')
  const out = await callMcpTool('audit_trade_journal', { tradesPath: join(dir, 'trades.csv'), pricesPath: join(dir, 'prices.csv') })
  assert.equal(out.tradeSummary.randomTrades.trades, 40)
  assert.match(out.randomSentence, /before costs/)
})
