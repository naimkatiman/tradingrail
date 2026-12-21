import { levels } from '../lib/levels.js'
import { day, amount } from './ui.js'

// The view's two meaning colours. A loss is a cool red, so it never reads as
// the amber of the cost layer; a gain is the shell's green. mark fills the
// model and the flat chart, text is the readable tone (5:1 or better on white).
export const GAIN={mark:'#3f9a7c',edge:'#2c7a5f',text:'#1c7559'}
export const LOSS={mark:'#cc4b61',edge:'#a8304a',text:'#b0283f'}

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

// What the depth axis names, in priority order: the dearest step at the
// front with the unit, the break-even band between its two sampled ends
// (band: [last profitable, first losing]), then the cheapest at the back,
// each with its unit, on any screen. Only the opened 3D draws the depth.
// drawn(v): whether the ridge at step v stands; a step's name stands only at
// its own ridge (the chosen one hides any it would cut).
export function depthTicks(max,band,drawn=()=>true){
  const out=[{v:max,text:max+' bps'}]
  if(band)out.push({v:(band[0]+band[1])/2,text:band[0]+'–'+band[1]+' bps'})
  out.push({v:0,text:'0 bps'})
  return out.filter(t=>!Number.isInteger(t.v)||drawn(t.v))
}

// The 3D button's words: it names the cost the opened ridges vary (spread on
// candles, slippage on recorded quotes), and promises no depth when there is
// none to show (the drawdown chart, no market). depth: the model's depth.
export function exploreWords(depth){
  if(!depth)return {label:'Explore in 3D',text:'Explore'}
  return depth.axis==='slip'?{label:'Explore every slippage in 3D',text:'All slippage'}:{label:'Explore every spread in 3D',text:'All spreads'}
}

// The numbers behind the SignalProof picture, shared by the 3D model, the
// flat chart and the readouts so all of them show the same values. Nothing
// here computes a result: every value is read from the summary series and the
// verified rows that lib/ produced.
//
// points: chartData().points, index 0 the origin, then one per scored exit.
// draw: the drawdown chart, where the ridge is the decline below the peak.
// depth: the ridges at every sampled spread (signals-even.js depthRows), or
// null. The value scale then holds them too; the drawdown chart has none.
export function signalModel(points,draw=false,depth=null){
  if(draw)depth=null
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
  // own: the chosen run's scale alone, the one the stand reads at rest (shownDepth).
  const own=scaleOf(n,lo,hi,5)
  if(depth&&n){lo=Math.min(lo,depth.lo);hi=Math.max(hi,depth.hi)}
  // Ridges either side of zero: finer levels, so the scale ends close to the data on both sides.
  const {top,bottom,step}=depth&&n?scaleOf(n,lo,hi,7):own
  laneLo=Math.min(laneLo,-1);laneHi=Math.max(laneHi,1)
  const kinds=exitKinds(trade,kind,tradeGross)
  return {n,net,gross,fees,t,trade,tradeGross,stop,target,kind,kinds,rows:laneRows(kinds),draw,depth:n?depth:null,lo,hi,top,bottom,step,own,laneLo,laneHi,wins,losses,spread,charges,spreadAt,chargesAt,streak}
}

// The scale runs to the next round level past the data, so the top label
// sits on the model and the highest point can be read against it.
function scaleOf(n,lo,hi,most){
  const marks=n?levels(lo,hi,most):[0]
  const step=marks.length>1?marks[1]-marks[0]:1
  return {top:hi>0?Math.ceil(hi/step-1e-9)*step:0,bottom:lo<0?Math.floor(lo/step+1e-9)*step:0,step}
}

// What the 3D stand draws: at rest the chosen run alone on its own scale;
// opened, every sampled spread in depth on the scale that holds them all.
export function shownDepth(model,open){
  const depth=open?model.depth:null
  const {top,bottom,step}=depth?model:model.own||model
  return {depth,top,bottom,step}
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
  return {i:at.i,net:at.net,...costTerms(at.gross,at.spread,at.charges,at.net,format),kinds:kindsAt(model,at.i),
    streak:String(model.streak[at.i]),scope:at.i<model.n?String(rest).replace(/\d+ trades$/,at.i+' of '+model.n+' trades'):String(rest)}
}

// The exit groups over the first i exits: the same buttons in the same order
// as the whole history (model.kinds), each with its count and its sum after
// costs so far. They add up to the run's result at exit i.
export function kindsAt(model,i){
  const k=Math.max(0,Math.min(model.n,Math.round(i)||0)),sums=new Map(model.kinds.map(g=>[g.key,{key:g.key,n:0,net:0}]))
  for(let j=0;j<k;j++){const g=sums.get(model.kind[j]);if(g){g.n++;g.net+=model.trade[j]}}
  return [...sums.values()]
}

// The two cost strata over the whole history, summed from the verified rows
// the summary scored (lib/proof.js result() reports spread and charges for each).
export function costSplit(rows){
  let spread=0,charges=0
  for(const row of rows||[])if(Number.isFinite(row.net)){spread+=row.spread||0;charges+=row.charges||0}
  return {spread,charges}
}

