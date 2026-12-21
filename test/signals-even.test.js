import test from 'node:test'
import assert from 'node:assert/strict'
import { example } from '../lib/examples.js'
import { defaults, verifySignals } from '../lib/proof.js'
import { summary } from '../lib/research.js'
import { analyze } from '../lib/workspace.js'
import { breakEven, evenWords } from '../app/signals-even.js'

const data=example()

test('the break-even is the band between the last profitable spread and the first losing one',()=>{
  const even=breakEven(data.market,data.signals,defaults)
  assert.equal(even.axis,'spread')
  assert.match(even.band,/^\d+–\d+ bps$/)
  const [a,b]=even.band.split(/[–\s]/).map(Number)
  assert.equal(b,a+1)
  // The same replay lib/ runs: profitable at the lower end, not at the upper.
  const at=spread=>summary(verifySignals(data.signals,data.market,{...defaults,spread})).net
  assert.ok(at(a)>0&&at(b)<=0)
  assert.equal(evenWords(even),'Breaks even at '+even.band)
  assert.equal(evenWords(even,true),'Breaks even at '+even.band+' spread')
})

test('the break-even does not move with the spread itself, only with the other costs',()=>{
  const one=breakEven(data.market,data.signals,{...defaults,spread:3})
  assert.equal(breakEven(data.market,data.signals,{...defaults,spread:9}),one)
  const dearer=breakEven(data.market,data.signals,{...defaults,fee:5})
  assert.notEqual(dearer,one)
  const [low]=dearer.band?dearer.band.split('–').map(Number):[0]
  const [base]=one.band.split('–').map(Number)
  assert.ok(low<base)
})

test('no exits or no market says nothing rather than a guess',()=>{
  assert.equal(evenWords(breakEven(data.market,[],defaults)),'')
  assert.equal(evenWords(null),'')
  assert.equal(evenWords({axis:'spread',band:null,allUp:true,columns:[0,20]}),'Still profitable at 20 bps spread')
  assert.equal(evenWords({axis:'slip',band:null,allDown:true,columns:[0,10]}),'Loses money even at 0 bps slippage')
})

test('the spread track is green while the history still makes money and red past the break-even',async()=>{
  const {evenZone}=await import('../app/signals-even.js')
  const even=breakEven(data.market,data.signals,defaults)
  const zone=evenZone(even,0,20)
  const [a,b]=even.band.split(/[–\s]/).map(Number)
  assert.equal(zone.profit,a/20*100)
  assert.equal(zone.loss,b/20*100)
  assert.ok(zone.profit<zone.loss)
  // Profitable all the way: green to the end. Losing from zero: red from the start. Unknown: no zone.
  assert.deepEqual(evenZone({axis:'spread',allUp:true,columns:[0,20]},0,20),{profit:100,loss:100,notch:null})
  assert.deepEqual(evenZone({axis:'spread',allDown:true,columns:[0,20]},0,20),{profit:0,loss:0,notch:null})
  assert.equal(evenZone(null,0,20),null)
  assert.equal(evenZone({axis:'spread',band:null,columns:[0,20]},0,20),null)
})

// The ridges that stand one behind another in depth: one per sampled spread,
// each the running result after costs that lib/ replays at that spread.
test('every ridge in depth is the running result lib/ computes at its sampled spread',async()=>{
  const {depthRows}=await import('../app/signals-even.js')
  const even=breakEven(data.market,data.signals,defaults)
  const rows=depthRows(even)
  assert.equal(rows.axis,'spread')
  assert.deepEqual(rows.rows.map(r=>r.cost),even.columns)
  for(const row of rows.rows){
    const s=summary(verifySignals(data.signals,data.market,{...defaults,spread:row.cost}))
    // Every drawn point is lib/'s running net at that exit, and the last is its total.
    assert.equal(row.y.length,s.n+1)
    assert.equal(row.y[0],0)
    s.series.forEach((p,k)=>{assert.equal(row.y[k+1],p.net);assert.equal(row.x[k+1],(k+1)/s.n)})
    assert.equal(row.final,s.net)
    // A ridge that ends below zero wears the loss colour; one above it the gain colour.
    assert.equal(row.tone,s.net>0?'gain':s.net<0?'loss':'flat')
  }
  // The colour changes where the words say the history stops making money.
  const [a,b]=even.band.split(/[–\s]/).map(Number)
  assert.equal(rows.rows.find(r=>r.cost===a).tone,'gain')
  assert.equal(rows.rows.find(r=>r.cost===b).tone,'loss')
  // The band the depth axis marks is the band the words state, its ends sampled steps.
  assert.deepEqual(rows.band,[a,b])
  // Evidence (Round 05 repair): rows.words and every row's n were carried and never read by the app.
  assert.deepEqual(Object.keys(rows).sort(),['axis','band','columns','hi','lo','rows'])
  for(const row of rows.rows)assert.deepEqual(Object.keys(row).sort(),['cost','final','tone','x','y'])
  // The scale covers every ridge.
  assert.equal(rows.lo,Math.min(0,...rows.rows.flatMap(r=>Array.from(r.y))))
  assert.equal(rows.hi,Math.max(0,...rows.rows.flatMap(r=>Array.from(r.y))))
})

