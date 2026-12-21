import { createStage, ease } from './stage-kit.js'
import { paint, phone, daylight, materials, corners, blocks, block, ground } from './clay-world.js'
import { BufferGeometry, BufferAttribute, ExtrudeGeometry, Shape, Mesh, MeshStandardMaterial, MeshPhysicalMaterial, SphereGeometry, TorusGeometry, Color, DoubleSide } from '../lib/three.js'
import { levels } from '../lib/levels.js'
import { flatVault, scrubbing, tagItems, bandRuns, edgeRuns, anchored } from './risk-flat.js'
import { tagLayer, footprint } from './risk-labels.js'
import { inlay, firing } from './risk-inlay.js'

// The account as one porcelain tablet, seen front on so both axes stay true.
// Two lines run over one left-to-right time axis printed on its face: the
// balance as a navy cord and equity as a thin red cord under it. Between them
// the open loss, balance minus equity, is a glazed inlay (app/risk-inlay.js):
// fired from the lip under the balance to the deepest red at the widest gap,
// and crowned in proportion to the gap, so the worst moment is the darkest
// and the tallest place on the set. Turned in 3D, the height reads the gap.
// The chosen decline's climb back is a jade cord on equity over a pale span of
// its days, a deposit's step is drawn in cash grey (money moved in, not
// earned), the cash flow and the latest snapshot are beads on the balance, and
// one cursor marks the snapshot the headline reads. Text states every value.
// The tablet is as tall as the room allows for its width (aspect is the free
// height over the free width), within limits that keep the levels readable.
export function sizes(compact,aspect=compact?1.3:.4){
  // front is the tablet's face, wall the plane the inlay lies on, rise how far the widest gap's crown stands off it,
  // pin the plane of the cursor and its bead.
  // lid: the tablet's margin over the plot, tall enough that the cursor's date sits on the tablet, not over its edge.
  const d=compact
    ?{compact,L:5.9,post:1.3,end:.46,foot:.62,roof:.16,lid:.62,front:.02,back:-.15,wall:.032,lift:.014,rise:.18,pin:.1,cord:.03}
    :{compact,L:11.8,post:1.0,end:.22,foot:.42,roof:.18,lid:.5,front:.02,back:-.15,wall:.032,lift:.014,rise:.16,pin:.09,cord:.02}
  const room=(d.L+d.post+d.end)*aspect-d.foot-d.roof-d.lid-.1
  d.deep=Math.round(Math.max(compact?3:2.4,Math.min(compact?8.2:5.4,room))*20)/20
  return d
}
// A long lens: at this field of view the tablet is nearly orthographic, so
// dates sit on one baseline and levels stay level.
// The key comes from the front left, frontal enough that the face is lit full
// and the tablet's shadow falls behind it, not out of the frame.
const look={...daylight,fov:9,drift:0,sunFrom:[-.5,.52,.7],sun:'#fffaf5',bounce:'#eef0f5',orbit:{azimuth:.3,elevation:.12,rest:.8}}
const none={hx:0}
let fine=null,rough=null

// The open loss as the inlay between the balance edge (top) and the equity
// edge (bottom), one per run of a sign, crowned by its gap. It grows from the balance in place.
function band(runs,d,widest,colour){
  const r=inlay(runs,widest,{wall:d.wall,lift:d.lift,rise:d.rise})
  const n=r.position.length/3,col=new Float32Array(n*3)
  const c=new Color()
  for(let v=0;v<n;v++){
    const [t,s,sign]=r.tone.slice(v*4,v*4+3)
    colour(firing(t,s),sign,c)
    col[v*3]=c.r;col[v*3+1]=c.g;col[v*3+2]=c.b
  }
  const g=new BufferGeometry()
  g.setAttribute('position',new BufferAttribute(r.position.slice(),3))
  g.setAttribute('normal',new BufferAttribute(r.normal,3))
  g.setAttribute('color',new BufferAttribute(col,3))
  g.setIndex(r.index)
  g.userData={full:r.position,rest:r.rest}
  return g
}

