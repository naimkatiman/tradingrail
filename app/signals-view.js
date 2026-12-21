import { netNote } from './experiment.js'
import { verdict, costSplit, costTerms } from './signals-shape.js'
import { breakEven, evenWords, evenZone } from './signals-even.js'
import { doubleCosts } from '../lib/experiment.js'
import { icon, multiple, percent, note } from './ui.js'

// SignalProof's first screen: one stage, the answer above it, one control
// row in the thumb zone and one Costs sheet. At rest the headline is the whole
// history and the selected exit speaks through its tag and the chip. While a
// finger holds the run on a phone the headline reads the held exit instead,
// every scoped word with it (signals-hold.js), so no two numbers on
// screen describe different scopes under one name.
export function signalPanel(ctx,r,parts) {
  const s=r.summary,draw=ctx.chart==='drawdown'
  const { spread, slip, delay, fee, minutes, gap }=ctx.controls.costs
  const ticks=!ctx.data.market.step
  const delayMax=ticks?120:Math.max(1800,Math.min(86400,Math.floor(ctx.data.market.step*6/1000)))
  const show=n=>s.n?multiple(n):'–'
  const value=draw?-s.drawdown:s.net
  const share=s.n&&s.gross>0&&s.cost>=0?' Costs took '+percent(s.cost/s.gross)+' of the result before costs.':''
  const tone=!s.n?'':value<0?' loss':value>0?' gain':''
  // The legend names each layer of the ridge with its swatch: the line before
  // costs, then the two amber strata the costs took (spread, then fee and
  // slippage). Before costs less both is the headline after costs, to the cent as printed (costTerms).
  const split=costSplit(r.rows),cost=s.n?costTerms(s.gross,split.spread,split.charges,s.net,multiple):{gross:'–',spread:'–',charges:'–'}
  const terms=draw?`<span class="sp-streak">Worst losing streak <b>${s.n?s.longest:'–'}</b></span>`:
    `<span class="sp-gross">Before costs <b>${cost.gross}</b></span><span class="sp-spread">Spread <b>${cost.spread}</b></span><span class="sp-fee">Fee + slippage <b>${cost.charges}</b></span>`
  // The sentence names the scope (after costs); the line beside the number says how many trades and which test.
  const scope=s.n?(ctx.experiment?(ticks?'With 2× slippage, ':'With 2× spread & slippage, '):'')+s.n+' trades':''
  const result=`<div class="sp-result${tone}">
      <div class="sp-figure"><strong>${show(value)}</strong><p class="sp-side"><span class="sp-scope">${scope}</span></p></div>
      <p class="sp-verdict">${verdict(s,draw)}</p>
      <p class="sp-line">${terms}</p>
    </div>`
  // Spread on candles, slippage where the quotes carry the spread: the cost the stand's handle moves.
  // Beside it, how far that cost can grow before the history stops making money (lib/landscape.js zeroBand).
  const sweep=draw||!s.n?null:breakEven(ctx.data.market,r.inputs,ctx.controls.costs),even=evenWords(sweep)
  // One labelled control: the value, − and + for exact steps, a track that is
  // green while the history still makes money and red past its break-even.
  const key=ticks?'slip':'spread',max=ticks?10:20,moved=ticks?slip:spread,name=ticks?'Slippage':'Spread'
  const zone=evenZone(sweep,0,max)
  // A dark notch spans the break-even band the words state, end to end; none when no sample breaks even.
  const style='--pct:'+moved/max*100+'%'+(zone?';--profit:'+zone.profit+'%;--loss:'+zone.loss+'%':'')+(zone?.notch?';--from:'+zone.notch[0]+'%;--to:'+zone.notch[1]+'%':'')
  const fine=ticks?'':`<span class="fine"><button type="button" aria-label="Decrease spread by 0.1 bps" data-action="decrease"><i class="sp-pm" aria-hidden="true"></i></button><button type="button" aria-label="Increase spread by 0.1 bps" data-action="increase"><i class="sp-pm plus" aria-hidden="true"></i></button></span>`
  const handle=`<div class="sp-handle"><div class="slider sp-dial${zone?' zoned':''}${zone?.notch?' notched':''}">
      <label for="ctrl-${key}">${name}</label><output for="ctrl-${key}">${moved} bps</output>${fine}
      <input type="range" id="ctrl-${key}" data-field="${key}" data-unit=" bps" style="${style}" min="0" max="${max}" step="0.1" value="${moved}"${even?' aria-describedby="sp-even"':''}>
    </div>${even?`<span class="sp-even" id="sp-even">${even}</span>`:''}</div>`
  const rest=[ticks?note('Uses recorded bid and ask quotes.'):parts.slider('slip','Slippage per side',0,10,0.1,slip,' bps'),
    parts.slider('delay','Entry delay',0,delayMax,ticks||ctx.data.market.step%30000?1:30,delay,' s'),
    parts.slider('fee','Round-trip fee',0,20,0.1,fee,' bps'),
    parts.slider('minutes','Holding limit',1,1440,1,minutes,' min'),
    ticks?parts.slider('gap','Max tick gap',1,900,1,gap,' s'):''].join('')
  const scenario=doubleCosts(ctx.controls.costs,ticks),base=ctx.experiment
  const trial=`<div class="cost-lab${base?' testing':''}">
      <button id="stress-costs" type="button" data-action="stress-costs" ${!base&&scenario.reason?'disabled':''} aria-pressed="${!!base}"
        title="${base?'Return to your inputs':scenario.reason||'Hypothetical test. Fees and delay stay fixed.'}">${icon('lab',16)}<span>${base?'Restore my costs':'Try '+(ticks?'2× slippage':'2× spread & slippage')}</span></button>
    </div>`
  const modes=[['result','Net'],['drawdown','Drawdown']].map(([key,label])=>
    `<button type="button" data-action="chart" data-key="${key}" aria-pressed="${draw===(key==='drawdown')}">${label}</button>`).join('')
  const unscored=s.total-s.n
  return `<section class="sp-stage${ctx.lite?' sp-flat':''}${draw?' sp-draw':''}${s.n?'':' sp-empty'}">
    <div class="sp-world"><div class="plot" aria-label="Scored exits, oldest to latest. Left and right arrows move the selection, Enter opens it."><svg width="100%" height="100%" aria-hidden="true"></svg></div></div>
    <p class="sp-none">No scored outcomes. Review the unscored rows or adjust the input period.</p>
    <div class="sp-head">${result}<div class="sp-compare">${ctx.experiment?'<div class="compare-net trial" aria-live="polite">'+netNote(ctx,s)+'</div>':parts.compare}</div></div>
    <div class="sp-bar">
      <details class="model-more sp-setup" ${ctx.advanced?'open':''}>
        <summary class="sp-summary" aria-controls="sp-costs-sheet">${icon('settings',17)}<b>Costs</b></summary>
        <div class="sp-sheet" id="sp-costs-sheet" role="group" aria-label="Cost assumptions">
          <p class="sp-sheet-title">Trading costs used for every exit</p>
          <p class="sp-units"><button type="button" class="sp-unit" data-action="units">1R = risk per trade</button></p>${share?`<p class="sp-share">${share.trim()}</p>`:""}
          ${even?`<p class="sp-share sp-even-note">${evenWords(sweep,true)}.${ticks?'':' A wider spread also moves where stops and targets fill, so the result before costs shifts a little.'}</p>`:''}
          ${rest}${trial}
          <p class="helper">Research only, not advice. 1 bp = 0.01%. Prices use the first observation at or after the delay. An explicit signal expiry overrides the holding limit.</p>
          <button type="button" class="sp-reset" data-action="reset-costs">${icon('reset',16)}Reset assumptions</button>
        </div>
      </details>
      <div class="sp-dock-slot">${handle}</div>
      <div class="sp-switch" role="group" aria-label="Chart">${modes}</div>
    </div>
    <p class="sp-honest"><span><span class="sp-research">Research only. </span>Modeled fills.</span>
      <button type="button" data-action="unscored">${unscored} unscored</button>${s.n&&s.n<30?'<b>Small sample</b>':''}</p>
  </section>
  <div class="sp-more">${parts.metrics}${s.n<30?note('Fewer than 30 scored signals. Treat these results as a small sample.'):''}</div>`
}