test('the value scale holds every ridge in depth as well as the chosen one',async()=>{
  const {depthRows}=await import('../app/signals-even.js')
  const {signalModel}=await import('../app/signals-shape.js')
  const {chartData}=await import('../app/charts.js')
  const ctx={data,view:'signals',chart:'result',controls:{costs:defaults,rule:'import',fraction:.3,riskPct:1}}
  const r=analyze('signals',data,ctx.controls)
  const points=chartData(ctx,r).points
  const rows=depthRows(breakEven(data.market,r.inputs,defaults))
  const alone=signalModel(points),both=signalModel(points,false,rows)
  assert.equal(alone.depth,null)
  assert.equal(both.depth,rows)
  assert.ok(both.bottom<=rows.lo&&both.top>=rows.hi)
  assert.ok(both.bottom<alone.bottom)
  // The levels stay round and include zero.
  assert.equal(Math.round(both.bottom/both.step)*both.step,both.bottom)
  // The drawdown chart has no ridges in depth.
  assert.equal(signalModel(points,true,rows).depth,null)
})

// Round 05 review: three of four critics read the first screen's sampled ridges under zero as "this loses
// money" beside a +44.75R headline, and the chosen run shrank into the top third of a scale built for them.
// At rest the stand draws the chosen run alone on its own scale; the ridges in depth and the scale that holds
// them belong to the opened 3D ("All spreads"), where the depth is the question being asked.
test('at rest the stand reads the chosen run on its own scale, and only the opened 3D draws the ridges in depth',async()=>{
  const {depthRows}=await import('../app/signals-even.js')
  const {signalModel,shownDepth}=await import('../app/signals-shape.js')
  const {chartData}=await import('../app/charts.js')
  const ctx={data,view:'signals',chart:'result',controls:{costs:defaults,rule:'import',fraction:.3,riskPct:1}}
  const r=analyze('signals',data,ctx.controls)
  const points=chartData(ctx,r).points
  const rows=depthRows(breakEven(data.market,r.inputs,defaults))
  const alone=signalModel(points),both=signalModel(points,false,rows)
  const rest=shownDepth(both,false),open=shownDepth(both,true)
  assert.equal(rest.depth,null)
  assert.deepEqual([rest.bottom,rest.top,rest.step],[alone.bottom,alone.top,alone.step])
  // The sample never goes under zero, so the resting scale starts at zero.
  assert.equal(rest.bottom,0)
  assert.equal(open.depth,rows)
  assert.deepEqual([open.bottom,open.top,open.step],[both.bottom,both.top,both.step])
  // Without a sweep (or on the drawdown chart) the opened 3D is the resting one.
  assert.deepEqual(shownDepth(alone,true),shownDepth(alone,false))
})

test('a long history thins each ridge without moving its ends, its peak, its trough or a zero crossing',async()=>{
  const {thinRidge}=await import('../app/signals-even.js')
  const n=5000,y=new Float64Array(n+1)
  for(let k=1;k<=n;k++)y[k]=Math.sin(k/97)*40+Math.cos(k/13)*7-k/400
  const {x,y:kept}=thinRidge(y,600)
  assert.ok(kept.length<=1202)
  assert.equal(kept[0],y[0]);assert.equal(kept.at(-1),y[n]);assert.equal(x.at(-1),1)
  assert.equal(Math.max(...kept),Math.max(...y))
  assert.equal(Math.min(...kept),Math.min(...y))
  for(let k=1;k<x.length;k++)assert.ok(x[k]>x[k-1])
  // Every kept point is a real exit at its own place.
  for(let k=0;k<x.length;k++)assert.equal(kept[k],y[Math.round(x[k]*n)])
  // Each sign the full ridge takes between two kept points shows at one of them or between them in the run.
  const sign=v=>Math.sign(v)
  const full=new Set(Array.from(y,sign)),thin=new Set(Array.from(kept,sign))
  for(const s of full)assert.ok(thin.has(s))
  // A short history is drawn point for point.
  const short=thinRidge(Float64Array.from([0,1,-2,3]),600)
  assert.deepEqual(Array.from(short.y),[0,1,-2,3])
  assert.deepEqual(Array.from(short.x),[0,1/3,2/3,1])
})

// Evidence: the notch sat at 11.5 bps beside 'Breaks even at 11–12 bps', and at 20 bps beside 'Still profitable at 20 bps'.
test('the notch on the spread track marks the band the words state, and nothing when no sample breaks even',async()=>{
  const {evenZone}=await import('../app/signals-even.js')
  const {resultPanel}=await import('../app/proof-view.js')
  const even=breakEven(data.market,data.signals,defaults)
  const [a,b]=even.band.split(/[–\s]/).map(Number)
  // The sampled band, end to end: no point between samples is singled out.
  assert.deepEqual(evenZone(even,0,20).notch,[a/20*100,b/20*100])
  // An exact zero at a sampled step: the notch is that step.
  assert.deepEqual(evenZone({axis:'spread',band:'6 bps',profit:5,next:6,columns:[0,20]},0,20).notch,[30,30])
  // Profitable everywhere or nowhere: the colour says so, and no break-even notch is drawn.
  assert.equal(evenZone({axis:'spread',allUp:true,columns:[0,20]},0,20).notch,null)
  assert.equal(evenZone({axis:'spread',allDown:true,columns:[0,20]},0,20).notch,null)
  // The view writes the notch's ends on the track, and only where there is one.
  const ctx={data,view:'signals',controls:{costs:defaults,rule:'import',fraction:.3,riskPct:1},page:0,filter:'all',query:'',chart:'result'}
  const html=resultPanel(ctx,analyze('signals',data,ctx.controls))
  assert.match(html,new RegExp('class="slider sp-dial zoned notched"'))
  assert.match(html,new RegExp('--from:'+a/20*100+'%;--to:'+b/20*100+'%'))
  const {readFileSync}=await import('node:fs')
  const css=readFileSync(new URL('../app/signals-stage.css',import.meta.url),'utf8')
  assert.doesNotMatch(css,/\(var\(--profit\) \+ var\(--loss\)\) \/ 2/)
})
