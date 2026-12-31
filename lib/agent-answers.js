// Short answers for AI agents: the verdict and one sentence first, a few rounded numbers with
// units, warnings and the next step. The full report stays available with `detail: true`.
//
// Verdicts never say a strategy will make money. "not proven" is a result, and so is
// "too few to judge".

import { defaults } from './proof.js'
import { edgeSentence } from './edge.js'
import { randomSentence } from './random-entries.js'
import { sharpeSentence } from './sharpe-gate.js'
import { tradeSharpeSentence } from './trade-summary.js'
import { holdsSentence } from './random-holds.js'
import { clockSentence, costSentence } from './clock-check.js'

export const MIN_TRADES = 30
// Two decimals for ordinary amounts; small amounts (a BTC-sized stake) keep three significant figures.
const round = (x, d = 2) => !Number.isFinite(x) ? null : Math.abs(x) >= 1 || x === 0 ? Math.round(x * 10 ** d) / 10 ** d : Number(x.toPrecision(3))

export function costWarning(args, quoted = false) {
  if (args.demo) return null
  const missing = (quoted ? ['slip', 'fee'] : ['spread', 'slip', 'fee']).filter(k => args[k] === undefined)
  if (missing.length < (quoted ? 2 : 3)) return null
  const assumed = { spread: `${defaults.spread} bps spread`, slip: `${defaults.slip} bps slippage a side`, fee: `${defaults.fee} bps fee` }
  return `No costs were given, so the defaults were assumed: ${missing.map(k => assumed[k]).join(', ')}${quoted ? ', with the spread taken from the bid and ask quotes' : ''}. They suit gold or major FX at a low-cost broker. Pass ${missing.join(' and ')} for the user's market and broker.`
}

const sourceOf = args => args.demo ? { synthetic: true, source: `built-in synthetic ${args.demo} example` } : { synthetic: false, source: 'data supplied by the user' }

/** check_backtest: a closed-trade list. `raw` is the audit_trade_journal answer. */
export function backtestAnswer(raw, args = {}) {
  const t = raw.tradeSummary
  const warnings = []
  const numbers = {
    trades: t.trades,
    from: t.from ? new Date(t.from).toISOString().slice(0, 10) : null,
    to: t.to ? new Date(t.to).toISOString().slice(0, 10) : null,
    net: round(t.net), per_trade: round(t.perTrade), win_rate_pct: round(t.winRate * 100, 1),
    profit_factor: round(t.profitFactor), max_drawdown: round(t.drawdown),
    resampled_drawdown_95: round(t.stress?.drawdown95), resampled_losing_pct: round((t.stress?.losing ?? NaN) * 100, 1),
    last_30pct_sharpe: round(t.sharpeGate?.sharpe), luck_level_sharpe: round(t.sharpeGate?.luck), currency: 'account currency, after the costs the backtest charged'
  }
  if (t.clock && t.clock.status !== 'match') warnings.push(clockSentence(t.clock))
  if (t.costInExport) {
    numbers.costs_in_export = round(t.costInExport.cost)
    numbers.net_at_double_cost = round(t.costInExport.netAtDouble)
    if (Number.isFinite(t.costInExport.returnOnPosition)) numbers.return_on_average_position_pct = round(t.costInExport.returnOnPosition * 100, 1)
    if (t.costInExport.tiny) warnings.push(costSentence(t.costInExport))
    else if (t.net > 0 && t.costInExport.netAtDouble <= 0) warnings.push(costSentence(t.costInExport) + ' So the profit depends on costs staying as low as the backtest assumed.')
  }
  if (t.market) numbers.market_buy_and_hold_pct = round(t.market.move * 100, 1)
  const random = t.randomTrades
  if (random) { numbers.random_trades_move_pct = round(random.random * 100, 3); numbers.real_timing_move_pct = round(random.yours * 100, 3) }
  let verdict, summary
  if (t.trades < MIN_TRADES) {
    verdict = 'too few to judge'
    summary = `${t.trades} closed trades is too few to judge: at least ${MIN_TRADES} are needed before a result means much.`
  } else if (!(t.net > 0)) {
    verdict = 'fails'
    summary = `The ${t.trades} trades lost ${Math.abs(round(t.net))} in total after the backtest's costs.`
  } else {
    const gate = t.sharpeGate
    // Random-trade timing means nothing when the trade list and the candles keep different clocks.
    const clockOff = t.clock && t.clock.status !== 'match'
    const timing = random && random.status !== 'none' && !clockOff ? random.status === 'beats' : null
    const sharpeOk = gate?.status === 'pass'
    // A pass needs both checks run and passed. A check not run is not a pass.
    verdict = sharpeOk && timing === true ? 'passes' : 'not proven'
    summary = `The ${t.trades} trades made ${round(t.net)} after costs, profit factor ${round(t.profitFactor)}, worst drawdown ${round(t.drawdown)}.` +
      (Number.isFinite(t.costInExport?.returnOnPosition) ? ` That is ${round(t.costInExport.returnOnPosition * 100, 1)}% of the average position.` : '') +
      (t.market ? ` The market moved ${round(t.market.move * 100, 1)}% over the same period.` : '') +
      (sharpeOk ? ' The last 30% of trades clears the Sharpe check.' : gate ? ` The last 30% of trades does not clear the Sharpe check${gate.trials > 1 && Number.isFinite(gate.luck) ? `: with ${gate.trials} versions tried, luck alone would show about ${round(gate.luck)}` : ''}.` : '') +
      (timing === true ? ' Their timing beat random trades in the same market.' : timing === false ? ' Random trades in the same market did about as well.' : clockOff ? ' The trade prices do not fit the candles, so the timing check could not be trusted.' : ' Timing was not compared with random trades, because no prices were given.')
  }
  if (t.sharpeGate) warnings.push(tradeSharpeSentence(t.sharpeGate, { verdict: false }))
  if (t.sharpeGate?.trials > 1) warnings.push(`${t.sharpeGate.trials} versions were tried. The last 30% is part of the same export the settings were chosen on, so it is not unseen data.`)
  if (random) warnings.push(holdsSentence(random))
  for (const f of raw.results?.flags ?? []) if (f.n > 0 && f.key === 'stop') warnings.push(`${f.n} trades had no recorded stop.`)
  const next_step = !random && verdict !== 'too few to judge'
    ? 'Pass pricesText (candles for the same market) to check whether the timing beat random trades.'
    : verdict === 'passes' ? 'Paper trade it before risking money; a pass is not a forecast.'
    : 'Test more trades or a longer period before trusting the result.'
  return { verdict, summary, numbers, warnings, next_step, ...sourceOf(args) }
}

