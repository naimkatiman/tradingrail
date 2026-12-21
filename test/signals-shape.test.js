import test from 'node:test'
import assert from 'node:assert/strict'
import { example } from '../lib/examples.js'
import { analyze } from '../lib/workspace.js'
import { chartData } from '../app/charts.js'
import { signalModel, exitKinds, leanFor, reach, exitAt, placeOf, laneSlots, crossings, verdict, exitMoney, laneRows, dateTicks, rowButtons } from '../app/signals-shape.js'
import { multiple } from '../app/ui.js'

const data=example()
const r=analyze('signals',data)
const ctx={data,view:'signals',chart:'result',lite:false}

test('the SignalProof model reads the same totals the headline shows',()=>{
  const points=chartData(ctx,r).points
  const m=signalModel(points)
  assert.equal(m.n,r.summary.n)
  assert.ok(Math.abs(m.net[m.n]-r.summary.net)<1e-9)
  assert.ok(Math.abs(m.gross[m.n]-r.summary.gross)<1e-9)
  // Every exit carries its own result, and the exit groups add up to the total.
  assert.equal(m.trade.length,m.n)
  assert.ok(m.wins>0&&m.losses>0)
  assert.equal(m.kinds.reduce((sum,g)=>sum+g.n,0),m.n)
  assert.ok(Math.abs(m.kinds.reduce((sum,g)=>sum+g.net,0)-r.summary.net)<1e-9)
  assert.deepEqual(m.kinds.map(g=>g.key).slice(0,2),['target','stop'])
  for(const g of m.kinds)assert.equal(r.summary.reasons[g.key]>=g.n,true)
  // Numbered levels: zero and at least two more, the scale ending on a round level past the data.
  assert.ok(m.bottom<=m.lo&&m.top>=m.hi)
  assert.ok((m.top-m.bottom)/m.step>=2)
  assert.ok(m.laneLo<=-1&&m.laneHi>=1)
})

test('exits group by how they closed, each pointing at its most telling exit',()=>{
  const trade=[2,-1,.5,2,-1.2,-.3,.4],kind=['target','stop','time','target','stop','time','time']
  const groups=exitKinds(trade,kind)
  assert.deepEqual(groups.map(g=>g.key),['target','stop','time'])
  assert.deepEqual(groups.map(g=>g.n),[2,2,3])
  // A group that made money points at its largest gain (ties to the middle), one that lost at its deepest loss.
  assert.equal(groups[0].pick,3)
  assert.equal(groups[1].pick,4)
  assert.equal(groups[2].pick,2)
  assert.ok(Math.abs(groups[1].net+2.2)<1e-12)
  assert.deepEqual(exitKinds([],[]),[])
  assert.deepEqual(exitKinds([1,1],['edited','target']).map(g=>g.key),['target','edited'])
})

test('the selected tag leans inward near the ends and never covers the cost card',()=>{
  const side=(...args)=>leanFor(...args).side
  // Middle of the run, nothing near: centred.
  assert.deepEqual(leanFor(.5,[200,300],[360,200],true,390),{side:'',lift:0,top:0,shift:0})
  // Last exit: leans left, inward.
  assert.equal(side(1,[360,200],null,true,390),'sp-left')
  // First exits lean right, away from the value levels.
  assert.equal(side(0,[50,400],null,true,390),'sp-right')
  // A phone's cost control sits in the bar, so nothing on the stand is avoided.
  assert.equal(side(.61,[230,260],[300,240],true,390),'')
  // Desktop: the cost card, given by its top-left corner, is avoided.
  assert.equal(side(.5,[900,380],[1000,370],false,1440),'sp-left')
  // Last exit at 1024 wide: the card stands right of the run's end, so the tag leans left beside it without rising.
  assert.deepEqual(leanFor(1,[726,296],[760,250],false,1024,120),{side:'sp-left',lift:0,top:120,shift:0})
  // No side clears the card (a run that ends close to it): the tag rises over its top, never past the headline.
  assert.deepEqual(leanFor(1,[250,400],[260,330],false,1024,286),{side:'',lift:78,top:286,shift:0})
  // No side fits and there is no handle (the flat chart): the inward side, no lift, no error.
  assert.deepEqual(leanFor(.1,[60,300],null,true,320,0,80),{side:'sp-right',lift:0,top:0,shift:14})
  // The headline only holds the card down where the card would meet it.
  const head=(a,b)=>a<440&&b>110?308:156
  assert.deepEqual(leanFor(1,[726,296],[760,250],false,1024,head),{side:'sp-left',lift:0,top:156,shift:0})
  assert.equal(leanFor(.3,[400,250],null,false,1024,head).top,308)
  // The card reaches down to its break-even line: a reading just under its first row still clears it.
  // A reading whose card would overlap the cost card's lower rows rises until its foot sits above the card's top.
  const under=leanFor(.5,[1000,490],[1000,370],false,1440)
  assert.deepEqual(under,{side:'',lift:128,top:0,shift:0})
  assert.ok(490-under.lift<=370-4)
  // Past the card's bottom by a whole tag, it stays at its point.
  assert.deepEqual(leanFor(.5,[1000,370+108+4+86],[1000,370],false,1440),{side:'',lift:0,top:0,shift:0})
  // The first exit: the card steps right off the value levels (its stem moves toward its corner, at most 14 px).
  assert.deepEqual(leanFor(0,[200,300],null,true,390,0,190),{side:'sp-right',lift:0,top:0,shift:14})
  // A card that clears the cost card but not the levels stays at its point: it never rises to the headline (found at 1024 wide, exit 1).
  assert.deepEqual(leanFor(0,[200,488],[788,262],false,1024,280,192),{side:'sp-right',lift:0,top:280,shift:14})
})

