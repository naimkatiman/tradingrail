import { netNote } from './experiment.js'
import { verdict, costSplit, costTerms } from './signals-shape.js'
import { breakEven, evenWords, evenZone, evenFigure, evenRoom, evenCurve } from './signals-even.js'
import { spaceTools } from './space.js'
import { doubleCosts } from '../lib/experiment.js'
import { icon, multiple, percent, note, small, control } from './ui.js'

// The cost desk, shared by SignalProof and Strategy Lab. Left: the result after
// costs, its chart and the exit under the cursor. Right: the costs that produced
// it, led by the spread at which the result stops being positive. Every number
// in the headline and the ledger is the whole history; the exit reader below
// the chart says which exits it covers, so no two numbers share one name.
// SignalProof opens on its own picture, the result at every spread. The Lab leads
// with its cost map, so its result opens over time instead.
export function chartMode(ctx,s){
  const first=ctx.view==='signals'?'spread':'result',mode=ctx.chart??first
  return !s.n&&mode!=='drawdown'||mode==='3d'&&ctx.lite?first:mode
}

export function signalPanel(ctx,r,parts) {
  const s=r.summary,signals=ctx.view==='signals',mode=chartMode(ctx,s)
  const draw=mode==='drawdown',deep=mode==='3d',picture=mode==='spread'
  const { spread, slip, delay, fee, minutes, gap }=ctx.controls.costs
  const ticks=!ctx.data.market.step
  const delayMax=ticks?120:Math.max(1800,Math.min(86400,Math.floor(ctx.data.market.step*6/1000)))
  const show=n=>s.n?multiple(n):'–'
  const value=draw?-s.drawdown:s.net
  const share=!draw&&s.n&&s.gross>0&&s.cost>=0?'Costs took '+percent(s.cost/s.gross)+' of the result before costs.':''
  const tone=!s.n?'':value<0?' loss':value>0?' gain':''
  // Before costs less spread less charges is the headline, to the cent as printed (costTerms).
  const split=costSplit(r.rows),cost=s.n?costTerms(s.gross,split.spread,split.charges,s.net,multiple):{gross:'–',spread:'–',charges:'–'}
  const terms=draw?`<span class="sp-streak">Worst losing streak <b>${s.n?s.longest:'–'}</b></span>`:
    `<span class="sp-gross">Before costs <b>${cost.gross}</b></span><span class="sp-spread">Spread <b>${cost.spread}</b></span><span class="sp-fee">Fee + slippage <b>${cost.charges}</b></span>`
  // The scope says how many trades and which test.
  const scope=s.n?(ctx.experiment?(ticks?'With 2× slippage, ':'With 2× spread & slippage, '):'')+s.n+' trades':''
  const label=draw?'Drawdown':'After costs'
  const result=`<div class="sp-result${tone}">
      <div class="sp-lead"><p class="sp-label">${label}</p>
        <div class="sp-figure"><strong>${show(value)}</strong><p class="sp-side"><span class="sp-scope">${scope}</span><button type="button" class="sp-unit" data-action="units">1R = risk per trade</button></p></div></div>
      <p class="sp-line">${terms}</p>
      <p class="sp-verdict"><b>${verdict(s,draw)}</b> ${share}</p>
    </div>`
  // Spread on candles, slippage where the quotes carry the spread. Its replayed
  // curve shows how far that cost can grow before the history stops making money.
  const sweep=s.n?breakEven(ctx.data.market,r.inputs,ctx.controls.costs):null,even=evenWords(sweep)
  const key=ticks?'slip':'spread',max=ticks?10:20,moved=ticks?slip:spread,name=ticks?'Slippage per side':'Spread'
  const zone=evenZone(sweep,0,max)
  // The band on the track is the break-even band the words state, end to end; none when no sample breaks even.
  const style=(zone?';--profit:'+zone.profit+'%;--loss:'+zone.loss+'%':'')+(zone?.notch?';--from:'+zone.notch[0]+'%;--to:'+zone.notch[1]+'%':'')
  const lead=control({id:'ctrl-'+key,label:name,min:0,max,step:.1,value:moved,unit:' bps',cls:'sp-dial'+(zone?' zoned':'')+(zone?.notch?' notched':''),style,
    hint:key==='spread'?(moved/100).toFixed(3)+'%':'',attrs:'data-field="'+key+'" data-unit=" bps"'+(even?' aria-describedby="sp-even"':'')})
  const rest=[ticks?'':parts.slider('slip','Slippage per side',0,10,0.1,slip,' bps'),
    parts.slider('fee','Round-trip fee',0,20,0.1,fee,' bps'),
    parts.slider('delay','Entry delay',0,delayMax,ticks||ctx.data.market.step%30000?1:30,delay,' s'),
    parts.slider('minutes','Holding limit',1,1440,1,minutes,' min'),
    ticks?parts.slider('gap','Max tick gap',1,900,1,gap,' s'):''].join('')
  const scenario=doubleCosts(ctx.controls.costs,ticks),base=ctx.experiment
  const trial=signals?`<div class="cost-lab${base?' testing':''}">
      <button id="stress-costs" class="btn" type="button" data-action="stress-costs" ${!base&&scenario.reason?'disabled':''} aria-pressed="${!!base}"
        title="${base?'Return to your inputs':scenario.reason||'Hypothetical test. Fees and delay stay fixed.'}">${icon(base?'reset':'lab',16)}<span>${base?'Restore my costs':'Try '+(ticks?'2× slippage':'2× spread & slippage')}</span></button>
    </div>`:''
  const modes=[['spread',ticks?'By slippage':'By spread'],['result','Over time'],['drawdown','Drawdown'],...(ctx.lite?[]:[['3d','3D']])].map(([id,text])=>
    `<button type="button" data-action="chart" data-key="${id}" aria-pressed="${id===mode}"${id==='3d'?' title="Over time at every '+(ticks?'slippage':'spread')+'"':''}>${text}</button>`).join('')
  const unscored=s.total-s.n
  const chart=picture?'<div class="sp-world"><div class="plot sp-picture"><svg width="100%" height="100%" aria-hidden="true"></svg></div></div>':deep?`<div class="sp-world"><div class="plot space sp-space" tabindex="0" role="group"></div></div>
      ${spaceTools('sp-turn','Drag sideways to turn. Tap a curve to read it.')}
      <div class="sp-level" aria-live="polite"></div>`:
    `<div class="sp-world"><div class="plot" aria-label="Scored exits, oldest to latest. Left and right arrows move the selection, Enter opens it."><svg width="100%" height="100%" aria-hidden="true"></svg></div>
      <div class="sp-kinds" role="group" aria-label="Result after costs by how the trades closed"></div></div>
    <div class="sp-probe" ${s.n?'':'hidden'}>
      <div class="sp-steps"><button type="button" class="step" data-exit="-1" aria-label="Previous scored exit">${icon('left',16)}</button><button type="button" class="step" data-exit="1" aria-label="Next scored exit">${icon('right',16)}</button></div>
      <p class="sp-exit"></p><p class="sp-run"></p>
      <button type="button" class="btn sp-open">Inspect ${icon('arrow',15)}</button>
    </div>`
  return `<section class="sp-stage${draw?' sp-draw':''}${picture?' sp-cost':''}${s.n?'':' sp-empty'}">
    <div class="sp-main">
      <div class="sp-head">${result}<div class="segmented" role="group" aria-label="Chart">${modes}</div></div>
      <p class="sp-none">No scored outcomes. Review the unscored rows or adjust the input period.</p>
      ${chart}
      ${signals?`<p class="luck">${parts.luck}</p>`:''}
      <p class="sp-honest"><span>Research only. Modeled fills.</span>
        <button type="button" data-action="unscored">${unscored} unscored</button>${r.skipped?`<span>${r.skipped} skipped messages</span>`:''}${s.n&&s.n<30?'<b>Small sample</b>':''}${signals?`<button type="button" class="push" data-action="import">${icon('lock',14)}Drop CSV or Telegram JSON</button>`:''}</p>
    </div>
    <section class="sp-costs" aria-labelledby="sp-costs-title">
      <div class="card-head"><h2 id="sp-costs-title">Execution costs</h2>${small('reset-costs','Reset assumptions','reset')}</div>
      <div class="sp-even-line"><p id="sp-even">${evenFigure(sweep)}</p><small>${s.n?evenRoom(sweep,moved):'No scored trades to replay.'}</small></div>
      ${picture?'':evenCurve(sweep,moved,max,s.n?s.net:NaN)}
      ${lead}
      <div class="sp-rest">${ticks?note('Uses recorded bid and ask quotes.'):''}${rest}</div>
      <div class="sp-compare">${ctx.experiment?'<div class="compare-net trial" aria-live="polite">'+netNote(ctx,s)+'</div>':parts.compare}</div>
      ${trial}
      <details class="model-more" ${ctx.advanced?'open':''}><summary>How costs are applied ${icon('down',15)}</summary>
        <p class="helper">1 bp = 0.01%. Prices use the first observation at or after the delay. An explicit signal expiry overrides the holding limit.${ticks?'':' A wider spread also moves where stops and targets fill, so the result before costs shifts a little.'}</p></details>
    </section>
  </section>
  ${parts.metrics}${s.n<30?note('Fewer than 30 scored signals. Treat these results as a small sample.'):''}`
}
