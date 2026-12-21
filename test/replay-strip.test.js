import test from 'node:test'
import assert from 'node:assert/strict'
import { example } from '../lib/examples.js'
import { begin,advance } from '../lib/practice.js'
import { analyze } from '../lib/workspace.js'
import { defaults,settings,verifySignals,result,halfSpread } from '../lib/proof.js'
import { deskModel,opening,outcomes,resultAxis,stripAt,stripBars,stripTicks,stripNames,floorSummary } from '../app/replay-model.js'
import { multiple } from '../app/ui.js'
import { stripHeight } from '../app/replay-flat.js'

const data=example()
const base={data,view:'replay',controls:{costs:defaults},speed:1,practiceStop:30,practiceReward:1.5,page:0}

// What lib/proof.js scores for the desk's plan placed at the close of the
// i-th candle on the desk, from the candles revealed since: written here
// from the library alone, so the floor is held against it, not against itself.
function libNet(ctx,r,model,i){
  const {market}=ctx.data,p=model.points[i],k=r.cursor-model.points.length+i
  const dir=ctx.practiceSide===-1?-1:1,unit=p.c*ctx.practiceStop/10000,opts=settings({...ctx.controls.costs,delay:0})
  const signal={id:'L',symbol:market.symbol,t:p.t+(market.step||1),entry:p.c,dir,kind:'market',stop:p.c-dir*unit,target:p.c+dir*unit*ctx.practiceReward,edited:false,until:null}
  const [row]=verifySignals([signal],{symbol:market.symbol,step:market.step,bars:market.bars.slice(k,r.cursor)},opts)
  if(row.entry==null)return {net:null,state:row.state}
  if(row.state!=='unfinished')return {net:row.net,state:row.state}
  const last=model.points.at(-1)
  return {net:result(dir,row.entry,last.c,halfSpread(market.bars[k+1],opts),halfSpread(last,opts),unit,opts).net,state:'open'}
}

// Every later candle moved a day on and scaled a hundredfold.
function later(cursor){
  const changed=structuredClone(data)
  for(const row of changed.market.bars.slice(cursor)){row.t+=86400000;for(const key of ['o','h','l','c'])row[key]*=100}
  return changed
}

test('the floor holds, for every revealed close, the result lib/proof.js scores for the plan placed there',()=>{
  const {practice,sample}=opening(data.market,defaults)
  const control={...defaults,stopBps:30,reward:1.5}
  const stepped=advance(advance(practice,data.market,'next',control),data.market,'next',control)
  for(const state of [practice,stepped,begin(data.market)])for(const narrow of [false,true])for(const [stop,reward,side] of [[30,1.5,1],[12,3,1],[45,.8,-1]]){
    const ctx={...base,practice:state,practiceSample:sample,practiceStop:stop,practiceReward:reward,practiceSide:side}
    const r=analyze('replay',data,ctx.controls,state),m=deskModel(ctx,r,narrow)
    const rows=outcomes(ctx,r,m)
    assert.equal(rows.length,m.points.length)
    assert.equal(rows.at(-1),null,'the newest close is the live order, not a row')
    let scored=0
    for(let i=0;i<rows.length-1;i++){
      const lib=libNet(ctx,r,m,i),row=rows[i]
      assert.equal(row.net,lib.net,'candle '+i+' stop '+stop+' reward '+reward)
      assert.equal(row.open,lib.state==='open')
      if(Number.isFinite(row.net))scored++
    }
    assert.ok(scored>=m.points.length/2,'most closes have a scored row')
    // The scale holds every row and names stop, zero and target.
    const axis=resultAxis(reward,rows)
    for(const row of rows)if(Number.isFinite(row?.net))assert.ok(row.net>=axis.lo&&row.net<=axis.hi,row.net+' in '+axis.lo+'..'+axis.hi)
    assert.deepEqual(axis.ticks.map(t=>t.r),[-1,0,reward])
    // A row's place is linear in R, measured down from the strip's top: the
    // highest result at the top, the lowest at the bottom.
    const H=5
    assert.ok(Math.abs(stripAt(axis,axis.hi,H))<1e-9&&Math.abs(stripAt(axis,axis.lo,H)-H)<1e-9)
    for(const row of rows)if(Number.isFinite(row?.net)){
      const y=stripAt(axis,row.net,H),y0=stripAt(axis,0,H),y1=stripAt(axis,1,H)
      assert.ok(Math.abs((y-y0)/(y1-y0)-row.net)<1e-9)
    }
  }
})

test('the floor is drawn from revealed candles only',()=>{
  const {practice,sample}=opening(data.market,defaults)
  for(const narrow of [false,true]){
    const ctx={...base,practice,practiceSample:sample}
    const r=analyze('replay',data,ctx.controls,practice),m=deskModel(ctx,r,narrow)
    const changed=later(r.cursor),ctx2={...ctx,data:changed},r2=analyze('replay',changed,ctx.controls,practice),m2=deskModel(ctx2,r2,narrow)
    assert.deepEqual(outcomes(ctx2,r2,m2),outcomes(ctx,r,m))
    assert.deepEqual(resultAxis(1.5,outcomes(ctx2,r2,m2)),resultAxis(1.5,outcomes(ctx,r,m)))
  }
})

