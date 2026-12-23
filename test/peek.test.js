import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { example } from '../lib/examples.js'
import { peekCheck, peekText } from '../lib/peek.js'

const bars = example('XAUUSD').market.bars
const cutIndex = Math.floor(bars.length * 0.7)
const cutAt = bars[cutIndex - 1].t

// Turn a rule into a signals CSV, the way a user's own strategy script would.
function run(rule, prices) {
  const rows = ['id,time,symbol,side,entry,stop,target']
  for (let i = 1; i < prices.length; i++) {
    const side = rule(prices, i)
    if (!side) continue
    const p = prices[i].c, d = p * 0.004 * (side === 'BUY' ? 1 : -1)
    rows.push([i, new Date(prices[i].t).toISOString(), 'XAUUSD', side, p, (p - d).toFixed(4), (p + 2 * d).toFixed(4)].join(','))
  }
  return rows.join('\n') + '\n'
}
const pastOnly = (b, i) => i > 20 && b[i].c > Math.max(...b.slice(i - 20, i).map(x => x.h)) ? 'BUY' : null
const nextCandle = (b, i) => b[i + 1] && b[i + 1].c > b[i].c * 1.002 ? 'BUY' : null
const wholeSampleMean = (b, i) => { const m = b.reduce((s, x) => s + x.c, 0) / b.length; return i % 25 === 0 ? (b[i].c < m ? 'BUY' : 'SELL') : null }

test('a strategy that only reads past prices comes out clean', () => {
  const r = peekCheck(run(pastOnly, bars), run(pastOnly, bars.slice(0, cutIndex)), { cutAt })
  assert.ok(r.compared > 0)
  assert.equal(r.verdict, 'clean')
  assert.equal(r.matched, r.compared)
})

// A next-candle peek only shows at the bar just before the cut, so cut right after a full-run signal.
const signalAt = bars.findIndex((b, i) => i > cutIndex && nextCandle(bars, i))
const peekCut = signalAt + 1

test('a strategy that reads the next candle is caught at the cut', () => {
  assert.ok(signalAt > 0)
  const r = peekCheck(run(nextCandle, bars), run(nextCandle, bars.slice(0, peekCut)), { cutAt: bars[signalAt].t })
  assert.equal(r.verdict, 'peeks')
  assert.ok(r.vanished.length >= 1)
  assert.match(peekText(r), /PEEKS: \d+ of the signals before the cut depend on prices after it/)
})

test('a strategy normalised on the whole sample changes signals well before the cut', () => {
  const r = peekCheck(run(wholeSampleMean, bars), run(wholeSampleMean, bars.slice(0, cutIndex)), { cutAt })
  assert.equal(r.verdict, 'peeks')
  assert.ok(r.changed.length + r.vanished.length + r.appeared.length > 1)
})

test('signals after the cut are ignored and changed fields are named', () => {
  const head = 'id,time,symbol,side,entry,stop,target\n'
  const full = head + '1,2026-01-05T10:00:00Z,XAUUSD,BUY,2640,2630,2660\n2,2026-03-01T10:00:00Z,XAUUSD,BUY,2700,2690,2720\n'
  const cut = head + '1,2026-01-05T10:00:00Z,XAUUSD,BUY,2640,2630,2665\n'
  const r = peekCheck(full, cut, { cutAt: '2026-02-01 00:00:00' })
  assert.equal(r.compared, 1)
  assert.deepEqual(r.changed[0].diff, [{ field: 'target', full: 2660, cut: 2665 }])
  assert.throws(() => peekCheck(full, cut, {}), /cut-at/)
})

test('CLI exits 3 on a peek and 0 when clean', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tr-peek-'))
  const write = (name, text) => { const p = join(dir, name); writeFileSync(p, text); return p }
  const at = new Date(cutAt).toISOString()
  const cli = (...args) => spawnSync(process.execPath, ['bin/tradingrail.js', 'peek', ...args], { encoding: 'utf8' })
  const clean = cli('--full', write('a.csv', run(pastOnly, bars)), '--cut', write('b.csv', run(pastOnly, bars.slice(0, cutIndex))), '--cut-at', at)
  assert.equal(clean.status, 0, clean.stderr)
  assert.match(clean.stdout, /Clean: all \d+ signals before the cut are identical/)
  const bad = cli('--full', write('c.csv', run(nextCandle, bars)), '--cut', write('d.csv', run(nextCandle, bars.slice(0, peekCut))), '--cut-at', new Date(bars[signalAt].t).toISOString(), '--format', 'json')
  assert.equal(bad.status, 3)
  assert.equal(JSON.parse(bad.stdout).verdict, 'peeks')
})

test('--suggest picks cut times at full-run signals', async () => {
  const { suggestCuts } = await import('../lib/peek.js')
  const cuts = suggestCuts(run(nextCandle, bars))
  assert.ok(cuts.length >= 1 && cuts.length <= 3)
  for (const c of cuts) {
    const i = bars.findIndex(b => b.t === Date.parse(c))
    const r = peekCheck(run(nextCandle, bars), run(nextCandle, bars.slice(0, i + 1)), { cutAt: c })
    assert.equal(r.verdict, 'peeks', c)
    const honest = peekCheck(run(pastOnly, bars), run(pastOnly, bars.slice(0, i + 1)), { cutAt: c })
    assert.notEqual(honest.verdict, 'peeks', c)
  }
})

test('MCP check_lookahead reports the same verdict', async () => {
  const { callMcpTool } = await import('../mcp.js')
  const r = await callMcpTool('check_lookahead', { fullText: run(nextCandle, bars), cutText: run(nextCandle, bars.slice(0, peekCut)), cutAt: new Date(bars[signalAt].t).toISOString() })
  assert.equal(r.verdict, 'peeks')
})
