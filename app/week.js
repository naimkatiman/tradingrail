import { escape,icon,option,percent } from './ui.js'
import { segment,tileTint,ringPosition } from './week-face.js'
import { tradingWeek } from '../lib/portfolio.js'
import { money,shade,trend,noCurrency } from './trade-review.js'

const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
const windowName=slot=>String(slot*4).padStart(2,'0')+':00 – '+String(slot*4+4).padStart(2,'0')+':00'
const formattedOffset=n=>'UTC'+(n>=0?'+':'−')+String(Math.floor(Math.abs(n)/60)).padStart(2,'0')+':'+String(Math.abs(n)%60).padStart(2,'0')
export const offsets=[-720,-660,-600,-570,-540,-480,-420,-360,-300,-240,-210,-180,-120,-60,0,60,120,180,210,240,270,300,330,345,360,390,420,480,525,540,570,600,630,660,720,765,780,840]

function sector(i) {
  const {inner,outer,start,end}=segment(i)
  const at=(a,r)=>[200+Math.sin(a)*r,190-Math.cos(a)*r*Math.cos(.32)]
  const ring=r=>r+' '+r*Math.cos(.32)
  return 'M'+at(start,inner)+'L'+at(start,outer)+'A'+ring(outer)+' 0 0 1 '+at(end,outer)+'L'+at(end,inner)+'A'+ring(inner)+' 0 0 0 '+at(start,inner)+'Z'
}
export function clockLabel(cell) {
  return days[cell.day]+' · '+windowName(cell.slot)
}

function face(week,selected,scale,broker) {
  const glyphs=week.groups.map(c=>{
    const label=clockLabel(c)+', '+c.items.length+(broker?(c.items.length===1?' deal':' deals'):(c.items.length===1?' position':' positions'))+(c.items.length?', P&L '+money(c.net):'')
    // A window that prints 0.00 is tinted and marked as flat, never as a gain or a loss.
    const fill=tileTint(shade(c.net)?c:{...c,net:0},scale)
    const [x,y]=ringPosition(6*c.day,67+18*c.slot)
    const mark=!c.items.length?'':{positive:'+',negative:'−'}[shade(c.net)]||'0'
    const angle=c.day*360/7
    const rotation=angle>90&&angle<270?angle+180:angle
    const openHour=String(c.slot*4).padStart(2,'0')
    const currentDay=c.day===Math.floor(selected/6)
    const text=currentDay?openHour+' '+mark:mark
    const transform=currentDay?`rotate(${rotation} ${x} ${y})`:''
    const cls=c.index===selected?'raised':''
    return `<g class="${cls}"><path class="week-sector" data-window="${c.index}" fill="${fill}" d="${sector(c.index)}"><title>${label}</title></path>
      <text class="week-sign" x="${x}" y="${y+4.7}" text-anchor="middle" transform="${transform}">${text}</text></g>`
  }).join('')
  const labels=days.map((d,i)=>{
    const [x,y]=ringPosition(6*i,186)
    return `<text x="${x}" y="${y+5}" text-anchor="middle" class="${Math.floor(selected/6)===i?'current':''}">${d}</text>`
  }).join('')
  const cell=week.groups[selected]
  return `<div class="week-face"><svg viewBox="0 0 400 380" role="img" aria-label="Trading week. Weekdays run clockwise from Monday. Six four-hour bands run from midnight at the center to evening at the rim.">
    ${glyphs+labels}
    <text x="200" y="184" class="current" text-anchor="middle">${days[cell.day]}</text>
    <text x="200" y="204" class="arc-time" text-anchor="middle">${windowName(cell.slot).slice(0,5)}</text>
  </svg></div>`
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
  return `<section class="panel time-wheel" id="week-panel">
   <div class="dial-week">
    <header><h2>Trading week</h2>
     <select id="timezone" aria-label="Trading week UTC offset">${offsets.map(x=>option(x,formattedOffset(x),week.offset)).join('')}</select>
    </header>
    ${face(week,chosen,scale,broker)}
    <div class="hour-rail" aria-label="Ring start hour, from center to rim">
     ${Array.from({length:6},(_,i)=>`<button type="button" data-hour="${i}" aria-label="Entry window ${windowName(i)}" aria-pressed="${cell.slot===i}">${String(4*i).padStart(2,'0')}</button>`).join('')}
    </div>
    <div class="key-week"><span>Gain</span><span>Loss</span><span>Selected</span><span>Empty</span></div>
   </div>
   <div class="slot-details">
    <div class="week-shortcuts">${quick.map(([title,v])=>`<button type="button" data-pick="${v}" ${v==null?'disabled':''} aria-pressed="${chosen===v}">${title}</button>`).join('')}</div>
    <div class="slot-controls">
     <select id="weekday" aria-label="Entry day">${days.map((d,i)=>option(i,d,cell.day)).join('')}</select>
     <select id="daytime" aria-label="Entry time">${Array.from({length:6},(_,i)=>option(i,windowName(i),cell.slot)).join('')}</select></div>
    <div class="week-numbers" aria-live="polite">
      <div><small>${broker?'Settled P&L':'Net P&L'}<span class="currency"> · ${broker?'account currency':noCurrency(ctx.data?.demo).toLowerCase()}</span></small><b class="${n?trend(cell.net):''}">${n?money(cell.net):'–'}</b></div>
      <div><small>${broker?'Deals':'Positions'}</small><b>${n}</b></div>
      <div><small>Positive</small><b>${n?percent(cell.wins/n):'–'}</b></div>
      <div><small>Flags</small><b>${n?cell.flags:'–'}</b></div>
    </div>
    <button class="btn primary" data-open-group ${!n?'disabled':''}>${n?'Review '+n+(broker?(n===1?' deal':' deals'):(n===1?' position':' positions')):'No trades in this window'} ${icon('arrow',16)}</button>
    <small>Entry time · midnight at center, evening at rim. The journal below stays in UTC.</small>
   </div>
  </section>`
}

export function connectWeek(ctx,r,refresh) {
  const panel=document.getElementById('week-panel')
  if(!panel)return
  const time=panel.querySelector('#timezone'),day=panel.querySelector('#weekday'),hours=panel.querySelector('#daytime')
  if(!(time instanceof HTMLSelectElement && day instanceof HTMLSelectElement && hours instanceof HTMLSelectElement))return
  const update=(index,focus='')=>{
    ctx.segment=index;ctx.subset=null;ctx.page=0
    refresh(focus)
  }
  const selected=()=>Number(day.value)*6+Number(hours.value)
  day.onchange=()=>update(selected(),'weekday')
  hours.onchange=()=>update(selected(),'daytime')
  time.onchange=()=>{ctx.offset=Number(time.value);update(null,'timezone')}
  panel.querySelectorAll('[data-window],[data-pick]').forEach(node=>{
    node.addEventListener('click',()=>{
      const value=node.getAttribute('data-window')??node.getAttribute('data-pick')
      if(value!==null&&Number.isInteger(+value))update(+value)
    })
  })
  for(const btn of panel.querySelectorAll('button')){
    if(!btn.hasAttribute('data-hour')) continue
    const which=Number(btn.getAttribute('data-hour'))
    btn.id='hour-'+which
    btn.onclick=()=>update(+day.value*6+which,'hour-'+which)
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