/** check_signals: signals replayed on prices. `raw` is the audit_signals answer. */
export function signalsAnswer(raw, args = {}) {
  const s = raw.results.summary
  const warnings = []
  const cost = costWarning(args, raw.quotedSpread)
  if (cost) warnings.push(cost)
  const numbers = {
    signals: s.n, net_r: round(s.net), gross_r: round(s.gross), costs_r: round(s.cost), per_signal_r: round(s.expectancy ?? s.avg, 3),
    cost_share_pct: raw.costSharePct ?? null, win_rate_pct: round(s.rate * 100, 1), profit_factor: round(s.factor), max_drawdown_r: round(s.drawdown),
    unseen_sharpe: round(raw.sharpeGate?.sharpe), unit: 'R, one R being the planned distance from entry to stop'
  }
  const luck = raw.evidence?.status, random = raw.beatRandom?.status
  let verdict
  if (s.n < MIN_TRADES) verdict = 'too few to judge'
  else if (!(s.net > 0)) verdict = 'fails'
  else verdict = luck === 'proven' && random === 'beats' && raw.sharpeGate?.status === 'pass' ? 'passes' : 'not proven'
  const gateFailed = raw.gatePassed === false
  if (gateFailed) verdict = 'fails'
  const sharpe = raw.sharpeGate?.status
  const summary = (gateFailed ? `Failed the gate you set: ${(raw.gateReasons ?? []).join('; ')}. ` : '') + (s.n < MIN_TRADES ? `${s.n} scored signals is too few to judge: at least ${MIN_TRADES} are needed.`
    : `${s.n} signals made ${round(s.net)}R after costs (${round(s.gross)}R before, costs took ${round(s.cost)}R).` +
      (luck === 'proven' ? ' Unlikely to be luck.' : ' It could still be luck.') +
      (random === 'beats' ? ' Beat random entries in the same market.' : random ? ' Random entries in the same market did about as well.' : '') +
      (sharpe === 'pass' ? ' The unseen 30% clears the Sharpe check.' : sharpe === 'too-few' ? ' The unseen 30% is too short for the Sharpe check.' : sharpe ? ' The unseen 30% does not clear the Sharpe check.' : ''))
  if (raw.evidence) warnings.push(edgeSentence(raw.evidence))
  if (raw.beatRandom) warnings.push(randomSentence(raw.beatRandom))
  if (raw.sharpeGate) warnings.push(sharpeSentence(raw.sharpeGate).replace(/, so it fails\./, '.').replace(/ It (?:fails|passes)\./g, ''))
  for (const r of raw.gateReasons ?? []) warnings.push('Gate failed: ' + r)
  const next_step = cost ? 'Run again with spread, slip and fee for the real market.'
    : verdict === 'passes' ? 'Check for look-ahead with check_lookahead, then paper trade it.'
    : 'Look for more signals or a longer period before trusting it.'
  return { verdict, summary, numbers, warnings, next_step, ...sourceOf(args) }
}

/** check_lookahead: put the verdict first, and keep the lists short unless `detail`. */
export function lookaheadAnswer(raw, detail = false) {
  const summary = raw.verdict === 'clean' ? `All ${raw.compared} signals before the cut are the same in both runs, so this cut shows no look-ahead.`
    : raw.verdict === 'none' ? 'No signals before the cut in either run, so there was nothing to compare. Pick a later cut.'
    : `${raw.peeks} signals before the cut changed when later prices were removed, so the strategy reads future prices.`
  const { verdict, changed, vanished, appeared, ...rest } = raw
  const show = list => detail ? list : list.slice(0, 5)
  const counts = { changed: changed.length, vanished: vanished.length, appeared: appeared.length }
  const cut = !detail && (changed.length > 5 || vanished.length > 5 || appeared.length > 5)
  return { verdict, summary, ...rest, counts, changed: show(changed), vanished: show(vanished), appeared: show(appeared),
    ...(cut ? { note: 'The first 5 of each list are shown. Pass detail: true for all of them.' } : {}) }
}