test('a trade path is measured in R from its entry, and a missing price draws nothing',()=>{
  const long={dir:1,entry:100,planned:100,stop:99,target:102}
  assert.deepEqual(reach(long),{stop:-1,target:2})
  const short={dir:-1,entry:100,planned:100,stop:101,target:97}
  assert.deepEqual(reach(short),{stop:-1,target:3})
  assert.ok(Number.isNaN(reach({...long,target:null}).target))
  assert.ok(Number.isNaN(reach({...long,stop:100}).stop))
  assert.ok(Number.isNaN(reach(null).stop))
})

test('a scrub position names one exit, from the first to the last, and maps back',()=>{
  assert.equal(exitAt(0,126),1)
  assert.equal(exitAt(1,126),126)
  assert.equal(exitAt(-3,126),1)
  assert.equal(exitAt(9,126),126)
  assert.equal(exitAt(.5,0),0)
  assert.equal(exitAt(.7,1),1)
  for(const i of [1,40,126])assert.equal(exitAt(placeOf(i,126),126),i)
})

test('a crowded lane keeps the most telling trade of each slot',()=>{
  const trade=Float64Array.from({length:1000},(_,i)=>i===517?-9:i===3?7:(i%3)-1)
  const slots=laneSlots(trade,100)
  assert.equal(slots.length,100)
  assert.ok(slots.includes(517)&&slots.includes(3))
  assert.deepEqual(laneSlots([1,-1],10),[0,1])
})

test('the ridge splits where it crosses zero, so a gain and a loss never share a face',()=>{
  const pieces=crossings([0,2,-2],i=>i*10)
  assert.deepEqual(pieces,[[0,0,10,2],[10,2,15,0],[15,0,20,-2]])
})

test('an exit readout carries that trade cost and where the run stands, once each',()=>{
  const p={net:17.95,drawdown:0,order:{cost:.1,net:1.2}}
  // Mid-run: the trade's own cost, then the running total after costs.
  assert.equal(exitMoney(p,40,126,false,multiple),'Cost -0.10R · running +17.95R')
  // The last exit's running total is the headline, so it is not repeated.
  assert.equal(exitMoney(p,126,126,false,multiple),'Cost -0.10R')
  // The drawdown chart reads the fall below the high, and no cost (it is not a cost view).
  assert.equal(exitMoney({...p,drawdown:-3.4},40,126,true,multiple),'-3.40R below the high')
  assert.equal(exitMoney(p,40,126,true,multiple),'At a new high')
  // A row without a cost (an edited exit) states only the run.
  assert.equal(exitMoney({net:-2,order:{}},3,10,false,multiple),'Running -2.00R')
  // The real data: every mid-run exit reads a cost, and the cost matches lib/proof's row.
  const points=chartData(ctx,r).points,n=points.length-1
  for(const i of [1,60,n-1]){
    const line=exitMoney(points[i],i,n,false,multiple)
    assert.ok(line.startsWith('Cost '+multiple(-points[i].order.cost)+' · running '),line)
  }
})

test('the plain sentence follows the signs of the totals',()=>{
  assert.equal(verdict({n:0}),'No scored exits yet.')
  assert.equal(verdict({n:3,net:1,gross:2}),'Profitable after costs.')
  assert.equal(verdict({n:3,net:-1,gross:2}),'Costs turn the profit into a loss.')
  assert.equal(verdict({n:3,net:-2,gross:-1}),'Loses money, even before costs.')
  assert.equal(verdict({n:3,net:0,gross:0}),'Breaks even after costs.')
  assert.equal(verdict({n:3,drawdown:0},true),'Never fell after costs.')
  assert.equal(verdict({n:3,drawdown:2},true),'Deepest fall after costs.')
})

test('the cost layer splits into spread and fee strata that add up to the cost lib/proof reports',()=>{
  const points=chartData(ctx,r).points
  const m=signalModel(points),rows=r.rows.filter(row=>Number.isFinite(row.net))
  const spread=rows.reduce((a,row)=>a+row.spread,0),charges=rows.reduce((a,row)=>a+row.charges,0)
  assert.ok(Math.abs(m.spread-spread)<1e-9&&Math.abs(m.charges-charges)<1e-9)
  assert.ok(Math.abs(m.spread+m.charges-r.summary.cost)<1e-9)
  // The boundary between the strata sits between the result after and before costs at every exit.
  for(let i=0;i<=m.n;i++)assert.ok(m.fees[i]>=m.net[i]-1e-9&&m.fees[i]<=m.gross[i]+1e-9,'exit '+i)
  assert.ok(Math.abs(m.fees[m.n]-(r.summary.net+charges))<1e-9)
})

