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

export const MIN_TRADES = 30
const round = (x, d = 2) => Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null

export function costWarning(args) {
  if (args.demo || ['spread', 'slip', 'fee'].some(k => args[k] !== undefined)) return null
  return `No costs were given, so the defaults were assumed: ${defaults.spread} bps spread, ${defaults.slip} bps slippage a side and ${defaults.fee} bps fee, which suit gold or major FX at a low-cost broker. Pass spread, slip and fee for the user's market and broker.`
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
    unseen_sharpe: round(t.sharpeGate?.sharpe), currency: 'account currency, after the costs the backtest charged'
  }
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
    const timing = random && random.status !== 'none' ? random.status === 'beats' : null
    const sharpeOk = gate?.status === 'pass'
    verdict = sharpeOk && timing !== false ? 'passes' : 'not proven'
    summary = `The ${t.trades} trades made ${round(t.net)} after costs, profit factor ${round(t.profitFactor)}, worst drawdown ${round(t.drawdown)}.` +
      (sharpeOk ? ' The later 30% of trades clears the Sharpe check.' : gate ? ' The later 30% of trades does not clear the Sharpe check yet.' : '') +
      (timing === true ? ' Their timing beat random trades in the same market.' : timing === false ? ' Random trades in the same market did about as well.' : '')
  }
  if (t.sharpeGate) warnings.push(tradeSharpeSentence(t.sharpeGate, { verdict: false }))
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
  const cost = costWarning(args)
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
  else verdict = luck === 'proven' && random === 'beats' ? 'passes' : 'not proven'
  if (raw.gatePassed === false) verdict = 'fails'
  const summary = verdict === 'too few to judge' ? `${s.n} scored signals is too few to judge: at least ${MIN_TRADES} are needed.`
    : `${s.n} signals made ${round(s.net)}R after costs (${round(s.gross)}R before, costs took ${round(s.cost)}R).` +
      (luck === 'proven' ? ' Unlikely to be luck.' : ' It could still be luck.') +
      (random === 'beats' ? ' Beat random entries in the same market.' : random ? ' Random entries in the same market did about as well.' : '')
  if (raw.evidence) warnings.push(edgeSentence(raw.evidence))
  if (raw.beatRandom) warnings.push(randomSentence(raw.beatRandom))
  if (raw.sharpeGate) warnings.push(sharpeSentence(raw.sharpeGate).replace(/, so it fails\./, '.'))
  for (const r of raw.gateReasons ?? []) warnings.push('Gate failed: ' + r)
  const next_step = cost ? 'Run again with spread, slip and fee for the real market.'
    : verdict === 'passes' ? 'Check for look-ahead with check_lookahead, then paper trade it.'
    : 'Look for more signals or a longer period before trusting it.'
  return { verdict, summary, numbers, warnings, next_step, ...sourceOf(args) }
}

/** check_lookahead: put the verdict first. */
export function lookaheadAnswer(raw) {
  const summary = raw.verdict === 'clean' ? `All ${raw.compared} signals before the cut are the same in both runs, so this cut shows no look-ahead.`
    : raw.verdict === 'none' ? 'No signals before the cut in either run, so there was nothing to compare. Pick a later cut.'
    : `${raw.peeks} signals before the cut changed when later prices were removed, so the strategy reads future prices.`
  const { verdict, ...rest } = raw
  return { verdict, summary, ...rest }
}
