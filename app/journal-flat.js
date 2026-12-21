import { scrubber } from './scrub.js'
import { levels } from '../lib/levels.js'
import { labelLayer } from './journal-labels.js'
import { LIP, FRONT, FACE, DEEP, BACK, SEAT, wide, slim, side, measure, budget, bottom, slots, tall, field, fieldAt, ranks, roofOf, baseOf, ROOM } from './journal-layout.js'

// The short plinth serves the hand, upright or on its side.
export const sideways=size=>size.height<520&&size.width>size.height*1.4
export const phone=size=>size.width<700||sideways(size)

// The space the headline, the mode switch and the bar claim, measured from the
// page (never inside a frame loop), and the room left for the model.
export function claims(host,targets,narrow,exploring=false){
  const frame=host.getBoundingClientRect(),box=n=>{const r=n?.getBoundingClientRect();return r&&r.width?{x:r.left-frame.left,y:r.top-frame.top,w:r.width,h:r.height}:null}
  const readout=box(targets.readout),bar=box(targets.bar),head=box(targets.head)
  const w=frame.width,h=frame.height
  // Opened, the headline stays and follows the scrub: in the hand the model
  // fits under it, on a desk beside it.
  if(exploring)return {readout:null,bar:null,head:null,inset:narrow?{top:Math.max(118,readout?readout.y+readout.h+12:0),bottom:118,left:10,right:58}:{top:96,bottom:118,left:Math.max(40,readout?readout.x+readout.w+24:0),right:72},keep:[readout]}
  // A landscape phone: the model stands beside the headline, above the bar.
  const aside=sideways({width:w,height:h})
  if(aside){
    const left=readout?readout.x+readout.w+18:w*.4,top=head?head.y+head.h+8:64
    return {readout,bar,head,aside,inset:{top,bottom:h-(bar?bar.y:h)+10,left,right:16},keep:[readout,bar,head,head&&head.y>8?{x:0,y:0,w,h:head.y-4}:null]}
  }
  const top=narrow?(readout?readout.y+readout.h+10:h*.3):(head?head.y+head.h+34:96)
  const low=bar?bar.y:h
  // The scale's levels sit inside the plinth's ends, so both sides keep the same margin.
  const inset=narrow?{top,bottom:h-low+12,left:12,right:12}:{top,bottom:h-low+20,left:Math.max(32,w*.04),right:Math.max(32,w*.04)}
  // The shell's top bar sits over the stage: no label goes under it.
  const shell=head&&head.y>8?{x:0,y:0,w,h:head.y-4}:null
  return {readout,bar,head,aside,inset,keep:[readout,bar,head,shell]}
}

// The model may rise beside the headline, never behind it. Returns the top of
// the box the camera fits: the model's own peak when nothing tall stands under
// the headline, more when something does, so the camera steps back. tops are
// the lanes ({x, w, h}: h the highest point of the lane, wall and trades included).
export function clearance(view,inset,readout,form,size,tops){
  const floor=bottom(size),wideRoom=view.width-inset.left-inset.right,high=view.height-inset.top-inset.bottom
  const reach=readout?Math.max(0,readout.y+readout.h+22-inset.top):0
  if(!reach||high<80)return size.peak
  const unit=wideRoom/(side(form)*2),limit=(readout.x+readout.w+20-inset.left-wideRoom/2)/unit
  let under=0
  for(const b of tops)if(b.w>0&&b.x-b.w/2<limit)under=Math.max(under,b.h)
  const need=under+size.room
  return Math.max(size.peak,need+reach/unit,reach<high*.9?(need-reach*floor/high)/(1-reach/high):0)
}
// The top of each lane: its bucket bar or the wall with the trades standing on it.
export function laneTops(bars,f,size){
  return bars.map((b,i)=>{
    let h=Math.max(0,b.h)
    if(f){h=Math.max(h,size.shelf);for(const t of f.bars)if(t.i===i)h=Math.max(h,size.shelf+t.h)}
    return {x:b.x,w:b.w,h}
  })
}

