// Do the trade list and the candles keep the same clock? Each entry and exit price should sit
// inside the candle that holds its time. When most do not, the two files were usually exported in
// different time zones (TradingView uses the chart's zone), and every time-based check is off.
// No node: imports here; the browser can load it.

const HOUR = 36e5
const TOLERANCE = 0.001 // 0.1% for spread and slippage at the candle's edge

// The candle holding a time. A candle never stretches past the usual step, so a time inside a
// weekend or overnight gap belongs to no candle and is skipped, not scored against Friday's last.
function barAt(bars, time, usual) {
  let lo = 0, hi = bars.length
  while (lo < hi) { const m = (lo + hi) >>> 1; if (bars[m].t <= time) lo = m + 1; else hi = m }
  const i = lo - 1
  if (i < 0) return null
  const next = i + 1 < bars.length ? bars[i + 1].t - bars[i].t : usual
  return time < bars[i].t + Math.min(next, usual) ? bars[i] : null
}

function usualStep(bars) {
  const steps = []
  for (let i = 1; i < bars.length; i++) steps.push(bars[i].t - bars[i - 1].t)
  steps.sort((a, b) => a - b)
  return steps[steps.length >> 1] || HOUR
}

const inside = (bar, price) => price >= bar.l * (1 - TOLERANCE) && price <= bar.h * (1 + TOLERANCE)

function score(points, bars, shift, usual) {
  let checked = 0, fits = 0
  for (const { time, price } of points) {
    const bar = barAt(bars, time + shift, usual)
    if (!bar) continue
    checked++
    if (inside(bar, price)) fits++
  }
  return { checked, fits }
}

/**
 * @param {Array<{id:string,symbol:string,open:number,t:number}>} trades loaded trades (times in ms)
 * @param {Record<string,{entry:number|null,exit:number|null}>} fills prices by trade id
 * @param {{symbol:string,bars:Array<{t:number,h:number,l:number}>}} market candles
 * @returns {null|{status:'match'|'off'|'unclear', checked:number, fits:number, shiftHours?:number, shiftFits?:number}}
 */
export function clockCheck(trades, fills, market) {
  if (!fills || !market?.bars?.length) return null
  const points = []
  for (const t of trades) {
    const f = fills[t.id]
    if (!f || t.symbol !== market.symbol) continue
    if (f.entry) points.push({ time: t.open, price: f.entry })
    if (f.exit) points.push({ time: t.t, price: f.exit })
  }
  const usual = usualStep(market.bars)
  const here = score(points, market.bars, 0, usual)
  if (here.checked < 10) return null
  const share = here.fits / here.checked
  if (share >= 0.9) return { status: 'match', checked: here.checked, fits: here.fits }
  const tries = []
  for (let h = -14; h <= 14; h++) {
    if (!h) continue
    const s = score(points, market.bars, h * HOUR, usual)
    if (s.checked >= 10) tries.push({ ...s, h, share: s.fits / s.checked })
  }
  const top = Math.max(0, ...tries.map(s => s.share))
  if (top >= 0.9) {
    // Shifts that fit about as well, in one run of hours. A fill at a candle's open also sits in
    // the candle before, so on hourly candles the later of two tied hours is the true one. On
    // longer candles several hours land in the same candle, so only the range is known.
    const good = tries.filter(s => s.share >= top - 0.02)
    const near = good.reduce((a, b) => Math.abs(b.h) < Math.abs(a.h) ? b : a)
    const run = [near]
    for (const dir of [-1, 1]) for (let h = near.h + dir; good.some(s => s.h === h); h += dir) run.push(good.find(s => s.h === h))
    run.sort((a, b) => a.h - b.h)
    // Fits in two places apart means prices came back to the same level, not a clock: no hour named.
    if (run.length < good.length) return { status: 'unclear', checked: here.checked, fits: here.fits }
    const pick = usual <= HOUR ? run[run.length - 1] : run.reduce((a, b) => b.share > a.share ? b : a)
    const lo = run[0].h, hi = run[run.length - 1].h
    return { status: 'off', checked: here.checked, fits: here.fits, shiftHours: pick.h, shiftFits: pick.fits, shiftChecked: pick.checked,
      ...(usual > HOUR && lo !== hi ? { shiftRange: [lo, hi] } : {}) }
  }
  return { status: 'unclear', checked: here.checked, fits: here.fits }
}

const pct = (a, b) => `${Math.round((a / b) * 100)}%`

export function clockSentence(c) {
  if (!c) return ''
  if (c.status === 'match') return `${pct(c.fits, c.checked)} of ${c.checked} trade prices sit inside their candles, so the two files keep the same clock.`
  if (c.status === 'off') {
    const h = Math.abs(c.shiftHours)
    const [a, b] = c.shiftRange ? c.shiftRange.map(Math.abs).sort((x, y) => x - y) : []
    const hours = c.shiftRange ? `between ${a} and ${b} hours` : `${h} hour${h === 1 ? '' : 's'}`
    return `Only ${pct(c.fits, c.checked)} of ${c.checked} trade prices sit inside their candles, but ${pct(c.shiftFits, c.shiftChecked)} do if the trade times move ${hours} ${c.shiftHours > 0 ? 'later' : 'earlier'}. The trade list was probably exported in another time zone, so the random-trade and entry-hour results are off. Export both files in UTC, or set the TradingView chart to UTC, and run again.`
  }
  return `Only ${pct(c.fits, c.checked)} of ${c.checked} trade prices sit inside their candles. The candles may be for another market, another price feed or another time zone, so the random-trade result may be off.`
}

