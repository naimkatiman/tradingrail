// The import form's trade-list step, kept apart from main.js so a test can run the browser's own
// path. TradingView's download name names the market first; the form's Symbol field is for files
// that name none.
import { table } from '../lib/files.js'
import { convertTradeList, symbolFromFilename, chartSymbol } from '../lib/trade-lists.js'

// Kept here too, so the app and its tests import one place for the import form's helpers.
export { chartSymbol }

// The trade-list reader is shared with the command line, so its two command-line hints are
// reworded for the import form.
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
