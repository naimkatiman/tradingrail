import { landscape } from '../lib/landscape.js'
import { terrainScene } from './terrain.js'
import { relief, shore, exitOf, bandStep, delayUnit } from './lab-relief.js'
import { reader, verdict, costText, delayText, quantize, rounded, toneOf, cutLine, against, spokenWhatIf } from './lab-reading.js'
import { wallLevels } from './lab-labels.js'
import { KEY_STEP } from './lab-gesture.js'
import { readout } from './readout.js'
import { strategyControls } from './proof-view.js'
import { multiple, escape, icon, date } from './ui.js'

// The cost map: how much spread (or slippage) and entry delay the strategy
// absorbs before it stops making money. Every point of the map replays all
// signals at one cost and one delay; the marker is the costs being tested,
// and the headline is the exact replay at the marker, never a blend.
// The 49 replays of the grid and every exact reading depend on the data, the
// signals and every cost except the two being varied, so a re-render with the
// same inputs reuses them.
let memo=null,leave=null,sheetOpen=false,jump=''
const glyph={
  minus:'<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 12h12"/></svg>',
  plus:'<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 12h12M12 6v12"/></svg>'
}
function scenarios(ctx,r){
  const {spread,slip,delay,...fixed}=r.settings
  const axis=ctx.data.market.step?'spread':'slip'
  const key=JSON.stringify([fixed,axis==='spread'?slip:spread,ctx.controls.rule,ctx.controls.rule==='import'?0:[ctx.controls.length,ctx.controls.reward,ctx.controls.stopBps],r.inputs.length])
  if(memo?.data===ctx.data&&memo.key===key)return memo
  const grid=landscape(ctx.data.market,r.inputs,r.settings)
  memo={data:ctx.data,key,grid,read:grid.cells.length?reader({market:ctx.data.market,inputs:r.inputs,settings:r.settings,grid,current:r.summary}):null}
  return memo
}

// The map leaves with its view, also when the next view is the FX landing.
export function releaseLandscape(){
  leave?.()
  leave=null
}

