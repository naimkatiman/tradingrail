// Did the signals beat random entries in the same market?
//
// The luck test (edge.js) asks whether signals with no profit after costs could look this good.
// It does not ask whether the market simply rose. In a strong uptrend random buys make money,
// so they can pass it. This test removes that drift: it replays every scored signal many times
// at random moments in the same market and period, keeping its side, its stop and target
// distances, its time limit and every cost, and asks how often the random set did as well.
//
// Idea from jesse's entry test, which removes market drift before asking whether a rule predicts
// anything (MIT). Our own code.
//
// - Random moments fall between the first and last scored signal, so the random set sees the
//   same stretch of market, not a calmer or stronger year from elsewhere in the file.
// - Stop and target keep their distance as a share of the price, so R means the same thing.
// - Pending stop and limit orders are replayed as market orders at the random moment.
// - The draws are seeded from the inputs, so the same files give the same answer every time.

import { verifySignals } from './proof.js'

export const ROUNDS = 1000
export const ALPHA = 0.05
const WORK = 3e7 // bar steps across all rounds; fewer rounds above this, never fewer than MIN
const MIN = 200
const TRIES = 12

function seeded(n) {
  let s = n >>> 0
  return () => {
    s = s + 0x6D2B79F5 | 0
    let t = Math.imul(s ^ s >>> 15, 1 | s)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}
const lower = (bars, time) => { let lo = 0, hi = bars.length; while (lo < hi) { const m = (lo + hi) >>> 1; if (bars[m].t < time) lo = m + 1; else hi = m } return lo }

/**
 * @param {Array} rows Replayed signals from verifySignals or study, with the signal fields.
 * @param {{bars:Array,step:number,symbol:string}} market
 * @param {object} assumptions The same cost settings the signals were scored with.
 * @param {{rounds?:number, alpha?:number}} [options]
 */
export function randomEntries(rows, market, assumptions = {}, options = {}) {
  const alpha = options.alpha ?? ALPHA
  const scored = rows.filter(r => Number.isFinite(r.net) && r.symbol === market.symbol && r.planned > 0)
  const n = scored.length
  const yours = n ? scored.reduce((sum, r) => sum + r.net, 0) / n : null
  const base = { signals: n, yours, random: null, beaten: null, share: null, p: null, rounds: 0, alpha }
  if (n < 2) return { ...base, status: 'none' }
  const { bars } = market
  const minutes = assumptions.minutes ?? 240
  const shapes = scored.map(r => ({
    dir: r.dir, duration: (r.end ?? r.t + minutes * 60000) - r.t,
    stop: Math.abs(r.planned - r.stop) / r.planned, target: Math.abs(r.target - r.planned) / r.planned
  }))
  const first = Math.min(...scored.map(r => r.t)), last = Math.max(...scored.map(r => r.t))
  const longest = Math.max(...shapes.map(s => s.duration))
  // Room for the slowest signal to finish inside the file.
  const lo = lower(bars, first), hi = Math.max(lo + 1, lower(bars, Math.min(last, bars.at(-1).t - longest)) + 1)
  const span = hi - lo
  const step = market.step || Math.max(1, (bars.at(-1).t - bars[0].t) / Math.max(1, bars.length - 1))
  const perRound = shapes.reduce((sum, s) => sum + Math.max(1, s.duration / step), 0)
  const rounds = Math.max(MIN, Math.min(options.rounds ?? ROUNDS, Math.floor(WORK / perRound)))
  const random = seeded(n * 2654435761 + Math.round(first / 1000) + Math.round(yours * 1e6))
  const twin = (s, k) => {
    const i = lo + Math.floor(random() * span), entry = bars[i].o, t = bars[i].t
    return { id: 'R' + k, t, symbol: market.symbol, dir: s.dir, kind: 'market', entry,
      stop: entry * (1 - s.dir * s.stop), target: entry * (1 + s.dir * s.target), until: t + s.duration, edited: false }
  }
  const averages = new Float64Array(rounds)
  let beaten = 0, sum = 0, used = 0
  for (let round = 0; round < rounds; round++) {
    let pending = shapes.map((s, k) => ({ s, k })), total = 0, count = 0
    for (let attempt = 0; attempt < TRIES && pending.length; attempt++) {
      const out = verifySignals(pending.map(({ s, k }) => twin(s, k)), market, assumptions)
      const retry = []
      out.forEach((o, j) => { if (Number.isFinite(o.net)) { total += o.net; count++ } else retry.push(pending[j]) })
      pending = retry
    }
    if (!count) continue
    const avg = total / count
    averages[used++] = avg
    sum += avg
    if (avg >= yours) beaten++
  }
  if (!used) return { ...base, status: 'none' }
  const p = (1 + beaten) / (used + 1)
  const status = yours <= 0 ? 'losing' : p <= alpha ? 'beats' : 'matches'
  return { ...base, status, random: sum / used, beaten, share: beaten / used, p, rounds: used }
}

const r = x => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(2) + 'R'

/** One plain sentence for a person. */
export function randomSentence(e) {
  if (e.status === 'none') return 'Too few scored signals to compare with random entries.'
  const pair = `Random entries in the same market made ${r(e.random)} a signal on average; these made ${r(e.yours)}.`
  const sets = e.rounds.toLocaleString('en-US')
  const did = e.share < 0.01 ? 'Fewer than 1%' : Math.round(e.share * 100) + '%'
  if (e.status === 'beats') return `${pair} ${did} of ${sets} random sets did as well, so the entry timing adds something.`
  if (e.status === 'losing') return `${pair} ${e.random > 0 ? 'These lost money after costs.' : 'Neither made money after costs.'}`
  return `${pair} ${did} of ${sets} random sets did as well, so the entry timing adds nothing clear.`
}