// A cord: a rounded bar of one width following a line, standing off the face by z1.
function cord(runs,w,colour,z1,z0){
  const pos=[],nrm=[],col=[],idx=[]
  const push=(x,y,z,nx,ny,nz)=>{pos.push(x,y,z);nrm.push(nx,ny,nz);col.push(colour.r,colour.g,colour.b);return pos.length/3-1}
  for(const run of runs){
    const m=run.length,rows=[]
    // The upward normal of each segment.
    const seg=k=>{const a=run[k],b=run[k+1],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1;return [-(b[1]-a[1])/l,(b[0]-a[0])/l]}
    for(let k=0;k<m;k++){
      const n1=k>0?seg(k-1):seg(k),n2=k<m-1?seg(k):seg(k-1)
      let nx=n1[0]+n2[0],ny=n1[1]+n2[1]
      const l=Math.hypot(nx,ny)||1
      nx/=l;ny/=l
      // A mitred offset, limited so a step (a deposit) keeps its width.
      const s=w/Math.max(.4,nx*n1[0]+ny*n1[1]),ox=nx*s,oy=ny*s
      const [x,y]=run[k]
      rows.push([
        push(x+ox,y+oy,z0,nx,ny,0),push(x+ox,y+oy,z1,nx*.7,ny*.7,.7),
        push(x+ox,y+oy,z1,0,0,1),push(x-ox,y-oy,z1,0,0,1),
        push(x-ox,y-oy,z1,-nx*.7,-ny*.7,.7),push(x-ox,y-oy,z0,-nx,-ny,0)
      ])
    }
    for(let k=0;k+1<m;k++)for(const j of [0,2,4]){
      const a=rows[k][j],b=rows[k+1][j],c=rows[k][j+1],e=rows[k+1][j+1]
      idx.push(a,c,b,b,c,e)
    }
  }
  const g=new BufferGeometry()
  g.setAttribute('position',new BufferAttribute(new Float32Array(pos),3))
  g.setAttribute('normal',new BufferAttribute(new Float32Array(nrm),3))
  g.setAttribute('color',new BufferAttribute(new Float32Array(col),3))
  g.setIndex(idx)
  return g
}

// Splits a line's runs where a cash flow lands, so the step it makes is drawn as cash, not as gain.
function cashSplit(runs,flow){
  if(flow==null)return {kept:runs,steps:[]}
  const kept=[],steps=[]
  for(const run of runs){
    const k=run.findIndex(p=>p[2]===flow)
    if(k<1){kept.push(run);continue}
    steps.push([run[k-1],run[k]])
    if(k>1)kept.push(run.slice(0,k))
    if(k<run.length-1)kept.push(run.slice(k))
  }
  return {kept,steps}
}

// The set: one porcelain tablet standing on the floor. The plot is printed on
// its flat face, the levels on its left margin and the dates on its foot. A
// rounded front edge takes the key light, so the tablet reads as an object
// without a frame around the data.
function plinth(d){
  const x0=-d.L/2-d.post,x1=d.L/2+d.end,floor=-d.roof-d.deep-d.foot
  const outline=new Shape(),r=d.compact?.16:.2,a=x0,b=floor,c=x1,e=d.lid
  outline.moveTo(a+r,b)
  outline.lineTo(c-r,b);outline.absarc(c-r,b+r,r,-Math.PI/2,0,false)
  outline.lineTo(c,e-r);outline.absarc(c-r,e-r,r,0,Math.PI/2,false)
  outline.lineTo(a+r,e);outline.absarc(a+r,e-r,r,Math.PI/2,Math.PI,false)
  outline.lineTo(a,b+r);outline.absarc(a+r,b+r,r,Math.PI,Math.PI*1.5,false)
  const bevel=.05
  const slab=new ExtrudeGeometry(outline,{depth:d.front-d.back-bevel*2,bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelOffset:-bevel,bevelSegments:6,curveSegments:10})
  slab.translate(0,0,d.back+bevel)
  return {slab,box:[x0,floor,d.back,x1,d.lid,d.front]}
}

