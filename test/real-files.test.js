// Files as people really have them: re-saved, re-encoded or opened in a spreadsheet first.
import test from 'node:test'
import assert from 'node:assert/strict'
import { decode, number, timestamp } from '../lib/files.js'

const ab = buf => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)

test('UTF-16 with no byte order mark reads like UTF-16 with one', () => {
  const text = 'id,open_time,close_time\nA,2026-01-05 09:00,2026-01-05 10:00\n'
  assert.equal(decode(ab(Buffer.from(text, 'utf16le'))), text)
  assert.equal(decode(ab(Buffer.from(text, 'utf16le').swap16())), text)
  assert.equal(decode(ab(Buffer.from(text))), text)
  // A cut-off file that ends on half a character still reads.
  const cut = Buffer.from(text, 'utf16le')
  assert.equal(decode(ab(cut.subarray(0, cut.length - 1))), text.slice(0, -1))
  // Ordinary UTF-8 with an occasional accent is not taken for UTF-16.
  assert.equal(decode(ab(Buffer.from('Société,1\n'))), 'Société,1\n')
})

test('a decimal comma and a slash date say what changed the file', () => {
  assert.throws(() => number('0,15', 'lots'), /Invalid lots 0,15\. It looks like a decimal comma/)
  assert.throws(() => number('1,210', 'net'), /Invalid net 1,210\. Remove the thousands separator/)
  assert.throws(() => number('1.2.3', 'lots'), /Use a decimal point and no thousands separators/)
  assert.throws(() => timestamp('11/3/2025 09:00'), /could be day first or month first.*original export/)
  assert.throws(() => timestamp('yesterday'), /Use YYYY-MM-DD/)
  assert.equal(timestamp('2025-11-03 09:00', 480), Date.UTC(2025, 10, 3, 1, 0))
})

test('the usual wrong exports are named, with what to save instead', async () => {
  const { readTrades } = await import('../lib/inputs.js')
  const row = cells => '<tr>' + cells.map(c => '<td>' + c + '</td>').join('') + '</tr>'
  const deals = '<html><table>' + row(['Deals']) + row(['Time', 'Deal', 'Symbol', 'Type', 'Direction', 'Volume', 'Price', 'Order', 'Commission', 'Fee', 'Swap', 'Profit', 'Balance', 'Comment']) +
    row(['2026.01.05 09:00:00', '1001', 'XAUUSD', 'buy', 'in', '0.10', '2650.10', '2001', '-0.70', '0.00', '0.00', '0.00', '1000.00', '']) + '</table></html>'
  assert.throws(() => readTrades(deals), /lists deals, not positions.*choose Positions/)
  const foreign = '<html><table>' + row(['Время', 'Позиция', 'Символ', 'Тип', 'Объем', 'Прибыль']) + row(['2026.01.05 09:00', '1', 'XAUUSD', 'buy', '0.1', '5']) + '</table></html>'
  assert.throws(() => readTrades(foreign), /View, Languages, English/)
  const page = '<html><table>' + row(['Symbol', 'Last time']) + row(['XAUUSD', '09:00']) + '</table></html>'
  assert.throws(() => readTrades(page), /No MT5 Positions table or MT4 Detailed Statement found/)
  const empty = '<html><table>' + row(['Positions']) + row(['Time', 'Position', 'Symbol', 'Type', 'Volume', 'Price', 'S / L', 'T / P', 'Time', 'Price', 'Commission', 'Swap', 'Profit']) + row(['Orders']) + '</table></html>'
  assert.throws(() => readTrades(empty), /Positions table in this MT5 report has no closed positions/)
  const styled = '<html><style>.time{}</style><title>Profit report</title><table>' + row(['Время', 'Символ']) + row(['1', '2']) + '</table></html>'
  assert.throws(() => readTrades(styled), /View, Languages, English/)
  const zip = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4]).buffer
  assert.throws(() => decode(zip), /ZIP file, such as an Excel workbook/)
  assert.throws(() => decode(new TextEncoder().encode('%PDF-1.7\n').buffer), /This is a PDF/)
  assert.throws(() => decode(Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1]).buffer), /old Excel workbook/)
})

test('a trade CSV with missing columns names them and lists what it has', async () => {
  const { readTrades } = await import('../lib/inputs.js')
  const { convertedRow } = await import('../app/trade-import.js')
  const cTrader = 'ID,Symbol,Opening Direction,Opening Time,Closing Time,Closing Quantity,Net USD\n1,XAUUSD,Buy,2026-01-05 09:00,2026-01-05 10:00,1,5.20\n'
  assert.throws(() => readTrades(cTrader), /no side, open time, close time, lots, net or profit columns\. Columns found: id, symbol, opening_direction, opening_time, closing_time, closing_quantity, net_usd\./)
  assert.throws(() => readTrades('id,open_time,close_time,symbol,side,lots\nA,2026-01-05 09:00,2026-01-05 10:00,XAUUSD,BUY,1\n'), /no net or profit column\./)
  // The template still reads.
  const ok = readTrades('id,open_time,close_time,symbol,side,lots,net\nA,2026-01-05 09:00,2026-01-05 10:00,XAUUSD,BUY,1,2\n')
  assert.equal(ok.length, 1)
  const csv = 'id,open_time\nTV-4,x\nTV-7,y'
  assert.equal(convertedRow('trades · Record 2 · Invalid lots.', csv), 'trades · Trade TV-7 · Invalid lots.')
  assert.equal(convertedRow('trades · Record 9 · Invalid lots.', csv), 'trades · Record 9 · Invalid lots.')
})