test('the lane has one row per way a trade closed, all on one R scale, each with its own zero',()=>{
  const groups=exitKinds([1.5,-1,.4,-.6],['target','stop','time','time'])
  assert.deepEqual(groups.map(g=>[g.key,g.lo,g.hi]),[['target',0,1.5],['stop',-1,0],['time',-.6,.4]])
  const {rows,span}=laneRows(groups,.25)
  assert.deepEqual(rows.map(row=>row.key),['target','stop','time'])
  // A target row's zero is its floor, a stop row's its ceiling, a time row's between.
  assert.equal(rows[0].zero,rows[0].bottom)
  assert.equal(rows[1].zero,rows[1].top)
  assert.ok(rows[2].zero>rows[2].top&&rows[2].zero<rows[2].bottom)
  // One scale: each row is as tall as its range in R, and a +1.5R row is half again a 1R row.
  assert.ok(Math.abs((rows[0].bottom-rows[0].top)/(rows[1].bottom-rows[1].top)-1.5)<1e-12)
  assert.ok(Math.abs(span-(1.5+1+1+.25*2))<1e-12)
  // A group with no range still gets a visible row around its zero.
  const flat=laneRows([{key:'time',lo:0,hi:0}]).rows[0]
  assert.ok(flat.bottom-flat.top>=.5&&flat.zero>flat.top&&flat.zero<flat.bottom)
  // The real data: the lane rows follow the exit groups.
  const m=signalModel(chartData(ctx,r).points)
  assert.deepEqual(m.rows.rows.map(row=>row.key),m.kinds.map(g=>g.key))
})

test('date ticks name the first and the last exit first, and never repeat a day',()=>{
  const day=86400000,t=Float64Array.from({length:11},(_,i)=>Date.UTC(2026,0,5)+i*day)
  const ticks=dateTicks(t,10,4)
  assert.deepEqual(ticks.slice(0,2),[{i:1,text:'06 Jan'},{i:10,text:'15 Jan'}])
  assert.equal(new Set(ticks.map(k=>k.text)).size,ticks.length)
  assert.deepEqual(dateTicks(t,0),[])
  // All on one day: one tick.
  assert.equal(dateTicks(Float64Array.from([0,1,2]),2).length,1)
})

// Round 05 review: on the phone the held exit's '-1.08R stopped' pill sat on the curve over the very point it names.
test('the held exit tag rises clear of the run under its whole width, never past the roof',async()=>{
  const {liftOver}=await import('../app/signals-shape.js')
  const spans=[]
  // The run's highest point under the tag's span: 250 px (screen y grows downward).
  const high=(a,b)=>{spans.push([a,b]);return 250}
  // The tag's bottom (foot less its 10 px stem less the lift) stands 6 px over the run's highest point.
  assert.equal(liftOver({side:'',lift:0,top:200,shift:0},[200,300],176,high),46)
  assert.deepEqual(spans.at(-1),[112,288])
  // Leaning left or right, the span is the card's own.
  liftOver({side:'sp-left',lift:0,top:200,shift:0},[200,300],176,high)
  assert.deepEqual(spans.at(-1),[48,224])
  liftOver({side:'sp-right',lift:0,top:200,shift:6},[200,300],176,high)
  assert.deepEqual(spans.at(-1),[182,358])
  // Never above the roof: the foot may rise at most to place.top.
  assert.equal(liftOver({side:'',lift:0,top:200,shift:0},[200,300],176,()=>150),100)
  // A foot already held at the roof does not rise; a lift over the cost card is kept.
  assert.equal(liftOver({side:'',lift:0,top:320,shift:0},[200,300],176,high),0)
  assert.equal(liftOver({side:'',lift:120,top:100,shift:0},[200,300],176,high),120)
  // Nothing under the tag reaches it: no lift.
  assert.equal(liftOver({side:'',lift:0,top:200,shift:0},[200,300],176,()=>400),0)
})

// Round 05 review: on the phone '11–12' stood alone beside '20 bps' with no unit and no axis name.
test('the opened 3D names every depth tick with its unit, the break-even band too, on any screen',async()=>{
  const {depthTicks}=await import('../app/signals-shape.js')
  assert.deepEqual(depthTicks(20,[11,12]).map(t=>t.text),['20 bps','11–12 bps','0 bps'])
  assert.deepEqual(depthTicks(20,null).map(t=>t.text),['20 bps','0 bps'])
  // Evidence (Round 05 repair): at 19.6 bps the chosen ridge hides the 20 bps ridge, yet '20 bps' stood at
  // that hidden ridge's final height beside the 19.6 run. A name stands only at a ridge that is drawn.
  const drawn=v=>v!==20
  assert.deepEqual(depthTicks(20,[11,12],drawn).map(t=>t.text),['11–12 bps','0 bps'])
  assert.deepEqual(depthTicks(20,[11,12],v=>v!==0).map(t=>t.text),['20 bps','11–12 bps'])
})

