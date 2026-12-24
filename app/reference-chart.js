import { scrubber } from './scrub.js'
import { box, slices } from './space.js'
import { niceScale } from './scale.js'
import { extent, ranked } from './reference-windows.js'
import { rail, railTall, post } from './rail.js'

const f=v=>v.toFixed(1)
export const pct=v=>{const n=Math.round(v*1e4)/100;return (n>0?'+':n<0?'−':'')+Math.abs(n)+'%'}
const month=d=>new Date(d+'T00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'})
const text=(kind,x,y,body,anchor='middle')=>'<text class="'+kind+'" x="'+f(x)+'" y="'+f(y)+'" text-anchor="'+anchor+'">'+body+'</text>'
export const rankedTitle='Best to worst'

// The headline's status speaks a committed selection once. A finger press
// and a mouse hover both silence it, and the hover's last write, back to the
// selection, lands before it speaks again, so moving over the bars and
// leaving them says nothing.
export function headline(node,show,current){
  let pressed=false,hovering=false
  const live=()=>node.setAttribute('aria-live',pressed||hovering?'off':'polite')
  return {
    quiet(on){pressed=on;live()},
    preview(i){
      hovering=i!==null
      if(hovering)live()
      show(hovering?i:current())
      if(!hovering)live()
    }
  }
}

// What the chart hands to the scrubber: p runs from the first window (0) to
// the latest (1), one stop per window. A press silences the headline's status
// so only the settled reading is spoken. at() lets a press on the ranked pane
// read a rank instead of a date.
export function scrubbing(handlers,count,hover,at=()=>null){
  const last=()=>Math.max(1,count()-1),index=(p,event)=>at(event)??Math.round(p*last())
  const pick=(p,event)=>{const i=index(p,event);if(i!==handlers.current())handlers.select(i)}
  return {
    label:'Window ending',steps:count,position:()=>Math.max(0,handlers.current())/last(),
    start(p,event){handlers.quiet(true);pick(p,event)},move:pick,end(p,event){pick(p,event);handlers.quiet(false)},tap:pick,
    hover:(p,event)=>{const i=at(event);hover(i??(p===null?null:Math.round(p*last())))}
  }
}

