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
  assert.match(sharpe.stderr, /Too little data in the last 30% to judge: \d+ trades/)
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

// A ZIP with one deflated and one stored entry, built here with zlib so the test needs no tools.
import { deflateRawSync, crc32 } from 'node:zlib'
function makeZip(files) {
  const locals = [], centrals = []
  let offset = 0
  for (const [name, text, deflate] of files) {
    const raw = Buffer.from(text), data = deflate ? deflateRawSync(raw) : raw
    const nameBuf = Buffer.from(name)
    const head = Buffer.alloc(30)
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(deflate ? 8 : 0, 8)
    head.writeUInt32LE(crc32(raw), 14); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(raw.length, 22); head.writeUInt16LE(nameBuf.length, 26)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 6); central.writeUInt16LE(deflate ? 8 : 0, 10)
    central.writeUInt32LE(crc32(raw), 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(raw.length, 24)
    central.writeUInt16LE(nameBuf.length, 28); central.writeUInt32LE(offset, 42)
    locals.push(head, nameBuf, data); centrals.push(central, nameBuf)
    offset += 30 + nameBuf.length + data.length
  }
  const dir = Buffer.concat(centrals), end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, dir, end])
}

test('a zipped freqtrade result is read without unzipping, by CLI and MCP', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tr-ftzip-'))
  const path = join(dir, 'backtest-result-2026-01-05_10-00-00.zip')
  await writeFile(path, makeZip([
    ['backtest-result-2026-01-05_10-00-00_config.json', '{"strategy":"SampleStrategy"}', false],
    ['backtest-result-2026-01-05_10-00-00.json', freqtrade([ft(0), ft(1), ft(2), ft(4)]), true],
    ['SampleStrategy.py', 'class SampleStrategy: pass', true]
  ]))
  const r = run(['audit', '--trades', path, '--format', 'json'])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(JSON.parse(r.stdout).tradeSummary.trades, 4)
  const { callMcpTool } = await import('../mcp.js')
  assert.equal((await callMcpTool('audit_trade_journal', { tradesPath: path })).tradeSummary.trades, 4)
  const empty = join(dir, 'other.zip')
  await writeFile(empty, makeZip([['notes.txt', 'hello', true]]))
  assert.match(run(['audit', '--trades', empty]).stderr, /no freqtrade backtest result/)
  const prices = run(['audit', '--prices', path])
  assert.match(prices.stderr, /This is a ZIP file/)
})

test('backtesting.py and vectorbt trade lists, with the pandas index column', () => {
  const bt = ',Size,EntryBar,ExitBar,EntryPrice,ExitPrice,SL,TP,PnL,ReturnPct,EntryTime,ExitTime,Duration,Tag\n' +
    '0,10,5,9,100.0,104.0,,,39.6,0.0396,2024-01-08,2024-01-12,4 days,\n' +
    '1,-8,15,17,110.5,112.0,,,-12.4,-0.0136,2024-01-22 00:00:00,2024-01-24 00:00:00,2 days,\n'
  assert.equal(tradeListKind(bt), 'backtestingpy')
  assert.throws(() => convertTradeList(bt, {}, table), /--symbol SPY/)
  const a = loadFiles({ trades: convertTradeList(bt, { symbol: 'SPY' }, table).csv }).trades
  assert.deepEqual(a.map(t => [t.dir, t.lots, t.net]), [[1, 10, 39.6], [-1, 8, -12.4]])
  assert.equal(new Date(a[0].open).toISOString(), '2024-01-08T00:00:00.000Z')
  const vbt = ',Exit Trade Id,Column,Size,Entry Timestamp,Avg Entry Price,Entry Fees,Exit Timestamp,Avg Exit Price,Exit Fees,PnL,Return,Direction,Status,Position Id\n' +
    '0,0,BTCUSDT,0.5,2024-02-01 08:00:00+00:00,42000.0,21.0,2024-02-02 08:00:00+00:00,43000.0,21.5,457.5,0.0218,Long,Closed,0\n' +
    '1,1,BTCUSDT,0.4,2024-02-05 08:00:00.250000+00:00,43500.0,17.4,2024-02-06 08:00:00+00:00,43900.0,17.6,-195.0,-0.0112,Short,Closed,1\n' +
    '2,2,BTCUSDT,0.4,2024-02-09 08:00:00+00:00,44000.0,17.6,2024-02-10 08:00:00+00:00,44100.0,0.0,22.4,0.0013,Long,Open,2\n'
  assert.equal(tradeListKind(vbt), 'vectorbt')
  const list = convertTradeList(vbt, {}, table)
  assert.equal(list.skipped, 1)
  const b = loadFiles({ trades: list.csv }).trades
  assert.deepEqual(b.map(t => [t.symbol, t.dir, t.net]), [['BTCUSDT', 1, 457.5], ['BTCUSDT', -1, -195]])
  assert.equal(new Date(b[1].open).toISOString(), '2024-02-05T08:00:00.250Z')
  const single = vbt.replace(/,BTCUSDT,/g, ',0,')
  assert.throws(() => convertTradeList(single, {}, table), /--symbol BTCUSDT/)
})

