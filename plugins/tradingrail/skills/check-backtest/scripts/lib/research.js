import { lowerBound, settings, verifySignals } from './proof.js'

export const mean = values => values.length ? values.reduce((x,y) => x + y, 0) / values.length : null

export function summary(rows) {
  const series = []
  const reasons = {}
  const scored = rows.filter(r => Number.isFinite(r.net)).sort((a,b) => a.at - b.at)
  let gross = 0, net = 0, cost = 0, peak = 0, drawdown = 0, wins = 0, gains = 0, losses = 0, streak = 0, longest = 0
  for (const r of rows) reasons[r.state] = (reasons[r.state] ?? 0) + 1
  for (const r of scored) {
    gross += r.gross
    cost += r.cost
    net += r.net
    if (r.net > 0) { gains += r.net; wins++ }
    else losses -= r.net
    peak = Math.max(peak, net)
    drawdown = Math.max(drawdown, peak - net)
    streak = r.net < 0 ? streak + 1 : 0
    longest = Math.max(longest, streak)
    series.push({ t:r.at, net, gross, cost, drawdown: peak - net, id:r.id })
  }
  const n = scored.length
  return { n, total:rows.length, reasons, wins, rate:n ? wins/n : null, gross, net, cost, drawdown, longest,
    factor:losses ? gains/losses : null, avg:n ? net/n : null, series }
}

function environment(r, market) {
  // No partial candle or post-publication price contributes to this label.
  const { bars, step } = market
  let end = lowerBound(bars, r.t)
  if (end && bars[end - 1].t + step > r.t) end--
  if (end < 21) return 'Insufficient history'
  const start = end - 21
  if (step && bars[end - 1].t - bars[start].t !== 20 * step) return 'Insufficient history'
  let path = 0
  for (let i=start+1; i<end; i++) path += Math.abs(bars[i].c - bars[i-1].c)
  const change = bars[end - 1].c - bars[start].c
  if (!path || Math.abs(change)/path < 0.4) return 'Range'
  return change > 0 ? 'Rising' : 'Falling'
}

export function holdout(rows, fraction = 0.3) {
  if (!(fraction > 0 && fraction < 1)) throw Error('Holdout must be a fraction between 0 and 1.')
  const ordered = [...rows].sort((a,b) => a.t - b.t)
  const cutoff = ordered[Math.floor(ordered.length * (1 - fraction))]?.t ?? null
  const earlier = rows.filter(r => r.t < cutoff)
  const train = earlier.filter(r => r.at != null && r.at < cutoff)
  const later = rows.filter(r => r.t >= cutoff)
  const a = summary(train), b = summary(later)
  const status = a.n < 30 || b.n < 30 ? 'Small sample'
    : a.avg > 0 && b.avg <= 0 ? 'Sign reversal'
    : b.avg <= 0 ? 'Non-positive holdout'
    : b.avg < a.avg / 2 ? 'Weaker holdout' : 'Positive holdout'
  return { cutoff, train:a, test:b, purged:earlier.length - train.length, status }
}

export function bootstrap(rows, riskPct = 1, seed = 41729, capture = null) {
  if (!Number.isFinite(riskPct) || riskPct <= 0 || riskPct > 10) throw Error('Use risk above 0 and up to 10 percent.')
  const rs = rows.filter(r => Number.isFinite(r.net)).sort((a,b) => a.at - b.at).map(r => r.net)
  if (rs.length < 10) return null
  let state = seed >>> 0
  const random = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 4294967296
  }
  const paths = 1000, horizon = Math.min(250, rs.length), block = 5
  const finishes = [], drawdowns = []
  let quarter = 0, half = 0, zero = 0
  for (let path = 0; path < paths; path++) {
    const curve=capture?new Float64Array(horizon+1):null
    if(curve)curve[0]=1
    let value = 1, peak = 1, worst = 0, index = 0
    for (let i = 0; i < horizon; i++) {
      if (i % block === 0) index = Math.floor(random() * rs.length)
      value *= Math.max(0, 1 + rs[index] * riskPct / 100)
      if (!Number.isFinite(value)) throw Error('Stress values overflow. Check your stop distances and account units.')
      index = (index + 1) % rs.length
      peak = Math.max(value, peak)
      worst = Math.max(worst, 1 - value/peak)
      if(curve)curve[i+1]=value
    }
    if(capture)capture({id:path,curve,worst,finish:value-1})
    finishes.push(value - 1)
    drawdowns.push(worst)
    if (worst >= 0.25) quarter++
    if (worst >= 0.5) half++
    if (value === 0) zero++
  }
  finishes.sort((a,b) => a - b)
  drawdowns.sort((a,b) => a - b)
  return { seed, horizon, paths, block, riskPct, p05: finishes[49], median: finishes[499], p95: finishes[949],
    dd95: drawdowns[949], quarter: quarter / paths, half: half / paths, zero: zero / paths }
}

export function study(signals, market, assumptions, fraction = 0.3, riskPct = 1) {
  const opts = settings(assumptions)
  const rows = verifySignals(signals, market, opts)
  const groups = new Map()
  for (const r of rows) {
    const label = environment(r, market)
    if (!groups.has(label)) groups.set(label, [])
    groups.get(label).push(r)
  }
  const scenarios = [
    ['Current model', opts],
    ['No added costs', { ...opts, spread: 0, slip: 0, fee: 0 }],
    ['Double costs', { ...opts, spread: Math.min(500,opts.spread*2), slip: Math.min(500,opts.slip*2), fee: Math.min(500,opts.fee*2) }],
    ['Later entry', { ...opts, delay: Math.min(86400,opts.delay + (market.step ? market.step / 1000 : 30)) }]
  ]
  const sensitivity = scenarios.map(([name, options], i) => {
    const scored = i ? verifySignals(signals, market, options) : rows
    const { n, avg, drawdown, net } = summary(scored)
    return { name, options, n, avg, drawdown, net }
  })
  const regimes = [...groups].map(([name, list]) => ({ name, ...summary(list) }))
  const matched=rows.filter(r=>r.state!=='different'&&r.state!=='edited')
  return { rows, summary: summary(rows), split: holdout(matched, fraction), stress: bootstrap(rows, riskPct), regimes, sensitivity }
}

export function stressPaths(rows,riskPct) {
  const paths=[]
  const stats=bootstrap(rows,riskPct,41729,p=>paths.push(p))
  paths.sort((a,b)=>a.worst-b.worst || a.id-b.id)
  return {stats,paths}
}

export function breachSummary(paths,limitPct) {
  if(!paths.length)return null
  if(!Number.isFinite(limitPct)||limitPct<=0||limitPct>100)throw Error('Choose a drawdown boundary above zero and up to 100 percent.')
  const count=paths.reduce((n,path)=>n+Number(path.worst>=limitPct/100),0)
  return {n:paths.length,count,fraction:count/paths.length}
}
