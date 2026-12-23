import test from 'node:test'
import assert from 'node:assert/strict'
import { example } from '../lib/examples.js'
import { analyze } from '../lib/workspace.js'
import { chartData } from '../app/charts.js'
import { signalModel, exitKinds, reach, exitAt, placeOf, crossings, verdict, laneRows, dateTicks } from '../app/signals-shape.js'
import { exitWords } from '../app/signals-stage.js'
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

test('the ridge splits where it crosses zero, so a gain and a loss never share a face',()=>{
  const pieces=crossings([0,2,-2],i=>i*10)
  assert.deepEqual(pieces,[[0,0,10,2],[10,2,15,0],[15,0,20,-2]])
})

test('an exit reading carries that trade, its cost and where the run stands',()=>{
  const points=chartData(ctx,r).points,m=signalModel(points)
  for(const i of [1,60,m.n]){
    const w=exitWords(points,m,i),o=points[i].order
    assert.equal(w.id,points[i].id)
    assert.equal(w.net,o.net)
    // The trade's own cost is money paid, so it reads as a loss.
    assert.equal(w.cost,-o.cost)
    assert.equal(w.run.figure,multiple(points[i].net))
    assert.ok(w.said.startsWith('Exit '+i+' of '+m.n+', '),w.said)
    assert.ok(w.said.endsWith(multiple(o.net)+', running after costs '+multiple(points[i].net)),w.said)
  }
  // The drawdown chart speaks the losing streak, and no running total.
  const falls=chartData({...ctx,chart:'drawdown'},r).points,dd=signalModel(falls,true),word=exitWords(falls,dd,43)
  assert.match(word.said,/worst losing streak so far \d+$/)
  assert.doesNotMatch(word.said,/running after costs/)
  // A row without a cost states none, and nothing selected reads nothing.
  const bare=points.map((p,i)=>i===3?{...p,order:{...p.order,cost:undefined}}:p)
  assert.ok(Number.isNaN(exitWords(bare,m,3).cost))
  assert.equal(exitWords(points,m,0),null)
  assert.equal(exitWords(points,m,m.n+1),null)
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

test('a held exit reads its own running totals, and the headline stays the whole history',async()=>{
  const {heldReading}=await import('../app/signals-shape.js')
  const points=chartData(ctx,r).points,m=signalModel(points),held=heldReading(m,43,multiple,'126 trades'),word=exitWords(points,m,43)
  assert.equal(held.scope,'43 of 126 trades')
  for(const key of ['figure','gross','spread','charges'])assert.equal(word.run[key],held[key],key)
  // The view writes the exit into its own two lines, so no whole-history word is ever rewritten.
  const {readFileSync}=await import('node:fs')
  const source=readFileSync(new URL('../app/signals-stage.js',import.meta.url),'utf8')
  assert.doesNotMatch(source,/sp-figure|sp-scope|sp-verdict|sp-compare/)
})