// The trade lane is one row per way a trade closed, in the order of the exit
// groups, all on one R scale so a +1.5R target stands half again as tall as a
// 1R stop hangs. Each row spans its own lowest to highest exit (before or
// after costs) and has its own zero. Offsets run down from the lane's top in
// R: top, zero and bottom of each row, with gap R between rows; span is the
// whole lane in R.
// Where each exit group's button stands beside the lane: world heights or
// screen pixels, either way up. Rows whose middles sit closer than one button
// (need) fan away from the lowest row, so the buttons never overlap and the
// lowest stays clear of the dates under the lane; roomy rows keep their middles.
export function rowButtons(rows,need){
  const mids=rows.map(r=>(r.top+r.bottom)/2)
  if(mids.length<2)return mids
  const pitch=Math.min(...mids.slice(1).map((m,j)=>Math.abs(mids[j]-m))),low=mids[mids.length-1]
  return pitch>=need?mids:mids.map(m=>low+(m-low)*need/pitch)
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

// The trades the lane draws when there are more exits than marks fit: each
// slot keeps its most telling trade (the largest move either way), so the
// largest gain and the deepest loss always stand on the lane.
export function laneSlots(trade,most){
  const n=trade.length
  if(n<=most)return Array.from({length:n},(_,i)=>i)
  const out=[]
  for(let s=0;s<most;s++){
    const a=Math.floor(s*n/most),b=Math.max(a+1,Math.floor((s+1)*n/most))
    let pick=a
    for(let i=a;i<b;i++)if(Math.abs(trade[i])>Math.abs(trade[pick]))pick=i
    out.push(pick)
  }
  return out
}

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

// Where the selected tag sits: side is '' (centred on its stem), 'sp-left'
// (the card to the left of the exit) or 'sp-right'; lift raises the card
// above a wide screen's cost card when no side clears it. Near an end of the
// run it leans inward; it never covers the card or leaves the screen. foot
// and knob (the card's top-left corner) are screen points in CSS pixels; knob
// is null where the cost control sits in the bar. roof(a,b)
// is the highest the foot may sit for a card spanning a to b (below the
// headline where the card would meet it), or one number for every span.
// left is where the card may start (right of the value levels). top is
// where the foot ends up for that side; shift moves a right-leaning card
// right of the levels.
// A wide screen's tag is the whole reading (three lines); a phone's is the result and how it closed.
export const TAG={narrow:{w:112,h:44},small:{w:176,h:44},wide:{w:272,h:86}}
// The cost card on a wide screen's right column (signals-stage.css .sp-handle).
export const CARD={w:228,h:108}
export function leanFor(p,foot,knob,small,width,roof=0,left=4){
  // Under 360 px the tag drops the closing reason (signals-stage.css), so it is narrower.
  const {w,h}=!small?TAG.wide:width<360?TAG.narrow:TAG.small
  const ceiling=typeof roof==='function'?roof:()=>roof
  const first=p>.62?'sp-left':p<.22?'sp-right':''
  const order=[first,...['','sp-left','sp-right'].filter(k=>k!==first)]
  // A card leaning right steps off the value levels by up to 14 px, its stem moving toward its corner.
  const nudge=k=>k==='sp-right'?Math.max(0,Math.min(14,left-(foot[0]-24))):0
  const span=k=>k==='sp-left'?[foot[0]-w+24,foot[0]+24]:k==='sp-right'?[foot[0]-24+nudge(k),foot[0]+w-24+nudge(k)]:[foot[0]-w/2,foot[0]+w/2]
  const low=k=>{const [a,b]=span(k);return ceiling(a,b)}
  const y=k=>Math.max(foot[1],low(k))
  // The card runs right of its corner and down to its break-even line.
  const handle=knob&&!small&&[knob[0]-4,knob[0]+CARD.w+4,knob[1]-4,knob[1]+CARD.h+4]
  const inside=k=>{const [a,b]=span(k);return a>=left&&b<=width-4}
  const clear=k=>{const [a,b]=span(k);return !handle||b<=handle[0]||a>=handle[1]||y(k)<=handle[2]||y(k)-h>=handle[3]}
  const side=order.find(k=>inside(k)&&clear(k))
  if(side!==undefined)return {side,lift:0,top:low(side),shift:nudge(side)}
  // Nothing clears the handle: the inward card rises over it, as far as the headline allows.
  const fallback=order.find(inside)??first
  const shift=nudge(fallback)
  // A card that only misses the screen or the levels stays at its point.
  if(clear(fallback))return {side:fallback,lift:0,top:low(fallback),shift}
  return {side:fallback,lift:Math.max(0,Math.min(y(fallback)-handle[2]+4,y(fallback)-low(fallback))),top:low(fallback),shift}
}

// How far the tag rises over its stem so it never covers the run it reads:
// its bottom (the foot less the 10 px stem, signals-stage.css) stands 6 px
// over the highest point of the run under the card's whole width, and the
// foot rises no higher than place.top (leanFor's roof). place: leanFor's
// answer; foot: the screen point in CSS px; w: the tag's width (TAG);
// high(a,b): the run's highest screen y between screen x a and b.
export function liftOver(place,foot,w,high){
  const s=place.shift||0
  const [a,b]=place.side==='sp-left'?[foot[0]-w+24,foot[0]+24]:place.side==='sp-right'?[foot[0]-24+s,foot[0]+w-24+s]:[foot[0]-w/2,foot[0]+w/2]
  const y=Math.max(foot[1],place.top),need=y-10-(high(a,b)-6)
  return Math.max(place.lift,Math.min(Math.max(0,y-place.top),Math.max(0,need)))
}

// The money line of one exit's readout: that trade's own cost, then where
// the run stands. The running total is left out at the last exit, where it is
// the headline; the drawdown chart reads the fall below the high instead.
// format: a number to its signed text (ui.js multiple).
export function exitMoney(p,i,n,draw,format){
  const o=p?.order
  const paid=Number.isFinite(o?.cost)&&!draw?'Cost '+format(-o.cost):''
  const run=draw?(p.drawdown?format(p.drawdown)+' below the high':'At a new high'):i<n?'running '+format(p.net):''
  const money=[paid,run].filter(Boolean).join(' · ')
  return money&&money[0].toUpperCase()+money.slice(1)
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
