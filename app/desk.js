import { exact, escape, icon, multiple, tone, statsTable, tr, stamp } from './ui.js'
import { pager, resultBadge, direction, slider, states } from './proof-view.js'
import { deskModel, lastClosed, levelR, sampleOf, windows, STOP, REWARD } from './replay-model.js'

const TICKS=10,TIMES=5
const shape=n=>n>0?'gain':n<0?'loss':'flat'
// What closed a trade, in plain words. A stop the exit open gapped through
// reads as the level's pill does (deskModel's gapped).
export const ending=row=>row.state==='target'?'Target hit':row.state==='stop'?(row.dir*(row.exit-row.stop)<-1e-9?'Stop gapped':'Stop hit'):row.state==='manual'?'Closed':states[row.state]

// The whole practice desk as markup. Parts tagged data-rp are swapped in place
// after each step, so the stage and the focused control survive. Nothing here
// reads an observation at or after the cursor.
export function replay(ctx,r,narrow=false) {
  const {market}=ctx.data
  const model=deskModel(ctx,r,narrow)
  const {last,done,open,show}=model
  const signed=n=>(n>0?'+':n<0?'-':'')+show(Math.abs(n))
  const position=r.position,signal=position?.signal,side=signal?(signal.dir===1?'Long':'Short'):'Flat'
  const clock=exact(last.t+(market.step||0)).replace('.000','')
  const from=exact(last.t).replace('.000','')
  const sameDate=from.slice(0,10)===clock.slice(0,10)
  const stopTime=market.step%60000||last.t%60000?clock.slice(11):clock.slice(11,16)+' UTC'
  const openTime=from.slice(0,market.step%60000||last.t%60000?-4:16)
  const interval=!market.step?from:openTime+' to '+(sameDate?stopTime:clock)
  const when=`<time datetime="${new Date(last.t+(market.step||0)).toISOString()}" title="${market.step?'Close ':'Tick '}${clock}">${interval}</time>`
  const opts=ctx.controls.costs
  // A trade that closed on this step leads, even when its fill has left the desk.
  const latest=lastClosed(ctx,r),closed=!signal&&latest&&latest.entry!=null&&latest.exit!=null&&Number.isFinite(latest.net)&&latest.observedCount===r.cursor?latest:null
  const state=done?'done':signal?'open':closed?'closed':'flat'
  // The headline is what is being practised: the open result, a trade that
  // just closed, or else the price coloured by the last move.
  // Until a candle is tried, a quiet line under it says the past answers
  // what-ifs: in the headline, never over the candles.
  const hint='<p class="rp-hint"><span class="rp-point">Point at a candle to try an entry</span><span class="rp-press">Hold a candle to try an entry</span></p>'
  const figure=open?`<p class="rp-figure"><strong class="tone" data-tone="${shape(open.net)}">${multiple(open.net)}</strong><span class="rp-side-tag">${signal.dir===1?'Buy':'Sell'} open</span></p>
      <p class="rp-line">Step to see how it ends.</p>`:
    closed?`<p class="rp-figure"><strong class="tone" data-tone="${shape(closed.net)}">${multiple(closed.net)}</strong><span class="rp-side-tag">${closed.sample?(closed.dir===1?'Sample buy':'Sample sell'):escape(ending(closed))}</span></p>
      <p class="rp-line">${closed.sample?'<span class="rp-wide">After costs. </span>Your turn: Buy or Sell.':(closed.dir===1?'Buy ':'Sell ')+'<b>'+show(closed.entry)+'</b> → <b>'+show(closed.exit)+'</b>'}</p>${closed.sample&&!ctx.replayTried?hint:''}`:
    `<p class="rp-figure"><strong class="rp-price">${show(last.c)}</strong><span class="tone" data-tone="${shape(model.change)}">${signed(model.change)}</span></p>
      <p class="rp-line">${done?'Session complete. Every candle is revealed.':'<b>No position.</b> Buy or Sell, then Step.'}</p>`
  const orders=done?`<button type="button" class="rp-go" data-action="restart" id="desk-restart">${icon('reset')}Start again</button>`:
    signal?`<button type="button" class="rp-go" data-action="close-trade" id="desk-close">${icon('close')}Close at next open</button>`:
    `<button type="button" class="rp-buy" id="desk-buy" data-action="buy">${icon('trend')}Buy</button>
      <button type="button" class="rp-sell" id="desk-sell" data-action="sell">${icon('drop')}Sell</button>`
  const {shown,counts,chosen}=windows(r.cursor,ctx.candles,narrow)
  const review=i=>`<button type="button" class="review-link" data-action="review-attempt" data-index="${i}">Review ${icon('right',14)}</button>`
  // Your trades, newest first, then the sample under them at review index -1.
  const sample=sampleOf(ctx,r)
  const list=[...r.history.map((x,i)=>[x,i]).reverse(),...sample?[[sample,-1]]:[]]
  const rows=list.slice(10*ctx.page,10*ctx.page+10).map(([x,i])=>tr([
    stamp(x.t)+(i<0?' · sample':''),direction(x.dir),show(x.entry),show(x.exit),resultBadge(x),multiple(x.net),review(i)
  ])).join('')
  const net=r.summary.n?multiple(r.summary.net):'Unscored'
  const pin=(name,inner='')=>`<span class="rp-pin ${name}">${inner}</span>`
  const handle=(key,label,range)=>`<div class="rp-pin rp-level rp-handle rp-${key}" data-level="${key}" role="slider" tabindex="0" aria-orientation="vertical" aria-label="${label}, drag up or down"
      aria-valuemin="${range.min}" aria-valuemax="${range.max}" aria-valuenow="${key==='stop'?ctx.practiceStop:ctx.practiceReward}"${model.rest?' hidden':''}><i></i><span>${label}</span><b></b><em></em></div>`
  // The trade that closed this step names its own stop and target where its
  // box ends; the R beside each is its distance from the fill in the
  // headline's unit of risk.
  const was=model.rest?model.closed:null
  // A stop the exit open gapped through names the price the trade left at,
  // with that R, so it never reads -1R beside a worse headline.
  const level=(key,label,value)=>{const r=was?levelR(was,value):NaN
    return `<span class="rp-pin rp-level rp-was rp-was-${key}" data-rp="was-${key}"${was?'':' hidden'}>${was?`<i></i><span>${label}</span><b>${show(value)}</b><em class="tone" data-tone="${shape(r)}">${multiple(r)}</em>`:''}</span>`}
  const hit=(key,name)=>was?.state!==key?[name,was?.[key]]:was.gapped?[name+' gapped',was.out]:[name+' hit',was[key]]
  const wasLevels=level('target',...hit('target','Target'))+level('stop',...hit('stop','Stop'))
  return `<section class="rp-stage practice-desk${ctx.lite?' rp-plain':''}" data-rpa="stage" data-state="${state}" data-tone="${tone(open?open.net:closed?closed.net:model.change)}">
    <div class="rp-scene" id="desk-scene"><svg width="100%" height="100%" aria-hidden="true"></svg></div>
    <div class="rp-result" data-rp="result">${figure}</div>
    <div class="rp-result rp-reading" aria-hidden="true"><p class="rp-figure"><strong></strong><span class="rp-side-tag"></span></p><p class="rp-line"></p></div>
    <div class="rp-labels" aria-hidden="true">${pin('rp-tick').repeat(TICKS)}${pin('rp-time').repeat(TIMES)}${pin('rp-rtick').repeat(2)}${pin('rp-rtitle')}
      ${pin('rp-level rp-now','<i></i><b></b><small></small>')}${pin('rp-level rp-entry','<i></i><span>Entry</span><b></b>')}
      ${wasLevels}${pin('rp-level rp-was rp-try rp-try-target')}${pin('rp-level rp-was rp-try rp-try-stop')}${pin('rp-hidden','<b>Hidden</b>')}${pin('rp-exit')}<span class="rp-ring"></span></div>
    ${handle('target','Target',REWARD)}${handle('stop','Stop',STOP)}
    <p class="rp-say" aria-live="polite"></p><p class="rp-say rp-floor-sum"></p>
    <div class="rp-bar" role="group" aria-label="Practice controls">
      <div class="rp-orders" data-rp="orders">${orders}</div>
      <div class="rp-transport">
        <button type="button" id="desk-play" data-action="play" data-rp="play" aria-pressed="${Boolean(ctx.playing)}" ${done?'disabled':''}>${icon(ctx.playing?'pause':'play')}<span class="rp-label">${ctx.playing?'Pause':'Play'}</span></button>
        <button type="button" id="desk-step" data-action="step" data-rpa="step" ${done?'disabled':''}>${icon('step')}<span class="rp-step"><b>Step</b><span data-rp="progress"><small>${r.cursor.toLocaleString('en-US')}/${market.bars.length.toLocaleString('en-US')}</small><i style="--at:${(100*r.cursor/market.bars.length).toFixed(2)}%"></i></span></span></button>
        <select id="speed" aria-label="Playback speed">${[1,2,5].map(x=>'<option '+(ctx.speed===x?'selected':'')+' value="'+x+'">'+x+'×</option>').join('')}</select>
        <button type="button" class="rp-chip" id="desk-plan" aria-expanded="false" aria-controls="rp-ticket" aria-label="Settings and how this works: stop ${ctx.practiceStop} bps, target ${ctx.practiceReward}R" title="Settings and how this works">
          ${icon('settings',18)}</button>
      </div>
    </div>
    <div class="rp-corner">
    <button type="button" class="rp-history" id="desk-history" data-rpa="history" aria-expanded="false" aria-controls="rp-log" aria-label="Practice history: ${r.history.length===1?'1 trade':r.history.length+' trades'}, net ${net}" ${r.history.length&&!(closed&&r.history.length===1)?'':'hidden'}>
      ${icon('history',17)}<span data-rp="net"><i>${r.history.length===1?'1 trade':r.history.length+' trades'}</i>${closed&&r.history.length===1?'':` <b class="${tone(r.summary.net)}">${net}</b>`}</span></button>
    </div>
    <div class="rp-sheet" id="rp-ticket" role="group" aria-label="Order settings" tabindex="-1" hidden>
      <div class="rp-head" data-rp="head"><h2>${done?'Session complete':signal?'Practice position':'Practice order'}</h2>
        <small>${done?'No more prices':signal?side+' · filled '+show(position.entry):'Fills at the next open'}</small></div>
      <div class="rp-plan" data-rpa="plan" ${signal||done?'hidden':''}>
        ${slider('practiceStop','Stop distance',STOP.min,STOP.max,STOP.step,ctx.practiceStop,' bps')}
        ${slider('practiceReward','Target',REWARD.min,REWARD.max,REWARD.step,ctx.practiceReward,'R')}
      </div>
      <dl class="rp-fills" data-rp="fills" ${signal?'':'hidden'}>${signal?[['Entry',show(position.entry)],['Stop',show(signal.stop)],['Target',show(signal.target)],['Last',show(last.c)]]
        .map(([name,value])=>'<div><dt>'+name+'</dt><dd>'+value+'</dd></div>').join(''):''}</dl>
      <label class="rp-window">Candles shown<select id="desk-window" data-rp="window" ${counts.length<2?'disabled':''}>${counts.map(n=>
        '<option value="'+n+'"'+(n===chosen?' selected':'')+'>Last '+Math.min(shown,n)+'</option>').join('')}</select></label>
      <button type="button" class="rp-restart" id="desk-reset" data-action="restart">${icon('reset')}Restart session</button>
      <div class="rp-more">
      <p class="desk-terms">${market.step?opts.spread+' bps spread':'Recorded spread'} · ${opts.slip} bps slip per side · ${opts.fee} bps fee · ${opts.minutes} min limit</p>
      <p>Each block is one revealed ${market.step?'candle':'tick'}: the body spans open to close, the thin rod high to low. The frosted glass covers later prices until you step.</p>
      <p>R is your risk: the distance from entry to stop. +1.5R means a gain of one and a half times that risk. Drag the Stop and Target tags or use the sliders. An order fills at the next open midpoint with the modeled costs above.</p>
      <p>Drag sideways over the candles to try this plan from an earlier close. It is scored on revealed candles only.</p>
      <p>Practice only. Fills are modeled, not executed.</p>
      </div>
    </div>
    <div class="rp-sheet practice-history" id="rp-log" role="group" aria-label="Practice history" tabindex="-1" hidden><div data-rp="log">
      <div class="rp-head"><h2>Practice history</h2><b class="${tone(r.summary.net)}">${r.summary.n?'Net '+net:net}</b></div>
      ${statsTable(['Time · UTC','Side','Mid entry','Mid exit','Outcome','Net','Review'],rows)}${pager(ctx,list.length)}
    </div></div>
    <p class="rp-when">${when}</p>
  </section>`
}
