// One set of twelve trades written in each backtester's own format. Every format must give the
// same net, and the costs worked out from its prices and sizes must equal the fees charged.
import test from 'node:test'
import assert from 'node:assert/strict'
import { writeFile, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const cli = fileURLToPath(new URL('../bin/tradingrail.js', import.meta.url))
const FEE = 0.001 // per side, of the traded amount
const HOUR = 36e5, start = Date.UTC(2026, 2, 2, 9)
const trades = Array.from({ length: 12 }, (_, k) => {
  const long = k % 3 !== 2, entry = 50000 + k * 250, move = [600, -400, 900, -300, 250, 700][k % 6]
  const exit = entry + (long ? move : -move), size = 0.2
  const fees = FEE * size * (entry + exit)
  const net = (long ? 1 : -1) * (exit - entry) * size - fees
  return { k, long, entry, exit, size, fees, net, open: start + k * 30 * HOUR, close: start + (k * 30 + 6) * HOUR }
})
const NET = trades.reduce((s, t) => s + t.net, 0), FEES = trades.reduce((s, t) => s + t.fees, 0)
const iso = ms => new Date(ms).toISOString()
const pandas = ms => iso(ms).replace('T', ' ').replace('.000Z', '')

const formats = {
  'Golden_BINANCE_BTCUSDT_2026-04-01_aa11b.csv': () => 'Trade #,Type,Signal,Date/Time,Price USDT,Quantity,Net P&L USDT\n' + trades.flatMap(t => [
    `${t.k + 1},Exit ${t.long ? 'long' : 'short'},x,${pandas(t.close).slice(0, 16)},${t.exit},${t.size},${t.net.toFixed(6)}`,
    `${t.k + 1},Entry ${t.long ? 'long' : 'short'},x,${pandas(t.open).slice(0, 16)},${t.entry},${t.size},${t.net.toFixed(6)}`]).join('\n') + '\n',
  'backtest-result-2026-04-01_10-00-00.json': () => JSON.stringify({ strategy: { Golden: { trades: trades.map(t => ({
    pair: 'BTC/USDT', open_date: iso(t.open).replace('.000Z', '+00:00'), close_date: iso(t.close).replace('.000Z', '+00:00'),
    amount: t.size, open_rate: t.entry, close_rate: t.exit, profit_abs: Number(t.net.toFixed(8)), is_short: !t.long, is_open: false })) } } }),
  'bt_trades.csv': () => ',Size,EntryBar,ExitBar,EntryPrice,ExitPrice,SL,TP,PnL,Commission,ReturnPct,EntryTime,ExitTime,Duration,Tag\n' +
    trades.map(t => `${t.k},${t.long ? t.size : -t.size},${t.k * 30},${t.k * 30 + 6},${t.entry},${t.exit},,,${t.net.toFixed(6)},${t.fees.toFixed(6)},0.01,${pandas(t.open)},${pandas(t.close)},0 days 06:00:00,`).join('\n') + '\n',
  'vbt_trades.csv': () => ',Exit Trade Id,Column,Size,Entry Timestamp,Avg Entry Price,Entry Fees,Exit Timestamp,Avg Exit Price,Exit Fees,PnL,Return,Direction,Status,Position Id\n' +
    trades.map(t => `${t.k},${t.k},BTCUSDT,${t.size},${pandas(t.open)}+00:00,${t.entry},${(FEE * t.size * t.entry).toFixed(6)},${pandas(t.close)}+00:00,${t.exit},${(FEE * t.size * t.exit).toFixed(6)},${t.net.toFixed(6)},0.01,${t.long ? 'Long' : 'Short'},Closed,${t.k}`).join('\n') + '\n',
  'trades.csv': () => 'id,open_time,close_time,symbol,side,lots,net\n' + trades.map(t => `G${t.k},${iso(t.open)},${iso(t.close)},BTCUSDT,${t.long ? 'BUY' : 'SELL'},${t.size},${t.net.toFixed(6)}`).join('\n') + '\n'
}

test('each backtester format gives the same net and the same costs from the same trades', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tr-golden-'))
  for (const [name, make] of Object.entries(formats)) {
    await writeFile(join(dir, name), make())
    const r = spawnSync(process.execPath, [cli, 'audit', '--trades', name, '--symbol', 'BTCUSDT'], { cwd: dir, encoding: 'utf8' })
    assert.equal(r.status, 0, `${name}: ${r.stderr}`)
    const t = JSON.parse(r.stdout).tradeSummary
    assert.equal(t.trades, 12, name)
    assert.ok(Math.abs(t.net - NET) < 1e-4, `${name}: net ${t.net}, expected ${NET}`)
    if (name === 'trades.csv') assert.equal(t.costInExport, undefined, 'a plain trades CSV has no prices')
    else assert.ok(Math.abs(t.costInExport.cost - FEES) < 1e-3, `${name}: costs ${t.costInExport?.cost}, expected ${FEES}`)
  }
})