test('exit group buttons keep their rows when roomy and fan apart, never overlapping, when rows are short', () => {
  // World heights: the top row first, each row's top above its bottom.
  const rows=[{top:0,bottom:-1},{top:-1.2,bottom:-2},{top:-2.2,bottom:-3}]
  assert.deepEqual(rowButtons(rows,.5),[-.5,-1.6,-2.6])
  const fanned=rowButtons(rows,2)
  // The lowest stays at its own row, clear of the dates under the lane.
  assert.equal(fanned[2],-2.6)
  for(let k=1;k<fanned.length;k++)assert.ok(fanned[k-1]-fanned[k]>=2-1e-9)
  assert.ok(fanned[0]>fanned[1]&&fanned[1]>fanned[2])
  assert.deepEqual(rowButtons([rows[0]],5),[-.5])
  // Screen pixels run downward: the same fan, the lowest row still in place.
  const down=rowButtons([{top:100,bottom:120},{top:124,bottom:144},{top:148,bottom:168}],46)
  assert.equal(down[2],158)
  assert.ok(down[1]-down[0]>=46-1e-9&&down[2]-down[1]>=46-1e-9)
})

test('a long run is drawn whole: the triangle list grows instead of dropping the tail',async()=>{
  const {sheet}=await import('../app/signals-scene.js')
  const s=sheet(8),white={r:1,g:1,b:1}
  // 5,000 scored exits need about 30,000 triangles for the ridge alone.
  for(let i=0;i<30000;i++){const p=[i,0,0,0,0,1];s.tri(p,p,p,white,0,1,2)}
  s.done()
  assert.equal(s.used,30000)
  assert.equal(s.geometry.drawRange.count,90000)
  const where=s.geometry.getAttribute('position').array
  assert.equal(where[0],0)
  assert.equal(where[7*9],7)
  assert.equal(where[29999*9],29999)
  assert.equal(s.geometry.getAttribute('color').array[29999*9],1)
})

// Evidence (Round 05 repair): the axes and the dates each asked for these boxes on every drawn frame, right
// after the kit wrote the pinned nodes' transforms, so arrival, a scrub, an orbit and every converging sample
// forced a synchronous layout twice a frame (2 x (1 + up to 6) reads). A node that only moved costs nothing.
test('the boxes the 3D names keep clear of are read from layout only when a pinned control changes shape, not when it moves',async()=>{
  const {pinBoxes}=await import('../app/signals-scene.js')
  let reads=0
  const read=box=>()=>{reads++;return box()}
  const host={getBoundingClientRect:read(()=>({left:100,top:50,width:800,height:600}))}
  // A pinned node: the kit translates it to a point; its box stands around that point as its CSS says.
  const pin=(w,h,dx,dy)=>{
    const node={hidden:false,isConnected:true,className:'sp-kind sp-pin',textContent:'Target +68.58R',dataset:{},
      style:{visibility:'',transform:'translate(0px,0px)',cssText:'--dx: -120px;'}}
    node.getBoundingClientRect=read(()=>{
      const [,x,y]=/translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(node.style.transform).map(Number)
      const wide=w+(node.textContent.length>14?20:0)
      return {left:100+x+dx,top:50+y+dy,width:wide,height:h,right:100+x+dx+wide,bottom:50+y+dy+h}
    })
    return node
  }
  const tag=pin(176,44,-88,-54),kind=pin(150,40,-75,8),gone={...pin(1,1,0,0),hidden:true}
  const boxes=pinBoxes(host)
  const first=boxes([null,tag,kind,gone])
  assert.deepEqual(first,[null,{x:-92,y:-58,w:184,h:52},{x:-79,y:4,w:158,h:48},null])
  // Frames that only move the nodes: the boxes follow and nothing is read from layout.
  const before=reads
  for(let f=1;f<=60;f++){
    tag.style.transform='translate('+f*3+'px,'+(200-f)+'.5px)'
    kind.style.transform='translate(400px,'+f+'px)'
    const now=boxes([null,tag,kind,gone])
    assert.deepEqual(now[1],{x:f*3-92,y:200-f+.5-58,w:184,h:52})
    assert.deepEqual(now[2],{x:400-79,y:f+4,w:158,h:48})
  }
  assert.equal(reads,before,'a moving pin forced '+(reads-before)+' layout reads')
  // A new shape (its text, a lean, a CSS offset) is measured once, then reused.
  tag.textContent='Closed 26 Jan · −13.24R'
  assert.equal(boxes([null,tag,kind,gone])[1].w,204)
  const once=reads
  boxes([null,tag,kind,gone])
  assert.equal(reads,once)
  kind.style.cssText='--dx: -90px; transform: translate(400px, 60px);'
  boxes([null,tag,kind,gone])
  assert.ok(reads>once,'a changed CSS offset is measured again')
  // A node hidden by its own style is not avoided.
  tag.style.visibility='hidden'
  assert.equal(boxes([null,tag,kind,gone])[1],null)
})

