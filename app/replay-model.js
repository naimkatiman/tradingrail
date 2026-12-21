import { chartData } from './charts.js'
import { halfSpread, result, settings, verifySignals } from '../lib/proof.js'
import { begin, advance } from '../lib/practice.js'
import { time, day, multiple } from './ui.js'

export const STOP={min:5,max:150,step:1},REWARD={min:.5,max:5,step:.1}
// Candles on the desk unless the reader chooses a window. A phone shows
// fewer, wider candles across its width.
export const SHOWN={wide:40,narrow:18,short:24}
export const WINDOWS=[12,14,18,24,40,55]

// The bundled synthetic example opens on a finished sample trade, so the
// first screen shows the whole loop: a Buy on a revealed close, its stop and
// target, and how it ended. The practice engine plays it with the desk's
// default plan from SAMPLE candles before the usual start, whatever the
// result. The sample is kept apart from the practice history, so no count,
// total, card or report can include it; only the views draw it.
export const SAMPLE=8
export function opening(market,costs={}) {
  const start=begin(market),from=start.cursor-SAMPLE,plain={practice:start,sample:null}
  if(from<2)return plain
  const control={...costs,stopBps:30,reward:1.5}
  let state=advance(begin(market,from),market,'buy',control)
  for(let k=0;state.position&&k<200;k++)state=advance(state,market,'next',control)
  if(state.position||state.cursor>=market.bars.length)return plain
  return {practice:{...state,history:[]},sample:{...state.history.at(-1),sample:true}}
}
// The desk a dataset opens on. Only the bundled example has a sample.
export const startDesk=(data,costs)=>!data.market?{practice:null,sample:null}:
  data.demo?opening(data.market,costs):{practice:begin(data.market),sample:null}
// The sample, once its close is revealed. The last closed trade is your
// newest, else the sample before you have one.
export const sampleOf=(ctx,r)=>ctx.practiceSample?.observedCount<=r.cursor?ctx.practiceSample:null
export const lastClosed=(ctx,r)=>r.history.at(-1)??sampleOf(ctx,r)

// Planned levels use the engine's own rule: distances are measured from the
// last revealed close, the fill happens at the next open.
export function bracket(close,side,bps,reward) {
  const unit=close*bps/10000
  return {dir:side,stop:close-side*unit,target:close+side*unit*reward}
}

// A dragged price becomes the nearest allowed setting on the side it is on.
export function fromStop(close,level) {
  const side=level>close?-1:1
  const bps=Math.round(Math.abs(level-close)/close*10000/STOP.step)*STOP.step
  return {side,bps:Math.max(STOP.min,Math.min(STOP.max,bps))}
}
export function fromTarget(close,side,bps,level) {
  const raw=(level-close)*side/(close*bps/10000)
  return Math.max(REWARD.min,Math.min(REWARD.max,Math.round(raw*10)/10))
}

// The window options on offer, and the one in use. A stored choice that is
// no longer on offer resolves to the nearest larger window, so the control
// always names what the desk draws.
export function windows(cursor,candles,narrow=false) {
  const shown=Math.min(cursor,55)
  const counts=WINDOWS.filter(n=>n===55||n<shown)
  const want=candles??(narrow==='short'?SHOWN.short:narrow?SHOWN.narrow:SHOWN.wide)
  return {shown,counts,chosen:counts.find(n=>n>=want)??counts.at(-1),want}
}

