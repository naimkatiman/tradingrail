import { createStage, ease } from './stage-kit.js'
import { paint, phone, daylight, materials, corners, blocks, block, ground, SheetMaterial } from './clay-world.js'
import { signalChart, scrubbing } from './signals-flat.js'
import { crossings, laneSlots, leanFor, liftOver, dateTicks, depthTicks, rowButtons, shownDepth, exploreWords, LOSS, GAIN, CARD, TAG } from './signals-shape.js'
import { named } from './explore.js'
import { recede, colour } from '../lib/legible.js'
import { Mesh, MeshPhysicalMaterial, MeshStandardMaterial, BufferGeometry, BufferAttribute, DynamicDrawUsage, Color, DoubleSide } from '../lib/three.js'

// SignalProof. At rest, one porcelain stand: on its deck the running result
// after costs at the chosen spread is a green ridge in front of a wall that
// carries its value levels, with its costs as two translucent amber strata on
// its face (fee and slippage, then spread) up to the result before costs.
// Opened ("All spreads"), the wall gives way to a range of ridges in depth:
// each is the running result after costs at one sampled spread
// (signals-even.js replays it through lib/), from the cheapest at the back to
// the dearest at the front, green when it ends above zero and red below it,
// so where the colour changes is where the history stops making money. The
// chosen ridge stands among them and the spread handle walks it through the
// depth; a translucent sheet at zero carries the range. The depth lives only
// there: on the first screen the sampled ridges under zero read as "this
// loses money" beside a profitable headline (Round 05 review).
// In front, on its own panel, the trade lane: one row per way a trade closed,
// every exit a mark that rises for a gain and hangs for a loss from its row's
// zero, all on one R scale. One exit is selected at a time: a hairline
// through the chosen ridge and the lane with a dot on each edge, its mark
// stepped forward with its cost and its plan.
const MOST=480
const spreadTone=new Color('#f5c063'),feeTone=new Color('#e49a2e'),lipTone=new Color('#b55f08')
const levelTone=new Color('#c3cad8'),zeroTone=new Color('#56637c')
const lift=1.14

function sizes(compact,stacked=compact,deep=false){
  // World units. A phone gets a taller stand, so the whole run fills half the screen.
  // D: how deep the sampled spreads run, front ridge to back ridge (opened only).
  const L=compact?12:16,rise=deep?(compact?12.8:7.4):(compact?12.8:6.4),lane=deep?(compact?3.6:2.2):(compact?4.6:2.5),D=compact?5.2:6.2
  // gut: the left margin, where the value levels print. col: a wide screen's
  // right column, where the cost card and the exit groups stand. Under 1000 px
  // the cost control sits in the bar and the groups in a row under the lane,
  // so there is no right column; opened, a phone keeps a narrow one for the
  // depth axis' names. wall: the resting stand's back wall, behind the ridge.
  return {compact,stacked,deep,L,rise,lane,D,gap:compact?.62:.5,below:compact||stacked?1.0:.8,gut:compact?(deep?1.6:2.2):1.25,col:stacked?(deep?(compact?3.4:1.5):0):5.4,out:.07,wall:.13}
}

// A growing list of lit triangles with their own normals and colours. It
// doubles when full, so a run of any length is drawn to its last exit.
export function sheet(capacity){
  const geometry=new BufferGeometry()
  let where,facing,tone
  function room(size){
    // Dropping the old buffers first frees their copies on the graphics card.
    geometry.dispose()
    const made=['position','normal','color'].map(name=>{
      const old=geometry.getAttribute(name),values=new Float32Array(size*9)
      if(old)values.set(old.array)
      const attribute=new BufferAttribute(values,3)
      attribute.setUsage(DynamicDrawUsage)
      geometry.setAttribute(name,attribute)
      return values
    })
    where=made[0];facing=made[1];tone=made[2]
    w.capacity=size
  }
  const w={geometry,capacity,used:0,
    reset(){w.used=0},
    // a b c d counter-clockwise from the front, each [x,y,z,nx,ny,nz]; col is one colour or four.
    quad(a,b,c,d,col){w.tri(a,b,c,col,0,1,2);w.tri(a,c,d,col,0,2,3)},
    tri(a,b,c,col,i,j,k){
      if(w.used>=w.capacity)room(w.capacity*2)
      const o=w.used++*9,list=[a,b,c],cols=Array.isArray(col)?[col[i],col[j],col[k]]:[col,col,col]
      for(let v=0;v<3;v++){
        const q=list[v],e=o+v*3,hue=cols[v]
        where[e]=q[0];where[e+1]=q[1];where[e+2]=q[2];facing[e]=q[3];facing[e+1]=q[4];facing[e+2]=q[5]
        tone[e]=hue.r;tone[e+1]=hue.g;tone[e+2]=hue.b
      }
    },
    done(){
      geometry.setDrawRange(0,w.used*3)
      for(const name of ['position','normal','color'])geometry.getAttribute(name).needsUpdate=true
    }
  }
  room(capacity)
  return w
}

// Smooth normals along a profile: the slope at each point, averaged with its neighbours.
function slopes(ys,x,n,out){
  for(let i=0;i<=n;i++){
    const a=Math.max(0,i-1),b=Math.min(n,i+1)
    out[i]=(ys[b]-ys[a])/((x(b)-x(a))||1)
  }
}