export function mountLandscape(ctx,r,apply){
  releaseLandscape()
  const root=document.getElementById('cost-surface')
  if(!root)return
  const {grid,read,key}=scenarios(ctx,r)
  if(!grid.cells.some(p=>p.n)){
    root.innerHTML='<section class="panel"><p class="helper">'+escape(grid.reason||'These scenarios have no scored results.')+'</p></section>'+strategyControls(ctx)
    return
  }
  const axis=grid.axis,noun=axis==='spread'?'spread':'slippage'
  const cols=grid.columns.length,rows=grid.rows.length
  const colStep=grid.columns[1]-grid.columns[0],rowStep=grid.rows[1]-grid.rows[0],most=grid.columns.at(-1)
  const field=relief(grid.cells,cols,rows)
  // The flat map's contour step, named in the sheet.
  const step=bandStep(Math.max(0,field.high)-Math.min(0,field.low))
  const zero=shore(field,8,0)
  const known=field.value.filter((_,k)=>field.known[k])
  const exit=exitOf(field,zero)
  const everywhere=zero.length?null:known.every(n=>n>0)?'gain':known.every(n=>n<=0)?'loss':null
  const wait=delayUnit(grid.rows)
  const market=ctx.data.market,bars=market.bars
  const feed=market.step?(market.step%60000?market.step/1000+'s':market.step/60000+'m')+' candles':'tick quotes'
  const use={cost:quantize(r.settings[axis]),delay:r.settings.delay}
  const kept=ctx.scenarioIndex
  const mark=kept&&kept.key===key&&Number.isFinite(kept.cost)?{cost:kept.cost,delay:kept.delay}:{...use}
  const rule=document.getElementById('rule')?.selectedOptions[0]?.textContent||''
  // In visual order, top to bottom: the reading and its what-if with Use, the
  // map, then the bar with a stepper for each cost axis.
  root.innerHTML=`<section class="lab-stage${ctx.lite?' lab-plain':''}">
    <div class="lab-result">
      <div class="lab-read" role="status" aria-live="polite" aria-atomic="true">
        <p class="lab-figure"><strong id="lab-avg" class="tone"></strong><b>R <span>per signal</span></b></p>
        <p class="lab-say" id="lab-say"></p>
        <p class="lab-spoken" id="lab-spoken"></p>
        <p class="lab-note" id="lab-note" hidden></p>
      </div>
      <div class="lab-what" id="lab-what"><span class="lab-if">what if</span><b id="lab-diff" class="tone" aria-hidden="true"></b><span class="lab-vs" aria-hidden="true"><i id="lab-way">vs</i> <b id="lab-base"></b> in use</span><button class="lab-apply" id="lab-apply" type="button"><span>Use</span>${icon('arrow',17)}</button></div>
    </div>
    <div class="lab-scene" id="lab-probe" aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Enter"><svg class="lab-board" width="100%" height="100%" aria-hidden="true"></svg></div>
    <div class="lab-bar">
      <button class="lab-rules" id="lab-rules" type="button" aria-expanded="false" aria-controls="lab-sheet" aria-label="Strategy, data and how this map works">${icon('settings',20)}<span>${escape(rule||'Strategy')}</span></button>
      <div class="lab-step" role="group" aria-label="${axis==='spread'?'Spread cost':'Slippage'}">
        <button type="button" id="lab-cost-down" aria-label="Less ${noun}">${glyph.minus}</button>
        <p class="lab-wait"><span>${noun}</span><b id="lab-cost"></b></p>
        <button type="button" id="lab-cost-up" aria-label="More ${noun}">${glyph.plus}</button>
      </div>
      <div class="lab-step" role="group" aria-label="Entry delay">
        <button type="button" id="lab-wait-down" aria-label="Shorter entry delay">${glyph.minus}</button>
        <p class="lab-wait"><span>delay</span><b id="lab-wait"></b></p>
        <button type="button" id="lab-wait-up" aria-label="Longer entry delay">${glyph.plus}</button>
      </div>
    </div>
    <div class="lab-scrim" hidden></div>
    <div class="lab-sheet" id="lab-sheet" role="group" aria-label="Strategy and data" hidden>
      <div class="lab-sheet-head"><h2>Strategy</h2><button type="button" class="lab-close" id="lab-close" aria-label="Close">${icon('close',20)}</button></div>
      ${strategyControls(ctx)}
      <div class="lab-next">
        <button type="button" data-action="study" data-key="periods">${icon('history',20)}<span>Holdout<small>Earlier against later signals</small></span>${icon('arrow',16)}</button>
        <button type="button" data-action="study" data-key="paths">${icon('bars',20)}<span>Stress<small>1,000 resampled paths</small></span>${icon('arrow',16)}</button>
        <button type="button" data-scroll=".lab-below">${icon('chart',20)}<span>Results<small>Curve, costs and every signal</small></span>${icon('arrow',16)}</button>
      </div>
      <p class="lab-facts">${r.inputs.length} signals, ${r.rows.length} candidates on ${feed}<span>${date(bars[0].t)} to ${date(bars.at(-1).t)} · UTC</span></p>
      <details><summary>How this map works</summary>
        ${mapHelp(noun,step)}
      </details>
    </div>
  </section>`
  const q=s=>root.querySelector(s)
  const board=q('.lab-stage'),host=q('.lab-scene'),result=q('.lab-result'),sheet=q('#lab-sheet'),scrim=q('.lab-scrim')
  const commit=q('#lab-apply'),down=q('#lab-wait-down'),up=q('#lab-wait-up'),less=q('#lab-cost-down'),more=q('#lab-cost-up'),rules=q('#lab-rules'),live=q('.lab-read')
  const u=cost=>Math.min(cols-1,Math.max(0,cost/colStep)),v=delay=>Math.min(rows-1,Math.max(0,delay/rowStep))
  const row=()=>{const k=grid.rows.indexOf(mark.delay);return k>=0?k:Math.round(v(mark.delay))}
  // The levels engraved on the walls, down to the round level the block stands on.
  const levels=wallLevels(field.low,field.high,multiple)
  let scrubbing=false,hover=null,scene=null,limit=null
  const name=axis==='spread'?'spread':'slippage'
  const names=[name+' (bps)','delay ('+wait+')'],short=[name,'delay']
  const delays=grid.rows.map(n=>wait==='min'?n/60:n)
  // The break-even line, coarse, for the tags to keep off.
  const line=shore(field,2,0)

  // The headline is the exact result at the marker, the sentence the limits
  // through it: the cost at which its delay stops making money, and the
  // delay at which its cost does. Both come from verdict(), one function of
  // the marker, so a point reads the same held, dragged or released. The map
  // draws the room left on each axis as a dimension line with the same numbers.
  let said=null
  function refresh(full){
    const s=verdict(read,grid,mark,use,{noun})
    said=s
    const avg=q('#lab-avg'),scored=s.avg!=null
    avg.textContent=scored?multiple(rounded(s.avg)).slice(0,-1):'No result'
    avg.dataset.tone=s.tone
    result.dataset.tone=s.tone
    limit=s.cost
    q('#lab-say').textContent=s.say
    // A marker away from the costs in use is a what-if: the difference from
    // the result in use, as printed, and Use beside it. Its line keeps its
    // room when empty, so the map below is fitted once and nothing moves.
    const what=q('#lab-what'),diff=q('#lab-diff'),on=!(s.here||s.base==null)
    what.classList.toggle('on',on)
    // The change as a size and a direction ('0.48R below +0.36R in use'), never a signed second result.
    const sign=s.diff==null?'flat':s.diff>0?'gain':s.diff<0?'loss':'flat',way=against(s.diff)
    diff.textContent=way?way.amount:''
    diff.dataset.tone=sign
    q('#lab-way').textContent=way?way.word:'vs'
    q('#lab-base').textContent=s.base==null?'':multiple(rounded(s.base))
    q('#lab-spoken').textContent=on?spokenWhatIf(s.diff,s.base):''
    const note=q('#lab-note'),few=s.n>0&&s.n<30
    note.hidden=!few
    note.textContent=few?'Small sample: '+s.n+' scored signals':''
    q('#lab-wait').innerHTML=parts(delayText(mark.delay))
    q('#lab-cost').innerHTML=parts(costText(mark.cost))
    const j=row()
    down.setAttribute('aria-disabled',String(j<=0&&mark.delay<=grid.rows[0]))
    up.setAttribute('aria-disabled',String(j>=rows-1))
    less.setAttribute('aria-disabled',String(mark.cost<=0))
    more.setAttribute('aria-disabled',String(mark.cost>=most))
    commit.setAttribute('aria-disabled',String(!on||!scored))
    commit.setAttribute('aria-label','Use '+costText(mark.cost)+' '+noun+' and '+delayText(mark.delay)+' delay in the results below')
    ctx.scenarioIndex={key,cost:mark.cost,delay:mark.delay}
    const bead=limit.state==='cross'?u((limit.last+limit.first)/2):null
    const c=s.spans.cost,d=s.spans.delay
    const spans={cost:c&&{a:u(c.from),b:u(c.to),text:c.text,tone:c.tone},delay:d&&{a:v(d.from),b:v(d.to),text:d.text,tone:d.tone}}
    scene?.mark({u:u(mark.cost),v:v(mark.delay)})
    scene?.show({bead,spans,cut:cutOf(),ghost:s.here?null:{u:u(use.cost),v:v(use.delay)},text:words()})
    if(full&&!scrubbing)scene?.sync?.()
  }
  // The marked delay across the costs, for the flat map's strip.
  const cutOf=()=>cutLine(read,grid.columns,mark,limit).map(p=>({u:u(p.cost),r:p.avg}))
  // The marked delay's measured row, or null between rows with its exact value for its own tick.
  function words(){
    const k=grid.rows.indexOf(mark.delay)
    return {cols,rows,columns:grid.columns,delays,names,short,exit,everywhere,levels,zero:line,
      mark:{row:k>=0?k:null,delay:k>=0?'':String(Math.round((wait==='min'?mark.delay/60:mark.delay)*100)/100)},
      hover:hover?{text:hover.text,tone:hover.tone}:null}
  }
  function pick(cost,delay,full){
    const c=quantize(Math.min(most,Math.max(0,cost)))
    if(c===mark.cost&&delay===mark.delay)return
    mark.cost=c
    mark.delay=delay
    refresh(full)
  }
  const handlers={
    label:'Costs to test. Left and right change the '+noun+', up and down the entry delay, Enter uses them.',
    where:()=>({u:u(mark.cost),v:v(mark.delay)}),
    most:()=>most,
    cost:()=>Math.min(most,mark.cost),
    pickCost(cost){pick(cost,mark.delay,!scrubbing)},
    pickGrid(pu,pv){pick(pu*colStep,pv==null?mark.delay:grid.rows[Math.round(pv)],!scrubbing)},
    quiet(on){live.setAttribute('aria-live',on?'off':'polite')},
    grip(on){scrubbing=on;scene?.grip(on);if(on)preview(null)},
    settle(){refresh(true)},
    // The finger-held chip reads the same verdict as the headline, in two
    // short lines, so it covers as little of the map as it can.
    read(){
      const s=said||verdict(read,grid,mark,use,{noun})
      return {what:costText(mark.cost)+' · '+delayText(mark.delay),value:s.avg==null?'No scored signals':multiple(rounded(s.avg)),
        money:'',sign:s.avg==null?0:rounded(s.avg)}
    },
    preview
  }
  // A hover names the point under the pointer. It never moves the marker.
  function preview(at){
    if(!at){if(hover){hover=null;scene?.show({hover:null,text:words()})}return}
    const cost=quantize(at.u*colStep),delay=grid.rows[Math.round(at.v)],p=read.at(cost,delay)
    hover={u:u(cost),v:v(delay),text:(p.avg==null?'No result':multiple(rounded(p.avg)))+' · '+costText(cost)+' · '+delayText(delay),tone:toneOf(p.avg)}
    scene?.show({hover:{u:hover.u,v:hover.v},text:words()})
  }
  // The headline is written before the stage measures it, so the map is fitted
  // under the words it will show, whichever way the view was opened.
  refresh(false)
  scene=terrainScene(host,ctx.lite,{result,bar:q('.lab-bar')},handlers)
  scene.set({field,levels,step})
  refresh(true)

  // Delay steps through the measured rows; the marker keeps its cost. A step
  // from a key or a stepper is not a finger's reading: the chip goes, so it
  // never shows the costs from before the step.
  const stepDelay=d=>{
    readout().hide()
    const j=row(),next=Math.min(rows-1,Math.max(0,(grid.rows.includes(mark.delay)?j:d>0?Math.floor(v(mark.delay)):Math.ceil(v(mark.delay)))+d))
    if(grid.rows[next]!==mark.delay){preview(null);pick(mark.cost,grid.rows[next],true)}
  }
  // Spread steps to the next half bps, as the arrow keys on the map do; the marker keeps its delay.
  const stepCost=d=>{
    readout().hide()
    const half=Math.round(mark.cost/KEY_STEP*1e6)/1e6,next=(d>0?Math.floor(half)+1:Math.ceil(half)-1)*KEY_STEP
    preview(null);pick(next,mark.delay,true)
  }
  down.onclick=()=>stepDelay(-1)
  up.onclick=()=>stepDelay(1)
  less.onclick=()=>stepCost(-1)
  more.onclick=()=>stepCost(1)
  const take=from=>{if(commit.getAttribute('aria-disabled')!=='true')apply({...r.settings,[axis]:mark.cost,delay:mark.delay},from)}
  commit.onclick=()=>take('lab-apply')
  // On the map: up and down step the delay, Enter uses the marked costs.
  board.addEventListener('keydown',event=>{
    if(event.target!==host||event.altKey||event.ctrlKey||event.metaKey)return
    if(event.key==='ArrowUp'||event.key==='ArrowDown'){event.preventDefault();event.stopPropagation();stepDelay(event.key==='ArrowUp'?1:-1)}
    else if(event.key==='Enter'){event.preventDefault();take('lab-probe')}
  },true)

  // One sheet: the strategy, the data and how the map works. Escape, Close or
  // a press outside it closes it, and that press does nothing else.
  function open(on,focus){
    sheet.hidden=!on
    scrim.hidden=!on
    rules.setAttribute('aria-expanded',String(on))
    sheetOpen=on
    board.classList.toggle('lab-open',on)
    if(on&&focus)sheet.querySelector('select,input,button:not(.lab-close),summary')?.focus({preventScroll:true})
    if(!on&&focus&&(sheet.contains(document.activeElement)||document.activeElement===document.body))rules.focus({preventScroll:true})
  }
  rules.onclick=()=>open(sheet.hidden,true)
  q('#lab-close').onclick=()=>open(false,true)
  scrim.addEventListener('pointerdown',event=>{event.preventDefault();open(false,false)})
  scrim.addEventListener('click',event=>event.preventDefault())
  board.addEventListener('keydown',event=>{
    if(event.key!=='Escape'||sheet.hidden)return
    event.stopPropagation()
    open(false,true)
  })
  // A jump to a pane below re-renders the page first, then scrolls there.
  board.addEventListener('click',event=>{
    const to=event.target.closest('[data-action=study]')
    if(to){jump='#mode-'+to.dataset.key;sheetOpen=false}
    const far=event.target.closest('[data-scroll]')
    if(far){open(false,false);reach(far.dataset.scroll)}
  })
  if(sheetOpen)open(true,false)
  if(jump){reach(jump);jump=''}
  leave=()=>{scene.destroy();scene=null}
}

