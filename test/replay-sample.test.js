import test from 'node:test'
import assert from 'node:assert/strict'
import { example } from '../lib/examples.js'
import { begin,advance } from '../lib/practice.js'
import { analyze } from '../lib/workspace.js'
import { report } from '../lib/reports.js'
import { defaults } from '../lib/proof.js'
import { startDesk,deskModel } from '../app/replay-model.js'
import { replay } from '../app/desk.js'
import { cardInfo } from '../app/card-data.js'
import { multiple } from '../app/ui.js'
import { attemptReview } from '../app/attempt.js'

// The desk a dataset opens on, as app/main.js replace() builds it.
const start=d=>startDesk(d,defaults)
const control={...defaults,stopBps:30,reward:1.5}
const view=(data,practice,sample)=>{
  const ctx={data,view:'replay',controls:{costs:defaults},practice,practiceSample:sample,speed:1,practiceStop:30,practiceReward:1.5,page:0}
  const r=analyze('replay',data,ctx.controls,practice)
  return {ctx,r,html:replay(ctx,r)}
}
// One user trade: Buy, then step until it closes.
function trade(state,market){
  let s=advance(state,market,'buy',control)
  while(s.position)s=advance(s,market,'next',control)
  return s
}
// What the exported report says, compared with the same desk never shown a sample.
const exported=(data,practice)=>report('replay',data,{costs:defaults},practice)

for(const key of ['XAUUSD','BTCUSDT'])test(key+': the sample trade is shown as a sample and counted as nobody\'s practice',async()=>{
  const data=example(key),{practice,sample}=start(data)
  assert.ok(sample,'the example opens on a sample')
  assert.equal(sample.sample,true)
  // Untouched: zero attempts everywhere.
  assert.equal(practice.history.length,0,'the dock counts the practice history: 0 attempts')
  const {ctx,r,html}=view(data,practice,sample)
  assert.equal(r.summary.total,0)
  assert.equal(r.summary.n,0)
  const net=cardInfo('replay',true,r,false),count=cardInfo('replay',true,r,true)
  assert.equal(net.value,'–')
  assert.equal(count.value,'0')
  assert.match(net.foot,/^0 of 0 attempts scored/)
  assert.doesNotMatch(JSON.stringify([net,count]),new RegExp(multiple(sample.net).replace(/[+.]/g,'\\$&')))
  const plain=begin(data.market,practice.cursor),saved=await exported(data,practice),clean=await exported(data,plain)
  assert.equal(saved.inputSHA256,clean.inputSHA256,'report inputs hold no sample row')
  assert.deepEqual(saved.results,clean.results)
  assert.equal(saved.results.total,0)
  // The sample still shows: on the board, in the headline, nowhere as a total.
  assert.match(html,/Sample (buy|sell)<\/span>/)
  assert.ok(deskModel(ctx,r).closed?.fresh,'the board draws the sample')
  assert.match(html,/id="desk-history"[^>]*hidden>/)
  const stepped=advance(practice,data.market,'next',control),later=view(data,stepped,sample)
  assert.equal(later.r.summary.total,0)
  assert.match(later.html,/id="desk-history"[^>]*hidden>/,'no trades of your own, no history total')
  assert.ok(deskModel(later.ctx,later.r).closed,'the sample stays on the board while its fill is shown')
  // One user trade: exactly one attempt, and every total is that trade.
  const mine=trade(practice,data.market),row=mine.history.at(-1)
  assert.equal(mine.history.length,1)
  const one=view(data,mine,sample)
  assert.equal(one.r.summary.total,1)
  assert.equal(one.r.summary.net,row.net)
  assert.doesNotMatch(one.html,/Sample (buy|sell)<\/span>/,'your trade leads the headline')
  assert.equal(cardInfo('replay',true,one.r,true).value,'1')
  assert.match(cardInfo('replay',true,one.r,false).foot,/^1 of 1 attempts scored/)
  assert.equal(cardInfo('replay',true,one.r,false).value,multiple(row.net))
  const next=advance(mine,data.market,'next',control),after=view(data,next,sample)
  assert.match(after.html,new RegExp('aria-label="Practice history: 1 trade, net '+multiple(row.net).replace(/[+.]/g,'\\$&')+'"'))
  assert.equal(after.html.match(/ · sample/g)?.length,1,'the sample row is listed once, marked sample')
  assert.equal((after.html.match(/data-action="review-attempt"/g)||[]).length,2)
  assert.match(after.html,/data-index="0"[\s\S]*data-index="-1"/,'your trade reviews as order 1, the sample apart')
  const hand=trade(begin(data.market,practice.cursor),data.market)
  const mineSaved=await exported(data,next),handSaved=await exported(data,advance(hand,data.market,'next',control))
  assert.equal(mineSaved.inputSHA256,handSaved.inputSHA256,'the report holds your trade and nothing else')
  assert.deepEqual(mineSaved.results,handSaved.results)
  assert.equal(mineSaved.results.total,1)
})

test('an imported market opens plainly, with no sample',()=>{
  for(const key of ['XAUUSD','BTCUSDT']){
    const data={...example(key),demo:false},first=start(data)
    assert.deepEqual(first.practice,begin(data.market))
    assert.equal(first.sample,null)
    assert.doesNotMatch(view(data,first.practice,first.sample).html,/Sample (buy|sell)|· sample/)
  }
})

test('the sample reviews on its own and is never read before its close is revealed',()=>{
  const data=example(),{practice,sample}=start(data)
  const html=attemptReview([sample],0,data.market)
  assert.match(html,/<h3>Sample trade<\/h3>/)
  assert.doesNotMatch(html,/Order \d|Largest loss|data-action="review-attempt"/)
  // A desk standing before the sample's close shows nothing of it.
  const early=begin(data.market,sample.observedCount-1),{ctx,r,html:desk}=view(data,early,sample)
  assert.equal(deskModel(ctx,r).closed,null)
  assert.doesNotMatch(desk,/Sample (buy|sell)|· sample/)
  assert.ok(practice.cursor>=sample.observedCount)
})