// Evidence (Round 05 repair): the 3D button always said "All spreads", also on the drawdown chart (no sweep),
// without a market (no curves) and on recorded quotes, where the ridges in depth are slippage. Opened, it
// showed the same single run, or another cost than the one it named.
test('the 3D button names the cost the opened ridges vary, and only promises depth when there is depth to show',async()=>{
  const {exploreWords}=await import('../app/signals-shape.js')
  const {depthRows,breakEven}=await import('../app/signals-even.js')
  const {named}=await import('../app/explore.js')
  const {defaults}=await import('../lib/proof.js')
  const points=chartData(ctx,r).points,rows=depthRows(breakEven(data.market,data.signals,defaults))
  assert.equal(rows.axis,'spread')
  assert.deepEqual(exploreWords(signalModel(points,false,rows).depth),{label:'Explore every spread in 3D',text:'All spreads'})
  assert.deepEqual(exploreWords({...rows,axis:'slip'}),{label:'Explore every slippage in 3D',text:'All slippage'})
  // The drawdown chart and a run without a market have no ridges in depth.
  assert.deepEqual(exploreWords(signalModel(points,true,rows).depth),{label:'Explore in 3D',text:'Explore'})
  assert.deepEqual(exploreWords(signalModel(points,false,depthRows(breakEven(null,data.signals,defaults))).depth),{label:'Explore in 3D',text:'Explore'})
  // The words land on the button the kit made: its name, its hint and its visible text.
  const button={attrs:{},setAttribute(k,v){this.attrs[k]=v},getAttribute(k){return this.attrs[k]},lastChild:{textContent:'All spreads'},title:''}
  named(button,'Explore in 3D','Explore')
  assert.equal(button.attrs['aria-label'],'Explore in 3D')
  assert.equal(button.lastChild.textContent,'Explore')
  assert.match(button.title,/^Explore in 3D: /)
})

test('the cost layer splits into spread and fee plus slippage that add up to the costs at every exit',async()=>{
  const {runAt,costSplit}=await import('../app/signals-shape.js')
  const points=chartData(ctx,r).points
  const m=signalModel(points)
  // The totals the legend prints come from the verified rows and add up to the summary's cost.
  const split=costSplit(r.rows)
  assert.ok(split.spread>0&&split.charges>0)
  assert.ok(Math.abs(split.spread+split.charges-r.summary.cost)<1e-9)
  // The running reading a held finger shows: before costs less both strata is after costs, at every exit.
  for(let i=0;i<=m.n;i++){
    const at=runAt(m,i)
    assert.ok(Math.abs(at.gross-at.spread-at.charges-at.net)<1e-9,'exit '+i)
    assert.ok(at.spread>=-1e-12&&at.charges>=-1e-12)
  }
  const last=runAt(m,m.n)
  assert.ok(Math.abs(last.net-r.summary.net)<1e-9&&Math.abs(last.gross-r.summary.gross)<1e-9)
  assert.ok(Math.abs(last.spread-split.spread)<1e-9&&Math.abs(last.charges-split.charges)<1e-9)
  // Out of range clamps to the run; the origin is all zero.
  assert.deepEqual(runAt(m,-3),runAt(m,0))
  assert.equal(runAt(m,0).net,0)
  assert.equal(runAt(m,m.n+5).i,m.n)
})

// Evidence: a landscape phone holding exit 43 read '+27.03R 126 trades', a running figure under the whole history's count.
test('a held exit reads its own scope: the trades it covers and, on the drawdown chart, the worst losing streak so far',async()=>{
  const {heldReading}=await import('../app/signals-shape.js')
  const m=signalModel(chartData(ctx,r).points)
  const held=heldReading(m,43,multiple,'126 trades')
  assert.equal(held.figure,multiple(m.net[43]))
  assert.equal(held.scope,'43 of 126 trades')
  assert.equal(heldReading(m,43,multiple,'With 2× spread & slippage, 126 trades').scope,'With 2× spread & slippage, 43 of 126 trades')
  // The last exit is the whole history: the same words the headline has at rest.
  assert.equal(heldReading(m,m.n,multiple,'126 trades').scope,'126 trades')
  // The streak is lib/research.js summary().longest over the first i exits.
  const dd=signalModel(chartData({...ctx,chart:'drawdown'},r).points,true)
  const rows=r.rows.filter(row=>Number.isFinite(row.net)).sort((a,b)=>a.at-b.at)
  for(const i of [1,43,90,dd.n]){
    let run=0,most=0
    for(const row of rows.slice(0,i)){run=row.net<0?run+1:0;most=Math.max(most,run)}
    assert.equal(heldReading(dd,i,multiple,'126 trades').streak,String(most),'exit '+i)
  }
  assert.equal(heldReading(dd,dd.n,multiple,'').streak,String(r.summary.longest))
})