test('second review: exponents in pandas output, empty cells, shared zip data, sweeps', async () => {
  const bt = ',Size,EntryBar,ExitBar,EntryPrice,ExitPrice,SL,TP,PnL,ReturnPct,EntryTime,ExitTime,Duration,Tag\n' +
    '0,10,5,9,100.0,104.0,,,-1e-07,0,2024-01-08,2024-01-12,4 days,\n1,3,6,9,1,1,,,1.5e+06,0,2024-01-09,2024-01-12,3 days,\n'
  const t = loadFiles({ trades: convertTradeList(bt, { symbol: 'SPY' }, table).csv }).trades
  assert.deepEqual(t.map(x => x.net), [-1e-7, 1.5e6])
  assert.throws(() => convertTradeList(bt.replace('-1e-07', ''), { symbol: 'SPY' }, table), /Missing PnL/)
  const vbt = ',Exit Trade Id,Column,Size,Entry Timestamp,Avg Entry Price,Entry Fees,Exit Timestamp,Avg Exit Price,Exit Fees,PnL,Return,Direction,Status,Position Id\n' +
    '0,0,"(10, 20)",1,2024-02-01 08:00:00,1,0,2024-02-02 08:00:00,1,0,5,0,Long,Closed,0\n' +
    '1,0,"(10, 30)",1,2024-02-01 08:00:00,1,0,2024-02-02 08:00:00,1,0,6,0,Long,Closed,0\n'
  assert.throws(() => convertTradeList(vbt, { symbol: 'BTC' }, table), /2 portfolio columns/)
  // Two directory entries pointing at the same data are refused before anything is unpacked.
  const one = makeZip([['backtest-result-a.json', freqtrade([ft(0)]), true]])
  const end = one.length - 22, dirAt = one.readUInt32LE(end + 16), dirLen = one.readUInt32LE(end + 12)
  const dir = one.subarray(dirAt, dirAt + dirLen)
  const twice = Buffer.concat([one.subarray(0, dirAt), dir, dir, Buffer.from(one.subarray(end))])
  twice.writeUInt16LE(2, twice.length - 22 + 8); twice.writeUInt16LE(2, twice.length - 22 + 10); twice.writeUInt32LE(dirLen * 2, twice.length - 22 + 12)
  const d = await mkdtemp(join(tmpdir(), 'tr-dup-'))
  await writeFile(join(d, 'dup.zip'), twice)
  assert.match(run(['audit', '--trades', join(d, 'dup.zip')]).stderr, /share their data/)
  assert.throws(() => convertTradeList('PK\u0003\u0004abc', {}, table), /This is a ZIP file/)
})

test('the resampled stress keeps the record length and is the same on every run', async () => {
  const { tradeStress } = await import('../lib/trade-summary.js')
  assert.equal(tradeStress([1, 2, 3]), null)
  const nets = Array.from({ length: 60 }, (_, i) => (i % 3 ? 12 : -20))
  const a = tradeStress(nets), b = tradeStress(nets)
  assert.deepEqual(a, b)
  assert.equal(a.horizon, 60)
  assert.ok(a.drawdown95 >= a.drawdownMedian && a.drawdownMedian >= 20)
  assert.ok(a.losing > 0 && a.losing < 1)
  assert.equal(tradeStress(Array(30).fill(-1)).losing, 1)
  assert.equal(tradeStress(Array(29).fill(-1)), null)
  assert.equal(tradeStress(Array.from({ length: 60 }, (_, i) => [0.1, 0.2, -0.3][i % 3]), { block: 3 }).losing, 1)
  const r = run(['audit', '--trades', fixture, '--format', 'text'])
  assert.doesNotMatch(r.stdout, /Resampled/)
})

