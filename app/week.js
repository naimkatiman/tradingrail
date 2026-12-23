import { escape,icon,option,percent } from './ui.js'
import { box, columns, spaceTools, connectSpace } from './space.js'
import { niceScale } from './scale.js'
import { tradingWeek } from '../lib/portfolio.js'
import { money,shade,trend,noCurrency } from './trade-review.js'

const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
const windowName=slot=>String(slot*4).padStart(2,'0')+':00 – '+String(slot*4+4).padStart(2,'0')+':00'
const formattedOffset=n=>'UTC'+(n>=0?'+':'−')+String(Math.floor(Math.abs(n)/60)).padStart(2,'0')+':'+String(Math.abs(n)%60).padStart(2,'0')
export const offsets=[-720,-660,-600,-570,-540,-480,-420,-360,-300,-240,-210,-180,-120,-60,0,60,120,180,210,240,270,300,330,345,360,390,420,480,525,540,570,600,630,660,720,765,780,840]

export function clockLabel(cell) {
  return days[cell.day]+' · '+windowName(cell.slot)
}

const compact=n=>{
  const v=Math.abs(n),text=v>=9950?Math.round(v/1000)+'k':v>=1000?(v/1000).toFixed(1)+'k':v>=100?v.toFixed(0):v.toFixed(v>=10?0:1)
  return (n>0?'+':n<0?'-':'')+text
}
// A window that prints 0.00 is tinted as neither a gain nor a loss.
const strength=(net,scale)=>!shade(net)?'':(net>0?'gain':'loss')+' s'+Math.max(1,Math.ceil(3*Math.sqrt(Math.abs(net)/scale)))

const deals=(n,broker)=>n+(broker?(n===1?' deal':' deals'):(n===1?' position':' positions'))

function board(week,selected,scale,broker) {
  const head='<span class="corner"></span>'+days.map(d=>'<span>'+d+'</span>').join('')
  const cells=Array.from({length:6},(_,slot)=>`<span>${windowName(slot).slice(0,5)}</span>`+days.map((_,day)=>{
    const c=week.groups[day*6+slot],n=c.items.length
    return `<button type="button" id="window-${c.index}" data-window="${c.index}" class="${n?strength(c.net,scale):'none'}" aria-pressed="${c.index===selected}"
      aria-label="${clockLabel(c)}, ${deals(n,broker)}${n?', P&L '+money(c.net):''}">${n?`<b>${shade(c.net)?compact(c.net):'0'}</b><small>${n}</small>`:'<b>·</b>'}</button>`
  }).join('')).join('')
  return `<div class="value-grid week-grid" role="group" aria-label="Net result by weekday and entry time. Arrow keys move between windows.">${head+cells}</div>`
}

// One column per window. Height is net P&L, depth is the time of day.
export function weekScene(view,week,selected) {
  const nets=week.groups.map(c=>c.net)
  const scale=niceScale(Math.min(0,...nets),Math.max(0,...nets),4)
  const y=v=>(v-scale.min)/(scale.max-scale.min)
  const X=d=>(d+.5)/7,Z=s=>1-(s+.5)/6
  const cells=week.groups.filter(c=>c.items.length).map(c=>({key:c.index,y:y(c.net),
    tone:(c.net<0?'loss':'gain')+(c.index===selected?' selected':''),box:[X(c.day)-.05,X(c.day)+.05,Z(c.slot)-.055,Z(c.slot)+.055]}))
  const chosen=week.groups[selected],tip=view.at(X(chosen.day),y(Math.max(0,chosen.net)),Z(chosen.slot))
  return {svg:box(view,{x:days.map((d,i)=>[X(i),d]),y:scale.ticks.map(v=>[y(v),v.toLocaleString('en-US'),v===0]),
      z:Array.from({length:6},(_,s)=>[Z(s),windowName(s).slice(0,5)])})+columns(view,cells,y(0))+
      `<text class="pick-label" x="${tip[0]}" y="${tip[1]-10}" text-anchor="middle">${chosen.items.length?compact(chosen.net):'No trades'}</text>`,
    marks:week.groups.map(c=>[...view.at(X(c.day),y(c.net),Z(c.slot)),c.index])}
}

