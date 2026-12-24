import { lowerBound } from '../lib/proof.js'
import { price, stamp, exact } from './ui.js'

// Bound the path by what could be seen when the outcome was recorded. Only
// the open may be shown if the order filled on the opening quote of a bar.
export function evidenceWindow(row,market,limit=38) {
  if (!market || market.symbol!==row.symbol || ['edited','missing','different','gap'].includes(row.state)) return []
  const step=market.step
  const practice=Number.isInteger(row.observedCount)
  if(practice&&(row.observedCount<1||row.observedCount>market.bars.length))return []
  const bars=practice?market.bars.slice(0,row.observedCount):market.bars
  const boundary=row.at??Math.min(row.end,bars.at(-1).t+step)
  const lower=Math.max(0,lowerBound(bars,row.t)-4)
  const upper=lowerBound(bars,boundary-step+1)
  const sample=bars.slice(lower,upper)
  if(step && practice && row.at===bars.at(-1).t && ['manual','target','stop','missed'].includes(row.state)){
    const {t,o}=bars.at(-1)
    sample.push({t,o,h:o,l:o,c:o,instant:true})
  } else if(!practice && step && row.at!==null && ['target','stop','missed','invalidated'].includes(row.state)){
    const next=bars[lowerBound(bars,row.at)]
    if(next?.t===row.at && (row.at===row.entryAt||row.state==='missed'||
       (row.exit!=null&&row.exit===next.o))) {
      sample.push({t:next.t,o:next.o,h:next.o,l:next.o,c:next.o,instant:true})
    }
  }
  if(sample.length<=limit)return sample
  const instant=practice&&sample.at(-1)?.instant?sample.pop():null
  const size=Math.ceil(sample.length/Math.max(1,limit-(instant?1:0)))
  const packed=[]
  for(let i=0;i<sample.length;i+=size) {
    const slice=sample.slice(i,i+size)
    let h=-Infinity,l=Infinity
    for(const b of slice){h=Math.max(h,b.h);l=Math.min(l,b.l)}
    packed.push({t:slice[0].t,o:slice[0].o,h,l,c:slice.at(-1).c,group:slice.length,through:slice.at(-1).t+(slice.at(-1).instant?0:step)})
  }
  if(instant)packed.push(instant)
  return packed
}

