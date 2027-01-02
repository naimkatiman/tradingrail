import { scrubber } from './scrub.js'
import { niceScale } from './scale.js'
import { railTall } from './rail.js'
import { highest } from '../lib/extent.js'

const f=v=>v.toFixed(1)
const text=(kind,x,y,body,anchor='middle')=>'<text class="'+kind+'" x="'+f(x)+'" y="'+f(y)+'" text-anchor="'+anchor+'">'+body+'</text>'

// The Checkup's bars: one per bucket on one zero line, a gain above it and a
// loss below it, each with its own amount. The chosen bucket has the lane.
// data: {names, notes, values, texts, tones, selected, label, said}
export function bucketChart(host,handlers){
  const svg=host.querySelector('svg')
  let data=null,area=null
  function layout(){
    const w=host.clientWidth,h=host.clientHeight
    if(!data||w<2||h<2)return
    const small=w<560,n=data.values.length,left=small?8:64,right=w-(small?8:20),tall=railTall(small)+4,foot=h-tall,top=24,bottom=foot-22
    const known=data.values.filter(v=>v!==null),scale=niceScale(Math.min(0,...known),Math.max(0,...known),small?4:6)
    const pad=22,y=v=>top+pad+(scale.max-v)/(scale.max-scale.min)*(bottom-top-pad*2)
    const step=(right-left)/n,x=i=>left+(i+.5)*step,wide=Math.min(step*.62,120)
    // The rail names every bucket; its block is the chosen one.
    let body='<rect class="ck-lane" x="'+f(left+data.selected*step)+'" y="'+f(top-14)+'" width="'+f(step)+'" height="'+f(foot-top+14)+'"/><rect class="rail" x="0" y="'+f(foot)+'" width="'+f(w)+'" height="'+tall+'"/>'+
      '<g class="rail-cut"><rect x="'+f(left+data.selected*step)+'" y="'+f(foot)+'" width="'+f(step)+'" height="'+tall+'"/></g>'
    for(const v of scale.ticks){
      body+='<path class="'+(v===0?'zero':'grid')+'" d="M'+f(left)+' '+f(y(v))+'H'+f(right)+'"/>'
      if(!small)body+=text('sp-axis',left-10,y(v)+5,(v>0?'+':v<0?'-':'')+Math.abs(v).toLocaleString('en-US'),'end')
    }
    data.values.forEach((v,i)=>{
      const now=i===data.selected?' now':''
      if(v===null)body+=text('sp-axis',x(i),y(0)-7,'no data')
      else{
        const a=y(Math.max(0,v)),b=y(Math.min(0,v))
        body+='<rect class="ck-bar '+(v<0?'loss':v>0?'gain':'')+now+'" x="'+f(x(i)-wide/2)+'" y="'+f(a)+'" width="'+f(wide)+'" height="'+f(Math.max(1,b-a))+'"/>'+
          text('ck-value '+data.tones[i]+now,x(i),v<0?b+18:a-7,data.texts[i])
      }
      body+=text('ck-name'+now,x(i),foot+tall/2+5,data.names[i])+text('sp-axis',x(i),foot-8,small?data.notes[i].replace(/\D+$/,''):data.notes[i])
    })
    svg.innerHTML=body
    area={from:x(0),to:x(n-1),y:y(0)}
  }
  const at=p=>Math.round(p*Math.max(1,data.values.length-1))
  const pick=p=>{if(at(p)!==data.selected)handlers.select(at(p))}
  const scrub=scrubber(host,{label:'Group',steps:()=>data?.values.length??2,position:()=>data?data.selected/Math.max(1,data.values.length-1):0,
    start(p){handlers.quiet(true);pick(p)},move:pick,end(p){pick(p);handlers.quiet(false)},tap:pick,
    span:()=>area?[area.from,area.y,area.to,area.y]:[0,0,host.clientWidth,0]})
  const watch=new ResizeObserver(layout)
  watch.observe(host)
  return {
    set(next){data=next;host.setAttribute('aria-label',next.label);layout();scrub.sync();host.setAttribute('aria-valuetext',next.said)},
    destroy(){watch.disconnect();scrub.destroy();svg.innerHTML=''}
  }
}

// The chosen bucket's own trades in two rows on one scale, the largest first,
// so the longer row is the side that decided the result. Trades too short to
// touch share the last, paler piece.
// rows: [{tone, trades:[{v,k,name}]}], k: the trade's place in the list.
export function tradeRows(rows,width,least=12){
  const sum=list=>list.reduce((a,t)=>a+Math.abs(t.v),0),longest=highest(rows.map(r=>sum(r.trades)))
  const per=longest>0?width/longest:0
  return rows.map(r=>{
    let x=0,cut=r.trades.findIndex(t=>Math.abs(t.v)*per<least)
    if(cut<0)cut=r.trades.length
    const tiles=r.trades.slice(0,cut).map(t=>{const wide=Math.abs(t.v)*per,tile={x,wide,k:t.k,name:t.name};x+=wide;return tile})
    const rest=r.trades.slice(cut),tail=sum(rest)*per
    if(rest.length)tiles.push({x,wide:tail,k:-1,more:rest.length})
    return {tone:r.tone,tiles,end:x+tail}
  })
}
