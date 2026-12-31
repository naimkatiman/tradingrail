// "My backtest has a Sharpe of 1.8 after trying 40 versions. Is that luck?" answered from the
// summary numbers alone, with no file.
//
// The same test as the unseen-data gate (sharpe-gate.js): the deflated Sharpe ratio of Bailey and
// López de Prado. With `trials` versions tried and no edge in any of them, the best one's Sharpe
// is not zero but about the expected largest of `trials` noisy draws. We ask how likely it is that
// the true Sharpe is above that luck level, given how many returns the test had and, when known,
// their skew and fat tails.

import { normal, expectedMax, CONFIDENCE } from './sharpe-gate.js'

/**
 * @param {{sharpe:number, years?:number, days?:number, periodsPerYear?:number, trials?:number,
 *   skew?:number, kurtosis?:number, minSharpe?:number}} input
 *   `sharpe` is yearly. `days` counts trading days (periods); `years` is the alternative.
 *   `periodsPerYear` is how many returns a year the Sharpe was computed from (252 trading days,
 *   365 for crypto, 52 weekly, 12 monthly). `kurtosis` is the plain kurtosis, 3 for a normal curve.
 */
export function checkSharpe({ sharpe, years, days, periodsPerYear = 252, trials = 1, skew = 0, kurtosis = 3, minSharpe } = {}) {
  if (!Number.isFinite(sharpe) || Math.abs(sharpe) > 20) throw Error('Give the yearly Sharpe ratio as a number, for example sharpe: 1.8.')
  if (!(periodsPerYear >= 1 && periodsPerYear <= 365 * 24)) throw Error('periodsPerYear must be from 1 to 8760: 252 for trading days, 365 for crypto days, 52 for weeks, 12 for months.')
  if (days === undefined && years === undefined) throw Error('Give how long the test ran: days (number of returns) or years. Example: { sharpe: 1.8, years: 3, trials: 40 }.')
  if (days !== undefined && years !== undefined) throw Error('Give days or years, not both.')
  const n = days !== undefined ? Math.round(days) : Math.round(years * periodsPerYear)
  if (!(n >= 10)) throw Error('The test needs at least 10 returns to judge. Give a longer period.')
  if (!Number.isInteger(trials) || trials < 1 || trials > 1e6) throw Error('trials is how many versions were tried before keeping this one: a whole number from 1 to 1000000.')
  if (!Number.isFinite(skew) || !(kurtosis >= 1)) throw Error('skew must be a number and kurtosis at least 1 (3 for a normal curve).')
  const sr = sharpe / Math.sqrt(periodsPerYear)
  const luckPeriod = expectedMax(trials) / Math.sqrt(n - 1)
  const spread = Math.sqrt(Math.max(1e-12, 1 - skew * sr + (kurtosis - 1) / 4 * sr * sr))
  const confidence = normal((sr - luckPeriod) * Math.sqrt(n - 1) / spread)
  const luck = luckPeriod * Math.sqrt(periodsPerYear)
  const clears = confidence >= CONFIDENCE
  const bar = minSharpe === undefined ? null : sharpe >= minSharpe
  const verdict = sharpe <= 0 ? 'no edge' : !clears ? 'could be luck' : bar === false ? 'below the bar' : 'clears luck'
  const tries = trials === 1 ? 'one version' : `${trials.toLocaleString('en-US')} versions`
  const pct = Math.round(confidence * 100)
  const odds = confidence >= 0.995 ? 'over 99%' : confidence < 0.005 ? 'under 1%' : pct + '%'
  const summary = `A yearly Sharpe of ${sharpe} over ${n} returns, with ${tries} tried: luck alone would give about ${luck.toFixed(2)}, and the chance the true Sharpe is above that is ${odds}.` +
    (sharpe <= 0 ? ' A Sharpe at or below zero shows no edge.' : clears ? ' That clears luck.' : ' That could be luck.') + (bar === false && sharpe > 0 ? ` It is below the bar of ${minSharpe}.` : '')
  // Longest test that would still be needed: returns at which this Sharpe would reach 95%.
  let needed = null
  if (!clears && sr > 0) {
    for (let m = n; m <= n * 1000; m = Math.ceil(m * 1.05)) {
      const c = normal((sr - expectedMax(trials) / Math.sqrt(m - 1)) * Math.sqrt(m - 1) / spread)
      if (c >= CONFIDENCE) { needed = m; break }
    }
  }
  const warnings = []
  if (skew === 0 && kurtosis === 3) warnings.push('Skew and kurtosis were not given, so returns were taken as normal. Fat tails make luck more likely; pass them if known.')
  if (trials === 1) warnings.push('trials is 1. If more versions, settings or markets were tried before this one, pass that number: it raises the luck level.')
  return {
    verdict, summary,
    numbers: { sharpe, returns: n, periods_per_year: periodsPerYear, trials, luck_level: Math.round(luck * 100) / 100,
      confidence_pct: pct, returns_needed_at_this_sharpe: needed },
    warnings,
    next_step: clears ? 'Check the trade list itself with check_backtest, and look for look-ahead with check_lookahead.'
      : needed ? `At this Sharpe the test would need about ${needed} returns (${(needed / periodsPerYear).toFixed(1)} years) to clear luck.`
      : sharpe > 0 ? `At this Sharpe even ${n * 1000} returns would not clear luck; the edge, if any, is too small to tell apart.`
      : 'A Sharpe at or below zero shows no edge to test further.'
  }
}
