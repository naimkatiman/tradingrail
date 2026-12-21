import test from 'node:test'
import assert from 'node:assert/strict'
import { example } from '../lib/examples.js'
import { analyze,views } from '../lib/workspace.js'
import { begin } from '../lib/practice.js'
import { cardInfo,cardLabel } from '../app/card-data.js'
import { shareSummary } from '../app/scorecard.js'
import { multiple } from '../app/ui.js'

test('image fields for every tool omit symbols, trade rows, private identifiers and dates',()=>{
  const data=example()
  for(const view of views){
    const r=analyze(view,data,{},begin(data.market))
    const counts=cardInfo(view,false,r,true)
    const full=cardInfo(view,true,r,false)
    for(const info of [counts,full]){
      const line=JSON.stringify(info)+cardLabel(info)
      assert.doesNotMatch(line,/XAUUSD|BTC|2026-|undefined|NaN|Infinity|"(?:id|symbol|rows|series)"/)
      assert.ok(info.part<=info.total)
    }
    assert.ok(counts.details.every(([,v])=>Number.isInteger(v)))
    assert.match(cardLabel(counts),/Local data/)
    assert.doesNotMatch(cardLabel(counts),/\d\.\d|\d%|\dR\b/)
    if(view==='signals')assert.equal(full.value,multiple(r.summary.net))
    if(view==='replay')assert.equal(full.value,'–')
  }
})

test('depleted equity does not present a zero return and redaction excludes cash amounts',()=>{
  const data=example()
  const r=analyze('risk',{...data,equity:[{t:0,balance:12874,equity:12874,flow:0},{t:1,balance:12874,equity:0,flow:0}]})
  assert.equal(cardInfo('risk',false,r,false).value,'–')
  assert.doesNotMatch(cardLabel(cardInfo('risk',false,r,true)),/12,?874/)
})

test('the CopyRisk scorecard prints a figure that rounds to zero without a sign or a loss tint',()=>{
  // A drawdown and a return too small to show at one decimal.
  const r={series:[{dd:0},{dd:.00004}],under:0,equityReturn:-.00004,maxDD:.00004,balanceDD:.00003,worstFloat:.001}
  const info=cardInfo('risk',false,r,false)
  assert.equal(info.value,'0.0%')
  assert.equal(info.negative,false)
  for(const [,v] of info.details)assert.doesNotMatch(String(v),/^-0\.0+%?$/)
})

test('the CopyRisk scorecard signs the largest open loss as the page does, beside its signed drawdowns',()=>{
  const data=example(),r=analyze('risk',data)
  const details=new Map(cardInfo('risk',false,r,false).details)
  assert.equal(details.get('Equity drawdown'),'-19.6%')
  // The page prints signedAmount(-worstFloat) as "Largest open loss": -1,851.12.
  assert.equal(details.get('Max open loss'),'-1,851.12')
  // A loss that rounds to zero still prints without a sign.
  const hair={series:[{dd:0}],under:0,equityReturn:0,maxDD:0,balanceDD:0,worstFloat:.001}
  assert.equal(new Map(cardInfo('risk',false,hair,false).details).get('Max open loss'),'0.00')
})

test('shareable text summary preserves privacy guarantees and cites tradingrail.com',()=>{
  const data=example()
  const r=analyze('signals',data,{},begin(data.market))
  const text=shareSummary(cardInfo('signals',false,r,false))
  assert.match(text,/tradingrail\.com/)
  assert.match(text,/Research only/)
  assert.doesNotMatch(text,/XAUUSD|BTC|2026-/)
})
