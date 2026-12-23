import { day, time, exact, price, multiple, amount, percent, escape } from './ui.js'
import { niceScale } from './scale.js'

// Colours live in base.css. A line's role is its class.
export const frame = '<div class="plot" tabindex="0" role="group" aria-label="Interactive chart. Use left and right arrow keys to inspect values."></div>'
const formats = { r:v=>multiple(v,false), pct:percent, money:amount, candle:price }
const signed = { r:v=>multiple(v), pct:percent, money:amount }

export function chartData(ctx,r) {
  if (ctx.view === 'replay') {
    const n=r.cursor
    return { points:ctx.data.market.bars.slice(Math.max(0,n-55),n), format:'candle',
      lines:[], levels:r.position?.signal, fill:r.position?.entry, step:ctx.data.market.step }
  }
  if (ctx.view === 'risk') {
    return { points:r.series, format:'pct',lines:[['equity','Equity','ink-main'],['balance','Balance','ink-second']] }
  }
  if (ctx.view === 'journal') {
    return { points:r.series, format:'money',lines:[['net',ctx.data?.broker?'Settled P&L':'Net P&L','ink-main']] }
  }
  const series=r.summary.series
  if (!series.length) return { points:[], lines:[], format:'r' }
  const orders=new Map(r.rows.map(row=>[row.id,row]))
  const points=[{t:Math.min(series[0].t,r.rows[0].t),net:0,gross:0,drawdown:0},
    ...series.map(p=>({...p,order:orders.get(p.id)}))]
  if (ctx.chart === 'drawdown') return { points:points.map(p=>({...p, drawdown:-p.drawdown})),
    format:'r', lines:[['drawdown','Drawdown','ink-loss']] }
  return { points,format:'r',lines:[['net','After costs','ink-main'],['gross','Before costs','ink-second']] }
}

export function legend(data) {
  return '<div class="legend">'+data.lines.map(([,name,ink])=>
    '<span><i class="'+ink+'"></i>'+name+'</span>').join('')+'</div>'
}

function axisLabel(v,format) {
  if (format==='pct') return +(v*100).toPrecision(4)+'%'
  if (format==='candle') return price(v)
  const value = Math.abs(v)>9999 ? Intl.NumberFormat('en',{notation:'compact'}).format(v) : +v.toPrecision(4)
  return value + (format==='r'?'R':'')
}

function shape(points,key,x,y,width) {
  // Preserve both extremes in each horizontal bucket on a dense account curve.
  const step = Math.max(1,Math.floor(points.length/width))
  const path = []
  let start=true
  for(let i=0; i<points.length; i+=step) {
    let min=i,max=i
    for(let j=i+1;j<Math.min(i+step,points.length);j++) {
      if (points[j][key]<points[min][key]) min=j
      if (points[j][key]>points[max][key]) max=j
    }
    const end=Math.min(i+step,points.length)-1
    const indices=step===1?[i]:[...new Set([i,Math.min(min,max),Math.max(min,max),end])]
    for(const idx of indices) {
      const value=points[idx][key]
      if (!Number.isFinite(value)) { start=true;continue }
      path.push((start?'M':'L')+x(idx).toFixed(2)+' '+y(value).toFixed(2))
      start=false
    }
  }
  return path.join('')
}

// Only the two-edge cost result can be replayed at several cost levels.
export function canExtrude(data) {
  return data.format==='r' && data.lines.length===2 && data.points.length>1 &&
    data.points.every(p=>Number.isFinite(p.net)&&Number.isFinite(p.gross))
}