test('the strip under the chart draws each row as a bar from zero to its own result: gains rise, losses hang',()=>{
  const {practice,sample}=opening(data.market,defaults)
  const ctx={...base,practice,practiceSample:sample}
  const r=analyze('replay',data,ctx.controls,practice),m=deskModel(ctx,r,false)
  const rows=outcomes(ctx,r,m),axis=resultAxis(1.5,rows),top=200,height=80
  const bars=stripBars(rows,axis,top,height)
  const scored=rows.filter(row=>Number.isFinite(row?.net))
  assert.equal(bars.length,scored.length,'one bar per scored close, none for the live order')
  const y=v=>top+stripAt(axis,v,height)
  for(const bar of bars){
    const row=rows[bar.i]
    assert.ok(Math.abs(Math.min(bar.a,bar.b)-Math.min(y(0),y(row.net)))<1e-9&&Math.abs(Math.max(bar.a,bar.b)-Math.max(y(0),y(row.net)))<1e-9,'bar '+bar.i)
    assert.equal(bar.tone,row.net<0?'loss':'gain')
    assert.equal(bar.open,Boolean(row.open))
  }
  // Screen y grows downward: a gain ends above the zero line, a loss below it.
  assert.ok(bars.some(bar=>rows[bar.i].net>0)&&bars.some(bar=>rows[bar.i].net<0),'the example has both')
  for(const bar of bars){
    const net=rows[bar.i].net
    if(net>0)assert.ok(Math.max(bar.a,bar.b)<=y(0)+1e-9&&Math.min(bar.a,bar.b)<y(0),'gain '+bar.i+' rises')
    if(net<0)assert.ok(Math.min(bar.a,bar.b)>=y(0)-1e-9&&Math.max(bar.a,bar.b)>y(0),'loss '+bar.i+' hangs')
  }
  const ticks=stripTicks(axis,top,height)
  assert.deepEqual(ticks.map(t=>[t.r,t.y]),axis.ticks.map(t=>[t.r,y(t.r)]))
  assert.ok(ticks[2].y<ticks[1].y&&ticks[1].y<ticks[0].y,'the target is the top tick, the stop the bottom one')
  // Named in words: the stop's -1R and the target; zero is the dark line between.
  assert.deepEqual(stripNames(axis).map(t=>multiple(t.r)),['-1.00R','+1.50R'])
})

test('the floor is summed up in words for a screen reader, from the same rows',()=>{
  const {practice,sample}=opening(data.market,defaults)
  const ctx={...base,practice,practiceSample:sample}
  const r=analyze('replay',data,ctx.controls,practice),m=deskModel(ctx,r,false)
  const rows=outcomes(ctx,r,m),scored=rows.filter(row=>Number.isFinite(row?.net))
  const text=floorSummary(rows,'If bought here')
  const gains=scored.filter(row=>!row.open&&row.net>0).length,losses=scored.filter(row=>!row.open&&row.net<0).length
  assert.match(text,new RegExp('^If bought here, at '+scored.length+' revealed closes: '))
  assert.match(text,new RegExp(gains+' ahead'))
  assert.match(text,new RegExp(losses+' behind'))
  assert.match(text,/after costs/)
  assert.equal(floorSummary(rows.map(()=>null),'If bought here'),'')
})

test('the floor summary splits the revealed closes once: a row still open is counted only as open, never as ahead or behind',()=>{
  const {practice,sample}=opening(data.market,defaults)
  for(const [stop,reward] of [[30,1.5],[12,3]]){
    const ctx={...base,practice,practiceSample:sample,practiceStop:stop,practiceReward:reward}
    const r=analyze('replay',data,ctx.controls,practice),m=deskModel(ctx,r,false)
    const rows=outcomes(ctx,r,m),scored=rows.filter(row=>Number.isFinite(row?.net))
    assert.ok(scored.some(row=>row.open)&&scored.some(row=>!row.open),'the example has open and finished rows')
    const text=floorSummary(rows,'If bought here')
    const n=word=>Number(text.match(new RegExp('(\\d+) '+word))?.[1]??0)
    const total=Number(text.match(/at (\d+) revealed closes/)[1])
    assert.equal(total,scored.length)
    assert.equal(n('ahead')+n('behind')+n('even')+n('still open'),total,text)
    assert.equal(n('still open'),scored.filter(row=>row.open).length)
    assert.equal(n('ahead'),scored.filter(row=>!row.open&&row.net>0).length)
  }
  // Best and worst are finished results only: an open row is marked, not ended.
  const rows=[{i:0,net:2.4,open:true},{i:1,net:1.5,open:false},{i:2,net:-1.1,open:false},{i:3,net:-3,open:true},null]
  assert.equal(floorSummary(rows,'If bought here'),'If bought here, at 4 revealed closes: 1 ahead, 1 behind, 2 still open, after costs. Best +1.50R, worst -1.10R.')
  assert.equal(floorSummary([{i:0,net:.4,open:true}],'If sold here'),'If sold here, at 1 revealed close: 1 still open.')
})

test('the strip takes about an eighth of a short board and never crowds the candles out',()=>{
  // An upright 390 x 844 phone and a 320 x 640 one, a desktop and a phone on its side.
  assert.equal(stripHeight(true,460),52)
  assert.equal(stripHeight(true,300),36)
  assert.equal(stripHeight(true,200),34,'never thinner than its two labels')
  assert.equal(stripHeight(false,640),64)
  assert.equal(stripHeight(false,330),40)
  for(const [small,room] of [[true,300],[true,460],[false,330],[false,640]])assert.ok(stripHeight(small,room)<=room*.12+1)
})

test('a finished session has no plan and no floor rows',()=>{
  let s=begin(data.market,data.market.bars.length-1)
  s=advance(s,data.market,'next',{...defaults,stopBps:30,reward:1.5})
  const ctx={...base,practice:s},r=analyze('replay',data,ctx.controls,s),m=deskModel(ctx,r)
  assert.equal(m.plan,null)
  assert.ok(outcomes(ctx,r,m).every(row=>row===null))
})
