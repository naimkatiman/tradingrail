// The import form's trade-list step, kept apart from main.js so a test can run the browser's own
// path. TradingView's download name names the market first; the form's Symbol field is for files
// that name none.
import { table } from '../lib/files.js'
import { convertTradeList, symbolFromFilename } from '../lib/trade-lists.js'

// The trade-list reader is shared with the command line, so its two command-line hints are
// reworded for the import form.
/**
 * The market in a price file's usual name: TradingView's chart export ("OANDA_XAUUSD, 60.csv"),
 * MetaTrader 5's bar export ("XAUUSD_H1_202511030000_202512030000.csv") or a Binance download
 * ("BTCUSDT-1h-2025-11.csv").
 */
export function chartSymbol(name) {
  const base = String(name ?? '').split(/[\\/]/).pop()
  const mt5 = /^([A-Za-z0-9.!#_-]{2,24}?)_(?:M\d{1,2}|H\d{1,2}|D1|W1|MN1)_\d{12}_\d{12}\.(?:csv|txt)$/i.exec(base)
  if (mt5) return mt5[1].toUpperCase()
  const binance = /^([A-Z0-9]{4,20})-(?:\d+[smhdwM]|1mo)-\d{4}-\d{2}(?:-\d{2})?\.csv$/.exec(base)
  if (binance) return binance[1]
  return /^(?:[A-Z0-9]+_)*([A-Z0-9.!]{2,24}), ?\w+(?:[ _(][^,]*)?\.(?:csv|txt)$/i.exec(base)?.[1].toUpperCase().replace(/!.*$/, '') ?? null
}

/** A row error in a converted list names the backtester's own trade, not the converted CSV's row. */
export function convertedRow(message, csv) {
  return message.replace(/\bRecord (\d+) · /, (all, n) => {
    let id
    try { id = table(String(csv))[n - 1]?.id } catch { id = null }
    return id ? `Trade ${id} · ` : all
  })
}

export function tradeList(text,symbol,filename){
  try {return convertTradeList(text,{symbol:symbolFromFilename(filename)||symbol,filename},table)}
  catch(err){
    if(/does not name the market/.test(err.message))throw Error('This TradingView list does not name the market, and its file name does not either. Enter it under Clock and price settings, Symbol if missing.')
    if(/--strategy/.test(err.message))throw Error(err.message.replace(/ Choose one with --strategy\.$/,' Run the backtest for one strategy and import that result.'))
    throw err
  }
}
