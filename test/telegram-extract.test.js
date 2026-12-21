import test from 'node:test'
import assert from 'node:assert/strict'
import { extractTelegram, extractedCsv } from '../lib/telegram-extract.js'
import { readSignals } from '../lib/inputs.js'
import { callMcpTool } from '../mcp.js'

const base = Date.UTC(2026, 0, 5, 2) / 1000
const exportOf = (...texts) => JSON.stringify({ name: 'Synthetic', messages: texts.map((text, i) => ({ id: 10 + i, type: 'message', date_unixtime: String(base + i * 60), text })) })

test('reads the common multi-line formats signal channels post', () => {
  const { rows, considered } = extractTelegram(exportOf(
    'BUY XAUUSD @ 2640 SL 2630 TP 2660',
    ['🔥 GOLD BUY NOW 2641\n', { type: 'bold', text: 'SL: 2633' }, '\nTP1: 2648\nTP2: 2655\nTP3: 2670'],
    'XAUUSD SELL LIMIT 2660\nStop loss 2668\nTake profit 2645',
    'BUY US30 @ 39000 SL 38900 TP 39200',
    'sell eur/usd 1.0450 sl 1.0480 tp 1.0400'
  ))
  assert.equal(considered, 5)
  assert.deepEqual(rows.map(r => [r.symbol, r.side, r.kind, r.entry, r.stop, r.target]), [
    ['XAUUSD', 'BUY', 'market', 2640, 2630, 2660],
    ['XAUUSD', 'BUY', 'market', 2641, 2633, 2648],
    ['XAUUSD', 'SELL', 'limit', 2660, 2668, 2645],
    ['US30', 'BUY', 'market', 39000, 38900, 39200],
    ['EURUSD', 'SELL', 'market', 1.045, 1.048, 1.04]
  ])
  assert.equal(rows[1].note, 'TP1 of 3')
})

test('never guesses silently: zones, replies, missing parts and bad geometry are counted', () => {
  const text = JSON.stringify({ messages: [
    { id: 1, type: 'message', date_unixtime: String(base), text: 'GOLD BUY 2640-2636 SL 2630 TP 2650' },
    { id: 2, type: 'message', date_unixtime: String(base + 60), reply_to_message_id: 1, text: 'BUY GOLD 2650 SL 2640 TP 2660' },
    { id: 3, type: 'message', date_unixtime: String(base + 120), text: 'BUY now 2642 sl 2635 tp 2650' },
    { id: 4, type: 'message', date_unixtime: String(base + 180), text: 'SELL XAUUSD 2640 SL 2630 TP 2620' },
    { id: 5, type: 'message', date_unixtime: String(base + 240), text: 'BUY XAUUSD 2640 TP 2650' },
    { id: 6, type: 'message', date_unixtime: String(base + 300), text: 'Morning all, no trades today' }
  ] })
  const strict = extractTelegram(text)
  assert.equal(strict.rows.length, 0)
  assert.equal(strict.considered, 5)
  assert.deepEqual(Object.fromEntries(Object.entries(strict.skipped).filter(([, n]) => n)), { zone: 1, reply: 1, noSymbol: 1, geometry: 1, noStop: 1 })
  const chosen = extractTelegram(text, { symbol: 'XAUUSD', zone: 'mid' })
  assert.deepEqual(chosen.rows.map(r => [r.id, r.entry]), [['1', 2638], ['3', 2642]])
  assert.equal(extractTelegram(text, { zone: 'first' }).rows[0].entry, 2640)
})

test('the last take profit can be scored instead of the first', () => {
  const { rows } = extractTelegram(exportOf('BUY XAUUSD 2641 SL 2633 TP1 2648 TP2 2655 TP3 2670'), { target: 'last' })
  assert.equal(rows[0].target, 2670)
  assert.equal(rows[0].note, 'TP3 of 3')
})

test('extracted CSV loads through the strict signal reader unchanged', () => {
  const { rows } = extractTelegram(exportOf('BUY XAUUSD @ 2640 SL 2630 TP 2660', 'SELL XAUUSD 2660 SL 2668 TP 2645'))
  const { signals } = readSignals(extractedCsv(rows))
  assert.equal(signals.length, 2)
  assert.deepEqual(signals.map(s => [s.id, s.dir, s.entry, s.stop, s.target]), [['10', 1, 2640, 2630, 2660], ['11', -1, 2660, 2668, 2645]])
})

test('MCP tool returns rows, reasons and a CSV the audit accepts', async () => {
  const out = await callMcpTool('extract_telegram_signals', { text: exportOf('BUY XAUUSD @ 2640 SL 2630 TP 2660', 'GOLD BUY 2640-2636 SL 2630 TP 2650') })
  assert.equal(out.extracted, 1)
  assert.deepEqual(out.skipped, { 'entry is a zone, not one price': 1 })
  assert.match(out.signalsCsv, /^id,time,symbol,side,kind,entry,stop,target,expires,edited,note\n10,/)
})
