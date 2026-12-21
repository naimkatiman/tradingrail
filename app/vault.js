import { amount, percent, exact, day, time, icon } from './ui.js'
import { vaultScene } from './vault-scene.js'
import { selectedEpisode, episodeSheet, recoveryWords } from './recovery.js'

// lib/recovery.js counts a drawdown of 1e-12 or less as back at the peak.
// The headline, the chips and the sheet use the same tolerance, so floating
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
    // Day labels inside one month name it once, on the earliest label: "05 Jan", "12", "19".
    const one=p<2&&new Set(out.map(i=>month.format(times[i]))).size===1
    return order.map(i=>({i,text:one&&i!==out[0]?periods[p].text(times[i]).split(' ')[0]:periods[p].text(times[i])}))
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
// The sheet's rows for one snapshot, in the headline's format and sign.
export function sheetRows(p,row){
  const gap=p.equity-p.balance,dd=settled(row.dd)
  return {time:exact(p.t).replace('.000',''),balance:amount(p.balance),equity:amount(p.equity),float:signed(gap),
    share:p.balance>0?share(gap/p.balance):'–',dd:dd==null?'–':dd?share(-dd):'0.0% (at peak)',flow:p.flow?signed(p.flow):'None'}
}
const whole=new Intl.NumberFormat('en-US',{maximumFractionDigits:0}),fraction=new Intl.NumberFormat('en-US',{maximumFractionDigits:2})
const chevron=d=>'<svg class="icon" aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'"/></svg>'

// What the headline, the readout and the table say about one snapshot, in one place.
export function reading(mode,point,row){
  if(mode==='recovery'){
    const dd=settled(row.dd)
    if(dd==null)return {figure:'–',unit:'below peak',rate:'',share:'',sign:0}
    const figure=dd?share(-dd):'0.0%'
    return {figure,unit:printed(figure)?'below peak':'at peak',rate:'',share:'',sign:printed(figure)?-dd:0}
  }
  const gap=point.equity-point.balance,figure=signed(gap),zero=!printed(figure)
  const part=point.balance>0&&!zero?share(gap/point.balance):''
  return {figure,unit:zero?'equity = balance':gap<0?'below balance':'above balance',
    rate:part&&part+' of balance',share:part,sign:zero?0:gap}
}

// The cursor's own reading: its time and the value it reads, so a hover is read at the cursor.
export function cursorTag(mode,point,row){
  const s=reading(mode,point,row)
  return {when:day(point.t)+' · '+time(point.t),figure:s.figure,sign:Math.sign(s.sign)}
}

