import { createStage, ease } from './stage-kit.js'
import { paint, daylight, materials, corners, blocks, block, ground } from './clay-world.js'
import { labelLayer } from './reference-labels.js'
import { flatChart, frameOf, roomOf, scrubbing, pct, AIR } from './reference-flat.js'
import { sizes, field, modeOf, frame, calendar, clay, ranked, flatBox, wellsOf } from './reference-parts.js'
import { levels } from '../lib/levels.js'
import { BoxGeometry, Mesh, MeshStandardMaterial, SpotLight, Color, FrontSide, CanvasTexture, SRGBColorSpace } from '../lib/three.js'

// The exposure history in relief on a thin porcelain plate, seen straight
// on through a very long lens, so the face is flat and equal values look
// equal. In the left well one slot per ECB publication day: a window stands
// in the slot of its last day on the zero deck, a gain rises from it, a loss
// hangs below it. In the right well the same windows stand ranked from best
// to worst on the same scale, so the limit sheet cuts the ranked row exactly
// where the losses that count begin. The numbered levels sit on the plate
// between the wells. A portrait phone stacks the ranked well under the dated
// one, on its own shorter scale, so both get the full width. Text states
// every value. This places it.
const look={...daylight,fov:8,shadowDepth:.6,near:20,far:3000,sunFrom:[-.45,.68,.58],haze:[1.6,4],drift:0,orbit:{azimuth:.5,elevation:.16,rest:.8}}
const none={hx:0}
// Half the limit handle's height plus half a level's and a little air, in px:
// a level this near the limit gives way to the handle on a phone.
const KNOB_HALF=30
let rough=null,fine=null,square=null
function model(host,targets,handlers){
  const {porcelain,line}=materials()
  rough||=corners(4)
  fine||=corners(8)
  square||=flatBox()
  const labels=labelLayer(host,targets)
  const capacity=96,band={value:.03},dip={value:-1e3},dipRank={value:-1e3},wet={value:new Color(paint.deep.r/paint.loss.r,paint.deep.g/paint.loss.g,paint.deep.b/paint.loss.b)},edge={value:0}
  const body=clay(new MeshStandardMaterial({vertexColors:true,metalness:0,envMapIntensity:1.1}),dip,wet,edge,band,[.48,.84])
  const chosen=clay(new MeshStandardMaterial({vertexColors:true,metalness:0,envMapIntensity:1}),dip,wet,edge,band,[.3,.46])
  // The ranked well's bars dip at its own limit height: the same as the
  // dated well's side by side, lower down when the wells are stacked.
  const bodyRank=clay(new MeshStandardMaterial({vertexColors:true,metalness:0,envMapIntensity:1.1}),dipRank,wet,edge,band,[.48,.84])
  const chosenRank=clay(new MeshStandardMaterial({vertexColors:true,metalness:0,envMapIntensity:1}),dipRank,wet,edge,band,[.3,.46])
  const glass=materials().sheet.clone()
  // One-sided and only as deep as the bars: seen from a little above, a glass
  // deeper than the bars shows its top as a band that reads as a range.
  glass.color.set('#ee9a7c');glass.opacity=.2;glass.rimStrength=.5;glass.side=FrontSide
  const lit=new MeshStandardMaterial({color:'#e7805c',emissive:'#ff7a4d',emissiveIntensity:.55,roughness:.35})
  // The floor of each well, a shade cooler than the plate, so the wells read
  // as pressed in and the bars as standing out of them.
  const back=new MeshStandardMaterial({color:'#e9ecf2',roughness:.9,metalness:0})
  const tile=porcelain.clone();tile.emissive.set('#efe9e1');tile.emissiveIntensity=.16
  const groove=new MeshStandardMaterial({color:'#cdd3df',roughness:.9,metalness:0})
  const halo=new MeshStandardMaterial({color:'#dde3ef',roughness:.9,metalness:0,emissive:'#d6deef',emissiveIntensity:.3})
  const row=blocks(rough,capacity),hero=blocks(fine,1),twinBar=blocks(fine,1),rank=blocks(square,capacity),bits=blocks(rough,24),inked=blocks(fine,2)
  const rowMesh=new Mesh(row,body),heroMesh=new Mesh(hero,chosen),twinMesh=new Mesh(twinBar,chosenRank),rankMesh=new Mesh(rank,bodyRank),bitMesh=new Mesh(bits,groove),inkMesh=new Mesh(inked,line)
  const unit=new BoxGeometry(1,1,1)
  const pair=material=>[new Mesh(unit,material),new Mesh(unit,material)]
  const decks=pair(porcelain),deckEdges=pair(line),sheets=pair(glass),sheetEdges=pair(lit)
  const rod=new Mesh(unit,line),column=new Mesh(unit,halo),rankColumn=new Mesh(unit,halo)
  const beam=new SpotLight('#fff1dc',0,0,.05,1,0)
  const spot=[0,0]
  let stage=null,d=null,built=[],floors=[],set=null,axes=null,inset=null,pad=0
  let data=null,now=[],line_=[],order=[],rankOf=[],slots=0,selected=-1,hovered=-1,born=0,flat=false,chart=null
  let lo=-.01,hi=.01,level=0,levelGoal=0,grabbed=false,press=1
  const shown=()=>hovered>=0?hovered:selected
  const at=()=>field(d,slots,lo,hi,pad)
  // The two wells as [left, bottom, right, top], each with its own scale.
  const wells=()=>wellsOf(d)

  // The light a pressed-in floor loses under its walls: a soft band under the
  // top wall, less beside the left, a trace at the right and the foot. Sized
  // in screen px for the well it lines, so every well reads equally deep.
  function occlusion([a,y0,b,y1]){
    const w=(b-a)*d.k,h=(y1-y0)*d.k,c=document.createElement('canvas')
    c.width=Math.min(1024,Math.max(16,Math.round(w)));c.height=Math.min(1024,Math.max(16,Math.round(h)))
    const g=c.getContext('2d'),sx=c.width/w,sy=c.height/h
    g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height)
    const band=(x0,y0_,x1,y1_,dark)=>{
      const grad=g.createLinearGradient(x0,y0_,x1,y1_)
      grad.addColorStop(0,'rgba(48,58,82,'+dark+')');grad.addColorStop(1,'rgba(48,58,82,0)')
      g.fillStyle=grad;g.fillRect(0,0,c.width,c.height)
    }
    band(0,0,0,18*sy,.3)
    band(0,0,10*sx,0,.16)
    band(c.width,0,c.width-6*sx,0,.08)
    band(0,c.height,0,c.height-5*sy,.05)
    const map=new CanvasTexture(c)
    map.colorSpace=SRGBColorSpace
    return map
  }
  // Static set: rebuilt only when the plate's proportions change.
  function build(){
    for(const item of built){stage.scene.remove(item);item.geometry.dispose()}
    for(const m of floors){m.map?.dispose();m.dispose()}
    set?.release()
    const f=frame(d)
    floors=wells().map(r=>{const m=back.clone();m.map=occlusion(r);return m})
    const solid=[new Mesh(f.plate,tile),...f.wells.map((g,k)=>new Mesh(g,floors[k]))]
    // The plate casts its shadow on the floor. The well floors take the
    // bars' short contact shadows, which tie each bar to the plate.
    solid[0].castShadow=true;solid[0].receiveShadow=false
    for(const mesh of solid.slice(1)){mesh.receiveShadow=true;mesh.castShadow=false}
    built=solid
    for(const mesh of built)mesh.frustumCulled=false
    stage.add(...built)
    set=ground(stage,{boxes:[f.box],level:d.yb,pool:[0,d.H*.4,d.compact?9:15],depth:.34})
  }
  const home=size=>{
    const next=modeOf(size,{width:innerWidth,height:innerHeight})
    inset=frameOf(host,targets,size,next,stage?.exploring)
    if(!stage?.exploring||!d){
      const fresh=sizes(next,roomOf(size,inset))
      if(!d||fresh.key!==d.key){d=fresh;if(stage)build();if(data)rescale()}
    }
    return {azimuth:0,elevation:d.tilt,box:[[d.x0,d.yb,d.zb],[d.x1,d.yt,d.front]],inset}
  }
  // Numbered levels on the plate between the wells, or stacked in the
  // column right of them, where a level the limit handle covers gives way;
  // month names under the dated well. Anchored at the bars' front, where
  // their tips are read.
  function rescale(){
    if(!axes||!data)return
    const knob=KNOB_HALF/d.k,clear=v=>Math.abs(at().y(v)-at().y(-level))>knob
    axes.set({
      value:d.stack?{min:data.lo,max:data.hi,most:5,side:'right',format:pct,at:v=>[d.w1,at().y(v),d.front],stop:v=>clear(v)?null:[d.x1+1,at().y(v),d.front]}
        :{min:data.lo,max:data.hi,most:d.mode==='wide'?6:5,side:'left',format:pct,at:v=>[d.w2,at().y(v),d.front]},
      along:{side:'below',ticks:calendar(data.dates,d.compact).map(m=>({at:[at().x(m.slot),d.low,d.front],text:m.text}))}
    })
  }
  // Each bar a hair different in tone, so a row reads as made by hand
  // without reading as a second value.
  const tone=t=>.98+.04*((Math.sin(t*12.9898)*43758.5453)%1+1)%1
  function aim(b,i){
    const value=data.values[i],base=value>=0?paint.gain:paint.loss,vary=tone(i+data.steps)
    b.goal=value
    b.tr=base.r*vary;b.tg=base.g*vary;b.tb=base.b*vary
  }
  const lift=(i,y)=>.88+.12*Math.min(1,Math.abs(y)/.3)
  function draw(){
    pad=AIR*stage.pixels(0,d.H/2,d.front)
    const f=at(),steps=data.steps,shownAt=shown(),y0=f.y0,front=d.barZ,deep=d.depth/2
    // On a phone the dated bars all but touch, so the row reads as one
    // relief rather than a comb of hairlines; wider screens keep gaps.
    const half=stage.atLeast(f.u*(d.compact?.42:.34),0,y0,front,1.5)
    // A bar drawn forward of the row is raised by what the camera's height
    // would lower it, so its tip still reads at its value.
    const rise=z=>(z-front)*Math.tan(d.tilt)
    const ry0=f.ry0
    const bar=(g,tpl,slot,x,b,hx,z,fillet,zero=y0,K=f.K)=>{
      const tall=Math.max(Math.abs(b.v)*K,.012)*b.grow,up=b.v>=0
      block(g,tpl,slot,{x,y:(up?zero+d.deck/2+tall/2:zero-d.deck/2-tall/2)+rise(z),z,hx,hy:tall/2,hz:deep,r:b.r,g:b.g,b:b.b},fillet,(k,y)=>lift(k,y-zero))
    }
    // The ink edge: a dark block a pixel larger, just behind the shown bar.
    const inkFor=(slot,x,b,hx,z,px,zero=y0,K=f.K)=>{
      const tall=Math.max(Math.abs(b.v)*K,.012)*b.grow+px*1.5,up=b.v>=0
      block(inked,fine,slot,{x,y:(up?zero+d.deck/2+tall/2:zero-d.deck/2-tall/2)+rise(z),z:z-px*.6,hx:hx+px*1.1,hy:tall/2,hz:deep*.96,r:1,g:1,b:1},Math.min(d.line*.9,hx*.24))
    }
    for(let i=0;i<capacity;i++){
      const b=now[i]
      if(!b||i===shownAt||b.grow<.01){block(row,rough,i,none,0);continue}
      bar(row,rough,i,f.x(i+steps),b,half,front,Math.min(d.line*.9,half*.24))
    }
    // The ranked well: the same windows from best to worst, touching, with
    // flat sides, so the row reads as one profile that the limit cuts.
    const m=line_.length,ph=f.pitch(m)/2,picked=shownAt>=0?rankOf[shownAt]:-1
    for(let k=0;k<capacity;k++){
      const b=line_[k]
      if(!b||k===picked||b.grow<.01){block(rank,square,k,none,0);continue}
      bar(rank,square,k,f.rank(k,m),b,ph,front,0,ry0,f.rK)
    }
    const s=now[shownAt]
    if(s){
      const x=f.x(shownAt+steps),tall=Math.abs(s.v)*f.K,up=s.v>=0
      // The shown window steps out of the row toward the light, at least
      // 7 px wide, in an ink edge, so it reads on a phone's thin bars.
      const z=front+d.lift*press,hx=Math.max(half,stage.atLeast(half,x,y0,z,3.5)),px=stage.pixels(x,y0,z)
      bar(hero,fine,0,x,s,hx,z,Math.min(d.line*.9,hx*.24))
      inkFor(0,x,s,hx,z,px)
      const r=line_[picked]
      if(r){
        const rx=Math.max(ph,stage.atLeast(ph,0,ry0,z,2.5))
        bar(twinBar,fine,0,f.rank(picked,m),r,rx,z,Math.min(d.line*.9,rx*.24),ry0,f.rK)
        inkFor(1,f.rank(picked,m),r,rx,z,px,ry0,f.rK)
      }else{block(twinBar,fine,0,none,0);block(inked,fine,1,none,0)}
      // A lit column on the well floor behind the shown window and behind
      // its rank, so the selection reads at a glance on a field of thin bars.
      const lane=(mesh,cx,w,[,a,,b])=>{mesh.visible=true;mesh.position.set(cx,(a+b)/2,d.zp+.002);mesh.scale.set(w,b-a,.004)}
      lane(column,x,Math.max(f.u,stage.atLeast(f.u/2,x,y0,d.zp,6)*2),wells()[0])
      if(r)lane(rankColumn,f.rank(picked,m),Math.max(f.pitch(m),stage.atLeast(ph,0,ry0,d.zp,4)*2),wells()[1]);else rankColumn.visible=false
      beam.position.set(x-3,y0+d.H*.9,d.zf+40)
      beam.target.position.set(x,up?y0+tall*.5:y0-tall*.5,front)
      beam.intensity=.3*press
      // The cursor: a wire from the top of the well down to the bar, never
      // over it. The dates above it are on the plate.
      const end=up?y0+d.deck/2+tall:y0+d.deck/2
      rod.visible=end<d.top-.02
      rod.position.set(x,(d.top+end)/2,d.rodZ)
      rod.scale.set(stage.atLeast(d.rod,x,y0,d.rodZ,1)*2,Math.max(.01,d.top-end),d.rod*2)
    }else{block(hero,fine,0,none,0);block(twinBar,fine,0,none,0);for(const k of [0,1])block(inked,fine,k,none,0);beam.intensity=0;rod.visible=false;column.visible=rankColumn.visible=false}
    for(const g of [row,hero,twinBar,rank,inked]){g.getAttribute('position').needsUpdate=true;g.getAttribute('color').needsUpdate=true}
    // The zero deck and its inked front edge across each well, the limit
    // sheet below it. Deck and glass are only as deep as the bars, so their
    // tops stay thin ledges.
    const backZ=d.zp+.006,thick=d.front+.01-backZ,mid=backZ+thick/2,y=y0-level*f.K,yr=ry0-level*f.rK
    wells().forEach(([a,,b],k)=>{
      const cx=(a+b)/2,w=b-a-.01,zero=k?ry0:y0,cut=k?yr:y
      decks[k].position.set(cx,zero,mid);decks[k].scale.set(w,d.deck,thick)
      deckEdges[k].position.set(cx,zero,d.front+.006);deckEdges[k].scale.set(w,d.deck*.42,.012)
      sheets[k].position.set(cx,cut,mid);sheets[k].scale.set(w,d.sheet,thick)
      sheetEdges[k].position.set(cx,cut+d.sheet*.36,d.front+.006);sheetEdges[k].scale.set(w,d.sheet*.3,.02)
    })
    dip.value=y
    dipRank.value=yr
    band.value=d.sheet*.55
    edge.value=1
    // Gridlines grooved into each well floor at every numbered level, set
    // lower by what the camera's height lifts a groove behind the bar fronts,
    // so a level reads at the tips it names.
    let slot=0
    const drop=(d.front-d.wireZ)*Math.tan(d.tilt)
    for(const v of levels(data.lo,data.hi,d.mode==='wide'?6:5))if(v&&slot<22)for(const [k,[a,,b]] of wells().entries())block(bits,rough,slot++,{x:(a+b)/2,y:(k?f.ry(v):f.y(v))-drop,z:d.wireZ,hx:(b-a)/2-.01,hy:d.grid,hz:d.grid,r:1,g:1,b:1},d.grid*.9)
    while(slot<24)block(bits,rough,slot++,none,0)
    bits.getAttribute('position').needsUpdate=true
  }
  function step(dt,time){
    let moving=false
    const snap=stage.still
    const reach=(value,target,speed,small=1e-4)=>{
      const next=snap?target:ease(value,target,dt,speed,small)
      if(next!==target)moving=true
      return next
    }
    // Arrival: the dated bars rise left to right, the ranked row after them;
    // everything stands by about 1.2 s.
    const n=now.length
    for(let i=0;i<n;i++){
      const b=now[i]
      if(!snap&&time<born+i/n*480){moving=true;continue}
      b.grow=reach(b.grow,1,10,1e-3);b.v=reach(b.v,b.goal,9,1e-6)
      b.r=reach(b.r,b.tr,12,1e-3);b.g=reach(b.g,b.tg,12,1e-3);b.b=reach(b.b,b.tb,12,1e-3)
    }
    for(const b of line_){
      if(!snap&&time<born+380){moving=true;continue}
      b.grow=reach(b.grow,1,10,1e-3);b.v=reach(b.v,b.goal,9,1e-6)
      const base=b.v>=0?paint.gain:paint.loss
      b.r=base.r;b.g=base.g;b.b=base.b
    }
    lo=reach(lo,data.lo,8,1e-6);hi=reach(hi,data.hi,8,1e-6)
    level=grabbed?levelGoal:reach(level,levelGoal,10,1e-6)
    press=reach(press,1,12,1e-3)
    draw()
    return moving
  }
  // True when a ray meets the face of the dated well, so a hover names a
  // window only over the bars themselves.
  function over(ray){
    const o=ray.origin,v=ray.direction
    if(!data||Math.abs(v.z)<1e-9)return false
    const t=(d.barZ-o.z)/v.z,x=o.x+v.x*t,y=o.y+v.y*t
    return y>=d.low&&y<=d.top&&x>=d.in0&&x<=d.w1
  }
  function hover(i){
    const next=i??-1
    host.style.cursor=next<0?'':'pointer'
    if(next===hovered)return
    hovered=next
    handlers.preview(next<0?null:next)
    stage?.invalidate(false)
  }
  // Where things are on screen, for the chips. Projections only, no layout.
  function where(){
    const f=at(),steps=data.steps,shownAt=shown()
    const to=(x,y,z)=>{const p=stage.project(x,y,z,spot);return p?[p[0],p[1]]:null}
    const bar=i=>{
      const b=now[i]
      if(!b)return null
      const x=f.x(i+steps),lift=i===shownAt?d.lift*press:0,z=d.barZ+lift,tall=Math.abs(b.v)*f.K*b.grow
      const tip=to(x,(b.v>=0?f.y0+d.deck/2+tall:f.y0-d.deck/2-tall)+lift*Math.tan(d.tilt),z+d.depth/2),root=to(x,f.y0,d.front)
      return tip&&root?{x:tip[0],tip:tip[1],root:root[1],gain:b.v>=0}:null
    }
    const px=(x,y)=>to(x,y,d.front)||[0,0]
    const tl=px(d.in0,d.top),wr=px(d.w1,d.low),rl=px(d.w2,d.rtop),br=px(d.in1,d.rlow),pt=to(d.x1,d.yt,d.zf)||[0,0],pb=to(d.x0,d.yb,d.zf)||[0,0]
    const high=px(0,f.y(data.top)+d.deck/2),low=px(0,f.y(data.bottom)-d.deck/2),limit=to(d.in1,f.y0-level*f.K,d.front)
    const picked=shownAt>=0?rankOf[shownAt]:-1,twin=picked>=0?px(f.rank(picked,line_.length),0)[0]:null
    return {width:stage.width,height:stage.height,compact:d.compact,stack:d.stack,bar,shown:shownAt,selected,twin,indices:data.indices,limit:limit?limit[1]:null,
      timeline:{left:tl[0],right:wr[0]},ranked:{left:rl[0],right:br[0]},rank:{top:rl[1],bottom:br[1]},top:tl[1],bottom:wr[1],plate:{top:pt[1],bottom:pb[1],right:pt[0]},
      levels:levels(data.lo,data.hi,d.mode==='wide'?6:5).map(v=>px(0,f.y(v))[1]),
      lanes:{top:high[1],bottom:low[1]}}
  }
  function start(){
    stage=createStage(host,{
      look,home,
      // Sideways selects, vertical scrolls, the camera moves only in explore.
      // The axis runs along the face over the slots of the windows.
      scrub:{...scrubbing(handlers,()=>now.length,(i,event)=>hover(i!==null&&over(stage.ray(event))?i:null),()=>{
        const bar=shown()>=0?where().bar(shown()):null
        return bar?[bar.x,Math.min(bar.tip,bar.root)]:null
      }),axis:()=>{
        const f=at()
        return [[f.x(data.steps),f.y0,d.barZ],[f.x(slots-1),f.y0,d.barZ]]
      },relay:targets.marks},
      explore:{before:targets.after},
      drawn(){if(data&&now.length)labels.place(where())},
      lost(){fallback()},
      restored(){if(flat)revive()}
    })
    if(!stage)return false
    axes=stage.axes()
    build()
    // Every bar casts its short shadow on the well floor behind it; the
    // deck casts its ledge line. The glass takes no shadow.
    for(const mesh of [rowMesh,heroMesh,twinMesh,rankMesh]){mesh.receiveShadow=true;mesh.castShadow=true}
    for(const mesh of decks)mesh.castShadow=true
    const parts=[rowMesh,heroMesh,twinMesh,inkMesh,rankMesh,bitMesh,...decks,...deckEdges,rod,...sheets,...sheetEdges,column,rankColumn]
    for(const mesh of parts)mesh.frustumCulled=false
    for(const mesh of sheets)mesh.renderOrder=3
    stage.add(...parts,beam,beam.target)
    host.classList.add('fx-live')
    return true
  }
  function fallback(){
    flat=true
    axes=null
    host.classList.remove('fx-live')
    chart=flatChart(host,targets,handlers)
    if(data){chart.set(data);chart.point(selected)}
  }
  function scrap(){
    stage?.dispose()
    stage=null
    axes=null
    set?.release()
    set=null
    for(const item of built)item.geometry.dispose()
    for(const m of floors){m.map?.dispose();m.dispose()}
    built=[];floors=[]
  }
  // The context came back. The slider stays focused across the swap.
  function revive(){
    const had=host.ownerDocument.activeElement===host
    chart?.destroy()
    chart=null
    scrap()
    flat=false
    d=null
    if(!start())fallback()
    else if(data){const keep=data,was=selected;data=null;now=[];line_=[];selected=-1;api.set(keep);api.point(was)}
    if(had&&host.hasAttribute('tabindex'))host.focus({preventScroll:true})
  }
  const api={
    set(next){
      if(flat){data=next;chart.set(next);return}
      const first=!data,old=now,oldLine=line_,was=first?next.steps:data.steps
      data=next
      slots=next.dates.length
      // A bar keeps its slot (its end date) across a change of period, so it
      // grows or shrinks to the new value instead of jumping.
      now=next.values.map((value,i)=>{
        const b=old[i+next.steps-was]
        return b?{...b}:{v:0,grow:first?0:1,r:0,g:0,b:0,raw:true}
      })
      for(const [i,b] of now.entries()){
        aim(b,i)
        if(b.raw){b.r=b.tr;b.g=b.tg;b.b=b.tb;b.raw=false}
      }
      // The ranked row keeps its shape: rank k starts from the old row's
      // value at the same fraction and eases to its new value.
      ;({order,rank:rankOf}=ranked(next.values))
      const m=order.length
      line_=order.map((i,k)=>{
        const o=oldLine[Math.round(k/Math.max(1,m-1)*Math.max(0,oldLine.length-1))]
        return {v:o?o.v:0,grow:first||!o?0:1,goal:next.values[i],r:0,g:0,b:0}
      })
      if(hovered>=now.length)hovered=-1
      levelGoal=next.limit
      if(first){
        born=performance.now()
        lo=next.lo;hi=next.hi
        level=levelGoal
        stage.animate(step)
      }
      rescale()
      stage.invalidate()
    },
    point(i){
      if(flat){selected=i;chart.point(i);return}
      if(i===selected)return
      selected=i
      press=stage.still?1:0
      stage.invalidate(false)
      stage.synced()
    },
    limit(value){
      if(flat){chart.limit(value);return}
      data.limit=value
      levelGoal=value
      stage.invalidate()
    },
    // A new range (a limit set past the drawn one, by keys or the sheet).
    range(lo_,hi_){
      if(flat){chart.range(lo_,hi_);return}
      data.lo=lo_;data.hi=hi_
      rescale()
      stage.invalidate()
    },
    grip(on){
      if(flat){chart.grip(on);return}
      grabbed=on
      stage.invalidate()
    },
    // The loss, in percent, at a pointer height on the limit; and the
    // deepest loss the drawn field can show.
    reach(clientY){
      if(flat)return chart.reach(clientY)
      const f=at(),zero=stage.project(d.in1,f.y0,d.front,spot)?.[1]??0,one=stage.project(d.in1,f.y0-.01*f.K,d.front,spot)?.[1]??1
      return (clientY-host.getBoundingClientRect().top-zero)/(one-zero)
    },
    floor(){
      if(flat)return chart.floor()
      const f=at()
      return f.y0/f.K*100
    },
    clear(){if(flat)chart.clear();else hover(null)},
    destroy(){
      chart?.destroy()
      scrap()
      for(const item of [row,hero,twinBar,inked,rank,bits,unit,body,chosen,bodyRank,chosenRank,glass,lit,back,tile,groove,halo])item.dispose()
      beam.dispose()
      host.classList.remove('fx-live')
      host.style.cursor=''
    }
  }
  flat=!start()
  if(flat)fallback()
  return api
}

// data: {values, steps, dates, rates, low, high, lo, hi, top, bottom, limit, indices:[worst,best,latest]}
export function referenceScene(host,lite,targets,handlers){
  if(!lite)return model(host,targets,handlers)
  return flatChart(host,targets,handlers)
}