// What the model and the flat chart hand to the kit's scrubber: p runs from
// the first bucket (0) to the last (1), one stop per bucket. A press silences
// the headline's status so only the settled reading is spoken. The headline
// itself follows the finger, above the model, so no chip floats over the
// bars the trader is comparing: there is no read() and the view writes the
// slider's value text itself.
export function scrubbing(handlers,hover,tap,anchor){
  const last=()=>Math.max(1,handlers.count()-1)
  const pick=p=>{const i=Math.round(p*last());if(i!==handlers.current())handlers.select(i)}
  return {
    label:handlers.label(),steps:handlers.count,position:()=>Math.max(0,handlers.current())/last(),
    start(p,event){handlers.press?.(event);handlers.quiet(true);pick(p)},move:pick,end(p){pick(p);handlers.quiet(false)},
    tap:(p,event)=>{handlers.press?.(event);tap(p,event,pick)},hover,anchor
  }
}

// Every label of the model, in priority order: the pinned trade, the hovered
// trade, the chosen bucket's name and value, the other bucket names on the
// lip, the chosen bucket's largest trades on the wall, the
// other bucket values, the scale's levels and break-even, then the depth's
// ranks. get() returns the scene as it stands.
export function wire(layer,targets,get){
  const barOf=(s,i,at)=>s.field?s.field.bars.find(b=>b.i===i&&b.at===at):null
  const top=(s,b,out)=>{out[0]=b.x;out[1]=(s.size?.shelf??0)+b.h;out[2]=b.z;return true}
  const chosen=i=>()=>{const s=get();return s.selected===i||(s.hovered?.kind==='b'&&s.hovered.i===i)}
  layer.add(targets.pin,{side:'above',gap:10,lead:()=>true,at:out=>{
    const s=get(),b=s.pinned>=0&&barOf(s,s.selected,s.pinned)
    return b?top(s,b,out):false
  }})
  layer.add(targets.tag,{side:'above',gap:10,lead:()=>true,at:out=>{
    const s=get(),h=s.hovered?.kind==='t'&&!(s.hovered.i===s.selected&&s.hovered.at===s.pinned)?s.hovered:null,b=h&&barOf(s,h.i,h.at)
    return b?top(s,b,out):false
  }})
  targets.names.forEach((node,i)=>layer.add(node,{side:'centre',lead:chosen(i),at:out=>{
    const s=get(),b=s.bars[i]
    if(i>=s.n||!b)return false
    out[0]=b.x;out[1]=-(s.pit+LIP/2);out[2]=FRONT
    return true
  }}))
  // The largest trade of each of the chosen bucket's rows, named over its bar at the back.
  const rowOf=(s,row)=>s.field&&s.selected>=0?s.field.bars.filter(b=>b.i===s.selected&&b.row===row&&b.h):[]
  ;(targets.worst||[]).forEach((node,k)=>{
    const row=k?-1:1
    const at=out=>{
      const s=get(),b=k<2?rowOf(s,row)[0]:null
      return b&&s.grow>=.98?top(s,b,out):false
    }
    // Two rows sit close in a narrow slot: crowded, each steps out to its own side.
    layer.add(node,{side:'above',gap:6,at,alt:{side:k?'right':'left',gap:4,at}})
  })
  // A value sits just past its block's end. When something is there already
  // it moves once: the last gain takes the open corner beside its top, any
  // other steps one line up, over its own column; a loss moves beside
  // its well's floor onto the face when no neighbouring well reaches there,
  // else steps one line down. Where the second place clashes too, a gain still
  // steps a line up, then sits beside its top's right corner; a loss tries the
  // left of its well's floor. Past that it hides.
  const end=i=>out=>{
    const s=get(),b=s.bars[i]
    if(i>=s.n||!b||!s.known(i))return false
    out[0]=b.x
    if(b.h>=0){out[1]=b.h;out[2]=FACE+b.lift-DEEP/2}else{out[1]=Math.min(b.h,-(s.pockets?.[i]??0)),out[2]=FRONT}
    return true
  }
  const up=i=>(get().bars[i]?.h??0)>=0
  const move=i=>{
    const s=get(),b=s.bars[i],next=i+1<s.n?s.bars[i+1]:null,u=s.px||s.unit
    if(!b)return 'up'
    if(b.h>=0)return !next||!next.w?'corner':'up'
    const floor=Math.min(b.h,-(s.pockets?.[i]??0))+.12
    return !next||!next.w||next.h>=0||-(s.pockets?.[i+1]??-next.h)>floor+12/u?'beside':'down'
  }
  const second=i=>out=>{
    if(!end(i)(out))return false
    const b=get().bars[i],m=move(i)
    if(m==='beside'){out[0]=b.x+b.w/2+SEAT;out[1]+=.12}
    else if(m==='corner')out[0]=b.x+b.w/2
    return true
  }
  const turns={up:['above',30],corner:['right',6],beside:['right',6],down:['below',28]}
  targets.values.forEach((node,i)=>layer.add(node,{side:()=>up(i)?'above':'below',gap:6,space:6,lead:chosen(i),at:end(i),
    alt:{side:()=>turns[move(i)][0],get gap(){return turns[move(i)][1]},at:second(i)},
    last:[{side:'above',gap:30,at:out=>up(i)&&end(i)(out)},{side:'right',gap:6,at:out=>{if(!up(i)||!end(i)(out))return false;out[0]+=get().bars[i].w/2;return true}},
      {side:'left',gap:6,at:out=>{if(up(i)||!end(i)(out))return false;out[0]-=get().bars[i].w/2+SEAT;out[1]+=.12;return true}}]}))
  // The scale's levels: a level gives way to any value near it.
  ;(targets.levels||[]).forEach((node,k)=>layer.add(node,{side:()=>get().marks?.[k]?.side??'left',gap:6,space:6,at:out=>{
    const m=get().marks?.[k]
    if(!m)return false
    out[0]=m.at[0];out[1]=m.at[1];out[2]=m.at[2]
    return true
  }}))
  // Break-even is named in the scale's own column, where the wall meets the plinth top.
  if(targets.zero)layer.add(targets.zero,{side:()=>get().zero?.side??'left',gap:6,space:6,at:out=>{
    const z=get().zero
    if(!z)return false
    out[0]=z.at[0];out[1]=z.at[1];out[2]=z.at[2]
    return true
  }})
  // The depth: ranks from the back, beside the wall's right end.
  ;(targets.ranks||[]).forEach((node,k)=>layer.add(node,{side:'right',gap:8,space:4,at:out=>{
    const s=get(),r=s.ticks?.[k]
    if(!r||!s.field||!s.size)return false
    out[0]=side(s.form)-.04;out[1]=s.size.shelf;out[2]=s.field.zOf(r.k)
    return true
  }}))
}