function model(host,targets,handlers){
  const {matte,glaze,line}=materials()
  fine||=corners(6)
  rough||=corners(3)
  const tags=tagLayer(targets.ties)
  // The tablet: a whiter porcelain than the shared set, so the face stands clear of the room.
  const face=new MeshPhysicalMaterial({color:'#fdfdfe',emissive:'#f2f5fb',emissiveIntensity:.3,roughness:.5,metalness:0,sheen:.6,sheenRoughness:.45,sheenColor:new Color('#ffffff'),clearcoat:.25,clearcoatRoughness:.35})
  // The open loss is glazed: a soft sheen from the key, unlike the matte face, with no highlight that could read as a value.
  const mass=new MeshPhysicalMaterial({vertexColors:true,roughness:.5,metalness:0,clearcoat:.3,clearcoatRoughness:.5,side:DoubleSide})
  const rope=new MeshStandardMaterial({vertexColors:true,roughness:.42,metalness:0,side:DoubleSide})
  const etch=new MeshStandardMaterial({vertexColors:true,roughness:.9,metalness:0})
  const bits=blocks(rough,96),rods=blocks(fine,1),grid=blocks(rough,12)
  // The cursor rod is drawn over the inlay's crown, on the plane it shares with its bead.
  const pole=new MeshStandardMaterial({vertexColors:true,roughness:.62,metalness:0,depthTest:false})
  const bitMesh=new Mesh(bits,matte),rodMesh=new Mesh(rods,pole),gridMesh=new Mesh(grid,etch)
  const bead=new SphereGeometry(.068,20,14),ring=new TorusGeometry(.085,.03,10,28)
  const rider=new Mesh(bead,glaze),beads=[0,1,2,3].map(()=>new Mesh(bead,line)),halo=new Mesh(ring,glaze)
  const spot=[0,0]
  let stage=null,d=sizes(false),set=null,built=[],hung=[],inlaid=null,chart=null,flat=null,parked=[],later=0
  let data=null,selected=-1,hovered=-1,grow=1,growGoal=1,shown=-1,slide=0,slideGoal=0,room=null,scale=1,live=false
  let seen='',print=[],plot=null
  const top=()=>-d.roof,bottom=()=>-d.roof-d.deep
  // The data keeps a hair of face at either end, so no line runs into the margin.
  const xAt=i=>-d.L/2+.1+(data.n>1?i/(data.n-1):.5)*(d.L-.2)
  const yOf=v=>bottom()+(v-data.floor)*scale
  const yAt=(list,i)=>yOf(Number.isFinite(list[i])?list[i]:data.floor)
  // The cords lie just on the inlay; every bead sits on the same plane as the cursor, so it marks the same date from any angle.
  const surface=()=>d.wall+d.lift
  // The static set for this layout: rebuilt only when phone and desktop swap.
  function build(){
    for(const item of built){stage.scene.remove(item);item.geometry.dispose()}
    // The shell can settle just after the first fit, while the stage is still
    // compiling the first set's shaders: take the old ground off the scene now
    // and free it once that compile is over, never in the middle of it.
    if(set){
      const old=set
      stage.scene.remove(old.floor,old.shadow)
      clearTimeout(later)
      parked.push(old)
      later=setTimeout(unpark,2400)
    }
    const p=plinth(d)
    built=[new Mesh(p.slab,face)]
    for(const mesh of built){mesh.castShadow=mesh.receiveShadow=true;mesh.frustumCulled=false}
    stage.add(...built)
    set=ground(stage,{boxes:[p.box],depth:.3})
  }
  function refresh(){
    scale=d.deep/Math.max(1e-12,data.top-data.floor)
    seen=''
    hang()
    marks()
  }
  // Colour by firing: a sliver is a pale wash, the widest gap the headline's red.
  const wash=new Color('#f7e3da'),coral=new Color('#de8467'),red=new Color('#ad3a24'),mint=new Color('#e3f2ec')
  const colour=(t,sign,out=new Color())=>{
    if(sign>0)return out.copy(paint.gain).lerp(mint,Math.max(0,.6-t))
    const k=Math.max(0,Math.min(1,t))
    return k<.35?out.copy(wash).lerp(coral,(k/.35)**1.3):out.copy(coral).lerp(red,((k-.35)/.65)**.85)
  }
  const ink={balance:paint.cord,equity:new Color('#b23f28'),climb:new Color('#23805f'),open:new Color('#8f9ab0'),cash:new Color('#9aa4b8')}
  function hang(){
    for(const old of hung){stage.scene.remove(old);old.geometry.dispose()}
    hung=[];inlaid=null
    if(!data)return
    const runs=bandRuns(data.hi,data.lo,xAt,v=>yOf(v))
    let widest=1e-9
    for(const run of runs)for(const p of run)widest=Math.max(widest,Math.abs(p[2]-p[1]))
    const e=data.episode,w=d.wall,on=surface()+.01
    inlaid=new Mesh(band(runs,d,widest,colour),mass)
    // The deposit's step leaves both lines and is drawn once, in cash grey, so the jump never reads as a gain.
    const balance=cashSplit(edgeRuns(data.hi,xAt,v=>yOf(v)),data.cash),equity=cashSplit(edgeRuns(data.lo,xAt,v=>yOf(v)),data.cash)
    const parts=[inlaid,
      new Mesh(cord(balance.kept,d.cord,ink.balance,on+.006,w),rope),
      // Equity is its own thin line everywhere, so the gap always has two edges.
      new Mesh(cord(equity.kept,d.cord*.62,ink.equity,on,w),rope)]
    if(balance.steps.length)parts.push(new Mesh(cord(balance.steps,d.cord*.6,ink.cash,on,w),rope))
    // The climb back, low to recovery, as a jade cord over the equity line (grey while not recovered).
    if(e){
      const stop=e.recovered??e.end,path=data.lo.map((v,i)=>i>=e.trough&&i<=stop?v:NaN)
      parts.push(new Mesh(cord(edgeRuns(path,xAt,v=>yOf(v)),d.cord*.9,e.recovered==null?ink.open:ink.climb,on+.008,w),rope))
    }
    // Nothing on the face casts a shadow: a dark copy of a line or of the band would read as a second series.
    for(const mesh of parts){mesh.castShadow=false;mesh.receiveShadow=true;mesh.frustumCulled=false}
    hung=parts
    shown=-1
    stage.add(...parts)
    grown()
  }
  // The band grows down from the balance in place: no new geometry per frame.
  function grown(){
    if(!inlaid||shown===grow)return
    shown=grow
    for(const mesh of hung)if(mesh!==inlaid)mesh.visible=grow>.98||mesh===hung[1]
    const g=inlaid.geometry,p=g.getAttribute('position').array,{full,rest}=g.userData
    for(let k=0;k<rest.length;k++)p[k]=rest[k]+(full[k]-rest[k])*grow
    g.getAttribute('position').needsUpdate=true
  }
  // Static marks: grid lines on the face, level notches in the margin, day
  // notches under the plot and the pale span of the chosen decline's climb.
  function marks(){
    let slot=0
    const put=(x,y,z,hx,hy,hz,c,f=.01)=>block(bits,rough,slot++,{x,y,z,hx,hy,hz,r:c.r,g:c.g,b:c.b},f)
    const tick=new Color('#7d889f'),rule=new Color('#dde2ea'),half=d.L/2,most=6
    const ref=anchored(data.floor,data.top,most,data.anchor)
    let g=0
    for(const v of levels(data.floor-ref,data.top-ref,most)){
      const y=yOf(v+ref)
      if(y<bottom()+.02||y>top()-.02)continue
      if(g<12)block(grid,rough,g++,{x:0,y,z:d.front+.005,hx:half,hy:stage.atLeast(.005,0,y,d.front,1),hz:.003,r:rule.r,g:rule.g,b:rule.b},.002)
    }
    while(g<12)block(grid,rough,g++,none,0)
    for(const t of data.ticks.slice(0,60)){
      const tall=t.major?.09:.05
      put(xAt(t.i),bottom()-.03-tall/2,d.front+.004,stage.atLeast(.008,xAt(t.i),bottom(),d.front,1.5),tall/2,.003,tick,.004)
    }
    // The climb's days, low to recovery, as a pale column the height of the plot.
    const e=data.episode
    if(e){
      const a=xAt(e.trough),b=xAt(e.recovered??e.end),tint=new Color(e.recovered==null?'#e9ecf2':'#e2f1ea')
      put((a+b)/2,(top()+bottom())/2,d.front+.002,Math.max(.01,(b-a)/2),d.deep/2,.002,tint,.002)
    }
    while(slot<96)block(bits,rough,slot++,none,0)
    for(const geometry of [bits,grid]){geometry.getAttribute('position').needsUpdate=true;geometry.getAttribute('color').needsUpdate=true;geometry.computeBoundingSphere()}
    const at=(mesh,i,y)=>{mesh.visible=i!=null;if(i!=null)mesh.position.set(xAt(i),y,d.pin)}
    at(beads[0],data.worst,data.worst!=null?yAt(data.lo,data.worst):0)
    at(beads[1],e?.recovered??null,e?.recovered!=null?yAt(data.lo,e.recovered):0)
    at(beads[2],data.flow,data.flow!=null?yAt(data.hi,data.flow):0)
    // Now: the latest snapshot closes the balance cord.
    at(beads[3],data.n>1?data.n-1:null,data.n>1?yAt(data.hi,data.n-1):0)
    axes?.set({
      value:{min:data.floor-ref,max:data.top-ref,most,format:v=>data.format(v+ref),side:'left',
        at:v=>[-half-.12,yOf(v+ref),d.front],stop:v=>[-half-.02,yOf(v+ref),d.front]},
      along:{side:'below',ticks:(d.compact?data.labels.narrow:data.labels.wide).map(t=>({at:[xAt(t.i),bottom()-.1,d.front],text:t.text}))}
    })
  }
  // Where a fractional snapshot index lies on a list, for the cursor bead while it glides.
  const yFrac=(list,f)=>{
    const a=Math.max(0,Math.min(data.n-1,Math.floor(f))),b=Math.min(data.n-1,a+1),u=f-a
    const ya=yAt(list,a),yb=yAt(list,b)
    return ya+(yb-ya)*u
  }
  // One cursor: the hovered snapshot while a pointer rests on the model, else
  // the selected one, with a glazed bead on equity where it reads. Rod, bead
  // and the date's anchor share one plane just over the face, so they stay in
  // register from any angle.
  function cursors(){
    const z=d.pin,w=stage.atLeast(.007,slide,(top()+bottom())/2,z,2)
    const shownAt=hovered>=0?hovered:selected
    if(shownAt>=0){
      const c=paint.cord,lo=bottom(),hi=.05
      block(rods,fine,0,{x:slide,y:(lo+hi)/2,z:z-.03,hx:w,hy:(hi-lo)/2,hz:.008,r:c.r,g:c.g,b:c.b},w*.9)
    }else block(rods,fine,0,none,0)
    rods.getAttribute('position').needsUpdate=true
    rods.getAttribute('color').needsUpdate=true
    rider.visible=halo.visible=shownAt>=0
    if(shownAt>=0){
      const f=data.n>1?(slide-xAt(0))/Math.max(1e-9,xAt(data.n-1)-xAt(0))*(data.n-1):0
      const k=Math.round(f),h=data.hi[k],l=data.lo[k]
      const y=Number.isFinite(h)&&Number.isFinite(l)?yFrac(data.hi,f)+(yFrac(data.lo,f)-yFrac(data.hi,f))*grow:bottom()
      rider.position.set(slide,y,z)
      halo.position.set(slide,y,z)
    }
  }
  function step(dt){
    let moving=false
    const snap=stage.still
    const reach=(value,target,speed,eps)=>{
      const next=snap?target:ease(value,target,dt,speed,eps)
      if(next!==target)moving=true
      return next
    }
    grow=reach(grow,growGoal,9,1e-3)
    slideGoal=data&&(hovered>=0||selected>=0)?xAt(hovered>=0?hovered:selected):slideGoal
    slide=live?slideGoal:reach(slide,slideGoal,hovered>=0?40:24,.0005)
    grown()
    cursors()
    return moving
  }
  // True when a ray meets the front of the set, so a hover names a snapshot only over the model.
  function over(ray){
    const o=ray.origin,v=ray.direction
    if(!data||Math.abs(v.z)<1e-9)return false
    const t=(d.front-o.z)/v.z,x=o.x+v.x*t,y=o.y+v.y*t
    return y>=bottom()-d.foot&&y<=.2&&x>=-d.L/2-.1&&x<=d.L/2+.1
  }
  function hover(i){
    const next=i??-1
    if(next===hovered)return
    hovered=next
    handlers.preview(next<0?null:next)
    stage?.invalidate(false)
  }
  // The plot on screen and where its data is drawn, figured again only when the view of it moves.
  function measure(){
    const p=(x,y,z)=>{const q=stage.project(x,y,z,spot);return q?[q[0],q[1]]:null}
    const a=p(-d.L/2,top(),d.front),b=p(d.L/2,bottom(),d.front)
    const key=a&&b?a.join()+b.join():''
    if(key===seen)return
    seen=key
    plot=a&&b?{left:Math.min(a[0],b[0])+3,top:Math.min(a[1],b[1])+3,right:Math.max(a[0],b[0])-3,bottom:Math.max(a[1],b[1])-3}:null
    const pts=[]
    for(let i=0;i<data.n;i++){
      const h=data.hi[i],l=data.lo[i]
      if(!Number.isFinite(h)||!Number.isFinite(l)){pts.push(null);continue}
      const u=p(xAt(i),yOf(h),d.front),v=p(xAt(i),yOf(l),d.front)
      pts.push(u&&v?[u[0],u[1],v[1]]:null)
    }
    print=footprint(pts,4,d.compact?4:5)
  }
  // Where the chips go, in host pixels.
  function place(){
    if(!data||!room)return
    measure()
    if(!plot)return
    const p=(x,y,z)=>{const q=stage.project(x,y,z,spot);return q?[q[0],q[1]]:null}
    const e=data.episode,cursor=hovered>=0?hovered:selected
    if(cursor>=0)handlers.cursor(cursor)
    tags.place(tagItems(targets,data,{
      low:i=>p(xAt(i),yAt(data.lo,i),d.front),
      post:()=>{const a=p(-d.L/2-.02,top(),d.front),b=p(-d.L/2-.02,bottom()-d.foot,d.front);return a&&b?[0,a[1]-10,a[0],b[1]-a[1]+10]:null},
      high:i=>p(xAt(i),yAt(data.hi,i),d.front),
      rim:()=>p(slide,.05,d.pin),
      screen:room.frame,
      climb:(u=.5)=>{const k=Math.round(e.trough+((e.recovered??e.end)-e.trough)*u);return p(xAt(k),yAt(data.lo,k),d.front)}
    },cursor),plot,room.avoid,print)
  }
  let axes=null
  const home=size=>{
    room=targets.room(size,stage?.exploring)
    const inset=room.inset,free=(size.height-inset.top-inset.bottom)/Math.max(1,size.width-inset.left-inset.right)
    const next=sizes(phone(size),free)
    seen=''
    // A new size can fold a chip (phone widths): read the chip sizes again, once per resize.
    if(data)tags.measure(targets.chips)
    // The set is rebuilt only for a real change of room, never during the first fit.
    if(next.compact!==d.compact||next.deep!==d.deep){d=next;if(built.length){build();if(data)refresh()}}
    return {azimuth:0,elevation:.11,box:[[-d.L/2-d.post,-d.roof-d.deep-d.foot,d.back],[d.L/2+d.end,d.lid,d.front]],inset:room.inset}
  }
  function start(){
    stage=createStage(host,{
      look,home,
      scrub:{...scrubbing(handlers,()=>data?data.n:1,(i,event)=>hover(i!==null&&over(stage.ray(event))?i:null),()=>{
        if(!data||selected<0)return null
        return p0(slide,yAt(data.lo,selected),d.front)
      },()=>{
        if(!data)return 0
        const a=p0(xAt(0),bottom(),d.front),b=p0(xAt(data.n-1),bottom(),d.front)
        return a&&b?Math.hypot(b[0]-a[0],b[1]-a[1]):0
      }),axis:()=>[[xAt(0),bottom(),d.front],[xAt(data?data.n-1:1),bottom(),d.front]],relay:targets.marks},
      // In the control bar, beside the stepper: one group of controls, not a lone button.
      // Opened, it keeps the resting angle; a phone comes closer, so the tablet fills the width it is given.
      explore:{dock:targets.bar,text:'Explore',label:'Turn the account tablet in 3D',fill:true,pose:({width})=>width<700?{azimuth:0,elevation:0,zoom:.86}:{azimuth:0,elevation:0,zoom:1.1}},
      drawn(){place()},
      lost(){fallback()},
      restored(){if(flat)revive()}
    })
    if(!stage)return false
    axes=stage.axes()
    // Marks take no shadow: a shadow over the recovery span would read as data.
    for(const mesh of [bitMesh,rodMesh,gridMesh,rider,halo,...beads]){mesh.castShadow=false;mesh.receiveShadow=mesh===rider||mesh===halo;mesh.frustumCulled=false}
    // The rod comes after the set, so the crown never hides it; the beads after the rod, so they still sit on it.
    rodMesh.renderOrder=1
    for(const mesh of [rider,halo,...beads])mesh.renderOrder=2
    stage.add(bitMesh,rodMesh,gridMesh,rider,halo,...beads)
    stage.animate(step)
    host.classList.add('vault-live')
    return true
  }
  const p0=(x,y,z)=>{const q=stage?.project(x,y,z,[0,0]);return q?[q[0],q[1]]:null}
  function fallback(){
    flat=true
    host.classList.remove('vault-live')
    scrap()
    chart=flatVault(host,targets,handlers)
    if(data){chart.set(data);chart.point(selected)}
  }
  function unpark(){
    clearTimeout(later)
    for(const old of parked.splice(0))old.release()
  }
  function scrap(){
    unpark()
    for(const item of built)item.geometry.dispose()
    built=[]
    set?.release();set=null
    for(const old of hung)old.geometry.dispose()
    hung=[];inlaid=null
    axes=null
    stage?.dispose()
    stage=null
  }
  // The context came back: the slider keeps focus across the swap.
  function revive(){
    const had=host.ownerDocument.activeElement===host
    chart?.destroy()
    chart=null
    flat=false
    if(!start())fallback()
    else if(data){const keep=data,was=selected;data=null;selected=-1;api.set(keep);api.point(was)}
    if(had&&host.hasAttribute('tabindex'))host.focus({preventScroll:true})
  }
  const api={
    set(next,regrow=true){
      if(flat){data=next;chart.set(next);return}
      const first=!data
      data=next
      tags.measure(targets.chips)
      hovered=-1
      // The band grows down from the balance on arrival and on a new measure.
      grow=stage.still?1:first?0:regrow?Math.min(grow,.02):grow
      growGoal=1
      // The first fit sizes the set to the room; the set is built once, then.
      if(first){stage.refit(false);build()}
      refresh()
      stage.invalidate()
    },
    // The text of a chip changed (pressed state or words): measure again.
    remeasure(){if(flat)chart.remeasure();else{tags.measure(targets.chips);stage.invalidate(false)}},
    point(i,held){
      if(flat){selected=i;chart.point(i,held);return}
      if(!data)return
      live=Boolean(held)
      if(i!==selected){
        if(selected<0)slide=xAt(i)
        selected=i
        slideGoal=xAt(i)
      }
      stage.invalidate(false)
      stage.synced()
    },
    held(on){if(flat){chart.held(on);return}live=on;stage?.invalidate(false)},
    clear(){if(flat)chart.clear();else hover(null)},
    destroy(){
      chart?.destroy()
      tags.release()
      scrap()
      for(const item of [face,mass,rope,etch,pole,bits,rods,grid,bead,ring])item.dispose()
      host.classList.remove('vault-live')
    }
  }
  if(!start())fallback()
  return api
}

// data: {n, hi, lo, values, floor, top, anchor, format, ticks, labels, episode, worst, flow, cash, named}
// A flat drawing serves Lite, browsers without WebGL and a lost context.
export function vaultScene(host,lite,targets,handlers){
  if(lite)return flatVault(host,targets,handlers)
  return model(host,targets,handlers)
}
