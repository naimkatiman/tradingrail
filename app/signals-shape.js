import { levels } from '../lib/levels.js'
import { day, amount } from './ui.js'

// The view's two meaning colours. A loss is a cool red, so it never reads as
// the blue-grey of the cost layer; a gain is the shell's green. mark fills the
// model and the flat chart, text is the readable tone (5:1 or better on white).

// Date ticks along the run, in priority order: the first exit, the last,
// then evenly spaced exits between that fall on a new day. t: the exit times
// (index 0 the origin). most: how many to offer; the axis drops any that
// would collide.
export function dateTicks(t,n,most=4){
  if(!n)return []
  const out=[{i:1,text:day(t[1])}]
  if(n>1&&day(t[n])!==day(t[1]))out.push({i:n,text:day(t[n])})
  const seen=new Set(out.map(o=>o.text))
  for(let k=1;k<most-1;k++){
    const i=1+Math.round(k*(n-1)/(most-1)),text=day(t[i])
    if(!seen.has(text)){seen.add(text);out.push({i,text})}
  }
  return out
}

// The numbers behind the SignalProof picture, shared by the 3D model, the
// flat chart and the readouts so all of them show the same values. Nothing
// here computes a result: every value is read from the summary series and the
// verified rows that lib/ produced.
//
// points: chartData().points, index 0 the origin, then one per scored exit.
// draw: the drawdown chart, where the ridge is the decline below the peak.
export function signalModel(points,draw=false){
  const n=Math.max(0,points.length-1)
  const net=new Float64Array(n+1),gross=new Float64Array(n+1),fees=new Float64Array(n+1),trade=new Float64Array(n),tradeGross=new Float64Array(n)
  const stop=new Float64Array(n),target=new Float64Array(n),kind=new Array(n),t=new Float64Array(n+1)
  // The two strata as running sums: what the spread and what fee plus slippage had taken by each exit.
  const spreadAt=new Float64Array(n+1),chargesAt=new Float64Array(n+1)
  // The worst losing streak by each exit, counted as lib/research.js summary() counts longest.
  const streak=new Uint32Array(n+1)
  let lo=0,hi=0,laneLo=0,laneHi=0,wins=0,losses=0,spread=0,charges=0,run=0
  t[0]=points[0]?.t??0
  for(let i=1;i<=n;i++){
    const p=points[i],o=p.order
    net[i]=draw?(p.drawdown||0):p.net
    gross[i]=draw?net[i]:Math.max(p.gross,p.net)
    t[i]=p.t
    lo=Math.min(lo,net[i]);hi=Math.max(hi,gross[i])
    const k=i-1,v=o?.net??0
    trade[k]=v
    tradeGross[k]=o?.gross??v
    kind[k]=o?.state||'other'
    // The cost splits into the spread and the charges (fee and slippage) that
    // lib/proof.js result() reports for every exit; their running sums are the
    // two strata of the cost layer, charges next to the result after costs.
    if(Number.isFinite(o?.spread))spread+=o.spread
    if(Number.isFinite(o?.charges))charges+=o.charges
    fees[i]=draw?net[i]:Math.min(gross[i],net[i]+charges)
    chargesAt[i]=fees[i]-net[i];spreadAt[i]=gross[i]-fees[i]
    const path=reach(o)
    stop[k]=path.stop;target[k]=path.target
    laneLo=Math.min(laneLo,v,Math.min(tradeGross[k],0));laneHi=Math.max(laneHi,v,tradeGross[k])
    if(v>0)wins++
    else if(v<0)losses++
    run=v<0?run+1:0
    streak[i]=Math.max(streak[k],run)
  }
  const marks=n?levels(lo,hi,5):[0]
  const step=marks.length>1?marks[1]-marks[0]:1
  // The scale runs to the next round level past the data, so the top label
  // sits on the model and the highest point can be read against it.
  const top=hi>0?Math.ceil(hi/step-1e-9)*step:0,bottom=lo<0?Math.floor(lo/step+1e-9)*step:0
  laneLo=Math.min(laneLo,-1);laneHi=Math.max(laneHi,1)
  const kinds=exitKinds(trade,kind,tradeGross)
  return {n,net,gross,fees,t,trade,tradeGross,stop,target,kind,kinds,rows:laneRows(kinds),draw,lo,hi,top,bottom,step,laneLo,laneHi,wins,losses,spread,charges,spreadAt,chargesAt,streak}
}

// Where the run stood at exit i, split the way the cost layer is drawn: the
// result before costs, what the spread took, what fee and slippage took, and
// the result after costs. A held finger reads this into the headline.
export function runAt(model,i){
  const k=Math.max(0,Math.min(model.n,Math.round(i)||0))
  return {i:k,gross:model.gross[k],spread:model.spreadAt[k],charges:model.chargesAt[k],net:model.net[k]}
}

// The legend's three terms as printed beside the result after costs, so that
// before costs less both strata is that result to the cent. The figure and
// the result before costs print as rounded; the two strata share the cents
// those leave, each moved at most one cent off its own rounding, onto the
// stratum its rounding favours most and never below zero. A figure that
// rounds to zero carries no sign (float residue left 3.55e-15 of spread at
// 0 bps, which would print as -0.00R). format: a number to its signed text
// (ui.js multiple).
export function costTerms(gross,spread,charges,net,format){
  const cents=v=>Math.round(Number(amount(v).replace(/,/g,''))*100)
  const G=cents(gross),N=cents(net),c=[cents(spread),cents(charges)],raw=[spread*100,charges*100]
  for(let d=G-N-c[0]-c[1],guard=0;d&&guard<4;guard++,d=G-N-c[0]-c[1]){
    const step=Math.sign(d),room=k=>step>0||c[k]>0
    // A cent goes to the stratum rounded down the most, or comes off the one rounded up the most.
    const lean=k=>step*(raw[k]-c[k])
    const k=room(0)&&(!room(1)||lean(0)>=lean(1))?0:1
    if(!room(k))break
    c[k]+=step
  }
  const shown=v=>{const text=format(v);return /[1-9]/.test(text)?text:format(0)}
  return {figure:shown(N/100),gross:shown(G/100),spread:shown(-c[0]/100),charges:shown(-c[1]/100)}
}