export function weekPanel(ctx,rows){
  const broker=ctx.data?.broker
  const week=tradingWeek(rows,ctx.offset??0)
  const chosen=ctx.segment??week.worst??week.busy
  if(chosen==null)return ''
  const cell=week.groups[chosen]
  const scale=Math.max(1,...week.groups.map(c=>Math.abs(c.net)))
  const n=cell.items.length
  const quick=[[broker?'Lowest P&L':'Lowest net',week.worst],['Busiest',week.busy],[broker?'Highest P&L':'Highest net',week.best]]
  const spatial=Boolean(!ctx.lite&&ctx.depth?.week)
  return `<section class="panel split time-wheel" id="week-panel">
   <div class="week-main">
    <div class="card-head"><div><h2>Net result by entry time</h2><p class="card-note">Large figure: ${broker?'settled P&L':'net P&L'}. Small figure: ${broker?'deals':'positions'}.</p></div>
     <div class="head-tools">${ctx.lite?'':`<div class="segmented" role="group" aria-label="Trading week view"><button type="button" id="week-flat" aria-pressed="${!spatial}">Grid</button><button type="button" id="week-space" aria-pressed="${spatial}">3D</button></div>`}
     <select id="timezone" aria-label="Trading week UTC offset">${offsets.map(x=>option(x,formattedOffset(x),week.offset)).join('')}</select></div>
    </div>
    ${spatial?`<div class="space" tabindex="0" role="group" aria-label="Net result by weekday and entry time. Arrow keys move between windows."></div>${spaceTools('turn-week','Drag sideways to turn. Tap a column to select it.')}`:board(week,chosen,scale,broker)}
   </div>
   <div class="slot-details">
    <h2>${clockLabel(cell)}</h2>
    <div class="week-numbers" aria-live="polite">
      <div class="lead"><small>${broker?'Settled P&L':'Net P&L'}<span class="currency"> · ${broker?'account currency':noCurrency(ctx.data?.demo).toLowerCase()}</span></small><b class="${n?trend(cell.net):''}">${n?money(cell.net):'–'}</b></div>
      <div><small>${broker?'Deals':'Positions'}</small><b>${n}</b></div>
      <div><small>Positive</small><b>${n?percent(cell.wins/n):'–'}</b></div>
      <div><small>Flags</small><b>${n?cell.flags:'–'}</b></div>
    </div>
    <div class="presets week-shortcuts" role="group" aria-label="Jump to a window">${quick.map(([title,v])=>`<button type="button" data-pick="${v}" ${v==null?'disabled':''} aria-pressed="${chosen===v}">${title}</button>`).join('')}</div>
    <div class="slot-controls">
     <select id="weekday" aria-label="Entry day">${days.map((d,i)=>option(i,d,cell.day)).join('')}</select>
     <select id="daytime" aria-label="Entry time">${Array.from({length:6},(_,i)=>option(i,windowName(i),cell.slot)).join('')}</select></div>
    <button class="btn primary full" data-open-group ${!n?'disabled':''}>${n?'Review '+deals(n,broker):'No trades in this window'} ${icon('arrow',16)}</button>
    <small>Entry time. The journal below stays in UTC.</small>
   </div>
  </section>`
}

export function connectWeek(ctx,r,refresh) {
  const panel=document.getElementById('week-panel')
  if(!panel)return
  const time=panel.querySelector('#timezone'),day=panel.querySelector('#weekday'),hours=panel.querySelector('#daytime')
  if(!(time instanceof HTMLSelectElement && day instanceof HTMLSelectElement && hours instanceof HTMLSelectElement))return
  const week=tradingWeek(r.rows,ctx.offset)
  const update=(index,focus='')=>{
    ctx.segment=index;ctx.subset=null;ctx.page=0
    refresh(focus)
  }
  const selected=()=>Number(day.value)*6+Number(hours.value)
  const stage=panel.querySelector('.space')
  const shift=(key,from)=>{
    const c=week.groups[from]
    const day=c.day+({ArrowRight:1,ArrowLeft:-1}[key]??0),slot=c.slot+({ArrowDown:1,ArrowUp:-1}[key]??0)
    return day<0||day>6||slot<0||slot>5?null:day*6+slot
  }
  if(stage){
    stage.id='week-stage'
    connectSpace(stage,{tools:panel.querySelector('.space-tools'),state:ctx.views.week,paint:view=>weekScene(view,week,selected()),
      select:i=>update(i,'week-stage'),move:key=>{const next=shift(key,selected());if(next!=null)update(next,'week-stage')}})
  }
  const flat=panel.querySelector('#week-flat'),space=panel.querySelector('#week-space')
  if(flat)flat.onclick=()=>{ctx.depth.week=false;refresh('week-flat')}
  if(space)space.onclick=()=>{ctx.depth.week=true;refresh('week-space')}
  day.onchange=()=>update(selected(),'weekday')
  hours.onchange=()=>update(selected(),'daytime')
  time.onchange=()=>{ctx.offset=Number(time.value);update(null,'timezone')}
  for(const button of panel.querySelectorAll('button[data-pick]'))button.onclick=()=>{if(+button.dataset.pick>=0)update(+button.dataset.pick)}
  for(const button of panel.querySelectorAll('button[data-window]')){
    const index=+button.dataset.window
    button.onclick=()=>update(index,'window-'+index)
    button.onkeydown=e=>{
      const next=e.key.startsWith('Arrow')?shift(e.key,index):null
      if(next!=null){e.preventDefault();update(next,'window-'+next)}
    }
  }
  panel.querySelector('[data-open-group]').addEventListener('click',()=>{
    ctx.subset=selected()
    ctx.page=0;ctx.flagged=false
    refresh()
    document.querySelector('.journal-table')?.scrollIntoView({block:'start'})
  })
}

export function filteredPositions(ctx,r){
  if(ctx.subset==null)return {chosen:r.rows,label:''}
  const group=tradingWeek(r.rows,ctx.offset).groups[ctx.subset]
  return {chosen:group.items,label:escape(clockLabel(group)+' '+formattedOffset(ctx.offset))}
}
