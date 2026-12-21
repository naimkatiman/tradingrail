import { verifySignals } from '../lib/proof.js'
import { summary } from '../lib/research.js'
import { zeroBand } from '../lib/landscape.js'

// How much the cost the stand's handle moves can grow before the history
// stops making money: the same replay lib/landscape.js runs for the Lab, on
// one row (the trader's own delay, fee and slippage) at every whole step of
// the handle, read by lib/landscape.js zeroBand(). Nothing is estimated
// between samples: the answer is the band between the last profitable step
// and the first losing one, as the Lab states it.
//
// Spread is varied on candles, slippage on recorded quotes (where the quotes
// already carry the spread). The answer does not depend on that value itself,
// so a drag of the handle reuses it.
let memo=null
export function breakEven(market,signals,costs){
  const axis=market?.step?'spread':'slip'
  const {[axis]:moved,...fixed}=costs||{}
  const key=JSON.stringify([axis,fixed])
  if(memo&&memo.market===market&&memo.signals===signals&&memo.key===key)return memo.out
  const out=sweep(market,signals,costs,axis)
  memo={market,signals,key,out}
  return out
}

function sweep(market,signals,costs,axis){
  const columns=axis==='spread'?Array.from({length:21},(_,i)=>i):Array.from({length:11},(_,i)=>i)
  const none={axis,band:null,profit:null,columns}
  if(!market||!signals?.length)return none
  const cells=[],curves=[]
  for(const cost of columns){
    const s=summary(verifySignals(signals,market,{...costs,[axis]:cost}))
    cells.push({i:cells.length,j:0,cost,n:s.n,avg:s.n?s.avg:null,net:s.n?s.net:null})
    // The running result after costs at this step, from the origin: one ridge in depth.
    const curve=new Float64Array(s.n+1)
    s.series.forEach((p,k)=>{curve[k+1]=p.net})
    curves.push({cost,n:s.n,net:s.n?s.net:0,curve})
  }
  const text=zeroBand({cells},{j:0})
  const band=/^Break-even band · /.test(text)?text.replace('Break-even band · ',''):null
  // The last sampled step that still made money, for the marker on the track.
  let last=-1
  for(let k=0;k<cells.length&&cells[k].avg>0;k++)last=k
  const allUp=text==='All sampled values positive',allDown=text==='All sampled values negative'
  return {axis,band,columns,profit:allUp?columns.at(-1):last>=0?columns[last]:null,allUp,allDown,
    next:band&&last+1<cells.length?columns[last+1]:null,curves}
}

// The ridges that stand one behind another in the stand's depth, one per
// sampled step of the handle's cost: the running result after costs lib/
// replayed at that step (x from 0 at the origin to 1 at its last exit), its
// total and the colour it wears (gain when it ends above zero, loss below).
// lo and hi: the lowest and highest point of any ridge, with zero.
const made=new WeakMap()
export function depthRows(even,most=600){
  if(!even?.curves)return null
  // One sweep gives one set of rows, so a spread step keeps the ridges as they are.
  const kept=made.get(even)
  if(kept&&kept.most===most)return kept.rows
  const out=rowsOf(even,most)
  made.set(even,{most,rows:out})
  return out
}
function rowsOf(even,most){
  let lo=0,hi=0
  const rows=even.curves.map(({cost,n,net,curve})=>{
    const {x,y}=thinRidge(curve,most)
    for(const v of y){lo=Math.min(lo,v);hi=Math.max(hi,v)}
    return {cost,n,x,y,final:net,tone:net>0?'gain':net<0?'loss':'flat'}
  })
  // band: the last sampled step that still made money and the first that did
  // not, where the ridges change colour (null when none breaks even).
  const band=even.band&&even.profit!=null&&even.next!=null?[even.profit,even.next]:null
  return {axis:even.axis,columns:even.columns,rows,lo,hi,band,words:even.band}
}

// A ridge of many exits kept to about 2 x most points: the origin, the last
// exit, and in each of most runs of exits its lowest and highest, in order.
// Every kept point is a real exit at its own place, so the ends, the peak,
// the trough and every sign the ridge takes survive. Nothing is smoothed.
export function thinRidge(curve,most=600){
  const n=curve.length-1
  if(n<=most*2){
    const x=new Float64Array(n+1)
    for(let k=0;k<=n;k++)x[k]=n?k/n:0
    return {x,y:Float64Array.from(curve)}
  }
  const keep=[0]
  for(let b=0;b<most;b++){
    const a=1+Math.floor(b*(n-1)/most),e=1+Math.floor((b+1)*(n-1)/most)
    let lo=a,hi=a
    for(let k=a;k<e;k++){if(curve[k]<curve[lo])lo=k;if(curve[k]>curve[hi])hi=k}
    if(lo===hi)keep.push(lo)
    else keep.push(Math.min(lo,hi),Math.max(lo,hi))
  }
  if(keep.at(-1)!==n)keep.push(n)
  return {x:Float64Array.from(keep,k=>k/n),y:Float64Array.from(keep,k=>curve[k])}
}

// Where the spread track turns: percentages of the track from min to max, up
// to profit the history still makes money, from loss on it does not (between
// them lies the unsampled band). notch: the break-even the words state, from
// its first sampled end to its last ([a, a] for an exact zero at a step), or
// null when no sample breaks even. Null when the sample cannot say.
export function evenZone(even,min,max){
  if(!even)return null
  const at=v=>Math.max(0,Math.min(100,(v-min)/((max-min)||1)*100))
  if(even.allUp)return {profit:100,loss:100,notch:null}
  if(even.allDown)return {profit:0,loss:0,notch:null}
  if(!even.band||even.profit==null||even.next==null)return null
  const cut=/^([\d.]+)(?:–([\d.]+))? bps$/.exec(even.band)
  return {profit:at(even.profit),loss:at(even.next),notch:cut?[at(+cut[1]),at(+(cut[2]??cut[1]))]:null}
}

// The words for the break-even, or '' when the sample cannot say. They stand
// under the handle that moves that cost, so the cost is not named again.
// named: add the cost's name, for a place away from the handle (the Costs sheet).
export function evenWords(even,named=false){
  if(!even)return ''
  const name=even.axis==='spread'?'spread':'slippage'
  if(even.band)return 'Breaks even at '+even.band+(named?' '+name:'')
  if(even.allUp)return 'Still profitable at '+even.columns.at(-1)+' bps '+name
  if(even.allDown)return 'Loses money even at 0 bps '+name
  return ''
}
