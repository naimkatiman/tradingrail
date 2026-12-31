// Did a backtest's trades beat random trades in the same market?
//
// The same question as random-entries.js, for a closed-trade list that has no stops. With the
// market's prices beside it, each trade becomes a holding: its side, the bar it entered on and how
// many bars it stayed. Each round slides the whole set of holdings along the market by one random
// distance, wrapping round inside the stretch the trades covered, and measures the price moves.
// Sliding them together keeps the gaps and overlaps between trades, so ten trades opened in the
// same hour still count as one bet, not ten. If the slid sets move as much in your favour as yours
// did, the timing added nothing: a rising market paid everyone who bought.
//
// - A trade enters at the open of the first bar at or after its open time and leaves at the open of
//   the first bar at or after its close time (bar times are open times in MT5 and TradingView).
// - Moves are a share of the entry price, so trades of every size count the same.
// - Costs are left out of the comparison: each random holding is one trade too, so costs match when
//   every trade costs about the same. Whether the trades made money is judged after costs, from the
//   trade list's own net.
// - The draws are seeded from the inputs, so the same files give the same answer every time.

export const ROUNDS = 1000
export const ALPHA = 0.05

function seeded(n) {
  let s = n >>> 0
  return () => {
    s = s + 0x6D2B79F5 | 0
    let t = Math.imul(s ^ s >>> 15, 1 | s)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}

// The first bar at or after `time`, or bars.length.
function atOrAfter(bars, time) {
  let lo = 0, hi = bars.length
  while (lo < hi) { const m = (lo + hi) >>> 1; if (bars[m].t < time) lo = m + 1; else hi = m }
  return lo
}

/**
 * @param {Array<{symbol:string, dir:number, open:number, t:number, net?:number}>} trades closed trades
 * @param {{bars:Array<{t:number,o:number}>, symbol:string}} market
 * @param {{rounds?:number, alpha?:number}} [options]
 */
export function randomHolds(trades, market, { rounds = ROUNDS, alpha = ALPHA } = {}) {
  const { bars } = market
  const holds = []
  for (const tr of trades) {
    if (tr.symbol !== market.symbol) continue
    const a = atOrAfter(bars, tr.open), b = atOrAfter(bars, tr.t)
    if (a >= bars.length || b >= bars.length || b <= a) continue
    holds.push({ dir: tr.dir, a, b, move: tr.dir * (bars[b].o - bars[a].o) / bars[a].o, net: tr.net })
  }
  const n = holds.length
  const yours = n ? holds.reduce((sum, h) => sum + h.move, 0) / n : null
  const nets = holds.map(h => h.net).filter(Number.isFinite)
  const netAverage = nets.length === n && n ? nets.reduce((a, b) => a + b, 0) / n : null
  const base = { trades: n, ignored: trades.length - n, yours, random: null, beaten: null, share: null, p: null, rounds: 0, alpha }
  if (n < 10) return { ...base, status: 'none' }
  // The stretch the trades used, from the first entry to the last exit, as log returns open to open.
  const w0 = Math.min(...holds.map(h => h.a)), w1 = Math.max(...holds.map(h => h.b))
  const len = w1 - w0
  if (len < 20) return { ...base, status: 'none' }
  const sums = new Float64Array(2 * len + 1)
  for (let k = 0; k < 2 * len; k++) {
    const i = w0 + (k % len)
    sums[k + 1] = sums[k] + Math.log(bars[i + 1].o / bars[i].o)
  }
  const shifted = (h, d) => {
    const from = (h.a - w0 + d) % len, k = h.b - h.a
    return h.dir * (Math.exp(sums[from + k] - sums[from]) - 1)
  }
  const random = seeded(n * 2654435761 + Math.round(bars[w0].t / 1000) + Math.round(yours * 1e9))
  let beaten = 0, sum = 0
  for (let round = 0; round < rounds; round++) {
    const d = 1 + Math.floor(random() * (len - 1)) // never the trades' own placing
    let total = 0
    for (const h of holds) total += shifted(h, d)
    const avg = total / n
    sum += avg
    if (avg >= yours) beaten++
  }
  const p = (1 + beaten) / (rounds + 1)
  const losing = netAverage !== null ? netAverage <= 0 : yours <= 0
  const status = losing ? 'losing' : p <= alpha ? 'beats' : 'matches'
  return { ...base, status, netAverage, random: sum / rounds, beaten, share: beaten / rounds, p, rounds, shifts: len - 1 }
}

const pct = x => (x >= 0 ? '+' : '−') + Math.abs(x * 100).toFixed(2) + '%'

/** One plain sentence for a person. */
export function holdsSentence(e) {
  if (e.status === 'none') return `Too few trades to compare with random trades: ${e.trades} last at least one bar inside the price file, and 10 are needed over 20 bars or more.`
  const pair = `The same trades slid to random moments in the same market moved ${pct(e.random)} a trade on average; at their real times they moved ${pct(e.yours)}, before costs.`
  const did = e.share < 0.01 ? 'Fewer than 1%' : Math.round(e.share * 100) + '%'
  const sets = e.rounds.toLocaleString('en-US')
  if (e.status === 'beats') return `${pair} ${did} of ${sets} random sets did as well, so the timing adds something.`
  if (e.status === 'losing') return `${pair} The trades lost money after costs.`
  return `${pair} ${did} of ${sets} random sets did as well, so the timing adds nothing clear.`
}

/** Buy and hold over the trades' own period: first entry to last exit, open to open. */
export function marketMove(trades, market) {
  const { bars } = market
  const mine = trades.filter(t => t.symbol === market.symbol)
  if (!mine.length) return null
  const a = atOrAfter(bars, Math.min(...mine.map(t => t.open))), b = atOrAfter(bars, Math.max(...mine.map(t => t.t)))
  const end = Math.min(b, bars.length - 1)
  if (a >= bars.length || end <= a) return null
  return { from: bars[a].t, to: bars[end].t, move: bars[end].o / bars[a].o - 1 }
}
