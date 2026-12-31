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