// Evidence: at 0 bps spread 99 of 126 held exits read 'Spread -0.00R' (a 3.55e-15 residue) beside the legend's 'Spread 0.00R'.
test('a held term that rounds to zero carries no sign, as the legend at rest prints it',async()=>{
  const {heldReading}=await import('../app/signals-shape.js')
  const {defaults}=await import('../lib/proof.js')
  const free=analyze('signals',data,{costs:{...defaults,spread:0}})
  const m=signalModel(chartData(ctx,free).points)
  for(let i=1;i<=m.n;i++){
    const held=heldReading(m,i,multiple,'126 trades')
    for(const key of ['figure','gross','spread','charges'])assert.doesNotMatch(held[key],/^[-+]0\.00R$/,'exit '+i+' '+key)
    assert.equal(held.spread,'0.00R','exit '+i)
  }
})

// Evidence: at 20 bps the legend read '+55.98R, -100.80R, -6.55R' beside '-51.38R' (they add to -51.37R).
test('before costs less both strata is the headline after costs as printed, at rest and at every held exit',async()=>{
  const {heldReading}=await import('../app/signals-shape.js')
  const {resultPanel}=await import('../app/proof-view.js')
  const {defaults}=await import('../lib/proof.js')
  const cents=text=>Math.round(Number(text.replace(/[R,]/g,''))*100)
  const sums=(where,figure,gross,spread,charges)=>assert.equal(cents(gross)+cents(spread)+cents(charges),cents(figure),where+': '+[gross,spread,charges].join(', ')+' beside '+figure)
  for(const spread of [0,1.2,3.7,5,9.9,12,15.5,20]){
    const costs={...defaults,spread},run=analyze('signals',data,{costs})
    const html=resultPanel({...ctx,controls:{costs,rule:'import',fraction:.3,riskPct:1},page:0,filter:'all',query:''},run)
    const figure=html.match(/<div class="sp-figure"><strong>([^<]*)<\/strong>/)[1]
    const term=name=>html.match(new RegExp('<span class="sp-'+name+'">[^<]*<b>([^<]*)</b>'))[1]
    sums('rest at '+spread+' bps',figure,term('gross'),term('spread'),term('fee'))
    const m=signalModel(chartData(ctx,run).points)
    for(let i=1;i<=m.n;i++){
      const held=heldReading(m,i,multiple,'')
      sums(spread+' bps, exit '+i,held.figure,held.gross,held.spread,held.charges)
      // Each term stays within a cent of its own value.
      assert.ok(Math.abs(cents(held.spread)/100+m.spreadAt[i])<=.0100001&&Math.abs(cents(held.charges)/100+m.chargesAt[i])<=.0100001,'exit '+i)
    }
  }
})

// Evidence: with the spread slider focused at 1040 px, a resize under 1000 px re-docked the handle and focus fell to the page.
test('moving the cost handle between the stand and the bar keeps a focused control focused',async()=>{
  const {carry}=await import('../app/signals-stage.js')
  const doc={body:{},activeElement:null}
  const slider={ownerDocument:doc,focus(o){this.options=o;doc.activeElement=slider}}
  const handle={ownerDocument:doc,parentElement:'knob',contains:n=>n===slider}
  const slot={append(node){node.parentElement=slot;doc.activeElement=doc.body}}
  doc.activeElement=slider
  carry(handle,slot)
  assert.equal(handle.parentElement,slot)
  assert.equal(doc.activeElement,slider)
  assert.deepEqual(slider.options,{preventScroll:true})
  // Focus elsewhere is not pulled into the handle, and a handle already in place is not moved.
  const other={ownerDocument:doc},knob={append(node){node.parentElement=knob;doc.activeElement=doc.body}}
  doc.activeElement=other
  carry(handle,knob)
  assert.equal(handle.parentElement,knob)
  assert.equal(doc.activeElement,doc.body)
  let moved=false
  carry(handle,{append(){moved=true}})
  carry(handle,null)
  assert.equal(moved,true)
})

// Evidence: a desktop scrub made about 6.5 new MediaQueryList objects per frame through the exit groups' row check.
test('the exit groups row check reads one query list made once, not a new one per drawn frame',async()=>{
  const {rowList}=await import('../app/signals-stage.js')
  let made=0
  const media=q=>{made++;return {media:q,matches:false}}
  const first=rowList(media)
  for(let k=0;k<8;k++)assert.equal(rowList(media),first)
  assert.equal(made,1)
  assert.match(first.media,/max-width:999px/)
  const {readFileSync}=await import('node:fs')
  const source=readFileSync(new URL('../app/signals-stage.js',import.meta.url),'utf8')
  assert.match(source,/row:phone=>phone\|\|rowList\(\)\.matches/)
})

