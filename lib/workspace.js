import { readMarket } from './files.js'
import { readEquity, readSignals, readTelegram, readTrades } from './inputs.js'
import { strategySignals, settings } from './proof.js'
import { study, summary } from './research.js'
import { journal, copyRisk } from './portfolio.js'

export const views = ['signals','lab','journal','risk','replay']

// One atomic replacement. Never carry a previous market or sample into a new import.
export function loadFiles(files, options = {}) {
  const offset = options.offset ?? 0
  const read = (key, fn) => {
    if (files[key] == null) return null
    try { return fn(files[key]) }
    catch (err) { throw Error(key + ' · ' + err.message) }
  }
  const market = read('prices', text => readMarket(text,options))
  const batch = read('signals', text => text.trimStart().startsWith('{') ? readTelegram(text) : readSignals(text,offset))
  const signals = batch?.signals ?? []
  const trades = read('trades', text => readTrades(text,offset,options.symbol)) ?? []
  const equity = read('equity', text => readEquity(text,offset)) ?? []
  if (!market && !trades.length && !equity.length && !signals.length) throw Error('Choose at least one input file.')
  if (signals.length && !market) throw Error('Add prices to replay signals. For a strategy backtest, prices alone are enough.')
  if (signals.length && !signals.some(s => s.symbol === market.symbol)) throw Error('No signal matches the price file symbol. Use one exact symbol across both files.')
  return { market, signals, skipped:batch?.skipped ?? 0, trades, equity, demo:false }
}

export function available(data) {
  return {
    signals:Boolean(data.market && data.signals.length),
    lab:Boolean(data.market && (data.market.step || data.signals.length)),
    journal:Boolean(data.trades.length),
    risk:Boolean(data.equity.length),
    replay:Boolean(data.market)
  }
}

export function analyze(view, data, controls = {}, practice = null) {
  if (!available(data)[view]) throw Error('Supply the required files for this view.')
  if (view === 'journal') return journal(data.trades)
  if (view === 'risk') return copyRisk(data.equity)
  if (view === 'replay') {
    if (!practice) throw Error('Start a practice session.')
    return { ...practice, summary:summary(practice.history) }
  }
  const useRules = view === 'lab' && controls.rule && controls.rule !== 'import'
  const signals = useRules ? strategySignals(data.market,controls) : data.signals
  if (!useRules && !signals.length) throw Error('Select a built-in strategy or add a signals file.')
  const opts = settings(controls.costs)
  const results = study(signals,data.market,opts,controls.fraction,controls.riskPct)
  return { ...results, inputs:signals, skipped:useRules ? 0 : data.skipped, settings:opts }
}
