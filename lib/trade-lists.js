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

const MINUS = /[\u2212\u2013]/g

export const ZIP_MESSAGE = 'This is a zip file. Unzip it and pass the file inside (a freqtrade .zip holds the backtest .json).'

// Write a number with no exponent, since the CSV reader takes plain decimals only.
function plainNumber(value, name) {
  const n = Number(value)
  if (!Number.isFinite(n)) throw Error(`Invalid ${name}.`)
  if (Math.abs(n) >= 1e21) throw Error(`The ${name} is too large.`)
  return n.toFixed(15).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '')
}

const cleanNumber = value => String(value ?? '').trim().replace(MINUS, '-').replace(/,(?=\d{3}(?:\D|$))/g, '')

function csvCell(value) {
  const s = String(value)
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}

function toCsv(trades) {
  const header = 'id,open_time,close_time,symbol,side,lots,net'
  return [header, ...trades.map(t =>
    [t.id, t.open, t.close, t.symbol, t.side, t.lots, t.net].map(csvCell).join(','))].join('\n')
}

function headerLine(text) {
  return text.replace(/^\uFEFF/, '').trimStart().split(/\r?\n/, 1)[0] ?? ''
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
  return null
}

/** Market symbol from TradingView's download name, for example "RSI_Strategy_BINANCE_BTCUSDT_2026-01-05.csv". */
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
      side: t.side, lots: lots || '1', net: cleanNumber(t.exit[profitKey] || t.entry[profitKey]) })
  }
  if (!trades.length) throw Error('No closed trades in this TradingView list.')
  return { trades, skipped: open, note: open ? `${open} trade still open at the end of the test was left out.` : '' }
}

function freqtrade(json, { strategy }) {
  const names = Object.keys(json.strategy)
  if (!names.length) throw Error('This freqtrade result holds no strategy.')
  const name = strategy ?? (names.length === 1 ? names[0] : null)
  if (!name) throw Error(`This freqtrade result holds ${names.length} strategies (${names.join(', ')}). Choose one with --strategy.`)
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
      side: t.is_short ? 'SELL' : 'BUY', lots: plainNumber(t.amount, 'amount'), net: plainNumber(t.profit_abs, 'profit_abs') }
  })
  const closed = trades.filter(Boolean)
  if (!closed.length) throw Error('No closed trades in this freqtrade result.')
  const open = trades.length - closed.length
  return { trades: closed, skipped: open, strategy: name, note: open ? `${open} open trade was left out.` : '' }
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
  if (kind === 'zip') throw Error(ZIP_MESSAGE)
  if (kind === 'json') throw Error('This JSON is not a freqtrade backtest result. Pass the backtest-result-*.json file, not .last_result.json or a .meta.json.')
  let out
  if (kind === 'freqtrade') out = freqtrade(JSON.parse(String(text).replace(/^\uFEFF/, '')), options)
  else {
    if (typeof table !== 'function') throw Error('A CSV reader is required for TradingView lists.')
    out = tradingview(table(String(text).replace(/^\uFEFF/, ''), 100000), options)
  }
  return { kind, csv: toCsv(out.trades), trades: out.trades.length, skipped: out.skipped, strategy: out.strategy, note: out.note }
}

export const TRADE_LIST_LABELS = { tradingview: 'TradingView list of trades', freqtrade: 'freqtrade backtest result' }
