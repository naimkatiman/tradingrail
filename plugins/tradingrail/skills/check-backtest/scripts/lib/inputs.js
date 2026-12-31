import { fromSlash, mapRows, number, sideOf, slashOrder, symbolOf, table, timestamp } from './files.js'
import { isMt4Statement, mt4Positions } from './detailed-statement.js'

function uniqueId(set, value, i) {
  const id = String(value ?? i + 1).trim()
  if (!/^[a-zA-Z0-9._-]{1,64}$/.test(id)) throw Error('Use a short alphanumeric ID without spaces.')
  if (set.has(id)) throw Error('Duplicate identifier. Keep only one version per ID.')
  set.add(id)
  return id
}

function buildSignal(r, i, ids, offset) {
  const id = uniqueId(ids, r.id, i)
  const symbol = symbolOf(r.symbol ?? r.pair)
  const t = timestamp(r.time ?? r.published_at, offset)
  const dir = sideOf(r.side)
  const kind = String(r.kind || 'market').toLowerCase()
  if (!['market','stop','limit'].includes(kind)) throw Error('Use market, stop or limit for the order kind.')
  const entry = number(r.entry, 'entry', 1e-10)
  const stop = number(r.stop ?? r.sl, 'stop', 1e-10)
  const target = number(r.target ?? r.tp, 'target', 1e-10)
  if (dir * (entry - stop) <= 0 || dir * (target - entry) <= 0) throw Error('Entry must be between a protective stop and a profitable target.')
  const until = r.expires ? timestamp(r.expires, offset) : null
  if (until !== null && until <= t) throw Error('Expiry must follow the signal.')
  const edited = String(r.edited ?? '').toLowerCase()
  if (!['','true','false','1','0'].includes(edited)) throw Error('Use true or false for edited.')
  return { id, t, symbol, dir, kind, entry, stop, target, until, edited: ['true','1'].includes(edited) }
}

const SIGNAL_COLUMNS = [['time', ['time', 'published_at']], ['symbol', ['symbol', 'pair']], ['side', ['side']],
  ['entry', ['entry']], ['stop', ['stop', 'sl']], ['target', ['target', 'tp']]]

export function readSignals(text, offset = 0) {
  const ids = new Set()
  const rows = table(text, 5000)
  const keys = new Set(Object.keys(rows[0] ?? {}))
  const missing = SIGNAL_COLUMNS.filter(([, names]) => !names.some(k => keys.has(k))).map(([label]) => label)
  if (missing.length) throw Error(`This signal CSV has no ${missing.join(', ')} column${missing.length > 1 ? 's' : ''}. Columns found: ${[...keys].slice(0, 12).join(', ')}${keys.size > 12 ? ', …' : ''}. Name them as in the CSV example (id, time, symbol, side, entry, stop, target), or turn a Telegram export into one first.`)
  // Dates a spreadsheet rewrote are read when the file shows their order, as for trades.
  const timeKey = keys.has('time') ? 'time' : 'published_at'
  const order = slashOrder(rows.flatMap(r => [r[timeKey], r.expires]))
  if (order) mapRows(rows, r => { r[timeKey] = fromSlash(r[timeKey], order); if (r.expires) r.expires = fromSlash(r.expires, order) })
  const signals = mapRows(rows, (r, i) => buildSignal(r, i, ids, offset))
  return { signals: signals.sort((a,b) => a.t - b.t), skipped: 0 }
}

