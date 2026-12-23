import test from 'node:test'
import assert from 'node:assert/strict'
import { example } from '../lib/examples.js'
import { begin } from '../lib/practice.js'
import { analyze } from '../lib/workspace.js'
import { defaults } from '../lib/proof.js'
import { resultPanel, ledger, strategyControls, research, detail } from '../app/proof-view.js'
import { trader, risk } from '../app/portfolio-view.js'
import { replay } from '../app/desk.js'

const data=example()
const ctx={data,view:'signals',controls:{costs:defaults,rule:'import',fraction:0.3,riskPct:1},page:0,filter:'all',query:'',chart:'result',speed:1,practiceStop:30,practiceReward:1.5}
test('reports render without malformed values and escape injected content',()=>{
  const r=analyze('signals',data)
  const html=resultPanel(ctx,r)+ledger(ctx,r)+strategyControls(ctx)+research(r)+detail(r.rows[0])
  assert.ok(html.includes('126 scored'))
  assert.doesNotMatch(html,/undefined|NaN|Infinity/)
  assert.ok(ledger({...ctx,query:'<img>'},r).includes('&lt;img&gt;'))
  assert.ok(ledger({...ctx,filter:'unscored'},r).includes('Edited'))
})

test('portfolio and practice pages use separate evidence',()=>{
  const j=trader({...ctx,view:'journal'},analyze('journal',data))
  const c=risk({...ctx,view:'risk'},analyze('risk',data))
  const m=replay({...ctx,view:'replay'},analyze('replay',data,{},begin(data.market)))
  assert.match(j,/Position journal/)
  assert.match(c,/Equity minus balance/)
  assert.doesNotMatch(c,/Floating/)
  assert.match(m,/Practice order/)
  assert.doesNotMatch(j+c+m,/undefined|NaN|Infinity/)
})

test('cost changes are labelled and can be restored even without a new score',()=>{
  const r=analyze('signals',data)
  const scope={...ctx,comparison:{net:r.summary.net+1,n:r.summary.n,costs:{...defaults,spread:defaults.spread+1}}}
  assert.match(resultPanel(scope,r),/Down 1.00R/)
  const blank=resultPanel(scope,{...r,summary:{...r.summary,n:0,net:0}})
  assert.match(blank,/undo-costs/)
  assert.match(blank,/→ Unscored/)
  assert.doesNotMatch(blank,/Down [0-9]/)
})

// Work item: moving a cost back to where it started left "No change · Assumptions changed" with a Restore button.
test('a comparison whose assumptions are back where they started is idle',()=>{
  const r=analyze('signals',data)
  const back=resultPanel({...ctx,comparison:{net:r.summary.net,n:r.summary.n,costs:{...defaults}}},r)
  assert.match(back,/compare-net idle/)
  assert.doesNotMatch(back,/No change|undo-costs/)
})

test('Lite renders the same stage and cost panel without the 3D choice, and stays whole without scores',()=>{
  const result=analyze('signals',data,ctx.controls)
  const lite={...ctx,lite:true}
  const html=resultPanel(lite,result)
  assert.match(html,/<section class="sp-stage"/)
  assert.match(html,/<section class="sp-costs" aria-labelledby="sp-costs-title">/)
  assert.doesNotMatch(html,/data-key="3d"/)
  assert.match(html,/id="ctrl-spread"/)
  const empty=resultPanel(lite,{...result,summary:{...result.summary,n:0,series:[]}})
  assert.match(empty,/sp-empty/)
  assert.match(empty,/No scored exits yet\./)
  assert.doesNotMatch(empty,/undefined|NaN|Infinity/)
})

// The test of doubled costs keeps its three ways out: restore, compare the trades, and the change in R.
test('while doubled costs are being tested the panel offers the way back and the comparison',()=>{
  const r=analyze('signals',data)
  assert.match(resultPanel(ctx,r),/data-action="stress-costs"[^>]*aria-pressed="false"[\s\S]*?Try 2× spread & slippage/)
  const trial=resultPanel({...ctx,experiment:{summary:{...r.summary,gross:r.summary.gross+1},net:r.summary.net+1,n:r.summary.n,costs:defaults}},r)
  assert.match(trial,/aria-pressed="true"[\s\S]*?Restore original/)
  assert.match(trial,/data-action="review-costs">Why did gross change\?/)
  assert.match(trial,/<b>-1\.00R<\/b> vs /)
})

