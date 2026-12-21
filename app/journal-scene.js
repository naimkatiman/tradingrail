import { createStage, ease } from './stage-kit.js'
import { paint, daylight, materials, corners, blocks, ground } from './clay-world.js'
import { labelLayer } from './journal-labels.js'
import { flatChart, phone, claims, clearance, scrubbing, wire, levelMarks, writeLevels, keepOf, ruleSpans, TILE } from './journal-flat.js'
import { FRONT, BACK, FACE, FOOT, LIP, ROW, CHANNEL, CUT, MOST, litTile, wide, slim, side, measure, budget, bottom, slots, tall, tray, tileAt, pockets, roofOf, baseOf, wallFor, ends, wallBox, keptSize, ROOM } from './journal-layout.js'
import { BoxGeometry, Mesh, Group, ExtrudeGeometry, Shape, SpotLight, Color, MeshBasicMaterial } from '../lib/three.js'

// One Checkup lens as a clay model (see journal-layout.js for where things
// sit). Every bucket is a solid clay bar at its true value: a gain stands on
// the plinth, a loss hangs in a well cut into it. The selected bucket keeps
// its full colour under its own light; the others rest a shade lighter,
// never hollow. Its trades lie in the tray below. Opened in 3D, a wall rises
// behind the gains and every bucket's trades stand on it, ranked by size
// with the largest at the back: the depth the camera turns into is the rank.
// Text states, this places.
// A tight occlusion radius: a block close to the face darkens only its own
// crease, never a halo that could be read as a second block.
const look={...daylight,occlusionRadius:.2,drift:0,orbit:{azimuth:.5,elevation:.16,rest:.8}}
// One loss hue, deeper than the shared terracotta: the leak is the most saturated thing on the set.
const LOSS=new Color('#d4704a')
// A bucket that is not chosen keeps its hue a shade lighter, so the chosen one is the focus.
// Gains as rich as losses: a jade with the same chroma as the loss clay, so
// good news never reads quieter than bad.
const GAIN=new Color('#2f9a76')
const PALE=new Color('#eef1f4'),REST={gain:GAIN.clone().lerp(PALE,.14),loss:LOSS.clone().lerp(PALE,.08)}
// On the opened wall the other buckets' trades rest lighter still: the chosen rows lead.
const FAR={gain:GAIN.clone().lerp(PALE,.38),loss:LOSS.clone().lerp(PALE,.32)}
// Room for every trade on the wall: eight buckets, two rows each.
const CAP=8*2*MOST
// The 3D button's name: what the wall holds, no more than it shows, in words
// true on every lens (a bar is a window, a cap or a charge type; the rank is
// the trade's amount on that bar, never its position size).
export const OPEN='Open the trades behind each bar in 3D, up to '+MOST+' a side, ranked by amount'

// Writes one block: y runs from y (default zero) by the signed height, the
// front face sits at z. tone darkens a block a little where it meets the plate.
// cap paints the top face another colour: a loss's top is the porcelain of
// the break-even plane it is sunk under, so the plane reads unbroken.
function seat(geometry,template,slot,b,fillet,tone,cap=null){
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
    if(cap&&template.round[k+1]>.6){color[o]=cap.r;color[o+1]=cap.g;color[o+2]=cap.b;continue}
    color[o]=b.r*contact;color[o+1]=b.g*contact;color[o+2]=b.b*contact
  }
}
// The porcelain: a solid block whose top is break-even, unbroken from end to
// end. Under it, one well per losing bucket runs back into the block below a
// thin roof, then a lip for the bucket names and a shallow tray channel for
// the trades.
function plinth(form,size,cuts){
  const outline=new Shape(),outer=side(form),inner=form.length/2+form.margin
  const low=bottom(size),top=-(size.pit+LIP)
  const round=(path,x0,y0,x1,y1,radius)=>{
    path.moveTo(x0+radius,y0)
    path.lineTo(x1-radius,y0);path.absarc(x1-radius,y0+radius,radius,-Math.PI/2,0,false)
    path.lineTo(x1,y1-radius);path.absarc(x1-radius,y1-radius,radius,0,Math.PI/2,false)
    path.lineTo(x0+radius,y1);path.absarc(x0+radius,y1-radius,radius,Math.PI/2,Math.PI,false)
    path.lineTo(x0,y0+radius);path.absarc(x0+radius,y0+radius,radius,Math.PI,Math.PI*1.5,false)
  }
  round(outline,-outer,low,outer,0,.12)
  const hole=(x0,y0,x1,y1,radius)=>{const path=new Shape();round(path,x0,y0,x1,y1,radius);outline.holes.push(path)}
  for(const p of cuts)hole(p.x0,-p.depth,p.x1,p.top,.025)
  hole(-inner,top-CHANNEL,inner,top,.06)
  const bevel=.03
  const frame=new ExtrudeGeometry(outline,{depth:FRONT-BACK-bevel*2,bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelOffset:-bevel,bevelSegments:4,curveSegments:8})
  frame.translate(0,0,BACK+bevel)
  const floor=new BoxGeometry(inner*2+.1,CHANNEL+.02,FRONT-CUT-BACK-.1)
  floor.translate(0,top-CHANNEL/2,(FRONT-CUT+BACK+.1)/2)
  return [frame,floor]
}

