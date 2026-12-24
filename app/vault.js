import { amount, percent, exact, day, time, icon } from './ui.js'
import { noCurrency } from './trade-review.js'
import { flatVault } from './risk-flat.js'
import { spaceTools, connectSpace } from './space.js'
import { selectedEpisode, episodeSheet, recoveryWords, declineScene, SHOWN } from './recovery.js'

// lib/recovery.js counts a drawdown of 1e-12 or less as back at the peak.
// The headline, the labels and the side panel use the same tolerance, so floating
// point residue never reads as "-0.0% below peak".
const AT_PEAK=1e-12
export const settled=dd=>dd==null?null:dd<=AT_PEAK?0:dd

// The snapshots behind the marks: the largest open loss, the deepest drawdown
// below the adjusted peak, the largest cash flow and the latest snapshot.
export function extremes(points,rows) {
  let min=0,max=0,loss=0,drawdown=0,flow=0
  for(let i=0;i<points.length;i++) {
    const x=points[i]
    min=Math.min(min,x.equity,x.balance)
    max=Math.max(max,x.equity,x.balance)
    if(rows[i].floating>rows[loss].floating)loss=i
    if((settled(rows[i].dd)??0)>(settled(rows[drawdown].dd)??0))drawdown=i
    if(Math.abs(x.flow)>Math.abs(points[flow].flow))flow=i
  }
  const latest=points.length-1
  return {min,max,loss:rows[loss].floating?loss:null,drawdown:settled(rows[drawdown].dd)?drawdown:null,flow:points[flow].flow?flow:null,latest}
}

const DAY=86400000
const month=new Intl.DateTimeFormat('en-GB',{month:'short',year:'numeric',timeZone:'UTC'})
// Calendar periods for the time axis: UTC days, weeks from Monday, months, years.
const periods=[
  {key:t=>Math.floor(t/DAY),text:day},
  {key:t=>Math.floor((t/DAY+3)/7),text:day},
  {key:t=>{const d=new Date(t);return d.getUTCFullYear()*12+d.getUTCMonth()},text:t=>month.format(t)},
  {key:t=>new Date(t).getUTCFullYear(),text:t=>String(new Date(t).getUTCFullYear())}
]
const starts=(times,key)=>{
  const out=[]
  for(let i=1;i<times.length;i++)if(key(times[i])!==key(times[i-1]))out.push(i)
  return out
}
// Notches where a period begins (at most 60), and dated labels in priority
// order (the first snapshot, the last label, then the rest) for a wide and a
// narrow layout. Labels step through whole periods so their spacing is even.
export function timeAxis(times){
  const n=times.length
  const lists=periods.map(p=>starts(times,p.key))
  const fine=Math.max(0,lists.findIndex(list=>list.length<=60))
  const labels=most=>{
    const k=Math.max(fine,lists.findIndex(list=>list.length+1<=most*3))
    const p=k<0?periods.length-1:k,list=lists[p]
    const stride=Math.max(1,Math.ceil((list.length+1)/most))
    const near=n/(most*2.2)
    const picked=list.filter((i,j)=>(j+1)%stride===0||list.length<most).filter(i=>i>=near)
    const out=[0,...picked]
    const order=[out[0],...(out.length>1?[out.at(-1)]:[]),...out.slice(1,-1)]
    return order.map(i=>({i,text:periods[p].text(times[i])}))
  }
  const wide=labels(8),narrow=labels(4),major=new Set(wide.map(l=>l.i))
  return {ticks:(lists[fine]||[]).slice(0,60).map(i=>({i,major:major.has(i)})),labels:{wide,narrow}}
}

// Signed at the precision shown: a figure that rounds to zero carries no sign (and so no gain or loss colour), a gain a plus.
const signedAt=show=>n=>{const s=show(Math.abs(n));return Number.isFinite(n)&&/[1-9]/.test(s)?(n<0?'-':'+')+s:s}
const signed=signedAt(amount),share=signedAt(percent)
const printed=text=>/[1-9]/.test(text)
// The stepper's own words: the snapshot it is on, so its arrows plainly step snapshots.
export const counter=(i,n)=>(i+1)+' of '+n
// The same place as printed between the arrows: one short token, so the first phone screen keeps to its word budget.
export const tally=(i,n)=>(i+1)+'/'+n
// The side panel's rows for one snapshot, in the headline's format and sign.
export function sheetRows(p,row){
  const gap=p.equity-p.balance,dd=settled(row.dd)
  return {time:exact(p.t).replace('.000',''),balance:amount(p.balance),equity:amount(p.equity),float:signed(gap),
    share:p.balance>0?share(gap/p.balance):'–',dd:dd==null?'–':dd?share(-dd):'0.0% (at peak)',flow:p.flow?signed(p.flow):'None'}
}
const whole=new Intl.NumberFormat('en-US',{maximumFractionDigits:0}),fraction=new Intl.NumberFormat('en-US',{maximumFractionDigits:2})