test('holding the run rewrites every scoped word of the headline, and the whole-history comparison steps aside',async()=>{
  const {followInto}=await import('../app/signals-hold.js')
  const {heldReading}=await import('../app/signals-shape.js')
  const fake=()=>{
    const nodes={},classes=new Set(['sp-result','gain'])
    for(const q of ['.sp-figure strong','.sp-scope','.sp-verdict','.sp-gross b','.sp-spread b','.sp-fee b','.sp-streak b'])nodes[q]={textContent:'rest'}
    return {nodes,classes,querySelector:q=>nodes[q]||null,classList:{toggle:(c,on)=>on?classes.add(c):classes.delete(c)}}
  }
  const m=signalModel(chartData(ctx,r).points),held=heldReading(m,43,multiple,'126 trades'),node=fake()
  followInto(node,held,'Closed · exit 43 of 126')
  assert.equal(node.nodes['.sp-figure strong'].textContent,held.figure)
  assert.equal(node.nodes['.sp-scope'].textContent,'43 of 126 trades')
  assert.equal(node.nodes['.sp-verdict'].textContent,'Closed · exit 43 of 126')
  assert.equal(node.nodes['.sp-gross b'].textContent,held.gross)
  assert.equal(node.nodes['.sp-spread b'].textContent,held.spread)
  assert.equal(node.nodes['.sp-fee b'].textContent,held.charges)
  assert.equal(node.classes.has('gain'),m.net[43]>0)
  const dd=signalModel(chartData({...ctx,chart:'drawdown'},r).points,true),down=fake()
  followInto(down,heldReading(dd,43,multiple,'126 trades'),'')
  assert.equal(down.nodes['.sp-streak b'].textContent,heldReading(dd,43,multiple,'').streak)
  // The comparison (netNote, the Down/Up chip) is whole history: hidden while the board follows a finger.
  const {readFileSync}=await import('node:fs')
  assert.match(readFileSync(new URL('../app/signals-stage.css',import.meta.url),'utf8'),/\.sp-following \.sp-compare \{ visibility:hidden \}/)
})

// Evidence (Round 05 review): while a run was held the exit-group buttons still showed whole-history totals.
test('a held exit scopes each exit group to the exits so far, and they add up to the held figure',async()=>{
  const {kindsAt,heldReading}=await import('../app/signals-shape.js')
  const m=signalModel(chartData(ctx,r).points)
  // At the last exit the groups are the whole history's.
  assert.deepEqual(kindsAt(m,m.n).map(g=>[g.key,g.n]),m.kinds.map(g=>[g.key,g.n]))
  for(const [a,b] of kindsAt(m,m.n).map((g,k)=>[g.net,m.kinds[k].net]))assert.ok(Math.abs(a-b)<1e-9)
  for(const i of [0,1,43,90]){
    const groups=kindsAt(m,i)
    assert.deepEqual(groups.map(g=>g.key),m.kinds.map(g=>g.key),'same buttons, same order at exit '+i)
    assert.equal(groups.reduce((s,g)=>s+g.n,0),i)
    assert.ok(Math.abs(groups.reduce((s,g)=>s+g.net,0)-m.net[i])<1e-9,'exit '+i)
    for(const g of groups){
      let n=0,net=0
      for(let k=0;k<i;k++)if(m.kind[k]===g.key){n++;net+=m.trade[k]}
      assert.equal(g.n,n);assert.ok(Math.abs(g.net-net)<1e-12)
    }
  }
  assert.deepEqual(heldReading(m,43,multiple,'126 trades').kinds,kindsAt(m,43))
})

// A fake board: the headline's scoped words and the exit-group buttons, as signals-view.js and signals-stage.js write them.
function board(m){
  const nodes={},classes=new Set()
  for(const q of ['.sp-figure strong','.sp-scope','.sp-verdict','.sp-gross b','.sp-spread b','.sp-fee b'])nodes[q]={textContent:'rest '+q}
  nodes['.sp-scope'].textContent='126 trades'
  const result={nodes,className:'sp-result gain',classes:new Set(['sp-result','gain']),querySelector:q=>nodes[q]||null,
    classList:{toggle(c,on){on?result.classes.add(c):result.classes.delete(c)}},
    get innerHTML(){return JSON.stringify(Object.fromEntries(Object.entries(nodes).map(([k,v])=>[k,v.textContent])))},
    set innerHTML(html){for(const [k,v] of Object.entries(JSON.parse(html)))nodes[k].textContent=v}}
  const chips=m.kinds.map(g=>{
    const b={textContent:multiple(g.net),dataset:{tone:g.net>0?'gain':'loss'}},attrs={'aria-label':'whole '+g.key}
    return {dataset:{kind:g.key},b,querySelector:q=>q==='b'?b:null,getAttribute:k=>attrs[k],setAttribute:(k,v)=>{attrs[k]=v},attrs}
  })
  return {result,chips,classes,classList:{add:c=>classes.add(c),remove:c=>classes.delete(c),contains:c=>classes.has(c)},
    querySelector:q=>q==='.sp-result'?result:null,querySelectorAll:q=>q==='.sp-kind[data-kind]'?chips:[]}
}

