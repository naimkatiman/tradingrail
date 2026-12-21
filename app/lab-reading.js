import { verifySignals } from '../lib/proof.js'
import { summary } from '../lib/research.js'
import { amount, multiple } from './ui.js'

// Exact results anywhere on the cost map. Every reading is the replay that
// lib/landscape.js runs for its cells (verifySignals, then summary), at one
// cost on the grid's axis and one entry delay, so a point between the
// measured cells states its own result instead of a blend. Costs are kept to
// 0.1 bps, the step of the Spread and Slippage controls.
export const STEP=.1
// Divided rather than multiplied back, so 5.6 stays 5.6 and not 5.6000000000000005.
export const quantize=cost=>Math.max(0,Math.round(cost/STEP))/Math.round(1/STEP)

export function reader({market,inputs,settings,grid,current=null,run=defaultRun}){
  const axis=grid.axis,cache=new Map()
  const key=(cost,delay)=>Math.round(cost/STEP)+'|'+delay
  for(const cell of grid.cells)cache.set(key(cell.cost,cell.delay),{cost:cell.cost,delay:cell.delay,n:cell.n,avg:cell.n?cell.avg:null})
  if(current)cache.set(key(settings[axis],settings.delay),{cost:settings[axis],delay:settings.delay,n:current.n,avg:current.n?current.avg:null})
  function at(cost,delay){
    const c=quantize(cost),k=key(c,delay)
    let hit=cache.get(k)
    if(!hit){
      const s=run(inputs,market,{...settings,[axis]:c,delay})
      hit={cost:c,delay,n:s.n,avg:s.n?s.avg:null}
      cache.set(k,hit)
    }
    return hit
  }
  return {at,axis,size:()=>cache.size}
}
const defaultRun=(inputs,market,options)=>summary(verifySignals(inputs,market,options))

// Where the result changes sign along the cost axis at one delay. Scans the
// measured columns like zeroBand() in lib/landscape.js, then narrows the
// bracket to 0.1 bps with exact readings. Returns:
//   {state:'cross', last, first}   last cost with a gain, first cost with a loss (0.1 apart)
//   {state:'gain'}  every tested cost gains     {state:'loss'}  every tested cost loses
//   {state:'many'}  more than one crossing      {state:'gap'}   a tested cost has no scored signal
export function costLimit(read,columns,delay){
  const row=columns.map(cost=>read.at(cost,delay))
  if(row.some(p=>p.avg==null))return {state:'gap'}
  let cuts=0,from=-1
  for(let i=0;i<row.length-1;i++)if((row[i].avg>0)!==(row[i+1].avg>0)){cuts++;from=i}
  if(cuts>1)return {state:'many'}
  if(!cuts)return {state:row[0].avg>0?'gain':'loss'}
  // The bracket runs from a gain to a loss in either direction of the axis.
  const up=row[from].avg>0
  let a=Math.round(row[from].cost/STEP),b=Math.round(row[from+1].cost/STEP)
  const gains=n=>{const p=read.at(n*STEP,delay);return p.avg!=null&&p.avg>0}
  while(b-a>1){const m=(a+b)>>1;if(gains(m)===up)a=m;else b=m}
  const left=quantize(a*STEP),right=quantize(b*STEP)
  return up?{state:'cross',last:left,first:right,rising:false}:{state:'cross',last:right,first:left,rising:true}
}

// The first measured delay after the marked one at which one cost stops
// making money, scanning on from the marker: {state:'cross', last, first} in
// seconds, where last is the marked delay itself when no measured delay lies
// between it and the loss. 'gain': every delay tested makes money. 'loss': the
// marker itself does not. 'earlier': the marker makes money but a shorter
// delay loses, so no limit reads from no delay. 'gap': a delay has no scored signal.
export function delayLimit(read,rows,cost,from=rows[0]){
  const column=rows.map(delay=>read.at(cost,delay)),here=read.at(cost,from)
  if(here.avg==null||column.some(p=>p.avg==null))return {state:'gap'}
  if(!(here.avg>0))return {state:'loss'}
  if(rows.some((delay,k)=>delay<from&&!(column[k].avg>0)))return {state:'earlier'}
  const k=rows.findIndex((delay,i)=>delay>from&&!(column[i].avg>0))
  if(k<0)return {state:'gain'}
  return {state:'cross',last:Math.max(from,...rows.slice(0,k).filter(delay=>delay>=from)),first:rows[k]}
}

export const delayText=n=>n===0?'0 min':n%60===0?n/60+' min':n+' s'
export const costText=n=>(Math.round(n*10)/10).toFixed(1)+' bps'

// One short plain sentence that answers: how much cost and delay can this
// strategy absorb before it stops making money? It speaks of the marked
// point: the cost limit at its delay and the delay limit at its cost. Each
// limit is measured alone, so each is its own sentence that opens with the
// cost held for it ('No delay: ...', '1.2 bps: ...'), and
// neither reads as holding together with the other. It is a pure function of
// those two limits and the point, so one point always reads the same, held,
// dragged or released.
export function answer(value,cost,delay,{noun='spread',at={cost:0,delay:0}}={}){
  if(value==null)return 'No scored signals at these costs.'
  if(rounded(value)===0)return 'Break-even here: the result rounds to 0.00R.'
  if(value>0){
    const when=at.delay>0?delayText(at.delay)+' delay: profitable ':'No delay: profitable '
    const c=cost.state==='cross'&&!cost.rising?when+'to '+costText(cost.last)+' '+noun+'.':cost.state==='gain'?when+'at every tested '+noun+'.':null
    // The first sentence names the cost axis, so the second repeats the noun only when it stands alone.
    const held=costText(at.cost)+(c?'':' '+noun)+': profitable '
    const d=delay.state==='cross'?held+'to '+delayText(delay.last)+' delay.':delay.state==='gain'?held+'at every tested delay.':null
    if(c||d)return [c,d].filter(Boolean).join(' ')
    return cost.state==='many'?'Crosses break-even more than once at this delay.':'Some tested costs have no scored signals.'
  }
  if(cost.state==='cross'&&!cost.rising)return 'Loses money here. Needs under '+costText(cost.first)+' '+noun+'.'
  if(cost.state==='cross')return 'Loses money here. Needs over '+costText(cost.first)+' '+noun+'.'
  if(cost.state==='loss')return 'Loses money at every '+noun+' with this delay.'
  return 'Loses money at these costs.'
}

