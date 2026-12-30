import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, writeFile, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { table } from '../lib/files.js'
import { loadFiles } from '../lib/workspace.js'
import { convertTradeList, symbolFromFilename, tradeListKind } from '../lib/trade-lists.js'
import { tradeSummary } from '../lib/trade-summary.js'
import { report, checkReport } from '../lib/reports.js'

const fixture = fileURLToPath(new URL('./fixtures/RSI_Strategy_BINANCE_BTCUSDT_2026-01-05_8f3a1.csv', import.meta.url))
const cli = fileURLToPath(new URL('../bin/tradingrail.js', import.meta.url))
const run = args => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', maxBuffer: 1 << 26 })

const freqtrade = (trades, name = 'SampleStrategy') => JSON.stringify({ strategy: { [name]: { trades } }, strategy_comparison: [] })
const ft = (i, extra = {}) => ({ pair: 'ETH/USDT:USDT', open_date: `2025-10-${String(i + 1).padStart(2, '0')} 10:00:00+00:00`,
  close_date: `2025-10-${String(i + 1).padStart(2, '0')} 14:30:00+00:00`, amount: 0.5, profit_abs: i % 3 ? 12.5 : -8.25,
  is_short: i % 2 === 1, ...extra })

test('recognises TradingView lists, freqtrade results and plain files', async () => {
  assert.equal(tradeListKind(await readFile(fixture, 'utf8')), 'tradingview')
  assert.equal(tradeListKind(freqtrade([ft(0)])), 'freqtrade')
  assert.equal(tradeListKind('id,open_time,close_time,symbol,side,lots,net\n1,2026-01-01,2026-01-02,XAUUSD,BUY,1,2'), null)
  assert.equal(tradeListKind('{"messages":[]}'), 'json')
  assert.throws(() => convertTradeList('{"latest_backtest":"x.zip"}', {}, table), /not a freqtrade backtest result/)
  assert.equal(tradeListKind('PK\u0003\u0004'), 'zip')
  assert.equal(convertTradeList('id,net\n1,2', {}, table), null)
})

test('reads the market from TradingView download names', () => {
  assert.equal(symbolFromFilename('RSI_Strategy_BINANCE_BTCUSDT_2026-01-05_8f3a1.csv'), 'BTCUSDT')
  assert.equal(symbolFromFilename('/tmp/My_strat_OANDA_XAUUSD_2025-12-01.csv'), 'XAUUSD')
  assert.equal(symbolFromFilename('trades.csv'), null)
})

test('a TradingView list becomes closed trades with the exit row net, leaving the open trade out', async () => {
  const text = await readFile(fixture, 'utf8')
  const list = convertTradeList(text, { filename: fixture }, table)
  assert.equal(list.kind, 'tradingview')
  assert.equal(list.trades, 4)
  assert.equal(list.skipped, 1)
  const data = loadFiles({ trades: list.csv })
  assert.deepEqual(data.trades.map(t => t.net), [152.31, -88.7, -45.5, 1210.4])
  assert.deepEqual(data.trades.map(t => t.dir), [1, -1, 1, 1])
  assert.equal(data.trades[0].symbol, 'BTCUSDT')
  assert.equal(data.trades[0].lots, 0.15)
  assert.equal(new Date(data.trades[0].open).toISOString(), '2025-11-03T09:00:00.000Z')
})

test('older TradingView exports with Profit and Contracts columns work too', () => {
  const text = 'Trade #,Type,Signal,Date/Time,Price USD,Contracts,Profit USD,Profit %,Cum. Profit USD\n' +
    '1,Entry Short,Short,2025-01-02 10:00,100,2,-5.5,-1,-5.5\n1,Exit Short,Close,2025-01-02 12:00,102,2,-5.5,-1,-5.5\n'
  const list = convertTradeList(text, { symbol: 'SPY' }, table)
  const [t] = loadFiles({ trades: list.csv }).trades
  assert.equal(t.net, -5.5)
  assert.equal(t.dir, -1)
  assert.equal(t.lots, 2)
})

test('a TradingView list without a market name asks for --symbol', async () => {
  const text = await readFile(fixture, 'utf8')
  assert.throws(() => convertTradeList(text, { filename: 'trades.csv' }, table), /--symbol/)
})

test('freqtrade results: closed trades, short side, one strategy chosen by name', () => {
  const trades = [ft(0), ft(1), ft(2), ft(3, { is_open: true })]
  const list = convertTradeList(freqtrade(trades), {}, table)
  assert.equal(list.trades, 3)
  assert.equal(list.skipped, 1)
  const data = loadFiles({ trades: list.csv })
  assert.deepEqual(data.trades.map(t => t.net), [-8.25, 12.5, 12.5])
  assert.deepEqual(data.trades.map(t => t.dir), [1, -1, 1])
  assert.equal(data.trades[0].symbol, 'ETHUSDT')
  const two = JSON.stringify({ strategy: { A: { trades: [ft(0)] }, B: { trades: [ft(1)] } } })
  assert.throws(() => convertTradeList(two, {}, table), /--strategy/)
  assert.equal(convertTradeList(two, { strategy: 'B' }, table).trades, 1)
  assert.throws(() => convertTradeList('PK\u0003\u0004', {}, table), /Unzip/)
})

