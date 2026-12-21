import { createStage, ease } from './stage-kit.js'
import { paint, daylight, materials, corners, blocks, ground } from './clay-world.js'
import { labelLayer } from './journal-labels.js'
import { flatChart, phone, claims, clearance, laneTops, scrubbing, wire, levelMarks, zeroMark, writeLevels, writeRanks, ruleSpans } from './journal-flat.js'
import { FRONT, BACK, FACE, LIP, MOST, wide, slim, side, measure, budget, bottom, slots, tall, pockets, field, fieldAt, ranks, roofOf, baseOf, REST, ROOM, BEVEL } from './journal-layout.js'
import { Mesh, Group, ExtrudeGeometry, Shape, SpotLight, Color, BoxGeometry, MeshBasicMaterial } from '../lib/three.js'

// One Checkup lens as a clay model (see journal-layout.js for where things
// sit). Every bucket is a solid clay bar at its true value: a gain stands on
// the plinth, a loss hangs in a well cut into it. Behind the gains a wall
// carries the scale on its face and every bucket's trades on its top, ranked
// by size with the largest at the back. The selected bucket and its trades
// keep their full colour; the others rest a shade lighter, never hollow.
// Text states, this places.
// A tight occlusion radius: a block close to the face darkens only its own
// crease, never a halo that could be read as a second block.
const look={...daylight,occlusionRadius:.2,drift:0,orbit:{azimuth:.5,elevation:.16,rest:.8}}
// One loss hue, deeper than the shared terracotta: the leak is the most saturated thing on the set.
const LOSS=new Color('#d4704a')
// Gains as rich as losses: a jade with the same chroma as the loss clay.
const GAIN=new Color('#2f9a76')
// A bucket that is not chosen keeps its hue a shade lighter, so the chosen one is the focus.
const PALE=new Color('#eef1f4'),REST_TONE={gain:GAIN.clone().lerp(PALE,.2),loss:LOSS.clone().lerp(PALE,.14)}
// The trades of the other buckets rest lighter still: the chosen row leads.
const FAR={gain:GAIN.clone().lerp(PALE,.36),loss:LOSS.clone().lerp(PALE,.3)}
const CAP=6*2*MOST

// Writes one block: y runs from y (default zero) by the signed height, the
// front face sits at z. tone darkens a block a little where it meets the plate.
function seat(geometry,template,slot,b,fillet,tone){
  const position=geometry.getAttribute('position').array,color=geometry.getAttribute('color').array
  const start=slot*template.count*3
  if(!b||b.w<.002||Math.abs(b.h)<.002){position.fill(0,start,start+template.count*3);return}
  const height=Math.abs(b.h)
  const hx=b.w/2,hy=Math.max(height,.004)/2,hz=b.d/2
  const r=Math.min(fillet,hx*.48,hy*.9,hz*.5)
  const cy=(b.y??0)+(b.h<0?-hy:hy),cz=b.z-hz
  for(let i=0;i<template.count;i++){
    const k=i*3,o=start+k
    const y=cy+template.sign[k+1]*(hy-r)+template.round[k+1]*r
    position[o]=b.x+template.sign[k]*(hx-r)+template.round[k]*r
    position[o+1]=y
    position[o+2]=cz+template.sign[k+2]*(hz-r)+template.round[k+2]*r
    const contact=tone?.84+.16*Math.min(1,Math.abs(y-(b.y??0))/Math.max(.25,height)):1
    color[o]=b.r*contact;color[o+1]=b.g*contact;color[o+2]=b.b*contact
  }
}
const round=(path,x0,y0,x1,y1,radius)=>{
  path.moveTo(x0+radius,y0)
  path.lineTo(x1-radius,y0);path.absarc(x1-radius,y0+radius,radius,-Math.PI/2,0,false)
  path.lineTo(x1,y1-radius);path.absarc(x1-radius,y1-radius,radius,0,Math.PI/2,false)
  path.lineTo(x0+radius,y1);path.absarc(x0+radius,y1-radius,radius,Math.PI/2,Math.PI,false)
  path.lineTo(x0,y0+radius);path.absarc(x0+radius,y0+radius,radius,Math.PI,Math.PI*1.5,false)
}
// The porcelain: a block whose top is break-even, one well per losing bucket
// running back into it under a thin roof, a lip for the bucket names; and
// behind it the wall, as high as the scale, as deep as the longest row of trades.
function plinth(form,size,cuts,back){
  const outline=new Shape(),outer=side(form)
  const low=bottom(size)
  round(outline,-outer,low,outer,0,.12)
  for(const p of cuts){const path=new Shape();round(path,p.x0,-p.depth,p.x1,p.top,.025);outline.holes.push(path)}
  const bevel=BEVEL,extrude=(shape,depth)=>new ExtrudeGeometry(shape,{depth:depth-bevel*2,bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelOffset:-bevel,bevelSegments:4,curveSegments:8})
  const front=extrude(outline,FRONT-BACK)
  front.translate(0,0,BACK+bevel)
  const face=new Shape()
  round(face,-outer,low,outer,size.shelf,.1)
  const wall=extrude(face,BACK-back)
  wall.translate(0,0,back+bevel)
  return [front,wall]
}