export function vaultPanel(ctx,r) {
  const data=ctx.data.equity,n=data.length
  const pane=ctx.riskMode==='recovery'?'recovery':'balance'
  const modes=[['balance','Open loss'],['recovery','Drawdown']].map(([key,name])=>
    `<button type="button" id="risk-${key}" data-mode="${key}" aria-pressed="${key===pane}">${name}</button>`).join('')
  const row=(name,key)=>`<div><dt>${name}</dt><dd data-${key}></dd></div>`
  return `<section class="vault-stage${ctx.lite?' vault-plain':''}" id="exposure" aria-label="Balance and equity over time">
    <div class="vault-scene"><svg width="100%" height="100%" aria-hidden="true"></svg></div>
    <svg class="vault-ties" aria-hidden="true" width="100%" height="100%"></svg>
    <div class="vault-result" role="status" aria-live="polite" aria-atomic="true">
      <p class="vault-figure"><strong id="floating"></strong><b data-unit></b></p>
      <p class="vault-line"><b data-rate></b><i data-state></i><span class="vault-when" data-when></span><em class="vault-note">Seen at snapshots only.</em></p>
    </div>
    <div class="vault-marks">
      <button type="button" class="vault-pin" data-mark="worst"></button>
      <button type="button" class="vault-pin vault-recover" data-mark="recover"></button>
      <button type="button" class="vault-pin vault-flow" data-mark="flow"></button>
    </div>
    <span class="vault-pin vault-name stage-quiet vault-balance" data-tag="balance" aria-hidden="true">Balance</span>
    <span class="vault-pin vault-name stage-quiet" data-tag="equity" aria-hidden="true">Equity</span>
    <span class="vault-pin vault-cursor-tag" aria-hidden="true"></span>
    <div class="vault-bar">
      <div class="vault-switch" role="group" aria-label="Measure">${modes}</div>
      <div class="vault-step">
        <button type="button" data-earlier aria-label="Previous snapshot">${chevron('m15 6-6 6 6 6')}</button>
        <button type="button" class="vault-summary" aria-expanded="false" aria-controls="vault-detail">${icon('table',16)}<span data-count style="min-width:${String(n).length*2+2.4}ch;text-align:center"></span></button>
        <button type="button" data-later aria-label="Next snapshot">${chevron('m9 6 6 6-6 6')}</button>
      </div>
    </div>
    <div class="vault-sheet" id="vault-detail" role="group" aria-label="Snapshot details" hidden>
      <label class="vault-goto" for="vault-goto">Snapshot<input id="vault-goto" type="number" inputmode="numeric" min="1" max="${n}" step="1"><span>of ${n}</span></label>
      <dl>${row('Time','time')+row('Balance','balance')+row('Equity','equity')+row('Equity minus balance','float')+row('Share of balance','share')+row('Below peak equity','dd')+row('Cash flow','flow')}</dl>
      <div class="vault-episode"></div>
      <details class="vault-how"><summary>${icon('info',16)}How to read</summary>
        <p>The navy cord is the balance. The lower edge of the terracotta band is equity. The band between them is the open loss, balance minus equity: the wider it is, the deeper the clay is fired. Levels on the left are in account currency.</p>
        <p>The jade stretch on the equity edge is the chosen decline's climb back, from its low to the snapshot where equity is back at its earlier peak. Cash flows are excluded: a deposit lifts the balance cord and never counts as recovery. Drawdown shows the same decline as a fall below that peak.</p>
        <p>Drag sideways across the model, or use the arrow keys, to move through time. Gaps between snapshots are not drawn. Snapshots can miss losses between observations.</p>
      </details>
    </div>
  </section>`
}

let close=null
export function clearVault() {
  close?.()
  close=null
}

// The equity edge is named halfway up the fall into the worst moment, so the chip points at the line that matters and never
// competes with the Worst chip for one place.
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

