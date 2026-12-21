import { scrubber } from './scrub.js'
import { levels } from '../lib/levels.js'
import { labelLayer } from './journal-labels.js'
import { LIP, FRONT, FOOT, BACK, ROW, CHANNEL, SEAT, CUT, wide, slim, side, measure, budget, bottom, slots, tall, tray, tileAt, litTile, roofOf, baseOf, zeroAt, ROOM } from './journal-layout.js'

// The short plinth serves the hand, upright or on its side.
export const sideways=size=>size.height<520&&size.width>size.height*1.4
export const phone=size=>size.width<700||sideways(size)
// The shortest trade tile, in CSS px: shorter trades share one tile.
export const TILE=10
// The room, in model units, a tray row keeps past its end for its total.
export function keepOf(layer,targets,unit){
  const w=Math.max(0,...(targets.totals||[]).map(node=>layer.width(node)))
  return w?(w+16)/unit:0
}

// The space the headline, the mode switch and the bar claim, measured from the
// page (never inside a frame loop), and the room left for the model.
export function claims(host,targets,narrow,exploring=false){
  const frame=host.getBoundingClientRect(),box=n=>{const r=n?.getBoundingClientRect();return r&&r.width?{x:r.left-frame.left,y:r.top-frame.top,w:r.width,h:r.height}:null}
  const readout=box(targets.readout),bar=box(targets.bar),head=box(targets.head),explore=box(targets.explore?.())
  const w=frame.width,h=frame.height
  // Opened, the headline stays and follows the scrub: the model fits under
  // it, centred, on a desk as in the hand, and no label goes behind it.
  if(exploring)return {readout:null,bar:null,head:null,explore:null,inset:{top:Math.max(narrow?118:96,readout?readout.y+readout.h+14:0),bottom:118,left:narrow?12:40,right:narrow?12:40},keep:[readout]}
  // A landscape phone: the model stands beside the headline, above the bar.
  const aside=sideways({width:w,height:h})
  if(aside){
    const left=readout?readout.x+readout.w+18:w*.4,top=head?head.y+head.h+8:64
    return {readout,bar,head,explore,aside,inset:{top,bottom:h-(bar?bar.y:h)+10,left,right:16},keep:[readout,bar,head,explore,head&&head.y>8?{x:0,y:0,w,h:head.y-4}:null]}
  }
  const top=narrow?(readout?readout.y+readout.h+16:h*.3):(head?head.y+head.h+34:96)
  // In the hand Explore waits beside the mode switch, so only the bar bounds the model.
  const low=narrow?(bar?bar.y:h):Math.min(bar?bar.y:h,explore?explore.y:h)
  // The scale's levels sit inside the plinth's right end, so both sides keep the same margin.
  const inset=narrow?{top,bottom:h-low+12,left:12,right:12}:{top,bottom:h-low+24,left:Math.max(32,w*.04),right:Math.max(32,w*.04)}
  // The shell's top bar sits over the stage: no label goes under it.
  const shell=head&&head.y>8?{x:0,y:0,w,h:head.y-4}:null
  return {readout,bar,head,explore,aside,inset,keep:[readout,bar,head,explore,shell]}
}

