import { card, day } from './ui.js'
import { money, trend } from './trade-review.js'
import { pnlCalendar, intensity } from '../lib/calendar.js'

// A day cell has room for a few characters: whole units, thousands as k.
export function compact(n){
  if(!Number.isFinite(n))return '–'
  const a=Math.abs(n),sign=n>=.5?'+':n<=-.5?'-':''
  const body=a>=9999.5?Math.round(a/1000)+'k':a>=999.5?(Math.round(a/100)/10)+'k':String(Math.round(a))
  return sign+body
}
const weekdays=['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
// Daily results by close date on the trader's clock, one small table per month.
export function calendarCard(ctx,r){
  const cal=pnlCalendar(r.rows,ctx.offset??0)
  if(!cal.days)return ''
  const unit=ctx.data.broker?' '+ctx.data.broker.currency:''
  const cell=c=>{
    if(!c)return '<td class="cal-empty"></td>'
    const label=day(c.date)+' · '+(c.net===null?'no closed trades':money(c.net)+unit+' · '+c.n+(c.n===1?' trade':' trades'))
    const level=intensity(c.net,cal.scale),side=c.net>0?'up':c.net<0?'down':'flat'
    return c.net===null?`<td class="cal-day" title="${label}"><span>${c.day}</span></td>`:
      `<td class="cal-day cal-${side} cal-${level}" title="${label}" aria-label="${label}"><span>${c.day}</span><b>${compact(c.net)}</b></td>`
  }
  const months=[...cal.months].reverse().map(m=>`<div class="cal-month">
    <div class="cal-head"><h3>${m.label}</h3><span class="${trend(m.net)}">${money(m.net)}${unit}</span><small>${m.green} of ${m.traded} trading days up</small></div>
    <div class="cal-scroll" tabindex="0" role="region" aria-label="${m.label} daily results"><table class="cal-table"><thead><tr>${weekdays.map(d=>'<th scope="col">'+d+'</th>').join('')}</tr></thead>
    <tbody>${m.weeks.map(w=>'<tr>'+w.map(cell).join('')+'</tr>').join('')}</tbody></table></div></div>`).join('')
  const extremes=cal.best&&cal.worst?`<p class="helper">Best day ${day(cal.best.date)} ${money(cal.best.net)}${unit}. Worst day ${day(cal.worst.date)} ${money(cal.worst.net)}${unit}. Days follow the close time on your clock${ctx.offset?'':', UTC'}.${cal.hidden?' Showing the latest 12 months.':''}</p>`:''
  return card('Daily P&amp;L',extremes+'<div class="cal-months">'+months+'</div>','','calendar')
}

