// Kill a strategy that does not earn its keep on data it has never seen.
//
// The gate looks only at the later part of the record, the same holdout the Lab shows, and asks
// two things of it:
// 1. Is the Sharpe ratio after costs at least the bar you set (for example 1.5 a year)?
// 2. Is it clearly above what luck alone would show, given how many versions you tried?
//    Try 20 rules with no edge and the best one's holdout Sharpe is not zero, it is the largest of
//    20 noisy numbers. The "luck level" is that expected best (Bailey and López de Prado's
//    deflated Sharpe ratio). We need a 95% chance that the true Sharpe is above it, allowing for
//    the sample's length, skew and fat tails.
//
// How R per signal becomes a yearly Sharpe:
// - Each signal's net R after costs is booked on the UTC day it closed. Every calendar day from the
//   start of the unseen part to its last close counts, including days with nothing booked, so a
//   quiet month is quiet and not left out. Daily mean over daily spread, times √365.
// - R is a fixed risk per signal, so the ratio does not depend on account size.
// - Results booked at the close hide swings while a trade is open. Long holds therefore look
//   smoother than they were, which flatters the ratio; the sentence says so.
// - Below 30 unseen signals or 60 unseen days the gate does not judge, and a CI gate fails closed.

import { holdout } from './research.js'

export const MIN_SIGNALS = 30
export const MIN_DAYS = 60
export const CONFIDENCE = 0.95
const DAY = 864e5
const GAMMA = 0.5772156649015329

// Standard normal distribution, to about 1e-7.
export function normal(x) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x))
  const d = 0.3989422804014327 * Math.exp(-x * x / 2)
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))))
  return x >= 0 ? 1 - p : p
}
// Its inverse (Acklam), accurate to about 1e-9 for 0 < p < 1.
export function quantile(p) {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239]
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572]
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783]
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416]
  const lo = 0.02425
  if (p < lo) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) / ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1) }
  if (p > 1 - lo) return -quantile(1 - p)
  const q = p - 0.5, r = q * q
  return (((((a[0]*r+a[1])*r+a[2])*r+a[3])*r+a[4])*r+a[5])*q / (((((b[0]*r+b[1])*r+b[2])*r+b[3])*r+b[4])*r+1)
}
// The expected largest of n standard normal draws.
export function expectedMax(n) {
  return n <= 1 ? 0 : (1 - GAMMA) * quantile(1 - 1 / n) + GAMMA * quantile(1 - 1 / (n * Math.E))
}

/**
 * @param {Array<{t:number, at:number|null, net:number|null}>} rows Replayed signals from study().
 * @param {{fraction?:number, minSharpe?:number, trials?:number}} [options]
 *   `fraction` is the unseen share (default 0.3, as in the Lab). `minSharpe` is the yearly bar.
 *   `trials` is how many versions were tried before keeping this one. `cutoff` overrides the split.
 */
export function sharpeGate(rows, { fraction = 0.3, minSharpe = 1.5, trials = 1, cutoff: given } = {}) {
  if (!(minSharpe >= 0 && minSharpe <= 20)) throw Error('Use a Sharpe bar from 0 to 20.')
  if (!Number.isInteger(trials) || trials < 1 || trials > 1e6) throw Error('Trials must be a whole number from 1 to 1000000.')
  // A caller that already split the record (the Lab) passes its cutoff so both agree.
  const cutoff = given !== undefined ? given : holdout(rows, fraction).cutoff
  const unseen = cutoff == null ? [] : rows.filter(r => r.t >= cutoff && Number.isFinite(r.net) && Number.isFinite(r.at))
  const base = { minSharpe, trials, fraction, cutoff, signals: unseen.length, days: 0, sharpe: null, luck: null, confidence: null }
  if (!unseen.length) return { ...base, status: 'too-few' }
  const first = Math.floor(cutoff / DAY), last = Math.floor(Math.max(...unseen.map(r => r.at)) / DAY)
  const days = last - first + 1
  if (unseen.length < MIN_SIGNALS || days < MIN_DAYS) return { ...base, days, status: 'too-few' }
  const daily = new Float64Array(days)
  for (const r of unseen) daily[Math.max(0, Math.floor(r.at / DAY) - first)] += r.net
  let mean = 0
  for (const x of daily) mean += x / days
  let m2 = 0, m3 = 0, m4 = 0
  for (const x of daily) { const e = x - mean; m2 += e * e / days; m3 += e ** 3 / days; m4 += e ** 4 / days }
  const sd = Math.sqrt(m2 * days / (days - 1))
  if (!(sd > 0)) return { ...base, days, status: 'too-few' }
  const sr = mean / sd, skew = m3 / m2 ** 1.5, kurt = m4 / m2 ** 2
  const luckDaily = expectedMax(trials) / Math.sqrt(days - 1)
  const spread = Math.sqrt(Math.max(1e-12, 1 - skew * sr + (kurt - 1) / 4 * sr * sr))
  const confidence = normal((sr - luckDaily) * Math.sqrt(days - 1) / spread)
  const sharpe = sr * Math.sqrt(365), luck = luckDaily * Math.sqrt(365)
  const status = sharpe < minSharpe ? 'below' : confidence < CONFIDENCE ? 'luck' : 'pass'
  return { ...base, days, sharpe, luck, confidence, status }
}

const two = x => x.toFixed(2)

/** One plain sentence for a person. */
export function sharpeSentence(g) {
  const tries = g.trials === 1 ? 'one version tried' : `${g.trials.toLocaleString('en-US')} versions tried`
  if (g.status === 'too-few') {
    const short = [g.signals < MIN_SIGNALS && `${MIN_SIGNALS} signals`, g.days < MIN_DAYS && `${MIN_DAYS} days`].filter(Boolean)
    const need = short.length ? short.join(' and ') : 'results that vary from day to day'
    return `Too little unseen data to judge: ${g.signals} signals over ${g.days} days after the split. The gate needs at least ${need}, so it fails.`
  }
  const head = `Unseen-part Sharpe after costs is ${two(g.sharpe)} a year over ${g.signals} signals and ${g.days} days.`
  // With several versions tried, the luck level is evidence too, even when the bar already fails.
  if (g.status === 'below') return g.trials > 1
    ? `${head} With ${tries}, luck alone would show about ${two(g.luck)}, and the chance it is truly above that is ${Math.round(g.confidence * 100)}%. It is also below the bar of ${two(g.minSharpe)}, so it fails.`
    : `${head} That is below the bar of ${two(g.minSharpe)}, so it fails.`
  const odds = `${Math.round(g.confidence * 100)}%`
  if (g.status === 'luck') return `${head} It clears the bar of ${two(g.minSharpe)}, but with ${tries} luck alone would show about ${two(g.luck)}, and the chance it is truly above that is only ${odds}. It fails.`
  return `${head} It clears the bar of ${two(g.minSharpe)} and, with ${tries}, a ${odds} chance of beating the luck level of ${two(g.luck)}. It passes. Results are booked at each close, which hides swings while trades are open.`
}
