import { scrubber } from './scrub.js'
import { labelLayer } from './reference-labels.js'
import { sizes, field, modeOf, calendar, ranked, wellsOf } from './reference-parts.js'
import { levels } from '../lib/levels.js'

// Air in px the scale keeps above the highest and below the lowest change,
// so the Best and Worst chips sit next to their bars without covering any.
export const AIR=40

// Space the headline, the controls and the limit handle claim, measured from
// the page, so the plate always clears them. The plate carries its own
// labels. A portrait phone stacks headline, plate and periods; a landscape
// phone puts the headline and periods in a column left of the plate; wider
// screens seat the plate under the headline. The limit handle rides in the
// gutter on its right, or on a portrait phone in the plate's own column. In explore mode the headline and the bar step aside:
// the plate fills the screen between Close and the strip.
export const KNOB={compact:0,short:56,wide:118}
export function frameOf(host,targets,size,mode,exploring=false){
  const base=host.getBoundingClientRect(),head=targets.head.getBoundingClientRect(),bar=targets.bar.getBoundingClientRect()
  const wide=mode==='wide'
  if(exploring)return {top:(mode==='compact'?134:100)+8,bottom:124,left:wide?Math.max(60,size.width*.05):12,right:wide?Math.max(KNOB.wide+12,size.width*.08):KNOB[mode]+(mode==='compact'?12:4)}
  if(mode==='short')return {top:Math.max(64,head.top-base.top)+4,bottom:8,left:Math.max(head.right,bar.right)-base.left+12,right:KNOB.short}
  if(mode==='compact')return {top:head.bottom-base.top+8,bottom:Math.max(0,base.top+size.height-bar.top)+10,left:6,right:6}
  // Desktop: the periods sit at the top right beside the headline when there
  // is room, otherwise under the plate; Explore waits in the gutter's foot.
  const low=bar.top>base.top+size.height/2
  return {top:Math.max(head.bottom,low?0:bar.bottom)-base.top+18,bottom:low?Math.max(0,base.top+size.height-bar.top)+16:92,
    left:Math.max(32,size.width*.03),right:KNOB.wide+Math.max(8,size.width*.012)}
}

// The room the plate is laid out in: the stage minus the insets.
export const roomOf=(size,inset)=>({width:Math.max(120,size.width-inset.left-inset.right),height:Math.max(80,size.height-inset.top-inset.bottom)})

// What both the model and the flat chart hand to the kit's scrubber: p runs
// from the first window (0) to the latest (1), one stop per window. A press
// silences the headline's status so only the settled reading is spoken.
// The view shows the reading on the plate itself (the dates over the cursor
// and the headline), so Best, Worst and Latest stay in place during a press.
export function scrubbing(handlers,count,hover,anchor){
  const last=()=>Math.max(1,count()-1)
  const pick=p=>{const i=Math.round(p*last());if(i!==handlers.current())handlers.select(i)}
  return {
    label:'Window ending',steps:count,position:()=>Math.max(0,handlers.current())/last(),
    start(p){handlers.quiet(true);pick(p)},move:pick,end(p){pick(p);handlers.quiet(false)},tap:pick,
    hover:(p,event)=>hover(p===null?null:Math.round(p*last()),event),
    read:handlers.read,anchor
  }
}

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

export const pct=v=>{const n=Math.round(v*1e4)/100;return (n>0?'+':n<0?'−':'')+Math.abs(n)+'%'}

