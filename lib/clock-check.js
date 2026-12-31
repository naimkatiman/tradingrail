// Do the trade list and the candles keep the same clock? Each entry and exit price should sit
// inside the candle that holds its time. When most do not, the two files were usually exported in
// different time zones (TradingView uses the chart's zone), and every time-based check is off.
// No node: imports here; the browser can load it.

const HOUR = 36e5
const TOLERANCE = 0.001 // 0.1% for spread and slippage at the candle's edge

function barAt(bars, time) {
  let lo = 0, hi = bars.length
  while (lo < hi) { const m = (lo + hi) >>> 1; if (bars[m].t <= time) lo = m + 1; else hi = m }
  const i = lo - 1
  if (i < 0) return null
  const step = i + 1 < bars.length ? bars[i + 1].t - bars[i].t : i > 0 ? bars[i].t - bars[i - 1].t : 0
  return step > 0 && time < bars[i].t + step ? bars[i] : null
}

const inside = (bar, price) => price >= bar.l * (1 - TOLERANCE) && price <= bar.h * (1 + TOLERANCE)

function score(points, bars, shift) {
  let checked = 0, fits = 0
  for (const { time, price } of points) {
    const bar = barAt(bars, time + shift)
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
  const here = score(points, market.bars, 0)
  if (here.checked < 10) return null
  const share = here.fits / here.checked
  if (share >= 0.9) return { status: 'match', checked: here.checked, fits: here.fits }
  // Nearest hours first, so a fill at a candle's open, which also fits the candle before, names
  // the smaller shift. A later shift must fit clearly better to win.
  let best = null
  for (const h of Array.from({ length: 14 }, (_, i) => [-(i + 1), i + 1]).flat()) {
    const s = score(points, market.bars, h * HOUR)
    if (s.checked >= 10 && (!best || s.fits / s.checked > best.fits / best.checked + 0.02)) best = { ...s, h }
  }
  if (best && best.fits / best.checked >= 0.9) {
    return { status: 'off', checked: here.checked, fits: here.fits, shiftHours: best.h, shiftFits: best.fits, shiftChecked: best.checked }
  }
  return { status: 'unclear', checked: here.checked, fits: here.fits }
}

const pct = (a, b) => `${Math.round((a / b) * 100)}%`

export function clockSentence(c) {
  if (!c) return ''
  if (c.status === 'match') return `${pct(c.fits, c.checked)} of ${c.checked} trade prices sit inside their candles, so the two files keep the same clock.`
  if (c.status === 'off') {
    const h = Math.abs(c.shiftHours)
    return `Only ${pct(c.fits, c.checked)} of ${c.checked} trade prices sit inside their candles, but ${pct(c.shiftFits, c.shiftChecked)} do if the trade times move ${h} hour${h === 1 ? '' : 's'} ${c.shiftHours > 0 ? 'later' : 'earlier'}. The trade list was probably exported in another time zone, so the random-trade and entry-hour results are off. Export both files in UTC, or set the TradingView chart to UTC, and run again.`
  }
  return `Only ${pct(c.fits, c.checked)} of ${c.checked} trade prices sit inside their candles. The candles may be for another market, another price feed or another time zone, so the random-trade result may be off.`
}
