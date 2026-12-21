import test from 'node:test'
import assert from 'node:assert/strict'
import { example } from '../lib/examples.js'
import { begin,advance } from '../lib/practice.js'
import { analyze } from '../lib/workspace.js'
import { defaults } from '../lib/proof.js'
import { deskModel,windows,precision,formatter,levelLines,levelR,trial,opening,SAMPLE } from '../app/replay-model.js'
import { multiple } from '../app/ui.js'
import { stack, clear } from '../app/replay-tags.js'
import { replay } from '../app/desk.js'
import { attemptReview } from '../app/attempt.js'
import { readFileSync } from 'node:fs'

test('a held stop or target reads its reward as a gain, never in the loss treatment',()=>{
  const model={plan:{stop:2643.01,target:2662.89},show:formatter(2),last:{c:2650.96},entry:null}
  for(const kind of ['stop','target']){
    const lines=levelLines(model,kind)
    assert.equal(lines.sign,1,kind)
    assert.match(lines.value,/^Reward \+11\.93 · 1\.5R$/)
    assert.equal(lines.money,'Risk -7.95')
  }
  assert.equal(levelLines(model,'stop').what,'Stop 2,643.01')
})

test('the replay board leaves sideways touches to the scrubber, so a scrub is never a swipe back',()=>{
  // Without pan-y the browser keeps sideways panning and reads a finished
  // sideways scrub as history navigation: the page left #replay.
  const css=readFileSync(new URL('../app/desk.css',import.meta.url),'utf8')
  const rule=css.match(/^\.rp-scene \{[^}]*\}/m)?.[0]||''
  assert.match(rule,/touch-action:pan-y pinch-zoom/)
})

const data=example()
const control={...defaults,stopBps:30,reward:1.5}
const base={data,view:'replay',controls:{costs:defaults},speed:1,practiceStop:30,practiceReward:1.5,page:0}

// Every later candle moved a day on and scaled a hundredfold: anything the
// desk derives from them would change.
function later(cursor){
  const changed=structuredClone(data)
  for(const row of changed.market.bars.slice(cursor)){
    row.t+=86400000
    for(const key of ['o','h','l','c'])row[key]*=100
  }
  return changed
}
const plain=m=>({...m,show:m.show(1234.5)})
function states(){
  let flat=begin(data.market)
  const open=advance(advance(flat,data.market,'buy',control),data.market,'next',control)
  let closed=open
  while(closed.position&&closed.cursor<data.market.bars.length)closed=advance(closed,data.market,'next',control)
  return {flat,open,closed}
}

test('the desk model, its axis range and its markup depend only on revealed candles',()=>{
  const all=states()
  assert.ok(all.open.position,'a position is open')
  assert.ok(!all.closed.position&&all.closed.history.length,'the trade closed')
  for(const [name,state] of Object.entries(all))for(const narrow of [false,true])for(const candles of [undefined,12,55]){
    const ctx={...base,practice:state,candles}
    const r=analyze('replay',data,ctx.controls,state)
    const model=deskModel(ctx,r,narrow)
    const changed=later(r.cursor)
    const ctx2={...ctx,data:changed}
    const trial=analyze('replay',changed,ctx.controls,state)
    const other=deskModel(ctx2,trial,narrow)
    assert.deepEqual(plain(other),plain(model),name+' narrow='+narrow+' candles='+candles)
    assert.equal(replay(ctx2,trial,narrow),replay(ctx,r,narrow),name+' markup')
    // The axis covers the revealed candles and the planned levels, nothing more.
    const top=Math.max(...model.points.map(p=>p.h)),bottom=Math.min(...model.points.map(p=>p.l))
    assert.ok(model.min<=bottom&&model.max>=top)
    assert.ok(model.points.at(-1).t<data.market.bars[r.cursor]?.t||r.cursor===data.market.bars.length)
  }
})