// The value scale: round gain levels on their lines across the wall's face,
// named in the same label layer as the values so the two never touch. On a
// desk the levels stand just past the wall's right end; in the hand the width
// belongs to the slots, so they start at its left end, and a level the first
// bar would stand in front of is left unnamed. No level is named above the
// tallest gain.
export function levelMarks(data,size,form,narrow){
  if(!data||!size||!data.level.up)return []
  const first=tall(data.values[0],size)
  return levels(-data.level.down,data.level.up,narrow?3:5)
    .filter(v=>v>0&&v*size.scale<=size.high+1e-6&&(!narrow||first<v*size.scale-size.room*.5))
    .map(v=>({v,text:'+'+v.toLocaleString('en-US',{maximumFractionDigits:2}),at:[narrow?-side(form)+.06:side(form)+.1,v*size.scale,BACK],side:'right'}))
}
// Break-even's name, in the levels' column at the foot of the wall (past its
// right end on a desk, as the depth's ranks are past the top's): none in
// the hand when the first bucket gains (its bar would stand over the name).
export function zeroMark(data,form,narrow){
  if(!data)return null
  if(narrow&&(data.values[0]??0)>0)return null
  return {at:[narrow?-side(form)+.06:side(form)+.1,0,BACK],side:'right'}
}
// The faint level lines across the wall's face, from end to end, so every
// bucket, gain or loss, reads against the same scale.
export function ruleSpans(data,size,form){
  if(!data||!size||!data.level.up)return []
  const s=side(form)
  return levels(-data.level.down,data.level.up,form.narrow?3:5).filter(v=>v>0&&v*size.scale<=size.high+1e-6).map(v=>({y:v*size.scale,x0:-s,x1:s}))
}
// Writes the level texts onto their pins; true when any changed (measure again).
export function writeLevels(nodes,marks){
  let changed=false
  ;(nodes||[]).forEach((node,k)=>{const text=marks[k]?.text??'';if(node.textContent!==text){node.textContent=text;changed=true}})
  return changed
}
// Writes the depth's rank names; true when any changed.
export function writeRanks(nodes,ticks){
  let changed=false
  ;(nodes||[]).forEach((node,k)=>{const text=ticks[k]?.text??'';if(node.textContent!==text){node.textContent=text;changed=true}})
  return changed
}

