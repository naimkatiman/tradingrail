import { createStage, ease } from './stage-kit.js'
import { paint, phone, daylight, materials, corners, blocks, block, ground } from './clay-world.js'
import { BufferGeometry, BufferAttribute, ExtrudeGeometry, Shape, Mesh, MeshStandardMaterial, MeshPhysicalMaterial, SphereGeometry, TorusGeometry, Color, DoubleSide } from '../lib/three.js'
import { levels } from '../lib/levels.js'
import { flatVault, scrubbing, tagItems, bandRuns, edgeRuns, anchored } from './risk-flat.js'
import { tagLayer, footprint } from './risk-labels.js'
import { relief } from './risk-relief.js'

// The account as one porcelain tablet, seen front on so both axes stay true.
// Two lines run over one left-to-right time axis printed on its face: the
// balance as a navy cord and equity as a thin red cord under it. Between them
// the open loss, balance minus equity, rises from the face as a glazed relief:
// a pale wash where it is a sliver (flat, so a small dip never reads as a fin)
// and a full, deep red form where it is wide, so the worst moment is the
// fullest and darkest place on the set. The chosen decline's climb back is a
// jade cord on equity over a pale span of its days, the cash flow and the
// latest snapshot are beads on the balance, and one cursor marks the snapshot
// the headline reads. Text states every value; the model places them.
// The tablet is as tall as the room allows for its width (aspect is the free
// height over the free width), within limits that keep the levels readable.
export function sizes(compact,aspect=compact?1.3:.4){
  // front is the tablet's face, wall the plane the relief rises from, over the plane the cursor floats in.
  const d=compact
    ?{compact,L:5.9,post:1.3,end:.46,foot:.62,roof:.16,front:.02,back:-.15,over:.36,wall:.032,ink:.05,cord:.03,thin:.03,full:.29}
    :{compact,L:11.8,post:1.0,end:.22,foot:.42,roof:.18,front:.02,back:-.15,over:.36,wall:.032,ink:.034,cord:.02,thin:.03,full:.29}
  const room=(d.L+d.post+d.end)*aspect-d.foot-d.roof-.1
  d.deep=Math.round(Math.max(compact?3:2.4,Math.min(compact?8.2:5.4,room))*20)/20
  return d
}
// A long lens: at this field of view the relief is nearly orthographic, so
// dates sit on one baseline and levels stay level.
// The key comes from the front left, high enough to model the relief and frontal enough
// that the face is lit full and the tablet's shadow falls behind it, not out of the frame.
const look={...daylight,fov:9,drift:0,sunFrom:[-.5,.52,.7],sun:'#fffaf5',bounce:'#eef0f5',orbit:{azimuth:.3,elevation:.12,rest:.8}}
const none={hx:0}
let fine=null,rough=null

// The open loss as a relief between the balance edge (top) and the equity
// edge (bottom), one per run of a sign (app/risk-relief.js): fired down its
// depth from a pale lip under the balance to the deepest red at equity, and
// deeper overall where the gap is wider. It grows from the balance in place.
function band(runs,d,widest,colour){
  const r=relief(runs,widest,{wall:d.wall,thin:d.thin,full:d.full,ink:d.ink,relief:2.6})
  const n=r.position.length/3,col=new Float32Array(n*3)
  const c=new Color()
  for(let v=0;v<n;v++){
    const [t,s,,sign]=r.tone.slice(v*5,v*5+5)
    colour(t*(.38+.62*Math.min(1,s*1.15)),sign,c)
    col[v*3]=c.r;col[v*3+1]=c.g;col[v*3+2]=c.b
  }
  const g=new BufferGeometry()
  g.setAttribute('position',new BufferAttribute(r.position.slice(),3))
  g.setAttribute('normal',new BufferAttribute(r.normal,3))
  g.setAttribute('color',new BufferAttribute(col,3))
  g.setIndex(r.index)
  g.userData={full:r.position,rest:r.rest}
  // How far the relief stands out under the balance at each snapshot, so the cord can lie just on it.
  const lip=new Float32Array(runs.reduce((m,run)=>Math.max(m,...run.map(p=>Math.ceil(p[3])+1)),0)).fill(NaN)
  let base=0
  for(const run of runs){
    run.forEach((p,k)=>{const i=Math.round(p[3]),z=r.position[(base+k*r.rows+1)*3+2]-d.wall;if(!(z<=lip[i]))lip[i]=z})
    base+=run.length*r.rows
  }
  // A long file keeps one column per bin: a snapshot between columns takes the higher of its neighbours.
  for(let i=0,prev=NaN;i<lip.length;i++){
    if(!Number.isNaN(lip[i])){prev=lip[i];continue}
    let j=i+1
    while(j<lip.length&&Number.isNaN(lip[j]))j++
    const next=j<lip.length?lip[j]:NaN,fill=Math.max(Number.isNaN(prev)?0:prev,Number.isNaN(next)?0:next)
    for(;i<j;i++)lip[i]=fill
    i--
  }
  g.userData.lip=lip
  return g
}