// What the headline, the readout and the table say about one snapshot, in one place.
export function reading(mode,point,row){
  if(mode==='recovery'){
    const dd=settled(row.dd)
    if(dd==null)return {figure:'–',unit:'below peak',rate:'',sign:0}
    const figure=dd?share(-dd):'0.0%'
    return {figure,unit:printed(figure)?'below peak':'at peak',rate:'',sign:printed(figure)?-dd:0}
  }
  const gap=point.equity-point.balance,figure=signed(gap),zero=!printed(figure)
  return {figure,unit:zero?'equity = balance':gap<0?'below balance':'above balance',
    rate:point.balance>0&&!zero?share(gap/point.balance)+' of balance':'',sign:zero?0:gap}
}

// The cursor's own reading: its time and the value it reads, so a hover is read at the cursor.
export function cursorTag(mode,point,row){
  const s=reading(mode,point,row)
  return {when:day(point.t)+' · '+time(point.t),figure:s.figure,sign:Math.sign(s.sign)}
}

export function vaultPanel(ctx,r) {
  const data=ctx.data.equity,n=data.length
  const pane=ctx.lite&&ctx.riskMode==='declines'?'recovery':ctx.riskMode??'balance'
  const modes=[['balance','Open loss'],['recovery','Drawdown'],...(ctx.lite?[]:[['declines','3D declines']])].map(([key,name])=>
    `<button type="button" id="risk-${key}" data-mode="${key}" aria-pressed="${key===pane}">${name}</button>`).join('')
  // The importer reads time, balance, equity and flow only, so no currency is known, whatever else the file holds.
  const money=ctx.data.demo?noCurrency(true):'Currency not read from file'
  const row=(name,key)=>`<div><dt>${name}</dt><dd data-${key}></dd></div>`
  return `<section class="risk-stage" id="exposure" aria-label="Balance and equity over time">
    <div class="risk-main">
      <div class="sp-head">
        <div class="risk-result" role="status" aria-live="polite" aria-atomic="true">
          <p class="sp-label"><span data-unit></span><span class="risk-money" aria-hidden="true">${money}</span><b data-state></b></p>
          <div class="sp-figure"><strong id="floating"></strong><p class="sp-side"><b data-rate></b><span data-when></span></p></div>
        </div>
        <div class="segmented" role="group" aria-label="Measure">${modes}</div>
      </div>
      <div class="risk-view"></div>
      <div class="risk-reader">
        <div class="sp-steps"><button type="button" class="step" data-earlier aria-label="Previous snapshot">${icon('left',16)}</button><button type="button" class="step" data-later aria-label="Next snapshot">${icon('right',16)}</button></div>
        <label class="risk-goto" for="vault-goto">Snapshot<input id="vault-goto" type="number" inputmode="numeric" min="1" max="${n}" step="1"><span>of ${n}</span></label>
        <small>Snapshots can miss losses between observations.</small>
      </div>
    </div>
    <div class="risk-side">
      <h2>This snapshot</h2>
      <dl>${row('Time','time')+row('Balance','balance')+row('Equity','equity')+row('Equity minus balance','float')+row('Share of balance','share')+row('Below peak equity','dd')+row('Cash flow','flow')}</dl>
      <div class="risk-episode"></div>
      <details class="model-more"><summary>How to read ${icon('down',15)}</summary>
        <p class="helper">The dark line is the balance and the blue line is equity. The red band between them is the open loss, balance minus equity. Levels on the left are in account currency${ctx.data.demo?'':', which is not read from the file'}.</p>
        <p class="helper">The tinted stretch is the chosen decline's climb back, from its low to the snapshot where equity is back at its earlier peak. Cash flows are excluded: a deposit lifts the balance line and never counts as recovery. Drawdown shows the same decline as a fall below that peak.</p>
        <p class="helper">Drag sideways across the chart, or use the arrow keys, to move through time. Snapshots stand at even steps, so a longer gap between two of them is not drawn wider. Snapshots can miss losses between observations.${ctx.lite?'':' 3D declines stands every decline on its own earlier peak: across is the time since that peak, down is the depth, and the deepest stands in front.'}</p>
      </details>
    </div>
  </section>`
}