// Exit slider, step buttons and Inspect. Shared by the flat and 3D results.
export function connectProbe(panel,points,openRow,onMove,drawdown=false) {
  const probe=panel?.querySelector('.price-probe'),track=probe?.querySelector('input')
  if(!track||points.length<2)return null
  const api={index:points.length-1,set(i){
    const index=api.index=Math.max(1,Math.min(points.length-1,i)),p=points[index]
    track.value=index
    track.style.setProperty('--pct',(points.length===2?100:100*(index-1)/(points.length-2))+'%')
    const values=drawdown?'Drawdown '+multiple(Math.abs(p.drawdown)<5e-7?0:p.drawdown):
      'Gross '+multiple(p.gross)+' · Costs '+multiple(-p.cost||0)+' · Net '+multiple(p.net)
    for(const b of probe.querySelectorAll('[data-probe-step]')){
      const next=index+Number(b.dataset.probeStep)
      b.disabled=next<1||next>=points.length
    }
    track.setAttribute('aria-valuetext',index+' · '+exact(p.t)+' · '+values)
    probe.querySelector('[data-probe-index]').textContent=index
    probe.querySelector('time').textContent=exact(p.t).replace('.000','').replace(/:00 UTC$/,' UTC')
    probe.querySelector('output').innerHTML=values.split(' · ').map(v=>'<span>'+v+'</span>').join(' ')
    const details=probe.querySelector('.open-probe')
    const name='Inspect '+p.id+' · This signal '+multiple(p.order.net)
    details.setAttribute('aria-label',name)
    details.title=name
    onMove?.(index)
  }}
  track.max=String(points.length-1)
  track.oninput=()=>api.set(+track.value)
  for(const b of probe.querySelectorAll('[data-probe-step]'))b.onclick=()=>{
    api.set(api.index+Number(b.dataset.probeStep))
    if(b.disabled)track.focus({preventScroll:true})
  }
  probe.querySelector('.open-probe').onclick=()=>openRow(points[api.index].id)
  api.index=Math.min(+track.value,points.length-1)
  return api
}

