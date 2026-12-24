import { day, time, exact, amount, percent, escape } from './ui.js'
import { niceScale } from './scale.js'

// Colours live in base.css. A line's role is its class.
export const frame = '<div class="plot" tabindex="0" role="group" aria-label="Interactive chart. Use left and right arrow keys to inspect values."></div>'
// A value that prints as zero carries no sign.
const signed=(v,format)=>{const text=(format==='pct'?percent:amount)(v);return (v>0&&/[1-9]/.test(text)?'+':'')+text}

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
  return Math.abs(v)>9999 ? Intl.NumberFormat('en',{notation:'compact'}).format(v) : String(+v.toPrecision(4))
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

// The two history charts under Trades and Risk: change since the start, on one
// axis with a zero line. Every reading is a gain or a loss, so it has a sign.
export function plot(el,data) {
  if (!el) return
  const { lines, format, points } = data
  if (!points.length) {
    el.innerHTML='<p class="empty">No scored outcomes. Review the unscored rows or adjust the input period.</p>'
    el.onpointermove=el.onpointerdown=el.onkeydown=el.onclick=el.onpointerleave=el.onblur=null
    return
  }
  const width=Math.max(230,el.clientWidth), height=Math.max(140,el.clientHeight),narrow=width<560
  let low=0,high=0
  for(const p of points)for(const [key] of lines)if(Number.isFinite(p[key])){low=Math.min(low,p[key]);high=Math.max(high,p[key])}
  const {min,max,ticks:rows}=niceScale(low,high,height<220?4:5,1)
  const left=58,right=width-(narrow?16:78),top=14,bottom=height-28,size=right-left
  const unit=size/(points.length-1||1),x=i=>left+i*unit,y=v=>bottom-(v-min)/(max-min||1)*(bottom-top)
  const svg=['<svg width="100%" height="100%" viewBox="0 0 '+width+' '+height+'" aria-hidden="true">']
  for(const v of rows)svg.push('<path class="'+(v===0?'zero':'grid')+'" d="M'+left+' '+y(v)+'H'+right+'"/>',
    '<text x="'+(left-10)+'" y="'+(y(v)+4)+'" text-anchor="end">'+axisLabel(v,format)+'</text>')
  const ticks=Math.min(points.length,Math.max(3,Math.floor(size/96)))
  const singleDay=points.at(-1).t-points[0].t<86400000
  for(let i=0;i<ticks;i++) {
    const index=Math.round(i*(points.length-1)/(ticks-1||1))
    svg.push('<text x="'+x(index)+'" y="'+(height-7)+'" text-anchor="'+(i===0?'start':i===ticks-1?'end':'middle')+'">'+(singleDay?time:day)(points[index].t)+'</text>')
  }
  const last=points.at(-1)
  for(const [key,,ink] of [...lines].reverse()) {
    svg.push('<path class="line '+ink+'" d="'+shape(points,key,x,y,size)+'"/>')
    if(Number.isFinite(last[key]))svg.push('<circle class="end '+ink+'" cx="'+x(points.length-1)+'" cy="'+y(last[key])+'" r="3.5"/>')
  }
  // Direct labels at the last value, spread apart when the lines are close.
  // A phone has no room beside the line: the figures above say the last value.
  const gap=17
  const tags=(narrow?[]:lines).filter(([key])=>Number.isFinite(last[key])).map(([key,,ink])=>({ink,value:signed(last[key],format),at:y(last[key])})).sort((a,b)=>a.at-b.at)
  const total=(tags.length-1)*gap
  let from=tags.length?Math.max(top+6,Math.min(bottom-total,tags.reduce((s,t)=>s+t.at,0)/tags.length-total/2)):0
  for(const tag of tags){
    svg.push('<text class="direct '+tag.ink+'" x="'+(right+11)+'" y="'+(from+4)+'"><tspan>'+tag.value+'</tspan></text>')
    from+=gap
  }
  el.innerHTML=svg.join('')+'</svg><div class="cross" hidden></div><div class="tooltip" aria-live="polite" hidden></div>'
  const boxNode=el.querySelector('.tooltip'), ruler=el.querySelector('.cross')
  let index=points.length-1
  const show=i=>{
    index=Math.max(0,Math.min(points.length-1,i))
    const p=points[index]
    boxNode.innerHTML='<b>'+escape(exact(p.t).replace('.000',''))+'</b>'+lines.map(([key,name])=>'<div>'+name+' <strong>'+signed(p[key],format)+'</strong></div>').join('')
    ruler.hidden=boxNode.hidden=false
    ruler.style.left=x(index)+'px'
    boxNode.style.left=Math.max(0,Math.min(width-boxNode.offsetWidth,x(index)>width/2?x(index)-boxNode.offsetWidth-12:x(index)+12))+'px'
  }
  const hide=()=>{ruler.hidden=boxNode.hidden=true}
  const point=e=>Math.round((e.clientX-el.getBoundingClientRect().left-left)/unit)
  // A finger scrubs and keeps its place.
  el.onpointerdown=e=>{if(e.pointerType==='touch')show(point(e))}
  el.onpointermove=e=>show(point(e))
  el.onclick=e=>show(point(e))
  el.onpointerleave=el.onblur=hide
  el.onkeydown=e=>{
    if(e.key==='Escape')hide()
    const to={ArrowLeft:index-1,ArrowRight:index+1,Home:0,End:points.length-1}[e.key]
    if(to!==undefined){e.preventDefault();show(to)}
  }
}
