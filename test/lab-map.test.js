import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { reader, costLimit, delayLimit, answer, quantize, verdict, rounded, cutLine, against, spokenWhatIf } from '../app/lab-reading.js'
import { relief, shore, exitOf } from '../app/lab-relief.js'
import { tickEvery, mapSpec, mapLabels, join, floorLevel, levelsOf, wallLevels } from '../app/lab-labels.js'
import { connectPaths } from '../app/paths.js'
import { heldChip, markScrub } from '../app/lab-gesture.js'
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

test('the flat strip draws the marked delay through exact readings, the headline and both sides of break-even',()=>{
  const {read}=fakeReader()
  // A delay between measured rows: every point is its own replay, never a blend of rows.
  const mark={cost:3.04,delay:450},limit=costLimit(read,columns,450)
  const line=cutLine(read,columns,mark,limit)
  assert.deepEqual(line.map(p=>p.cost),[...new Set([0,2,4,quantize(mark.cost),limit.last,limit.first,6,8,10,12])].sort((a,b)=>a-b))
  for(const p of line)assert.ok(Math.abs(p.avg-value(p.cost,450))<1e-9,'exact at '+p.cost)
  assert.equal(line.find(p=>p.cost===quantize(mark.cost)).avg,read.at(mark.cost,mark.delay).avg,'it passes through the headline')
  const k=line.findIndex(p=>p.avg<=0)
  assert.deepEqual([line[k-1].cost,line[k].cost],[limit.last,limit.first],'it crosses zero where the sentence says')
  // A cost with no scored signal stays in the line as a gap.
  const gap=reader({market:{},inputs:[],settings:{spread:0,delay:0},grid:{...grid,cells:grid.cells.map(c=>c.cost===4?{...c,n:0,avg:null}:c)},run:()=>({n:0})})
  assert.equal(cutLine(gap,columns,{cost:0,delay:0},{state:'gap'}).find(p=>p.cost===4).avg,null)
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
// Critics: '-0.48R vs +0.36R in use' beside a -0.12R headline read as a
// second result, not as the change. The change says which way in words.
test('the what-if names its difference from the costs in use as a change, never as a second result',()=>{
  assert.deepEqual(against(-.48),{amount:'0.48R',word:'below'})
  assert.deepEqual(against(.12),{amount:'0.12R',word:'above'})
  assert.deepEqual(against(0),{amount:'',word:'same as'})
  assert.equal(against(null),null)
})

// The defect: the visible line read '0.48R below +0.36R in use' while screen
// readers still heard '-0.48R against +0.36R in use', a signed second result.
test('screen readers hear the what-if as the same change the line shows',()=>{
  assert.equal(spokenWhatIf(-.48,.3551),'What if: 0.48R below +0.36R in use.')
  assert.equal(spokenWhatIf(.12,.3551),'What if: 0.12R above +0.36R in use.')
  assert.equal(spokenWhatIf(0,.3551),'What if: the same as +0.36R in use.')
  assert.equal(spokenWhatIf(null,.3551),'')
  for(const d of [-.48,.12])assert.doesNotMatch(spokenWhatIf(d,.3551),/[-+]0\.\d\dR (against|below|above)/)
})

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

test('no break-even segment runs through a cell with an unscored corner',()=>{
  // Two columns of gain then loss, with the middle row's crossing cell unscored.
  const cols=4,rowsN=4
  const cells=[]
  for(let j=0;j<rowsN;j++)for(let i=0;i<cols;i++)cells.push({n:j===1&&i===2?0:20,avg:1-i*.6})
  const field=relief(cells,cols,rowsN)
  const segs=shore(field,4)
  assert.ok(segs.length>0)
  for(const s of segs){
    const i=Math.floor(Math.min(s[0],s[2])+1e-9),j=Math.floor(Math.min(s[1],s[3])+1e-9)
    const corners=[[i,j],[i+1,j],[i,j+1],[i+1,j+1]]
    assert.ok(corners.every(([a,b])=>field.known[Math.min(rowsN-1,b)*cols+Math.min(cols-1,a)]),'segment in an unscored cell: '+s)
  }
})

test('the break-even line is named where it leaves the back edge, with the gain side known',()=>{
  const cols=5,rowsN=3,cells=[]
  for(let j=0;j<rowsN;j++)for(let i=0;i<cols;i++)cells.push({n:20,avg:1-i*.5})
  const field=relief(cells,cols,rowsN)
  const exit=exitOf(field,shore(field,4))
  assert.equal(exit.edge,'back')
  assert.ok(Math.abs(exit.u-2)<.05)
  assert.equal(exit.gain,'before')
})

// The defect: with the reading chip over its place, the break-even tag fell
// onto the ground across the line it names and the bead on it.
test('the break-even tag keeps off every drawn line, and steps sideways before it steps onto the ground',()=>{
  const spec=mapSpec({...specText,exit:{u:3,v:6,edge:'back',gain:'before'},everywhere:null},flatAt,{width:1440,height:960})
  const tag=spec.labels.find(l=>l.key==='line')
  assert.equal(tag.clear,true)
  const side=tag.tries.findIndex(t=>t[0]!==0),down=tag.tries.findIndex(t=>t[1]>0)
  assert.ok(side>=0&&side<down,JSON.stringify(tag.tries))
  assert.equal(tag.off,true,'it names the line from off the ground')
  // Placed: a set place over the ground is passed over for one beside it.
  const host=labelDom(),labels=mapLabels(host)
  labels.place({width:400,height:320,outline:[[0,100],[200,100],[200,300],[0,300]],labels:[{key:'line',kind:'line',text:'break-even',at:[150,150],off:true,tries:[[0,-60],[120,0]]}]})
  const node=host.children[0].children.find(n=>n.tag==='span')
  const [x,y]=/translate\((-?[\d.]+)px, ?(-?[\d.]+)px/.exec(node.style.transform).slice(1).map(Number)
  assert.ok(y+24<=100||x>=200,'off the ground: '+x+','+y)
  delete globalThis.getComputedStyle
})

test('a tag named from beyond the back edge never runs its lead under another label or the reading chip',()=>{
  const host=labelDom(),labels=mapLabels(host)
  const shore=[[200,100,200,300]]
  // The chip lies across the way up from the sliver: the nearest clear place is
  // above it, and a lead from there would run straight under it.
  const chip={x:100,y:50,w:140,h:20}
  labels.place({width:400,height:320,outline:[[20,100],[240,100],[240,300],[20,300]],lines:shore,shore,avoid:[chip],
    labels:[{key:'l',kind:'side',text:'loses money',at:[220,160],clear:true,ground:true,out:[220,94],outLead:[220,108]}]})
  const node=host.children[0].children.find(n=>n.tag==='span')
  assert.equal(node.style.visibility,'visible','named, from a place whose lead is clear')
  const [x,y]=/translate\((-?[\d.]+)px, ?(-?[\d.]+)px/.exec(node.style.transform).slice(1).map(Number)
  const w=Number(node.style.width.replace('px',''))
  const cx=Math.max(x+6,Math.min(x+w-6,220)),cy=y+24
  // Every point along the lead, from its own ground to the tag, stays out of the chip.
  for(let t=0;t<=1;t+=.02){
    const px=220+(cx-220)*t,py=108+(cy-108)*t
    assert.ok(!(px>chip.x-3&&px<chip.x+chip.w+3&&py>chip.y-3&&py<chip.y+chip.h+3),'its lead runs under the chip at '+px.toFixed(1)+','+py.toFixed(1))
  }
  delete globalThis.getComputedStyle
})

// The defect: a curve through the results dipped below zero between two
// gains next to a steep drop, so the map drew break-even and a losing side
// where every computed result made money.
const gridOf=list=>{const cells=list.flatMap(row=>row.map(avg=>({n:20,avg})));return relief(cells,list[0].length,list.length)}
const everyPoint=(field,steps=12)=>{const out=[];for(let b=0;b<=(field.rows-1)*steps;b++)for(let a=0;a<=(field.cols-1)*steps;a++)out.push(field.at(a/steps,b/steps));return out}

test('a map whose every result is a gain has no break-even line and no losing side',()=>{
  const field=gridOf(Array.from({length:7},()=>[1,.02,.02,.02,.02,.02,.02]))
  const segs=shore(field,4)
  assert.equal(segs.length,0)
  assert.equal(exitOf(field,segs),null)
  assert.ok(everyPoint(field).every(r=>r>0),'lowest '+Math.min(...everyPoint(field)))
})

test('a map whose every result is a loss has no break-even line and no gaining side',()=>{
  for(const list of [
    Array.from({length:7},()=>[-1,-.02,-.02,-.02,-.02,-.02,-.02]),
    Array.from({length:7},(_,j)=>Array.from({length:7},(_,i)=>i===0&&j===0?-1:-.02))
  ]){
    const field=gridOf(list),segs=shore(field,4)
    assert.equal(segs.length,0)
    assert.equal(exitOf(field,segs),null)
    assert.ok(everyPoint(field).every(r=>r<0),'highest '+Math.max(...everyPoint(field)))
  }
})

test('a real crossing keeps its line between the last gain and the first loss',()=>{
  const field=gridOf(Array.from({length:7},()=>[1,.02,.02,.02,-.02,-.02,-1]))
  const segs=shore(field,4)
  assert.ok(segs.length>0)
  for(const s of segs)assert.ok(s[0]>=3&&s[0]<=4&&s[2]>=3&&s[2]<=4,'segment outside cell 3 to 4: '+s)
  assert.deepEqual([exitOf(field,segs).edge,exitOf(field,segs).gain],['back','before'])
})

// Holding the patch to the straight blend everywhere made the break-even line
// fray: next to zero the height jumped between half and double the blend, and
// the line is found by interpolating those heights.
test('where the results change sign the surface is the smooth patch itself, so break-even is one clean curve',()=>{
  const row=[.9,.35,.08,-.06,-.2,-.5,-1],field=gridOf(Array.from({length:7},()=>row))
  const spline=(p0,p1,p2,p3,t)=>.5*((2*p1)+(-p0+p2)*t+(2*p0-5*p1+4*p2-p3)*t*t+(-p0+3*p1-3*p2+p3)*t*t*t)
  for(let t=.05;t<1;t+=.05)assert.ok(Math.abs(field.at(2+t,2.5)-spline(row[1],row[2],row[3],row[4],t))<1e-12,'at '+(2+t))
  // One crossing per lattice row, and it moves by the same amount from row to row.
  const us=shore(field,4).flatMap(s=>[s[0],s[2]])
  assert.ok(Math.max(...us)-Math.min(...us)<1e-9,'crossings spread '+(Math.max(...us)-Math.min(...us)))
})

test('the surface passes through every computed result exactly',()=>{
  const list=Array.from({length:5},(_,j)=>Array.from({length:6},(_,i)=>[1,.02,-.3,.6,-1,.05][(i+j)%6]*(1+j/7)))
  const field=gridOf(list)
  for(let j=0;j<5;j++)for(let i=0;i<6;i++)assert.equal(field.at(i,j),list[j][i],'at '+i+','+j)
})

// Enough DOM for mapLabels: elements that know their parent, and a pen that measures text.
function labelDom(){
  let host=null
  const el=tag=>{
    const e={tag,children:[],parent:null,style:{},dataset:{},className:'',textContent:'',classList:{toggle(){}},
      attrs:{},setAttribute(k,v){e.attrs[k]=v},getContext:()=>({font:'',measureText:t=>({width:t.length*7})}),
      append(...kids){for(const k of kids){k.remove();k.parent=e;e.children.push(k)}},
      remove(){if(e.parent){e.parent.children.splice(e.parent.children.indexOf(e),1);e.parent=null}},
      get isConnected(){let p=e;while(p.parent)p=p.parent;return p===host}}
    return e
  }
  host=Object.assign(el('div'),{ownerDocument:{createElement:el,createElementNS:(_,tag)=>el(tag)}})
  globalThis.getComputedStyle=()=>({fontFamily:'sans-serif'})
  return host
}

// The defect: a lost graphics context released the label layer and the
// restored 3D map never put it back, so it showed no ticks, chips or levels.
test('the map labels come back after the graphics are lost and restored',()=>{
  const host=labelDom(),labels=mapLabels(host)
  const spec=(key,text)=>({width:400,height:300,labels:[{key,kind:'tick',text,at:[150,100]}]})
  labels.place(spec('a','0 bps'))
  const layer=host.children[0]
  labels.release()
  assert.equal(layer.isConnected,false)
  labels.attach()
  assert.equal(layer.isConnected,true)
  labels.place(spec('b','2 bps'))
  const shown=layer.children.filter(n=>n.tag==='span')
  assert.deepEqual(shown.map(n=>n.textContent),['2 bps'],'no label from before the loss is left behind')
  assert.equal(shown[0].style.visibility,'visible')
  delete globalThis.getComputedStyle
})

test('a phone keeps every other tick on a 0 to 12 bps axis, a wide map all of them',()=>{
  assert.equal(tickEvery(7,280,56),2)
  assert.equal(tickEvery(7,900,34),1)
  assert.equal(tickEvery(7,60,56),6)
})

// A flat projection for mapSpec: u along x, v up the page, every edge a fixed offset.
const flatAt=(u,v,where)=>where==='level'?[20,400-u*500]:[40+u*50,400-v*60]
const specText={cols:7,rows:7,columns:[0,2,4,6,8,10,12],delays:[0,15,30,45,60,75,90],
  names:['spread (bps)','delay (min)'],short:['spread','delay'],
  mark:{u:.6,v:0,row:0,delay:'0'},exit:null,everywhere:'gain',
  levels:[{value:-.2,text:'-0.20R'},{value:0,text:'0.00R'},{value:.2,text:'+0.20R'}],hover:null,ghost:null}
const textsOf=spec=>spec.labels.map(l=>String(l.text))

// The defects: the '1.2' chip covered the 0 tick, the '0 min' chip sat on the
// delay axis and repeated the stepper, the R levels on the front face fought
// the pin's line on a phone, and the delay axis read only 90, 45 and 0.
test('the marker is a caret on the cost axis and a highlighted delay tick, so no tick is ever covered',()=>{
  const phoneSpec=mapSpec(specText,flatAt,{width:390,height:844}),phone=textsOf(phoneSpec)
  assert.ok(phone.includes('spread')&&phone.includes('delay'))
  assert.ok(!phone.includes('1.2')&&!phone.includes('1.2 bps')&&!phone.includes('0 min'))
  // A phone numbers the ends and the middle of the cost axis, and the delay
  // axis every half hour (critics: only 90 and 0 left the rows unreadable);
  // every rib between them still has its own tick mark.
  assert.deepEqual(['0','4','6','8','12'].filter(t=>phoneSpec.labels.some(l=>/^c\d/.test(l.key)&&String(l.text)===t)),['0','6','12'])
  assert.deepEqual(['0','15','30','45','60','75','90'].filter(t=>phoneSpec.labels.some(l=>/^r\d/.test(l.key)&&String(l.text)===t)),['0','30','60','90'])
  assert.equal((phoneSpec.marks.match(/M/g)||[]).length,14+phoneSpec.labels.filter(l=>l.kind==='level').length,'a mark for every column, every row and every numbered level')
  const caret=phoneSpec.labels.find(l=>l.key==='mark-cost')
  assert.equal(caret.kind,'caret')
  assert.equal(caret.text,'')
  assert.equal(phoneSpec.labels.find(l=>l.key==='r0').tone,'mark','the delay in use is the highlighted tick')
  assert.ok(!phoneSpec.labels.find(l=>l.key==='r6').tone)
  const wideSpec=mapSpec(specText,flatAt,{width:1440,height:960}),wide=textsOf(wideSpec)
  assert.ok(wide.includes('spread (bps)')&&wide.includes('delay (min)')&&!wide.includes('1.2 bps')&&!wide.includes('0 min'))
  assert.equal(wideSpec.labels.filter(l=>l.key.startsWith('c')).length,7)
  assert.equal(wideSpec.labels.filter(l=>/^r\d/.test(l.key)).length,7)
})

// Critics: the R levels floated in empty space left of the slab, and a phone had no R scale at all.
test('the result levels are numbered on the wall like contour lines, each in a gap of its own line, on a phone too',()=>{
  for(const width of [390,1440]){
    const spec=mapSpec(specText,flatAt,{width,height:900})
    const levels=spec.labels.filter(l=>l.kind==='level')
    // A phone numbers zero and the highest level: two numbers make the scale.
    assert.deepEqual(levels.map(l=>l.text),width<700?['0.00R','+0.20R']:['0.00R','+0.20R','-0.20R'],'zero first, then the outer levels: '+width)
    for(const l of levels){
      const line=flatAt(l.value,0,'level')
      // On the wall, centred on its engraved line, sliding along it to keep off drawn lines.
      assert.ok(l.align==='left'&&l.at[0]>line[0],'on the wall: '+l.text)
      assert.ok(l.valign==='middle'&&Math.abs(l.at[1]-line[1])<1e-9,'on its engraved line: '+l.text)
      assert.ok(l.clear&&l.wall&&l.tries.every(t=>t[1]===0)&&l.tries.length>=6,'slides along its line, under the ground: '+l.text)
    }
    // Each number has its tick mark on the wall's edge.
    for(const l of levels){const line=flatAt(l.value,0,'level');assert.ok(spec.marks.includes('M'+line[0].toFixed(1)+' '+line[1].toFixed(1)),'tick for '+l.text)}
  }
  // The level the block stands on is its foot, numbered after the levels that frame the scale.
  const footed=mapSpec({...specText,levels:[{value:-.3,text:'-0.30R'},...specText.levels]},flatAt,{width:390,height:900})
  assert.deepEqual(footed.labels.filter(l=>l.kind==='level').map(l=>l.text),['0.00R','+0.20R'])
})

// Critics: a straight bracket between two surface points cut through the relief
// it measures; the sentence's limits must be paths on the ground itself.
test('the room left is drawn as a path on the surface, through every sample along the axis',()=>{
  const spans={cost:{a:.6,b:5,text:'8.8 bps to spare',tone:'gain'},delay:{a:0,b:6,text:'',tone:'gain'}}
  const curved=(u,v,where)=>where==='top'?[40+u*50,400-v*60-Math.sin(u)*30]:flatAt(u,v,where)
  const spec=mapSpec({...specText,spans},curved,{width:1440,height:960})
  assert.equal(spec.spans.length,2)
  const [cost,delay]=spec.spans
  assert.ok(cost.pts.length>=9)
  for(const [k,p] of cost.pts.entries()){
    const u=.6+(5-.6)*k/(cost.pts.length-1),q=curved(u,0,'top')
    assert.ok(Math.abs(p[0]-q[0])<1e-9&&Math.abs(p[1]-q[1])<=4,'on the surface at '+u.toFixed(2))
  }
  assert.ok(Math.abs(delay.pts.at(-1)[1]-curved(.6,6,'top')[1])<=4,'the delay path reaches the last tested delay')
  assert.ok(!spec.labels.some(l=>l.key==='span-delay'&&!l.text),'a path with no words has no empty tag')
  // A drawn path carries what place() reads of it, and nothing it never reads.
  for(const s of spec.spans)assert.deepEqual(Object.keys(s).sort(),['pts','tone'])
})

// The defect: the bar still read --lab-bar-shift after terrain.js stopped writing it.
test('every lab custom property the stage CSS reads is written by the lab\'s code',()=>{
  const css=readFileSync(new URL('../app/lab-stage.css',import.meta.url),'utf8')
  const code=['landscape.js','terrain.js','lab-flat.js','lab-labels.js','lab-gesture.js'].map(f=>readFileSync(new URL('../app/'+f,import.meta.url),'utf8')).join('\n')
  for(const [,name] of css.matchAll(/var\((--lab-[\w-]+)/g))assert.ok(code.includes(name),name+' is read but never set')
})

// Critics: the block stood a whole level step under its lowest result, a
// blank band of wall that carried no data.
test('the block stands on a round result level just below the lowest result',()=>{
  const lv=[{value:-.25},{value:0},{value:.25}]
  assert.equal(floorLevel(lv,-.22),-.3,'the next round tenth, not the next level step')
  assert.equal(floorLevel(lv,-.3),-.4,'never flush with the lowest result')
  assert.equal(floorLevel(lv,-.25),-.3)
  assert.equal(floorLevel(lv,.2),-.1,'a map of gains still shows zero above its floor')
  assert.equal(floorLevel([{value:-.2},{value:0},{value:.2}],-.19),-.3)
  assert.equal(floorLevel([{value:0}],0),-.05)
})

// The defect: the 3D block worked its floor out again from the wall's levels,
// which already end in the floor, so it chose a finer step and stood on an
// unnumbered level (-0.25 under a wall whose foot reads -0.30R).
test('the 3D block stands on the foot level the wall numbers, not on a level of its own',()=>{
  for(const [low,high] of [[-.22,.4],[.1,.8],[-.3,.25],[-1.7,.6],[0,0]]){
    const lv=wallLevels(low,high,multiple)
    assert.equal(floorLevel(lv,low),lv[0].value,low+' to '+high)
    assert.equal(lv[0].value,floorLevel(levelsOf(low,high,multiple),low),'the foot is the round level under the lowest result')
  }
})

test('every tested delay making money is drawn as a path to the last delay',()=>{
  const use={cost:0,delay:0},gains={...grid,cells:grid.cells.map(c=>({...c,avg:1-c.cost/20}))}
  const r=reader({market:{},inputs:[],settings:{spread:0,delay:0},grid:gains,run:(inputs,market,o)=>({n:40,avg:1-o.spread/20})})
  const v=verdict(r,gains,{cost:1,delay:900},use)
  assert.equal(v.delay.state,'gain')
  assert.deepEqual(v.spans.delay,{from:900,to:1800,text:'',tone:'gain'})
  assert.equal(verdict(r,gains,{cost:1,delay:1800},use).spans.delay,null,'no path from the last delay')
})

test('the cost axis name sits below the tick numbers, and the caret above them leaves the 0 tick showing',()=>{
  for(const [width,tick] of [[390,16],[1440,18]])for(const u of [0,3,6]){
    const spec=mapSpec({...specText,mark:{...specText.mark,u}},flatAt,{width,height:900})
    const name=spec.labels.find(l=>l.key==='name-cost'),c0=spec.labels.find(l=>l.key==='c0'),caret=spec.labels.find(l=>l.key==='mark-cost')
    assert.ok(name.at[1]-c0.at[1]>=tick+4,width+' '+u)
    // The caret's height plus the gap between labels: a tick under it still shows.
    assert.ok(c0.at[1]-caret.at[1]>=(width<700?9:10)+4,'the caret sits above the tick numbers')
  }
})

// The defect: a hover dot showed with no reading beside it; the side tags had taken its places.
test('the hover reading comes before the side tags, so it is the one that keeps its place',()=>{
  const spec=mapSpec({...specText,hover:{text:'+0.10R · 9.5 bps · 75 min',tone:'gain',u:5,v:4}},flatAt,{width:1440,height:960})
  const keys=spec.labels.map(l=>l.key),h=keys.indexOf('hover')
  assert.ok(h>=0)
  for(const k of ['gain','loss','line'])if(keys.includes(k))assert.ok(h<keys.indexOf(k),k)
  assert.ok(spec.labels[h].tries.length>=8)
})

// The defect: a delay of 10 min on 15-min rows highlighted the '15' tick,
// the nearest row, and the pin's row line ended between two ticks.
test('a delay between the measured rows is named by its own tick where the row line ends',()=>{
  for(const width of [390,1440]){
    const v=10/15,spec=mapSpec({...specText,mark:{u:.6,v,row:null,delay:'10'}},flatAt,{width,height:900})
    assert.ok(!spec.labels.some(l=>/^r\d/.test(l.key)&&l.tone==='mark'),'no measured row is marked: '+width)
    const own=spec.labels.find(l=>l.tone==='mark')
    assert.equal(own.text,'10')
    assert.equal(own.at[1],flatAt(0,v,'right')[1],'level with the end of the row line')
    assert.ok(spec.labels.indexOf(own)<spec.labels.findIndex(l=>/^r\d/.test(l.key)),'it wins its place over the row ticks')
    // On a measured row the row's own tick is the one marked.
    const on=mapSpec({...specText,mark:{u:.6,v:1,row:1,delay:'15'}},flatAt,{width,height:900})
    assert.deepEqual(on.labels.filter(l=>l.tone==='mark').map(l=>l.key),['r1'])
  }
})

// Critics: the highlighted delay tick sat below the row line it names, with nothing between them.
test('the marker row is joined to its delay tick as the column is to its caret',()=>{
  const spec=mapSpec(specText,flatAt,{width:1440,height:960})
  const end=flatAt(specText.cols-1,specText.mark.v,'top'),axis=flatAt(0,specText.mark.v,'right')
  const join='M'+end[0].toFixed(1)+' '+end[1].toFixed(1)+'L'+axis[0].toFixed(1)+' '+axis[1].toFixed(1)
  assert.ok(spec.pin.includes(join),spec.pin)
  assert.ok(spec.lines.some(l=>l[0]===end[0]&&l[1]===end[1]&&l[2]===axis[0]&&l[3]===axis[1]))
})

// Critics: a finger drag moved only the spread while the map invites a 2D gesture.
test('a finger drag on the map follows the finger across both costs, as the mouse does',()=>{
  const calls=[]
  const handlers={label:'',most:()=>12,cost:()=>0,pickCost:()=>{},pickGrid:(u,v,how)=>calls.push([u,v,how]),quiet:()=>{},grip:()=>{},settle:()=>{},preview:()=>{},read:()=>null}
  const scrub=markScrub(handlers,()=>({u:3,v:2}),()=>null)
  scrub.start(.2,{pointerType:'touch',type:'pointermove'})
  scrub.move(.3,{pointerType:'touch',type:'pointermove'})
  assert.deepEqual(calls,[[3,2,'drag'],[3,2,'drag']])
})

// The defect: the break-even tag sat on the what-if line where it reaches past the headline's box.
test('the headline and the what-if line keep labels off as one box',()=>{
  assert.deepEqual(join({x:16,y:80,w:300,h:120},{x:16,y:170,w:350,h:36}),{x:16,y:80,w:350,h:126})
  assert.deepEqual(join(null,{x:1,y:2,w:3,h:4}),{x:1,y:2,w:3,h:4})
  assert.equal(join(null,null),null)
})

// The defect: 'delay (min)' sat under the reading chip at the longest cost.
test('an axis name that must stay moves out from under the reading chip',()=>{
  const host=labelDom(),labels=mapLabels(host)
  labels.place({width:400,height:300,avoid:[{x:80,y:80,w:120,h:60,soft:false}],labels:[{key:'n',kind:'name',text:'delay',at:[100,100],keep:true,tries:[[0,-60]]}]})
  const node=host.children[0].children.find(n=>n.tag==='span')
  const y=Number(/translate\((-?[\d.]+)px, ?(-?[\d.]+)px/.exec(node.style.transform)[2])
  assert.ok(y+16<=80,'placed at '+y)
  delete globalThis.getComputedStyle
})

// The defect: '3.0 bps to spare' sat on the break-even line it measures to.
test('a label that keeps clear of the data never crosses a drawn line, and steps aside instead',()=>{
  const host=labelDom(),labels=mapLabels(host)
  labels.place({width:400,height:300,lines:[[100,0,100,300]],labels:[{key:'s',kind:'span',text:'abc',at:[100,150],tries:[[60,0]],clear:true}]})
  const node=host.children[0].children.find(n=>n.tag==='span')
  const x=Number(/translate\((-?[\d.]+)px/.exec(node.style.transform)[1])
  assert.ok(x>100,'placed at '+x)
  delete globalThis.getComputedStyle
})

// The defect: on a phone 'makes money' sat on the front wall across its zero line.
test('a tag that names the ground stays above the ground\'s front edge',()=>{
  const host=labelDom(),labels=mapLabels(host)
  const edge=[[0,200],[400,120]]
  labels.place({width:400,height:300,edge,labels:[{key:'g',kind:'side',text:'makes money',at:[200,170],ground:true,tries:[[0,40],[0,-40]]}]})
  const node=host.children[0].children.find(n=>n.tag==='span')
  const [x,y]=/translate\((-?[\d.]+)px, ?(-?[\d.]+)px/.exec(node.style.transform).slice(1).map(Number)
  assert.ok(y+24<=200-x*.2-(x>0?0:0),'placed at '+x+','+y)
  assert.ok(y+24<=200-(x+node.style.width.replace('px','')*1)*.2,'its right foot too')
  const spec=mapSpec({...specText,exit:{u:3,v:6,edge:'back',gain:'before'},everywhere:null},flatAt,{width:1440,height:960})
  assert.ok(spec.edge.length>=2,'the spec carries the front edge')
  for(const key of ['gain','loss'])assert.equal(spec.labels.find(l=>l.key===key).ground,true,key)
  delete globalThis.getComputedStyle
})

test('a tag that names the ground stands on it with both feet, never half off its side',()=>{
  const host=labelDom(),labels=mapLabels(host)
  // The ground is the quad from x 100 to 300; the set place hangs off its left side.
  const outline=[[100,100],[300,100],[300,280],[100,280]]
  labels.place({width:400,height:320,outline,labels:[{key:'g',kind:'side',text:'makes money',at:[90,150],align:'left',ground:true}]})
  const node=host.children[0].children.find(n=>n.tag==='span')
  const [x]=/translate\((-?[\d.]+)px, ?(-?[\d.]+)px/.exec(node.style.transform).slice(1).map(Number)
  const w=Number(node.style.width.replace('px',''))
  assert.ok(x+w*.25>=100&&x+w*.75<=300,'standing on the ground: '+x)
  const spec=mapSpec({...specText,exit:{u:3,v:6,edge:'back',gain:'before'},everywhere:null},flatAt,{width:1440,height:960})
  assert.ok(spec.outline.length>=4,'the spec carries the ground outline')
  delete globalThis.getComputedStyle
})

test('a tag that names one side of break-even never crosses to the other side looking for room',()=>{
  const host=labelDom(),labels=mapLabels(host)
  // Break-even runs down x 200; the loss side, right of it, is too small for the tag, the gain side is open.
  const shore=[[200,0,200,320]]
  labels.place({width:400,height:320,outline:[[20,20],[260,20],[260,300],[20,300]],lines:shore,shore,labels:[{key:'l',kind:'side',text:'loses money',at:[230,150],clear:true,ground:true}]})
  const node=host.children[0].children.find(n=>n.tag==='span')
  assert.equal(node.style.visibility,'hidden','left out rather than written on the gain side')
  delete globalThis.getComputedStyle
})

test('a side too small for its tag is named from just beyond its back edge, with a lead onto its own ground',()=>{
  const host=labelDom(),labels=mapLabels(host)
  // The loss side is a sliver from x 200 to 240 under a back edge at y 100.
  const shore=[[200,100,200,300]]
  labels.place({width:400,height:320,outline:[[20,100],[240,100],[240,300],[20,300]],lines:shore,shore,
    labels:[{key:'l',kind:'side',text:'loses money',at:[220,160],clear:true,ground:true,out:[220,94],outLead:[220,108]}]})
  const span=host.children[0].children.find(n=>n.tag==='span')
  assert.notEqual(span.style.visibility,'hidden','named')
  const [,y]=/translate\((-?[\d.]+)px, ?(-?[\d.]+)px/.exec(span.style.transform).slice(1).map(Number)
  assert.ok(y+24<=100,'above the back edge: '+y)
  const lead=host.children[0].children.find(n=>n.tag==='svg').children.find(n=>n.attrs?.class==='lab-lead')
  assert.ok(/M220\.0 108\.0L/.test(lead.attrs.d),'a lead onto the loss side: '+lead.attrs.d)
  delete globalThis.getComputedStyle
})

// The defect: turned in 3D, '-0.20R' slid along the screen past the foot of
// the front wall and hung in the air in front of the cost axis.
test('a number on the wall stays above the wall\'s foot, never off its bottom edge',()=>{
  const host=labelDom(),labels=mapLabels(host)
  // The wall runs down to the right: its foot is at y 165 at x 220 and y 215 at x 20.
  labels.place({width:400,height:320,edge:[[0,100],[400,100]],foot:[[0,220],[400,120]],
    labels:[{key:'v',kind:'level',text:'-0.20R',at:[220,150],align:'left',valign:'middle',wall:true,tries:[[-200,0]]}]})
  const node=host.children[0].children.find(n=>n.tag==='span')
  const [x]=/translate\((-?[\d.]+)px, ?(-?[\d.]+)px/.exec(node.style.transform).slice(1).map(Number)
  assert.equal(x,20,'on the wall, where its foot is still below it')
  delete globalThis.getComputedStyle
})

// The defect: the foot level was centred on the wall's foot line, so half of
// it always fell below the foot, every place along it failed, and the wall
// showed its tick mark with no number. The foot is the wall's bottom edge,
// drawn by the base: it takes neither a tick nor a word of the first screen.
test('every level tick on the wall carries its number, square to the camera',()=>{
  // Front wall square to the camera: its top edge at y 100, its foot at y 290, the foot level -0.30R on the foot.
  const at=(u,v,where)=>where==='level'?[20,200-u*300]:where==='foot'?[20+u*50,290]:where==='front'?[20+u*50,300]:where==='right'?[334,100-v*12]:where==='back'?[20+u*50,10]:[20+u*50,100-v*12]
  const levels=[{value:-.3,text:'-0.30R',foot:true},{value:0,text:'0.00R'},{value:.2,text:'+0.20R'}]
  const spec=mapSpec({...specText,levels},at,{width:1440,height:960})
  const host=labelDom(),labels=mapLabels(host)
  labels.place(spec)
  for(const l of levels){
    const tick=spec.marks.includes('M20.0 '+at(l.value,0,'level')[1].toFixed(1)+'l-5 0')
    const node=host.children[0].children.find(n=>n.tag==='span'&&n.textContent===l.text)
    assert.equal(tick,node?.style.visibility==='visible',l.text+': a tick '+(tick?'with no number':'missing'))
  }
  delete globalThis.getComputedStyle
})

// Critics: each side tag cost two words of a first screen at its budget, so
// the delay axis could not be numbered; one word each names the side as well.
test('each side of break-even is named in one word',()=>{
  const spec=mapSpec({...specText,exit:{u:3,v:6,edge:'back',gain:'before'},everywhere:null},flatAt,{width:390,height:844})
  assert.deepEqual(['gain','loss'].map(k=>spec.labels.find(l=>l.key===k).text),['profit','loss'])
  const all=mapSpec({...specText,everywhere:'gain'},flatAt,{width:390,height:844})
  assert.equal(all.labels.find(l=>l.key==='gain').text,'profit everywhere')
})

// Critics: past break-even the map said nothing of how far; the tag found no
// room beside a dimension path that runs along the sloping back edge.
test('a dimension tag with no room beside its path is named from just off it, with a lead onto it',()=>{
  const spans={cost:{a:4.5,b:3.2,text:'2.6 bps past break-even',tone:'loss'},delay:null}
  const spec=mapSpec({...specText,mark:{...specText.mark,v:6,row:6},spans},flatAt,{width:1440,height:960})
  const tag=spec.labels.find(l=>l.key==='span-cost'),path=spec.spans[0].pts,mid=path[path.length>>1]
  assert.deepEqual(tag.outLead,mid,'the lead lands on the middle of its own path')
  assert.ok(tag.out[1]<mid[1],'named from above the path')
  // It never takes the place of the tag that names break-even.
  const both=mapSpec({...specText,mark:{...specText.mark,v:6,row:6},spans,exit:{u:3,v:6,edge:'back',gain:'before'},everywhere:null},flatAt,{width:1440,height:960}).labels.map(l=>l.key)
  assert.ok(both.indexOf('line')<both.indexOf('span-cost'),both.join(' '))
  // Placed: a path steep enough that no place beside it is clear.
  const host=labelDom(),labels=mapLabels(host)
  const line=[[100,260,300,140]]
  labels.place({width:400,height:320,lines:line,labels:[{key:'s',kind:'span',text:'2.6 bps past break-even',at:[200,194],valign:'bottom',clear:true,tries:[[0,-8]],out:[200,170],outLead:[200,200]}]})
  const node=host.children[0].children.find(n=>n.tag==='span')
  assert.notEqual(node.style.visibility,'hidden','named')
  const lead=host.children[0].children.find(n=>n.tag==='svg').children.find(n=>n.attrs?.class==='lab-lead')
  assert.ok(/^M200\.0 200\.0L/.test(lead.attrs.d),'a lead onto the path: '+lead.attrs.d)
  delete globalThis.getComputedStyle
})

test('a tag that names the ground looks for the nearest clear place on it when its set places are all taken',()=>{
  const host=labelDom(),labels=mapLabels(host)
  // A wall of lines across every set place; clear ground 60 px lower, above the front edge.
  const lines=[[0,150,400,150],[0,175,400,175],[0,200,400,200]]
  labels.place({width:400,height:320,edge:[[0,290],[400,290]],lines,labels:[{key:'g',kind:'side',text:'makes money',at:[200,170],clear:true,ground:true,tries:[[0,10],[0,-10]]}]})
  const node=host.children[0].children.find(n=>n.tag==='span')
  assert.notEqual(node.style.visibility,'hidden','it is shown')
  const [,y]=/translate\((-?[\d.]+)px, ?(-?[\d.]+)px/.exec(node.style.transform).slice(1).map(Number)
  assert.ok((y+24<150||y>200)&&y+24<=288,'clear of every line, above the edge: '+y)
  delete globalThis.getComputedStyle
})

test('the tags step out of the reading chip where the kit really draws it, measured once per press',()=>{
  let reads=0
  const rect=r=>()=>{reads++;return r}
  const chip={offsetWidth:200,offsetHeight:90,dataset:{state:'held'}},safe={getBoundingClientRect:rect({left:0,top:0,right:390,bottom:844})}
  const host={getBoundingClientRect:rect({left:0,top:100}),ownerDocument:{querySelector:s=>s==='.stage-chip'?chip:s==='.stage-safe'?safe:null}}
  const held=heldChip(host)
  // A finger at host (195,400) is client (195,500): the chip sits 56 px above it, centred.
  const a={...held.at(195,400)}
  // The kit sizes the chip once per press, so its text may grow by 24 px a side after: the box allows for it.
  assert.ok(Math.abs(a.x-(195-108-6-24))<1e-9&&Math.abs(a.y-(500-56-97.2-100-6))<1e-9,JSON.stringify(a))
  // Hard, not soft: an axis name that stays on the map steps aside from it too.
  assert.ok(Math.abs(a.w-276)<1e-9&&!a.soft)
  // Near the top it moves beside the finger, as the kit does, and nothing is read again.
  const before=reads,b=held.at(60,-60)
  assert.ok(b.x+24>60,JSON.stringify(b))
  assert.equal(reads,before)
  // Settled after a release or a tap it still shows, and still claims its box.
  chip.dataset.state='settled'
  assert.ok(held.at(195,400))
  assert.equal(reads,before)
  // Faded: nothing to keep out of; the next time it shows it is measured again.
  delete chip.dataset.state
  assert.equal(held.at(195,400),null)
  chip.dataset.state='held'
  held.at(195,400)
  assert.equal(reads,before+2)
})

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

test('a hidden reading chip claims no room and its last size is never kept for the next press',()=>{
  const chip={offsetWidth:30,offsetHeight:12,dataset:{}},safe={getBoundingClientRect:()=>({left:0,top:0,right:390,bottom:844})}
  const host={getBoundingClientRect:()=>({left:0,top:0}),ownerDocument:{querySelector:s=>s==='.stage-chip'?chip:s==='.stage-safe'?safe:null}}
  const held=heldChip(host)
  assert.equal(held.at(195,400),null)
  Object.assign(chip,{offsetWidth:200,offsetHeight:90,dataset:{state:'held'}})
  assert.ok(Math.abs(held.at(195,400).w-276)<1e-9)
})
