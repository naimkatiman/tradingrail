import test from 'node:test'
import assert from 'node:assert/strict'
import { example } from '../lib/examples.js'
import { begin,advance } from '../lib/practice.js'
import { analyze } from '../lib/workspace.js'
import { defaults,settings,verifySignals,result,halfSpread } from '../lib/proof.js'
import { deskModel,opening,outcomes,depthAxis,depthAt } from '../app/replay-model.js'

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
    // The depth scale holds every row and names stop, zero and target.
    const axis=depthAxis(reward,rows)
    for(const row of rows)if(Number.isFinite(row?.net))assert.ok(row.net>=axis.lo&&row.net<=axis.hi,row.net+' in '+axis.lo+'..'+axis.hi)
    assert.deepEqual(axis.ticks.map(t=>t.r),[-1,0,reward])
    // A row's depth is linear in R: zero at the zero tick, each tick at its own place.
    const D=5
    assert.ok(Math.abs(depthAt(axis,axis.lo,D))<1e-9&&Math.abs(depthAt(axis,axis.hi,D)-D)<1e-9)
    for(const row of rows)if(Number.isFinite(row?.net)){
      const z=depthAt(axis,row.net,D),z0=depthAt(axis,0,D),z1=depthAt(axis,1,D)
      assert.ok(Math.abs((z-z0)/(z1-z0)-row.net)<1e-9)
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
    assert.deepEqual(depthAxis(1.5,outcomes(ctx2,r2,m2)),depthAxis(1.5,outcomes(ctx,r,m)))
  }
})

test('a finished session has no plan and no floor rows',()=>{
  let s=begin(data.market,data.market.bars.length-1)
  s=advance(s,data.market,'next',{...defaults,stopBps:30,reward:1.5})
  const ctx={...base,practice:s},r=analyze('replay',data,ctx.controls,s),m=deskModel(ctx,r)
  assert.equal(m.plan,null)
  assert.ok(outcomes(ctx,r,m).every(row=>row===null))
})
