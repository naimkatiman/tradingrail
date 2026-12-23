// Look-ahead check. Run the same strategy twice: once on the full price history and
// once with the history cut after a known bar (--cut-at is the last price time kept). A strategy that only uses the past
// must publish identical signals before the cut in both runs. Any signal before the
// cut that moved, changed or vanished could only have come from prices after it.

import { readSignals } from './inputs.js'
import { timestamp } from './files.js'

const FIELDS = ['kind', 'entry', 'stop', 'target']
const same = (a, b) => a === b || (Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)))
const keyOf = s => `${s.symbol}|${s.dir}|${s.t}`

/**
 * @param {string} fullText signals CSV from the run on full prices
 * @param {string} cutText signals CSV from the run on prices that end at cutAt
 * @param {{ cutAt: string|number, graceMinutes?: number, offset?: number }} options
 */
export function peekCheck(fullText, cutText, { cutAt, graceMinutes = 0, offset = 0 } = {}) {
  if (cutAt === undefined || cutAt === null || cutAt === '') throw Error('Give --cut-at: the time of the last price kept in the shortened file.')
  const cut = typeof cutAt === 'number' ? cutAt : timestamp(cutAt, offset)
  if (!Number.isFinite(graceMinutes) || graceMinutes < 0) throw Error('Grace must be zero or more minutes.')
  const until = cut - graceMinutes * 60000
  const full = readSignals(fullText, offset).signals.filter(s => s.t <= until)
  const short = readSignals(cutText, offset).signals.filter(s => s.t <= until)
  const byKey = new Map(short.map(s => [keyOf(s), s]))
  const changed = [], vanished = [], matched = []
  for (const s of full) {
    const twin = byKey.get(keyOf(s))
    if (!twin) { vanished.push(s); continue }
    byKey.delete(keyOf(s))
    const diff = FIELDS.filter(f => !same(s[f], twin[f])).map(f => ({ field: f, full: s[f], cut: twin[f] }))
    if (diff.length) changed.push({ id: s.id, time: new Date(s.t).toISOString(), symbol: s.symbol, side: s.dir === 1 ? 'BUY' : 'SELL', diff })
    else matched.push(s.id)
  }
  const appeared = [...byKey.values()]
  const show = s => ({ id: s.id, time: new Date(s.t).toISOString(), symbol: s.symbol, side: s.dir === 1 ? 'BUY' : 'SELL', entry: s.entry })
  const peeks = changed.length + vanished.length + appeared.length
  return {
    method: 'tradingrail-peek/0.1',
    cutAt: new Date(cut).toISOString(),
    graceMinutes,
    compared: full.length,
    matched: matched.length,
    peeks,
    verdict: !full.length && !short.length ? 'none' : peeks ? 'peeks' : 'clean',
    changed,
    vanished: vanished.map(show),
    appeared: appeared.map(show)
  }
}

/** Suggest cut points: right at full-run signals spread across the sample, where a peek shows. */
export function suggestCuts(fullText, { offset = 0, count = 3 } = {}) {
  const signals = readSignals(fullText, offset).signals
  if (signals.length < 2) throw Error('Need at least two signals in the full run to suggest cut points.')
  const picks = new Set()
  for (let k = 1; k <= count; k++) picks.add(Math.min(signals.length - 2, Math.floor(signals.length * k / (count + 1))))
  return [...picks].map(i => new Date(signals[i].t).toISOString())
}

export function peekText(r) {
  const lines = [`TradingRail look-ahead check · cut at ${r.cutAt}${r.graceMinutes ? ` · ${r.graceMinutes} min grace` : ''}`, '']
  if (r.verdict === 'none') lines.push('  No signals before the cut in either file, so there was nothing to compare.')
  else if (r.verdict === 'clean') lines.push(`  Clean: all ${r.compared} signals before the cut are identical in both runs.`)
  else {
    lines.push(`  PEEKS: ${r.peeks} of the signals before the cut depend on prices after it.`)
    for (const c of r.changed.slice(0, 10)) lines.push(`  changed  ${c.time} ${c.side} ${c.symbol}: ` + c.diff.map(d => `${d.field} ${d.full} -> ${d.cut}`).join(', '))
    for (const s of r.vanished.slice(0, 10)) lines.push(`  missing  ${s.time} ${s.side} ${s.symbol} @ ${s.entry} (only in the full run)`)
    for (const s of r.appeared.slice(0, 10)) lines.push(`  extra    ${s.time} ${s.side} ${s.symbol} @ ${s.entry} (only in the cut run)`)
    const shown = Math.min(10, r.changed.length) + Math.min(10, r.vanished.length) + Math.min(10, r.appeared.length)
    if (r.peeks > shown) lines.push(`  ...and ${r.peeks - shown} more in the JSON report.`)
    lines.push('', '  A strategy that reads only past prices gives the same signals before the cut.')
  }
  return lines.join('\n')
}