test('the plan tried on an earlier candle is scored from revealed candles only',()=>{
  const {flat}=states()
  const ctx={...base,practice:flat}
  const r=analyze('replay',data,ctx.controls,flat)
  const changed=later(r.cursor),ctx2={...ctx,data:changed}
  const r2=analyze('replay',changed,ctx.controls,flat)
  for(const narrow of [false,true]){
    const m=deskModel(ctx,r,narrow),m2=deskModel(ctx2,r2,narrow)
    assert.equal(trial(ctx,r,m,m.points.length-1),null,'the newest candle is the live plan')
    let scored=0
    for(let i=0;i<m.points.length-1;i++){
      const a=trial(ctx,r,m,i),b=trial(ctx2,r2,m2,i)
      assert.deepEqual(b,a,'candle '+i)
      assert.ok(a.to>=a.from&&a.to<m.points.length)
      if(a.entry!=null){
        // The order fills at the next candle's open, as a practice order does.
        assert.ok(Math.abs(a.entry-m.points[i+1].o)<m.points[i+1].o*.01)
        assert.ok(Number.isFinite(a.net))
        scored++
      }
    }
    assert.ok(scored>0)
  }
  // Sell plans mirror the levels.
  const short=deskModel({...ctx,practiceSide:-1},r)
  const t=trial({...ctx,practiceSide:-1},r,short,0)
  assert.ok(t.stop>t.plan&&t.target<t.plan)
})

test('the closed trade is drawn between its fill and exit candles and marked fresh on the step that closed it',()=>{
  const {closed}=states()
  const ctx={...base,practice:closed}
  const r=analyze('replay',data,ctx.controls,closed)
  const m=deskModel(ctx,r)
  assert.ok(m.closed)
  assert.equal(m.closed.fresh,true)
  assert.ok(m.closed.to>=m.closed.from)
  assert.equal(m.plan.locked,false)
  const after=advance(closed,data.market,'next',control)
  const m2=deskModel({...ctx,practice:after},analyze('replay',data,ctx.controls,after))
  assert.equal(m2.closed?.fresh??false,false)
})

test('a trade that closed this step leads the headline even when its fill has left the desk',()=>{
  const {closed}=states()
  const ctx={...base,practice:closed,candles:12}
  const r=analyze('replay',data,ctx.controls,closed)
  const row=closed.history.at(-1)
  assert.ok(r.cursor-row.observedCount===0)
  const m=deskModel(ctx,r,true)
  assert.ok(m.points[0].t>row.entryAt,'the fill is off a 12-candle desk')
  assert.equal(m.closed.from,0)
  assert.equal(m.closed.cut,true)
  const html=replay(ctx,r,true)
  assert.match(html,/data-state="closed"/)
  assert.match(html,/Time exit|Target hit|Stop hit|Closed/)
})

test('the plan keeps its true size on the scale: stop and target are inside the axis',()=>{
  for(const state of Object.values(states())){
    const ctx={...base,practice:state}
    const r=analyze('replay',data,ctx.controls,state)
    for(const narrow of [false,true]){
      const m=deskModel(ctx,r,narrow)
      if(!m.plan)continue
      // The levels drawn: the plan, or the trade that closed this step.
      const shown=m.rest?m.closed:m.plan
      assert.ok(m.min<=Math.min(shown.stop,shown.target)&&m.max>=Math.max(shown.stop,shown.target))
    }
  }
})

test('a trade that closed this step is the one trade on the desk: its own levels, no draft beside it',()=>{
  const {closed}=states()
  const ctx={...base,practice:closed}
  const r=analyze('replay',data,ctx.controls,closed)
  for(const narrow of [false,true]){
    const m=deskModel(ctx,r,narrow),row=closed.history.at(-1)
    assert.equal(m.rest,true,'the next order rests while the closed trade is shown')
    const html=replay(ctx,r,narrow)
    // The closed trade's stop and target are named at its own levels.
    assert.match(html,new RegExp('rp-was-target[^>]*>[^]*?'+m.show(row.target).replace(/[.]/g,'\\.')))
    assert.match(html,new RegExp('rp-was-stop[^>]*>[^]*?'+m.show(row.stop).replace(/[.]/g,'\\.')))
    // The draft's handles are not on the board.
    assert.match(html,/class="rp-pin rp-level rp-handle rp-target"[^>]*hidden/)
    assert.match(html,/class="rp-pin rp-level rp-handle rp-stop"[^>]*hidden/)
    // The scale covers the candles and the closed trade, not the hidden draft.
    const wide=deskModel({...ctx,practiceStop:150,practiceReward:5},r,narrow)
    assert.ok(wide.rest&&wide.max<Math.max(wide.plan.target,wide.plan.stop)&&wide.min>Math.min(wide.plan.target,wide.plan.stop),'a far draft does not stretch the scale')
  }
  // Touching the plan in the settings shows it at once on this step.
  const touched={...ctx,practicePlan:closed}
  assert.equal(deskModel(touched,r).rest,false)
  // The next step brings the draft back.
  const after=advance(closed,data.market,'next',control)
  const m2=deskModel({...ctx,practice:after},analyze('replay',data,ctx.controls,after))
  assert.equal(m2.rest,false)
})

