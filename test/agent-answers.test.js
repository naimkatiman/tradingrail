import test from 'node:test'
import assert from 'node:assert/strict'
import { callAgentTool } from '../mcp.js'
import { costWarning } from '../lib/agent-answers.js'

const H = 36e5
const trades = (n, net) => 'id,open_time,close_time,symbol,side,lots,net\n' + Array.from({ length: n }, (_, i) =>
  `T${i},${new Date(Date.UTC(2025, 0, 1) + i * 3 * 864e5).toISOString()},${new Date(Date.UTC(2025, 0, 1) + i * 3 * 864e5 + 6 * H).toISOString()},BTCUSDT,BUY,0.001,${net(i)}`).join('\n') + '\n'

test('a winning trade list with no prices is not proven, and says timing was not checked', async () => {
  const r = await callAgentTool('check_backtest', { tradesText: trades(80, i => (i % 3 ? 0.0021 : -0.0013)) })
  assert.equal(r.verdict, 'not proven')
  assert.match(r.summary, /Timing was not compared with random trades/)
  assert.match(r.next_step, /pricesText/)
  assert.ok(r.numbers.per_trade > 0 && r.numbers.max_drawdown > 0, JSON.stringify(r.numbers))
  assert.ok(Buffer.byteLength(JSON.stringify(r)) < 4096)
})

test('the cost warning names only what was assumed', () => {
  assert.match(costWarning({}), /1\.2 bps spread, 0\.4 bps slippage a side, 0\.5 bps fee/)
  assert.match(costWarning({}, true), /spread taken from the bid and ask quotes.*Pass slip and fee/)
  assert.equal(costWarning({ spread: 2 }), null)
  assert.equal(costWarning({ slip: 1 }, true), null)
  assert.equal(costWarning({ demo: 'XAUUSD' }), null)
})

test('check_lookahead keeps long lists short unless detail is asked for', async () => {
  const rows = n => 'id,time,symbol,side,entry,stop,target\n' + Array.from({ length: n }, (_, i) => `S${i},${new Date(Date.UTC(2026, 0, 5) + i * H).toISOString()},XAUUSD,BUY,${2600 + i},${2590 + i},${2620 + i}`).join('\n') + '\n'
  const full = rows(300), cut = rows(300).replace(/,BUY,(\d+)/g, (m, e) => `,BUY,${+e + 0.5}`)
  const short = await callAgentTool('check_lookahead', { fullText: full, cutText: cut, cutAt: '2026-02-01T00:00:00Z' })
  assert.equal(short.verdict, 'peeks')
  assert.equal(short.changed.length, 5)
  assert.ok(short.counts.changed > 5 && /detail: true/.test(short.note))
  assert.ok(Buffer.byteLength(JSON.stringify(short)) < 4096)
  const all = await callAgentTool('check_lookahead', { fullText: full, cutText: cut, cutAt: '2026-02-01T00:00:00Z', detail: true })
  assert.equal(all.changed.length, short.counts.changed)
})

test('check_sharpe never calls a tiny positive Sharpe hopeless or a loss lucky', async () => {
  const tiny = await callAgentTool('check_sharpe', { sharpe: 0.05, years: 1 })
  assert.equal(tiny.verdict, 'could be luck')
  assert.match(tiny.next_step, /too small to tell apart/)
  assert.equal((await callAgentTool('check_sharpe', { sharpe: -0.5, years: 3 })).verdict, 'no edge')
})