// The recovery chip calls its snapshot what the headline calls it there, the name kept on one line where the chip folds.
export const recoverChip=(series,e,flow,recovery)=>recoveryWords(series,e,flow).replace(/^Recovered/,moment(e.end,{e,recovery}).replace(/ /g,' '))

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
  const host=q('.vault-scene'),goto=q('#vault-goto'),figure=q('#floating'),result=q('.vault-result'),bar=q('.vault-bar')
  const earlier=q('[data-earlier]'),later=q('[data-later]'),summary=q('.vault-summary'),sheet=q('#vault-detail')
  const modes=all('[data-mode]')
  const chips={worst:q('[data-mark=worst]'),recover:q('[data-mark=recover]'),flow:q('[data-mark=flow]'),balance:q('[data-tag=balance]'),equity:q('[data-tag=equity]'),cursor:q('.vault-cursor-tag')}
  const gaps=points.map(p=>p.equity-p.balance),downs=series.map(row=>{const dd=settled(row.dd);return dd==null?NaN:-dd})
  const balances=points.map(p=>p.balance),equities=points.map(p=>p.equity),peaks=downs.map(v=>Number.isFinite(v)?0:NaN)
  const axis=timeAxis(points.map(p=>p.t))
  let mode=ctx.riskMode==='recovery'?'recovery':'balance',shown=null,dated='',hushed={scrub:false,hover:false}
  const pick=()=>mode==='recovery'?domain.drawdown:domain.loss
  let index=Math.max(0,Math.min(last,ctx.snapshot??pick()??last))
  // Where the model and the chips may go, in host pixels: below the headline,
  // above the bar, clear of the explore button.
  function room({width,height},exploring){
    const box=host.getBoundingClientRect()
    const rect=node=>{
      if(!node||node.hidden)return null
      const b=node.getBoundingClientRect()
      return b.width?[b.left-box.left,b.top-box.top,b.width,b.height]:null
    }
    const phone=width<700,gutter=phone?10:Math.min(40,Math.max(20,width*.028))
    const head=exploring?null:rect(result),controls=exploring?null:rect(bar),explore=rect(q('.stage-explore'))
    // The cursor's date rides on the cursor's top end, above the tablet: leave it a row under the headline.
    const top=exploring?84:Math.max(phone?64:72,head?head[1]+head[3]+(phone?50:56):0)
    // The set stands clear of the bar and, on a phone, of the explore button above it.
    const landscape=!phone&&height<520
    const floor=Math.min(controls?controls[1]:height,explore&&phone?explore[1]:height)
    // The dates are printed on the tablet's foot, so the set may come down to the bar.
    const bottom=exploring?110:Math.max(24,height-floor+(phone?12:18))
    const inset={top,bottom,left:gutter+(landscape&&head?Math.min(width*.4,head[0]+head[2]):0),right:gutter}
    if(landscape)inset.top=exploring?84:96
    return {inset,frame:{left:6,top:Math.max(6,inset.top-52),right:width-6,bottom:height-bottom-6},avoid:[explore,head,controls].filter(Boolean)}
  }
  const targets={ties:q('.vault-ties'),chips:Object.values(chips),marks:[chips.worst,chips.recover,chips.flow,chips.cursor],bar,room,...chips}
  const speak=()=>result.setAttribute('aria-live',hushed.scrub||hushed.hover?'off':'polite')
  const handlers={
    select:(i,live)=>select(i,live),
    // A finger or pointer passing close to a named moment on a dense file lands on it, with a tick where the phone can.
    detent(x,gap,tick){
      const key=detent(x,[shown?.worst,shown?.e?.end,domain.flow,last],gap)
      if(tick&&key!==Math.round(x)&&key!==index)navigator.vibrate?.(8)
      return key
    },
    current:()=>index,
    preview,
    held:on=>scene.held(on),
    // The cursor's handle (the hovered snapshot while a pointer rests): its date and, where the
    // plot is wide, its value, so a hover is read at the cursor. Fixed width, written only on change.
    cursor(i){
      const key=mode+i
      if(key===dated)return
      dated=key
      const c=cursorTag(mode,points[i],series[i])
      chips.cursor.innerHTML='<span>'+c.when+'</span><b'+(c.sign<0?' class="down"':c.sign>0?' class="up"':'')+'>'+c.figure+'</b>'
    },
    quiet:on=>{hushed.scrub=on;speak()},
    clear:()=>scene.clear(),
    read(){
      const s=reading(mode,points[index],series[index])
      return {what:day(points[index].t)+' · '+time(points[index].t),value:s.figure,money:s.rate||s.unit,sign:s.sign}
    }
  }
  const scene=vaultScene(host,ctx.lite,targets,handlers)
  const episode=()=>selectedEpisode(r,ctx.episode)
  const narrow=matchMedia('(max-width:360px)'),phone=matchMedia('(max-width:699px)')
  const refit=()=>{frame(true);select(index)}
  // What the model shows: balance over equity, or the peak over the
  // drawdown, with the chosen decline's climb back drawn on the equity edge.
  function frame(regrow){
    const recovery=mode==='recovery',values=recovery?downs:gaps
    const hi=recovery?peaks:balances,lo=recovery?downs:equities
    let low=Infinity,high=-Infinity
    for(const list of [hi,lo])for(const v of list)if(Number.isFinite(v)){low=Math.min(low,v);high=Math.max(high,v)}
    if(!Number.isFinite(low)){low=-1;high=0}
    const span=Math.max(high-low,recovery?.01:Math.max(1,points[0].balance*.01))
    // Room under the lowest equity for the Worst chip, inside the panel.
    const floor=recovery?Math.min(low,0)-span*.16:low-span*.17
    // Headroom over the peak in Drawdown, so the deposit chip has a place on the peak line;
    // a narrow plot stacks its chips, so it gets more.
    // A phone's Drawdown gets more too: the cursor's date rides above the peak line, beside the deposit chip.
    const roomy=narrow.matches?(recovery?2.6:1.8):recovery&&phone.matches?2.2:1
    const top=recovery?span*.15*roomy:high+span*.09*roomy
    const format=recovery?v=>Math.abs(v)<1e-12?'Peak':(v*100).toFixed(span<.05?1:0)+'%':v=>(span<10?fraction:whole).format(v)
    const e=episode().selected,worst=pick()
    const t=i=>day(points[i].t)+' '+time(points[i].t)
    chips.worst.hidden=worst==null
    chips.worst.innerHTML=worst==null?'':'<span>Worst</span><b>'+reading(mode,points[worst],series[worst]).figure+'</b>'
    chips.worst.setAttribute('aria-label',worst==null?'':'Worst, '+reading(mode,points[worst],series[worst]).figure+', '+t(worst))
    chips.recover.hidden=!e
    chips.recover.innerHTML=e?'<b>'+recoverChip(series,e,domain.flow,recovery)+'</b>':''
    const flow=domain.flow
    chips.flow.hidden=flow==null
    chips.flow.innerHTML=flow==null?'':'<span>'+(points[flow].flow>0?'Deposit':'Withdrawal')+'</span><b>'+signed(points[flow].flow)+'</b>'
    // In Drawdown the level label already says Peak.
    chips.balance.hidden=recovery
    root.classList.toggle('vault-peak',recovery)
    for(const b of modes)b.setAttribute('aria-pressed',String(b.dataset.mode===mode))
    shown={recovery,worst,e}
    // The cut's ruler counts the gap itself: money below balance, or the share below the peak.
    const depthFormat=recovery?v=>Math.round(v*1000)/10+'%':v=>whole.format(v)
    scene.set({n:points.length,hi,lo,values,floor,top,anchor:recovery?0:points[0].balance,format,depthFormat,depthTitle:recovery?'Below peak':'Open loss',
      ticks:axis.ticks,labels:axis.labels,episode:e?{trough:e.trough,end:e.end,recovered:e.recovered}:null,worst,flow,cash:recovery?null:flow,named:nameAt(values,worst)},regrow)
  }
  // The headline: the selected snapshot, or the hovered one while a pointer rests on the model.
  function headline(i,hovering){
    const p=points[i],s=reading(mode,p,series[i])
    figure.textContent=s.figure
    figure.style.setProperty('--chars',String(Math.max(6,s.figure.length)))
    result.classList.toggle('loss',s.sign<0)
    result.classList.toggle('gain',s.sign>0)
    result.classList.toggle('vault-hovering',Boolean(hovering))
    write('unit',s.unit)
    write('rate',s.share)
    const flow=domain.flow
    write('state',moment(i,{worst:shown?.worst,e:shown?.e,flow,flowSign:flow==null?0:points[flow].flow,last,recovery:mode==='recovery'}))
    write('when',day(p.t)+' '+time(p.t))
  }
  // The selected snapshot everywhere: headline, readout, sheet, chips and model.
  function select(i,live=false) {
    index=Math.max(0,Math.min(last,i))
    ctx.snapshot=index
    if(hushed.hover){hushed.hover=false;speak()}
    headline(index,false)
    earlier.disabled=index===0
    later.disabled=index===last
    goto.value=String(index+1)
    write('count',tally(index,points.length))
    summary.setAttribute('aria-label','Snapshot '+counter(index,points.length)+', details')
    const rows=sheetRows(points[index],series[index])
    for(const key of ['time','balance','equity','float','share','dd','flow'])write(key,rows[key])
    const e=shown?.e
    chips.worst.setAttribute('aria-pressed',String(shown?.worst===index))
    chips.recover.setAttribute('aria-pressed',String(Boolean(e)&&e.end===index))
    chips.flow.setAttribute('aria-pressed',String(domain.flow===index))
    scene.point(index,live)
  }
  // A resting pointer previews its snapshot in the headline; leaving restores the selection.
  function preview(i){
    const on=i!==null&&i!==index
    if(hushed.hover!==on){hushed.hover=on;speak()}
    // While a preview leads the headline, a pressed mark steps back so it does not claim the number.
    root.classList.toggle('vault-preview',on)
    headline(on?i:index,on)
    // The stepper reads the snapshot the headline reads, so the two never disagree.
    write('count',tally(on?i:index,points.length))
  }
  // The decline chooser lives in the sheet and is rebuilt in place, so the stage never reloads.
  function list(){
    const box=q('.vault-episode')
    box.innerHTML=episodeSheet(r,ctx.episode)
    const cycle=q('#cycle')
    if(cycle)cycle.onchange=()=>choose(+cycle.value,'#cycle')
    for(const b of all('[data-shortcut]'))b.onclick=()=>choose(+b.dataset.cycle,'[data-shortcut="'+b.dataset.shortcut+'"]')
  }
  function choose(i,focus){
    ctx.episode=i
    scene.clear()
    list()
    frame(false)
    const e=episode().selected
    select(e?e.trough:index)
    const next=q(focus)
    ;(next&&!next.disabled?next:q('#cycle'))?.focus({preventScroll:true})
  }
  // The sheet: Escape or a press outside closes it and focus returns to its button.
  function open(show,focus){
    if(!show&&!sheet.hidden&&focus&&sheet.contains(document.activeElement))summary.focus({preventScroll:true})
    sheet.hidden=!show
    summary.setAttribute('aria-expanded',String(show))
    root.classList.toggle('vault-open',show)
    if(show&&focus)Array.from(sheet.querySelectorAll('input,select,button,summary')).find(node=>!node.disabled&&!node.closest('[hidden]'))?.focus({preventScroll:true})
  }
  summary.onclick=()=>open(sheet.hidden,true)
  const outside=event=>{
    if(sheet.hidden||sheet.contains(event.target)||summary.contains(event.target))return
    open(false,false)
  }
  document.addEventListener('pointerdown',outside,true)
  root.addEventListener('keydown',event=>{
    if(event.key!=='Escape'||sheet.hidden)return
    event.stopPropagation()
    open(false,true)
  })
  for(const b of modes)b.onclick=()=>{
    if(b.dataset.mode===mode)return
    mode=ctx.riskMode=b.dataset.mode
    scene.clear()
    frame(true)
    select(index)
    scene.remeasure()
  }
  goto.onchange=()=>{
    if(goto.validity.valid&&goto.value){scene.clear();select(goto.valueAsNumber-1)}
    else goto.value=String(index+1)
  }
  // A step button that runs out at either end hands focus to the model, never to the page.
  earlier.onclick=()=>{scene.clear();select(index-1);if(earlier.disabled)host.focus({preventScroll:true})}
  later.onclick=()=>{scene.clear();select(index+1);if(later.disabled)host.focus({preventScroll:true})}
  chips.worst.onclick=()=>{if(shown?.worst!=null){scene.clear();select(shown.worst)}}
  chips.recover.onclick=()=>{if(shown?.e){scene.clear();select(shown.e.end)}}
  chips.flow.onclick=()=>{if(domain.flow!=null){scene.clear();select(domain.flow)}}
  const rows=Array.from(document.querySelectorAll('button[data-snapshot]'))
  const jump=event=>{
    scene.clear()
    select(+event.currentTarget.getAttribute('data-snapshot'))
    root.scrollIntoView({block:'start'})
    host.focus({preventScroll:true})
  }
  for(const b of rows)b.addEventListener('click',jump)
  // A vertical finger drag that starts on the stage scrolls the page (the kit
  // leaves it to the browser). A short one is a stray: once the page comes to
  // rest under a third of the stage down, it settles back on the stage, so a
  // scrub that began a little off true never leaves the headline cut off.
  const coarse=matchMedia('(pointer:coarse)'),still=matchMedia('(prefers-reduced-motion:reduce)')
  let armed=false,down=false,timer=0
  const settle=()=>{
    if(!armed||root.classList.contains('stage-exploring'))return
    armed=false
    const y=scrollY,top=root.getBoundingClientRect().top+y
    if(y>top&&y-top<root.offsetHeight/3)scrollTo({top,behavior:still.matches?'auto':'smooth'})
  }
  // Never while a finger is still down: the page must not move under it.
  const rest=event=>{
    if(event.type!=='scroll')down=event.touches.length>0
    clearTimeout(timer)
    if(armed&&!down)timer=setTimeout(settle,160)
  }
  const arm=()=>{if(coarse.matches){armed=down=true;clearTimeout(timer)}}
  root.addEventListener('touchstart',arm,{passive:true})
  addEventListener('touchend',rest,{passive:true})
  addEventListener('touchcancel',rest,{passive:true})
  addEventListener('scroll',rest,{passive:true})
  narrow.addEventListener('change',refit)
  phone.addEventListener('change',refit)
  close=()=>{
    narrow.removeEventListener('change',refit)
    phone.removeEventListener('change',refit)
    document.removeEventListener('pointerdown',outside,true)
    for(const b of rows)b.removeEventListener('click',jump)
    removeEventListener('touchend',rest)
    removeEventListener('touchcancel',rest)
    removeEventListener('scroll',rest)
    clearTimeout(timer)
    scene.destroy()
  }
  // The headline is written before the model is fitted, so its height counts.
  list()
  select(index)
  frame(true)
  select(index)
}