// The example with every open a gap of 4 above the close before it, as an
// imported file with gaps has: a fill then lies away from the planned close.
function gapped(){
  const copy=structuredClone(data),bars=copy.market.bars
  for(let i=1;i<bars.length;i++){const b=bars[i],o=bars[i-1].c+4;b.o=o;b.h=Math.max(b.h,o);b.l=Math.min(b.l,o)}
  return copy
}
// A level's R as lib/proof.js scores it: its distance from the fill in units
// of the planned risk (planned entry to stop).
const libR=(dir,planned,stop,fill,level)=>dir*(level-fill)/Math.abs(planned-stop)

test('after a gapped fill the level pills measure R in the headline\'s unit',()=>{
  const gaps=gapped(),ctl={...base,data:gaps}
  let s=begin(gaps.market)
  const ends=new Set()
  for(let k=0;k<40&&ends.size<2;k++){
    s=advance(s,gaps.market,'buy',control)
    while(s.position)s=advance(s,gaps.market,'next',control)
    const row=s.history.at(-1)
    if(!['target','stop'].includes(row.state)||ends.has(row.state))continue
    ends.add(row.state)
    assert.ok(Math.abs(row.entry-row.planned)>3,'the fill gapped away from the planned close')
    const ctx={...ctl,practice:s},r=analyze('replay',gaps,ctx.controls,s)
    for(const narrow of [false,true]){
      const html=replay(ctx,r,narrow)
      const pill=kind=>html.match(new RegExp('rp-was-'+kind+'"[^>]*><i></i><span>[^<]*</span><b>[^<]*</b><em[^>]*>([^<]*)</em>'))[1]
      // A stop the exit open gapped through names where the trade left;
      // every other pill names its own level.
      const past=row.state==='stop'&&row.dir*(row.exit-row.stop)<0
      const at=kind=>kind===row.state&&past?row.exit:row[kind]
      for(const kind of ['target','stop'])assert.equal(pill(kind),multiple(libR(row.dir,row.planned,row.stop,row.entry,at(kind))),row.state+' '+kind)
      // The level that was hit reads within the trade's costs of the headline.
      const hit=libR(row.dir,row.planned,row.stop,row.entry,at(row.state))
      assert.ok(Math.abs(hit-row.net)<=row.cost,row.state+': pill '+multiple(hit)+', headline '+multiple(row.net))
    }
  }
  assert.equal(ends.size,2,'a target and a stop trade were played')
  // The open position's handles and a tried plan use the same unit.
  const open=advance(advance(begin(gaps.market),gaps.market,'buy',control),gaps.market,'next',control)
  const r=analyze('replay',gaps,ctl.controls,open),m=deskModel({...ctl,practice:open},r)
  const signal=open.position.signal
  assert.ok(Math.abs(m.entry-signal.entry)>3)
  for(const kind of ['stop','target'])assert.equal(levelR({...m.plan,entry:m.entry},m.plan[kind]),libR(signal.dir,signal.entry,signal.stop,m.entry,signal[kind]),'open '+kind)
  const flat=begin(gaps.market),rf=analyze('replay',gaps,ctl.controls,flat),mf=deskModel({...ctl,practice:flat},rf)
  let tried=0
  for(let i=0;i<mf.points.length-1;i++){
    const t=trial({...ctl,practice:flat},rf,mf,i)
    if(t.entry==null)continue
    for(const kind of ['stop','target'])assert.equal(levelR({...t,planned:t.plan},t[kind]),libR(t.dir,t.plan,t.stop,t.entry,t[kind]),'trial '+i+' '+kind)
    tried++
  }
  assert.ok(tried>0)
})