// The opened wall: as wide as the plinth, from the floor to the shelf, from
// the back of the rows to the plinth's back. Built from y=0 so it can rise
// out of the floor by its own scale.
function wallOf(form,size,back){
  const face=new Shape(),outer=side(form),high=size.shelf-bottom(size),r=.1,bevel=.03
  face.moveTo(-outer+r,0)
  face.lineTo(outer-r,0);face.absarc(outer-r,r,r,-Math.PI/2,0,false)
  face.lineTo(outer,high-r);face.absarc(outer-r,high-r,r,0,Math.PI/2,false)
  face.lineTo(-outer+r,high);face.absarc(-outer+r,high-r,r,Math.PI/2,Math.PI,false)
  face.lineTo(-outer,r);face.absarc(-outer+r,r,r,Math.PI,Math.PI*1.5,false)
  const wall=new ExtrudeGeometry(face,{depth:Math.max(.05,BACK-back-.02-bevel*2),bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelOffset:-bevel,bevelSegments:4,curveSegments:8})
  wall.translate(0,0,back+bevel)
  return wall
}

let fine=null,tiny=null
function model(host,targets,handlers){
  const {matte,porcelain}=materials()
  fine||=corners(8)
  tiny||=corners(2)
  const layer=labelLayer()
  // The scene as the labels see it: animated bars, the tray, the selection.
  // open runs from 0 (at rest, no wall) to 1 (opened, the wall and its trades up).
  const state={data:null,form:null,size:null,n:0,bars:[],tray:null,field:null,ends:[],open:0,pit:1,pockets:[],marks:[],selected:-1,hovered:null,pinned:-1,grow:1,unit:40,px:0,known:i=>state.data?.values[i]!==null}
  let stage=null,goal=[],born=0,blocksDue=true,laid=null,raised=null,held=false,flat=false,chart=null,body=[],cut='',set=null,room=null,extra=0,light=0,rules=null,spoken='',wall=null,built='',kept=null,grounded=false
  // Gains stand in clay and cast on the plinth top. Losses hang in their
  // wells and cast nothing, so no shadow on the face can be read as a second block.
  const bars=blocks(fine,8),hangs=blocks(fine,8),strip=blocks(tiny,180),trades=blocks(tiny,CAP)
  const root=new Group()
  // The back of the tray is its own porcelain, a shade cooler, so the recess
  // reads as a lit case rather than a hole.
  const recess=porcelain.clone()
  recess.color=new Color('#e6eaf1')
  recess.sheen=.3
  // Level lines behind the gains, faint, in the plinth's own perspective.
  const rule=new MeshBasicMaterial({color:'#c3cad8'})
  // The data is clay a touch smoother than the set's, so the key light draws a
  // soft highlight along every top edge and the bars read as lit volumes.
  const solid=matte.clone()
  solid.roughness=.5
  const parts=[new Mesh(bars,solid),new Mesh(hangs,solid),new Mesh(strip,solid),new Mesh(trades,solid)]
  for(const mesh of parts){mesh.castShadow=mesh.receiveShadow=true;mesh.frustumCulled=false}
  parts[1].castShadow=false
  root.add(...parts)
  // The light on the selected bucket.
  const beam=new SpotLight('#fff4e6',0,0,.16,.85,0)
  wire(layer,targets,()=>state)

  // Builds the plinth for this lens and scale: its pockets follow the losses.
  function reform(){
    const {form,size,data}=state
    if(!form||!size||!data)return
    const list=pockets(data.values,form,size),key=[form.length,size.pit,...list.flatMap(p=>[p.x0,p.depth])].map(v=>v.toFixed(4)).join()
    state.pockets=[]
    const all=slots(data.values.length,form)
    for(const p of list){const i=all.findIndex(s=>s.x>p.x0&&s.x<p.x1);if(i>=0)state.pockets[i]=p.depth}
    if(key===cut)return
    cut=key
    for(const mesh of body){root.remove(mesh);mesh.geometry.dispose()}
    body=plinth(form,size,list).map((geometry,k)=>{
      const mesh=new Mesh(geometry,k?recess:porcelain)
      // The frame casts no shadow: its own would fill the pockets and read as data.
      mesh.castShadow=false
      mesh.receiveShadow=true
      mesh.frustumCulled=false
      return mesh
    })
    root.add(...body)
    state.pit=size.pit
    settle()
  }
  // Grounds the set at the plinth's depth for this lens, and the wall behind it while it stands.
  function settle(){
    if(!stage||!state.size)return
    set?.release()
    const s=side(state.form),low=bottom(state.size)
    grounded=Boolean(wall&&state.field&&state.open>.5)
    set=ground(stage,{boxes:[[-s,low,BACK,s,0,FRONT],...(grounded?[[-s,low,state.field.back,s,state.size.shelf,BACK]]:[])],depth:.34})
    set.floor.frustumCulled=set.shadow.frustumCulled=false
  }
  // The opened wall, built for this lens and scale the first time it rises.
  function raise(){
    const {form,size,field:f}=state
    if(!form||!size||!f)return
    const key=[form.length,size.shelf,bottom(size),f.back].map(v=>v.toFixed(4)).join()
    if(key===built&&wall)return
    built=key
    if(wall){root.remove(wall);wall.geometry.dispose()}
    wall=new Mesh(wallOf(form,size,f.back),porcelain)
    wall.castShadow=false
    wall.receiveShadow=true
    wall.frustumCulled=false
    wall.position.y=bottom(size)
    root.add(wall)
  }
  // Faint level lines at the round gain levels the scale names (see ruleSpans).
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
      line.scale.x=r.x1-r.x0
      // Just in front of the opened wall's face, so the lines lie on it.
      line.position.set((r.x0+r.x1)/2,r.y,BACK-.012)
      line.frustumCulled=false
      rules.add(line)
    }
    root.add(rules)
  }
  function gauge(view){
    const form=state.form,exploring=Boolean(stage?.exploring)
    room=claims(host,targets,form.narrow,exploring)
    const inset={...room.inset,right:room.inset.right+extra}
    // Opened, the kit names the room clear of Close and its bottom row: each side keeps the larger.
    if(exploring&&view.room)for(const k of ['top','right','bottom','left'])inset[k]=Math.max(inset[k],view.room[k]??0)
    const resting=keptSize(kept,form,state.data,exploring)
    if(resting)return {inset,size:resting}
    const b=budget(view,inset,form)
    state.unit=b.unit
    const size=state.data?measure(state.data.level,form,b.value,ROOM/b.unit,6/b.unit,roofOf(b.unit),baseOf(b.unit)):null
    kept=size?{form,data:state.data,size}:null
    return {inset,size}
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
      state.marks=levelMarks(state.data,size,next,next.narrow||room.aside)
      if(writeLevels(targets.levels,state.marks))layer.measure()
    }
    if(stage?.exploring)raise()
    layer.claim(room.keep)
    const s=side(next),floor=state.size?bottom(state.size):-3
    // Opened, the camera fits the plinth, the wall and its tallest trade.
    if(stage?.exploring&&state.size&&state.field)return {azimuth:0,elevation:next.narrow?.15:.17,box:wallBox(next,state.size,state.field),inset}
    const top=state.size?(next.narrow||room.aside?state.size.peak:clearance(view,inset,room.readout,next,state.size,goal)):1.6
    return {azimuth:0,elevation:next.narrow?.15:.17,box:[[-s,floor,BACK-.05],[s,top,FRONT+.2]],inset}
  }
  function plan(){
    const {data,form,size}=state
    if(!data||!size)return
    const list=slots(data.values.length,form)
    // The chosen bucket keeps the full colour and steps forward into its
    // light; the others rest a shade lighter, solid at their true value.
    goal=list.map((s,i)=>{
      const v=data.values[i],now=i===state.selected,over=state.hovered&&state.hovered.kind==='b'&&state.hovered.i===i
      const sign=v>0?'gain':'loss',base=v===null||v===0?paint.ground:now||over?(v>0?GAIN:LOSS):REST[sign],glow=over&&!now?1.04:1
      return {x:s.x,w:v===null?0:s.w,h:tall(v,size),lift:v<0?(now?.2:over?.08:0):0,r:base.r*glow,g:base.g*glow,b:base.b*glow}
    })
    state.n=list.length
    state.tray=state.selected>=0&&state.selected<list.length?tray(data.splits[state.selected],form,size,TILE/state.unit,90,keepOf(layer,targets,state.px||state.unit)):null
    // The opened wall's rows, at this scale: laid out once per lens and scale, raised only in 3D.
    const f=state.field=wallFor(state.field,data.splits,form,size)
    const named=ends(f.deep,f.cut),before=state.ends.map(r=>r.text).join()
    state.ends=named
    if(named.map(r=>r.text).join()!==before){(targets.ranks||[]).forEach((node,k)=>{node.textContent=named[k]?.text??''});layer.measure()}
  }
  function rebuild(){
    // Only what moved is written and uploaded again.
    if(blocksDue){
      blocksDue=false
      for(const g of [bars,hangs]){g.getAttribute('position').needsUpdate=true;g.getAttribute('color').needsUpdate=true}
      for(let i=0;i<8;i++){
        const b=state.bars[i]
        const up=b&&b.h>=0
        // A gain stands on the top with its face on the same front plane as the
        // losses below, so both meet break-even on one edge.
        seat(bars,fine,i,up&&{x:b.x,w:b.w,h:b.h,d:FOOT-BACK-.01,z:FOOT,r:b.r,g:b.g,b:b.b},.06,true)
        // A loss hangs from the roof of its well to its value, its front nearly
        // flush with the face so it reads as a solid inlay, not a hole.
        const roof=state.size.roof
        seat(hangs,fine,i,b&&!up&&{x:b.x,w:b.w,h:Math.min(-.004,b.h+roof),y:-roof,d:FOOT-BACK-.01,z:FOOT+b.lift,r:b.r,g:b.g,b:b.b},.05,true)
      }
    }
    // Tiles grow along their row from its start.
    const t=state.tray,reach=t?t.start+(Math.max(t.ends.win,t.ends.loss)-t.start)*state.grow:0
    const over=state.hovered&&state.hovered.kind==='t'?state.hovered.i:-1
    const key=[t,reach,state.pinned,over,state.selected]
    if(!laid||key.some((v,i)=>v!==laid[i])){
      laid=key
      for(const name of ['position','color'])strip.getAttribute(name).needsUpdate=true
      for(let k=0;k<180;k++){
        const tile=t?.tiles[k]
        if(!tile||tile.x0>reach){seat(strip,tiny,k,null);continue}
        const lit=litTile(tile,state.pinned,over)
        const base=tile.v>0?GAIN:tile.v<0?LOSS:paint.ground
        // The merged tile of the smallest trades is paler: it is not one trade.
        const vary=(tile.at<0?1.12:.95+.1*(((Math.sin(k*12.9898+state.selected*3.1)*43758.5453)%1+1)%1))*(lit?1.16:1)
        seat(strip,tiny,k,{x:(tile.x0+Math.min(tile.x1,reach))/2,y:tile.y-ROW*.42,w:Math.max(.006,Math.min(tile.x1,reach)-tile.x0),h:ROW*.84,d:.13,z:FRONT-CUT+.14+(lit?.05:0),r:base.r*vary,g:base.g*vary,b:base.b*vary},.022,false)
      }
    }
    // The trades on the opened wall rise with it and colour with the selection.
    // Down, every slot is empty whatever is selected: nothing to write again.
    const f=state.field,mark=[f,state.open,state.open>.001?state.selected:-1]
    if(!raised||mark.some((v,i)=>v!==raised[i])){
      raised=mark
      for(const name of ['position','color'])trades.getAttribute(name).needsUpdate=true
      for(let k=0;k<CAP;k++){
        const b=state.open>.001?f?.bars[k]:null
        if(!b||!b.h){seat(trades,tiny,k,null);continue}
        const base=b.i===state.selected?(b.row>0?GAIN:LOSS):FAR[b.row>0?'gain':'loss']
        seat(trades,tiny,k,{x:b.x,y:state.size.shelf,w:b.w,h:b.h*state.open,d:b.d,z:b.z+b.d/2,r:base.r,g:base.g,b:base.b},.03,true)
      }
    }
    if(wall){
      wall.visible=state.open>.001
      wall.scale.y=Math.max(.001,state.open)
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
    state.grow=reach(state.grow,1,10)
    // Opening raises the wall out of the floor; closing lowers it away.
    const was=state.open
    state.open=reach(state.open,stage.exploring&&wall?1:0,7)
    if((was>.5)!==(state.open>.5)||(state.open>.5)!==grounded)settle()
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
  // The real screen px per model unit at the front, once the camera is fit:
  // label room past a tray row is held in px. Projection only, no layout read.
  const p0=[0,0],p1=[0,0]
  function scaled(){
    if(stage.exploring)return
    const a=stage.project(0,0,FRONT,p0),b=a&&stage.project(1,0,FRONT,p1)
    if(!b)return
    const px=Math.abs(p1[0]-p0[0])
    if(px>0&&Math.abs(px-state.px)>state.px*.03){state.px=px;if(state.tray){plan();stage.invalidate()}}
  }
  // A ray onto the model's front: a trade tile, a bucket, or nothing.
  function find(ray){
    const d=ray.direction,o=ray.origin
    if(!state.size||Math.abs(d.z)<1e-9)return null
    const at=z=>{const t=(z-o.z)/d.z;return t>0?{x:o.x+d.x*t,y:o.y+d.y*t}:null}
    const front=at(FRONT)
    if(!front||Math.abs(front.x)>side(state.form))return null
    if(state.tray){
      const p=at(FRONT-CUT+.14),k=p?tileAt(state.tray,p.x,p.y):-1
      if(k>=0)return {kind:'t',i:state.tray.tiles[k].at}
    }
    const p=at(FACE)
    if(!p||p.y>state.size.peak||p.y<-(state.size.pit+LIP))return null
    const list=slots(state.n,state.form)
    let i=0
    while(i<list.length-1&&p.x>list[i].x1)i++
    return {kind:'b',i}
  }
  function hover(next){
    const same=next===state.hovered||(next&&state.hovered&&next.kind===state.hovered.kind&&next.i===state.hovered.i)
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
    stage=createStage(host,{
      look,home,
      // Sideways selects bucket by bucket, vertical scrolls, the camera moves only in explore.
      scrub:{...hold(scrubbing(handlers,(p,event)=>hover(p===null?null:find(stage.ray(event))),(p,event,pick)=>{
        const hit=find(stage.ray(event))
        if(hit&&hit.kind==='t'){handlers.tile(hit.i,event.pointerType==='mouse');return}
        handlers.tile(-1,false)
        pick(p)
      },()=>{
        const b=state.bars[state.selected]
        return b?stage.project(b.x,Math.max(0,b.h),FACE,[0,0]):null
      })),axis:()=>{
        const list=slots(state.n||1,state.form)
        return [[list[0].x,0,FACE],[list[list.length-1].x,0,FACE]]
      },relay:targets.names},
      // The 3D button is the bar's last control, under the thumb. Opened, the
      // camera climbs and turns a little to look down the ranked rows, so every
      // trade's top stands clear of the one in front of it.
      explore:{frame:host.parentElement,dock:host.parentElement.querySelector('.dna-bar'),text:'3D',label:OPEN,
        pose:({width})=>width<700?{azimuth:.2,elevation:.42,zoom:.94}:{azimuth:.26,elevation:.4,zoom:.96}},
      drawn(){if(state.data){scaled();layer.place(stage.project,stage.width,stage.height)}},
      lost(){fallback()},
      restored(){if(flat)revive()}
    })
    if(!stage)return false
    stage.own(recess)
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
      // Labels are measured first: a tray row keeps room for its total.
      state.marks=levelMarks(next,state.size,state.form,state.form.narrow||room?.aside)
      writeLevels(targets.levels,state.marks)
      layer.measure()
      plan()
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
      state.grow=stage.still||held?1:0
      plan()
      stage.invalidate()
      stage.synced()
    },
    pick(k){
      if(flat){state.pinned=k;chart.pick(k);return}
      if(k===state.pinned)return
      state.pinned=k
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
      // A tray row keeps room past its end for its total, now measured.
      if(state.tray)plan()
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
      for(const item of [bars,hangs,strip,trades,...body.map(mesh=>mesh.geometry),...(wall?[wall.geometry]:[])])item.dispose()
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

// data: {key, values:(number|null)[], splits:{up,upAt,down,downAt}[], level:{up,down}, worst}
// targets: {values, names, totals, zero, levels, worst, tag, pin, readout, bar, head, crest, ranks}
// handlers: select(i), tile(rank, open), preview(hit), read(), press(event), quiet(on), current(), count(), label()
export function journalScene(host,lite,targets,handlers){
  return lite?flatChart(host,targets,handlers):model(host,targets,handlers)
}