test('a vectorbt list from one price series asks for the market instead of using the series name', () => {
  const head = ',Exit Trade Id,Column,Size,Entry Timestamp,Avg Entry Price,Entry Fees,Exit Timestamp,Avg Exit Price,Exit Fees,PnL,Return,Direction,Status,Position Id\n'
  const row = (i, col, status = 'Closed') => `${i},${i},${col},87.65473361419663,2004-09-16,113.97,9.99,2004-11-16,172.54,15.12,5108.823790055692,0.51,Long,${status},${i}\n`
  const series = head + row(0, 'Close') + row(1, 'Close') + row(2, 'Close', 'Open') + row(3, 'Close', 'Open')
  assert.throws(() => convertTradeList(series, {}, table), /--symbol/)
  const list = convertTradeList(series, { symbol: 'GOOG' }, table)
  assert.equal(list.note, '2 open trades were left out.')
  assert.equal(loadFiles({ trades: list.csv }).trades[0].symbol, 'GOOG')
  const two = head + row(0, 'GOOG') + row(1, 'MSFT')
  assert.deepEqual(loadFiles({ trades: convertTradeList(two, {}, table).csv }).trades.map(t => t.symbol), ['GOOG', 'MSFT'])
  assert.throws(() => convertTradeList(head + row(0, 'Close') + row(1, 'Open'), {}, table), /portfolio columns/)
})

test('pickup test: --trials shows the luck level even when the Sharpe is under the bar, and the last 30% is not called unseen', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tr-trials-'))
  const path = join(dir, 'trades.csv')
  const day = 864e5, start = Date.UTC(2025, 0, 1)
  await writeFile(path, 'id,open_time,close_time,symbol,side,lots,net\n' + Array.from({ length: 150 }, (_, i) =>
    `T${i},${new Date(start + i * 2 * day).toISOString()},${new Date(start + i * 2 * day + 5 * 36e5).toISOString()},BTCUSDT,BUY,1,${[12, -9, 7, -10, 4][i % 5]}`).join('\n') + '\n')
  const one = run(['audit', '--trades', path, '--trials', '1', '--format', 'text']).stdout
  const thirty = run(['audit', '--trades', path, '--trials', '30', '--format', 'text']).stdout
  assert.notEqual(one, thirty)
  assert.match(thirty, /With 30 versions tried, luck alone would show about \d+\.\d\d/)
  assert.match(thirty, /Versions tried\s+30\. The last 30% is part of the same export/)
  assert.doesNotMatch(thirty, /Unseen-part|unseen data to judge/)
  const { callAgentTool } = await import('../mcp.js')
  const answer = await callAgentTool('check_backtest', { tradesPath: path, trials: 30 })
  assert.ok(answer.warnings.some(w => /30 versions were tried/.test(w)))
  assert.ok(Number.isFinite(answer.numbers.luck_level_sharpe))
})

test('the CLI flags a trade list kept on another clock and refuses cost flags it would ignore', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tr-clock-'))
  const HOUR = 36e5, start = Date.UTC(2026, 0, 5)
  const iso = ms => new Date(ms).toISOString().slice(0, 16).replace('T', ' ')
  const prices = ['time,symbol,open,high,low,close']
  for (let i = 0; i < 1500; i++) prices.push(`${new Date(start + i * HOUR).toISOString()},BTCUSDT,${100 + i},${100.8 + i},${99.8 + i},${100.6 + i}`)
  await writeFile(join(dir, 'BTCUSDT_60.csv'), prices.join('\n') + '\n')
  const rows = ['Trade #,Type,Signal,Date/Time,Price USDT,Quantity,Net P&L USDT']
  for (let k = 0; k < 35; k++) {
    const a = 10 + k * 40, b = a + 5, shift = 8 * HOUR
    rows.push(`${k + 1},Exit long,x,${iso(start + b * HOUR + shift)},${100.3 + b},1,${k % 3 ? 5 : -4}`)
    rows.push(`${k + 1},Entry long,x,${iso(start + a * HOUR + shift)},${100.3 + a},1,${k % 3 ? 5 : -4}`)
  }
  const list = join(dir, 'Test_BINANCE_BTCUSDT_2026-03-01_ab12c.csv')
  await writeFile(list, rows.join('\n') + '\n')
  const out = run(['audit', '--trades', list, '--prices', join(dir, 'BTCUSDT_60.csv'), '--format', 'text'])
  assert.match(out.stdout, /Clock check\s+Only \d+% of 70 trade prices sit inside their candles, but 100% do if the trade times move 8 hours earlier/)
  const cost = run(['audit', '--trades', list, '--spread', '2', '--quiet'])
  assert.equal(cost.status, 1)
  assert.match(cost.stderr, /--spread models costs when replaying signals/)
})