// How far the marker sits from break-even, measured along each axis through
// it: the room left before the result stops being positive, or how far past
// it the marker is. Spans are in the axes' own units (bps, seconds) and are
// drawn on the map as dimension lines, so their texts match the sentence.
//   cost:  {from, to, text, tone:'gain'|'loss'} or null
//   delay: {from, to, text, tone:'gain'} or null (only room is drawn). When
//          every tested delay makes money it runs to the last one with no
//          words: the sentence says 'every tested delay' and the path shows it.
export function spare(mark,cost,delay,rows=[]){
  let c=null,d=null
  if(cost.state==='cross'&&!cost.rising){
    const room=quantize(cost.last-mark.cost),over=quantize(mark.cost-cost.first)
    if(mark.cost<=cost.last&&room>0)c={from:mark.cost,to:cost.last,text:costText(room)+' to spare',tone:'gain'}
    else if(mark.cost>=cost.first&&over>0)c={from:mark.cost,to:cost.first,text:costText(over)+' past break-even',tone:'loss'}
  }
  if(delay.state==='cross'&&delay.last>mark.delay)d={from:mark.delay,to:delay.last,text:delayText(delay.last-mark.delay)+' to spare',tone:'gain'}
  else if(delay.state==='gain'&&rows.length&&rows.at(-1)>mark.delay)d={from:mark.delay,to:rows.at(-1),text:'',tone:'gain'}
  return {cost:c,delay:d}
}

// Everything the headline, the sentence and the map's dimension lines say
// about one marked point: one function of the marker, so a point never reads
// two ways. read is a reader(), use the costs in use {cost, delay}.
export function verdict(read,grid,mark,use,{noun='spread'}={}){
  const p=read.at(mark.cost,mark.delay),base=read.at(use.cost,use.delay)
  const cost=costLimit(read,grid.columns,mark.delay),delay=delayLimit(read,grid.rows,mark.cost,mark.delay)
  const here=Math.abs(mark.cost-use.cost)<1e-9&&mark.delay===use.delay
  const tone=toneOf(p.avg)
  return {avg:p.avg,n:p.n,tone,here,cost,delay,
    base:base.avg,diff:p.avg!=null&&base.avg!=null&&!here?(printed(p.avg)-printed(base.avg))/100:null,
    say:answer(p.avg,cost,delay,{noun,at:mark}),spans:p.avg==null?{cost:null,delay:null}:spare(mark,cost,delay,grid.rows)}
}
// The what-if's difference from the result in use, as a change: its size
// with no sign and the word that says which way ('0.48R below'), so it never
// reads as a second result beside the headline. null when there is none.
export function against(diff){
  if(diff==null)return null
  if(diff===0)return {amount:'',word:'same as'}
  return {amount:amount(Math.abs(diff))+'R',word:diff<0?'below':'above'}
}
// The what-if as screen readers hear it: the same change the line shows.
export function spokenWhatIf(diff,base){
  const way=against(diff)
  if(!way)return ''
  return 'What if: '+(way.amount?way.amount+' '+way.word:'the '+way.word)+' '+multiple(rounded(base))+' in use.'
}
// The marked delay across the costs, as the flat map's strip draws it: the
// exact reading at every measured column, at the marker and either side of
// break-even (limit from costLimit), so the line passes through the headline
// and crosses zero where the sentence says. Sorted by cost; a cost with no
// scored signal keeps its place with avg null, a gap in the line.
export function cutLine(read,columns,mark,limit){
  const costs=[...columns,mark.cost,...(limit?.state==='cross'?[limit.last,limit.first]:[])]
  const seen=new Set(),line=[]
  for(const cost of costs){
    const p=read.at(cost,mark.delay)
    if(!seen.has(p.cost)){seen.add(p.cost);line.push({cost:p.cost,avg:p.avg})}
  }
  return line.sort((a,b)=>a.cost-b.cost)
}
// A result as it is printed, to 0.01R, so a difference of two printed results
// is the difference a reader gets from them. Scaled to whole hundredths first,
// so -0.44-0.5 stays -0.94 and not -0.9400000000000001.
// Read back from the page's own formatter, so 1.005 prints 1.01 here as in
// the results below (Intl rounds the shortest decimal, not the binary value).
const printed=n=>Math.round(Number(amount(n).replaceAll(',',''))*100)
// A result as printed, as a number: never -0, so a printed zero has no sign.
export const rounded=n=>printed(n)/100||0
// The tone of a result as printed: one that rounds to 0.00R is neither gain nor loss.
export const toneOf=n=>n==null?'flat':rounded(n)>0?'gain':rounded(n)<0?'loss':'zero'