// One ridge as a thin slab between zb and zf: its front and back faces from
// zero to the profile, and its rounded top (or, under zero, its underside).
// ys: heights from the plate; col(sign) its colour on each side of zero.
// strap: under zero, how deep the slab is under its edge. A sampled ridge
// hangs only a strap there, so the losing ridges behind the front one still
// show their edges at rest instead of hiding behind one solid fin.
function ridge(into,ys,x,n,p0,zf,zb,col,sink=0,strap=Infinity){
  const dn=new Float64Array(n+1)
  slopes(ys,x,n,dn)
  const up=(k,sign)=>{const l=Math.hypot(k,1);return [-k/l*sign,1/l*sign,0]}
  const tint=(c,k)=>({r:Math.min(1,c.r*k),g:Math.min(1,c.g*k),b:Math.min(1,c.b*k)})
  const span=x(n)-x(0)||1
  for(const [xa,ya,xb,yb] of crossings(Array.from(ys.subarray(0,n+1)),x)){
    const sign=(ya+yb)>=0?1:-1,c=col(sign),ia=Math.round((xa-x(0))/span*n),ib=Math.round((xb-x(0))/span*n)
    const na=up(dn[Math.min(n,ia)],sign),nb=up(dn[Math.min(n,ib)],sign)
    // Under zero the profile runs below its base, so the winding flips to keep the front face facing out.
    // Above zero the upper surface falls away toward the back, so from the
    // resting camera it never shows over the front edge as a second line.
    const ra=sign>0?Math.max(0,ya-sink):ya,rb=sign>0?Math.max(0,yb-sink):yb
    // The slab's upper side under zero: zero itself, or the strap's top.
    const ta=sign>0?0:Math.min(0,ya+strap),tb=sign>0?0:Math.min(0,yb+strap)
    const face=[[xa,p0+ta,zf,0,0,1],[xb,p0+tb,zf,0,0,1],[xb,p0+yb,zf,0,0,1],[xa,p0+ya,zf,0,0,1]]
    const rear=[[xb,p0+tb,zb,0,0,-1],[xa,p0+ta,zb,0,0,-1],[xa,p0+ra,zb,0,0,-1],[xb,p0+rb,zb,0,0,-1]]
    if(ta<0||tb<0)into.quad([xa,p0+ta,zf,0,1,0],[xb,p0+tb,zf,0,1,0],[xb,p0+tb,zb,0,1,0],[xa,p0+ta,zb,0,1,0],tint(c,.97))
    // The face darkens toward the zero it stands on, so the ridge reads as a
    // lit form rising off it. Every column has one tone at its edge, so no value is shaded.
    const base=tint(c,.8),peak=tint(c,1.04)
    if(sign>0){into.quad(...face,[base,base,peak,peak]);into.quad(...rear,c)}
    else{into.quad(face[3],face[2],face[1],face[0],[peak,peak,base,base]);into.quad(rear[3],rear[2],rear[1],rear[0],c)}
    const top=[[xa,p0+ya,zf,...na],[xb,p0+yb,zf,...nb],[xb,p0+rb,zb,...nb],[xa,p0+ra,zb,...na]]
    if(sign>0)into.quad(...top,tint(c,1.08))
    else into.quad(top[3],top[2],top[1],top[0],tint(c,.92))
  }
  const xe=x(n),ye=ys[n]
  if(Math.abs(ye)>1e-4){
    const c=col(ye>0?1:-1),lo=Math.min(p0,p0+ye),hi=ye>0?p0+ye:p0+Math.min(0,ye+strap),back=ye>0?p0+Math.max(0,ye-sink):hi
    into.quad([xe,lo,zf,1,0,0],[xe,lo,zb,1,0,0],[xe,back,zb,1,0,0],[xe,hi,zf,1,0,0],tint(c,.9))
  }
}

// The boxes of the controls pinned over the stage (the cost card, the flag,
// the exit-group buttons), each held 4 px wider than it is, in host px. The
// names ask on every drawn frame, right after the kit has moved these nodes,
// so a layout read here would force a layout each frame. The kit moves a
// node only by the translate it writes; the node's box around that point
// changes only with its shape (its text, classes, CSS offsets, the screen),
// so it is read from layout once per shape and moved with the translate.
// size(): the stage's width and height.
const MOVED=/translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/
export function pinBoxes(host,size=()=>({})){
  const kept=new WeakMap()
  return list=>{
    let origin=null,screen=null
    return list.map(node=>{
      if(!node||node.hidden||!node.isConnected||node.style.visibility==='hidden')return null
      const at=MOVED.exec(node.style.transform),x=at?+at[1]:0,y=at?+at[2]:0
      screen||=size()
      const shape=[screen.width,screen.height,node.className,node.textContent,node.style.cssText?.replace(/transform:[^;]*;?/,''),
        node.dataset?.edge,node.parentElement?.className,node.closest?.('.sp-stage')?.className].join('|')
      let seen=kept.get(node)
      if(!seen||seen.shape!==shape){
        const r=node.getBoundingClientRect()
        origin||=host.getBoundingClientRect()
        seen={shape,box:r.width&&r.height?{x:r.left-origin.left-4-x,y:r.top-origin.top-4-y,w:r.width+8,h:r.height+8}:null}
        kept.set(node,seen)
      }
      return seen.box&&{x:seen.box.x+x,y:seen.box.y+y,w:seen.box.w,h:seen.box.h}
    })
  }
}

