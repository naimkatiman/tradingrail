import test from 'node:test'
import assert from 'node:assert/strict'
import { reader, costLimit, delayLimit, answer, quantize, verdict, rounded } from '../app/lab-reading.js'
import { frontier } from '../app/lab-relief.js'
import { bracket } from '../app/landscape.js'
import { connectPaths } from '../app/paths.js'
import { multiple, amount } from '../app/ui.js'

// A grid like lib/landscape.js returns, with a result that falls with cost
// and with delay: avg = 1 - cost/5.55 - delay/1000.
const columns=[0,2,4,6,8,10,12],rows=[0,900,1800]
const value=(cost,delay)=>1-cost/5.55-delay/1000
const grid={axis:'spread',columns,rows,cells:rows.flatMap(delay=>columns.map(cost=>({cost,delay,n:40,avg:value(cost,delay)})))}
function fakeReader(){
  const runs=[]
  const run=(inputs,market,o)=>{runs.push([o.spread,o.delay]);return {n:40,avg:value(o.spread,o.delay)}}
  return {read:reader({market:{},inputs:[],settings:{spread:1.2,delay:0},grid,current:{n:40,avg:.5},run}),runs}
}

test('a reading between cells is its own replay at 0.1 bps, cached once',()=>{
  const {read,runs}=fakeReader()
  assert.equal(read.at(2,0).avg,value(2,0))
  assert.equal(runs.length,0,'measured cells are not replayed again')
  assert.equal(read.at(1.2,0).avg,.5,'the costs in use read the headline result')
  const p=read.at(3.04,900)
  assert.equal(p.cost,quantize(3.04))
  assert.ok(Math.abs(p.avg-value(3,900))<1e-9)
  read.at(3.01,900)
  assert.equal(runs.length,1,'3.04 and 3.01 are the same 0.1 bps step')
})

test('the cost limit is narrowed to 0.1 bps by exact readings',()=>{
  const {read}=fakeReader()
  const at0=costLimit(read,columns,0)
  assert.deepEqual([at0.state,at0.last,at0.first,at0.rising],['cross',5.5,5.6,false])
  assert.ok(read.at(at0.last,0).avg>0&&read.at(at0.first,0).avg<=0)
  const late=costLimit(read,columns,1800)
  assert.equal(late.state,'loss')
})

test('the delay limit names the last measured delay that still makes money',()=>{
  const {read}=fakeReader()
  assert.deepEqual(delayLimit(read,rows,0),{state:'cross',last:900,first:1800})
  assert.deepEqual(delayLimit(read,rows,10),{state:'loss'})
})

// The defects: 'Profitable up to 11.0 bps spread, or at any delay tested.' read
// as either condition being enough, and 'Profitable up to 11.0 bps spread, and
// at every delay tested with 1.2 bps.' as 11.0 bps holding at every delay,
// when at 90 min it holds only to 6.3 bps. Each limit is measured along its
// own axis through the marked point, so each is its own sentence that opens
// with the cost held for it, and the held cost is named with its noun.
test('each limit in the sentence names the cost it is measured at, so neither reads as holding with the other',()=>{
  const cross={state:'cross',last:5.5,first:5.6,rising:false}
  const at={cost:1.2,delay:0}
  assert.equal(answer(.3,cross,{state:'gain'},{at}),'No delay: profitable to 5.5 bps spread. 1.2 bps: profitable at every tested delay.')
  assert.equal(answer(.3,cross,{state:'cross',last:900,first:1800},{at:{cost:8,delay:0}}),'No delay: profitable to 5.5 bps spread. 8.0 bps: profitable to 15 min delay.')
  assert.equal(answer(.3,cross,{state:'cross',last:2700,first:3600},{at:{cost:1.2,delay:900}}),'15 min delay: profitable to 5.5 bps spread. 1.2 bps: profitable to 45 min delay.')
  assert.equal(answer(.3,cross,{state:'loss'},{at:{cost:1.2,delay:900}}),'15 min delay: profitable to 5.5 bps spread.')
  assert.equal(answer(.3,cross,{state:'gain'},{noun:'slippage',at}),'No delay: profitable to 5.5 bps slippage. 1.2 bps: profitable at every tested delay.')
  for(const d of [{state:'gain'},{state:'cross',last:900,first:1800}])for(const where of [at,{cost:1.2,delay:900}]){
    const s=answer(.3,cross,d,{at:where})
    assert.ok(!/ or | and /.test(s),s)
    // Every limit opens with the cost held for it: no clause stands without one.
    for(const clause of s.split('. '))assert.match(clause,/^(No delay|[\d.]+ (min|s) delay|[\d.]+ bps( spread)?): profitable /,s)
  }
})

