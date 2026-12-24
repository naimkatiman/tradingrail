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

test('shareable text summary preserves privacy guarantees and cites tradingrail.com',()=>{
  const data=example()
  const r=analyze('signals',data,{},begin(data.market))
  const text=shareSummary(cardInfo('signals',false,r,false))
  assert.match(text,/tradingrail\.com/)
  assert.match(text,/Research only/)
  assert.doesNotMatch(text,/XAUUSD|BTC|2026-/)
})

test('the saved image signs every gain and loss as the page does, and a rounded zero has no sign',()=>{
  const data=example(),of=(view,r)=>{const info=cardInfo(view,false,r,false);return {...info,details:new Map(info.details)}}
  const risk=of('risk',analyze('risk',data))
  assert.equal(risk.value,'+5.6%')
  assert.equal(risk.details.get('Equity drawdown'),'-19.6%')
  assert.equal(risk.details.get('Max open loss'),'-1,851.12')
  assert.equal(of('journal',analyze('journal',data)).value,'+609.44')
  const hair=of('risk',{series:[{dd:0},{dd:.00004}],under:0,equityReturn:-.00004,maxDD:.00004,balanceDD:.00003,worstFloat:.001})
  assert.deepEqual([hair.value,hair.negative,...hair.details.values()],['0.0%',false,'0.0%','0.0%','0.00'])
})

test('the Checkup image names the entry window that lost most on the trader clock', async () => {
  const { readFileSync } = await import('node:fs')
  const { loadFiles, analyze } = await import('../lib/workspace.js')
  const text = readFileSync(new URL('./fixtures/mt4-statement.htm', import.meta.url), 'utf8')
  const r = analyze('journal', loadFiles({ trades: text }, { offset: 120 }))
  // The euro loss opened 12:02 UTC: 12–16 in UTC, 20–24 in Kuala Lumpur.
  assert.equal(cardInfo('journal', false, r, false).details[0][0], 'Entries 12–16 UTC')
  const kl = cardInfo('journal', false, r, false, false, 480).details[0]
  assert.equal(kl[0], 'Entries 20–24 UTC+08')
  assert.match(kl[1], /218\.25/)
  // Counts only keeps amounts and windows off the image.
  assert.doesNotMatch(cardLabel(cardInfo('journal', false, r, true, false, 480)), /Entries|218/)
})