function model(host,targets,handlers){
  const {porcelain}=materials()
  const pins=pinBoxes(host,()=>({width:stage?.width,height:stage?.height}))
  // Row zero lines: a quiet slate, so three rows do not read as three heavy rules.
  const line=new MeshStandardMaterial({color:'#56637c',roughness:.6,metalness:0})
  const rough=corners(3),fine=corners(6)
  // The data is glazed, not grained: a clay grain on a ridge's top edge read
  // as a lumpy, melted line where the exact value must be crisp.
  const glazed=new MeshPhysicalMaterial({vertexColors:true,roughness:.5,metalness:0,clearcoat:.35,clearcoatRoughness:.35,envMapIntensity:.8})
  // The sampled ridges: the same glaze, a little more matte, so the chosen one leads.
  const range=new MeshPhysicalMaterial({vertexColors:true,roughness:.62,metalness:0,clearcoat:.15,clearcoatRoughness:.5,envMapIntensity:.7})
  // Two strata in one translucent layer: dense enough that the green under it
  // does not print through as a second stepped band, light enough to read as
  // something taken off the top.
  const resin=new MeshPhysicalMaterial({vertexColors:true,transparent:true,opacity:.86,roughness:.42,metalness:0,clearcoat:0,
    envMapIntensity:.7,emissive:'#d07a10',emissiveIntensity:.1,depthWrite:false})
  // Zero: a clear sheet the range stands on, so a gain rises off it and a loss hangs under it.
  // Thin enough that the ridges' feet meet it as a line, not dissolve into a white haze (Round 05 review).
  const film=new SheetMaterial({color:'#dfe5ef',roughness:.3,metalness:0,transparent:true,opacity:.24,depthWrite:false,side:DoubleSide,envMapIntensity:1,rimColor:'#ffffff',rimStrength:.45})
  const inlay=new MeshStandardMaterial({color:'#e3e7ef',roughness:.9,metalness:0})
  const capTone=new MeshStandardMaterial({color:'#f0a83a',roughness:.45,metalness:0,emissive:'#d07a10',emissiveIntensity:.12})
  const body=sheet(8000),cost=sheet(8000),edges=sheet(6000),fins=sheet(40000)
  const set=blocks(fine,5),marks=blocks(rough,MOST),hero=blocks(fine,12),pieces=blocks(rough,8),zeroGeo=blocks(fine,1)
  const bodyMesh=new Mesh(body.geometry,glazed),costMesh=new Mesh(cost.geometry,resin),edgeMesh=new Mesh(edges.geometry,new MeshStandardMaterial({vertexColors:true,roughness:.45,metalness:0}))
  const finMesh=new Mesh(fins.geometry,range),zeroMesh=new Mesh(zeroGeo,film)
  const setMesh=new Mesh(set,porcelain),markMesh=new Mesh(marks,glazed),heroMesh=new Mesh(hero,glazed),pieceMesh=new Mesh(pieces,line)
  // Level lines: a quiet slate, the zero line darker, matte so they never glint.
  const rule=new MeshStandardMaterial({vertexColors:true,roughness:.85,metalness:0})
  const panelGeo=blocks(rough,4),panelMesh=new Mesh(panelGeo,inlay),capGeo=blocks(fine,1),capMesh=new Mesh(capGeo,capTone),grid=blocks(rough,12),gridMesh=new Mesh(grid,rule)
  const meshes=[bodyMesh,finMesh,costMesh,edgeMesh,setMesh,markMesh,heroMesh,pieceMesh,panelMesh,capMesh,gridMesh,zeroMesh]
  // Opened, the ridges cast onto each other (build()); the stand is in the
  // floor's baked set, so it does not cast twice, and it takes no shadow: the
  // ridge's shadow on the resting wall read as a grey band beside its last
  // exits. The selection, the marks and the costs never cast: a shadow of
  // them would read as another series.
  for(const mesh of meshes){mesh.castShadow=false;mesh.receiveShadow=mesh!==zeroMesh&&mesh!==setMesh;mesh.frustumCulled=false}
  zeroMesh.renderOrder=1;costMesh.renderOrder=2
  let stage=null,d=sizes(false),data=null,flat=false,chart=null,born=0,grown=1,selected=0,push=0,floor=null,slots=[]
  let show={net:null,gross:null,fees:null,trade:null},goal=null,scale={s:1,plate:0,sl:1,rows:[],low:0}
  // open: the 3D is opened and there are ridges in depth to show. view: what
  // the stand draws, the depth and the scale (signals-shape.js shownDepth).
  let open=false,view={depth:null,top:0,bottom:0,step:1}
  // depth: the sampled steps (max: the dearest, at the front), cz the chosen ridge's place, eased.
  let span={max:20,pitch:.31},cz=0,czGoal=0,finKey=''
  const none={hx:0},box={x:0,y:0,z:0,hx:0,hy:0,hz:0,r:1,g:1,b:1}
  const x=i=>-d.L/2+(data&&data.n?i/data.n:0)*d.L
  const gain=new Color(GAIN.mark),loss=new Color(LOSS.mark),even=new Color('#9aa4b8')
  const tint=(c,k)=>({r:Math.min(1,c.r*k),g:Math.min(1,c.g*k),b:Math.min(1,c.b*k)})
  const mix=(c,to,k)=>{const o=new Color(to);return {r:c.r+(o.r-c.r)*k,g:c.g+(o.g-c.g)*k,b:c.b+(o.b-c.b)*k}}
  const back=colour(daylight.background).map(v=>v/255)
  let lit=null

  // Depth: the dearest sampled step at the front (z 0), the cheapest at the back.
  const zOf=v=>-(span.max-v)*span.pitch
  // Thin blades with clear gaps, so each sampled ridge reads as its own.
  const finHalf=()=>span.pitch*.12,chosenHalf=()=>view.depth?span.pitch*.3:.25
  const zf=()=>cz+chosenHalf(),zb=()=>cz-chosenHalf()
  // The lane panel's face, in front of the front ridge.
  const front=()=>(view.depth?span.pitch*.62:.6)
  // The resting stand's wall stands a little behind the ridge, so a level read
  // off its grid agrees with the ridge's front edge.
  const wallBack=()=>zb()-.05-d.wall
  const deepest=()=>view.depth?zOf(0)-finHalf():wallBack()
  // The resting stand: the wall ends with the run (and room for the last
  // date under the lane), so the cost card stands beside it, not over it.
  const side=()=>[-d.L/2-.3-d.gut,d.L/2+(d.compact?.3:.9)]

  // The scale: the run always fills its height from its lowest round level
  // to its highest. The lane's rows share one R scale and stack under it.
  function measure(m){
    const range=(m.top-m.bottom)||1,s=d.rise/range
    const sl=d.lane/data.rows.span,top=-d.gap
    const rows=data.rows.rows.map(r=>({key:r.key,top:top-r.top*sl,zero:top-r.zero*sl,bottom:top-r.bottom*sl}))
    const row={}
    rows.forEach((r,k)=>{row[r.key]=k})
    return {s,plate:-m.bottom*s,sl,rows,row,low:top-d.lane}
  }
  const yOf=v=>scale.plate+v*scale.s
  const rowOf=i=>scale.rows[scale.row[data.kind[i]]]||scale.rows[0]
  const laneY=(v,i)=>rowOf(i).zero+v*scale.sl
  const base=()=>-(d.gap+d.lane+d.below)

  function build(){
    floor?.release()
    // At rest only the stand casts, as the floor's baked shadow.
    bodyMesh.castShadow=finMesh.castShadow=!!view.depth
    if(!view.depth){
      // At rest the floor's shadow is baked from the stand: its plinth and its wall.
      const [x0,x1]=side(),z0=wallBack(),F=front()
      floor=ground(stage,{boxes:[[x0,base(),z0,x1,0,F],[x0,0,z0,x1,d.rise+.18,z0+d.wall]],level:base()})
      stage.cover([0,(base()+d.rise)/2,(z0+F)/2],Math.hypot(x1-x0,d.rise-base(),F-z0)/2+.6)
      return
    }
    // The floor's shadow is baked from the lane panel and the zero sheet only:
    // live shadows of thin ridges fell on it as a striped smear that read as data.
    const z0=deepest()-.12,z1=front()-.1,p=scale.plate
    floor=ground(stage,{boxes:[[-d.L/2-.3,base(),front()-.1,d.L/2+.3,-d.gap+.25,front()],[-d.L/2-.12,p-.02,z0,d.L/2+.12,p,z1]],level:base()})
    // The shadow map covers the whole range, not only the lane panel ground() was given.
    const y1=d.rise,zz=front()
    stage.cover([0,(base()+y1)/2,(z0+zz)/2],Math.hypot(d.L+.6,y1-base(),zz-z0)/2+.6)
  }
  // The chosen ridge and its cost strata.
  function drawRidge(){
    const n=data.n,net=show.net,gross=show.gross,fees=show.fees,draw=data.draw,f=zf(),b=zb()
    body.reset();cost.reset();edges.reset()
    if(!n){body.done();cost.done();edges.done();return}
    const ny=new Float64Array(n+1),gy=new Float64Array(n+1),fy=new Float64Array(n+1)
    for(let i=0;i<=n;i++){ny[i]=net[i]*scale.s;gy[i]=gross[i]*scale.s;fy[i]=fees[i]*scale.s}
    const p0=scale.plate,count=Math.min(n,Math.ceil(grown*n)),sink=draw?0:(f-b)*.3
    ridge(body,ny,x,count,p0,f,b,sign=>sign>0?gain:loss,sink)
    body.done()
    // Cost: the volume between after and before costs, open underneath: fee
    // and slippage next to the result after costs, the spread above it, and a
    // crisp lip along the top edge (the result before costs).
    const wide=stage.pixels(0,p0,f)
    if(!draw){
      const z=f+.003
      for(let i=0;i<count;i++){
        const xa=x(i),xb=x(i+1),na=p0+ny[i],nb=p0+ny[i+1],fa=p0+fy[i],fb=p0+fy[i+1],ga=p0+gy[i],gb=p0+gy[i+1]
        if(fa-na>1e-5||fb-nb>1e-5)cost.quad([xa,na,z,0,0,1],[xb,nb,z,0,0,1],[xb,fb,z,0,0,1],[xa,fa,z,0,0,1],feeTone)
        if(ga-fa>1e-5||gb-fb>1e-5)cost.quad([xa,fa,z,0,0,1],[xb,fb,z,0,0,1],[xb,gb,z,0,0,1],[xa,ga,z,0,0,1],spreadTone)
      }
      // Lip: about two pixels of deep amber on the front top edge.
      const h=Math.max(.022,wide*2.2)
      for(let i=0;i<count;i++){
        const xa=x(i),xb=x(i+1),ga=p0+gy[i],gb=p0+gy[i+1]
        if(gy[i]-ny[i]<1e-4&&gy[i+1]-ny[i+1]<1e-4)continue
        edges.quad([xa,ga-h,f+.006,0,0,1],[xb,gb-h,f+.006,0,0,1],[xb,gb,f+.006,0,0,1],[xa,ga,f+.006,0,0,1],lipTone)
      }
      // A finer seam where after costs meets the cost layer.
      const k=Math.max(.012,wide*1.1),netCol=new Color(GAIN.edge)
      for(let i=0;i<count;i++){
        const xa=x(i),xb=x(i+1),na=p0+ny[i],nb=p0+ny[i+1]
        edges.quad([xa,na-k,f+.005,0,0,1],[xb,nb-k,f+.005,0,0,1],[xb,nb+k*.4,f+.005,0,0,1],[xa,na+k*.4,f+.005,0,0,1],netCol)
      }
    }
    cost.done();edges.done()
  }
  // The sampled ridges. One whose slab the chosen ridge would cut is left out:
  // the chosen one stands in its place (no ridge is drawn between samples).
  function hidden(v,z=cz){return Math.abs(zOf(v)-z)<chosenHalf()+finHalf()+.01}
  function drawFins(){
    fins.reset()
    const depth=view.depth
    if(!depth){fins.done();finKey='';return}
    const h=finHalf(),p0=scale.plate,count=grown
    // Under zero a sampled ridge is a strap about 7 px deep: the losing ridges read edge behind edge.
    const strap=Math.max(stage.pixels(0,p0,0)*7,d.rise*.025)
    for(const row of depth.rows){
      if(hidden(row.cost))continue
      const z=zOf(row.cost),n=row.y.length-1
      if(n<1)continue
      // The sampled ridges are lighter than the chosen one, and far ones a
      // little more, always the same share of the way toward the studio on
      // every channel, so a gain stays green and a loss red.
      const hue=row.tone==='gain'?gain:row.tone==='loss'?loss:even
      const rgb=recede([hue.r,hue.g,hue.b],1,back,.46+.16*(span.max-row.cost)/(span.max||1)),c={r:rgb[0],g:rgb[1],b:rgb[2]}
      const last=Math.max(1,Math.ceil(count*n))
      const ys=new Float64Array(n+1)
      for(let i=0;i<=n;i++)ys[i]=row.y[i]*scale.s
      ridge(fins,ys,i=>-d.L/2+row.x[i]*d.L,Math.min(n,last),p0,z+h,z-h,()=>c,0,strap)
    }
    fins.done()
  }
  function part(geo,tpl,slot,x0,y0,z0,x1,y1,z1,fillet,col){
    if(x1-x0<.001||y1-y0<.001){block(geo,tpl,slot,none,0);return}
    box.x=(x0+x1)/2;box.y=(y0+y1)/2;box.z=(z0+z1)/2;box.hx=(x1-x0)/2;box.hy=(y1-y0)/2;box.hz=(z1-z0)/2
    box.r=col?.r??1;box.g=col?.g??1;box.b=col?.b??1
    block(geo,tpl,slot,box,fillet)
  }
  function drawSet(){
    const L=d.L,F=front()
    if(view.depth){
      // The lane panel: a low porcelain board standing on the floor in front of the range.
      part(set,fine,0,-L/2-.3,base(),F-.1,L/2+.3,-d.gap+.25,F,.05)
      for(let k=1;k<5;k++)block(set,fine,k,none,0)
      // Zero: the clear sheet under the range, as deep as the sampled steps.
      const z0=deepest()-.12,z1=finHalf()+.12
      part(zeroGeo,fine,0,-L/2-.12,scale.plate-.012,Math.min(z0,zb()-.12),L/2+.12,scale.plate+.012,Math.max(z1,zf()+.12),.01)
    }else{
      // At rest the stand: a plinth whose deck is the ridge's floor and whose
      // face carries the lane, and a wall behind the ridge for its levels.
      const [x0,x1]=side(),z0=wallBack(),hole=scale.plate>.01
      part(set,fine,0,x0,base(),z0,x1,0,F,.08)
      part(set,fine,1,x0,0,z0,x1,d.rise+.18,z0+d.wall,.04)
      // Zero on a porcelain plate on two posts, when the run has anything
      // under zero: the losses hang into the open niche beneath it.
      if(hole){
        part(set,fine,2,-L/2-.3,scale.plate-.035,z0+d.wall,L/2+.3,scale.plate,zf()+.12,.02)
        part(set,fine,3,-L/2-.3,0,z0+d.wall,-L/2-.12,scale.plate,zf()+.12,.02)
        part(set,fine,4,L/2+.12,0,z0+d.wall,L/2+.3,scale.plate,zf()+.12,.02)
      }else for(let k=2;k<5;k++)block(set,fine,k,none,0)
      block(zeroGeo,fine,0,none,0)
    }
    // Lane: one recessed panel per row across the front, each with its zero line.
    const zt=Math.max(.008,stage.pixels(0,-d.gap,F)*.55),pad=Math.max(.06,stage.pixels(0,-d.gap,F)*4)
    for(let k=0;k<4;k++){
      const r=scale.rows[k]
      if(!r){block(panelGeo,rough,k,none,0);block(pieces,rough,k,none,0);continue}
      part(panelGeo,rough,k,-L/2-.2,r.bottom-pad,F,L/2+.2,r.top+pad,F+.012,.04)
      part(pieces,rough,k,-L/2-.2,r.zero-zt,F+.012,L/2+.2,r.zero+zt,F+.018,.004)
    }
    // Level lines, one per numbered level, a hair inside the chosen ridge's
    // front face: its face hides them where it stands, and a label, its line
    // and the edge it names lie in one plane, so at rest (the camera square
    // to that plane) each level is one screen row across the whole run.
    // They run from the label to the last exit and no further.
    let k=0
    for(let v=view.bottom;v<=view.top+1e-9&&k<11;v+=view.step){
      const y=yOf(v),h=Math.max(.006,stage.pixels(0,y,zf())*(Math.abs(v)<1e-9?.75:.5))
      part(grid,rough,k++,-L/2-.12,y-h,zf()-.012,L/2,y+h,zf()-.006,.002,Math.abs(v)<1e-9?zeroTone:levelTone)
    }
    while(k<11)block(grid,rough,k++,none,0)
    // The break-even band on the zero sheet: the gap between the last sampled
    // ridge that made money and the first that did not, end to end, as the
    // notch on the spread track. Nothing between the samples is singled out.
    // Only a short mark at the sheet's right edge, where its label stands:
    // across the whole width it read as a second zero line.
    const band=view.depth?.band
    if(band){
      const a=zOf(band[0])+finHalf(),b=zOf(band[1])-finHalf()
      part(grid,rough,11,L/2-.45,scale.plate+.012,Math.min(a,b),L/2+.12,scale.plate+.03,Math.max(a,b),.004,zeroTone)
    }else block(grid,rough,11,none,0)
  }
  // Lane marks: a gain rises, a loss hangs, each in its own row, so how a
  // trade closed reads from its row. A lit group keeps its colour, the rest fade.
  const faded={gain:mix(gain,'#e3e7ee',.72),loss:mix(loss,'#e3e7ee',.72)}
  function drawLane(){
    const n=data.n,trade=show.trade,F=front()+.012,pitch=d.L/Math.max(1,n)
    // Under about 1.6 px per exit the marks are allowed to touch and read as a band.
    const dense=pitch/stage.pixels(0,-d.gap,F)<1.6
    let k=0
    for(const i of slots){
      if(k>=MOST)break
      if(i+1>grown*n+1e-9){block(marks,rough,k++,none,0);continue}
      const r=rowOf(i),xc=x(i+1),least=stage.atLeast(.001,xc,r.zero,F,1.25)
      // Every mark has the same width: its row says how the trade closed.
      const v=trade[i],full=dense?Math.max(pitch*.5,least):Math.min(pitch*.4,Math.max(pitch*.3,least)),y0=r.zero,y1=laneY(v,i)
      const hx=full,dim=lit&&data.kind[i]!==lit
      const lo=Math.min(y0,y1),hi=Math.max(y0,y1,lo+.01)
      part(marks,rough,k++,xc-hx,lo,F,xc+hx,hi,F+d.out,Math.min(hx*.6,.02),v>=0?(dim?faded.gain:gain):(dim?faded.loss:loss))
    }
    // Draw and upload only the slots in use.
    marks.setDrawRange(0,k*rough.index.length)
    for(const name of ['position','color']){const a=marks.getAttribute(name);a.clearUpdateRanges();a.addUpdateRange(0,Math.max(1,k)*rough.count*3);a.needsUpdate=true}
  }
  // The selected exit: a hairline through the chosen ridge and the lane with
  // a dot on each edge, its mark forward and lit, and its own path: stop,
  // entry, target, and its cost from after to before costs.
  function drawPick(){
    const i=selected,n=data.n,f=zf(),F=front()
    for(let k=0;k<12;k++)block(hero,fine,k,none,0)
    block(capGeo,fine,0,none,0)
    if(!i||!n||i>grown*n+1e-9||handlers.veiled?.())return
    const xc=x(i),net=show.net[i],gross=show.gross[i],top=yOf(Math.max(0,gross,net))
    const px=stage.pixels(xc,top,f),hair=Math.max(.006,px*.75)
    // Hairline: from zero to just above the higher edge, then on through the lane.
    part(hero,fine,0,xc-hair,Math.min(scale.plate,yOf(net)),f+.012,xc+hair,top+px*14,f+.02,.003,paint.cord)
    part(hero,fine,1,xc-hair,scale.low-px*4,F+.03,xc+hair,-d.gap+px*4,F+.038,.003,paint.cord)
    // A dot on the result after costs and one on the result before costs.
    // Coins, not beads: flat on the face, so no occlusion halo prints round them.
    const dot=px*4.5,thin=Math.max(.012,px*1.2)
    part(hero,fine,2,xc-dot,yOf(net)-dot,f+.012,xc+dot,yOf(net)+dot,f+.012+thin,dot*.96,net>=0?tint(gain,.8):tint(loss,.86))
    if(!data.draw&&gross-net>1e-4)part(hero,fine,3,xc-dot,yOf(gross)-dot,f+.012,xc+dot,yOf(gross)+dot,f+.012+thin,dot*.96,lipTone)
    // The selected mark steps forward only a little: a deep step printed an occlusion smear on the panel.
    const v=data.trade[i-1],g=data.tradeGross[i-1],r=rowOf(i-1),ahead=F+.012+push*.03,deep=ahead+d.out*1.1
    const col=v>=0?gain:loss,bright=tint(col,lift),hx=Math.max(d.L/n*.42,px*3.5)
    const y0=r.zero,y1=laneY(v,i-1)
    // The trade itself, stepped forward: its result bar from entry (the row's
    // zero) with the cost an amber cap from after to before costs, and beside
    // it its plan: a rod from stop to target, a red foot at the stop, a green
    // head at the target and a dark tick at the entry.
    const stop=data.stop[i-1],target=data.target[i-1],clip=y=>Math.max(scale.low-px*3,Math.min(-d.gap+px*3,y))
    const known=Number.isFinite(stop)&&Number.isFinite(target)
    part(hero,fine,4,xc-hx-px,Math.min(y0,y1)-px,F+.012,xc+hx+px,Math.max(y0,y1,Math.min(y0,y1)+.012)+px,deep-.004,.02,paint.cord)
    part(hero,fine,5,xc-hx,Math.min(y0,y1),ahead,xc+hx,Math.max(y0,y1,Math.min(y0,y1)+.012),deep,.02,bright)
    if(Math.abs(g-v)>1e-4)part(capGeo,fine,0,xc-hx,Math.min(laneY(g,i-1),y1),ahead,xc+hx,Math.max(laneY(g,i-1),y1),deep+.004,.012)
    // The plan stands right of the bar, or left of it where the right would leave the lane panel.
    const arm=px*4,rim=d.L/2+.2,right=xc+hx+px*5
    // The plan lies flat on the panel face (a raised rod printed a grey smear beside the bar).
    const t=Math.max(.01,px*1.1),rod=right+arm>rim-px*2?xc-hx-px*5:right,face=F+.012+thin
    if(known){
      const a=clip(laneY(Math.min(stop,target),i-1)),b=clip(laneY(Math.max(stop,target),i-1)),z0=F+.013
      part(hero,fine,6,rod-Math.max(.005,px*.6),a,z0,rod+Math.max(.005,px*.6),b,face,.002,paint.cord)
      part(hero,fine,7,rod-arm,clip(laneY(stop,i-1))-t,z0,rod+arm,clip(laneY(stop,i-1))+t,face+.002,.004,tint(loss,.9))
      part(hero,fine,8,rod-arm,clip(laneY(target,i-1))-t,z0,rod+arm,clip(laneY(target,i-1))+t,face+.002,.004,tint(gain,.8))
      part(hero,fine,9,rod-arm*.7,y0-t*.8,z0,rod+arm*.7,y0+t*.8,face+.002,.003,paint.cord)
    }
  }
  const dirty={ridge:true,fins:true,set:true,lane:true,pick:true}
  const touch=(...list)=>{for(const g of list){g.getAttribute('position').needsUpdate=true;g.getAttribute('color').needsUpdate=true}}
  function draw(){
    if(dirty.ridge)drawRidge()
    if(dirty.fins)drawFins()
    if(dirty.set){drawSet();touch(set,panelGeo,pieces,grid,zeroGeo)}
    if(dirty.lane)drawLane()
    if(dirty.pick){drawPick();touch(hero,capGeo)}
    dirty.ridge=dirty.fins=dirty.set=dirty.lane=dirty.pick=false
  }
  const redraw=()=>{dirty.ridge=dirty.fins=dirty.set=dirty.lane=dirty.pick=true}
  // Which sampled ridges the chosen one stands in for, as a key: they are rebuilt only when it changes.
  const hiddenKey=()=>view.depth?view.depth.rows.filter(r=>hidden(r.cost)).map(r=>r.cost).join():''
  function step(dt,time){
    if(!data)return false
    let moving=false
    const snap=stage.still
    const reach=(value,target,speed,small=1e-4)=>{
      const next=snap?target:ease(value,target,dt,speed,small)
      if(next!==target)moving=true
      return next
    }
    // Arrival: the run draws itself left to right, done by 0.9 s.
    // A frame's time can stand a little before born (it was stamped when the frame began).
    if(grown<1){grown=snap?1:Math.max(0,Math.min(1,(time-born)/900));moving=true;dirty.ridge=dirty.fins=dirty.lane=dirty.pick=true}
    const n=data.n
    // Only what moved is rebuilt: a selection touches the pick, a cost step the ridge and the lane.
    let was=moving
    moving=false
    for(let i=0;i<=n;i++){
      show.net[i]=reach(show.net[i],goal.net[i],10,.002)
      show.gross[i]=reach(show.gross[i],goal.gross[i],10,.002)
      show.fees[i]=reach(show.fees[i],goal.fees[i],10,.002)
    }
    if(moving)dirty.ridge=dirty.pick=true
    was=was||moving;moving=false
    // The chosen ridge walks through the depth to its spread.
    cz=reach(cz,czGoal,9,.0005)
    if(moving){
      dirty.ridge=dirty.pick=dirty.set=true
      const key=hiddenKey()
      if(key!==finKey){finKey=key;dirty.fins=true}
    }
    was=was||moving;moving=false
    for(let i=0;i<n;i++)show.trade[i]=reach(show.trade[i],goal.trade[i],12,.001)
    if(moving)dirty.lane=dirty.pick=true
    was=was||moving;moving=false
    push=reach(push,1,14)
    if(moving)dirty.pick=true
    draw()
    leanTag()
    return was||moving
  }
  // The resting camera frames the whole range between the headline and the
  // bar, a little from above so the ridges stand apart, and never moves while
  // a selection or the spread changes.
  const home=size=>{
    const compact=phone(size)
    const inset=handlers.inset(size,compact,stage?.exploring)
    const stacked=handlers.row(compact)
    // Opening or closing the 3D brings the ridges in depth and their scale, or takes them away.
    const deep=!!stage?.exploring&&!!data?.depth
    if(deep!==open&&data){open=deep;view=shownDepth(data,open)}
    let next=compact===d.compact&&stacked===d.stacked&&deep===d.deep?d:sizes(compact,stacked,deep)
    if(compact&&!stage?.exploring){
      // A phone's stand takes the shape of the room it has: tall on a tall
      // screen, lower and wider on a short one, so it always fills the width.
      const w=size.width-inset.left-inset.right,h=size.height-inset.top-inset.bottom
      const fit=w>40&&h>40?(next.L+.9)*h/w*.98-(next.gap+next.lane+next.below+.3):next.rise
      const rise=Math.max(6.4,Math.min(18,fit))
      if(Math.abs(rise-next.rise)>.2)next={...next,rise}
    }
    if(compact&&deep&&size.room){
      // Opened on a phone, the range takes the height of the room clear of
      // Close and the bar, not a third of it.
      const r=size.room,w=size.width-r.left-r.right,h=size.height-r.top-r.bottom
      const fit=w>40&&h>40?(next.L+next.gut+next.col)*h/w*.85-(next.gap+next.lane+next.below)-next.D*.4:next.rise
      const rise=Math.max(next.rise,Math.min(22,fit))
      if(Math.abs(rise-next.rise)>.2)next={...next,rise}
    }
    // The cost card keeps its size in pixels, so the right column is as wide
    // as the card needs at this scale. The dates under the lane keep their size too.
    if(!compact&&!stage?.exploring){
      const w=size.width-inset.left-inset.right,h=size.height-inset.top-inset.bottom,dated=!handlers.small(false)
      const least=stacked?1:.8
      let col=next.col,below=next.below
      for(let k=0;k<3;k++){
        const unit=Math.max(1,Math.min(w/(next.L+next.gut+col+.9),h/(next.rise+next.gap+next.lane+below+1.2)))
        if(!stacked)col=Math.max(4.5,(CARD.w+54)/unit+.6)
        below=dated?Math.max(least,44/unit):least
      }
      if(Math.abs(col-next.col)>.15||Math.abs(below-next.below)>.05)next={...next,col,below}
    }
    if(next!==d){d=next;spanFor(data);cz=czGoal;if(stage&&data){scale=measure(view);finKey=hiddenKey();build();label(true)}}
    // A new resting camera changes how many pixels a world unit covers.
    redraw()
    // Opening or closing the 3D changes which levels are named.
    if(stage&&data)label()
    // At rest square to the stand and a little above its deck: a turned
    // camera skewed the plinth and pulled the levels off the lines they name.
    // Opened, higher, so the ridges in depth step back and up.
    if(!d.deep)return {azimuth:0,elevation:compact?.13:.15,box:[[side()[0],base(),wallBack()],[side()[1]+d.col,d.rise+.3,front()+.2]],inset}
    return {azimuth:0,elevation:compact?.3:.27,box:[[-d.L/2-d.gut,base(),deepest()],[d.L/2+d.col,d.rise+.3,front()+.05]],inset}
  }
  function spanFor(m){
    const cols=m?.depth?.columns
    const max=cols?.length?cols.at(-1):20
    span={max,pitch:d.D/(max||1)}
    czGoal=view.depth?zOf(Math.max(0,Math.min(max,m.chosen??0))):0
  }
  function start(){
    stage=createStage(host,{
      look:{...daylight,keyRise:.07,sunPower:6.2,fillPower:.75},
      home,
      scrub:{...scrubbing(handlers,()=>data?.n||0,(p,event)=>handlers.hover(p,event),()=>{
        const at=selected?stage.project(x(selected),yOf(Math.max(0,show.gross[selected],show.net[selected]))+.3,zf(),[0,0]):null
        return at
      }),
      axis:()=>{const n=data?.n||1;return [[x(Math.min(1,n)),0,front()],[x(n),0,front()]]},
      relay:targets.relay},
      // Opened, the camera stands higher and to the right, away from the key:
      // the ridges part and their right ends step down toward the front, the
      // result at each spread side by side.
      explore:{...exploreWords(data?.depth),dock:handlers.bar?.()||null,lift:true,fill:true,
        pose:({width})=>width<700?{azimuth:.5,elevation:.12,zoom:1}:{azimuth:.6,elevation:.14,zoom:.97}},
      lost(){fallback()},
      restored(){if(flat)revive()}
    })
    if(!stage)return false
    const leave=stage.dispose
    // Another view that borrows the shared renderer disposes this stage first.
    stage.dispose=()=>{leave();if(!closing)handlers.gone?.()}
    labelled=''
    button=handlers.bar?.()?.querySelector('.stage-explore')||null
    handlers.explored?.(button)
    stage.add(...meshes)
    anchors()
    host.classList.add('sp-live')
    handlers.flat?.(false)
    return true
  }
  // The 3D button the kit made in the bar, named for what opening it shows.
  let button=null
  let axes=null,lanes=null
  function anchors(){
    const {tag,kinds,knob,rows}=targets
    // The flag's foot stays below the headline and the flag inside the screen on the side it leans to.
    const wide=()=>{
      const small=handlers.small(phone(stage)),top=tagTop||handlers.roof(small),side=small?54:70,far=small?96:120
      return tag.classList.contains('sp-left')?[top,30,24,far]:tag.classList.contains('sp-right')?[top,far,24,30]:[top,side,24,side]
    }
    stage.anchor(tag,out=>{
      if(!data?.n||!selected||handlers.veiled?.())return false
      out.set(x(selected),yOf(Math.max(0,show.gross[selected],show.net[selected])),zf());return true
    },wide)
    // The exit groups: on a wide screen each stands at the right end of its
    // own row; on a phone they share one row under the lane.
    kinds.forEach((node,k)=>stage.anchor(node,out=>{
      const r=scale.rows[k]
      if(!data?.n||!r)return false
      if(handlers.row(phone(stage))){out.set((d.col-d.gut)/2,base(),front());return true}
      // Rows shorter than a button (a small window) fan the buttons apart.
      out.set(d.L/2+.2,rowButtons(scale.rows,stage.pixels(d.L/2,scale.low,front())*46)[k],front()+.012)
      return true
    },()=>{
      // A phone's row is clamped as one, so its buttons never part.
      if(!handlers.row(phone(stage)))return [0,0,0,0]
      const h=handlers.half()+8
      return [0,h+(handlers.aside?.()||0),0,h+(handlers.lead?.()||0)]
    }))
    // Each row's swatch, centred in the left margin and on its row.
    rows.forEach((node,k)=>stage.anchor(node,out=>{
      const r=scale.rows[k]
      if(!data?.n||!r)return false
      out.set(-d.L/2-.33-d.gut/2,(r.top+r.bottom)/2,front()+.012);return true
    }))
    stage.anchor(knob,out=>{
      if(!data?.n||data.draw)return false
      out.set(...card());return true
    })
    axes=stage.axes();lanes=stage.axes()
  }
  let labelled=''
  // The cost card's top-left corner: on the right column, level with the top
  // value line on the chosen ridge, at least 30 px right of the run's last point.
  // With the depth drawn the depth axis' names stand between them: 56 px more.
  // At rest it stands right of the stand's wall, so it never covers the run.
  const card=()=>[view.depth?d.L/2+Math.max(.6,stage.pixels(d.L/2,yOf(view.top),zf())*86):side()[1]+Math.max(.3,stage.pixels(side()[1],yOf(view.top),zf())*18),yOf(view.top),zf()]
  // Which way the flag leans, worked out when the selection or the frame
  // changes, never per drawn frame.
  const foot=[0,0],spot=[0,0],edge=[0,0]
  function leanTag(){
    if(flat||!stage||!data?.n||!selected)return
    const n=data.n,at=stage.project(x(selected),yOf(Math.max(0,show.gross[selected],show.net[selected])),zf(),foot)
    if(!at)return
    const small=handlers.small(phone(stage)),knob=!data.draw&&!handlers.docked()&&stage.project(...card(),spot)
    // The value levels stand just left of the range: the flag starts right of them.
    const levels=stage.project(-d.L/2-.36,yOf(view.top),zf(),edge)
    const place=leanFor(n>1?(selected-1)/(n-1):.5,at,knob||null,small,stage.width,(a,b)=>handlers.roof(small,a,b),levels?levels[0]+8:4)
    // The tag rises clear of the run under its whole width, so it never
    // covers the line it reads (signals-shape.js liftOver).
    const w=!small?TAG.wide.w:stage.width<360?TAG.narrow.w:TAG.small.w
    place.lift=liftOver(place,at,w,highest)
    tagTop=place.top
    handlers.lean(place)
  }
  let tagTop=0
  // The run's highest screen y between screen x a and b: the exits whose
  // places fall there, at the chosen ridge's face.
  const ends=[0,0],peak=[0,0]
  function highest(a,b){
    const n=data.n,p0=stage.project(x(0),scale.plate,zf(),ends)
    if(!p0)return Infinity
    const x0=p0[0],p1=stage.project(x(n),scale.plate,zf(),ends)
    if(!p1||p1[0]===x0)return Infinity
    const per=(p1[0]-x0)/n,i0=Math.max(0,Math.floor((Math.min(a,b)-x0)/per)),i1=Math.min(n,Math.ceil((Math.max(a,b)-x0)/per))
    let top=-Infinity
    for(let i=i0;i<=i1;i++)top=Math.max(top,show.gross[i],show.net[i])
    if(top===-Infinity)return Infinity
    const at=stage.project(x(Math.min(n,Math.max(0,selected))),yOf(Math.max(0,top)),zf(),peak)
    return at?at[1]:Infinity
  }
  function label(force){
    if(!data||!axes)return
    // The levels move only when the round scale or the dates do, not on every cost step.
    const depth=view.depth,small=handlers.small(d.compact)
    // A sampled ridge stands where the chosen one, at its spread, does not hide it.
    const drawn=v=>v===data.chosen||!hidden(v,czGoal)
    const key=[data.n,data.draw,view.bottom,view.top,view.step,data.t[1],data.t[data.n],d.compact,small,open,depth?depth.rows.map(r=>r.final.toFixed(2)+(drawn(r.cost)?'':'h')).join('/'):''].join()
    if(!force&&key===labelled)return
    labelled=key
    const R=v=>(v<0?'−':'')+Math.abs(+v.toPrecision(6))+'R'
    // Printed left of the chosen ridge, at the start of the line each names; they follow it in depth.
    // Depth (opened only): the sampled spreads, beside the zero sheet's right
    // edge, each at its ridge, every name with its unit and the axis titled on
    // any screen. Whole spreads stand at their ridge's final height; the
    // break-even span sits on the sheet.
    const end=v=>{const row=depth.rows.find(r=>r.cost===v);return row?yOf(row.final):scale.plate}
    // Seen from the right, the level lines' far ends reach past the sheet's
    // edge at zero: the band's name steps out beyond them.
    const out=v=>d.L/2+(!Number.isInteger(v)?(d.compact?.9:1.4):.3)
    const steps=depth?depthTicks(span.max,depth.band,drawn).map(t=>({at:[out(t.v),Number.isInteger(t.v)?end(t.v):scale.plate,zOf(t.v)],text:t.text})):[]
    // At rest every level is named. Opened, every level keeps its line and
    // zero and the two ends are named: the lines between step the same.
    const named=v=>!depth||Math.abs(v)<1e-9||Math.abs(v-view.top)<1e-9||Math.abs(v-view.bottom)<1e-9
    const most=depth?Math.round((view.top-view.bottom)/view.step)+1:d.compact?4:5
    // A phone has no room right of the depth names for their title: it stands
    // over the cheapest one, at the back.
    const above=()=>{const at=[out(0),end(0),zOf(0)],px=stage.pixels(...at);return [at[0]+px*34,at[1]+px*30,at[2]]}
    // No name stands under or against the cost card, the selected exit's flag
    // or an exit group's button: each is held 4 px wider than it is.
    const avoid=()=>pins([handlers.docked()?null:targets.knob,selected&&!handlers.veiled?.()?targets.tag:null,...targets.kinds])
    axes.set({quiet:true,avoid,value:{min:view.bottom,max:view.top,most,side:'left',format:v=>named(v)?R(v):'',at:v=>[-d.L/2-.12,yOf(v),zf()],stop:v=>[-d.L/2,yOf(v),zf()]},
      ...(steps.length?{depth:{ticks:steps,side:'right',title:{text:depth.axis==='spread'?'Spread':'Slippage',...(d.compact?{at:above()}:{})}}}:{})})
    // Printed on the panel under the lane: when the run began, ended, and one
    // day between. A phone at rest reads the date of an exit in the headline
    // while a finger holds it, so its narrow face carries no dates.
    const below=scale.low-Math.max(.06,stage.pixels(0,scale.low,front())*7)
    lanes.set({quiet:true,avoid,along:{side:'below',ticks:small&&!open?[]:dateTicks(data.t,data.n,3).map(({i,text})=>({at:[x(i),below,front()+.012],text}))}})
  }
  function fallback(){
    flat=true
    handlers.explored?.(null)
    button=null
    host.classList.remove('sp-live')
    // The flat drawing prints its own levels, depth names and dates: the 3D ones go.
    axes?.release();lanes?.release()
    axes=lanes=null
    chart=signalChart(host,targets,handlers)
    chart.focus(lit)
    if(data){chart.set(data);chart.point(selected)}
  }
  let closing=false
  function scrap(){
    floor?.release();floor=null
    closing=true
    stage?.dispose();stage=null
    closing=false
  }
  // The context came back: the slider keeps focus across the swap.
  function revive(){
    const had=host.ownerDocument.activeElement===host
    chart?.destroy();chart=null
    scrap()
    flat=false
    if(!start())fallback()
    else if(data){const keep=data,at=selected;data=null;api.set(keep);api.point(at)}
    if(had&&host.hasAttribute('tabindex'))host.focus({preventScroll:true})
  }
  const api={
    set(next){
      if(flat){data=next;chart.set(next);return}
      const first=!data,fresh=first||next.n!==data.n||next.draw!==data.draw
      const was=view.depth
      data=next
      if(button){const words=exploreWords(next.depth);if(button.getAttribute('aria-label')!==words.label)named(button,words.label,words.text)}
      open=!!stage.exploring&&!!next.depth
      view=shownDepth(next,open)
      const deeper=first||view.depth!==was
      if(first){const compact=phone(stage.width?stage:{width:host.clientWidth});d=sizes(compact,handlers.row(compact),open)}
      spanFor(next)
      if(first||!view.depth||was!==view.depth)cz=czGoal
      scale=measure(view)
      slots=laneSlots(next.trade,MOST)
      goal={net:next.net,gross:next.gross,fees:next.fees,trade:next.trade}
      if(fresh){
        show={net:Float64Array.from(next.net),gross:Float64Array.from(next.gross),fees:Float64Array.from(next.fees),trade:Float64Array.from(next.trade)}
        born=performance.now();grown=first&&!stage.still?0:1
      }
      if(first||deeper)build()
      if(first)stage.animate(step)
      if(selected>next.n)selected=next.n
      label(deeper)
      // A cost change keeps the frame: only a new run, a new chart or new ridges reframe.
      if(fresh||deeper)stage.refit(!first)
      finKey=hiddenKey()
      redraw()
      stage.invalidate()
      leanTag()
    },
    point(i){
      if(flat){selected=i;chart.point(i);return}
      if(i===selected)return
      selected=i
      push=stage.still?1:0
      dirty.pick=true
      leanTag()
      stage.invalidate(false)
      stage.synced()
    },
    synced(){if(flat)chart.synced();else stage?.synced()},
    reveal(){if(flat){chart.reveal();return}dirty.pick=true;leanTag();stage?.invalidate(false)},
    focus(key){
      if(flat){lit=key;chart.focus(key);return}
      if(key===lit)return
      lit=key
      if(!data)return
      dirty.lane=true
      stage.invalidate(false)
    },
    relabel(){if(flat)chart.relabel?.();else label(true)},
    destroy(){
      chart?.destroy()
      scrap()
      for(const item of [body.geometry,cost.geometry,edges.geometry,fins.geometry,set,marks,hero,pieces,panelGeo,capGeo,grid,zeroGeo,resin,glazed,range,film,inlay,capTone,line,rule,edgeMesh.material])item.dispose()
      host.classList.remove('sp-live')
    }
  }
  flat=!start()
  if(flat)fallback()
  return api
}

export function signalScene(host,lite,targets,handlers){
  if(!lite)return model(host,targets,handlers)
  return signalChart(host,targets,handlers)
}