let fine=null,tiny=null
function model(host,targets,handlers){
  const {matte,porcelain}=materials()
  fine||=corners(8)
  tiny||=corners(2)
  const layer=labelLayer()
  // The scene as the labels see it: animated bars, the wall, the selection.
  const state={data:null,form:null,size:null,n:0,bars:[],field:null,pit:1,pockets:[],marks:[],zero:null,ticks:[],selected:-1,hovered:null,pinned:-1,grow:1,unit:40,px:0,known:i=>state.data?.values[i]!==null}
  let kept=null,stage=null,goal=[],born=0,blocksDue=true,laid=null,held=false,flat=false,chart=null,body=[],cut='',set=null,room=null,extra=0,light=0,rules=null,spoken='',rise=1
  // Gains stand in clay and cast on the plinth top. Losses hang in their
  // wells and cast nothing, so no shadow on the face can be read as a second block.
  const bars=blocks(fine,8),hangs=blocks(fine,8),strip=blocks(tiny,CAP)
  const root=new Group()
  // Level lines across the wall's face, faint, in the model's own perspective.
  const rule=new MeshBasicMaterial({color:'#c3cad8'})
  // The data is clay a touch smoother than the set's, so the key light draws a
  // soft highlight along every top edge and the bars read as lit volumes.
  const solid=matte.clone()
  solid.roughness=.5
  const parts=[new Mesh(bars,solid),new Mesh(hangs,solid),new Mesh(strip,solid)]
  for(const mesh of parts){mesh.castShadow=mesh.receiveShadow=true;mesh.frustumCulled=false}
  parts[1].castShadow=false
  root.add(...parts)
  // The light on the selected bucket.
  const beam=new SpotLight('#fff4e6',0,0,.16,.85,0)
  wire(layer,targets,()=>state)

  // Builds the plinth and the wall for this lens and scale: its pockets follow
  // the losses, the wall's depth the longest row.
  function reform(){
    const {form,size,data,field:f}=state
    if(!form||!size||!data||!f)return
    const list=pockets(data.values,form,size),key=[form.length,size.pit,size.shelf,f.back,...list.flatMap(p=>[p.x0,p.depth])].map(v=>v.toFixed(4)).join()
    state.pockets=[]
    const all=slots(data.values.length,form)
    for(const p of list){const i=all.findIndex(s=>s.x>p.x0&&s.x<p.x1);if(i>=0)state.pockets[i]=p.depth}
    if(key===cut)return
    cut=key
    for(const mesh of body){root.remove(mesh);mesh.geometry.dispose()}
    body=plinth(form,size,list,f.back).map(geometry=>{
      const mesh=new Mesh(geometry,porcelain)
      // The porcelain casts no shadow: its own would fill the pockets and read as data.
      mesh.castShadow=false
      mesh.receiveShadow=true
      mesh.frustumCulled=false
      return mesh
    })
    root.add(...body)
    state.pit=size.pit
    settle()
  }
  // Grounds the set: the plinth and the wall behind it.
  function settle(){
    if(!stage||!state.size||!state.field)return
    set?.release()
    const s=side(state.form),low=bottom(state.size)
    set=ground(stage,{boxes:[[-s,low,BACK,s,0,FRONT],[-s,low,state.field.back,s,state.size.shelf,BACK]],depth:.34})
    set.floor.frustumCulled=set.shadow.frustumCulled=false
  }
  // Faint level lines across the wall at the round gain levels the scale names.
  function ruled(){
    if(rules){root.remove(rules);rules.userData.geometry.dispose();rules=null}
    const {data,size,form}=state
    if(!data||!size||!data.level.up)return
    const list=ruleSpans(data,size,form)
    if(!list.length)return
    const geometry=new BoxGeometry(1,1.4/state.unit,.004)
    rules=new Group()
    rules.userData.geometry=geometry
    for(const r of list){
      const line=new Mesh(geometry,rule)
      line.scale.x=r.x1-r.x0-.16
      line.position.set((r.x0+r.x1)/2,r.y,BACK+.004)
      line.frustumCulled=false
      rules.add(line)
    }
    root.add(rules)
  }
  const deepOf=data=>Math.max(1,...data.splits.map(s=>Math.min(MOST,Math.max(s.up.length,s.down.length))))
  function gauge(view){
    const form=state.form
    room=claims(host,targets,form.narrow,stage?.exploring)
    const inset={...room.inset,right:room.inset.right+extra}
    // Opened, the kit names the room clear of Close and the bottom row; the
    // headline's own room is ours, so each side keeps the larger of the two.
    if(view.room)for(const k of ['top','right','bottom','left'])inset[k]=Math.max(inset[k],view.room[k]??0)
    // Opening keeps the resting scale: every bar stays the height it had, and
    // only the camera moves.
    if(stage?.exploring&&kept&&kept.form===form&&kept.data===state.data)return {inset,size:kept.size}
    const b=budget(view,inset,form,state.data?deepOf(state.data):0)
    state.unit=b.unit
    const size=state.data?measure(state.data.level,form,b.value,ROOM/b.unit,6/b.unit,roofOf(b.unit),baseOf(b.unit)):null
    kept=size?{form,data:state.data,size}:null
    return {inset,size}
  }
  function marks(){
    const narrow=state.form.narrow||room?.aside
    state.marks=levelMarks(state.data,state.size,state.form,narrow)
    state.zero=zeroMark(state.data,state.form,narrow)
    state.ticks=ranks(state.field.deep)
    let again=writeLevels(targets.levels,state.marks)
    again=writeRanks(targets.ranks,state.ticks)||again
    return again
  }
  const home=view=>{
    const next=phone(view)?slim:wide,swap=next!==state.form
    state.form=next
    const {inset,size}=gauge(view)
    const changed=size&&(swap||!state.size||Math.abs(size.scale-state.size.scale)>state.size.scale*1e-6||Math.abs(size.room-state.size.room)>1e-6)
    if(changed){
      state.size=size
      plan()
      reform()
      ruled()
      if(marks())layer.measure()
    }
    layer.claim(room.keep)
    const s=side(next),floor=state.size?bottom(state.size):-3
    const top=state.size?(next.narrow||room.aside||stage?.exploring?state.size.peak:clearance(view,inset,room.readout,next,state.size,laneTops(goal,state.field,state.size))):1.6
    return {azimuth:0,elevation:REST(next),box:[[-s,floor,(state.field?.back??BACK)-.05],[s,top,FRONT+.2]],inset}
  }
  function plan(){
    const {data,form,size}=state
    if(!data||!size)return
    const list=slots(data.values.length,form)
    // The chosen bucket keeps the full colour and steps forward into its
    // light; the others rest a shade lighter, solid at their true value.
    goal=list.map((s,i)=>{
      const v=data.values[i],now=i===state.selected,over=state.hovered&&state.hovered.kind==='b'&&state.hovered.i===i
      const sign=v>0?'gain':'loss',base=v===null||v===0?paint.ground:now||over?(v>0?GAIN:LOSS):REST_TONE[sign],glow=over&&!now?1.04:1
      return {x:s.x,w:v===null?0:s.w,h:tall(v,size),lift:now?.2:over?.08:0,r:base.r*glow,g:base.g*glow,b:base.b*glow}
    })
    state.n=list.length
    state.field=field(data.splits,form,size)
    laid=null
  }
  function rebuild(){
    // Only what moved is written and uploaded again.
    if(blocksDue){
      blocksDue=false
      for(const g of [bars,hangs]){g.getAttribute('position').needsUpdate=true;g.getAttribute('color').needsUpdate=true}
      for(let i=0;i<8;i++){
        const b=state.bars[i]
        const up=b&&b.h>=0
        seat(bars,fine,i,up&&{x:b.x,w:b.w,h:b.h,d:FACE-BACK-.12,z:FACE+b.lift,r:b.r,g:b.g,b:b.b},.06,true)
        // A loss hangs from the roof of its well to its value, its front nearly
        // flush with the face so it reads as a solid inlay, not a hole.
        const roof=state.size.roof
        seat(hangs,fine,i,b&&!up&&{x:b.x,w:b.w,h:Math.min(-.004,b.h+roof),y:-roof,d:FRONT-.05-BACK-.01,z:FRONT-.05+b.lift,r:b.r,g:b.g,b:b.b},.05,true)
      }
    }
    // The trades on the wall rise with the lens and colour with the selection.
    const f=state.field,over=state.hovered&&state.hovered.kind==='t'?state.hovered:null
    const key=[f,rise,state.pinned,over?.i,over?.at,state.selected]
    if(!laid||key.some((v,i)=>v!==laid[i])){
      laid=key
      for(const name of ['position','color'])strip.getAttribute(name).needsUpdate=true
      for(let k=0;k<CAP;k++){
        const t=f?.bars[k]
        if(!t||!t.h){seat(strip,tiny,k,null);continue}
        const mine=t.i===state.selected,lit=mine&&t.at===state.pinned||(over&&over.i===t.i&&over.at===t.at)
        const base=mine?(t.row>0?GAIN:LOSS):FAR[t.row>0?'gain':'loss'],glow=lit?1.14:1
        seat(strip,tiny,k,{x:t.x,y:state.size.shelf,w:t.w,h:t.h*rise,d:t.d,z:t.z+t.d/2,r:base.r*glow,g:base.g*glow,b:base.b*glow},.03,true)
      }
    }
    const s=state.bars[state.selected]
    if(s&&s.w){
      beam.position.set(s.x-2.2,Math.max(0,s.h)+4.5,FRONT+7)
      beam.target.position.set(s.x,s.h/2,FACE)
      beam.target.updateMatrixWorld()
    }
    beam.intensity=s&&s.w?light*2.4:0
  }
  function step(dt,time){
    if(!goal.length||!state.size)return false
    let moving=false
    // Reduced motion cuts; so does a scrub, where the finger is the motion.
    const snap=stage.still||held
    const reach=(value,target,speed)=>{
      const next=snap?target:ease(value,target,dt,speed,2e-3)
      if(next!==target)moving=true
      return next
    }
    light=reach(light,state.selected>=0?1:0,12)
    rise=reach(rise,1,9)
    state.grow=rise
    while(state.bars.length<goal.length)state.bars.push({...goal[state.bars.length],h:0,lift:0})
    state.bars.forEach((b,i)=>{
      const t=goal[i]||{...b,h:0,w:0,lift:0}
      if(!snap&&time<born+i*40){moving=true;return}
      const was=b.x+b.w*3+b.h*7+b.lift*11+b.r+b.g*13+b.b*17
      for(const key of ['x','w'])b[key]=reach(b[key],t[key],12)
      b.h=reach(b.h,t.h,11)
      for(const key of ['lift','r','g','b'])b[key]=reach(b[key],t[key],14)
      if(b.x+b.w*3+b.h*7+b.lift*11+b.r+b.g*13+b.b*17!==was)blocksDue=true
    })
    while(state.bars.length>goal.length&&!state.bars.at(-1).w&&Math.abs(state.bars.at(-1).h)<.001){state.bars.pop();blocksDue=true}
    rebuild()
    return moving
  }
  // The real screen px per model unit at the front, once the camera is fit.
  const p0=[0,0],p1=[0,0]
  function scaled(){
    if(stage.exploring)return
    const a=stage.project(0,0,FRONT,p0),b=a&&stage.project(1,0,FRONT,p1)
    if(!b)return
    const px=Math.abs(p1[0]-p0[0])
    if(px>0&&Math.abs(px-state.px)>state.px*.03)state.px=px
  }
  // A ray onto the model: a trade on the wall, a bucket, or nothing.
  function find(ray){
    const d=ray.direction,o=ray.origin
    if(!state.size||Math.abs(d.z)<1e-9)return null
    if(state.field){
      const k=fieldAt(state.field,state.size,o,d)
      if(k>=0){const t=state.field.bars[k];return {kind:'t',i:t.i,at:t.at}}
    }
    const at=z=>{const t=(z-o.z)/d.z;return t>0?{x:o.x+d.x*t,y:o.y+d.y*t}:null}
    const front=at(FRONT)
    if(!front||Math.abs(front.x)>side(state.form))return null
    const p=at(FACE)
    if(!p||p.y>state.size.shelf||p.y<-(state.size.pit+LIP))return null
    const list=slots(state.n,state.form)
    let i=0
    while(i<list.length-1&&p.x>list[i].x1)i++
    return {kind:'b',i}
  }
  function hover(next){
    const same=next===state.hovered||(next&&state.hovered&&next.kind===state.hovered.kind&&next.i===state.hovered.i&&next.at===state.hovered.at)
    if(same)return
    state.hovered=next
    host.style.cursor=next?.kind==='t'?'pointer':''
    plan()
    stage?.invalidate()
    handlers.preview(next)
  }
  // While a finger or pointer scrubs, selection changes land at once.
  function hold(scrub){
    return {...scrub,start(p,event){held=true;scrub.start(p,event)},end(p,event){scrub.end(p,event);held=false}}
  }
  function start(){
    if(!state.form)state.form=phone({width:host.clientWidth||innerWidth,height:host.clientHeight||innerHeight})?slim:wide
    const bar=host.parentElement.querySelector('.dna-bar')
    stage=createStage(host,{
      look,home,
      // Sideways selects bucket by bucket, vertical scrolls, the camera moves only in explore.
      scrub:{...hold(scrubbing(handlers,(p,event)=>hover(p===null?null:find(stage.ray(event))),(p,event,pick)=>{
        const hit=find(stage.ray(event))
        if(hit&&hit.kind==='t'){handlers.tile(hit.i,hit.at,event.pointerType==='mouse');return}
        handlers.tile(-1,-1,false)
        pick(p)
      },()=>{
        const b=state.bars[state.selected]
        return b?stage.project(b.x,Math.max(0,b.h),FACE,[0,0]):null
      })),axis:()=>{
        const list=slots(state.n||1,state.form)
        return [[list[0].x,0,FACE],[list[list.length-1].x,0,FACE]]
      },relay:targets.names},
      // The 3D button is the bar's last control; open, the camera turns away
      // from the key and rises so the rows on the wall separate.
      // Opened, the camera climbs and turns a little: it looks down the rows, so
      // every trade's top stands clear of the one in front and the ranks read.
      explore:{frame:host.parentElement,dock:bar,text:'3D trades',label:'Turn the trades behind every window in 3D',
        pose:({width})=>width<700?{azimuth:.22,elevation:.42,zoom:.9}:{azimuth:.3,elevation:.36,zoom:.94}},
      drawn(){if(state.data){scaled();layer.place(stage.project,stage.width,stage.height)}},
      lost(){fallback()},
      restored(){if(flat)revive()}
    })
    if(!stage)return false
    stage.own(solid)
    stage.own(rule)
    stage.add(root,beam,beam.target)
    stage.animate(step)
    host.classList.add('dna-live')
    return true
  }
  function fallback(){
    flat=true
    host.classList.remove('dna-live')
    set?.release();set=null
    chart=flatChart(host,targets,handlers)
    if(state.data){chart.set(state.data);chart.point(state.selected);chart.pick(state.pinned);chart.room(extra)}
    if(spoken)host.setAttribute('aria-valuetext',spoken)
  }
  function revive(){
    const had=host.ownerDocument.activeElement===host
    chart?.destroy()
    chart=null
    stage?.dispose()
    stage=null
    flat=false
    cut=''
    if(!start()){fallback();return}
    if(state.data){
      const keep=state.data,index=state.selected,tile=state.pinned
      state.data=null;state.bars=[];state.size=null;state.selected=-1;blocksDue=true;laid=null
      api.set(keep);api.point(index);api.pick(tile)
    }
    if(spoken)host.setAttribute('aria-valuetext',spoken)
    if(had&&host.hasAttribute('tabindex'))host.focus({preventScroll:true})
  }
  const api={
    set(next){
      if(flat){state.data=next;chart.set(next);return}
      const first=!state.data
      state.data=next
      state.pinned=-1
      state.hovered=null
      if(state.selected>=next.values.length)state.selected=-1
      state.size=gauge({width:stage.width,height:stage.height}).size
      if(first)born=performance.now()
      rise=stage.still?1:0
      plan()
      marks()
      layer.measure()
      reform()
      ruled()
      stage.refit(!first)
      stage.invalidate()
    },
    point(i){
      if(flat){state.selected=i;state.pinned=-1;state.hovered=null;chart.point(i);return}
      if(i===state.selected||!state.data)return
      state.selected=i
      state.pinned=-1
      state.hovered=null
      plan()
      stage.invalidate()
      stage.synced()
    },
    pick(k){
      if(flat){state.pinned=k;chart.pick(k);return}
      if(k===state.pinned)return
      state.pinned=k
      laid=null
      layer.measure()
      stage.invalidate()
    },
    room(right){
      extra=right
      if(flat){chart.room(right);return}
      stage.refit()
    },
    // Label texts changed: measure them again. With fit, the headline changed
    // too and the camera makes room for it (never during a scrub).
    measure(fit=false){
      if(flat){chart.measure();return}
      layer.measure()
      if(fit)stage.refit()
      else stage.invalidate()
    },
    label(text){host.setAttribute('aria-label',text)},
    // The slider's value text: the headline speaks the reading, no chip carries it.
    value(text){spoken=text;host.setAttribute('aria-valuetext',text)},
    clear(){if(flat)chart.clear();else hover(null)},
    destroy(){
      chart?.destroy()
      set?.release()
      stage?.dispose()
      stage=null
      rules?.userData.geometry.dispose()
      for(const item of [bars,hangs,strip,...body.map(mesh=>mesh.geometry)])item.dispose()
      beam.dispose()
      layer.clear()
      host.classList.remove('dna-live')
      host.style.cursor=''
    }
  }
  flat=!start()
  if(flat)fallback()
  return api
}

// data: {key, values:(number|null)[], splits:{up,upAt,down,downAt}[], level:{up,down,most}, worst}
// targets: {values, names, totals, zero, levels, ranks, worst, tag, pin, readout, bar, head}
// handlers: select(i), tile(bucket, rank, open), preview(hit), press(event), quiet(on), current(), count(), label()
export function journalScene(host,lite,targets,handlers){
  return lite?flatChart(host,targets,handlers):model(host,targets,handlers)
}