let close=null
export function clearVault() {
  close?.()
  close=null
}

// The snapshot a pointer at x (in snapshots along the axis, gap px apart on screen) picks. Snapshots 6 px or more apart
// each keep their own place; closer than that a lifting finger cannot hold one, so the nearest named moment (worst,
// recovered, deposit, now) within 8 px of the pointer takes it.
export function detent(x,keys,gap){
  const i=Math.round(x)
  if(!(gap>0&&gap<6))return i
  let key=i,far=Infinity
  for(const k of keys){const d=k==null?Infinity:Math.abs(k-x)*gap;if(d<=8&&d<far){far=d;key=k}}
  return key
}

// The word beside the headline: which named moment the snapshot is, if any. Beside an open loss the
// recovery is "Back at peak": equity regained its earlier peak, which is not the balance.
export function moment(i,{worst,e,flow,flowSign,last,recovery}){
  if(i===worst)return 'Worst'
  if(e?.recovered!=null&&i===e.end)return recovery?'Recovered':'Back at peak'
  if(i===flow)return flowSign>0?'Deposit':'Withdrawal'
  if(i===last)return 'Now'
  return ''
}

// The recovery label calls its snapshot what the headline calls it there, the name kept on one line where the label folds.
export const recoverChip=(series,e,flow,recovery)=>recoveryWords(series,e,flow).replace(/^Recovered/,moment(e.end,{e,recovery}).replace(/ /g,'\u00a0'))

// The equity line is named halfway up the fall into the worst moment, so the name points at the line that matters and
// never competes with the Worst label for one place.
export function nameAt(values,worst){
  if(worst==null)return null
  const half=Math.abs(values[worst])/2,n=values.length
  for(const dir of [-1,1])
    for(let i=worst+dir;i>=0&&i<n;i+=dir){
      if(!Number.isFinite(values[i]))break
      if(Math.abs(values[i])<=half)return i
    }
  return worst
}