test('the trade summary adds up and saved journal reports still verify', async () => {
  const text = await readFile(fixture, 'utf8')
  const data = loadFiles({ trades: convertTradeList(text, { filename: fixture }, table).csv })
  const s = tradeSummary(data.trades)
  assert.equal(s.trades, 4)
  assert.equal(s.wins, 2)
  assert.ok(Math.abs(s.net - 1228.51) < 1e-9)
  assert.ok(Math.abs(s.profitFactor - (152.31 + 1210.4) / (88.7 + 45.5)) < 1e-9)
  assert.ok(Math.abs(s.drawdown - 134.2) < 1e-9)
  assert.equal(s.worstStreak, 2)
  assert.equal(s.sharpeGate.status, 'too-few')
  const doc = await report('journal', data, {})
  const saved = JSON.stringify({ ...doc, tradeSummary: s })
  assert.equal((await checkReport(saved, doc)).ok, true)
})

test('CLI: audit --trades reads a TradingView list and prints money, not R', () => {
  const r = run(['audit', '--trades', fixture, '--format', 'text'])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stderr, /Read 4 closed trades from a TradingView list of trades\. 1 trade still open/)
  assert.match(r.stdout, /closed trades/)
  assert.match(r.stdout, /Net result\s+\+1228\.51/)
  assert.doesNotMatch(r.stdout, / R\b/)
  const md = run(['audit', '--trades', fixture, '--format', 'markdown', '--quiet'])
  assert.equal(md.status, 0)
  assert.equal(md.stdout, '')
})

test('CLI: gates work on trade lists, and --min-sharpe fails closed on too little data', async () => {
  const ok = run(['audit', '--trades', fixture, '--fail-if-net-lte', '0', '--quiet'])
  assert.equal(ok.status, 0, ok.stderr)
  const low = run(['audit', '--trades', fixture, '--fail-if-expectancy-lte', '400', '--quiet'])
  assert.equal(low.status, 3)
  assert.match(low.stderr, /Expectancy 307\.1275 <= threshold 400/)
  const sharpe = run(['audit', '--trades', fixture, '--min-sharpe', '1.5', '--quiet'])
  assert.equal(sharpe.status, 3)
  assert.match(sharpe.stderr, /Too little unseen data to judge: \d+ trades/)
  const dir = await mkdtemp(join(tmpdir(), 'tr-ft-'))
  const path = join(dir, 'backtest-result.json')
  await writeFile(path, freqtrade([ft(0), ft(1), ft(2)]))
  const f = run(['audit', '--trades', path, '--format', 'json'])
  assert.equal(f.status, 0, f.stderr)
  const doc = JSON.parse(f.stdout)
  assert.equal(doc.view, 'journal')
  assert.equal(doc.tradeSummary.trades, 3)
  assert.match(f.stderr, /freqtrade backtest result \(SampleStrategy\)/)
  const bad = run(['audit', '--prices', fixture, '--strategy', 'X'])
  assert.notEqual(bad.status, 0)
})

test('MCP: audit_trade_journal reads a TradingView list with a symbol and returns the trade summary', async () => {
  const { callMcpTool } = await import('../mcp.js')
  const text = await readFile(fixture, 'utf8')
  const out = await callMcpTool('audit_trade_journal', { tradesText: text, symbol: 'BTCUSDT' })
  assert.equal(out.view, 'journal')
  assert.equal(out.tradeSummary.trades, 4)
  assert.match(out.sharpeSentence, /trades over/)
  await assert.rejects(callMcpTool('audit_trade_journal', { tradesText: text }), /symbol/)
  const byPath = await callMcpTool('audit_trade_journal', { tradesPath: fixture })
  assert.equal(byPath.tradeSummary.trades, 4)
})

test('review fixes: tiny and huge freqtrade numbers, inherited names, zip files, wording', async () => {
  const tiny = convertTradeList(freqtrade([ft(0, { amount: 2.5e8, profit_abs: 4.2e-7 })]), {}, table)
  const [t] = loadFiles({ trades: tiny.csv }).trades
  assert.equal(t.lots, 2.5e8)
  assert.equal(t.net, 4.2e-7)
  assert.throws(() => convertTradeList(freqtrade([ft(0)]), { strategy: 'toString' }, table), /No strategy named toString/)
  const dir = await mkdtemp(join(tmpdir(), 'tr-zip-'))
  const zip = join(dir, 'backtest-result.zip')
  await writeFile(zip, Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0, 0, 0, 0xff, 0xfe]))
  const r = run(['audit', '--trades', zip])
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /Unzip it/)
  const { callMcpTool } = await import('../mcp.js')
  await assert.rejects(callMcpTool('audit_trade_journal', { tradesPath: zip }), /Unzip it/)
  const plain = run(['audit', '--trades', fixture, '--format', 'text'])
  assert.doesNotMatch(plain.stdout, /so it fails/)
  const gated = run(['audit', '--trades', fixture, '--format', 'text', '--min-sharpe', '1'])
  assert.match(gated.stdout, /so it fails/)
  const dated = 'Trade #,Type,Signal,Date and time,Price USD,Contracts,Profit USD\n1,Entry long,L,2025-01-02 10:00,100,1,3\n1,Exit long,X,2025-01-02 11:00,103,1,3\n'
  assert.equal(tradeListKind(dated), 'tradingview')
  assert.equal(convertTradeList(dated, { symbol: 'SPY' }, table).trades, 1)
})