export function timeline(row,market,fit=false) {
  const bars=evidenceWindow(row,market)
  if (!bars.length) return ''
  const plan=fit?[]:[row.target,row.stop]
  const max=Math.max(row.exit??row.planned,row.planned,...plan,...bars.map(b=>b.h))
  const min=Math.min(row.exit??row.planned,row.planned,...plan,...bars.map(b=>b.l))
  const y=v=>max===min?96:15+(max-v)*162/(max-min)
  const x=i=>18+384*(i+0.5)/bars.length
  const high=row.dir===1?row.target:row.stop, low=row.dir===1?row.stop:row.target
  const levels=[[high,row.dir===1?'gain':'loss'],[row.planned,'entry'],[low,row.dir===1?'loss':'gain']]
  const entered=row.entryAt==null?-1:Math.max(0,lowerBound(bars,row.entryAt+1)-1)
  const w=Math.min(22,228/bars.length)
  const through=b=>b.through??b.t+(b.instant?0:market.step)
  const candles=bars.map((b,i)=>{
    const cx=x(i), tone=(b.t<row.t?'before ':'')+(b.c>=b.o?'rise':'fall')
    return `<g class="path-candle candle ${tone}" data-step="${i}" data-instant="${Boolean(b.instant)}" data-t="${through(b)}" data-price="${price(b.c)}" data-x="${cx}">
      <path d="M${cx} ${y(b.h)}V${y(b.l)}"/>
      <rect x="${cx-w/2}" width="${w}" y="${y(Math.max(b.o,b.c))}" height="${Math.max(2,Math.abs(y(b.c)-y(b.o)))}" />
      <rect x="${cx-192/bars.length}" width="${384/bars.length}" height="193" fill="transparent"/></g>`
  }).join('')
  const levelLines=levels.filter(([v])=>v>=min&&v<=max).map(([v,ink])=>`<path class="level ${ink}" d="M5 ${y(v)}H415"/>`).join('')
  const last=bars.at(-1)
  const mode=Number.isInteger(row.observedCount)
  const stage=entered===-1?'':`<path d="M${x(entered)} 3V${mode&&row.entry!=null?y(row.entry):186}" class="entry-line"/>
    <path d="M${x(entered)-6} 3h12l-6 8Z" class="entry-mark"/>`
  const exit=Number.isFinite(row.exit)?`<g class="exit-mark" pointer-events="none">
    ${mode?`<path d="M${x(bars.length-1)} ${y(row.exit)}V192" class="entry-line"/>`:''}
    <path d="M${x(bars.length-1)} ${y(row.exit)}h.01" class="exit-ring"/><path d="M${x(bars.length-1)} ${y(row.exit)}h.01" class="exit-ring inner"/><path d="M${x(bars.length-1)} ${y(row.exit)}h.01" class="exit-dot"/>
    </g>`:''
  const cursor=`<rect id="trace-cursor" x="${x(bars.length-1)-w}" width="${2*w}" y="0" height="192" data-radius="${w}"/>`
  const mark=mode&&entered>=0&&Number.isFinite(row.entry)?`<path d="M${x(entered)} ${y(row.entry)}h.01" class="entry-dot" pointer-events="none"/>`:''
  const timeAt=t=>exact(t).slice(11,t%1000?23:t%60000?19:16)
  const from=mark?`<span class="trade-in" style="--anchor:${100*x(entered)/420}%">Entry ${timeAt(row.entryAt)} · ${price(row.entry)}</span>`:''
  const to=mode&&exit?`<span class="trade-out" style="--anchor:${100*x(bars.length-1)/420}%">Exit ${timeAt(row.at)} · ${price(row.exit)}</span>`:''
  const labels=max===min?[max]:[max,(max+min)/2,min]
  const scale=labels.map(v=>`<span style="top:${100*y(v)/192}%">${price(v)}</span>`).join('')
  const note=mode&&last.instant?'Last bar · opening quote only':bars.some(b=>b.group)?'Grouped midpoint candles':market.step?'Midpoint at close':'Midpoint ticks'
  return `<section class="trace" data-scope="${mode?'practice':'signal'}">
    <div class="trace-levels">
      <div>Stop<b>${price(row.stop)}</b></div>
      <div>Planned entry<b>${price(row.planned)}</b></div>
      <div>Target<b>${price(row.target)}</b></div>
    </div>
    ${mode?`<div class="trace-price"><div class="trace-scale" aria-hidden="true">${scale}</div><div class="marked-path">${from}${to}`:''}
    <svg viewBox="0 0 420 192" preserveAspectRatio="none" role="img" aria-label="Price path with stop, planned entry and target">
      ${levelLines}${cursor}${candles}${stage}${mark}${exit}
    </svg>${mode?'</div></div>':''}
    <div class="trace-labels">
      ${mode?'<button type="button" class="fit-choice" aria-label="'+(fit?'Show full plan':'Fit prices')+'" data-fit="'+fit+'">'+(fit?'Show full plan':'Fit prices')+'</button>':'<span>'+note+'</span>'}
      ${mode?'<span>'+note+'</span>':(exit?'<span class="exit-key">Exit midpoint</span>':'')+(entered>=0?'<span class="entry-key">Entry bucket</span>':'')}
    </div>
    <div class="trace-readout"><output for="trace-at">${stamp(through(last))} UTC · ${price(last.c)}</output>
      ${bars.length>1?`<input id="trace-at" type="range" aria-label="Inspect price observation" min="0" max="${bars.length-1}" value="${bars.length-1}" step="1">`:''}
    </div>
  </section>`
}

export function bindTimeline(panel) {
  const cursor=panel.querySelector('#trace-cursor')
  const slider=panel.querySelector('#trace-at')
  if(!slider||!cursor)return
  const steps=panel.querySelectorAll('[data-step]')
  function inspect(i) {
    const bar=steps[i].dataset
    slider.value=i
    const detailed=slider.closest('.trace').dataset.scope==='practice'
    const clock=detailed?exact(Number(bar.t)).replace('.000',''):stamp(Number(bar.t))+' UTC'
    const open=detailed&&bar.instant==='true'?'Open ':''
    const label=clock+' · '+open+bar.price
    slider.setAttribute('aria-valuetext',label)
    panel.querySelector('.trace-readout output').textContent=label
    cursor.setAttribute('x',String(+bar.x-Number(cursor.dataset.radius)))
    slider.style.setProperty('--pct',100*i/(steps.length-1)+'%')
  }
  slider.oninput=()=>inspect(Number(slider.value))
  steps.forEach((g,i)=>{
    // The dialog itself can appear under a stationary mouse.
    g.onpointermove=e=>{if(e.movementX||e.movementY)inspect(i)}
    g.onclick=()=>inspect(i)
  })
  inspect(steps.length-1)
}