export function plot(el,data,openRow=null,practice=null) {
  if (!el) return
  const { lines, format, levels } = data
  const sizeLimit=practice?.candles??(el.clientWidth<500?24:55)
  const points=practice?data.points.slice(-sizeLimit):data.points
  if(practice) {
    const picker=el.closest('.practice-desk').querySelector('#desk-window')
    const counts=[12,24,55].filter(n=>n===55||n<data.points.length)
    picker.innerHTML=counts.map(n=>'<option value="'+n+'"'+(Math.min(data.points.length,n)===points.length?' selected':'')+'>Last '+Math.min(data.points.length,n)+'</option>').join('')
    picker.disabled=counts.length<2
  }
  if (!points.length) {
    el.innerHTML='<p class="empty">No scored outcomes. Review the unscored rows or adjust the input period.</p>'
    el.onpointermove=el.onpointerdown=el.onkeydown=el.onclick=el.onpointerleave=el.onblur=null
    return
  }
  const width=Math.max(230,el.clientWidth), height=Math.max(140,el.clientHeight)
  const candle=format==='candle',narrow=width<560
  const fields=candle?['h','l']:lines.map(line=>line[0])
  let low=candle?Infinity:0, high=candle?-Infinity:0
  for(const p of points) for(const key of fields) if (Number.isFinite(p[key])) {
    low=Math.min(low,p[key]); high=Math.max(high,p[key])
  }
  if (levels) { low=Math.min(low,levels.stop,levels.target); high=Math.max(high,levels.stop,levels.target) }
  if(candle&&low===high) {
    const padding=Math.abs(low)*.0005 || .01
    low-=padding
    high+=padding
  }
  const {min,max,ticks:rows}=niceScale(low,high,height<220?4:5,candle?.01:1)
  const costs=format==='r'&&lines.length===2
  const axis=(candle?Math.min(100,Math.max(52,price(high).length*7.6+12)):format==='r'?46:58)
  const room=candle?(levels?54:14):(narrow&&!costs)||lines[0][0]==='drawdown'?16:costs?84:78
  const left=axis,right=width-room,top=14,bottom=height-28,size=right-left
  const unit=size/(points.length-(candle?0:1)||1)
  const x=i=>left+(i+(candle?0.5:0))*unit
  const y=v=>bottom-(v-min)/(max-min||1)*(bottom-top)
  const svg=['<svg width="100%" height="100%" viewBox="0 0 '+width+' '+height+'" aria-hidden="true">']
  for(const v of rows)svg.push('<path class="'+(v===0?'zero':'grid')+'" d="M'+left+' '+y(v)+'H'+right+'"/>',
    '<text x="'+(left-10)+'" y="'+(y(v)+4)+'" text-anchor="end">'+axisLabel(v,format)+'</text>')
  const ticks=Math.min(points.length,Math.max(2,Math.floor(size/96)))
  const singleDay = points.at(-1).t-points[0].t<86400000
  for(let i=0;i<ticks;i++) {
    const index=Math.round(i*(points.length-1)/(ticks-1||1))
    const label=singleDay?time(points[index].t):day(points[index].t)
    svg.push('<text x="'+x(index)+'" y="'+(height-7)+'" text-anchor="'+(i===0?'start':i===ticks-1?'end':'middle')+'">'+label+'</text>')
  }
  const last=points.at(-1)
  if (candle) {
    if(practice&&!data.step)svg.push('<path d="'+shape(points,'c',x,y,size)+'" class="line ink-second"/>')
    points.forEach((p,i)=>{
      const tone=p.c>=p.o?'rise':'fall'
      const w=Math.min(22,Math.max(1,unit*0.62))
      svg.push('<g class="candle '+tone+'"><path d="M'+x(i)+' '+y(p.h)+'V'+y(p.l)+'"/><rect x="'+(x(i)-w/2)+'" width="'+w+
        '" height="'+Math.max(1,Math.abs(y(p.c)-y(p.o)))+'" y="'+y(Math.max(p.c,p.o))+'"/></g>')
    })
    svg.push('<path class="last-price" d="M'+left+' '+y(last.c)+'H'+right+'"/>')
    const tags=levels?[['Stop',levels.stop,'loss'],['Target',levels.target,'gain'],['Entry',data.fill,'entry']]:[]
    tags.sort((a,b)=>y(a[1])-y(b[1]))
    let labelY=0
    for(const [i,[label,level,tone]] of tags.entries()) {
      if(!Number.isFinite(level))continue
      labelY=Math.min(bottom+4-(tags.length-i-1)*16,Math.max(labelY+16,y(level)+4))
      svg.push('<path class="level '+tone+'" d="M'+left+' '+y(level)+'H'+right+'"/><text class="price-label '+tone+'" x="'+(right+7)+'" y="'+labelY+'">'+label+'</text>')
    }
  } else {
    const main=lines[0][0],path=shape(points,main,x,y,size)
    const whole=points.length>1&&points.every(p=>Number.isFinite(p[main]))
    if(costs&&whole){
      // The band between the two lines is the cost, drawn at true size.
      const edge=shape([...points].reverse(),main,i=>x(points.length-1-i),y,size).replace('M','L')
      svg.push('<path class="cost-band" d="'+shape(points,'gross',x,y,size)+edge+'Z"/>')
    } else if(main==='drawdown'&&whole)svg.push('<path class="loss-band" d="'+path+'L'+right+' '+y(0)+'L'+left+' '+y(0)+'Z"/>')
    for(let j=lines.length-1;j>=0;j--) {
      const [key,,ink]=lines[j]
      svg.push('<path class="line '+ink+'" d="'+shape(points,key,x,y,size)+'"/>')
      if(Number.isFinite(last[key])) svg.push('<circle class="end '+ink+'" cx="'+x(points.length-1)+'" cy="'+y(last[key])+'" r="3.5"/>')
    }
    // Direct labels at the last value, spread apart when the lines are close.
    // The figures above the chart name the lines, so only the values stand here.
    const gap=17
    const tags=((narrow&&!costs)||main==='drawdown'?[]:lines).filter(([key])=>Number.isFinite(last[key])).map(([key,,ink])=>({ink,value:signed[format](last[key]),at:y(last[key])})).sort((a,b)=>a.at-b.at)
    const total=(tags.length-1)*gap
    let from=tags.length?Math.max(top+6,Math.min(bottom-total,tags.reduce((s,t)=>s+t.at,0)/tags.length-total/2)):0
    for(const tag of tags){
      svg.push('<text class="direct '+tag.ink+'" x="'+(right+(costs?15:11))+'" y="'+(from+4)+'"><tspan>'+tag.value+'</tspan></text>')
      from+=gap
    }
  }
  el.innerHTML=svg.join('')+'</svg><div class="cross" hidden></div><div class="tooltip" aria-live="polite" hidden></div>'
  const boxNode=el.querySelector('.tooltip'), ruler=el.querySelector('.cross')
  const bracket=costs?document.createElement('span'):null
  if(bracket){
    bracket.className='fee-span'
    bracket.setAttribute('aria-hidden','true')
    el.append(bracket)
  }
  const setBracket=i=>{
    if(!bracket)return
    const p=points[i],cost=y(p.net)-y(p.gross)
    bracket.hidden=cost<3
    bracket.style.cssText='left:'+(x(i)+6)+'px;top:'+y(p.gross)+'px;height:'+cost+'px'
  }
  setBracket(points.length-1)
  const pin=openRow?document.createElement('span'):null
  if(pin){
    pin.className='exit-pointer'
    pin.innerHTML='<i></i>'
    pin.setAttribute('aria-hidden','true')
    el.append(pin)
  }
  const probe=openRow?connectProbe(el.closest('.plot-panel'),points,openRow,i=>{
    setBracket(i)
    pin.hidden=i===points.length-1
    pin.style.left=x(i)+'px'
    pin.querySelector('i').style.top=(y(points[i][lines[0][0]])-top)+'px'
  },lines.length===1):null
  let index=points.length-1
  const show=(i,commit=false)=>{
    index=Math.max(0,Math.min(points.length-1,i))
    const p=points[index]
    if(commit&&index)probe?.set(index)
    const when=candle&&data.step?'Open · ':''
    boxNode.innerHTML='<b>'+when+escape(exact(p.t).replace('.000',''))+'</b>'+(candle?['o','h','l','c'].map(k=>'<div>'+{o:'Open',h:'High',l:'Low',c:'Close'}[k]+' <strong>'+price(p[k])+'</strong></div>').join(''):
      lines.map(([key,name])=>'<div>'+name+' <strong>'+formats[format](p[key])+'</strong></div>').join(''))
    if(costs&&Number.isFinite(p.cost))boxNode.innerHTML+='<div>Costs <strong>'+multiple(-p.cost||0)+'</strong></div>'
    if(openRow&&p.order){
      const id=escape(p.id)
      boxNode.innerHTML+='<div class="trade-identity"><span>'+id+'</span><strong>'+multiple(p.order.net)+'</strong></div>'
    }
    setBracket(index)
    ruler.hidden=boxNode.hidden=false
    ruler.style.left=x(index)+'px'
    boxNode.style.left=Math.max(0,Math.min(width-boxNode.offsetWidth,x(index)>width/2?x(index)-boxNode.offsetWidth-12:x(index)+12))+'px'
  }
  const hide=()=>{
    ruler.hidden=boxNode.hidden=true
    if(probe)index=probe.index
    setBracket(probe?probe.index:points.length-1)
  }
  const point=e=>Math.round((e.clientX-el.getBoundingClientRect().left-left)/unit-(candle?0.5:0))
  // A finger scrubs and keeps its place. Inspect then opens the signal.
  const touch=e=>e.pointerType==='touch'
  el.onpointerdown=e=>{if(touch(e))show(point(e),true)}
  el.onpointermove=e=>show(point(e),touch(e))
  const inspect=()=>{
    const id=points[index].id
    if(openRow&&id!=null) {
      probe?.set(index)
      hide()
      openRow(id)
    }
  }
  if(probe)probe.set(probe.index)
  if(probe)index=probe.index
  if(openRow) el.setAttribute('aria-label','Use arrows to inspect results. Press Enter or select a point to open the signal.')
  el.onclick=e=>{show(point(e),true);if(!touch(e))inspect()}
  el.onpointerleave=el.onblur=hide
  el.onkeydown=e=>{
    if(e.key==='Escape') hide()
    if(e.key==='Enter' && openRow) {
      e.preventDefault()
      if(!e.repeat) inspect()
    }
    if(e.key==='ArrowLeft'||e.key==='ArrowRight') {e.preventDefault();show(index+(e.key==='ArrowLeft'?-1:1),true)}
  }
}
