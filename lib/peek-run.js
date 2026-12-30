// Shorten a price file for the look-ahead check, keeping its own layout.
//
// `tradingrail peek --run` runs the user's own strategy command once on the full prices and once
// on each shortened copy. A strategy that reads only past prices must give the same signals
// before each cut. The copies keep the header and every line up to the cut exactly as they were,
// so the strategy reads the same format it always does.
//
// The command runs on the user's own machine or CI runner. Nothing here runs it: the CLI does.

import { readMarket } from './files.js'

/**
 * @param {string} text price file (candles or ticks) that readMarket accepts
 * @param {{offset?:number, symbol?:string}} [options]
 * @returns {{header:string, lines:string[], times:number[], eol:string}}
 */
export function priceLines(text, { offset = 0, symbol = '' } = {}) {
  const market = readMarket(text, { offset, symbol })
  const eol = /\r\n/.test(text.slice(0, 65536)) ? '\r\n' : '\n'
  const all = text.split(/\r?\n/)
  const first = all.findIndex(line => line.trim())
  const header = all[first]
  const lines = all.slice(first + 1).filter(line => line.trim())
  if (lines.length !== market.bars.length) {
    throw Error('The look-ahead run needs one price per line. Remove quoted line breaks from the price file.')
  }
  return { header, lines, times: market.bars.map(b => b.t), eol }
}

/** The price file up to and including the bar at `index`, in its own layout. */
export function cutPrices(parsed, index) {
  if (!Number.isInteger(index) || index < 1 || index >= parsed.lines.length - 1) throw Error('A cut must leave prices on both sides.')
  return [parsed.header, ...parsed.lines.slice(0, index + 1)].join(parsed.eol) + parsed.eol
}

/** Evenly spaced cuts, each keeping at least 20 prices and dropping at least one. */
export function cutIndices(count, n) {
  if (!Number.isInteger(n) || n < 1 || n > 10) throw Error('Use from 1 to 10 cuts.')
  if (count < 42) throw Error('The look-ahead run needs at least 42 prices.')
  const picks = new Set()
  for (let k = 1; k <= n; k++) picks.add(Math.max(20, Math.min(count - 2, Math.floor(count * k / (n + 1)))))
  return [...picks].sort((a, b) => a - b)
}

/** One verdict across every cut. */
export function combinePeeks(runs) {
  const peeks = runs.reduce((sum, r) => sum + r.peeks, 0)
  const verdict = peeks ? 'peeks' : runs.every(r => r.verdict === 'none') ? 'none' : 'clean'
  return { method: 'tradingrail-peek-run/0.1', cuts: runs.length, peeks, verdict, runs }
}