// A cord: a rounded bar of one width following a line, standing off the face by z1
// (a number, or a function of the line's point when it must lie on the relief).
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
      const [x,y]=run[k],z=typeof z1==='function'?z1(run[k]):z1
      rows.push([
        push(x+ox,y+oy,z0,nx,ny,0),push(x+ox,y+oy,z,nx*.7,ny*.7,.7),
        push(x+ox,y+oy,z,0,0,1),push(x-ox,y-oy,z,0,0,1),
        push(x-ox,y-oy,z,-nx*.7,-ny*.7,.7),push(x-ox,y-oy,z0,-nx,-ny,0)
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

// The set: one porcelain tablet standing on the floor. The plot is printed on
// its flat face, the levels on its left margin and the dates on its foot; the
// open loss is the only thing that rises from it. A rounded front edge takes
// the key light, so the tablet reads as an object without a frame around the data.
function plinth(d){
  const x0=-d.L/2-d.post,x1=d.L/2+d.end,floor=-d.roof-d.deep-d.foot
  const outline=new Shape(),r=d.compact?.16:.2,a=x0,b=floor,c=x1,e=0
  outline.moveTo(a+r,b)
  outline.lineTo(c-r,b);outline.absarc(c-r,b+r,r,-Math.PI/2,0,false)
  outline.lineTo(c,e-r);outline.absarc(c-r,e-r,r,0,Math.PI/2,false)
  outline.lineTo(a+r,e);outline.absarc(a+r,e-r,r,Math.PI/2,Math.PI,false)
  outline.lineTo(a,b+r);outline.absarc(a+r,b+r,r,Math.PI,Math.PI*1.5,false)
  const bevel=.05
  const slab=new ExtrudeGeometry(outline,{depth:d.front-d.back-bevel*2,bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelOffset:-bevel,bevelSegments:6,curveSegments:10})
  slab.translate(0,0,d.back+bevel)
  return {slab,box:[x0,floor,d.back,x1,0,d.front]}
}

function model(host,targets,handlers){
  const {matte,glaze,line}=materials()
  fine||=corners(6)
  rough||=corners(3)
  const tags=tagLayer(targets.ties)
  // The tablet: a whiter porcelain than the shared set, so the face stands clear of the room.
  const face=new MeshPhysicalMaterial({color:'#fdfdfe',emissive:'#f2f5fb',emissiveIntensity:.3,roughness:.5,metalness:0,sheen:.6,sheenRoughness:.45,sheenColor:new Color('#ffffff'),clearcoat:.25,clearcoatRoughness:.35})
  // The open loss is glazed: it takes a highlight from the key, unlike the matte face.
  const mass=new MeshPhysicalMaterial({vertexColors:true,roughness:.36,metalness:0,clearcoat:.55,clearcoatRoughness:.28,side:DoubleSide})
  const rope=new MeshStandardMaterial({vertexColors:true,roughness:.42,metalness:0,side:DoubleSide})
  const etch=new MeshStandardMaterial({vertexColors:true,roughness:.9,metalness:0})
  const bits=blocks(rough,96),rods=blocks(fine,1),grid=blocks(rough,12)
  const bitMesh=new Mesh(bits,matte),rodMesh=new Mesh(rods,matte),gridMesh=new Mesh(grid,etch)
  const bead=new SphereGeometry(.068,20,14),ring=new TorusGeometry(.085,.03,10,28)
  const rider=new Mesh(bead,glaze),beads=[0,1,2,3].map(()=>new Mesh(bead,line)),halo=new Mesh(ring,glaze)
  const spot=[0,0]
  let stage=null,d=sizes(false),set=null,built=[],hung=null,rope3=null,low3=null,climb=null,flat=null,chart=null,parked=[],later=0
  let data=null,selected=-1,hovered=-1,grow=1,growGoal=1,shown=-1,slide=0,slideGoal=0,room=null,scale=1,live=false,widest=1
  let seen='',print=[],plot=null
  const top=()=>-d.roof,bottom=()=>-d.roof-d.deep
  // The data keeps a hair of face at either end, so no line runs into the margin.
  const xAt=i=>-d.L/2+.1+(data.n>1?i/(data.n-1):.5)*(d.L-.2)
  const yOf=v=>bottom()+(v-data.floor)*scale
  const yAt=(list,i)=>yOf(Number.isFinite(list[i])?list[i]:data.floor)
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
  // Colour by width: a sliver is a pale wash, the widest gap the headline's red.
  const wash=new Color('#f7e3da'),coral=new Color('#de8467'),red=new Color('#ad3a24'),mint=new Color('#e3f2ec')
  const colour=(t,sign,out=new Color())=>{
    if(sign>0)return out.copy(paint.gain).lerp(mint,Math.max(0,.6-t))
    const k=Math.max(0,Math.min(1,t))
    return k<.35?out.copy(wash).lerp(coral,(k/.35)**1.3):out.copy(coral).lerp(red,((k-.35)/.65)**.85)
  }
  const ink={balance:paint.cord,equity:new Color('#b23f28'),climb:new Color('#23805f'),open:new Color('#8f9ab0')}
  function hang(){
    for(const old of [hung,rope3,low3,climb])if(old){stage.scene.remove(old);old.geometry.dispose()}
    hung=rope3=low3=climb=null
    if(!data)return
    const runs=bandRuns(data.hi,data.lo,xAt,v=>yOf(v))
    widest=1e-9
    for(const run of runs)for(const p of run)widest=Math.max(widest,Math.abs(p[2]-p[1]))
    const e=data.episode,w=d.wall
    hung=new Mesh(band(runs,d,widest,colour),mass)
    // The cords lie just on the surface under them, never high above it: a tall cord
    // would open a dark crevice of occlusion along every line.
    const lip=hung.geometry.userData.lip,on=p=>w+(lip[p[2]]||0)+.03
    rope3=new Mesh(cord(edgeRuns(data.hi,xAt,v=>yOf(v)),d.cord,ink.balance,on,w),rope)
    // Equity is its own thin line everywhere, so the gap always has two edges.
    low3=new Mesh(cord(edgeRuns(data.lo,xAt,v=>yOf(v)),d.cord*.62,ink.equity,w+.022,w),rope)
    // The climb back, low to recovery, as a jade cord over the equity line (grey while not recovered).
    if(e){
      const stop=e.recovered??e.end,path=data.lo.map((v,i)=>i>=e.trough&&i<=stop?v:NaN)
      climb=new Mesh(cord(edgeRuns(path,xAt,v=>yOf(v)),d.cord*.9,e.recovered==null?ink.open:ink.climb,w+.034,w),rope)
    }
    // Nothing on the face casts a shadow: a dark copy of a line or of the band would read as a second series.
    for(const mesh of [hung,rope3,low3,climb])if(mesh){mesh.castShadow=false;mesh.receiveShadow=true;mesh.frustumCulled=false}
    shown=-1
    stage.add(hung,rope3,low3,...(climb?[climb]:[]))
    grown()
  }
  // The band grows down from the balance in place: no new geometry per frame.
  function grown(){
    if(!hung||shown===grow)return
    shown=grow
    if(climb)climb.visible=grow>.98
    if(low3)low3.visible=grow>.98
    const g=hung.geometry,p=g.getAttribute('position').array,{full,rest}=g.userData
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
    const e=data.episode
    if(e){
      const a=xAt(e.trough),b=xAt(e.end),tint=new Color(e.recovered==null?'#e9ecf2':'#e2f1ea')
      put((a+b)/2,(top()+bottom())/2,d.front+.002,Math.max(.01,(b-a)/2),d.deep/2,.002,tint,.002)
    }
    while(slot<96)block(bits,rough,slot++,none,0)
    for(const geometry of [bits,grid]){geometry.getAttribute('position').needsUpdate=true;geometry.getAttribute('color').needsUpdate=true;geometry.computeBoundingSphere()}
    const at=(mesh,i,y,z)=>{mesh.visible=i!=null;if(i!=null)mesh.position.set(xAt(i),y,z)}
    at(beads[0],data.worst,data.worst!=null?yAt(data.lo,data.worst):0,d.wall+.05)
    at(beads[1],e?.recovered??null,e?.recovered!=null?yAt(data.lo,e.recovered):0,d.wall+.05)
    at(beads[2],data.flow,data.flow!=null?yAt(data.hi,data.flow):0,d.wall+(hung.geometry.userData.lip[data.flow]||0)+.05)
    // Now: the latest snapshot closes the balance cord.
    at(beads[3],data.n>1?data.n-1:null,data.n>1?yAt(data.hi,data.n-1):0,d.wall+(hung.geometry.userData.lip[data.n-1]||0)+.05)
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
  // the selected one, with a glazed bead on equity where it reads.
  function cursors(){
    const z=d.over,w=stage.atLeast(.007,slide,(top()+bottom())/2,z,2)
    const shownAt=hovered>=0?hovered:selected
    if(shownAt>=0){
      const c=paint.cord,lo=bottom(),hi=.05
      block(rods,fine,0,{x:slide,y:(lo+hi)/2,z,hx:w,hy:(hi-lo)/2,hz:.012,r:c.r,g:c.g,b:c.b},w*.9)
    }else block(rods,fine,0,none,0)
    rods.getAttribute('position').needsUpdate=true
    rods.getAttribute('color').needsUpdate=true
    rider.visible=halo.visible=shownAt>=0
    if(shownAt>=0){
      const f=data.n>1?(slide-xAt(0))/Math.max(1e-9,xAt(data.n-1)-xAt(0))*(data.n-1):0
      const k=Math.round(f),h=data.hi[k],l=data.lo[k]
      const y=Number.isFinite(h)&&Number.isFinite(l)?yFrac(data.hi,f)+(yFrac(data.lo,f)-yFrac(data.hi,f))*grow:bottom()
      // The bead rests on the equity line like the other beads, never in the air over it:
      // a floating bead puts a detached grey disc of occlusion on the face beside it.
      rider.position.set(slide,y,d.wall+.05)
      halo.position.set(slide,y,d.wall+.05)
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
    plot=a&&b?{left:a[0]+3,top:a[1]+3,right:b[0]-3,bottom:b[1]-3}:null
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
      rim:()=>p(slide,.05,d.over),
      screen:room.frame,
      climb:()=>{const k=Math.round(e.trough+((e.recovered??e.end)-e.trough)*.5);return p(xAt(k),yAt(data.lo,k),d.front)}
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
    return {azimuth:0,elevation:.11,box:[[-d.L/2-d.post,-d.roof-d.deep-d.foot,d.back],[d.L/2+d.end,0,d.front]],inset:room.inset}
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
      explore:{before:targets.bar,label:'Explore the account in 3D'},
      drawn(){place()},
      lost(){fallback()},
      restored(){if(flat)revive()}
    })
    if(!stage)return false
    axes=stage.axes()
    // Marks take no shadow: a shadow over the recovery span would read as data.
    for(const mesh of [bitMesh,rodMesh,gridMesh,rider,halo,...beads]){mesh.castShadow=false;mesh.receiveShadow=mesh===rider||mesh===halo;mesh.frustumCulled=false}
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
    for(const old of [hung,rope3,low3,climb])old?.geometry.dispose()
    hung=rope3=low3=climb=null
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
      for(const item of [face,mass,rope,etch,bits,rods,grid,bead,ring])item.dispose()
      host.classList.remove('vault-live')
    }
  }
  if(!start())fallback()
  return api
}

// data: {n, hi, lo, values, floor, top, anchor, format, ticks, labels, episode, worst, flow, named}
// A flat drawing serves Lite, browsers without WebGL and a lost context.
export function vaultScene(host,lite,targets,handlers){
  if(lite)return flatVault(host,targets,handlers)
  return model(host,targets,handlers)
}