// Evidence: "126 of 126 above break-even" sat beside losing exits. One scope, stated in words.
test('the signals headline states one scope and never claims every exit cleared break-even',()=>{
  const r=analyze('signals',data)
  const html=resultPanel(ctx,r)
  assert.match(html,/<strong>\+44\.75R<\/strong><p class="sp-side"><span class="sp-scope">126 trades<\/span>/)
  assert.match(html,/Profitable after costs\./)
  assert.match(html,/1R = risk per trade/)
  assert.match(html,/2 unscored/)
  assert.doesNotMatch(html,/above break-even/)
  assert.equal(html.match(/data-action="units"/g).length,1)
})

// The legend names each layer of the ridge once, with its swatch class, and the drawdown chart names the streak instead.
test('the signals legend names before costs, spread and fee plus slippage, and the drawdown chart its worst losing streak',()=>{
  const r=analyze('signals',data)
  const html=resultPanel(ctx,r)
  assert.match(html,/<span class="sp-gross">Before costs <b>\+57\.35R<\/b><\/span><span class="sp-spread">Spread <b>-6\.05R<\/b><\/span><span class="sp-fee">Fee \+ slippage <b>-6\.55R<\/b><\/span>/)
  const draw=resultPanel({...ctx,chart:'drawdown'},r)
  assert.match(draw,new RegExp('<span class="sp-streak">Worst losing streak <b>'+r.summary.longest+'</b></span>'))
  assert.doesNotMatch(draw,/sp-spread|Fee \+ slippage/)
  // No scored exits: dashes, never a number.
  const empty=resultPanel(ctx,{...r,summary:{...r.summary,n:0,series:[]}})
  assert.match(empty,/Before costs <b>–<\/b>.*Spread <b>–<\/b>.*Fee \+ slippage <b>–<\/b>/s)
})

// The CopyRisk page for an account of [balance, equity] snapshots, and its table rows: snapshot, equity minus balance, below peak.
const account=rows=>{
  const d={...data,equity:rows.map(([balance,equity],i)=>({t:i*3600000,balance,equity,flow:0}))}
  return risk({...ctx,view:'risk',data:d},analyze('risk',d))
}
const losses=html=>Array.from(html.slice(html.indexOf('Largest open losses')).matchAll(/<tr><td><button type="button" data-snapshot="(\d+)"[^>]*>[^<]*<\/button><\/td>((?:<td>[^<]*<\/td>)+)<\/tr>/g),
  m=>{const c=m[2].slice(4,-5).split('</td><td>');return [+m[1],c[3],c[4]]})

test('open losses are listed by the equity minus balance they show, deepest first, and a gain carries a plus',()=>{
  const rows=losses(account([[100,100],[100,120],[100,100],[100,90]]))
  assert.deepEqual(rows.map(r=>r[1]),['-10.00','0.00','0.00','+20.00'])
  assert.deepEqual(rows.map(r=>r[0]),[3,0,2,1])
  // Rows with an open loss keep the order they had when sorted by the loss itself.
  const equity=[100,95,80,95,110,70,99.5,100]
  const shown=losses(account(equity.map(e=>[100,e]))).map(r=>r[0])
  const before=equity.map((e,i)=>({i,loss:Math.max(0,100-e)})).sort((a,b)=>b.loss-a.loss).filter(x=>x.loss>0).map(x=>x.i)
  assert.deepEqual(shown.slice(0,before.length),before)
  assert.deepEqual(shown.slice(before.length),[0,7,4])
})

test('a figure that rounds to zero at the precision shown carries no sign',()=>{
  const metric=(html,label)=>html.match(new RegExp('<span>'+label+'</span><div class="metric-number[^"]*"><strong>([^<]*)</strong>'))[1]
  const never=account([[100,100],[100,120],[100,100.004]])
  assert.equal(metric(never,'Largest open loss'),'0.00')
  assert.deepEqual(losses(never).map(r=>r[1]),['0.00','0.00','+20.00'])
  const tiny=account([[100000,100000],[100000,99999.996],[100000,99999.99]])
  assert.equal(metric(tiny,'Largest open loss'),'-0.01')
  assert.match(tiny,/<dt>Largest open loss, share of balance<\/dt><dd>0\.0%<\/dd>/)
  const rows=losses(tiny)
  assert.deepEqual(rows.map(r=>r[1]),['-0.01','0.00','0.00'])
  // 1e-7 and 4e-8 below the peak: past the at-peak residue, under half a tenth of a percent.
  assert.deepEqual(rows.map(r=>r[2]),['0.0%','0.0%','0.0%'])
  assert.deepEqual(losses(never).map(r=>r[2]),['0.0%','-16.7%','0.0%'])
})
