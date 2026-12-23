import { holdout } from '../lib/research.js'
import { badge,control,day,multiple,percent,stamp,tone } from './ui.js'

// The status is stored in saved reports, whose digest covers it. Only the words on the page differ.
export const splitLabel=status=>status==='Positive holdout'?'Later sample above zero':status

// Preserve publication order in the display. Every row crossing the cutoff
// stays out of the earlier score, even if its entry was known at the cutoff.
export function periods(rows,fraction) {
  const all=rows.filter(r=>r.state!=='different'&&r.state!=='edited').sort((a,b)=>a.t-b.t)
  const split=holdout(all,fraction)
  const boundary=all.findIndex(r=>r.t>=split.cutoff)
  const samples=all.map(row=>({
    time:row.t, net:row.net, later:row.t>=split.cutoff,
    purged:row.t<split.cutoff && (row.at==null || row.at>=split.cutoff)
  }))
  return { samples, split, boundary }
}

function outcomeBars(samples,boundary) {
  const max=Math.max(1,...samples.map(p=>p.purged?0:Math.abs(p.net||0)))
  const span=900, step=span/samples.length, w=step*.78
  const bars=samples.map((p,i)=>{
    const x=i*step+step*.11, h=Math.max(Math.abs(p.net||0)*76/max,2)
    if(p.net==null||p.purged) return `<rect x="${x}" y="80" width="${w}" height="8" class="none"/>`
    return `<rect x="${x}" y="${p.net>0?84-h:84}" width="${w}" height="${h}" class="${p.later?'later':'earlier'}"/>`
  }).join('')
  const pct=boundary/samples.length*100
  return `<div class="split-plot" style="--cut:${pct}%">
    <div class="split-kpis"><span>+${max.toFixed(2)}R</span><span>0R</span><span>−${max.toFixed(2)}R</span></div>
    <svg viewBox="0 0 900 168" preserveAspectRatio="none" aria-label="Net R per published signal before and after the split" role="img">
      <path class="zero" d="M0 84H900"/>${bars}
    </svg>
    <span class="divider" data-cut="${day(samples[boundary].time)}" aria-hidden="true"></span>
    <div class="split-days"><span>${day(samples[0].time)}</span><span>${day(samples.at(-1).time)}</span></div>
  </div>`
}

function metricSet(label,values) {
  return `<div><span>${label}</span>
    <strong class="${tone(values.avg)}">${multiple(values.avg)}</strong>
    <small>${values.n} scored · ${percent(values.rate)} positive</small></div>`
}

export function splitContent(rows,fraction) {
  const {samples,split,boundary}=periods(rows,fraction)
  if(!samples.length)return '<p>No comparable entries in this market.</p>'
  const delta=split.test.n && split.train.n?split.test.avg-split.train.avg:null
  return `<div class="era-info">${metricSet('Earlier',split.train)}<span class="era-delta">Change <b class="${tone(delta)}">${multiple(delta)}</b></span>${metricSet('Later',split.test)}</div>
    ${outcomeBars(samples,boundary)}
    <div class="era-summary">
      <span>Split ${stamp(split.cutoff)} UTC · ${split.purged} excluded at cutoff</span>
      ${badge(splitLabel(split.status),'neutral')}
    </div>`
}

export function splitPanel(rows,fraction) {
  return `<section class="panel split-panel" id="periods" aria-label="Earlier against later signals, net R per signal">
    <div class="era-result">${splitContent(rows,fraction)}</div>
    ${control({id:'ctrl-fraction',label:'Later share',hint:'Or drag the divider',min:15,max:50,step:5,value:Math.round(100*fraction),unit:'%',attrs:'data-field="fraction" data-unit="%"'})}
    <p class="helper">Changing a rule after seeing these outcomes makes the later sample exploratory. Test again on new observations.</p>
  </section>`
}

// Drag the divider on the plot. The slider stays the keyboard path.
export function connectDivider() {
  const root=document.getElementById('periods')
  if(!root)return
  const input=root.querySelector('#ctrl-fraction')
  let pointer=null, start, bounds
  const drag=e=>{
    const pct=100*(1-(e.clientX-bounds.left)/bounds.width)
    const next=String(Math.min(50,Math.max(15,Math.round(pct/5)*5)))
    if(next!==input.value) {
      input.value=next
      input.dispatchEvent(new Event('input',{bubbles:true}))
    }
  }
  root.onpointerdown=e=>{
    if(!(e.target instanceof Element)||pointer!=null||e.button!==0)return
    const region=e.target.closest('.split-plot')
    if(!region)return
    pointer=e.pointerId
    start=input.value
    bounds=region.getBoundingClientRect()
    root.setPointerCapture(pointer)
    drag(e)
  }
  root.onpointermove=e=>{ if(pointer===e.pointerId) drag(e) }
  const end=e=>{
    if(e.pointerId!==pointer)return
    pointer=null
    if(e.type==='pointercancel')input.value=start
    input.dispatchEvent(new Event('change',{bubbles:true}))
  }
  root.onpointerup=root.onpointercancel=root.onlostpointercapture=end
}
