import { polarity } from '../lib/levels.js'
import { exposures } from '../lib/reference.js'
import { windowChart, periodScene, headline } from './reference-chart.js'
import { windowTable } from './reference-table.js'
import { spaceTools, connectSpace } from './space.js'
import { periods, span, reached, horizons, ceilingOf, keepEnd, percent, countLine, tally, limitValue } from './reference-windows.js'
import { control, icon, mirror } from './ui.js'

const pairs=['EUR/USD','USD/MYR','USD/JPY','GBP/USD','EUR/MYR']
const options={pair:pairs[0],units:10000,side:1,steps:5,limit:1,end:'',deep:false,view:{}}
const date=d=>new Date(d+'T00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'})
const day=d=>date(d)+' '+d.slice(0,4)
const signed=(n,dp=2)=>n.toLocaleString('en-US',{signDisplay:'exceptZero',minimumFractionDigits:dp,maximumFractionDigits:dp}).replace('-','−')
const source='https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html'
const link=`<a href="${source}" target="_blank" rel="noopener noreferrer">European Central Bank ${icon('arrow',14)}</a>`
const marks=['Worst','Best','Latest'],presets=[.5,1,2]
const days=n=>n===1?'1 day':n+' days'

// FX exposure: what one position did over every holding window in the ECB
// sample. The change is the headline, every window is a bar, and the position,
// the loss limit and the broker spread check stand beside them.
export function mountMarket(el,lite,save){
  const data=document.querySelector('#ecb-fixings')
  if(!(data instanceof HTMLTemplateElement))throw Error('Missing ECB observations')
  const rows=JSON.parse(data.content.textContent)
  const last=rows.at(-1)[0],dates=rows.map(row=>row[0])
  const age=(Date.now()-Date.parse(last))/86400000
  const state=age>5?'ECB older snapshot':data.dataset.mode==='feed'?'ECB reference':'ECB snapshot'
  const named=age>5?'ECB rates, older copy':'ECB daily rates'
  const unit=n=>n.toLocaleString('en-US')
  const fx=options
  function rate(n){return n.toFixed(fx.pair.endsWith('JPY')?3:5)}
  el.innerHTML=`<section class="fx-stage">
    <div class="fx-main">
      <div class="sp-head">
        <div class="fx-result" role="status" aria-live="polite" aria-atomic="true">
          <p class="sp-label" id="fx-say"></p>
          <div class="sp-figure"><strong id="fx-pnl">0.00</strong><p class="sp-side"><b id="fx-quote"></b><b class="tone" id="fx-pct">0%</b></p></div>
          <p class="fx-line"><span id="fx-when"></span><span id="fx-rates"></span></p>
          <p class="fx-pinned" id="fx-pinned" hidden></p>
        </div>
        ${lite?'':`<div class="segmented" role="group" aria-label="Chart"><button type="button" data-deep="">By date</button><button type="button" data-deep="1">3D by period</button></div>`}
      </div>
      <div class="fx-periods" role="group" aria-label="Holding period, with each period's change for the shown end date">${periods.map(n=>`<button type="button" data-fx="steps" value="${n}"><span>${days(n)}</span><b class="tone"></b></button>`).join('')}</div>
      <button type="button" class="step fx-expand" aria-pressed="false" aria-label="Show the chart full screen" title="Full screen">${icon('expand',16)}</button>
      <div class="fx-chart"></div>
      <div class="fx-compare" role="group" aria-label="The same window for five pairs">${pairs.map(p=>`<button type="button" data-pair="${p}"><span>${p}</span><b class="tone"></b></button>`).join('')}</div>
      <div class="fx-reader">
        <div class="sp-steps"><button type="button" class="step" data-move="-1" aria-label="Previous window">${icon('left',16)}</button><button type="button" class="step" data-move="1" aria-label="Next window">${icon('right',16)}</button></div>
        <button type="button" class="step fx-pin" aria-pressed="false" aria-label="Pin this window to compare others with it" title="Pin">${icon('target',16)}</button>
        <div class="fx-jumps" role="group" aria-label="Jump to a window">${[0,1,2].map(k=>`<button type="button" data-fx="jump" value="${k}"></button>`).join('')}</div>
      </div>
      <p class="fx-origin">${icon('info',16)}<span><b>${named}</b> to ${day(last)}. Research only. Past changes cannot predict future ones.</span></p>
    </div>
    <section class="fx-panel" aria-labelledby="fx-panel-title">
      <div class="card-head"><h2 id="fx-panel-title">Position</h2></div>
      <div class="fx-field"><label for="fx-pair">Pair</label><select id="fx-pair">${pairs.map(p=>`<option>${p}</option>`).join('')}</select></div>
      <div class="fx-field"><span id="fx-side-label">Side</span><div class="segmented" role="group" aria-labelledby="fx-side-label"><button type="button" data-fx="side" value="1">Long</button><button type="button" data-fx="side" value="-1">Short</button></div></div>
      <div class="fx-field fx-amount"><label for="fx-units">Size in <span id="fx-base"></span></label>
        <div><button type="button" class="step" data-size="0.5" aria-label="Halve position">½</button><input id="fx-units" type="number" inputmode="numeric" required min="1" max="100000000" step="1" value="${fx.units}"><button type="button" class="step" data-size="2" aria-label="Double position">2×</button></div>
        <small id="fx-error" role="alert" hidden>Enter 1 to 100,000,000 whole units.</small>
      </div>
      <div class="fx-limit">
        ${control({id:'fx-limit',label:'Loss limit',min:.1,max:5,step:.1,value:fx.limit,unit:'%'})}
        <div class="presets" role="group" aria-label="Loss limit presets">${presets.map(p=>`<button type="button" data-limit="${p}">${p}%</button>`).join('')}</div>
        <p class="fx-count"><i aria-hidden="true"></i><span id="fx-tally"></span></p><small id="fx-count"></small>
      </div>
      <div class="fx-next">
        <button type="button" data-action="spread-review">${icon('chart',20)}<span>Check my broker spread</span>${icon('arrow',16)}</button>
        <button type="button" data-action="review-file">${icon('journal',20)}<span>Review my trades</span>${icon('arrow',16)}</button>
        <button type="button" id="fx-save">${icon('export',20)}<span>Download CSV<small id="fx-file"></small></span>${icon('arrow',16)}</button>
      </div>
      <p class="fx-attribution">Free daily rates from the ${link}<span>${day(rows[0][0])} to ${day(last)} · ${state}</span></p>
      <details class="model-more"><summary>How this works ${icon('down',15)}</summary>
        <p class="helper">Each bar is one holding window. By date, it stands on the window's last ECB publication day; under Best to worst the same windows stand ranked. Its height is the change over that window: gains rise from the zero line and losses hang below it. Each holding period is drawn on its own scale, fitted to its windows and the loss limit. The period buttons show each period's change for the window ending on the shown day. Drag the limit line, or type the limit: the part of a bar below it turns dark, and the count describes this sample only. Holidays and weekends may lengthen a window. TradingRail calculates cross rates from same-day euro references and compares overlapping windows. Long uses end minus start, short reverses it. Quote currency change equals that difference times base units. Percentages use the starting rate.</p>
        <p class="helper">These are historical reference values. Actual trading costs, execution prices and leverage are excluded. “Worst” selects the lowest observed change in this sample. Losses can exceed it.</p>
      </details>
    </section>
  </section>
  <section class="fx-below" aria-labelledby="fx-below-title"></section>`
  const q=s=>el.querySelector(s),all=s=>Array.from(el.querySelectorAll(s))
  const write=(id,value)=>{q('#fx-'+id).textContent=value}
  const units=q('#fx-units'),result=q('.fx-result'),place=q('.fx-chart'),pair=q('#fx-pair'),limit=q('#fx-limit'),field=q('#num-fx-limit')
  const jump=all('[data-fx="jump"]'),sizes=all('[data-size]'),chips=all('[data-fx="steps"]'),moves=all('[data-move]')
  const table=windowTable(q('.fx-below'))
  // The shown window for each of the five pairs: same side, period and end date, as a change in
  // percent so pairs with different quote currencies compare. One pass per period and side.
  const compare=all('[data-pair]'),others=new Map()
  function compareAt(end){
    const key=fx.steps+':'+fx.side
    if(!others.has(key))others.set(key,new Map(pairs.map(p=>[p,new Map(exposures(rows,p,1,fx.steps,fx.side).map(w=>[w.end,w.change]))])))
    const byPair=others.get(key)
    for(const b of compare){
      const v=byPair.get(b.dataset.pair).get(end),out=b.querySelector('b')
      out.textContent=Number.isFinite(v)?signed(v*100)+'%':'n/a'
      out.dataset.tone=Number.isFinite(v)?polarity(v).tone:'flat'
      b.setAttribute('aria-pressed',String(b.dataset.pair===fx.pair))
      b.setAttribute('aria-label',b.dataset.pair+', '+(fx.side===1?'long':'short')+', '+(Number.isFinite(v)?signed(v*100)+'%':'no window')+' over the same '+days(fx.steps)+' to '+date(end))
    }
  }
  pair.value=fx.pair
  let span_=null,windows=[],indices=[],current=-1,ceiling=1,scene=null,draw=null
  // The headline and every period button state the shown window: the
  // selection, or the window under a resting pointer.
  function show(i){
    const p=windows[i]
    if(!p)return
    const pct=q('#fx-pct')
    write('pnl',signed(p.pnl))
    pct.textContent=signed(p.change*100)+'%'
    pct.dataset.tone=polarity(p.pnl).tone
    write('say',fx.steps+'-day change, '+(fx.side===1?'long ':'short ')+unit(fx.units)+' '+fx.pair.slice(0,3))
    write('when',span(p.start,p.end))
    write('rates',fx.pair+' '+rate(p.from)+' → '+rate(p.to))
    result.classList.toggle('loss',p.pnl<0)
    result.classList.toggle('gain',p.pnl>0)
    compareAt(p.end)
    pinLine(p)
    const slot=i+fx.steps
    for(const b of chips){
      const n=+b.value,v=span_.bySlot[n][slot],out=b.querySelector('b')
      out.textContent=Number.isFinite(v)?signed(v*100)+'%':'n/a'
      out.dataset.tone=Number.isFinite(v)?polarity(v).tone:'flat'
      b.setAttribute('aria-label',days(n)+', '+(Number.isFinite(v)?signed(v*100)+'%':'no window ending '+date(windows[i].end)))
    }
  }
  function point(i){
    const p=windows[i]
    if(!p)return
    current=i
    fx.end=p.end
    show(i)
    jump.forEach((b,k)=>b.setAttribute('aria-pressed',String(i===indices[k])))
    for(const b of moves){const to=i+Number(b.dataset.move);b.disabled=to<0||to>=windows.length}
    scene?.point(i,fx.steps+' days, '+span(p.start,p.end)+', '+signed(p.change*100)+'%, '+signed(p.pnl)+' '+fx.pair.slice(-3))
    draw?.()
  }
  // A preview never changes the selection: the selection comes back after it.
  const {quiet,preview}=headline(result,show,()=>current)
  function mount(){
    scene?.destroy()
    scene=draw=null
    const deep=fx.deep&&!lite
    for(const b of all('[data-deep]'))b.setAttribute('aria-pressed',String(Boolean(b.dataset.deep)===deep))
    if(!deep){
      place.innerHTML='<div class="fx-plot"><svg width="100%" height="100%" aria-hidden="true"></svg></div><button type="button" class="fx-knob" role="slider" aria-orientation="vertical" aria-label="Loss limit on the chart" aria-valuemin="0.1"><b></b></button>'
      scene=windowChart(place.querySelector('.fx-plot'),place.querySelector('.fx-knob'),{select:point,preview,quiet,current:()=>current,limit:setLimit,ceiling:()=>ceiling})
      feed()
      return
    }
    place.innerHTML='<div class="space" tabindex="0" role="group" aria-label="Change by window end date for each holding period. Left and right move the end date, up and down the holding period."></div>'+spaceTools('fx-turn','Depth is the holding period. Tap a curve to read it.')
    draw=connectSpace(place.querySelector('.space'),{tools:place.querySelector('.space-tools'),state:fx.view,pad:{left:62,right:86},
      paint:view=>periodScene(view,{periods,bySlot:span_.bySlot,dates,steps:fx.steps,slot:current+fx.steps,limit:fx.limit/100}),
      select:([n,slot])=>{fx.end=dates[slot];n===fx.steps?point(slot-n):period(n)},
      move:key=>{
        const at=periods.indexOf(fx.steps),n=periods[at+(key==='ArrowUp'?1:key==='ArrowDown'?-1:0)]
        if(key==='ArrowUp'||key==='ArrowDown'){if(n)period(n)}
        else point(key==='Home'?0:key==='End'?windows.length-1:Math.max(0,Math.min(windows.length-1,current+(key==='ArrowRight'?1:-1))))
      }})
  }
  const feed=()=>scene?.set({values:windows.map(p=>p.change),steps:fx.steps,dates,limit:fx.limit/100,indices})
  // The limit changes the count and the colours. No window is recalculated.
  function count(){
    const size=windows.length,hits=windows.filter(p=>reached(p,fx.limit)).length
    q('#fx-tally').innerHTML=countLine(hits,size,fx.limit)
    write('count',tally(hits,size,fx.limit))
    limit.max=field.max=String(ceiling)
    limit.value=String(fx.limit)
    mirror(limit)
    for(const b of all('[data-limit]')){b.disabled=+b.dataset.limit>ceiling;b.setAttribute('aria-pressed',String(+b.dataset.limit===fx.limit))}
    scene?.limit(fx.limit/100,percent(fx.limit),limitValue(hits,size,fx.limit))
    draw?.()
    table.limit(fx.limit)
  }
  function setLimit(value){
    const next=Math.round(Math.max(.1,Math.min(ceiling,value))*10)/10
    if(next===fx.limit)return
    fx.limit=next
    count()
  }
  function update(){
    const valid=units.validity.valid
    q('#fx-error').hidden=valid
    units.setAttribute('aria-invalid',String(!valid))
    q('.fx-main').classList.toggle('fx-invalid',!valid)
    q('#fx-save').disabled=!valid
    if(!valid)return
    fx.units=units.valueAsNumber
    sizes[0].disabled=fx.units<2
    sizes[1].disabled=fx.units>50000000
    span_=horizons(rows,fx.pair,fx.units,fx.side)
    windows=span_.all[fx.steps]
    indices=[windows.reduce((j,p,i)=>p.pnl<windows[j].pnl?i:j,0),windows.reduce((j,p,i)=>p.pnl>windows[j].pnl?i:j,0),windows.length-1]
    write('base',fx.pair.slice(0,3))
    write('quote',fx.pair.slice(-3))
    write('file',fx.pair+' · '+unit(fx.units)+' units')
    for(const b of all('[data-fx=steps],[data-fx=side]'))b.setAttribute('aria-pressed',String(+b.value===fx[b.dataset.fx]))
    for(const [j,b] of jump.entries()){
      const p=windows[indices[j]]
      b.innerHTML='<span>'+marks[j]+'</span><b class="tone" data-tone="'+polarity(p.pnl).tone+'">'+signed(p.change*100)+'%</b>'
      b.setAttribute('aria-label',marks[j]+' window, '+span(p.start,p.end)+', '+signed(p.pnl)+' '+fx.pair.slice(-3))
    }
    // The limit reaches as deep as the deepest loss of any period.
    ceiling=ceilingOf(span_.deepest)
    fx.limit=Math.min(fx.limit,ceiling)
    table.set(windows,{quote:fx.pair.slice(-3),limit:fx.limit,span})
    current=-1
    feed()
    count()
    // The same end date in the new period, or the nearest window to it.
    // A first visit opens on the latest window.
    point(keepEnd(windows,fx.end))
  }
  const period=n=>{if(n!==fx.steps){fx.steps=n;update()}}
  limit.oninput=()=>setLimit(+limit.value)
  units.oninput=()=>update()
  pair.onchange=()=>{fx.pair=pair.value;update()}
  // Pin one window and every other window reads against it: the pinned window keeps its pair,
  // side, size and period, so the difference is between two real positions.
  let pinned=null
  const pinButton=q('.fx-pin'),pinOut=q('#fx-pinned')
  function pinLine(p){
    if(!pinned){pinOut.hidden=true;return}
    pinOut.hidden=false
    const same=pinned.pair===fx.pair&&pinned.steps===fx.steps&&pinned.side===fx.side&&pinned.units===fx.units&&pinned.end===p.end
    const label=`Pinned ${pinned.pair} ${days(pinned.steps)}, ${span(pinned.start,pinned.end)}: ${signed(pinned.change*100)}%`
    const gap=(p.change-pinned.change)*100
    pinOut.innerHTML=`<b>${label}</b>${same?' · the window shown':` · shown is ${Math.abs(gap).toFixed(2)} percentage point${Math.abs(gap).toFixed(2)==='1.00'?'':'s'} ${gap>=0?'better':'worse'}`} <button type="button" data-unpin>Unpin</button>`
    pinOut.querySelector('[data-unpin]').onclick=()=>pin(null)
  }
  function pin(p){
    pinned=p?{...p,pair:fx.pair,steps:fx.steps,side:fx.side,units:fx.units}:null
    pinButton.setAttribute('aria-pressed',String(Boolean(pinned)))
    pinButton.setAttribute('aria-label',pinned?'Unpin the pinned window':'Pin this window to compare others with it')
    if(windows[current])pinLine(windows[current])
  }
  pinButton.onclick=()=>pin(pinned?null:windows[current])
  for(const b of compare)b.onclick=()=>{if(b.dataset.pair!==fx.pair){fx.pair=pair.value=b.dataset.pair;update()}}
  for(const b of all('[data-limit]'))b.onclick=()=>setLimit(+b.dataset.limit)
  sizes.forEach(b=>b.onclick=()=>{units.value=String(Math.floor(fx.units*Number(b.dataset.size)));update();if(b.disabled)units.focus({preventScroll:true})})
  jump.forEach((b,i)=>b.onclick=()=>point(indices[i]))
  for(const b of moves)b.onclick=()=>{point(current+Number(b.dataset.move));if(b.disabled)moves.find(x=>x!==b).focus({preventScroll:true})}
  for(const b of chips)b.onclick=()=>period(+b.value)
  // Full chart: the result, periods, chart and window steps fill the screen, which on a phone
  // gives the bars room to read. The browser's own full screen and a landscape turn are asked for
  // where offered; the layout works without them, as on an iPhone.
  const main=q('.fx-main'),expand=q('.fx-expand')
  function full(on){
    main.classList.toggle('fx-full',on)
    document.documentElement.classList.toggle('fx-locked',on)
    expand.setAttribute('aria-pressed',String(on))
    expand.setAttribute('aria-label',on?'Close the full-screen chart':'Show the chart full screen')
    expand.innerHTML=icon(on?'close':'expand',16)
    if(on){
      main.requestFullscreen?.().then(()=>screen.orientation?.lock?.('landscape')).catch(()=>{})
    }else{
      if(document.fullscreenElement===main)document.exitFullscreen?.().catch(()=>{})
      try{screen.orientation?.unlock?.()}catch{}
    }
  }
  expand.onclick=()=>full(!main.classList.contains('fx-full'))
  main.addEventListener('keydown',e=>{if(e.key==='Escape'&&main.classList.contains('fx-full'))full(false)})
  document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement&&main.isConnected&&main.classList.contains('fx-full'))full(false)})
  for(const b of all('[data-fx=side]'))b.onclick=()=>{if(+b.value!==fx.side){fx.side=+b.value;update()}}
  for(const b of all('[data-deep]'))b.onclick=()=>{fx.deep=Boolean(b.dataset.deep);mount();count();point(current)}
  q('#fx-save').onclick=()=>{
    const csv=['source,pair,side,base_units,intervals,start,end,start_rate,end_rate,change_percent,change_in_'+fx.pair.slice(-3)+',loss_threshold_pct,reached',
      ...windows.map(p=>['ECB (TradingRail calculations)',fx.pair,fx.side===1?'long':'short',fx.units,fx.steps,p.start,p.end,p.from,p.to,(p.change*100).toFixed(6),p.pnl.toFixed(4),fx.limit,reached(p,fx.limit)?'yes':'no'].join(','))]
    save('tradingrail-'+fx.pair.replace('/','')+'-'+last+'.csv',csv.join('\r\n'),'text/csv')
  }
  update()
  mount()
  count()
  point(current)
  return ()=>{
    table.release()
    scene?.destroy()
  }
}