// Only a complete single-target template is accepted. No guesses from prose,
// screenshots, replies to older messages or ambiguous entry zones.
export function readTelegram(text) {
  const json = JSON.parse(text)
  const messages = json.messages
  if (!Array.isArray(messages) || messages.length > 50000) throw Error('Choose one Telegram Desktop chat export with at most 50,000 messages.')
  const signals = [], ids = new Set()
  const template = /^(BUY|SELL)(?: (LIMIT|STOP|MARKET))? ([A-Z0-9._/-]+) (?:@ ?|ENTRY[ :]+)?([\d.]+) SL[ :]+([\d.]+) TP[ :]+([\d.]+)$/i
  for (const m of messages) {
    if (m?.type !== 'message' || m.reply_to_message_id || !m.date_unixtime || !m.id) continue
    const raw = Array.isArray(m.text) ? m.text.map(x => typeof x === 'string' ? x : x?.text ?? '').join('') : m.text
    if (typeof raw !== 'string' || raw.length > 512) continue
    const match = template.exec(raw.trim().replace(/\s+/g, ' '))
    if (!match) continue
    const [, side, kind, symbol, entry, stop, target] = match
    const signal = buildSignal({ id: m.id, time: m.date_unixtime, side, kind, symbol, entry, stop, target,
      edited: Boolean(m.edited || m.edited_unixtime) }, signals.length, ids, 0)
    signals.push(signal)
    if (signals.length > 5000) throw Error('Limit the export to 5000 signals.')
  }
  if (!signals.length) throw Error('No complete single-target signals. Try BUY XAUUSD @ 2500 SL 2490 TP 2520, or turn the export into a signal CSV to check: in the app, Telegram format, Make a signal CSV; on the command line, tradingrail telegram result.json.')
  return { signals: signals.sort((a,b) => a.t - b.t), skipped: messages.length - signals.length }
}