// The defect: the delay limit scanned from no delay and stopped at the first
// loss, so a marker that still made money at a later delay was told it was
// profitable only 'up to 0 min delay'. It is measured from the marked delay.
test('the delay limit is measured from the marked delay, so it never stops short of the marker',()=>{
  // A result that loses at 15 min and makes money again at 30 min.
  const wave={0:.5,900:-.2,1800:.4},cells=rows.flatMap(delay=>columns.map(cost=>({cost,delay,n:40,avg:wave[delay]})))
  const waved={axis:'spread',columns,rows,cells}
  const read=reader({market:{},inputs:[],settings:{spread:3,delay:1800},grid:waved,run:(i,m,o)=>({n:40,avg:wave[o.delay]})})
  const late=verdict(read,waved,{cost:3,delay:1800},{cost:3,delay:1800})
  assert.ok(late.avg>0)
  assert.notEqual(late.delay.state,'cross',JSON.stringify(late.delay))
  assert.ok(!/up to 0 min delay/.test(late.say),late.say)
  assert.equal(late.say,'30 min delay: profitable at every tested spread.')
  assert.equal(late.spans.delay,null)
  // A marker between the measured delays counts its own delay as making money.
  const {read:linear}=fakeReader(),between=verdict(linear,grid,{cost:2,delay:600},{cost:1.2,delay:0})
  assert.ok(between.avg>0)
  assert.deepEqual(between.delay,{state:'cross',last:600,first:900})
  assert.ok(between.say.endsWith(': profitable to 10 min delay.'),between.say)
})

test('the sentence states both limits and never contradicts the sign',()=>{
  const cross={state:'cross',last:5.5,first:5.6,rising:false}
  // Two limits that never cross are still two separate readings, not a claim for every pair.
  assert.equal(answer(.3,{state:'gain'},{state:'gain'},{at:{cost:1.2,delay:0}}),'No delay: profitable at every tested spread. 1.2 bps: profitable at every tested delay.')
  assert.equal(answer(-.2,cross,{state:'loss'}),'Loses money here. Needs under 5.6 bps spread.')
  assert.equal(answer(-.2,{state:'loss'},{state:'loss'}),'Loses money at every spread with this delay.')
  assert.equal(answer(null,cross,{state:'gain'}),'No scored signals at these costs.')
  for(const v of [.3,-.2])for(const d of [{state:'gain'},{state:'loss'},{state:'cross',last:0,first:900}]){
    const s=answer(v,cross,d)
    assert.equal(s.startsWith('Loses'),v<0,s)
  }
})

// The defect: a held finger read 'Profitable up to 8.2 bps spread.' and the
// same point after release '...or up to 45 min delay.', because the delay
// clause waited for the release. One function of the marker now says both.
test('one marked point always reads the same, whatever led to it',()=>{
  const use={cost:1.2,delay:0}
  const first=fakeReader().read,second=fakeReader().read
  // A drag through many costs on one reader, a single jump on the other.
  for(let c=0;c<=40;c++)verdict(first,grid,{cost:c/10,delay:0},use)
  const a=verdict(first,grid,{cost:0,delay:0},use),b=verdict(second,grid,{cost:0,delay:0},use)
  assert.equal(a.say,b.say)
  assert.equal(a.say,'No delay: profitable to 5.5 bps spread. 0.0 bps: profitable to 15 min delay.')
  assert.equal(a.avg,b.avg)
  assert.deepEqual(a.spans,b.spans)
})