test('a price file with no symbol column takes its market from its download name or from the trade list', async () => {
  const { chartSymbol } = await import('../lib/trade-lists.js')
  assert.deepEqual(['BINANCE_BTCUSDT, 60.csv', 'OANDA_XAUUSD, 1D (1).csv', 'XAUUSD_M1_202601020000_202601312359.csv', 'BTCUSDT-1h-2026-01.csv', 'prices.csv'].map(chartSymbol),
    ['BTCUSDT', 'XAUUSD', 'XAUUSD', 'BTCUSDT', null])
  const dir = await mkdtemp(join(tmpdir(), 'tr-pricename-'))
  const HOUR = 36e5, start = Date.UTC(2026, 0, 5)
  const bars = ['time,open,high,low,close']
  for (let i = 0; i < 400; i++) bars.push(`${new Date(start + i * HOUR).toISOString()},${100 + i},${101 + i},${99 + i},${100.5 + i}`)
  await writeFile(join(dir, 'BINANCE_BTCUSDT, 60.csv'), bars.join('\n') + '\n')
  await writeFile(join(dir, 'candles.csv'), bars.join('\n') + '\n')
  const iso = ms => new Date(ms).toISOString().slice(0, 16).replace('T', ' ')
  const rows = ['Trade #,Type,Signal,Date/Time,Price USDT,Quantity,Net P&L USDT']
  for (let k = 0; k < 12; k++) {
    const a = 5 + k * 30
    rows.push(`${k + 1},Exit long,x,${iso(start + (a + 4) * HOUR)},${104.5 + a},1,${k % 3 ? 3 : -2}`, `${k + 1},Entry long,x,${iso(start + a * HOUR)},${100.5 + a},1,${k % 3 ? 3 : -2}`)
  }
  await writeFile(join(dir, 'Dip_BINANCE_BTCUSDT_2026-03-01_ab12c.csv'), rows.join('\n') + '\n')
  for (const prices of ['BINANCE_BTCUSDT, 60.csv', 'candles.csv']) {
    const r = spawnSync(process.execPath, [cli, 'audit', '--trades', 'Dip_BINANCE_BTCUSDT_2026-03-01_ab12c.csv', '--prices', prices], { cwd: dir, encoding: 'utf8' })
    assert.equal(r.status, 0, `${prices}: ${r.stderr}`)
    assert.ok(JSON.parse(r.stdout).tradeSummary.market, prices)
  }
})

test('a freqtrade result where only one strategy closed trades reads that one and says so', () => {
  const trade = { pair: 'BTC/USDT', open_date: '2026-03-02T01:00:00+00:00', close_date: '2026-03-02T07:00:00+00:00', amount: 0.1, open_rate: 60000, close_rate: 60500, profit_abs: 38.0, is_short: false, is_open: false }
  const json = JSON.stringify({ strategy: { A: { trades: [trade] }, B: { trades: [] }, C: { trades: [{ ...trade, is_open: true }] } } })
  const list = convertTradeList(json, {}, table)
  assert.equal(list.strategy, 'A')
  assert.match(list.note, /^B, C closed no trades, so A was read\.$/)
  const two = JSON.stringify({ strategy: { A: { trades: [trade] }, B: { trades: [trade] }, C: { trades: [] } } })
  assert.throws(() => convertTradeList(two, {}, table), /holds 3 strategies \(A, B, C\), and A, B closed trades\. Choose one with --strategy/)
})

test('a freqtrade result where no strategy closed a trade says so', () => {
  const json = JSON.stringify({ strategy: { A: { trades: [] }, B: { trades: [] } } })
  assert.throws(() => convertTradeList(json, {}, table), /None of the 2 strategies in this freqtrade result \(A, B\) closed a trade\./)
})