function positionsFromHtml(text) {
  // Treat HTML as text. Never insert the broker report into a document or
  // fetch its resources. Recognise the English Positions table only.
  let keys, deals = false, english = false
  const records = []
  for (const chunk of text.split(/<\/tr\s*>/i)) {
    const cells = chunk.split(/<t[dh]\b[^>]*>/i).slice(1).map(cell =>
      cell.split(/<\/t[dh]\s*>/i, 1)[0].replace(/<[^>]*>/g, '').replace(/&nbsp;|&#160;|\u00a0/gi, ' ').trim())
    if (!cells.length) continue
    if (keys && /^(orders|deals|open positions|working orders|results|balance)\b/i.test(cells[0])) break
    if (!keys) {
      const headers = cells.map(c => c.toLowerCase().replace(/[ /]+/g, '_'))
      // History saved in Deals mode lists each fill, with Deal and Direction in place of Position.
      if (['deal','symbol','direction','profit'].every(k => headers.includes(k))) deals = true
      if (headers.some(h => ['time','symbol','profit','ticket','volume'].includes(h))) english = true
      if (!['position','symbol','volume','profit','type'].every(k => headers.includes(k))) continue
      const indices = headers.map((c, i) => c === 'time' ? i : -1).filter(i => i >= 0)
      if (indices.length !== 2) throw Error('Expected both opening and closing Time columns in Positions.')
      keys = headers
      keys[indices[0]] = 'open_time'
      keys[indices[1]] = 'close_time'
    } else {
      if (!cells.some(Boolean)) continue
      if (cells.length < keys.length) throw Error('Incomplete MT5 positions table. Use a closed positions CSV.')
      const record = Object.fromEntries(keys.map((k,i) => [k,cells[i]]))
      for (const k of ['volume','profit','swap','commission','fee','s_l']) {
        if (record[k]) record[k] = record[k].replace(/ (?=\d{3}(?: |\.|$))/g,'')
      }
      records.push(record)
    }
    if (records.length > 50000) throw Error('Limit the statement to 50000 positions.')
  }
  if (!records.length && keys) throw Error('The Positions table in this MT5 report has no closed positions. Check the period you chose in the History tab, then save the report again.')
  if (!records.length && deals) throw Error('This MT5 report lists deals, not positions. In the History tab, right-click, choose Positions, then save the report again (Report, HTML).')
  if (!records.length && english) throw Error('No MT5 Positions table or MT4 Detailed Statement found. Save the closed positions from the History tab (MT5) or Account History (MT4), or use the CSV template.')
  if (!records.length) throw Error('No English MT5 Positions table or MT4 Detailed Statement found. Reports in other languages are not read yet: in MetaTrader choose View, Languages, English, restart it and save the report again.')
  return records
}

// Name every missing column at once, with the columns that are there, before any row is read.
// Otherwise a missing open time shows up as a date error on record 1.
const TRADE_COLUMNS = [['symbol', ['symbol']], ['side', ['side', 'type']], ['open time', ['open_time', 'opened_at']],
  ['close time', ['close_time', 'closed_at']], ['lots', ['lots', 'volume']], ['net or profit', ['net', 'profit']]]
function missingColumns(rows) {
  const keys = new Set(Object.keys(rows[0] ?? {}))
  const missing = TRADE_COLUMNS.filter(([, names]) => !names.some(k => keys.has(k))).map(([label]) => label)
  if (!missing.length) return
  const found = [...keys].slice(0, 12).join(', ') + (keys.size > 12 ? ', …' : '')
  throw Error(`This CSV has no ${missing.join(', ')} column${missing.length > 1 ? 's' : ''}. Columns found: ${found}. Name them as in the CSV template (id, open_time, close_time, symbol, side, lots, net), or choose one of the supported reports.`)
}

// Dates a spreadsheet rewrote are read when the whole file shows their order.
// Only the columns readTrades uses count, and each rewrite names its record.
function spreadsheetDates(rows) {
  const openKey = r => 'open_time' in r ? 'open_time' : 'opened_at'
  const closeKey = r => 'close_time' in r ? 'close_time' : 'closed_at'
  const order = slashOrder(rows.flatMap(r => [r[openKey(r)], r[closeKey(r)]]))
  if (!order) return
  mapRows(rows, r => { for (const k of [openKey(r), closeKey(r)]) if (k in r) r[k] = fromSlash(r[k], order) })
}

export function readTrades(text, offset = 0) {
  const html = text.trimStart().startsWith('<') && /<tr\b/i.test(text)
  const raw = html ? (isMt4Statement(text) ? mt4Positions(text) : positionsFromHtml(text)) : table(text, 50000)
  if (!html) { missingColumns(raw); spreadsheetDates(raw) }
  const ids = new Set()
  const trades = mapRows(raw, (r, i) => {
    const id = uniqueId(ids, r.id ?? r.position ?? r.ticket, i)
    const symbol = symbolOf(r.symbol)
    const dir = sideOf(r.side ?? r.type)
    const open = timestamp(r.open_time ?? r.opened_at, offset)
    const t = timestamp(r.close_time ?? r.closed_at, offset)
    if (open > t) throw Error('Close precedes open.')
    const lots = number(r.lots ?? r.volume, 'lots', 1e-9, 1e12)
    const stop = r.sl ?? r.stop ?? r.s_l
    const hasStop = stop === undefined ? null : Boolean(stop && number(stop, 'stop', 0) > 0)
    const extras = ['commission','swap','fee']
    if ('net' in r && ('profit' in r || extras.some(k => k in r))) throw Error('Supply net alone or profit plus signed charges, never both.')
    const position = { id, symbol, dir, open, t, lots, hasStop }
    if ('net' in r) return { ...position, net:number(r.net,'net') }
    const profit = number(r.profit,'profit')
    const charge = key => r[key] == null || r[key] === '' ? null : number(r[key],key)
    const charges = { commission:charge('commission'), swap:charge('swap'), fee:charge('fee') }
    if (extras.every(k => charges[k] === null)) return { ...position, net:profit }
    // Keep the original summation order and distinguish missing fields from reported zero.
    const net = profit + extras.reduce((sum,k) => sum + (charges[k] ?? 0),0)
    return { ...position, net, charges }
  })
  return trades.sort((a,b) => a.t - b.t)
}

export function readEquity(text, offset = 0) {
  let last = -Infinity
  const points = mapRows(table(text, 50000), r => {
    const t = timestamp(r.time, offset)
    if (t <= last) throw Error('Enter equity observations in strictly increasing order.')
    last = t
    const balance = number(r.balance, 'balance')
    const equity = number(r.equity, 'equity')
    const flow = number(r.flow ?? 0, 'flow')
    return { t, balance, equity, flow }
  })
  if (points.length < 2 || points[0].equity <= 0 || points[0].balance <= 0 || points[0].flow !== 0) {
    throw Error('Start with positive balance and equity, zero flow and at least two observations.')
  }
  return points
}