// The wall seen without depth: each step back moves a bar up and to the
// right by this much of a model unit, so the rows stand one behind another
// and the bucket bars in front of the wall stay exactly as the 3D front shows them.
export const OBLIQUE=[.34,.5]
const lean=z=>Math.max(0,BACK-z)

// Flat chart for Lite, for browsers without WebGL and after a lost context.
// Same slots, same scale, same pockets, same wall, same labels, same gestures.
export function flatChart(host,targets,handlers){
  const svg=host.querySelector('svg'),layer=labelLayer()
  const state={data:null,form:wide,size:null,bars:[],n:0,pit:1,field:null,selected:-1,hovered:null,pinned:-1,grow:1,unit:40,pockets:[],marks:[],zero:null,ticks:[],known:i=>state.data?.values[i]!==null}
  let area=null,room=null,extra=0
  wire(layer,targets,()=>state)
  const project=(x,y,z,out)=>{const d=lean(z);out[0]=area.x(x+d*OBLIQUE[0]);out[1]=area.y(y+d*OBLIQUE[1]);return out}
  function layout(){
    const w=host.clientWidth,h=host.clientHeight,{data}=state
    // A host under 2 px wide is a browser mid-resize: wait for the real size.
    if(w<2||h<2||!data)return
    const small=phone({width:w,height:h}),form=state.form=small?slim:wide
    room=claims(host,targets,small)
    const inset={...room.inset,right:room.inset.right+extra}
    const deep=Math.max(1,...data.splits.map(s=>Math.min(24,Math.max(s.up.length,s.down.length))))
    const b=budget({width:w,height:h},inset,form,deep)
    const size=state.size=measure(data.level,form,b.value,ROOM/b.unit,6/b.unit,roofOf(b.unit),baseOf(b.unit))
    state.pit=size.pit
    const list=slots(state.n=data.values.length,form)
    state.bars=list.map((s,i)=>({x:s.x,w:s.w,h:tall(data.values[i],size),lift:0}))
    const f=state.field=field(data.splits,form,size)
    state.ticks=ranks(f.deep)
    const floor=bottom(size),reachBack=lean(f.back)
    const peak=(small||room.aside?size.peak:clearance({width:w,height:h},inset,room.readout,form,size,laneTops(state.bars,f,size)))+reachBack*OBLIQUE[1]
    const end=side(form)
    const unit=Math.max(4,Math.min((w-inset.left-inset.right)/(end*2+reachBack*OBLIQUE[0]),(h-inset.top-inset.bottom)/(peak-floor)))
    state.unit=unit
    const mid=inset.left+(w-inset.left-inset.right-reachBack*OBLIQUE[0]*unit)/2,zero=inset.top+(h-inset.top-inset.bottom)/2+(peak+floor)/2*unit
    area={x:u=>mid+u*unit,y:v=>zero-v*unit,unit}
    const X=area.x,Y=area.y,P=(x,y,z)=>{const d=lean(z);return [X(x+d*OBLIQUE[0]),Y(y+d*OBLIQUE[1])]}
    const rect=(cls,x0,y0,x1,y1,r)=>{
      const width=Math.max(0,X(x1)-X(x0)),height=Math.max(0,Y(y0)-Y(y1))
      return '<rect class="'+cls+'" x="'+X(x0).toFixed(1)+'" y="'+Y(y1).toFixed(1)+'" width="'+width.toFixed(1)+'" height="'+height.toFixed(1)+'" rx="'+Math.max(0,Math.min(r,width/2,height/2)).toFixed(1)+'"/>'
    }
    const poly=(cls,points)=>'<polygon class="'+cls+'" points="'+points.map(p=>p[0].toFixed(1)+','+p[1].toFixed(1)).join(' ')+'"/>'
    // The wall: its top runs back, its face carries the levels.
    let body=poly('dna-top',[P(-end,size.shelf,BACK),P(end,size.shelf,BACK),P(end,size.shelf,f.back),P(-end,size.shelf,f.back)])
    body+=poly('dna-side',[P(end,0,BACK),P(end,size.shelf,BACK),P(end,size.shelf,f.back),P(end,0,f.back)])
    body+=rect('dna-wall',-end,0,end,size.shelf,6)
    // The trades on the wall top, back rows first, each a short block seen from the front.
    const order=[...f.bars].sort((a,b)=>a.z-b.z)
    for(const t of order){
      if(!t.h)continue
      const lit=t.i===state.selected&&(t.at===state.pinned||(state.hovered?.kind==='t'&&state.hovered.at===t.at))
      const cls='dna-col trade '+(t.row>0?'gain':'loss')+(t.i===state.selected?' now':'')+(lit?' over':'')
      const [x0,y0]=P(t.x-t.w/2,size.shelf,t.z+t.d/2),[x1,y1]=P(t.x+t.w/2,size.shelf+t.h,t.z+t.d/2),[x2,y2]=P(t.x+t.w/2,size.shelf+t.h,t.z-t.d/2)
      body+=poly(cls+' cap',[[x0,y1],[x1,y1],[x2,y2],[x0+(x2-x1),y2]])
      body+='<rect class="'+cls+'" x="'+x0.toFixed(1)+'" y="'+y1.toFixed(1)+'" width="'+Math.max(0,x1-x0).toFixed(1)+'" height="'+Math.max(0,y0-y1).toFixed(1)+'"/>'
    }
    body+=rect('dna-frame',-end,floor,end,0,8)
    // Faint level lines across the wall, at the levels the scale names.
    state.marks=levelMarks(data,size,form,small||room.aside)
    state.zero=zeroMark(data,form,small||room.aside)
    for(const r of ruleSpans(data,size,form))body+='<line class="dna-rule" x1="'+X(r.x0+.08).toFixed(1)+'" x2="'+X(r.x1-.08).toFixed(1)+'" y1="'+Y(r.y).toFixed(1)+'" y2="'+Y(r.y).toFixed(1)+'"/>'
    state.pockets=[]
    state.bars.forEach((bar,i)=>{
      const v=data.values[i]
      if(v===null||!bar.w)return
      const kind=v>0?'gain':v<0?'loss':'none',now=i===state.selected,over=state.hovered&&state.hovered.kind==='b'&&state.hovered.i===i
      const roof=bar.h<0?size.roof:0,lo=Math.min(0,bar.h),hi=Math.max(0,bar.h)-roof
      // A loss hangs in a well under the roof of break-even.
      if(bar.h<0){state.pockets[i]=-bar.h+SEAT;body+=rect('dna-pocket',bar.x-bar.w/2-SEAT,bar.h-SEAT,bar.x+bar.w/2+SEAT,-roof,2)}
      if(now)body+=rect('dna-lift',bar.x-bar.w/2-.03,lo-(bar.h<0?.05:0),bar.x+bar.w/2+.03,hi+(bar.h>=0?.05:0),Math.min(6,bar.w*unit*.12))
      body+=rect('dna-col '+kind+(now?' now':'')+(over?' over':''),bar.x-bar.w/2,lo,bar.x+bar.w/2,hi,Math.min(5,bar.w*unit*.1))
    })
    svg.innerHTML=body
    let again=writeLevels(targets.levels,state.marks)
    again=writeRanks(targets.ranks,state.ticks)||again
    if(again)layer.measure()
    layer.claim(room.keep)
    layer.place(project,w,h)
  }
  // Which piece is under a page point: a trade on the wall, a bucket, or nothing.
  function find(event){
    if(!area||!state.data)return null
    const box=host.getBoundingClientRect(),x=(event.clientX-box.left-area.x(0))/area.unit,y=(area.y(0)-(event.clientY-box.top))/area.unit
    const end=side(state.form)
    if(state.field){
      // Trades are tested from the front row back, each on its own face.
      const f=state.field
      for(const t of [...f.bars].sort((a,b)=>b.z-a.z)){
        if(!t.h)continue
        const d=lean(t.z+t.d/2),tx=x-d*OBLIQUE[0],ty=y-d*OBLIQUE[1]
        if(tx>=t.x-t.w/2&&tx<=t.x+t.w/2&&ty>=state.size.shelf&&ty<=state.size.shelf+t.h)return {kind:'t',i:t.i,at:t.at}
      }
    }
    if(Math.abs(x)>end||y>state.size.shelf||y<-(state.size.pit+LIP))return null
    const list=slots(state.n,state.form)
    let i=0
    while(i<list.length-1&&x>list[i].x1)i++
    return {kind:'b',i}
  }
  function hover(next){
    const same=next===state.hovered||(next&&state.hovered&&next.kind===state.hovered.kind&&next.i===state.hovered.i&&next.at===state.hovered.at)
    if(same)return
    state.hovered=next
    host.style.cursor=next?.kind==='t'?'pointer':''
    layout()
    handlers.preview(next)
  }
  const scrub=scrubber(host,{...scrubbing(handlers,(p,event)=>hover(p===null?null:find(event)),(p,event,pick)=>{
    const hit=find(event)
    if(hit&&hit.kind==='t'){handlers.tile(hit.i,hit.at,event.pointerType==='mouse');return}
    handlers.tile(-1,-1,false)
    pick(p)
  },()=>{
    const b=state.bars[state.selected]
    return b&&area?[area.x(b.x),area.y(Math.max(0,b.h))]:null
  }),relay:targets.names,span:()=>{
    if(!area||!state.n)return [0,0,host.clientWidth,0]
    const list=slots(state.n,state.form)
    return [area.x(list[0].x),area.y(0),area.x(list[list.length-1].x),area.y(0)]
  }})
  const watch=new ResizeObserver(layout)
  watch.observe(host)
  return {
    set(next){state.data=next;state.pinned=-1;state.hovered=null;layer.measure();layout()},
    point(i){state.selected=i;state.pinned=-1;state.hovered=null;layout();scrub.sync()},
    pick(k){if(k!==state.pinned){state.pinned=k;layout()}},
    room(right){extra=right;layout()},
    measure(){layer.measure();layout()},
    label(text){host.setAttribute('aria-label',text)},
    value(text){host.setAttribute('aria-valuetext',text)},
    clear(){hover(null)},
    destroy(){
      watch.disconnect()
      scrub.destroy()
      layer.clear()
      host.style.cursor=''
      svg.innerHTML=''
    }
  }
}