// The defect: the finger readout said '-0.23R vs in use' beside +0.12R and
// in use +0.36R, a difference nobody can get from the two printed numbers.
test('the difference from the costs in use is the difference of the two printed results',()=>{
  const run=(inputs,market,o)=>({n:40,avg:o.spread===7.9?.1249:.3551})
  const read=reader({market:{},inputs:[],settings:{spread:1.2,delay:0},grid,current:{n:40,avg:.3551},run})
  const v=verdict(read,grid,{cost:7.9,delay:0},{cost:1.2,delay:0})
  assert.equal(v.diff,-.24)
  assert.equal(verdict(read,grid,{cost:1.2,delay:0},{cost:1.2,delay:0}).diff,null)
})

// The defect: +0.0012R was printed '+0.00' in green with a rising arrow.
test('a result that prints as 0.00R has no sign and no colour, and is called break-even',()=>{
  assert.equal(rounded(.0012),0)
  assert.ok(Object.is(rounded(-.004),0),'never -0.00')
  assert.equal(rounded(.005),.01)
  assert.equal(rounded(-.125),-.13)
  for(const tiny of [.0012,-.004]){
    const run=(inputs,market,o)=>({n:40,avg:o.spread===7.9?tiny:.3551})
    const read=reader({market:{},inputs:[],settings:{spread:1.2,delay:0},grid,current:{n:40,avg:.3551},run})
    const v=verdict(read,grid,{cost:7.9,delay:0},{cost:1.2,delay:0})
    assert.equal(v.tone,'zero')
    assert.equal(v.say,'Break-even here: the result rounds to 0.00R.')
    assert.equal(v.diff,-.36)
  }
})

// The defect: the lab rounded the binary value (1.005 is 1.00499...) while the
// results below print through Intl, which rounds the shortest decimal, so the
// headline read +1.00R over an Expectancy card of +1.01R; and -0.004 read
// 0.00 and break-even in the lab but -0.00R in the panel.
test('the lab rounds a result exactly as the results below print it, and a printed zero has no sign anywhere',()=>{
  for(const n of [1.005,.575,1.255,2.675,.285,-1.005,-.575,.005,-.125,.3551,-.44,0,.0012])
    assert.equal(multiple(rounded(n)),multiple(n),String(n))
  assert.equal(rounded(1.005),1.01)
  for(const n of [-.004,-.0049,-0])assert.equal(multiple(n),'0.00R',String(n))
  assert.equal(amount(-.004),'0.00')
  assert.equal(multiple(-.005),'-0.01R')
})

test('the room left is measured from the marker to break-even on each axis',()=>{
  const {read}=fakeReader(),use={cost:1.2,delay:0}
  const v=verdict(read,grid,{cost:1.2,delay:0},use)
  assert.equal(v.here,true)
  assert.equal(v.diff,null)
  assert.deepEqual(v.spans.cost,{from:1.2,to:5.5,text:'4.3 bps to spare',tone:'gain'})
  assert.equal(v.spans.delay,null,'no delay is left at 1.2 bps: 15 min already loses')
  assert.deepEqual(verdict(read,grid,{cost:0,delay:0},use).spans.delay,{from:0,to:900,text:'15 min to spare',tone:'gain'})
  const past=verdict(read,grid,{cost:8,delay:0},use)
  assert.equal(past.tone,'loss')
  assert.deepEqual(past.spans.cost,{from:8,to:5.6,text:'2.4 bps past break-even',tone:'loss'})
  assert.equal(past.spans.delay,null)
  assert.ok(Math.abs(past.diff-(-.44-.5))<1e-9,'the difference is from the costs in use, as printed')
  // At the limit itself there is no room left to draw.
  assert.equal(verdict(read,grid,{cost:5.5,delay:0},use).spans.cost,null)
})

// The two cells a border segment stands between, in grid units.
const sides=([x0,y0,x1,y1],cols)=>x0===x1?[y0*cols+x0-1,y0*cols+x0]:[(y0-1)*cols+x0,y0*cols+x0]
const cellsOf=list=>list.flatMap(row=>row.map(avg=>({n:20,avg})))
const borders=list=>frontier(cellsOf(list),list[0].length,list.length)