// Every holding window as a bar on the day it ended, and the same windows
// ranked from the best to the worst beside it, on one scale. The loss limit is
// a line across both, and the part of a loss past it is dark.
export function windowChart(host,knob,handlers){
  const svg=host.querySelector('svg')
  let data=null,selected=-1,hovered=-1,area=null,order=[],rankOf=[],spoken=''
  function layout(){
    const w=host.clientWidth,h=host.clientHeight
    if(!data||w<2||h<2)return
    const small=w<620,left=small?48:60,right=w-(small?10:24),m=data.values.length,slots=data.dates.length
    const tall=railTall(small),top=30,bottom=h-(small?8:tall),gap=small?0:44,split=small?right:left+(right-left-gap)*.72,ground=small?top+(bottom-top-tall)*.68:bottom
    const r=extent(data.values,data.limit),scale=niceScale(r.lo,r.hi,small?4:6),lo=r.lo,hi=r.hi
    const y=v=>top+(hi-v)/(hi-lo)*(ground-top)
    // On a phone the ranked pane stands under the dated one, on its own scale.
    const rk=small?{x0:left,x1:right,top:ground+tall+30,bottom}:{x0:split+gap,x1:right,top,bottom:ground}
    const ry=v=>rk.top+(hi-v)/(hi-lo)*(rk.bottom-rk.top)
    const pitch=(split-left)/slots,x=t=>left+(t+.5)*pitch,rp=(rk.x1-rk.x0)/m,rx=k=>rk.x0+(k+.5)*rp
    const at=hovered>=0?hovered:selected,cut=y(-data.limit)
    let body=''
    for(const v of scale.ticks)if(v>=lo&&v<=hi){
      body+='<path class="'+(v===0?'zero':'grid')+'" d="M'+f(left)+' '+f(y(v))+'H'+f(split)+(small?'':'M'+f(rk.x0)+' '+f(y(v))+'H'+f(rk.x1))+'"/>'+text('sp-axis',left-8,y(v)+4,pct(v),'end')
    }
    if(small)body+='<path class="zero" d="M'+f(rk.x0)+' '+f(ry(0))+'H'+f(rk.x1)+'"/>'+text('sp-axis',left-8,ry(0)+4,'0%','end')
    const bar=(cx,wide,v,yy,now)=>{
      const a=yy(Math.max(0,v)),b=yy(Math.min(0,v)),deep=v<-data.limit?yy(-data.limit):null
      let out='<rect class="fx-col '+(v<0?'loss':'gain')+(now?' now':'')+'" x="'+f(cx-wide/2)+'" y="'+f(a)+'" width="'+f(wide)+'" height="'+f(Math.max(1,b-a))+'"/>'
      if(deep!==null)out+='<rect class="fx-col deep'+(now?' now':'')+'" x="'+f(cx-wide/2)+'" y="'+f(deep)+'" width="'+f(wide)+'" height="'+f(b-deep)+'"/>'
      return out
    }
    if(at>=0)body+='<rect class="fx-lane" x="'+f(x(at+data.steps)-Math.max(pitch,8)/2)+'" y="'+f(top)+'" width="'+f(Math.max(pitch,8))+'" height="'+f(ground-top)+'"/><rect class="fx-lane" x="'+f(rx(rankOf[at])-Math.max(rp,6)/2)+'" y="'+f(rk.top)+'" width="'+f(Math.max(rp,6))+'" height="'+f(rk.bottom-rk.top)+'"/>'
    if(at>=0)body+=post(x(at+data.steps),top,ground)
    data.values.forEach((v,i)=>{body+=bar(x(i+data.steps),Math.max(1.5,pitch*.72),v,y,i===at)})
    order.forEach((i,k)=>{body+=bar(rx(k),Math.max(1,rp*.86),data.values[i],ry,i===at)})
    body+='<path class="fx-cut" d="M'+f(left)+' '+f(cut)+'H'+f(split)+(small?'M'+f(rk.x0)+' '+f(ry(-data.limit))+'H'+f(rk.x1):'M'+f(rk.x0)+' '+f(cut)+'H'+f(rk.x1))+'"/>'
    if(rp*order.filter(i=>data.values[i]>=0).length>90)body+=text('fx-cut-name',rk.x0,ry(-data.limit)-6,'Loss limit','start')
    body+=text('sp-pane',left,16,'By end date','start')+text('sp-pane',rk.x0,rk.top-14,rankedTitle,'start')
    // Dates: the first and the last end date, then an even spread between them.
    const first=data.steps,end=slots-1,many=small?2:4,ticks=[]
    for(const t of [first,end,...Array.from({length:many-1},(_,k)=>Math.round(first+(end-first)*(k+1)/many))])ticks.push({x:x(t),text:month(data.dates[t]),gap:14})
    // Beside the dates the same rail counts the ranks, best first.
    if(!small)ticks.push({x:rx(0)+8,text:'1'},{x:rx(m-1)-8,text:String(m)})
    body+=rail({w,y:ground,small,ticks,cut:at>=0?{x:x(at+data.steps),text:month(data.dates[at+data.steps])}:null,left})
    svg.innerHTML=body
    area={x,y,left,split,top,ground,lo,hi,rk,rp,small}
    knob.style.left=f(left)+'px'
    knob.style.top=f(cut)+'px'
  }
  const count=()=>data?.values.length??1
  const inRank=event=>{
    if(!area||!event||!('clientX' in event))return null
    const b=host.getBoundingClientRect(),px=event.clientX-b.left,py=event.clientY-b.top,{rk,rp,small}=area
    if(small?py<rk.top-24:px<rk.x0-10)return null
    return order[Math.max(0,Math.min(order.length-1,Math.floor((px-rk.x0)/rp)))]
  }
  const hover=i=>{const next=i??-1;if(next===hovered)return;hovered=next;handlers.preview(i??null);layout()}
  const scrub=scrubber(host,{...scrubbing(handlers,count,hover,inRank),
    span:()=>area&&data?[area.x(data.steps),area.ground,area.x(data.dates.length-1),area.ground]:[0,0,host.clientWidth,0]})
  // The limit line's handle: drag it, or step it with the arrow keys.
  let grip=null
  knob.onpointerdown=event=>{
    if(!event.isPrimary||event.button>0||!area)return
    event.preventDefault()
    knob.focus({preventScroll:true})
    knob.setPointerCapture(event.pointerId)
    grip={y:event.clientY,from:data.limit*100,unit:(area.hi-area.lo)/(area.ground-area.top)*100}
  }
  knob.onpointermove=event=>{if(grip)handlers.limit(grip.from+(event.clientY-grip.y)*grip.unit)}
  knob.onpointerup=knob.onpointercancel=()=>{grip=null;layout()}
  knob.onkeydown=event=>{
    const now=data.limit*100,move={ArrowDown:.1,ArrowRight:.1,ArrowUp:-.1,ArrowLeft:-.1,PageDown:.5,PageUp:-.5}[event.key]
    if(move)handlers.limit(now+move)
    else if(event.key==='Home')handlers.limit(.1)
    else if(event.key==='End')handlers.limit(handlers.ceiling())
    else return
    event.preventDefault()
  }
  const watch=new ResizeObserver(layout)
  watch.observe(host)
  return {
    set(next){data=next;({order,rank:rankOf}=ranked(next.values));hovered=-1;layout()},
    point(i,words){if(i!==selected){selected=i;layout()}scrub.sync();if(words&&words!==spoken){spoken=words}host.setAttribute('aria-valuetext',spoken)},
    limit(value,label,words){
      data.limit=value
      knob.querySelector('b').textContent=label
      knob.setAttribute('aria-valuemax',String(handlers.ceiling()))
      knob.setAttribute('aria-valuenow',String(Math.round(value*1000)/10))
      knob.setAttribute('aria-valuetext',words)
      layout()
    },
    destroy(){watch.disconnect();scrub.destroy();svg.innerHTML=''}
  }
}

