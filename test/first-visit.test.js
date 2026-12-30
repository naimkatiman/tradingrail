import test from 'node:test'
import assert from 'node:assert/strict'
import { dialogContent } from '../app/dialogs.js'
import { compareRandom, randomLine, randomBars, luckLine } from '../app/proof-view.js'
import { cardInfo } from '../app/card-data.js'
import { example } from '../lib/examples.js'
import { analyze } from '../lib/workspace.js'
import { randomSentence } from '../lib/random-entries.js'

test('the welcome offers three ways in with the reader’s own files, says where they stay, and a way past',()=>{
  const [title,html]=dialogContent('welcome',{view:'signals'},null,0)
  assert.equal(title,'What do your trades say?')
  assert.deepEqual([...html.matchAll(/data-action="([\w-]+)"/g)].map(m=>m[1]),['review-file','review-signals','spread-review','dismiss'])
  assert.match(html,/They stay in this browser and nothing is uploaded\./)
  for(const words of ['MT5, MT4 or TradingView report, or a trades CSV','Telegram export plus price history','MT5 tick export','Look around with sample data first'])assert.ok(html.includes(words),words)
})

test('the random-entry comparison waits for a request, then states the whole sentence from the calculation',()=>{
  const data=example(),r=analyze('lab',data)
  const before=randomLine(r)
  assert.match(before,/In a market that rose, random buys can pass the luck test\./)
  assert.match(before,/data-action="random-entries">Compare with random entries</)
  const e=compareRandom(r,data.market),after=randomLine(r)
  assert.ok(after.includes(randomSentence(e)+' Same side, stop, target, time limit and costs, at random moments in the same period.'))
  assert.doesNotMatch(after,/data-action/)
  assert.match(luckLine(r.rows),/This assumes one version was tried\. If you tried 20 settings and kept the best, it needs 20 times the evidence\.$/)
})

test('the bars name the two averages from one zero and never colour a result as a pass',()=>{
  for(const [yours,random] of [[.36,-.05],[.02,.31],[-.2,.1],[-.3,-.1],[0,0]]){
    const html=randomBars({yours,random})
    assert.doesNotMatch(html,/\b(up|gain|positive|success|NaN)\b/)
    const parts=[...html.matchAll(/left:([\d.]+)%;width:([\d.]+)%/g)].map(m=>[+m[1],+m[2]]),zero=+html.match(/random-zero" style="left:([\d.]+)%/)[1]
    ;[yours,random].forEach((v,i)=>{
      const [left,width]=parts[i]
      assert.ok(Math.abs((v<0?left+width:left)-zero)<=.2,'the bar starts at zero: '+v)
      assert.ok(left>=0&&left+width<=100.2)
    })
    if(yours&&random)assert.ok(Math.abs(parts[0][1]/parts[1][1]-Math.abs(yours/random))<.05,'one scale')
  }
  assert.equal(randomBars({yours:null,random:null}),'','too few signals draw no bars')
})

test('the saved Checkup image marks the costliest window as a loss, and only when it names one',()=>{
  const r=analyze('journal',example())
  assert.equal(cardInfo('journal',true,r,false).finding,true)
  assert.equal(cardInfo('journal',true,r,true).finding,undefined)
  assert.equal(cardInfo('risk',true,analyze('risk',example()),false).finding,undefined)
})