test('a stop that gaps through at the exit open names where the trade left, with that R, not the level\'s own -1R',()=>{
  // Every open 6 under the close before it: a buy's stop is gapped through.
  const copy=structuredClone(data),bars=copy.market.bars
  for(let i=1;i<bars.length;i++){const b=bars[i],o=bars[i-1].c-6;b.o=o;b.h=Math.max(b.h,o);b.l=Math.min(b.l,o)}
  const ctl={...base,data:copy}
  let s=begin(copy.market),row=null
  for(let k=0;k<60&&!row;k++){
    s=advance(s,copy.market,'buy',control)
    while(s.position)s=advance(s,copy.market,'next',control)
    const last=s.history.at(-1)
    if(last.state==='stop'&&last.exit<last.stop-1)row=last
  }
  assert.ok(row,'a buy stopped out through a gap')
  const ctx={...ctl,practice:s},r=analyze('replay',copy,ctx.controls,s)
  for(const narrow of [false,true]){
    const html=replay(ctx,r,narrow)
    const pill=html.match(/rp-was-stop"[^>]*><i><\/i><span>([^<]*)<\/span><b>([^<]*)<\/b><em[^>]*>([^<]*)<\/em>/)
    assert.ok(pill,'the stop tag is drawn')
    const m=deskModel(ctx,r,narrow)
    assert.equal(pill[1],'Stop gapped')
    assert.equal(pill[2],m.show(row.exit),'the price the trade left at')
    assert.equal(pill[3],multiple(libR(row.dir,row.planned,row.stop,row.entry,row.exit)))
    // Its R is within the trade's costs of the headline, as a level that was hit cleanly is.
    assert.ok(Math.abs(libR(row.dir,row.planned,row.stop,row.entry,row.exit)-row.net)<=row.cost)
    assert.equal(m.closed.out,row.exit,'the tag stands at the exit, where its words put it')
    // The headline's side tag uses the same words as the pill.
    assert.match(html,/<span class="rp-side-tag">Stop gapped<\/span>/)
    assert.doesNotMatch(html,/Stop hit/)
  }
})

test('the first screen names the sample once, says what to do, and shows the sample\'s own levels',()=>{
  const {practice:state,sample:row}=opening(data.market,defaults)
  for(const narrow of [false,true]){
    const ctx={...base,practice:state,practiceSample:row}
    const r=analyze('replay',data,ctx.controls,state)
    const m=deskModel(ctx,r,narrow),html=replay(ctx,r,narrow)
    assert.equal(m.rest,true)
    assert.match(html,/Your turn: Buy or Sell\./)
    assert.match(html,/rp-was-target[^>]*>[^]*?Target hit/,'the sample hit its target')
    for(const kind of ['target','stop'])assert.match(html,new RegExp('class="rp-pin rp-level rp-handle rp-'+kind+'"[^>]*hidden><i>'),'the draft '+kind+' handle is off the board')
  }
})

test('the first screen leads with the sample result after costs and says how to try entries in the headline, until a candle is tried',()=>{
  const {practice:state,sample:row}=opening(data.market,defaults)
  for(const narrow of [false,true]){
    const ctx={...base,practice:state,practiceSample:row}
    const r=analyze('replay',data,ctx.controls,state)
    const html=replay(ctx,r,narrow)
    const head=html.match(/<div class="rp-result" data-rp="result">[^]*?<\/div>/)[0]
    // The result leads, named as a sample, with its cost basis where the
    // width allows (a phone keeps its first screen inside 50 words).
    assert.match(head,new RegExp('<strong class="tone" data-tone="gain">'+multiple(row.net).replace(/[+.]/g,'\\$&')+'</strong><span class="rp-side-tag">Sample buy</span>'))
    assert.match(head,/<p class="rp-line"><span class="rp-wide">After costs\. <\/span>Your turn: Buy or Sell\.<\/p>/)
    // The hint, both for a pointer and for a finger, lives in the headline.
    assert.match(head,/<p class="rp-hint"><span class="rp-point">Point at a candle to try an entry<\/span><span class="rp-press">Hold a candle to try an entry<\/span><\/p>/)
    const labels=html.match(/<div class="rp-labels"[^]*?<\/div>/)[0]
    assert.doesNotMatch(labels,/rp-hint/,'nothing of the hint is placed over the board')
    // Once a candle has been tried the hint is gone, on every later render.
    assert.doesNotMatch(replay({...ctx,replayTried:true},r,narrow),/rp-hint/)
  }
  // The visitor's own trade leads without the hint.
  const control={...defaults,stopBps:30,reward:1.5}
  let s=advance(state,data.market,'buy',control)
  for(let k=0;k<40&&!s.history.length;k++)s=advance(s,data.market,'next',control)
  assert.ok(s.history.length,'the trade closed')
  const ctx={...base,practice:s,practiceSample:row},r=analyze('replay',data,ctx.controls,s)
  assert.doesNotMatch(replay(ctx,r,false),/rp-hint/)
})

test('the desk carries the strip\'s scale and name as labels, and the inspected reading in the headline\'s place',()=>{
  const {practice:state,sample:row}=opening(data.market,defaults)
  const ctx={...base,practice:state,practiceSample:row}
  const r=analyze('replay',data,ctx.controls,state)
  const html=replay(ctx,r,false)
  const labels=html.match(/<div class="rp-labels"[^]*?<\/div>/)[0]
  assert.equal(labels.match(/rp-pin rp-rtick"/g)?.length,2,'-1R and the target; zero is the strip\'s dark line')
  assert.match(labels,/rp-pin rp-rtitle"/)
  assert.doesNotMatch(labels,/rp-tag/,'no reading floats over the candles')
  assert.match(html,/<div class="rp-result rp-reading" aria-hidden="true">/)
  // The reading and the headline share one slot: only one shows at a time.
  // The reading is aria-hidden, so the covered headline is only made
  // transparent: a screen reader keeps hearing the desk's own result.
  const css=readFileSync(new URL('../app/desk.css',import.meta.url),'utf8')
  assert.match(css,/^\.rp-stage\[data-reading\] \.rp-result:not\(\.rp-reading\) \{ opacity:0 \}$/m)
  assert.match(css,/^\.rp-stage:not\(\[data-reading\]\) \.rp-reading \{ visibility:hidden \}$/m)
  assert.doesNotMatch(css,/\.rp-result:not\(\.rp-reading\)[^{]*\{[^}]*(visibility:hidden|display:none)/,'the headline never leaves the accessibility tree for the reading')
})

test('the practice review writes every price in the desk format',()=>{
  const {closed}=states()
  const html=attemptReview(closed.history,closed.history.length-1,data.market)
  const prices=[...html.matchAll(/data-price="([^"]+)"|<strong>([-\d,.]+)<\/strong>|<b>([-\d,.]+)<\/b>|<span style="top:[^"]*">([-\d,.]+)<\/span>/g)].map(m=>m[1]||m[2]||m[3]||m[4])
  assert.ok(prices.length>10)
  for(const value of prices)assert.match(value,/^-?\d{1,3}(,\d{3})*\.\d{2}$/,value)
})

test('the candles control names the window the desk draws',()=>{
  // A stored 40 with only 30 revealed is not on offer: the control and the
  // desk both use the nearest larger window.
  const w=windows(30,40)
  assert.ok(w.counts.includes(w.chosen))
  assert.equal(w.chosen,55)
  assert.equal(windows(200,undefined,true).chosen,18)
  assert.equal(windows(200,undefined,false).chosen,40)
  assert.equal(windows(200,undefined,'short').chosen,24)
  assert.equal(windows(200,12).chosen,12)
  for(const cursor of [2,13,19,25,41,56,300])for(const candles of [undefined,12,18,24,40,55]){
    const {counts,chosen}=windows(cursor,candles)
    assert.ok(counts.includes(chosen),cursor+' '+candles)
  }
})

test('axis ticks drop the zero decimals every tick shares, prices keep theirs',()=>{
  for(const state of Object.values(states())){
    const ctx={...base,practice:state}
    const m=deskModel(ctx,analyze('replay',data,ctx.controls,state))
    const labels=m.ticks.map(t=>t.label)
    assert.equal(new Set(labels).size,labels.length,labels.join(' '))
    for(const [k,tick] of m.ticks.entries())assert.equal(Number(labels[k].replace(/,/g,'')),tick.v)
    if(m.ticks.every(t=>Number.isInteger(t.v)))for(const label of labels)assert.match(label,/^\d{1,3}(,\d{3})*$/,label)
    assert.match(m.show(m.last.c),/\.\d{2}$/)
  }
})

test('prices use at least two decimals and one format everywhere',()=>{
  assert.equal(precision([{o:2650.5,h:2651,l:2649.25,c:2650}]),2)
  assert.equal(precision([{o:1.08125,h:1.1,l:1,c:1}]),5)
  const show=formatter(2)
  assert.equal(show(2651.5),'2,651.50')
  assert.equal(show(NaN),'–')
})

test('trade tags stack without touching, keep their key tags and stay in the band',()=>{
  const items=[{y:100,h:30,keep:true},{y:105,h:20},{y:110,h:30,keep:true},{y:300,h:20},{y:10,h:20,keep:true}]
  const tops=stack(items,0,320,6,18)
  for(const k of [0,2,4])assert.notEqual(tops[k],null)
  const boxes=tops.map((t,k)=>t==null?null:[t,t+items[k].h]).filter(Boolean).sort((a,b)=>a[0]-b[0])
  for(let k=1;k<boxes.length;k++)assert.ok(boxes[k][0]>=boxes[k-1][1]+6-1e-9)
  for(const [a,b] of boxes)assert.ok(a>=0&&b<=320)
  // A tag that shares its level with a kept one would have to leave it by
  // more than the slack: it is dropped, the kept one stays on its level.
  const crowd=stack([{y:100,h:30,keep:true},{y:100,h:40}],0,320,6,18)
  assert.equal(crowd[1],null)
  assert.equal(crowd[0],85)
  // A loose tag close below a kept one gives way: the kept tag stays nearer
  // its level than the loose one does.
  const near=stack([{y:100,h:30,keep:true},{y:110,h:30}],0,320,6,30)
  assert.ok(Math.abs(near[0]+15-100)<Math.abs(near[1]+15-110))
  assert.ok(near[1]>=near[0]+36-1e-9)
})

test('a candle or exit tag never covers a candle and stays left of now',()=>{
  // Ten candles 20px apart; candle 5 rises to y 40, the rest span 100-200.
  const highs=[100,100,100,100,100,40,100,100,100,100],lows=[200,200,200,200,200,60,200,200,200,200]
  const g={left:0,now:220,top:40,bottom:300,n:10,x:i=>10+i*20,high:i=>highs[i],low:i=>lows[i]}
  const covers=([x,y],w,h)=>{
    for(let i=0;i<g.n;i++){
      const cx=g.x(i)
      if(cx+10<x||cx-10>x+w)continue
      if(y<lows[i]&&y+h>highs[i])return true
    }
    return false
  }
  for(const side of ['above','below'])for(let i=0;i<g.n;i++){
    const spot=clear(g,g.x(i),80,24,side)
    if(!spot)continue
    assert.equal(covers(spot,80,24),false,side+' '+i)
    assert.ok(spot[0]+80<=g.now-6)
  }
  // Over the tall candle there is no room above: the tag goes below.
  const spot=clear(g,g.x(5),80,24,'above')
  assert.ok(spot[1]>=200)
  // No room either side: hidden, never laid over the candles.
  assert.equal(clear({...g,top:90,bottom:210},g.x(2),80,24,'above'),null)
})

test('the example opens on a finished sample trade the engine played, drawn from revealed candles only',()=>{
  const {practice:state,sample:row}=opening(data.market,defaults)
  assert.equal(state.history.length,0,'the sample is not your practice')
  assert.equal(state.position,null)
  assert.equal(row.sample,true)
  assert.equal(row.dir,1)
  assert.ok(['target','stop','time'].includes(row.state),row.state)
  // The session stands on the step that closed it, so its result leads.
  assert.equal(row.observedCount,state.cursor)
  // The same plan from the same candle, played by hand, gives the same row.
  let hand=advance(begin(data.market,begin(data.market).cursor-SAMPLE),data.market,'buy',control)
  while(hand.position)hand=advance(hand,data.market,'next',control)
  assert.deepEqual({...row,sample:undefined},{...hand.history.at(-1),sample:undefined})
  for(const narrow of [false,true]){
    const ctx={...base,practice:state,practiceSample:row}
    const r=analyze('replay',data,ctx.controls,state)
    const html=replay(ctx,r,narrow)
    assert.match(html,/Sample buy<\/span>/)
    assert.match(html,/id="desk-history"[^>]*hidden>/,'one trade already in the headline is not repeated in the corner')
    assert.ok(deskModel(ctx,r,narrow).closed?.fresh,'the closed sample is drawn')
    const changed=later(r.cursor),ctx2={...ctx,data:changed}
    const other=analyze('replay',changed,ctx.controls,state)
    assert.equal(replay(ctx2,other,narrow),html,'nothing on the first screen comes from later candles')
  }
  // A market too short to play the sample starts plainly.
  assert.equal(opening({...data.market,bars:data.market.bars.slice(0,9)},defaults).sample,null)
})
