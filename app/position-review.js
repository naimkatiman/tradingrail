import { escape,exact,icon,option,price,stamp } from './ui.js'
import { money,trend } from './trade-review.js'
import { positionContext } from '../lib/portfolio.js'
import { highest } from '../lib/extent.js'

const labels={ quick:'Larger after loss',size:'≥ 2× median',stop:'No recorded stop',all:'All positions' }
const minutes=ms=>ms<60000?Math.floor(ms/1000)+' s':ms<3600000?Math.floor(ms/60000)+' min':ms<86400000?(ms/3600000).toFixed(1)+' h':Math.floor(ms/86400000)+' days'

function historyPlot(entry, history, unit) {
  const rows=[...history,entry]
  const max=highest(rows.map(x=>x.lots))
  const bars=rows.map((tr,index)=>{
    const active=index===history.length
    const label=stamp(tr.t)+' UTC · '+price(tr.lots)+' '+unit+' · '+money(tr.net)
    return `<span class="size-column ${active?'current':''}" style="--h:${tr.lots/max*100}%" title="${escape(label)}"></span>`
  }).join('')
  const marker=entry.baseline?`<span class="typical" style="bottom:${entry.baseline/max*100}%"><b>Median ${price(entry.baseline)}</b></span>`:''
  return `<div class="size-plot" role="img" aria-label="Sizes for ${history.length} earlier closes and the current position, which used ${price(entry.lots)} ${unit}">
    ${bars}${marker}</div><div class="size-axis"><span>${history.length} prior closes</span><span>This entry</span></div>`
}

export function patternPanel(ctx,r) {
  const unit=ctx.data?.broker?'units':'lots'
  const counts=Object.fromEntries(r.flags.map(x=>[x.key,x.n]))
  counts.all=r.rows.length
  const key=ctx.pattern??Object.keys(labels).find(k=>counts[k])
  if (!key) return ''
  const focus=positionContext(r.rows,key,ctx.record)
  const select=`<select id="pattern" aria-label="Review pattern">${Object.keys(labels).map(k=>option(k,labels[k]+' · '+counts[k],key)).join('')}</select>`
  if(!focus)return `<section id="pattern-panel" class="panel"><div class="card-head"><h2>Review</h2>${select}</div>
    <p class="helper">No positions match this pattern. Choose another pattern to inspect the history.</p></section>`
  const {entry:e,history,prior,elapsed,cursor,total,ratio}=focus
  const change=ratio==null?'No baseline':Number(ratio.toPrecision(3))+'×'
  const compared=prior?Number((e.lots/prior.lots).toPrecision(3))+'× previous trade':'First recorded position'
  const vsMedian=ratio==null?'':change+' prior median'
  const nav=`<div class="pattern-pager">
    <button type="button" id="older-position" aria-label="Earlier position" data-walk="-1" ${!cursor?'disabled':''}>${icon('left')}</button>
    <span>${cursor+1} of ${total}</span>
    <button type="button" id="newer-position" aria-label="Later position" data-walk="1" ${cursor===total-1?'disabled':''}>${icon('right')}</button></div>`
  return `<section class="panel inspection" id="pattern-panel">
   <div class="movement">
    <header><h2>Position size</h2>${select}</header>
    <div class="scale-top"><div><small>Entry vs ${history.length}-trade median</small><strong>${change}</strong></div>
      <div><b>${escape(e.symbol)} · ${e.dir===1?'Buy':'Sell'}</b><span>${price(e.lots)} ${unit}</span></div></div>
    ${historyPlot(e,history,unit)}
    ${nav}
   </div>
   <div class="sequence">
    <h2 class="trade-identity-heading">${ctx.data?.broker?'Deal':'Position'} ${escape(e.id)}</h2>
    <small>${exact(e.open)} · ${escape(e.symbol)}</small>
    <div class="event">
      <small>Last ${escape(e.symbol)} close</small>
      <strong class="${trend(prior?.net)}">${prior?money(prior.net):'–'}</strong>
      <span>${prior?stamp(prior.t)+' UTC · '+price(prior.lots)+' '+unit:'No prior close'}</span>
    </div>
    <div class="elapsed">${icon('clock',15)} ${prior?minutes(elapsed)+' later':'First observed entry'}</div>
    <div class="event">
      <small>New position</small><strong>${price(e.lots)} ${unit}</strong>
      <span>${stamp(e.open)} UTC</span>
      <span class="entry-sizes">${compared}${vsMedian?' · '+vsMedian:''}</span>
    </div>
    <div class="event end"><small>Closed result</small>
      <strong class="${trend(e.net)}">${money(e.net)}</strong>
      <span>${exact(e.t)}</span>
      ${e.charges?'<span>'+Object.entries(e.charges).filter(([,v])=>v!=null).map(([k,v])=>k+' '+money(v)).join(' · ')+'</span>':''}
    </div>
    <small>${ratio==null?'Five earlier closes are needed for a size comparison.':e.flags.map(k=>labels[k]).join(' · ')||'No pattern flagged.'}</small>
   </div>
  </section>`
}

export function connectPattern(ctx,r,refresh) {
  const host=document.getElementById('pattern-panel')
  if(!host)return
  const dropdown=host.querySelector('select')
  dropdown.onchange=()=>{ctx.pattern=dropdown.value;ctx.record=null;refresh('pattern')}
  const focus=positionContext(r.rows,dropdown.value,ctx.record)
  if(!focus)return
  const move=step=>{
    const value=Math.max(0,Math.min(focus.total-1,focus.cursor+step))
    if(value===focus.cursor)return
    ctx.record=value
    const keep=step>0?'newer-position':'older-position'
    refresh()
    const target=document.getElementById(keep)
    if(target && !target.hasAttribute('disabled'))target.focus({preventScroll:true})
    else document.getElementById(step>0?'older-position':'newer-position')?.focus({preventScroll:true})
  }
  host.querySelectorAll('button').forEach(b=>{
    b.onclick=()=>move(Number(b.dataset.walk))
    b.onkeydown=e=>{
      if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();move(e.key==='ArrowRight'?1:-1)}
    }
  })
}
