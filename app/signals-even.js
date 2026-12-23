import { verifySignals } from '../lib/proof.js'
import { summary } from '../lib/research.js'
import { zeroBand } from '../lib/landscape.js'
import { costSplit } from './signals-shape.js'
import { multiple } from './ui.js'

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
  const cells=[]
  for(const cost of columns){
    const rows=verifySignals(signals,market,{...costs,[axis]:cost}),s=summary(rows),split=costSplit(rows)
    cells.push({i:cells.length,j:0,cost,n:s.n,avg:s.n?s.avg:null,net:s.n?s.net:null,gross:s.gross,spread:split.spread,fees:split.charges})
  }
  const text=zeroBand({cells},{j:0})
  const band=/^Break-even band · /.test(text)?text.replace('Break-even band · ',''):null
  // The last sampled step that still made money, for the marker on the track.
  let last=-1
  for(let k=0;k<cells.length&&cells[k].avg>0;k++)last=k
  const allUp=text==='All sampled values positive',allDown=text==='All sampled values negative'
  return {axis,band,columns,profit:allUp?columns.at(-1):last>=0?columns[last]:null,allUp,allDown,cells,
    next:band&&last+1<cells.length?columns[last+1]:null}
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

// The same words with the figure set out, for the head of the cost panel.
export function evenFigure(even){
  const words=evenWords(even)
  return words?words.replace(/([\d.–]+ bps)/,'<b>$1</b>'):'No break-even in this sample'
}

// The band as two costs in bps, or null.
export function evenBand(even){
  const cut=/^([\d.]+)(?:–([\d.]+))? bps$/.exec(even?.band??'')
  return cut?[+cut[1],+(cut[2]??cut[1])]:null
}

// How far the cost in use stands from that band, on the side it stands.
export function evenRoom(even,moved){
  const band=evenBand(even)
  if(!band)return even?.allUp||even?.allDown?'Replayed at every whole step of the scale below.':'The sample cannot say where the result turns.'
  const [lo,hi]=band,gap=v=>String(+Math.abs(v).toFixed(1)),span=(a,b)=>a===b?a:a+'–'+b
  if(moved<lo)return span(gap(lo-moved),gap(hi-moved))+' bps above the '+moved+' bps in use.'
  if(moved>hi)return span(gap(moved-hi),gap(moved-lo))+' bps below the '+moved+' bps in use.'
  return 'The '+moved+' bps in use is inside this band.'
}

// Net R of the whole history at every whole step of the handle, on the handle's
// own scale: the plot is inset by half a thumb, so a value stands over the
// thumb that sets it. The marker is the exact result at the cost in use.
export function evenCurve(even,moved,max,net){
  const cells=even?.cells?.filter(c=>c.net!=null)??[]
  if(cells.length<2)return ''
  const all=[0,...cells.map(c=>c.net),...(Number.isFinite(net)?[net]:[])],hi=Math.max(...all),lo=Math.min(...all),span=hi-lo||1
  const x=v=>v/max*100,y=v=>(hi-v)/span*100,f=v=>v.toFixed(2),name=even.axis==='spread'?'spread':'slippage'
  let up='',down='',line=''
  cells.forEach((c,k)=>{
    line+=(k?'L':'M')+f(x(c.cost))+' '+f(y(c.net))
    const d=cells[k+1]
    if(!d)return
    const part=(a,b)=>'M'+f(x(a.cost))+' '+f(y(0))+'L'+f(x(a.cost))+' '+f(y(a.net))+'L'+f(x(b.cost))+' '+f(y(b.net))+'L'+f(x(b.cost))+' '+f(y(0))+'Z'
    if(c.net*d.net<0){
      const mid={cost:c.cost+(d.cost-c.cost)*c.net/(c.net-d.net),net:0}
      for(const [a,b] of [[c,mid],[mid,d]])if(a.net+b.net>0)up+=part(a,b);else down+=part(a,b)
    } else if(c.net+d.net>0)up+=part(c,d);else down+=part(c,d)
  })
  const first=cells[0],last=cells.at(-1),flip=x(moved)>62
  return `<div class="even-curve" role="img" aria-label="Result after costs by ${name}: ${multiple(first.net)} at ${first.cost} bps, ${multiple(last.net)} at ${last.cost} bps. ${evenWords(even)}.">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="even-up" d="${up}"/><path class="even-down" d="${down}"/><path class="zero" d="M0 ${f(y(0))}H100"/><path class="even-line" d="${line}"/></svg>
    <span class="even-from" style="top:${f(y(0))}%">${first.cost} bps ${multiple(first.net)}</span><span class="even-to" style="top:${f(y(0))}%">${last.cost} bps ${multiple(last.net)}</span>
    ${Number.isFinite(net)?`<i style="left:${f(x(moved))}%;top:${f(y(net))}%"></i><b class="${flip?'flip':''}" style="left:${f(x(moved))}%;top:${f(y(net))}%">${multiple(net)}</b>`:''}
  </div>`
}