test('dates a spreadsheet rewrote are read when the file shows their order', async () => {
  const { readTrades } = await import('../lib/inputs.js')
  const head = 'id,open_time,close_time,symbol,side,lots,net\n'
  const dayFirst = readTrades(head + 'A,3/11/2025 9:00,3/11/2025 10:30,XAUUSD,BUY,1,2\nB,25/11/2025 14:00,25/11/2025 15:00,XAUUSD,SELL,1,-1\n')
  assert.equal(dayFirst[0].open, Date.UTC(2025, 10, 3, 9, 0))
  const monthFirst = readTrades(head + 'A,3/11/2025 9:00 AM,3/11/2025 1:30 PM,XAUUSD,BUY,1,2\nB,11/25/2025 2:00 PM,11/25/2025 3:00 PM,XAUUSD,SELL,1,-1\n', 480)
  assert.equal(monthFirst[0].open, Date.UTC(2025, 2, 11, 1, 0))
  assert.equal(monthFirst[0].t, Date.UTC(2025, 2, 11, 5, 30))
  assert.throws(() => readTrades(head + 'A,3/11/2025 9:00,4/11/2025 9:00,XAUUSD,BUY,1,2\n'), /could be day first or month first/)
  assert.throws(() => readTrades(head + 'A,25/11/2025 9:00,11/25/2025 9:00,XAUUSD,BUY,1,2\n'), /mix day-first and month-first/)
  assert.throws(() => readTrades(head + 'A,25/11/2025 9:00,25/11/2025 0:30 PM,XAUUSD,BUY,1,2\n'), /Record 1 · Invalid 12-hour time/)
  assert.equal(readTrades(head + 'A,25/11/2025 9:00:15.250,25/11/2025 10:00,XAUUSD,BUY,1,2\n')[0].open, Date.UTC(2025, 10, 25, 9, 0, 15, 250))
  // ISO dates are untouched.
  assert.equal(readTrades(head + 'A,2025-11-03 09:00,2025-11-03 10:00,XAUUSD,BUY,1,2\n')[0].open, Date.UTC(2025, 10, 3, 9, 0))
})

test('price files as data sites and exchanges write them', async () => {
  const { readMarket } = await import('../lib/files.js')
  const { chartSymbol } = await import('../app/trade-import.js')
  const days = Array.from({ length: 5 }, (_, i) => `2025-01-0${i + 2},10,11,9,10.5,10.5,100`)
  const yahoo = readMarket('Date,Open,High,Low,Close,Adj Close,Volume\n' + days.join('\n'), { symbol: 'SPY' })
  assert.equal(yahoo.step, 864e5)
  assert.equal(yahoo.bars[0].t, Date.UTC(2025, 0, 2))
  const t0 = Date.UTC(2025, 10, 3, 9)
  const ms = Array.from({ length: 4 }, (_, i) => `${t0 + i * 36e5},100,101,99,100.5,12,${t0 + i * 36e5 + 3599999},1,1,1,1,0`)
  assert.equal(readMarket(ms.join('\n'), { symbol: 'BTCUSDT' }).bars[1].t, t0 + 36e5)
  const us = ms.map(line => line.replace(/^(\d{13})/, '$1000'))
  assert.equal(readMarket(us.join('\n'), { symbol: 'BTCUSDT' }).step, 36e5)
  assert.throws(() => readMarket('1,2,3,4\n5,6,7,8\n', { symbol: 'X' }), /no header row/)
  const slash = Array.from({ length: 20 }, (_, i) => `${i + 3}/11/2025 9:00,10,11,9,10`)
  assert.equal(readMarket('time,open,high,low,close\n' + slash.join('\n'), { symbol: 'XAUUSD' }).bars[0].t, Date.UTC(2025, 10, 3, 9))
  const { timestamp } = await import('../lib/files.js')
  assert.throws(() => timestamp('2025-01-02'), /Use YYYY-MM-DD HH:mm/) // signals and trades stay strict
  const both = readMarket('date,timestamp,open,high,low,close\n2025-01-02,2025-01-02 09:00,1,2,0.5,1\n2025-01-02,2025-01-02 10:00,1,2,0.5,1\n', { symbol: 'XAUUSD' })
  assert.equal(both.step, 36e5)
  assert.equal(chartSymbol('XAUUSD_H1_202511030000_202512030000.csv'), 'XAUUSD')
  assert.equal(chartSymbol('EURUSD.r_M15_202511030000_202512030000.csv'), 'EURUSD.R')
  assert.equal(chartSymbol('BTCUSDT-1h-2025-11.csv'), 'BTCUSDT')
  assert.equal(chartSymbol('my-prices.csv'), null)
})

test('a signal CSV with missing columns names them; re-saved dates read', async () => {
  const { readSignals } = await import('../lib/inputs.js')
  assert.throws(() => readSignals('date,pair,action,price,sl,tp\n2026-01-05 09:00,XAUUSD,BUY,2650,2640,2670\n'), /no time, side, entry columns\. Columns found: date, pair, action, price, sl, tp\./)
  const head = 'id,time,symbol,side,entry,stop,target\n'
  const s = readSignals(head + 'A,3/1/2026 9:00,XAUUSD,BUY,2650,2640,2670\nB,15/1/2026 9:00,XAUUSD,SELL,2650,2660,2630\n').signals
  assert.equal(s[0].t, Date.UTC(2026, 0, 3, 9))
})
