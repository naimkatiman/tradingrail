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
  const cells=[]
  for(const cost of columns){
    const s=summary(verifySignals(signals,market,{...costs,[axis]:cost}))
    cells.push({i:cells.length,j:0,cost,n:s.n,avg:s.n?s.avg:null,net:s.n?s.net:null})
  }
  const text=zeroBand({cells},{j:0})
  const band=/^Break-even band · /.test(text)?text.replace('Break-even band · ',''):null
  // The last sampled step that still made money, for the marker on the track.
  let last=-1
  for(let k=0;k<cells.length&&cells[k].avg>0;k++)last=k
  const allUp=text==='All sampled values positive',allDown=text==='All sampled values negative'
  return {axis,band,columns,profit:allUp?columns.at(-1):last>=0?columns[last]:null,allUp,allDown,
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