// A stepper's value as number and unit, so a narrow bar can set one over the other.
function parts(text){
  const at=text.indexOf(' ')
  return '<span>'+escape(text.slice(0,at))+'</span> <small>'+escape(text.slice(at+1))+'</small>'
}

function reach(target){
  const node=document.querySelector(target)
  if(!node)return
  const calm=matchMedia('(prefers-reduced-motion: reduce)').matches
  node.scrollIntoView({block:target==='.lab-below'?'start':'center',behavior:calm?'auto':'smooth'})
}

// The sheet's 'How this map works': what every mark on either map means.
// step is the flat map's contour step in R.
export function mapHelp(noun,step){
  return `<p>Each point replays every signal at one ${noun} and one entry delay. Height and colour are the average result per signal in R, where 1R is the planned risk of one trade. Green ground made money, terracotta ground lost it, and the white line between them is break-even. In 3D the front wall is the cut at no delay, numbered in R, and each dark line across the ground is one tested delay. The flat map draws the same heights in the strip under it: every tested delay across the costs, numbered in R, with the marked delay bold. Its thin lines on the ground join equal results, ${multiple(step,false)} apart.</p>
        <p>The marker is the costs being tested. Its result is an exact replay, not a blend of the points around it. Each limit in the sentence is measured along one axis through the marker, with the other cost held. Use copies its ${noun} and delay into the results below. Fills are modeled from quotes; broker fills are unverified. Tuning costs or rules after seeing a result makes it exploratory.</p>`
}

export function landscapeSlot(){
  return '<div id="cost-surface"></div>'
}