/**
 * The cost already inside a trade list: what the prices and size say each trade made, less the
 * net the export reports. Given only when net moves one for one with the price move (a fitted
 * slope within 2% of 1), so futures with a point value and accounts in another currency, such as
 * a USD account trading USDJPY, get no guess, and only when winners and losers alike show a small,
 * non-negative cost. Rows outside that are left out of the total.
 * @returns {null|{trades:number, cost:number, netAtDouble:number, perTrade:number, tiny:boolean}}
 */
export function costInExport(trades, fills) {
  if (!fills) return null
  const rows = []
  for (const t of trades) {
    const f = fills[t.id]
    if (!f?.entry || !f?.exit || !(t.lots > 0) || !Number.isFinite(t.net)) continue
    const gross = (t.dir === -1 ? -1 : 1) * (f.exit - f.entry) * t.lots
    rows.push({ cost: gross - t.net, gross, net: t.net, notional: f.entry * t.lots })
  }
  if (rows.length < 10) return null
  const ok = r => r.cost >= -1e-6 * r.notional && r.cost <= 0.02 * r.notional
  const plausible = rows.filter(ok)
  const losers = rows.filter(r => r.net < 0)
  if (plausible.length < rows.length * 0.9 || (losers.length && losers.filter(ok).length < losers.length * 0.9)) return null
  // Net should move one for one with the price move, once costs that scale with the amount traded
  // and a fixed cost a trade are allowed for: net = a·gross − c·notional − d, fitted on the rows
  // kept, with a within 2% of 1. Where the price moves and the amounts traded rise and fall together,
  // a can't be told apart from c, so only a cost under 0.5% of the amount traded is believed.
  // With every trade making the same price move there is nothing to fit or compare, so no guess.
  if (new Set(plausible.map(r => r.gross.toFixed(9))).size < 2) return null
  const a = slopeOnGross(plausible)
  if (Number.isFinite(a)) { if (!(Math.abs(a - 1) <= 0.02)) return null }
  // Costs eating half the move or more is what a unit mismatch looks like, so that is refused too.
  else if (median(plausible.map(r => r.cost / r.notional)) > 0.005 || median(plausible.filter(r => r.gross).map(r => r.cost / Math.abs(r.gross))) > 0.4) return null
  const cost = plausible.reduce((s, r) => s + r.cost, 0)
  if (!(cost >= 0)) return null
  const net = plausible.reduce((s, r) => s + r.net, 0)
  const notional = plausible.reduce((s, r) => s + r.notional, 0)
  // Under half a basis point of the traded amount is a backtest that charged almost nothing.
  const position = notional / plausible.length
  const tiny = cost < notional * 5e-5
  // A return on the average position means something only for one position at a time, measured on
  // nearly every trade in the list. Otherwise it is left out.
  const single = mostOpenAtOnce(trades) <= 1
  const returnOnPosition = !tiny && single && plausible.length >= trades.length * 0.9 ? net / position : null
  return { trades: plausible.length, cost, perTrade: cost / plausible.length, netAtDouble: net - cost, tiny, position, returnOnPosition }
}

function median(xs) {
  const v = [...xs].sort((x, y) => x - y)
  return v.length ? v[v.length >> 1] : NaN
}

// Least squares for net = a·gross + b·notional + c; a, or NaN when gross and notional are too close
// to collinear to separate.
function slopeOnGross(rows) {
  const n = rows.length
  const mean = k => rows.reduce((s, r) => s + r[k], 0) / n
  const mg = mean('gross'), mq = mean('notional'), mn = mean('net')
  let gg = 0, qq = 0, gq = 0, gy = 0, qy = 0
  for (const r of rows) {
    const g = r.gross - mg, q = r.notional - mq, y = r.net - mn
    gg += g * g; qq += q * q; gq += g * q; gy += g * y; qy += q * y
  }
  const det = gg * qq - gq * gq
  if (!(gg > 0) || (qq > 0 && det <= 0.02 * gg * qq)) return NaN
  if (!(qq > 0)) return gy / gg
  return (gy * qq - qy * gq) / det
}

function mostOpenAtOnce(trades) {
  const edges = trades.flatMap(t => [[t.open, 1], [t.t, -1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1])
  let open = 0, most = 0
  for (const [, d] of edges) { open += d; most = Math.max(most, open) }
  return most
}

const money = x => (x >= 0 ? '' : '-') + Math.abs(x).toFixed(2)

export function costSentence(c) {
  if (!c) return ''
  if (c.tiny) return `The export charged almost no costs (${money(c.cost)} over ${c.trades} trades), so the result assumes trading is close to free. Set your broker's commission and slippage in the backtest and export again.`
  return `The prices and sizes in the export say about ${money(c.cost)} went to the commission, spread and slippage the backtest charged, over ${c.trades} trades (${money(c.perTrade)} a trade). At double that cost the net would be ${c.netAtDouble >= 0 ? '+' : ''}${money(c.netAtDouble)}.`
}

/** The net as a percentage of the average amount traded, to set beside the market's own move. */
export function returnSentence(c) {
  if (!c || !Number.isFinite(c.returnOnPosition)) return ''
  return `${c.returnOnPosition >= 0 ? '+' : ''}${(c.returnOnPosition * 100).toFixed(1)}% of the average position of ${money(c.position)}, one position at a time`
}
