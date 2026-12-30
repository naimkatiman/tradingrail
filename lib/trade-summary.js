// Plain numbers for a list of closed trades, in the account's own currency.
//
// The Checkup report keeps its own fields and digest. This sits beside it, like the luck test,
// so a saved report still verifies. Money results have no R, so nothing here is called R.
//
// The Sharpe gate works on money too: a Sharpe ratio does not depend on the unit, as long as the
// account size stays about the same. The gate books each trade's net on the UTC day it closed and
// looks only at the later 30% of trades, as it does for signals.

import { sharpeGate, sharpeSentence } from './sharpe-gate.js'

const DAY = 864e5

/**
 * @param {Array<{open:number, t:number, net:number}>} trades closed positions from readTrades
 * @param {{minSharpe?:number, trials?:number, fraction?:number}} [options]
 */
export function tradeSummary(trades, { minSharpe = 1.5, trials = 1, fraction = 0.3, gated = false } = {}) {
  const rows = [...trades].filter(t => Number.isFinite(t.net)).sort((a, b) => a.t - b.t)
  let net = 0, peak = 0, drawdown = 0, streak = 0, worstStreak = 0
  let wins = 0, losses = 0, won = 0, lost = 0, best = -Infinity, worst = Infinity
  for (const r of rows) {
    net += r.net
    peak = Math.max(peak, net)
    drawdown = Math.max(drawdown, peak - net)
    streak = r.net < 0 ? streak + 1 : 0
    worstStreak = Math.max(worstStreak, streak)
    if (r.net > 0) { wins++; won += r.net }
    else if (r.net < 0) { losses++; lost -= r.net }
    best = Math.max(best, r.net)
    worst = Math.min(worst, r.net)
  }
  const n = rows.length
  const from = n ? Math.min(...rows.map(r => r.open)) : null
  const to = n ? rows.at(-1).t : null
  const gate = n ? sharpeGate(rows.map(r => ({ t: r.open, at: r.t, net: r.net })), { minSharpe, trials, fraction }) : null
  return {
    trades: n,
    wins,
    losses,
    winRate: n ? wins / n : null,
    net,
    perTrade: n ? net / n : null,
    grossProfit: won,
    grossLoss: lost,
    profitFactor: lost > 0 ? won / lost : null,
    averageWin: wins ? won / wins : null,
    averageLoss: losses ? lost / losses : null,
    best: n ? best : null,
    worst: n ? worst : null,
    drawdown,
    worstStreak,
    from,
    to,
    days: n ? Math.floor(to / DAY) - Math.floor(from / DAY) + 1 : 0,
    sharpeGate: gate,
    gated: Boolean(gated)
  }
}

/** The Sharpe sentence, worded for trades instead of signals. */
/** With `verdict: false` the pass or fail words are left out, for a report that set no gate. */
export function tradeSharpeSentence(gate, { verdict = true } = {}) {
  let s = sharpeSentence(gate).replace(/\b1 signals\b/g, '1 trade').replace(/\bsignals\b/g, 'trades')
  if (!verdict) s = s.replace(/, so it fails\./g, '.').replace(/ It (?:fails|passes)\./g, '').replace(/ It passes\. /g, ' ')
  return s
}