// Flat chart for Lite, for browsers without WebGL and after a lost context:
// the same plate seen straight on, with the same slots, ranked row, scale,
// limit, chips, gestures and selection as the model.
export function flatChart(host,targets,handlers){
  const svg=host.querySelector('svg'),labels=labelLayer(host,targets)
  let data=null,selected=-1,hovered=-1,area=null,order=[],rankOf=[]
  const shown=()=>hovered>=0?hovered:selected
  function layout(){
    const w=host.clientWidth,h=host.clientHeight
    if(w<2||h<2||!data)return
    const mode=modeOf({width:w,height:h},{width:innerWidth,height:innerHeight}),inset=frameOf(host,targets,{width:w,height:h},mode)
    const room=roomOf({width:w,height:h},inset)
    const d=sizes(mode,room),slots=data.dates.length
    const s=Math.min(room.width/(d.x1-d.x0),room.height/(d.yt-d.yb)),f=field(d,slots,data.lo,data.hi,AIR/s)
    const cx=inset.left+room.width/2-(d.x0+d.x1)/2*s,cy=inset.top+room.height/2+(d.yb+d.yt)/2*s
    const X=x=>cx+x*s,Y=y=>cy-y*s,n=v=>Math.max(0,v).toFixed(1),r1=v=>v.toFixed(1)
    const steps=data.steps,y0=Y(f.y0),pitch=f.u*s,wide=Math.max(2,pitch*(d.compact?.84:.68)),m=order.length,rp=f.pitch(m)*s
    const limitY=Y(f.y(-data.limit)),most=mode==='wide'?6:5,wells=wellsOf(d)
    const top=Y(d.top),bottom=Y(d.low)
    // Each well with its own zero, scale and limit: the same ones side by side.
    const scale=[{zero:y0,K:f.K*s,cut:limitY,y:v=>Y(f.y(v))},{zero:Y(f.ry0),K:f.rK*s,cut:Y(f.ry(-data.limit)),y:v=>Y(f.ry(v))}]
    let body='<rect class="fx-case" x="'+r1(X(d.x0))+'" y="'+r1(Y(d.yt))+'" width="'+n((d.x1-d.x0)*s)+'" height="'+n((d.yt-d.yb)*s)+'" rx="12"/>'
    for(const [a,y_,b,yT] of wells)body+='<rect class="fx-field" x="'+r1(X(a))+'" y="'+r1(Y(yT))+'" width="'+n((b-a)*s)+'" height="'+n((yT-y_)*s)+'" rx="5"/>'
    for(const v of levels(data.lo,data.hi,most))if(v)wells.forEach(([a,,b],k)=>{body+='<path class="fx-grid" d="M'+r1(X(a))+' '+r1(scale[k].y(v))+'H'+r1(X(b))+'"/>'})
    wells.forEach(([a,y_,b],k)=>{body+='<rect class="fx-under" x="'+r1(X(a))+'" y="'+r1(scale[k].cut)+'" width="'+n((b-a)*s)+'" height="'+n(Y(y_)-scale[k].cut)+'"/>'})
    const at=shown(),slot=at>=0?at+steps:-1,picked=at>=0?rankOf[at]:-1
    const column=(x,bw,v,now,flatSides,{zero,K,cut}=scale[0])=>{
      const tall=Math.max(1.5,Math.abs(v)*K),gain=v>=0,kind=(gain?'gain':'loss')+(now?' now':''),rx=flatSides?0:Math.min(2,bw*.25)
      let out='<rect class="fx-col '+kind+'" x="'+r1(x-bw/2)+'" width="'+n(bw)+'" y="'+r1(gain?zero-tall:zero)+'" height="'+n(tall)+'" rx="'+r1(rx)+'"/>'
      if(!gain&&zero+tall>cut)out+='<rect class="fx-col deep'+(now?' now':'')+'" x="'+r1(x-bw/2)+'" width="'+n(bw)+'" y="'+r1(cut)+'" height="'+n(zero+tall-cut)+'"/>'
      return out
    }
    if(at>=0){
      // A lit column behind the shown window and behind its rank, and the
      // cursor wire from the top of the well down to the bar.
      const cw=Math.max(pitch,12),rw=Math.max(rp,8)
      body+='<rect class="fx-lane" x="'+r1(X(f.x(slot))-cw/2)+'" y="'+r1(top)+'" width="'+n(cw)+'" height="'+n(bottom-top)+'"/>'
      body+='<rect class="fx-lane" x="'+r1(X(f.rank(picked,m))-rw/2)+'" y="'+r1(Y(d.rtop))+'" width="'+n(rw)+'" height="'+n((d.rtop-d.rlow)*s)+'"/>'
      const v=data.values[at],tip=v>=0?y0-Math.abs(v)*f.K*s:y0
      if(tip>top+1)body+='<path class="fx-rod" d="M'+r1(X(f.x(slot)))+' '+r1(top)+'V'+r1(tip)+'"/>'
    }
    data.values.forEach((v,i)=>{if(i!==at)body+=column(X(f.x(i+steps)),wide,v,false,false)})
    order.forEach((i,k)=>{if(k!==picked)body+=column(X(f.rank(k,m)),Math.max(1,rp+.4),data.values[i],false,true,scale[1])})
    if(at>=0){
      body+=column(X(f.x(slot)),Math.max(7,wide*1.2),data.values[at],true,false)
      body+=column(X(f.rank(picked,m)),Math.max(5,rp),data.values[at],true,false,scale[1])
    }
    wells.forEach(([a,,b],k)=>{
      body+='<rect class="fx-deck" x="'+r1(X(a))+'" y="'+r1(scale[k].zero-2)+'" width="'+n((b-a)*s)+'" height="4" rx="2"/>'
      body+='<path class="fx-sheet-line" d="M'+r1(X(a))+' '+r1(scale[k].cut)+'H'+r1(X(b))+'"/>'
    })
    // Value levels on the plate between the wells, or stacked in the column
    // right of them where a level the limit handle covers gives way; months
    // under the dated well.
    for(const v of levels(data.lo,data.hi,most)){
      const y=Y(f.y(v))
      if(d.stack&&Math.abs(y-limitY)<=30)continue
      body+='<text class="fx-level'+(v?'':' zero')+'" x="'+r1(d.stack?X(d.w1)+6:X(d.w2)-6)+'" y="'+r1(y+4.5)+'" text-anchor="'+(d.stack?'start':'end')+'">'+pct(v)+'</text>'
    }
    const under=r1(bottom+18)
    for(const mark of calendar(data.dates,d.compact))body+='<text class="fx-date" x="'+r1(X(f.x(mark.slot)))+'" y="'+under+'" text-anchor="middle">'+mark.text+'</text>'
    svg.innerHTML=body
    area={zero:y0,K:f.K*s,x:t=>X(f.x(t)),floor:f.y0/f.K*100}
    const bar=i=>{
      const v=data.values[i]
      if(v===undefined)return null
      const tall=Math.abs(v)*f.K*s
      return {x:X(f.x(i+steps)),tip:v>=0?y0-tall-2:y0+tall+2,root:y0,gain:v>=0}
    }
    labels.place({width:w,height:h,compact:d.compact,stack:d.stack,bar,shown:at,selected,twin:picked>=0?X(f.rank(picked,m)):null,indices:data.indices,limit:limitY,
      timeline:{left:X(d.in0),right:X(d.w1)},ranked:{left:X(d.w2),right:X(d.in1)},rank:{top:Y(d.rtop),bottom:Y(d.rlow)},top,bottom,plate:{top:Y(d.yt),bottom:Y(d.yb),right:X(d.x1)},
      levels:levels(data.lo,data.hi,most).map(v=>Y(f.y(v))),
      lanes:{top:Y(f.y(data.top))-2,bottom:Y(f.y(data.bottom))+2}})
  }
  function hover(i){
    if(i===hovered)return
    hovered=i
    host.style.cursor=i<0?'':'pointer'
    handlers.preview(i<0?null:i)
    layout()
  }
  // Sideways selects and vertical scrolls, as on the model: the same scrubber.
  const count=()=>data?data.values.length:1
  const gestures=scrubbing(handlers,count,(i,event)=>hover(i===null?-1:i),()=>{
    const at=shown()
    if(at<0||!area)return null
    const v=data.values[at]
    return [area.x(at+data.steps),area.zero-Math.max(0,v)*area.K]
  })
  const scrub=scrubber(host,{...gestures,relay:targets.marks,span:()=>{
    if(!area||!data)return [0,0,host.clientWidth,0]
    return [area.x(data.steps),area.zero,area.x(data.dates.length-1),area.zero]
  }})
  const watch=new ResizeObserver(layout)
  watch.observe(host)
  return {
    set(next){data=next;({order,rank:rankOf}=ranked(next.values));hovered=-1;layout()},
    point(i){if(i!==selected){selected=i;layout()}scrub.sync()},
    limit(value){data.limit=value;layout()},
    range(lo,hi){data.lo=lo;data.hi=hi;layout()},
    grip(){layout()},
    // The loss, in percent, at a pointer height on the limit; the deepest the field shows.
    reach(clientY){return area?(clientY-host.getBoundingClientRect().top-area.zero)/area.K*100:0},
    floor(){return area?area.floor:Infinity},
    clear(){hover(-1)},
    destroy(){
      watch.disconnect()
      scrub.destroy()
      host.style.cursor=''
      svg.innerHTML=''
    }
  }
}