// 3D by period: the change by end date for the 1, 5, 10 and 20-day holding
// periods, one curve behind another. Depth is the holding period.
export function periodScene(view,{periods,bySlot,dates,steps,slot,limit}){
  const values=periods.flatMap(n=>bySlot[n].filter(Number.isFinite)),scale=niceScale(Math.min(-limit,...values),Math.max(0,...values),5)
  const end=dates.length-1,X=t=>t/end,Y=v=>(v-scale.min)/(scale.max-scale.min),Z=k=>1-k/(periods.length-1)
  const value=Number.isFinite(bySlot[steps][slot])?bySlot[steps][slot]:0
  const sets=periods.map((n,k)=>({z:Z(k),tone:n===steps?'now':'',mark:n===steps?[X(slot),Y(value)]:null,
    points:bySlot[n].map((v,t)=>Number.isFinite(v)?[X(t),Y(v)]:null).filter(Boolean)}))
  const tip=view.at(X(slot),Y(value),Z(periods.indexOf(steps))),wall=view.at(0,Y(-limit),1),far=view.at(1,Y(-limit),1)
  const some=view.width<560?[0,end]:[0,Math.round(end/3),Math.round(end*2/3),end]
  return {svg:box(view,{x:some.map(t=>[X(t),month(dates[t])]),y:scale.ticks.map(v=>[Y(v),pct(v),v===0]),z:periods.map((n,k)=>[Z(k),n+(n===1?' day':' days')])})+
      slices(view,sets,Y(0))+`<path class="fx-cut" d="M${f(wall[0])} ${f(wall[1])}L${f(far[0])} ${f(far[1])}"/>`+
      `<text class="pick-label" x="${f(tip[0])}" y="${f(tip[1]-13)}" text-anchor="${slot>end*.8?'end':slot<end*.2?'start':'middle'}">${pct(value)}</text>`,
    marks:periods.flatMap((n,k)=>bySlot[n].map((v,t)=>Number.isFinite(v)?[...view.at(X(t),Y(v),Z(k)),[n,t]]:null).filter(Boolean))}
}