// The headline's words while a finger holds exit i, each scoped to the first
// i exits: the figure, the three terms (the worst losing streak so far on the
// drawdown chart) and the count beside the figure. rest: that count's words
// for the whole history ('126 trades', or with the test's name before it).
// format: a number to its signed text (ui.js multiple); the terms add up as
// printed (costTerms).
export function heldReading(model,i,format,rest){
  const at=runAt(model,i)
  return {i:at.i,net:at.net,...costTerms(at.gross,at.spread,at.charges,at.net,format),
    streak:String(model.streak[at.i]),scope:at.i<model.n?String(rest).replace(/\d+ trades$/,at.i+' of '+model.n+' trades'):String(rest)}
}

// The two cost strata over the whole history, summed from the verified rows
// the summary scored (lib/proof.js result() reports spread and charges for each).
export function costSplit(rows){
  let spread=0,charges=0
  for(const row of rows||[])if(Number.isFinite(row.net)){spread+=row.spread||0;charges+=row.charges||0}
  return {spread,charges}
}

export function laneRows(kinds,gap=.32){
  let at=0
  const rows=kinds.map(g=>{
    const hi=Math.max(0,g.hi),lo=Math.min(0,g.lo),wide=Math.max(hi-lo,.5)
    // A row with only gains (or only losses) keeps a sliver past its zero, so its zero line stays visible.
    const pad=(wide-(hi-lo))/2
    const top=at,zero=top+pad+hi
    at=top+wide+gap
    return {key:g.key,top,zero,bottom:top+wide}
  })
  return {rows,span:Math.max(.5,at-gap)}
}

// Which exits made or lost the result: the scored exits grouped by how they
// closed, each with its count, the sum of their results after costs (the
// groups add up to the total) and its most telling exit, the largest gain of
// a group that made money and the deepest loss of one that lost it. Ties go
// to the exit nearest the middle of the run.
const ORDER=['target','stop','time']
export function exitKinds(trade,kind,gross=trade){
  const groups=new Map(),n=trade.length
  for(let k=0;k<n;k++){
    const key=kind[k]
    if(!groups.has(key))groups.set(key,{key,n:0,net:0,exits:[],lo:0,hi:0})
    const g=groups.get(key)
    g.n++;g.net+=trade[k];g.exits.push(k)
    g.lo=Math.min(g.lo,trade[k],gross[k]);g.hi=Math.max(g.hi,trade[k],gross[k])
  }
  const out=[]
  for(const g of groups.values()){
    const sign=g.net<0?-1:1,mid=(n-1)/2
    let pick=g.exits[0]
    for(const k of g.exits){
      const better=sign*trade[k]>sign*trade[pick],same=trade[k]===trade[pick]
      if(better||(same&&Math.abs(k-mid)<Math.abs(pick-mid)))pick=k
    }
    out.push({key:g.key,n:g.n,net:g.net,pick,lo:g.lo,hi:g.hi})
  }
  const rank=key=>{const i=ORDER.indexOf(key);return i<0?ORDER.length:i}
  return out.sort((a,b)=>rank(a.key)-rank(b.key)||b.n-a.n)
}

// Where the stop and the target sat for one trade, in R from its entry, so
// the selected trade's path can be drawn on the lane's own scale. Missing
// prices give NaN and draw nothing.
export function reach(order){
  if(!order||!Number.isFinite(order.entry))return {stop:NaN,target:NaN}
  const risk=Math.abs(order.planned-order.stop)
  if(!(risk>0))return {stop:NaN,target:NaN}
  const at=price=>Number.isFinite(price)?order.dir*(price-order.entry)/risk:NaN
  return {stop:at(order.stop),target:at(order.target)}
}

// The exit a scrub position names: p from 0 (first exit) to 1 (last).
export const exitAt=(p,n)=>n<1?0:1+Math.max(0,Math.min(n-1,Math.round(p*(n-1))))
export const placeOf=(i,n)=>n<2?1:(i-1)/(n-1)

// One run of a profile on one side of zero: [x0,y0,x1,y1] pieces, split
// where the line crosses zero so a gain and a loss never share a face.
export function crossings(ys,x){
  const out=[]
  for(let i=0;i+1<ys.length;i++){
    const a=ys[i],b=ys[i+1],xa=x(i),xb=x(i+1)
    if(a*b<0){
      const t=a/(a-b),xm=xa+(xb-xa)*t
      out.push([xa,a,xm,0],[xm,0,xb,b])
    }else out.push([xa,a,xb,b])
  }
  return out
}

// Plain words for the answer, from the signs of the totals.
export function verdict(s,draw){
  if(!s.n)return 'No scored exits yet.'
  if(draw)return s.drawdown>0?'Deepest fall after costs.':'Never fell after costs.'
  if(s.net>0)return 'Profitable after costs.'
  if(s.gross>0)return 'Costs turn the profit into a loss.'
  if(s.net===0)return 'Breaks even after costs.'
  return 'Loses money, even before costs.'
}
