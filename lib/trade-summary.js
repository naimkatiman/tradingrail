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
 * Draw 1,000 new records of the same length from these trades, in blocks of five in a row so a
 * losing run stays together, and see how deep the drawdown gets and how often the total ends at or
 * below zero. The trades are what history gave; this shows how much of the record's shape was luck
 * of the draw. It assumes the next trades look like these.
 * Same seed, same numbers on every machine.
 */
export function tradeStress(nets, { seed = 41729, paths = 1000, block = 5 } = {}) {
  const rs = nets.filter(Number.isFinite)
  if (rs.length < 30) return null
  let state = seed >>> 0
  const random = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 4294967296
  }
  const horizon = rs.length, finishes = [], drawdowns = []
  let losing = 0
  for (let path = 0; path < paths; path++) {
    let value = 0, peak = 0, worst = 0, index = 0
    for (let i = 0; i < horizon; i++) {
      if (i % block === 0) index = Math.floor(random() * rs.length)
      value += rs[index]
      index = (index + 1) % rs.length
      peak = Math.max(value, peak)
      worst = Math.max(worst, peak - value)
    }
    finishes.push(value)
    drawdowns.push(worst)
    if (Math.round(value * 1e8) <= 0) losing++ // rounding must not turn an exact zero into a gain
  }
  finishes.sort((a, b) => a - b)
  drawdowns.sort((a, b) => a - b)
  const at = p => Math.min(paths - 1, Math.floor(p * paths))
  return { seed, paths, block, horizon, p05: finishes[at(0.05)], median: finishes[at(0.5)],
    drawdownMedian: drawdowns[at(0.5)], drawdown95: drawdowns[at(0.95)], losing: losing / paths }
}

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
    stress: tradeStress(rows.map(r => r.net)),
    sharpeGate: gate,
    gated: Boolean(gated)
  }
}

/** The Sharpe sentence, worded for trades instead of signals. */
/**
 * With `verdict: false` the pass or fail words are left out, for a report that set no gate.
 * A trade list's later 30% is part of the same export the user tuned, so it is called "the last
 * 30%", never unseen.
 */
export function tradeSharpeSentence(gate, { verdict = true } = {}) {
  let s = sharpeSentence(gate).replace(/\b1 signals\b/g, '1 trade').replace(/\bsignals\b/g, 'trades')
    .replace(/Unseen-part Sharpe after costs is/g, 'The last 30% of trades has a Sharpe after costs of')
    .replace(/Too little unseen data to judge/g, 'Too little data in the last 30% to judge').replace(/ after the split/g, '')
  if (!verdict) s = s.replace(/, so it fails\./g, '.').replace(/ It (?:fails|passes)\./g, '').replace(/ It passes\. /g, ' ')
  return s
}
