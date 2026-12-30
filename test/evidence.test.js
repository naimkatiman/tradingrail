import { test } from 'node:test'
import assert from 'node:assert/strict'
import { verifySignals } from '../lib/proof.js'
import { study } from '../lib/research.js'
import { copyRisk } from '../lib/portfolio.js'

const bar=(t,o=100,l=o,h=o)=>({t:t*60000,o,c:o,h,l})
const stop={symbol:'AU',id:'1',dir:1,kind:'stop',entry:101,stop:99,target:103,t:30000}
const opts={spread:0,fee:0,slip:0,minutes:5}
const verify=(s,bars)=>verifySignals([s],{symbol:'AU',step:60000,bars},opts)[0]

test('pre-eligibility candle touching only invalidation cannot become a later winning stop entry',()=>{
  const r=verify(stop,[bar(0,100,98),bar(1,101,101,104)])
  assert.equal(r.state,'overlap')
  assert.equal(r.net,null)
})
test('pre-eligibility candle touching only target can void a pending limit order',()=>{
  const r=verify({...stop,kind:'limit'},[bar(0,102,102,104),bar(1,101,101,104)])
  assert.equal(r.state,'overlap')
})

test('a later unrelated symbol cannot move the training boundary of this market',()=>{
  const signals=Array.from({length:20},(_,i)=>({...stop,id:String(i),t:i*60000}))
  const extras=signals.map(s=>({...s,id:'u'+s.id,symbol:'XX',t:s.t+1800000}))
  const market={symbol:'AU',step:60000,bars:Array.from({length:100},(_,i)=>bar(i,101,101,104))}
  const reference=study(signals,market,opts)
  const mixed=study([...signals,...extras],market,opts)
  assert.equal(mixed.split.cutoff,reference.split.cutoff)
  assert.equal(mixed.summary.reasons.different,20)
})
test('an exhausted account is not plotted flat through recapitalisation',()=>{
  const risk=copyRisk([{t:0,balance:100,equity:100,flow:0},{t:1,balance:50,equity:0,flow:0},{t:2,balance:150,equity:100,flow:100}])
  assert.equal(risk.series[1].equity,-1)
  assert.equal(risk.series[2].equity,null)
  assert.equal(risk.series[2].dd,null)
})