// Evidence (Round 05 review): no test drove a press through to the held headline, and after release the
// headline read the whole history while the flag still read the held exit.
test('a press on the run, a slide and a release read the held exit into the headline and the groups, then the whole history comes back with the flag veiled',async()=>{
  const {holding}=await import('../app/signals-hold.js')
  const {scrubbing}=await import('../app/signals-flat.js')
  const {heldReading,kindsAt}=await import('../app/signals-shape.js')
  const m=signalModel(chartData(ctx,r).points),b=board(m)
  let timer=null,veiled=0,current=m.n
  const hold=holding({board:()=>b,model:()=>m,what:i=>'exit '+i,format:multiple,phone:()=>true,
    later:(fn,ms)=>{timer={fn,ms};return 1},cancel:()=>{timer=null},released:()=>{veiled++}})
  // Wired the way signals-stage.js wires its handlers to the scrub.
  const scrub=scrubbing({current:()=>current,select(i){current=i;hold.move(i)},quiet:on=>hold.quiet(on,current),read:()=>null},()=>m.n,()=>{},()=>null)
  const rest=JSON.parse(b.result.innerHTML),chipsAtRest=b.chips.map(c=>c.b.textContent)
  const at=p=>exitAt(p,m.n)
  scrub.start(.34)
  const first=heldReading(m,at(.34),multiple,'126 trades')
  assert.ok(b.classes.has('sp-following'))
  assert.equal(b.result.nodes['.sp-figure strong'].textContent,first.figure)
  assert.equal(b.result.nodes['.sp-scope'].textContent,at(.34)+' of 126 trades')
  assert.deepEqual(b.chips.map(c=>c.b.textContent),kindsAt(m,at(.34)).map(g=>multiple(g.net)))
  assert.match(b.chips[0].attrs['aria-label'],new RegExp('to exit '+at(.34)))
  scrub.move(.7)
  assert.equal(b.result.nodes['.sp-figure strong'].textContent,heldReading(m,at(.7),multiple,'').figure)
  assert.deepEqual(b.chips.map(c=>c.b.textContent),kindsAt(m,at(.7)).map(g=>multiple(g.net)))
  scrub.end(.7)
  // Still held for a moment after the finger lifts, then everything is whole history again.
  assert.equal(b.result.nodes['.sp-figure strong'].textContent,heldReading(m,at(.7),multiple,'').figure)
  assert.ok(timer&&timer.ms>=1000)
  timer.fn()
  assert.deepEqual(JSON.parse(b.result.innerHTML),rest)
  assert.deepEqual(b.chips.map(c=>c.b.textContent),chipsAtRest)
  assert.equal(b.chips[0].attrs['aria-label'],'whole '+m.kinds[0].key)
  assert.ok(!b.classes.has('sp-following'))
  assert.equal(veiled,1,'the flag and hairline are veiled with the headline back on the whole history')
  // A second press before the pause ends keeps holding: no restore in between.
  scrub.start(.2);scrub.end(.2);scrub.start(.5)
  assert.equal(timer,null)
  assert.equal(b.result.nodes['.sp-figure strong'].textContent,heldReading(m,at(.5),multiple,'').figure)
  // A wide screen does not follow: the reading stands on the hairline.
  const wide=board(m),still=holding({board:()=>wide,model:()=>m,what:()=>'',format:multiple,phone:()=>false,later:()=>1,cancel:()=>{},released:()=>{}})
  still.quiet(true,43);still.move(44)
  assert.equal(wide.result.nodes['.sp-figure strong'].textContent,'rest .sp-figure strong')
})

// Evidence (Round 05 repair): on a phone, hold, lift, tap the flag within 2 s: the exit's dialog opened, the
// pause ran out behind it and veiled the flag, so on close focus could not return to it (probe: the flag read
// visibility hidden behind the dialog and focus landed on the stage).
test('a pause that ends behind the exit dialog opened from the flag brings the headline back but leaves the flag standing',async()=>{
  const {holding}=await import('../app/signals-hold.js')
  const m=signalModel(chartData(ctx,r).points),b=board(m)
  let dialog=null,timer=null,veiled=0
  b.ownerDocument={querySelector:q=>q==='dialog[open]'?dialog:null}
  const hold=holding({board:()=>b,model:()=>m,what:i=>'exit '+i,format:multiple,phone:()=>true,
    later:(fn,ms)=>{timer={fn,ms};return 1},cancel:()=>{timer=null},released:()=>{veiled++}})
  const rest=JSON.parse(b.result.innerHTML)
  hold.quiet(true,40);hold.quiet(false,40)
  dialog={open:true}
  timer.fn()
  assert.deepEqual(JSON.parse(b.result.innerHTML),rest,'the headline reads the whole history again')
  assert.equal(veiled,0,'the flag the dialog returns focus to is not veiled')
  // Without a dialog the pause veils the flag as before.
  dialog=null
  hold.quiet(true,40);hold.quiet(false,40);timer.fn()
  assert.equal(veiled,1)
})
