import { views, available } from '../lib/workspace.js'
import { names, icon } from './ui.js'

const labels={signals:'Signals',lab:'Lab',market:'FX',journal:'Trades',risk:'Risk',replay:'Replay'}
const groups={signals:'Research',journal:'Portfolio',replay:'Practice'}
const order=['signals','lab','market','journal','risk','replay']

// Each tool carries its full name (drawer) and a one-word label (desktop rail and phone dock).
export function navigation(compact=false) {
  return order.map(key=>{
    const group=!compact&&groups[key]?'<h2>'+groups[key]+'</h2>':''
    return group+`<a href="#${key}" data-tool="${key}" title="${names[key]}">
      <span class="tool-glyph">${icon(key,22)}</span>
      ${compact?'':`<span class="tool-title">${names[key]}</span>`}<span class="tool-short">${labels[key]}</span>${compact?'':'<small></small>'}
    </a>`
  }).join('')
}

// Utilities sit behind one labelled More button on the desktop rail and are listed in full in the phone drawer.
export function railMore() {
  const tool=(action,label,ico)=>`<button type="button" class="rail-link" data-action="${action}">${icon(ico,20)}<span class="tool-title">${label}</span></button>`
  return `<div class="rail-bottom">
    <button type="button" class="rail-more" aria-expanded="false" aria-controls="rail-menu" title="Guide, records, source and workspace">${icon('more',22)}<span class="tool-short">More</span></button>
    <div class="rail-menu" id="rail-menu" role="group" aria-label="More">
      ${tool('guide','Guide & methods','book')}
      ${tool('records','Public records','file')}
      <a class="rail-link source-link" href="https://github.com/naimkatiman/tradingrail" target="_blank" rel="noopener noreferrer">${icon('code',20)}<span class="tool-title">Source on GitHub</span></a>
      ${tool('clear','Clear workspace','trash')}
      <div class="privacy">${icon('lock',18)}<div><b>Local only</b><small>Files stay on this device</small></div></div>
    </div>
  </div>`
}

export function connectMore(rail) {
  const more=rail.querySelector('.rail-more'),list=rail.querySelector('.rail-menu')
  const items=()=>Array.from(list.querySelectorAll('a,button:not([hidden])'))
  const set=(open,focus)=>{
    more.setAttribute('aria-expanded',String(open))
    if(open&&focus)items()[0]?.focus()
    if(!open&&focus)more.focus()
  }
  more.addEventListener('click',()=>set(more.getAttribute('aria-expanded')!=='true',true))
  list.addEventListener('click',event=>{if(event.target instanceof Element&&event.target.closest('a,button'))set(false,false)})
  rail.addEventListener('keydown',event=>{
    if(more.getAttribute('aria-expanded')!=='true')return
    if(event.key==='Escape'){event.preventDefault();set(false,true);return}
    if(!(event.target instanceof Element)||!list.contains(event.target))return
    const all=items(),i=all.indexOf(event.target)
    const to={ArrowDown:(i+1)%all.length,ArrowUp:(i+all.length-1)%all.length,Home:0,End:all.length-1}[event.key]
    if(to!==undefined){event.preventDefault();all[to].focus()}
  })
  rail.addEventListener('focusout',event=>{
    const next=event.relatedTarget
    if(next instanceof Node&&(list.contains(next)||next===more))return
    if(next)set(false,false)
  })
  document.addEventListener('pointerdown',event=>{
    if(event.target instanceof Node&&!list.contains(event.target)&&!more.contains(event.target))set(false,false)
  },true)
}

export function updateTools(ctx) {
  const ready=available(ctx.data),m=ctx.data.market
  const n=ctx.practice?.history.length||0
  const state={
    signals:ctx.data.signals.length+' signals',
    lab:(m?.bars.length||0).toLocaleString('en-US')+(m?.step?' candles':' ticks'),
    journal:ctx.data.trades.length+(ctx.data.broker?' deals':' positions'),
    risk:ctx.data.equity.length+' snapshots',
    replay:ctx.practice?.position?'Position open':n?n+' attempt'+(n===1?'':'s'):'Practice only'
  }
  const dock=document.getElementById('tools')
  if(!dock.children.length)dock.innerHTML=navigation(true)
  for(const link of document.querySelectorAll('nav a[data-tool]')){
    const key=link.getAttribute('data-tool')
    const sub=link.querySelector('small')
    const info=key==='market'?'ECB daily rates':ready[key]?(ctx.view==='market'&&ctx.data.demo?'Demo · ':'')+state[key]:'Add data'
    if(sub&&sub.textContent!==info)sub.textContent=info
    link.setAttribute('aria-label',labels[key]+' · '+names[key])
    link.setAttribute('aria-description',info)
    link.classList.toggle('needs-data',key!=='market'&&!ready[key])
    if(key===ctx.view) link.setAttribute('aria-current','page')
    else link.removeAttribute('aria-current')
  }
}

export function toolKeys(event) {
  const target=event.target
  if(!(target instanceof HTMLAnchorElement)||!target.matches('nav a[data-tool]')||event.altKey||event.ctrlKey||event.metaKey)return
  const links=Array.from(target.closest('nav').querySelectorAll('a'))
  const i=links.indexOf(target),n=links.length
  const destinations={ArrowRight:(i+1)%n,ArrowLeft:(i+n-1)%n,ArrowDown:(i+1)%n,ArrowUp:(i+n-1)%n,Home:0,End:n-1}
  if(Object.hasOwn(destinations,event.key)){
    event.preventDefault()
    links[destinations[event.key]].focus()
  }
}
