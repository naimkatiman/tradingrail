// Trade lists from popular backtesters, turned into the closed-positions CSV that Checkup reads.
//
// Supported:
// - TradingView Strategy Tester, List of trades tab, Download (CSV). Two rows per trade: an
//   "Entry long/short" row and an "Exit long/short" row with the same Trade #. The profit column is
//   "Net P&L <currency>" in the current export and "Profit <currency>" in older ones; it is the
//   result after the commission set in the strategy's properties. The file does not name the
//   market, so the symbol comes from --symbol or from TradingView's download name
//   (<strategy>_<EXCHANGE>_<SYMBOL>_<date>.csv). Times are in the chart's time zone: pass --offset.
// - freqtrade backtesting results (the .json in user_data/backtest_results). Each trade's
//   profit_abs is after both fees. Times carry their own zone.
//
// Only the closed-trade facts are read: id, market, side, open and close time, size and net result.
// Nothing here guesses a stop, so the luck test and random-entry comparison still need signals.

// The ZIP reader lives in lib/zip.js, which needs node:zlib, so this module stays loadable in the browser.

const MINUS = /[\u2212\u2013]/g

export const ZIP_MESSAGE = 'Unzip it and pass the file inside.'

// Write a number with no exponent, since the CSV reader takes plain decimals only.
function plainNumber(value, name) {
  if (String(value ?? '').trim() === '') throw Error(`Missing ${name}.`)
  const n = Number(cleanNumber(value))
  if (!Number.isFinite(n)) throw Error(`Invalid ${name}.`)
  if (Math.abs(n) >= 1e21) throw Error(`The ${name} is too large.`)
  return n.toFixed(15).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '')
}

const cleanNumber = value => String(value ?? '').trim().replace(MINUS, '-').replace(/,(?=\d{3}(?:\D|$))/g, '')

function csvCell(value) {
  const s = String(value)
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}

// Entry and exit prices travel beside the CSV, never in it, so a report's digest does not change.
function fill(entry, exit) {
  const n = v => { const x = Number(cleanNumber(String(v ?? ''))); return Number.isFinite(x) && x > 0 ? x : null }
  const f = { entry: n(entry), exit: n(exit) }
  return f.entry || f.exit ? f : null
}

function toCsv(trades) {
  const header = 'id,open_time,close_time,symbol,side,lots,net'
  return [header, ...trades.map(t =>
    [t.id, t.open, t.close, t.symbol, t.side, t.lots, t.net].map(csvCell).join(','))].join('\n')
}

function headerLine(text) {
  return text.replace(/^\uFEFF/, '').trimStart().split(/\r?\n/, 1)[0] ?? ''
}

// pandas writes its row index as a first column with an empty name.
function namedIndex(text) {
  const clean = String(text).replace(/^\uFEFF/, '')
  return /^\s*[,;\t]/.test(clean) ? 'row' + clean.trimStart() : clean
}