test('no break-even border touches an unscored cell',()=>{
  // Two columns of gain then loss, with the second row's first loss unscored.
  const cols=4,rowsN=4,cells=[]
  for(let j=0;j<rowsN;j++)for(let i=0;i<cols;i++)cells.push({n:j===1&&i===2?0:20,avg:1-i*.6})
  const segs=frontier(cells,cols,rowsN)
  assert.ok(segs.length>0)
  for(const s of segs)assert.ok(sides(s,cols).every(k=>cells[k].n>0),'border at an unscored cell: '+s)
})

// The defect: a curve through the results dipped below zero between two
// gains next to a steep drop, so the map drew break-even where every computed
// result made money.
test('a map whose every result is a gain has no break-even line',()=>{
  assert.deepEqual(borders(Array.from({length:7},()=>[1,.02,.02,.02,.02,.02,.02])),[])
})

test('a map whose every result is a loss has no break-even line',()=>{
  assert.deepEqual(borders(Array.from({length:7},()=>[-1,-.02,-.02,-.02,-.02,-.02,-.02])),[])
  assert.deepEqual(borders(Array.from({length:7},(_,j)=>Array.from({length:7},(_,i)=>i===0&&j===0?-1:-.02))),[])
})

test('a real crossing keeps its line between the last gain and the first loss',()=>{
  assert.deepEqual(borders(Array.from({length:3},()=>[1,.02,.02,.02,-.02,-.02,-1])),[[4,0,4,1],[4,1,4,2],[4,2,4,3]])
})

// The line must never strike through a printed result, and never leave out a turn.
test('break-even runs only along borders, one for every pair of neighbours that disagree',()=>{
  const list=Array.from({length:5},(_,j)=>Array.from({length:6},(_,i)=>[1,.02,-.3,.6,-1,.05][(i+j)%6]*(1+j/7)))
  const cells=cellsOf(list),segs=borders(list)
  for(const s of segs){
    assert.ok(s.every(Number.isInteger)&&Math.abs(s[2]-s[0])+Math.abs(s[3]-s[1])===1,'not one cell border: '+s)
    const [m,n]=sides(s,6);assert.ok((cells[m].avg>0)!==(cells[n].avg>0),'no turn at '+s)
  }
  let turns=0
  for(let j=0;j<5;j++)for(let i=0;i<6;i++){
    if(i<5&&(list[j][i]>0)!==(list[j][i+1]>0))turns++
    if(j<4&&(list[j][i]>0)!==(list[j+1][i]>0))turns++
  }
  assert.equal(segs.length,turns)
})

test('a test between printed cells says so and names its neighbours; on a cell it says nothing',()=>{
  assert.equal(bracket(grid,{cost:1.2,delay:0},'spread'),'Replayed at exactly 1.2 bps, between the 0 and 2 bps columns.')
  assert.equal(bracket(grid,{cost:2,delay:600},'spread'),'Replayed at exactly 10 min delay, between the 0 min and 15 min rows.')
  assert.equal(bracket(grid,{cost:7.4,delay:600},'spread'),'Replayed at exactly 7.4 bps and 10 min, between the printed rows and columns.')
  assert.equal(bracket(grid,{cost:2,delay:900},'spread'),'')
})

// Enough DOM for mapLabels: elements that know their parent, and a pen that measures text.
function labelDom(){
  let host=null
  const el=tag=>{
    const e={tag,children:[],parent:null,style:{},dataset:{},className:'',textContent:'',classList:{toggle(){}},
      setAttribute(){},getContext:()=>({font:'',measureText:t=>({width:t.length*7})}),
      append(...kids){for(const k of kids){k.remove();k.parent=e;e.children.push(k)}},
      remove(){if(e.parent){e.parent.children.splice(e.parent.children.indexOf(e),1);e.parent=null}},
      get isConnected(){let p=e;while(p.parent)p=p.parent;return p===host}}
    return e
  }
  host=Object.assign(el('div'),{ownerDocument:{createElement:el,createElementNS:(_,tag)=>el(tag)}})
  globalThis.getComputedStyle=()=>({fontFamily:'sans-serif'})
  return host
}