// The model may rise beside the headline, never behind it. Returns the top of
// the box the camera fits: the model's own peak when nothing tall stands under
// the headline, more when something does, so the camera steps back.
export function clearance(view,inset,readout,form,size,bars){
  const floor=bottom(size),wideRoom=view.width-inset.left-inset.right,high=view.height-inset.top-inset.bottom
  const reach=readout?Math.max(0,readout.y+readout.h+22-inset.top):0
  if(!reach||high<80)return size.peak
  const unit=wideRoom/(side(form)*2),limit=(readout.x+readout.w+20-inset.left-wideRoom/2)/unit
  let under=0
  for(const b of bars)if(b.w>0&&b.x-b.w/2<limit)under=Math.max(under,b.h)
  const need=under+size.room
  return Math.max(size.peak,need+reach/unit,reach<high*.9?(need-reach*floor/high)/(1-reach/high):0)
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
// lip, the tray caption, the worst trades on their tiles, then the other bucket
// values. get() returns the scene as it stands.
export function wire(layer,targets,get){
  const tileOf=(s,k)=>s.tray?s.tray.tiles.find(t=>t.at===k):null
  const tileTop=(t,out)=>{
    out[0]=(t.x0+t.x1)/2;out[2]=FRONT
    out[1]=t.row>0?t.y+ROW/2:t.y-ROW/2
    return true
  }
  const chosen=i=>()=>{const s=get();return s.selected===i||(s.hovered?.kind==='b'&&s.hovered.i===i)}
  layer.add(targets.pin,{side:'above',gap:10,lead:()=>true,at:out=>{
    const s=get(),t=s.pinned>=0&&tileOf(s,s.pinned)
    return t?tileTop({...t,row:1,y:s.tray.rows.win},out):false
  }})
  layer.add(targets.tag,{side:'above',gap:10,lead:()=>true,at:out=>{
    const s=get(),k=s.hovered&&s.hovered.kind==='t'&&s.hovered.i!==s.pinned?s.hovered.i:-1,t=k>=0&&tileOf(s,k)
    return t?tileTop({...t,row:1,y:s.tray.rows.win},out):false
  }})
  targets.names.forEach((node,i)=>layer.add(node,{side:'centre',lead:chosen(i),at:out=>{
    const s=get(),b=s.bars[i]
    if(i>=s.n||!b)return false
    out[0]=b.x;out[1]=-(s.pit+LIP/2);out[2]=FRONT
    return true
  }}))
  // Break-even is named on the face beside the deepest well, hanging from the
  // top edge it names: the label's own rule lies on that edge.
  let spot=null,spotKey=null
  if(targets.zero){
    const item=layer.add(targets.zero,{side:()=>spot?.side??'left',gap:0,space:6,at:out=>{
      const s=get()
      // Opened, the camera turns: a name on the face would land on a bar standing in front of it.
      if(!s.data||!s.size||!s.form||!item.w||s.open>.02)return false
      const key=s.data.values.join()+'|'+s.size.scale+'|'+s.form.length+'|'+item.w+'|'+(s.px||s.unit)
      if(key!==spotKey){spotKey=key;spot=zeroAt(s.data.values,s.form,s.size,(item.w+4)/(s.px||s.unit))}
      if(!spot)return false
      out[0]=spot.x;out[1]=spot.above?(item.h/2+6)/(s.px||s.unit):-(item.h/2)/(s.px||s.unit);out[2]=FRONT
      return true
    }})
  }
  // Each tray row's total sits just past the row's end: what the row adds up to.
  ;(targets.totals||[]).forEach((node,k)=>{
    const item=layer.add(node,{side:'right',gap:8,at:out=>{
      const s=get(),t=s.tray,row=k?-1:1
      // A row alone adds up to the bucket's own value, already on its bar.
      if(!t||s.grow<.98||!t.tiles.some(tile=>tile.row===row)||!t.tiles.some(tile=>tile.row===-row))return false
      const end=k?t.ends.loss:t.ends.win
      if(item.w&&end+.04+(item.w+8)/(s.px||s.unit)>t.end+.1)return false
      out[0]=end+.04;out[1]=k?t.rows.loss:t.rows.win;out[2]=FRONT-CUT+.14
      return true
    }})
  })
  // The largest trades of the side that decides the bucket's sign are named
  // on their own tiles. The largest is always named, its chip centred on its
  // tile even when wider (in the hand most tiles are); the next ones only
  // when their own tile holds the chip, so no chip lies over a neighbour's tile.
  ;(targets.worst||[]).forEach((node,k)=>{
    const item=layer.add(node,{side:'centre',at:out=>{
      const s=get(),row=(s.data?.values[s.selected]??0)<0?-1:1
      const t=s.tray&&s.grow>=.98?s.tray.tiles.filter(tile=>tile.row===row)[k]:null
      if(!t||t.at<0||(t.x1-t.x0)*(s.px||s.unit)<(k?item.w+6:14))return false
      out[0]=(t.x0+t.x1)/2;out[1]=t.y;out[2]=FRONT
      return true
    }})
  })
  // A value sits just past its block's end. When something is there already
  // it moves once: the last gain takes the open corner beside its top, any
  // other steps one line up, over its own column; a loss moves beside
  // its well's floor onto the face when no neighbouring well reaches there,
  // else steps one line down. Where the second place clashes too, it hides.
  const end=i=>out=>{
    const s=get(),b=s.bars[i]
    if(i>=s.n||!b||!s.known(i))return false
    out[0]=b.x
    if(b.h>=0){out[1]=b.h;out[2]=(FOOT+BACK)/2}else{out[1]=Math.min(b.h,-(s.pockets?.[i]??0)),out[2]=FRONT}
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
    alt:{side:()=>turns[move(i)][0],get gap(){return turns[move(i)][1]},at:second(i)}}))
  // Opened: the selected bucket's largest won and lost trade, named over its bar at the back of the wall.
  ;(targets.crest||[]).forEach((node,k)=>{
    const at=out=>{
      const s=get(),row=k?-1:1,b=s.open>=.98&&s.field?s.field.bars.find(t=>t.i===s.selected&&t.row===row&&t.k===0&&t.h):null
      if(!b)return false
      out[0]=b.x;out[1]=s.size.shelf+b.h;out[2]=b.z
      return true
    }
    layer.add(node,{side:'above',gap:6,at,alt:{side:k?'right':'left',gap:4,at}})
  })
  // Opened: the depth's two names at the wall top's left end, apart from the
  // value scale on the right: the largest trade at the back, the smallest in front.
  ;(targets.ranks||[]).forEach((node,k)=>{
    const at=out=>{
      const s=get(),r=s.ends?.[k]
      if(!r||!s.field||!s.size||!s.form||!(s.open>=.98))return false
      out[0]=-side(s.form)+.04;out[1]=s.size.shelf;out[2]=s.field.zOf(r.k)
      return true
    }
    layer.add(node,{side:'left',gap:8,space:4,at,alt:{side:'above',gap:4,at}})
  })
  // The scale's levels come last: a level gives way to any value near it.
  ;(targets.levels||[]).forEach((node,k)=>layer.add(node,{side:()=>get().marks?.[k]?.side??'left',gap:6,space:6,at:out=>{
    const m=get().marks?.[k]
    if(!m)return false
    out[0]=m.at[0];out[1]=m.at[1];out[2]=m.at[2]
    return true
  }}))
}