// Quotes are written with the decimals of the revealed quotes, never fewer
// than two, so a price reads the same in every place it appears.
export function precision(points) {
  let digits=2
  for(const p of points)for(const key of ['o','h','l','c']){
    const text=String(p[key]),dot=text.indexOf('.')
    if(dot>=0&&!text.includes('e'))digits=Math.max(digits,text.length-dot-1)
  }
  return Math.min(8,digits)
}
// The reading under the finger while a level is dragged: its price, the
// reward it makes (a gain, so it reads in the gain treatment whichever level
// moves), the risk, and the reward in R.
export function levelLines(model,kind){
  const {plan,show,last}=model,base=model.entry??last.c
  const risk=Math.abs(base-plan.stop),reward=Math.abs(plan.target-base)
  return {what:(kind==='stop'?'Stop ':'Target ')+show(plan[kind]),value:'Reward +'+show(reward)+' · '+(reward/(risk||1)).toFixed(1)+'R',money:'Risk -'+show(risk),sign:1}
}
// A level's distance from the fill in R. One R is the planned risk, planned
// entry to stop, the unit lib/proof.js scores the headline in, so a fill that
// gapped away from the planned close reads the same on the rail as above it.
export const levelR=(trade,level)=>trade.dir*(level-(trade.entry??trade.planned))/(Math.abs(trade.planned-trade.stop)||1)
export const formatter=digits=>value=>Number.isFinite(value)?value.toLocaleString('en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits}):'–'

// One linear scale. The trade's own levels stay on it so its risk and reward
// keep their true sizes, unless one is so far that the candles would shrink
// to a sliver; other levels join only when they are near. A level left off
// is named at the edge.
export function scale(low,high,levels,near=[]) {
  if(low===high){
    const pad=Math.abs(low)*.0005||.01
    low-=pad;high+=pad
  }
  let bottom=low,top=high
  for(const [list,span] of [[levels,2.5],[near,.6]]){
    const reach=(high-low)*span
    for(const level of list)if(Number.isFinite(level)&&level>=low-reach&&level<=high+reach){bottom=Math.min(bottom,level);top=Math.max(top,level)}
  }
  const pad=(top-bottom)*.06,min=bottom-pad,max=top+pad
  const rough=(max-min)/5
  const magnitude=10**Math.floor(Math.log10(rough))
  const stride=[1,1.5,2,2.5,3,4,5,6,8,10].find(n=>n*magnitude>=rough)*magnitude
  const ticks=[]
  for(let v=Math.ceil(min/stride)*stride;v<=max+stride*1e-9;v+=stride)ticks.push({v:Number(v.toPrecision(12))})
  return {min,max,ticks}
}

// The candle a time falls in: the one that opens at it, else the last that
// opened before it.
function candleAt(points,t) {
  let at=-1
  for(let i=0;i<points.length;i++){if(points[i].t<=t)at=i;else break}
  return at
}

// The plan tried on an earlier revealed candle: the order the practice engine
// would have placed at its close, scored by the engine's own rule over the
// candles revealed since, and nothing later. It answers "what would this plan
// have done from here" without reading a hidden candle. Null for the newest
// candle (that is the live plan) or when the desk has no plan.
export function trial(ctx,r,model,i){
  const {market}=ctx.data,p=model.points[i]
  if(!p||!model.plan||i>=model.points.length-1)return null
  const k=r.cursor-model.points.length+i
  if(market.bars[k]!==p&&market.bars[k]?.t!==p.t)return null
  const dir=model.plan.dir,bps=ctx.practiceStop,reward=ctx.practiceReward
  const opts=settings({...ctx.controls.costs,delay:0})
  const unit=p.c*bps/10000
  const signal={id:'T',symbol:market.symbol,t:p.t+(market.step||1),entry:p.c,dir,kind:'market',
    stop:p.c-dir*unit,target:p.c+dir*unit*reward,edited:false,until:null}
  const bars=market.bars.slice(k,r.cursor)
  const [row]=verifySignals([signal],{symbol:market.symbol,step:market.step,bars},opts)
  const at=t=>candleAt(model.points,t)
  const from=row.entryAt!=null?model.points.findIndex(q=>q.t===row.entryAt):-1
  const base={dir,plan:p.c,stop:signal.stop,target:signal.target,state:row.state,from:i,fill:from}
  if(row.entry==null)return {...base,entry:null,exit:null,net:null,to:i,open:false}
  if(row.state==='unfinished'){
    const last=model.points.at(-1)
    const live=result(dir,row.entry,last.c,halfSpread(market.bars[k+1],opts),halfSpread(last,opts),unit,opts)
    return {...base,entry:row.entry,exit:last.c,net:live.net,to:model.points.length-1,open:true}
  }
  const to=row.state==='time'?at(row.at-1):at(row.at)
  return {...base,entry:row.entry,exit:row.exit,net:row.net,to:to<0?model.points.length-1:to,open:false}
}

// The strip under the chart: for every revealed close but the newest, what
// the desk's plan would have scored had it been placed there, in R after
// costs (trial() above, lib/proof.js's own scoring over revealed candles).
// The newest close is the live order, so its row is null; a plan that never
// filled has net null.
export function outcomes(ctx,r,model){
  return model.points.map((p,i)=>{
    const t=trial(ctx,r,model,i)
    return t?{i,net:t.entry==null?null:t.net,state:t.state,open:t.open,to:t.to}:null
  })
}
// The strip's scale in R: one loss of the planned risk under zero, the
// planned target over it, widened only to hold every row.
export function resultAxis(reward,rows){
  let lo=-1.25,hi=reward+.25
  for(const row of rows)if(Number.isFinite(row?.net)){lo=Math.min(lo,row.net-.1);hi=Math.max(hi,row.net+.1)}
  return {lo,hi,ticks:[{r:-1},{r:0},{r:reward}]}
}
// Distance down a strip of height H for a result of v R: hi at 0, lo at H,
// so a gain rises over the zero line and a loss hangs under it.
export const stripAt=(axis,v,H)=>(axis.hi-v)/(axis.hi-axis.lo)*H
// Each scored close is a bar from the zero line to its result, under its own
// candle. a and b are screen y.
export function stripBars(rows,axis,top,height){
  const y=v=>top+stripAt(axis,v,height),zero=y(0)
  return rows.filter(row=>Number.isFinite(row?.net)).map(row=>({i:row.i,a:zero,b:y(row.net),tone:row.net<0?'loss':'gain',open:Boolean(row.open)}))
}
// The strip in words, for a screen reader, counted from the same rows.
// Empty when nothing is scored. Each close is counted once: a row still open
// (marked at the newest close) is only "still open", and best and worst are
// finished results.
export function floorSummary(rows,title){
  const scored=rows.filter(row=>Number.isFinite(row?.net))
  if(!scored.length)return ''
  const ended=scored.filter(row=>!row.open),open=scored.length-ended.length
  const count=test=>ended.filter(test).length,nets=ended.map(row=>row.net),even=count(row=>row.net===0)
  const parts=[...ended.length?[count(row=>row.net>0)+' ahead',count(row=>row.net<0)+' behind']:[],...even?[even+' even']:[],...open?[open+' still open']:[]]
  return title+', at '+scored.length+' revealed close'+(scored.length===1?'':'s')+': '+parts.join(', ')+
    (ended.length?', after costs. Best '+multiple(Math.max(...nets))+', worst '+multiple(Math.min(...nets))+'.':'.')
}
export const stripTicks=(axis,top,height)=>axis.ticks.map(t=>({r:t.r,y:top+stripAt(axis,t.r,height)}))
// The ticks named in words: the stop's -1R and the target. Zero is the
// strip's dark line between them.
export const stripNames=axis=>axis.ticks.filter(t=>t.r!==0)

// Everything the desk draws, from revealed observations only.
export function deskModel(ctx,r,narrow=false) {
  const {market}=ctx.data,data=chartData(ctx,r)
  const points=data.points.slice(-windows(r.cursor,ctx.candles,narrow).chosen)
  const last=points.at(-1),before=points.at(-2)
  const position=r.position,signal=position?.signal
  const done=r.cursor===market.bars.length
  const entry=Number.isFinite(position?.entry)?position.entry:null
  const plan=signal?{dir:signal.dir,planned:signal.entry,stop:signal.stop,target:signal.target,locked:true}:
    done?null:{...bracket(last.c,ctx.practiceSide===-1?-1:1,ctx.practiceStop,ctx.practiceReward),planned:last.c,locked:false}
  // What the position would score if it ended at the last revealed close.
  const open=entry==null?null:result(signal.dir,entry,last.c,halfSpread(market.bars[position.start],position.opts),
    halfSpread(last,position.opts),Math.abs(signal.entry-signal.stop),position.opts)
  // The candle the position was filled on, while it is still on the desk.
  const filled=entry==null?-1:points.findIndex(p=>p.t===market.bars[position.start].t)
  // Where the position's zones begin: its fill candle, or the left edge once
  // that candle has scrolled off the desk.
  const since=entry==null?-1:filled>=0?filled:0
  // The last closed practice trade, while its fill is on the desk and no
  // other position is open. fresh: it closed on the latest step.
  const row=position?null:lastClosed(ctx,r)
  let closed=null
  if(row&&row.entry!=null&&row.exit!=null){
    // The step that closed it revealed exactly one candle: the exit's. A time
    // exit uses the close of the candle before its limit.
    const seen=market.bars[row.observedCount-1].t
    // A fill already off the desk starts the zones at its left edge.
    const at=points.findIndex(p=>p.t===row.entryAt),from=at>=0?at:row.entryAt<points[0].t?0:-1
    const to=row.state==='time'?candleAt(points,row.at-1):points.findIndex(p=>p.t===seen)
    // A stop the exit open gapped through: the trade left at a worse price
    // than the level, and its tag names that price (out) rather than the
    // stop's. A target filled past its level keeps the level's name.
    const level=row.state==='stop'||row.state==='target'?row[row.state]:null
    const gapped=row.state==='stop'&&row.dir*(row.exit-level)<-1e-9
    if(from>=0&&to>=from)closed={dir:row.dir,planned:row.planned,entry:row.entry,exit:row.exit,stop:row.stop,target:row.target,state:row.state,net:row.net,from,to,cut:at<0,fresh:row.observedCount===r.cursor,gapped,out:level==null?null:gapped?row.exit:level}
  }
  let low=Infinity,high=-Infinity
  for(const p of points){low=Math.min(low,p.l);high=Math.max(high,p.h)}
  const oneDay=last.t-points[0].t<86400000
  const marks=Math.min(points.length,narrow===true?3:5)
  const times=Array.from({length:marks},(_,k)=>{
    const i=Math.round(k*(points.length-1)/(marks-1||1))
    return {i,label:oneDay?time(points[i].t):day(points[i].t)}
  })
  const show=formatter(precision(data.points))
  // One trade on the desk at a time: on the step a trade closes, the board
  // shows that trade with its own stop and target, and the next order rests
  // until the next step or until its settings are touched on this one.
  const rest=Boolean(closed?.fresh)&&!position&&Boolean(plan)&&ctx.practicePlan!==ctx.practice
  const range=rest?scale(low,high,[closed.stop,closed.target,closed.entry,closed.out]):
    scale(low,high,[plan?.stop,plan?.target,entry],closed?.fresh?[closed.stop,closed.target]:[])
  // Axis ticks are round numbers: they carry only the decimals that tell
  // them apart, so the gutter stays narrow. Prices keep the full format.
  const places=Math.max(0,...range.ticks.map(t=>{const text=String(t.v),dot=text.indexOf('.');return dot<0?0:text.length-dot-1}))
  const axis=formatter(Math.min(places,precision(data.points)))
  for(const tick of range.ticks)tick.label=axis(tick.v)
  return {symbol:market.symbol,step:data.step,points,last,change:before?last.c-before.c:0,done,plan,entry,filled,since,open,closed,rest,
    ...range,times,narrow,show}
}