// A flat projection for mapSpec: u along x, v up the page, every edge a fixed offset.
const flatAt=(u,v,where)=>where==='level'?[20,400-u*500]:[40+u*50,400-v*60]
const specText={cols:7,rows:7,columns:[0,2,4,6,8,10,12],delays:[0,15,30,45,60,75,90],
  names:['spread (bps)','delay (min)'],short:['spread','delay'],
  mark:{u:.6,v:0,row:0,delay:'0'},exit:null,everywhere:'gain',
  levels:[{value:-.2,text:'-0.20R'},{value:0,text:'0.00R'},{value:.2,text:'+0.20R'}],hover:null,ghost:null}
const textsOf=spec=>spec.labels.map(l=>String(l.text))

// Enough DOM for connectPaths: one flat with pointer handlers, its readouts and sliders.
function stressDom(){
  const nodes=new Map()
  const make=()=>{
    const kids=new Map()
    return {style:{setProperty(){}},classList:{toggle(){}},textContent:'',innerHTML:'',value:0,min:1,max:1000,clientHeight:200,
      setAttribute(){},getAttribute(){return null},querySelector:s=>{if(!kids.has(s))kids.set(s,make());return kids.get(s)},setPointerCapture(){},hasPointerCapture:()=>true,
      getBoundingClientRect:()=>({left:0,top:0,width:1000,height:200})}
  }
  const host={querySelector:s=>{if(!nodes.has(s))nodes.set(s,make());return nodes.get(s)},querySelectorAll:()=>[]}
  globalThis.document={getElementById:()=>host}
  return Object.assign(host.querySelector('.risk-flat'),{pill:host.querySelector('.risk-line').querySelector('b'),line:host.querySelector('.risk-line')})
}
const rowsForStress=Array.from({length:85},(_,i)=>({at:i*5000,net:[1.2,-1,-1,0.1,1.7,-2,1.8][i%7]}))
const touch=(type,x,y)=>({type,isPrimary:true,button:0,pointerType:'touch',pointerId:1,clientX:x,clientY:y,target:{closest:()=>null}})

test('a finger that starts a page scroll on the stress columns leaves the selected path alone',()=>{
  const flat=stressDom()
  const ctx={controls:{riskPct:1},rank:949,limit:15}
  connectPaths(ctx,{stress:{horizon:100},rows:rowsForStress})
  flat.onpointerdown(touch('pointerdown',100,150))
  assert.equal(ctx.rank,949,'a press alone selects nothing')
  flat.onpointermove(touch('pointermove',102,120))
  assert.equal(ctx.rank,949,'a vertical move selects nothing')
  flat.onpointercancel(touch('pointercancel',102,120))
  assert.equal(ctx.rank,949)
  flat.onpointerdown(touch('pointerdown',300,150))
  flat.onpointerup(touch('pointerup',301,151))
  assert.equal(ctx.rank,301,'a tap picks the column under it')
  flat.onpointerdown(touch('pointerdown',300,150))
  flat.onpointermove(touch('pointermove',500,152))
  assert.equal(ctx.rank,500,'a sideways drag picks as it goes')
  flat.onpointercancel(touch('pointercancel',500,152))
  assert.equal(ctx.rank,301,'a cancelled press puts the earlier path back')
  delete globalThis.document
})

test('the drawdown-limit pill stays whole inside the clipped columns at both edges',()=>{
  const flat=stressDom()
  const ctx={controls:{riskPct:.5},rank:500,limit:100}
  connectPaths(ctx,{stress:{horizon:100},rows:rowsForStress})
  // Beyond the deepest path: the line rests 2px inside the bottom and the pill sits above it.
  assert.equal(flat.line.style.top,'calc(100% - 2px)')
  const bottom=parseFloat(flat.pill.style.top)
  assert.ok(198+bottom>=0&&198+bottom+30<=200,'pill top '+bottom)
  delete globalThis.document
})