// The value scale: round gain levels on their lines behind the gains, named in
// the same label layer as the values so the two never touch. Break-even is
// not a level: it has its own name on the face (see wire). On a desk the
// levels end inside the plinth's right end; in the hand the width belongs to
// the slots, so they start at its left end, and a level the first bar would
// stand in front of is left unnamed. No level is named above the tallest gain.
export function levelMarks(data,size,form,narrow){
  if(!data||!size||!data.level.up)return []
  const list=slots(data.values.length,form)
  // In the hand: the first slot, from the left, whose bar and its value stand clear below the level.
  const open=y=>{
    const i=data.values.findIndex(v=>tall(v,size)<y-size.room*1.1)
    return i<0?null:i?list[i].x0+.04:-side(form)+.06
  }
  return levels(-data.level.down,data.level.up,narrow?3:5)
    .filter(v=>v>0&&v*size.scale<=size.high+1e-6&&(!narrow||open(v*size.scale)!==null))
    .map(v=>({v,text:'+'+v.toLocaleString('en-US',{maximumFractionDigits:2}),at:[narrow?open(v*size.scale):side(form)-.06,v*size.scale,BACK],side:narrow?'right':'left'}))
}
// The faint level lines, behind the gains at the levels the scale names: on a
// desk each starts just before the first bar that reaches it and runs to the
// level's name at the right end, so none passes behind the headline. In the
// hand the names sit at the left end and the lines run the full width.
export function ruleSpans(data,size,form){
  if(!data||!size||!data.level.up)return []
  const s=side(form),list=slots(data.values.length,form)
  return levels(-data.level.down,data.level.up,form.narrow?3:5).filter(v=>v>0&&v*size.scale<=size.high+1e-6).map(v=>{
    const y=v*size.scale,k=form.narrow?-1:data.values.findIndex(x=>tall(x,size)>=y-1e-9)
    return {y,x0:k<0?-s:list[k].x-list[k].w/2-Math.min(.3,(list[k].x-list[k].w/2-(k?list[k-1].x+list[k-1].w/2:-s))*.5),x1:s}
  })
}
// Writes the level texts onto their pins; true when any changed (measure again).
export function writeLevels(nodes,marks){
  let changed=false
  ;(nodes||[]).forEach((node,k)=>{const text=marks[k]?.text??'';if(node.textContent!==text){node.textContent=text;changed=true}})
  return changed
}
// Flat chart for Lite, for browsers without WebGL and after a lost context.
// Same slots, same scale, same pockets, same tray, same labels, same gestures.
export function flatChart(host,targets,handlers){
  const svg=host.querySelector('svg'),layer=labelLayer()
  const state={data:null,form:wide,size:null,bars:[],n:0,pit:1,tray:null,selected:-1,hovered:null,pinned:-1,grow:1,unit:40,pockets:[],marks:[],known:i=>state.data?.values[i]!==null}
  let area=null,room=null,extra=0
  wire(layer,targets,()=>state)
  const project=(x,y,z,out)=>{out[0]=area.x(x);out[1]=area.y(y);return out}
  function layout(){
    const w=host.clientWidth,h=host.clientHeight,{data}=state
    // A host under 2 px wide is a browser mid-resize: wait for the real size.
    if(w<2||h<2||!data)return
    const small=phone({width:w,height:h}),form=state.form=small?slim:wide
    room=claims(host,targets,small)
    const inset={...room.inset,right:room.inset.right+extra}
    const b=budget({width:w,height:h},inset,form)
    const size=state.size=measure(data.level,form,b.value,ROOM/b.unit,6/b.unit,roofOf(b.unit),baseOf(b.unit))
    state.pit=size.pit
    const list=slots(state.n=data.values.length,form)
    state.bars=list.map((s,i)=>({x:s.x,w:s.w,h:tall(data.values[i],size),lift:0}))
    const floor=bottom(size),peak=small||room.aside?size.peak:clearance({width:w,height:h},inset,room.readout,form,size,state.bars)
    const end=side(form)
    const unit=Math.max(4,Math.min((w-inset.left-inset.right)/(end*2),(h-inset.top-inset.bottom)/(peak-floor)))
    state.unit=unit
    state.tray=state.selected>=0&&state.selected<list.length?tray(data.splits[state.selected],form,size,TILE/unit,90,keepOf(layer,targets,unit)):null
    const mid=inset.left+(w-inset.left-inset.right)/2,zero=inset.top+(h-inset.top-inset.bottom)/2+(peak+floor)/2*unit
    area={x:u=>mid+u*unit,y:v=>zero-v*unit,unit}
    const X=area.x,Y=area.y,inner=form.length/2+form.margin
    const rect=(cls,x0,y0,x1,y1,r)=>{
      const width=Math.max(0,X(x1)-X(x0)),height=Math.max(0,Y(y0)-Y(y1))
      return '<rect class="'+cls+'" x="'+X(x0).toFixed(1)+'" y="'+Y(y1).toFixed(1)+'" width="'+width.toFixed(1)+'" height="'+height.toFixed(1)+'" rx="'+Math.max(0,Math.min(r,width/2,height/2)).toFixed(1)+'"/>'
    }
    const r=state.tray?state.tray.rows:{top:-(size.pit+LIP),low:-(size.pit+LIP)-CHANNEL}
    let body=rect('dna-frame',-end,floor,end,0,8)+rect('dna-channel',-inner,r.low,inner,r.top,4)
    // Faint level lines behind the gains, at the levels the scale names.
    state.marks=levelMarks(data,size,form,small||room.aside)
    for(const r of ruleSpans(data,size,form))body+='<line class="dna-rule" x1="'+X(r.x0).toFixed(1)+'" x2="'+X(r.x1).toFixed(1)+'" y1="'+Y(r.y).toFixed(1)+'" y2="'+Y(r.y).toFixed(1)+'"/>'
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
    if(state.tray)for(const t of state.tray.tiles){
      const lit=litTile(t,state.pinned,state.hovered?.kind==='t'?state.hovered.i:-1)
      body+=rect('dna-col tile '+(t.v>0?'gain':t.v<0?'loss':'none')+(lit?' over':'')+(t.at<0?' rest':''),t.x0,t.y-ROW*.42,t.x1,t.y+ROW*.42,Math.min(3,(t.x1-t.x0)*unit/2))
    }
    svg.innerHTML=body
    if(writeLevels(targets.levels,state.marks))layer.measure()
    layer.claim(room.keep)
    layer.place(project,w,h)
  }
  // Which piece is under a page point: a trade tile, a bucket, or nothing.
  function find(event){
    if(!area||!state.data)return null
    const box=host.getBoundingClientRect(),x=(event.clientX-box.left-area.x(0))/area.unit,y=(area.y(0)-(event.clientY-box.top))/area.unit
    const end=side(state.form)
    if(Math.abs(x)>end||y>state.size.peak||y<bottom(state.size))return null
    if(state.tray){const k=tileAt(state.tray,x,y);if(k>=0)return {kind:'t',i:state.tray.tiles[k].at}}
    if(y<-(state.size.pit+LIP))return null
    const list=slots(state.n,state.form)
    let i=0
    while(i<list.length-1&&x>list[i].x1)i++
    return {kind:'b',i}
  }
  function hover(next){
    const same=next===state.hovered||(next&&state.hovered&&next.kind===state.hovered.kind&&next.i===state.hovered.i)
    if(same)return
    state.hovered=next
    host.style.cursor=next?.kind==='t'?'pointer':''
    layout()
    handlers.preview(next)
  }
  const scrub=scrubber(host,{...scrubbing(handlers,(p,event)=>hover(p===null?null:find(event)),(p,event,pick)=>{
    const hit=find(event)
    if(hit&&hit.kind==='t'){handlers.tile(hit.i,event.pointerType==='mouse');return}
    handlers.tile(-1,false)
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