/** Which kind of trade list this is, or null for files Checkup reads as they are. */
export function tradeListKind(text) {
  const start = String(text ?? '').replace(/^\uFEFF/, '').trimStart()
  if (start.startsWith('PK\u0003\u0004')) return 'zip'
  if (start.startsWith('{') || start.startsWith('[')) {
    try {
      const json = JSON.parse(start)
      if (json && typeof json.strategy === 'object' && json.strategy && !Array.isArray(json.strategy)) return 'freqtrade'
    } catch { return 'json' }
    return 'json'
  }
  const head = headerLine(start).toLowerCase()
  if (/trade\s*#/.test(head) && /\btype\b/.test(head) && /date\s*(?:\/|and)?\s*time/.test(head)) return 'tradingview'
  const cells = head.split(/[,;\t]/).map(c => c.trim().replace(/^"|"$/g, ''))
  if (['entrytime', 'exittime', 'pnl', 'size'].every(c => cells.includes(c))) return 'backtestingpy'
  if (['entry timestamp', 'exit timestamp', 'pnl', 'direction'].every(c => cells.includes(c))) return 'vectorbt'
  return null
}

/** Market symbol from TradingView's download name, for example "RSI_Strategy_BINANCE_BTCUSDT_2026-01-05.csv". */
/**
 * The market in a price file's usual name, for a file with no symbol column: TradingView's chart
 * export ("OANDA_XAUUSD, 60.csv"), MetaTrader 5's bar export ("XAUUSD_H1_202511030000_202512030000.csv")
 * or a Binance download ("BTCUSDT-1h-2025-11.csv"). The browser app and the command line share it.
 */
export function chartSymbol(name) {
  const base = String(name ?? '').split(/[\\/]/).pop()
  const mt5 = /^([A-Za-z0-9.!#_-]{2,24}?)_(?:M\d{1,2}|H\d{1,2}|D1|W1|MN1)_\d{12}_\d{12}\.(?:csv|txt)$/i.exec(base)
  if (mt5) return mt5[1].toUpperCase()
  const binance = /^([A-Z0-9]{4,20})-(?:\d+[smhdwM]|1mo)-\d{4}-\d{2}(?:-\d{2})?\.csv$/.exec(base)
  if (binance) return binance[1]
  return /^(?:[A-Z0-9]+_)*([A-Z0-9.!]{2,24}), ?\w+(?:[ _(][^,]*)?\.(?:csv|txt)$/i.exec(base)?.[1].toUpperCase().replace(/!.*$/, '') ?? null
}

export function symbolFromFilename(name) {
  const base = String(name ?? '').split(/[\\/]/).pop().replace(/\.(csv|txt)$/i, '')
  const parts = base.split('_')
  for (let i = parts.length - 2; i >= 1; i--) {
    if (/^[A-Z][A-Z0-9]{1,15}$/.test(parts[i - 1]) && /^[A-Z0-9][A-Z0-9.!-]{1,23}$/.test(parts[i]) &&
        /^\d{4}-\d{2}-\d{2}/.test(parts.slice(i + 1).join('_'))) {
      return parts[i].replace(/[!].*$/, '')
    }
  }
  return null
}

function pick(row, patterns) {
  for (const p of patterns) {
    const key = Object.keys(row).find(k => p.test(k))
    if (key) return key
  }
  return null
}

function tradingview(rows, { symbol, filename }) {
  const market = symbol || symbolFromFilename(filename)
  if (!market) throw Error('A TradingView list of trades does not name the market. Give the symbol, for example --symbol BTCUSDT.')
  const sample = rows[0] ?? {}
  const idKey = pick(sample, [/^trade_#$/, /^trade/])
  const typeKey = pick(sample, [/^type$/])
  const timeKey = pick(sample, [/^date_time$/, /^date_and_time$/, /^date/, /time/])
  const signalKey = pick(sample, [/^signal$/])
  const profitKey = pick(sample, [/^net_p&l(?!_%)/, /^profit(?!_%)/, /^p&l(?!_%)/])
  const sizeKey = pick(sample, [/^position_size_\(qty\)$/, /^contracts$/, /^qty$/, /^quantity$/, /^position_size(?!.*value)/])
  const priceKey = pick(sample, [/^price/])
  if (!idKey || !typeKey || !timeKey || !profitKey) {
    throw Error('Expected Trade #, Type, Date/Time and Net P&L (or Profit) columns from the List of trades tab.')
  }
  const byId = new Map()
  for (const row of rows) {
    const id = String(row[idKey]).trim()
    const type = String(row[typeKey]).trim().toLowerCase()
    const m = /^(entry|exit)\s+(long|short)$/.exec(type)
    if (!m) throw Error(`Trade ${id}: unknown Type "${row[typeKey]}". Expected Entry long, Exit long, Entry short or Exit short.`)
    const trade = byId.get(id) ?? { id, side: m[2] === 'long' ? 'BUY' : 'SELL' }
    trade[m[1]] = row
    byId.set(id, trade)
  }
  const trades = []
  let open = 0
  for (const t of byId.values()) {
    if (!t.entry || !t.exit) throw Error(`Trade ${t.id} needs both an entry row and an exit row.`)
    if (signalKey && /^open$/i.test(String(t.exit[signalKey]).trim())) { open++; continue }
    const lots = sizeKey ? cleanNumber(t.entry[sizeKey] || t.exit[sizeKey]) : '1'
    trades.push({ id: 'TV-' + t.id, open: t.entry[timeKey], close: t.exit[timeKey], symbol: market,
      side: t.side, lots: lots || '1', net: cleanNumber(t.exit[profitKey] || t.entry[profitKey]),
      fill: priceKey ? fill(t.entry[priceKey], t.exit[priceKey]) : null })
  }
  if (!trades.length) throw Error('No closed trades in this TradingView list.')
  return { trades, skipped: open, note: open === 1 ? '1 trade still open at the end of the test was left out.' : open ? `${open} trades still open at the end of the test were left out.` : '' }
}

const pandasTime = value => {
  const s = String(value ?? '').trim()
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s + ' 00:00:00' : s.replace(/(\d{2}:\d{2}:\d{2})\.\d{4,}/, (m, hms) => hms + m.slice(hms.length, hms.length + 4))
}

// backtesting.py: stats['_trades'].to_csv(). Size is signed: negative for a short. PnL is after
// the commission the Backtest was given. No market column, so the symbol is needed.
function backtestingpy(rows, { symbol }) {
  if (!symbol) throw Error('A backtesting.py trade list does not name the market. Give the symbol, for example --symbol SPY.')
  const trades = rows.map((r, i) => {
    const size = String(r.size ?? '').trim() === '' ? NaN : Number(cleanNumber(r.size))
    if (!Number.isFinite(size) || size === 0) throw Error(`Trade ${i + 1} has no Size.`)
    return { id: 'BT-' + (i + 1), open: pandasTime(r.entrytime), close: pandasTime(r.exittime), symbol,
      side: size > 0 ? 'BUY' : 'SELL', lots: plainNumber(Math.abs(size), 'Size'), net: plainNumber(r.pnl, 'PnL'),
      fill: fill(r.entryprice, r.exitprice) }
  })
  if (!trades.length) throw Error('No trades in this backtesting.py list.')
  return { trades, skipped: 0, note: '' }
}

// vectorbt: pf.trades.records_readable.to_csv(). PnL is after entry and exit fees. "Column" holds
// the market when the portfolio has several; otherwise the symbol is needed.
function vectorbt(rows, { symbol }) {
  const columns = new Set(rows.map(r => String(r.column ?? '').trim()))
  if (columns.size > 1 && (symbol || [...columns].some(c => !/^[A-Z0-9][A-Z0-9._/-]{1,23}$/.test(c) || !/[A-Z]/.test(c)))) {
    throw Error(`This vectorbt list holds ${columns.size} portfolio columns, such as a parameter sweep. Export one column, for example pf[col].trades.records_readable.`)
  }
  let open = 0
  const trades = []
  rows.forEach((r, i) => {
    if (/^open$/i.test(String(r.status ?? '').trim())) { open++; return }
    // A single series exports its own name (often "Close"), so only an upper-case ticker counts.
    const column = String(r.column ?? '').trim()
    const market = symbol || (/^[A-Z0-9][A-Z0-9._/-]{1,23}$/.test(column) && /[A-Z]/.test(column) ? column : null)
    if (!market) throw Error('This vectorbt trade list does not name the market. Give the symbol, for example --symbol BTCUSDT.')
    trades.push({ id: 'VBT-' + String(r.exit_trade_id ?? r.trade_id ?? i + 1).trim(), open: pandasTime(r.entry_timestamp),
      close: pandasTime(r.exit_timestamp), symbol: market, side: /^short$/i.test(String(r.direction).trim()) ? 'SELL' : 'BUY',
      lots: plainNumber(String(r.size ?? '').replace(/^\s*-/, ''), 'Size'), net: plainNumber(r.pnl, 'PnL'),
      fill: fill(r.avg_entry_price, r.avg_exit_price) })
  })
  if (!trades.length) throw Error('No closed trades in this vectorbt list.')
  return { trades, skipped: open, note: open === 1 ? '1 open trade was left out.' : open ? `${open} open trades were left out.` : '' }
}

function freqtrade(json, { strategy }) {
  const names = Object.keys(json.strategy)
  if (!names.length) throw Error('This freqtrade result holds no strategy.')
  // Several strategies with only one that closed any trades: that one is the one to read.
  const traded = names.filter(n => Array.isArray(json.strategy[n]?.trades) && json.strategy[n].trades.some(t => t && !t.is_open))
  const name = strategy ?? (names.length === 1 ? names[0] : traded.length === 1 ? traded[0] : null)
  if (!name && !traded.length) throw Error(`None of the ${names.length} strategies in this freqtrade result (${names.join(', ')}) closed a trade.`)
  if (!name) throw Error(`This freqtrade result holds ${names.length} strategies (${names.join(', ')})${traded.length && traded.length < names.length ? `, and ${traded.join(', ')} closed trades` : ''}. Choose one with --strategy.`)
  const picked = !strategy && names.length > 1 ? `${names.filter(n => n !== name).join(', ')} closed no trades, so ${name} was read.` : ''
  const result = Object.hasOwn(json.strategy, name) ? json.strategy[name] : null
  if (!result) throw Error(`No strategy named ${name}. This file holds ${names.join(', ')}.`)
  if (!Array.isArray(result.trades)) throw Error('Expected a trades list in the freqtrade result.')
  const trades = result.trades.map((t, i) => {
    if (t.is_open) return null
    const id = 'FT-' + (i + 1)
    for (const k of ['pair', 'open_date', 'close_date', 'amount', 'profit_abs']) {
      if (t[k] === undefined || t[k] === null) throw Error(`Trade ${i + 1} has no ${k}.`)
    }
    return { id, open: t.open_date, close: t.close_date, symbol: String(t.pair).split(':')[0],
      side: t.is_short ? 'SELL' : 'BUY', lots: plainNumber(t.amount, 'amount'), net: plainNumber(t.profit_abs, 'profit_abs'),
      fill: fill(t.open_rate, t.close_rate) }
  })
  const closed = trades.filter(Boolean)
  if (!closed.length) throw Error('No closed trades in this freqtrade result.')
  const open = trades.length - closed.length
  const left = open === 1 ? '1 open trade was left out.' : open ? `${open} open trades were left out.` : ''
  return { trades: closed, skipped: open, strategy: name, note: [picked, left].filter(Boolean).join(' ') }
}

/**
 * Turn a backtester's trade list into the closed-positions CSV. Returns null when the file is
 * already a CSV or statement that Checkup reads directly.
 * @param {string} text
 * @param {{symbol?:string, filename?:string, strategy?:string}} [options]
 * @param {(text:string)=>Array<Record<string,string>>} [table] CSV reader (lib/files.js table)
 */
export function convertTradeList(text, options = {}, table) {
  const kind = tradeListKind(text)
  if (!kind) return null
  if (kind === 'zip') throw Error('This is a ZIP file. ' + ZIP_MESSAGE)
  if (kind === 'json') throw Error('This JSON is not a freqtrade backtest result. Pass the backtest-result-*.json file, not .last_result.json or a .meta.json.')
  let out
  if (kind === 'freqtrade') out = freqtrade(JSON.parse(String(text).replace(/^\uFEFF/, '')), options)
  else {
    if (typeof table !== 'function') throw Error('A CSV reader is required for trade lists.')
    const rows = table(namedIndex(text), 100000)
    out = kind === 'tradingview' ? tradingview(rows, options) : kind === 'backtestingpy' ? backtestingpy(rows, options) : vectorbt(rows, options)
  }
  const fills = Object.fromEntries(out.trades.filter(t => t.fill).map(t => [t.id, t.fill]))
  const markets = [...new Set(out.trades.map(t => t.symbol))]
  return { kind, csv: toCsv(out.trades), trades: out.trades.length, skipped: out.skipped, strategy: out.strategy, note: out.note, fills,
    market: markets.length === 1 ? markets[0] : null }
}

export const TRADE_LIST_LABELS = { tradingview: 'TradingView list of trades', freqtrade: 'freqtrade backtest result',
  backtestingpy: 'backtesting.py trade list', vectorbt: 'vectorbt trade list' }
