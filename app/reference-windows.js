import { exposures } from '../lib/reference.js'

// The pure choices behind the FX exposure view: which windows count against
// the limit, the four holding periods on one scale, how far the limit may go
// and which window a change of period keeps. No DOM, so tests hold them.
export const periods=[1,5,10,20]

const date=d=>new Date(d+'T00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'})
// "10–17 Dec" inside one month, "28 Nov–5 Dec" across two.
export function span(start,end){
  const a=date(start),b=date(end)
  return start.slice(0,7)===end.slice(0,7)?a.split(' ')[0]+'–'+b:a+'–'+b
}

// The loss count: a window counts when it lost the limit or more.
export const reached=(p,limit)=>p.change*100<=-limit+1e-10
export const percent=n=>Number(n.toFixed(1))+'%'
// Every place that states the count words it the way reached counts it.
export const lost=limit=>'lost '+percent(limit)+' or more'
// The chip under the headline is the short form, 1%+ for 1% or more: a phone's
// first screen has room for few words. The sheet's note and the limit handle's
// spoken value spell it out.
export const countLine=(hits,size,limit)=>'<b id="fx-hit">'+hits+' of '+size+'</b> <span>lost</span> <b id="fx-level">'+percent(limit)+'+</b>'
export const tally=(hits,size,limit)=>hits+' of '+size+' windows '+lost(limit)
export const limitValue=(hits,size,limit)=>percent(limit)+', '+tally(hits,size,limit)

// All four holding periods and every chip's reading, computed once per
// dataset. Values by slot (end date), NaN before a period's first window.
// deepest is the deepest loss of any period, which bounds the limit.
export function horizons(rows,pair,units,side){
  const all={},bySlot={}
  let low=0
  for(const n of periods){
    all[n]=exposures(rows,pair,units,n,side)
    bySlot[n]=new Array(rows.length).fill(NaN)
    all[n].forEach((p,j)=>{bySlot[n][j+n]=p.change;low=Math.min(low,p.change)})
  }
  return {all,bySlot,deepest:-low}
}

// The deepest limit worth setting, in percent: the deepest loss of any
// period, rounded down to a tenth, never under 0.1.
export const ceilingOf=deepest=>Math.max(.1,Math.floor(deepest*1000+1e-9)/10)

// After a change of period: the first window ending on or after the shown
// end date, or the latest window when there is none or nothing was shown.
export function keepEnd(windows,end){
  const i=end?windows.findIndex(p=>p.end>=end):-1
  return i<0?windows.length-1:i
}

// The value range a period is drawn on: its own lowest and highest change,
// and always the loss limit, with a little air. Each period fits its own
// bars; the numbered levels say which scale is in use.
export function extent(values,limit){
  let low=-limit,high=0
  for(const v of values){if(v<low)low=v;if(v>high)high=v}
  const air=(high-low)*.03
  return {lo:low-air,hi:Math.max(high,(high-low)*.04)+air}
}

// Windows ranked from the best change to the worst; ties keep date order.
export function ranked(values){
  const order=values.map((v,i)=>i).sort((a,b)=>values[b]-values[a]||a-b)
  const rank=new Array(values.length)
  order.forEach((i,k)=>{rank[i]=k})
  return {order,rank}
}