export function connectVault(ctx,r) {
  clearVault()
  const root=document.querySelector('#exposure')
  if(!root)return
  const points=ctx.data.equity,series=r.series,domain=extremes(points,series),last=domain.latest
  const q=s=>root.querySelector(s),all=s=>Array.from(root.querySelectorAll(s))
  const write=(key,value)=>{q('[data-'+key+']').textContent=value}
  const place=q('.risk-view'),goto=q('#vault-goto'),result=q('.risk-result'),earlier=q('[data-earlier]'),later=q('[data-later]')
  const modes=all('[data-mode]')
  const gaps=points.map(p=>p.equity-p.balance),downs=series.map(row=>{const dd=settled(row.dd);return dd==null?NaN:-dd})
  const balances=points.map(p=>p.balance),equities=points.map(p=>p.equity),peaks=downs.map(v=>Number.isFinite(v)?0:NaN)
  const axis=timeAxis(points.map(p=>p.t))
  const episode=()=>selectedEpisode(r,ctx.episode)
  const named=key=>key==='recovery'||key==='declines'&&!ctx.lite?key:'balance'
  let mode=named(ctx.riskMode),measure=mode==='balance'?'balance':'recovery'
  if(ctx.lite&&ctx.riskMode==='declines')mode=measure='recovery'
  let shown=null,scene=null,chips=null,draw=null,hushed={scrub:false,hover:false}
  const pick=()=>measure==='recovery'?domain.drawdown:domain.loss
  let index=Math.max(0,Math.min(last,ctx.snapshot??pick()??last))
  const speak=()=>result.setAttribute('aria-live',hushed.scrub||hushed.hover?'off':'polite')
  const handlers={
    select:i=>select(i),
    // A finger or pointer passing close to a named moment on a dense file lands on it.
    detent:(x,gap)=>detent(x,[shown?.worst,shown?.e?.end,domain.flow,last],gap),
    current:()=>index,
    preview,
    // The rail's block names the moment under the cursor; the headline reads its value.
    when:i=>cursorTag(measure,points[i],series[i]).when.replace(' · ',' '),
    quiet:on=>{hushed.scrub=on;speak()},
    clear:()=>scene.clear()
  }
  function unmount(){
    scene?.destroy()
    scene=draw=null
  }
  // The dated chart, or every decline standing on its own peak.
  function mount(){
    unmount()
    for(const b of modes)b.setAttribute('aria-pressed',String(b.dataset.mode===mode))
    if(mode==='declines'){
      place.innerHTML='<div class="space" tabindex="0" role="group" aria-label="Every decline from its own earlier peak. Up and down choose a decline."></div>'+spaceTools('risk-turn','Drag sideways to turn. Tap a decline to choose it.')
      const {ranked}=episode()
      if(!ranked.length){place.innerHTML='<p class="risk-none">No observed equity fell below its adjusted peak during the linked period.</p>';return}
      draw=connectSpace(q('.space'),{tools:q('.space-tools'),state:ctx.views.risk,
        paint:view=>declineScene(view,series,ranked,episode().idx),select:i=>choose(i),
        move:key=>{
          const now=episode().idx,top=Math.min(ranked.length,SHOWN)-1
          const next=key==='Home'?0:key==='End'?top:Math.max(0,Math.min(top,now+(key==='ArrowUp'||key==='ArrowRight'?1:-1)))
          if(next!==now)choose(next)
        }})
      return
    }
    place.innerHTML=`<div class="risk-plot"><svg width="100%" height="100%" aria-hidden="true"></svg><svg class="risk-ties" aria-hidden="true" width="100%" height="100%"></svg>
      <button type="button" class="risk-tag" data-mark="worst"></button><button type="button" class="risk-tag back" data-mark="recover"></button><button type="button" class="risk-tag" data-mark="flow"></button>
      <span class="risk-tag name balance" data-tag="balance" aria-hidden="true">Balance</span><span class="risk-tag name equity" data-tag="equity" aria-hidden="true">Equity</span></div>`
    chips={worst:q('[data-mark=worst]'),recover:q('[data-mark=recover]'),flow:q('[data-mark=flow]'),balance:q('[data-tag=balance]'),equity:q('[data-tag=equity]')}
    scene=flatVault(q('.risk-plot'),{ties:q('.risk-ties'),chips:Object.values(chips),marks:[chips.worst,chips.recover,chips.flow],...chips},handlers)
    chips.worst.onclick=()=>jump(shown?.worst)
    chips.recover.onclick=()=>jump(shown?.e?.end)
    chips.flow.onclick=()=>jump(domain.flow)
    frame()
  }
  // What the chart shows: balance over equity, or the peak over the
  // drawdown, with the chosen decline's climb back on the equity line.
  function frame(){
    const recovery=measure==='recovery',e=episode().selected,worst=pick(),flow=domain.flow
    shown={recovery,worst,e}
    if(!scene)return draw?.()
    const values=recovery?downs:gaps,hi=recovery?peaks:balances,lo=recovery?downs:equities
    let low=Infinity,high=-Infinity
    for(const list of [hi,lo])for(const v of list)if(Number.isFinite(v)){low=Math.min(low,v);high=Math.max(high,v)}
    if(!Number.isFinite(low)){low=-1;high=0}
    const span=Math.max(high-low,recovery?.01:Math.max(1,points[0].balance*.01))
    // Room under the lowest point for its label, and over the peak for the deposit's.
    const floor=recovery?Math.min(low,0)-span*.14:low-span*.12,top=recovery?span*.16:high+span*.1
    const format=recovery?v=>Math.abs(v)<1e-12?'Peak':(v*100).toFixed(span<.05?1:0)+'%':v=>(span<10?fraction:whole).format(v)
    const t=i=>day(points[i].t)+' '+time(points[i].t)
    chips.worst.hidden=worst==null
    chips.worst.textContent='Worst'
    chips.worst.setAttribute('aria-label',worst==null?'':'Worst, '+reading(measure,points[worst],series[worst]).figure+', '+t(worst))
    chips.recover.hidden=!e
    chips.recover.textContent=e?recoverChip(series,e,flow,recovery):''
    chips.flow.hidden=flow==null
    chips.flow.innerHTML=flow==null?'':'<span>'+(points[flow].flow>0?'Deposit':'Withdrawal')+'</span> <b>'+signed(points[flow].flow)+'</b>'
    // In Drawdown the level label already says Peak.
    chips.balance.hidden=recovery
    scene.set({n:points.length,hi,lo,values,floor,top,anchor:recovery?0:points[0].balance,format,labels:axis.labels,
      episode:e?{trough:e.trough,end:e.end,recovered:e.recovered}:null,worst,flow,named:nameAt(values,worst)})
  }
  // The headline: the selected snapshot, or the hovered one while a pointer rests on the chart.
  function headline(i){
    const p=points[i],s=reading(measure,p,series[i]),flow=domain.flow
    q('#floating').textContent=s.figure
    result.classList.toggle('loss',s.sign<0)
    result.classList.toggle('gain',s.sign>0)
    write('unit',measure==='recovery'?'Equity '+s.unit:'Equity '+(s.unit==='equity = balance'?'equals balance':s.unit))
    write('rate',s.rate)
    write('state',moment(i,{worst:shown?.worst,e:shown?.e,flow,flowSign:flow==null?0:points[flow].flow,last,recovery:measure==='recovery'}))
    // On the flat charts a named moment has its label on the line itself. The latest snapshot has none.
    q('[data-state]').classList.toggle('sr',mode!=='declines'&&[shown?.worst,shown?.e?.end,flow].includes(i))
    q('.risk-money').hidden=measure!=='balance'
    write('when',day(p.t)+' '+time(p.t)+' UTC')
    return s
  }
  // The selected snapshot everywhere: headline, side panel, labels and chart.
  function select(i) {
    index=Math.max(0,Math.min(last,i))
    ctx.snapshot=index
    if(hushed.hover){hushed.hover=false;speak()}
    const s=headline(index)
    earlier.disabled=index===0
    later.disabled=index===last
    goto.value=String(index+1)
    const rows=sheetRows(points[index],series[index])
    for(const key of ['time','balance','equity','float','share','dd','flow'])write(key,rows[key])
    if(!scene)return
    chips.worst.setAttribute('aria-pressed',String(shown?.worst===index))
    chips.recover.setAttribute('aria-pressed',String(shown?.e?.end===index))
    chips.flow.setAttribute('aria-pressed',String(domain.flow===index))
    scene.point(index,'Snapshot '+counter(index,points.length)+', '+day(points[index].t)+' '+time(points[index].t)+', '+[s.figure,s.unit,s.rate].filter(Boolean).join(', '))
  }
  const jump=i=>{if(i!=null){scene?.clear();select(i)}}
  // A resting pointer previews its snapshot in the headline; leaving restores the selection.
  function preview(i){
    const on=i!==null&&i!==index
    if(hushed.hover!==on){hushed.hover=on;speak()}
    headline(on?i:index)
  }
  // The decline chooser is rebuilt in place, so the chart never reloads.
  function list(){
    q('.risk-episode').innerHTML=episodeSheet(r,ctx.episode)
    const cycle=q('#cycle')
    if(cycle)cycle.onchange=()=>choose(+cycle.value,'#cycle')
    for(const b of all('[data-shortcut]'))b.onclick=()=>choose(+b.dataset.cycle,'[data-shortcut="'+b.dataset.shortcut+'"]')
  }
  function choose(i,focus){
    ctx.episode=i
    scene?.clear()
    list()
    frame()
    const e=episode().selected
    select(e?e.trough:index)
    if(!focus)return
    const next=q(focus)
    ;(next&&!next.disabled?next:q('#cycle'))?.focus({preventScroll:true})
  }
  for(const b of modes)b.onclick=()=>{
    if(b.dataset.mode===mode)return
    mode=ctx.riskMode=b.dataset.mode
    measure=mode==='balance'?'balance':'recovery'
    mount()
    frame()
    const e=episode().selected
    select(mode==='declines'&&e?e.trough:index)
  }
  goto.onchange=()=>{
    if(goto.validity.valid&&goto.value)jump(goto.valueAsNumber-1)
    else goto.value=String(index+1)
  }
  // A step button that runs out at either end hands focus to the other one.
  earlier.onclick=()=>{jump(index-1);if(earlier.disabled)later.focus({preventScroll:true})}
  later.onclick=()=>{jump(index+1);if(later.disabled)earlier.focus({preventScroll:true})}
  const rows=Array.from(document.querySelectorAll('button[data-snapshot]'))
  for(const b of rows)b.onclick=()=>{
    jump(+b.getAttribute('data-snapshot'))
    root.scrollIntoView({block:'start'})
    ;(q('.risk-plot')??q('.space'))?.focus({preventScroll:true})
  }
  close=unmount
  list()
  mount()
  frame()
  select(index)
}
