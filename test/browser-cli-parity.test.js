// The browser's Checkup and the command-line audit must give one answer for the same file.
// Each case runs the import form's own path (decode, trade-list conversion, loadFiles) and
// `tradingrail audit --format json`, then compares what a person reads in both.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { decode } from '../lib/files.js'
import { loadFiles, analyze } from '../lib/workspace.js'
import { tradeSummary } from '../lib/trade-summary.js'
import { template } from '../lib/examples.js'
import { tradeList } from '../app/trade-import.js'

const cli = fileURLToPath(new URL('../bin/tradingrail.js', import.meta.url))
const fixture = name => fileURLToPath(new URL('./fixtures/' + name, import.meta.url))
const dir = mkdtempSync(join(tmpdir(), 'parity-'))

function browser(path, name, offset = 0) {
  const bytes = readFileSync(path)
  let text = decode(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
  const list = tradeList(text, '', name)
  if (list) text = list.csv
  const data = loadFiles({ trades: text }, { offset, interval: 0, symbol: '' })
  return { results: analyze('journal', data), summary: tradeSummary(data.trades) }
}
function audit(path, offset = 0) {
  const run = spawnSync(process.execPath, [cli, 'audit', '--trades', path, '--offset', String(offset), '--format', 'json'], { encoding: 'utf8' })
  assert.notEqual(run.stdout, '', run.stderr)
  return JSON.parse(run.stdout)
}
const round = x => x === null || x === undefined ? x : Math.round(x * 1e6) / 1e6

const cases = [
  ['sample trades CSV', () => { const p = join(dir, 'trades.csv'); writeFileSync(p, template('trades')); return p }, 0],
  ['MT4 Detailed Statement', () => fixture('mt4-statement.htm'), 0],
  ['TradingView list of trades at UTC+8', () => fixture('RSI_Strategy_BINANCE_BTCUSDT_2026-01-05_8f3a1.csv'), 480],
  ['TradingView list saved as UTF-16 with no byte order mark', () => {
    const p = join(dir, 'RSI_Strategy_BINANCE_BTCUSDT_2026-01-05_8f3a1.csv')
    writeFileSync(p, Buffer.from(readFileSync(fixture('RSI_Strategy_BINANCE_BTCUSDT_2026-01-05_8f3a1.csv'), 'utf8'), 'utf16le'))
    return p
  }, 0]
]

for (const [label, file, offset] of cases) {
  test(`browser and command line agree: ${label}`, () => {
    const path = file(), name = path.split('/').pop()
    const web = browser(path, name, offset), cmd = audit(path, offset)
    const results = web.results
    assert.equal(results.rows.length, cmd.results.positions)
    assert.equal(round(results.net), round(cmd.results.net))
    assert.equal(round(results.drawdown), round(cmd.results.drawdown))
    assert.equal(round(results.rate), round(cmd.results.rate))
    const a = web.summary, b = cmd.tradeSummary
    assert.equal(a.trades, b.trades)
    assert.equal(round(a.net), round(b.net))
    assert.equal(a.from, b.from)
    assert.equal(a.sharpeGate?.status, b.sharpeGate?.status)
    assert.equal(round(a.sharpeGate?.sharpe), round(b.sharpeGate?.sharpe))
    assert.deepEqual(a.stress && { ...a.stress }, b.stress)
  })
}
