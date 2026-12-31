import { mean } from './research.js'

function median(values) {
  const sorted = [...values].sort((a,b) => a - b)
  return (sorted[Math.floor((sorted.length - 1)/2)] + sorted[Math.floor(sorted.length/2)]) / 2
}

export const flagLabels = {
  quick: 'Larger entry after loss',
  size: 'At least 2× median size',
  stop: 'No recorded stop'
}

// Look only at completed positions known before this position opened. Comparing
// lot sizes across instruments can be misleading because contract sizes differ.
export function journal(trades) {
  const closed = [...trades].sort((a,b) => a.t - b.t)
  const openings = [...trades].sort((a,b) => a.open - b.open)
  const byMarket = new Map(), marked = new Map()
  let cursor = 0
  for (const tr of openings) {
    while (cursor < closed.length && closed[cursor].t < tr.open) {
      const prev = closed[cursor++]
      const list = byMarket.get(prev.symbol) ?? []
      list.push(prev)
      if (list.length > 20) list.shift()
      byMarket.set(prev.symbol,list)
    }
    const recent = byMarket.get(tr.symbol) ?? []
    const last = recent.at(-1)
    const baseline = recent.length >= 5 ? median(recent.map(x => x.lots)) : null
    const flags = []
    if (baseline && tr.lots >= baseline * 2) flags.push('size')
    if (baseline && tr.lots >= baseline * 1.5 && last.net < 0 && tr.open - last.t <= 900000) flags.push('quick')
    if (tr.hasStop === false) flags.push('stop')
    marked.set(tr, { ...tr, flags, baseline })
  }
  const rows = closed.map(t => marked.get(t))
  let net = 0, peak = 0, drawdown = 0, streak = 0, worst = 0, wins = 0
  const series = rows.map(r => {
    net += r.net
    peak = Math.max(peak, net)
    drawdown = Math.max(drawdown, peak - net)
    streak = r.net < 0 ? streak + 1 : 0
    worst = Math.max(worst, streak)
    if (r.net > 0) wins++
    return { t:r.t, net }
  })
  const flags = Object.keys(flagLabels).map(key => {
    const group = rows.filter(r => r.flags.includes(key))
    const eligible = rows.filter(r => key === 'stop' ? r.hasStop != null : r.baseline !== null)
    return { key, n:group.length, coverage:eligible.length, sum:group.reduce((a,r) => a+r.net,0) }
  })
  const sessions = [0,8,16].map(hour => {
    const items = rows.filter(r => Math.floor(new Date(r.open).getUTCHours()/8)*8 === hour)
    return { hour, n:items.length, avg:mean(items.map(x=>x.net)), net:items.reduce((a,r)=>a+r.net,0) }
  })
  return { rows, series, flags, sessions, drawdown, net, worst, wins,
    rate:rows.length ? wins / rows.length : null, flagged:rows.filter(x => x.flags.length).length }
}

// Subtract the external end-of-period flow before measuring each period's
// return. Stop linking a performance series once positive capital is exhausted.
export function copyRisk(points) {
  if (!points.length) return null
  if (!(points[0].balance > 0 && points[0].equity > 0 && points[0].flow === 0)) throw Error('Invalid account baseline.')
  let eq = 1, bal = 1, peak = 1, highBal = 1, maxDD = 0, balanceDD = 0
  let worstFloat = 0, floatRate = null, maxInterval = 0, flow = 0, under = 0, lossOfCapital = false
  let unknownBalance = false
  const series = points.map((p,i) => {
    const last = points[i-1]
    const priorEquityLost=lossOfCapital, priorBalanceLost=unknownBalance
    if (last) {
      maxInterval = Math.max(maxInterval, p.t-last.t)
      flow += p.flow
      if (!lossOfCapital) {
        eq *= Math.max(0,(p.equity - p.flow)/last.equity)
        peak = Math.max(peak,eq)
        maxDD = Math.max(maxDD,1-eq/peak)
        if (eq === 0 || p.equity <= 0) lossOfCapital = true
      }
      if (!unknownBalance) {
        bal *= Math.max(0,(p.balance - p.flow)/last.balance)
        highBal = Math.max(highBal,bal)
        balanceDD = Math.max(balanceDD,1-bal/highBal)
        if (bal === 0 || p.balance <= 0) unknownBalance = true
      }
      if (!Number.isFinite(bal) || !Number.isFinite(eq)) throw Error('Review account units and cash flows.')
    }
    const floating = Math.max(0,p.balance - p.equity)
    if (floating > 0) under++
    worstFloat = Math.max(worstFloat, floating)
    if (p.balance > 0) floatRate = Math.max(floatRate ?? 0, floating / p.balance)
    return { t:p.t, equity:priorEquityLost ? null : eq - 1, balance:priorBalanceLost ? null : bal - 1,
      floating, dd:priorEquityLost ? null : 1 - eq / peak }
  })
  const interval = maxInterval / 3600000
  return { series, maxDD, balanceDD, worstFloat, floatRate, interval, under, flow,
    lossOfCapital, unknownBalance, equityReturn:lossOfCapital ? null : eq - 1,
    balanceReturn:unknownBalance ? null : bal - 1 }
}

// A day is the trader's local civil day at the supplied fixed UTC offset.
// Keep the original row and UTC execution coordinates for the statement.
export function tradingWeek(rows, offset=0) {
  if(!Number.isInteger(offset)||Math.abs(offset)>840)throw Error('Invalid calendar offset.')
  const groups=Array.from({length:42},(_,i)=>({index:i,day:Math.floor(i/6),slot:i%6,items:[],net:0,flags:0,wins:0}))
  for (const row of rows){
    const d=new Date(row.open+offset*60000)
    const weekday=(d.getUTCDay()+6)%7
    const cell=groups[weekday*6+Math.floor(d.getUTCHours()/4)]
    cell.items.push(row)
    cell.net+=row.net
    if(row.net>0)cell.wins++
    if(row.flags.length) cell.flags++
  }
  const used=groups.filter(cell=>cell.items.length)
  const byNet=used.slice().sort((a,b)=>a.net-b.net||a.index-b.index)
  const busy=used.slice().sort((a,b)=>b.items.length-a.items.length||a.index-b.index)
  const worst=byNet[0]?.net<0?byNet[0].index:null
  const best=byNet.at(-1)?.net>0?byNet.at(-1).index:null
  return {groups,worst,best,busy:busy[0]?.index??null,offset}
}

export function positionContext(rows, key, index) {
  if(!['quick','size','stop','all'].includes(key)) throw Error('Unknown pattern')
  const matches=key==='all'?rows:rows.filter(x=>x.flags.includes(key))
  if(!matches.length)return null
  const cursor=Math.max(0,Math.min(matches.length-1,index??matches.length-1))
  const entry=matches[cursor]
  // The median and preceding result use exactly the same closed-at-open
  // boundary and market as the flag calculation. An overlapping trade cannot
  // become context even if it has closed by the time of review.
  const history=rows.filter(r=>r.symbol===entry.symbol && r.t<entry.open).slice(-20)
  const prior=history.at(-1)
  const elapsed=prior?entry.open-prior.t:null
  return {entry,history,prior,elapsed,cursor,total:matches.length,ratio:entry.baseline?entry.lots/entry.baseline:null}
}
