// Did a backtest's trades beat random trades in the same market?
//
// The same question as random-entries.js, for a closed-trade list that has no stops. With the
// market's prices beside it, each trade becomes a holding: its side, when it opened and how long
// it stayed open. Each round moves every holding to a random moment in the same stretch of the
// market, keeps its side and length, and measures the price move. If random holdings move as much
// in your favour as yours did, the timing added nothing: a rising market paid everyone who bought.
//
// - Moves are measured from the prices file, close to close, as a share of the entry price, so
//   trades of every size count the same and the trade list's own money figures are not needed.
// - Costs are left out on both sides: every random holding is one trade too, so the costs match.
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

// The last bar at or before `time`, or -1.
function atOrBefore(bars, time) {
  let lo = 0, hi = bars.length - 1, found = -1
  while (lo <= hi) { const m = (lo + hi) >> 1; if (bars[m].t <= time) { found = m; lo = m + 1 } else hi = m - 1 }
  return found
}

/**
 * @param {Array<{symbol:string, dir:number, open:number, t:number}>} trades closed trades
 * @param {{bars:Array<{t:number,c:number}>, symbol:string}} market
 * @param {{rounds?:number, alpha?:number}} [options]
 */
export function randomHolds(trades, market, { rounds = ROUNDS, alpha = ALPHA } = {}) {
  const { bars } = market
  const holds = []
  for (const tr of trades) {
    if (tr.symbol !== market.symbol || !(tr.t > tr.open)) continue
    const a = atOrBefore(bars, tr.open), b = atOrBefore(bars, tr.t)
    if (a < 0 || b <= a || tr.t > bars.at(-1).t + (market.step || 0)) continue
    holds.push({ dir: tr.dir, bars: b - a, move: tr.dir * (bars[b].c - bars[a].c) / bars[a].c, at: a })
  }
  const n = holds.length
  const yours = n ? holds.reduce((sum, h) => sum + h.move, 0) / n : null
  const base = { trades: n, ignored: trades.length - n, yours, random: null, beaten: null, share: null, p: null, rounds: 0, alpha }
  if (n < 10) return { ...base, status: 'none' }
  const first = Math.min(...holds.map(h => h.at)), last = Math.max(...holds.map(h => h.at))
  const longest = Math.max(...holds.map(h => h.bars))
  const lo = first, hi = Math.max(lo + 1, Math.min(last, bars.length - 1 - longest) + 1)
  if (hi - lo < 2) return { ...base, status: 'none' }
  const random = seeded(n * 2654435761 + Math.round(bars[first].t / 1000) + Math.round(yours * 1e9))
  let beaten = 0, sum = 0
  for (let round = 0; round < rounds; round++) {
    let total = 0
    for (const h of holds) {
      const i = lo + Math.floor(random() * (hi - lo))
      const j = Math.min(bars.length - 1, i + h.bars)
      total += h.dir * (bars[j].c - bars[i].c) / bars[i].c
    }
    const avg = total / n
    sum += avg
    if (avg >= yours) beaten++
  }
  const p = (1 + beaten) / (rounds + 1)
  const status = yours <= 0 ? 'losing' : p <= alpha ? 'beats' : 'matches'
  return { ...base, status, random: sum / rounds, beaten, share: beaten / rounds, p, rounds }
}

const pct = x => (x >= 0 ? '+' : '−') + Math.abs(x * 100).toFixed(2) + '%'

/** One plain sentence for a person. */
export function holdsSentence(e) {
  if (e.status === 'none') return `Too few trades inside the price file to compare with random trades (${e.trades} found, 10 needed).`
  const pair = `Random trades with the same sides and lengths moved ${pct(e.random)} a trade on average; these moved ${pct(e.yours)}, before costs.`
  const did = e.share < 0.01 ? 'Fewer than 1%' : Math.round(e.share * 100) + '%'
  const sets = e.rounds.toLocaleString('en-US')
  if (e.status === 'beats') return `${pair} ${did} of ${sets} random sets did as well, so the timing adds something.`
  if (e.status === 'losing') return `${pair} The market moved against these trades on average.`
  return `${pair} ${did} of ${sets} random sets did as well, so the timing adds nothing clear.`
}
