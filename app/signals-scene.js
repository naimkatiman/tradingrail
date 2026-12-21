import { createStage, ease } from './stage-kit.js'
import { paint, phone, daylight, materials, corners, blocks, block, ground } from './clay-world.js'
import { signalChart, scrubbing } from './signals-flat.js'
import { crossings, laneSlots, leanFor, dateTicks, rowButtons, LOSS, GAIN, CARD } from './signals-shape.js'
import { Mesh, MeshPhysicalMaterial, MeshStandardMaterial, BufferGeometry, BufferAttribute, DynamicDrawUsage, Color } from '../lib/three.js'

// SignalProof as one porcelain stand. On its deck the running result after
// costs is a smooth green ridge, and costs are two translucent amber strata on
// top of it (fee and slippage, then spread) whose upper edge is the result
// before costs, so the cost is the volume between the two. Below zero the
// ridge hangs red into an open niche. The front of the stand carries the
// trade lane: one row per way a trade closed, every exit a mark that rises
// for a gain and hangs for a loss from its row's zero, all on one R scale.
// One exit is selected at a time: a hairline through the ridge with a dot on
// each edge, its mark stepped forward with its cost and its plan from stop to
// target. Text states every value; the model places it.
const MOST=480
const spreadTone=new Color('#f5c063'),feeTone=new Color('#e49a2e'),lipTone=new Color('#b55f08')
const levelTone=new Color('#c3cad8'),zeroTone=new Color('#56637c')
const lift=1.14

function sizes(compact,stacked=compact){
  // World units. A phone gets a taller stand, so the whole run fills half the screen.
  const L=compact?12:16,rise=compact?12.8:6.4,lane=compact?4.6:2.5
  // gut: the wall's left margin, where the value levels are printed on the
  // stand itself. col: a wide screen's right column, where the cost card and
  // the exit groups stand on the stand instead of hanging past its edge.
  // Under 1000 px the cost control sits in the bar and the groups in a row
  // under the lane, so the stand has no right column.
  // The ridge stands close in front of the wall, so a level read off the
  // wall's grid agrees with the ridge's front edge.
  const back=-1.1,wall=.13,zb=back+wall+.05
  return {compact,stacked,L,rise,lane,gap:compact?.62:.5,below:compact||stacked?1.0:.8,side:L/2+.45,gut:compact?2.2:1.25,col:stacked?0:5.4,
    zb,zf:zb+.5,back,front:.78,wall,out:.07}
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

function model(host,targets,handlers){
  const {porcelain}=materials()
  // Row zero lines: a quiet slate, so three rows do not read as three heavy rules.
  const line=new MeshStandardMaterial({color:'#56637c',roughness:.6,metalness:0})
  const rough=corners(3),fine=corners(6)
  // The data is glazed, not grained: a clay grain on the ridge's top edge read
  // as a lumpy, melted line where the exact value must be crisp.
  const glazed=new MeshPhysicalMaterial({vertexColors:true,roughness:.5,metalness:0,clearcoat:.35,clearcoatRoughness:.35,envMapIntensity:.8})
  // Two strata in one translucent layer: dense enough that the green under it
  // does not print through as a second stepped band, light enough to read as
  // something taken off the top.
  const resin=new MeshPhysicalMaterial({vertexColors:true,transparent:true,opacity:.86,roughness:.42,metalness:0,clearcoat:0,
    envMapIntensity:.7,emissive:'#d07a10',emissiveIntensity:.1,depthWrite:false})
  const inlay=new MeshStandardMaterial({color:'#e3e7ef',roughness:.9,metalness:0})
  const capTone=new MeshStandardMaterial({color:'#f0a83a',roughness:.45,metalness:0,emissive:'#d07a10',emissiveIntensity:.12})
  const body=sheet(8000),cost=sheet(8000),edges=sheet(6000)
  const set=blocks(fine,10),marks=blocks(rough,MOST),hero=blocks(fine,12),pieces=blocks(rough,8)
  const bodyMesh=new Mesh(body.geometry,glazed),costMesh=new Mesh(cost.geometry,resin),edgeMesh=new Mesh(edges.geometry,new MeshStandardMaterial({vertexColors:true,roughness:.45,metalness:0}))
  const setMesh=new Mesh(set,porcelain),markMesh=new Mesh(marks,glazed),heroMesh=new Mesh(hero,glazed),pieceMesh=new Mesh(pieces,line)
  // Level lines: a quiet slate, the zero line darker, matte so they never glint.
  const rule=new MeshStandardMaterial({vertexColors:true,roughness:.85,metalness:0})
  const panelGeo=blocks(rough,4),panelMesh=new Mesh(panelGeo,inlay),capGeo=blocks(fine,1),capMesh=new Mesh(capGeo,capTone),grid=blocks(rough,12),gridMesh=new Mesh(grid,rule)
  const meshes=[bodyMesh,costMesh,edgeMesh,setMesh,markMesh,heroMesh,pieceMesh,panelMesh,capMesh,gridMesh]
  // Only the stand casts: a shadow of the ridge, the marks or the selection
  // would read as another series (a ghost behind the selected mark did).
  // The stand casts onto the ground only: a drawdown's plate at the top would
  // otherwise throw a wall-high grey band behind the fall.
  for(const mesh of meshes){mesh.castShadow=mesh===setMesh;mesh.receiveShadow=mesh!==setMesh;mesh.frustumCulled=false}
  costMesh.renderOrder=2
  let stage=null,d=sizes(false),data=null,flat=false,chart=null,born=0,grown=1,selected=0,push=0,floor=null,slots=[]
  let show={net:null,gross:null,fees:null,trade:null},goal=null,scale={s:1,plate:0,sl:1,rows:[],low:0}
  const none={hx:0},box={x:0,y:0,z:0,hx:0,hy:0,hz:0,r:1,g:1,b:1}
  const x=i=>-d.L/2+(data&&data.n?i/data.n:0)*d.L
  const gain=new Color(GAIN.mark),loss=new Color(LOSS.mark)
  const tint=(c,k)=>({r:Math.min(1,c.r*k),g:Math.min(1,c.g*k),b:Math.min(1,c.b*k)})
  const mix=(c,to,k)=>{const o=new Color(to);return {r:c.r+(o.r-c.r)*k,g:c.g+(o.g-c.g)*k,b:c.b+(o.b-c.b)*k}}
  let lit=null

  // The scale: the ridge always fills the stand's height from its lowest
  // round level to its highest, and zero is the plate. The lane's rows share
  // one R scale and stack from the lane's top.
  function measure(m){
    const span=(m.top-m.bottom)||1,s=d.rise/span
    const sl=d.lane/m.rows.span,top=-d.gap
    const rows=m.rows.rows.map(r=>({key:r.key,top:top-r.top*sl,zero:top-r.zero*sl,bottom:top-r.bottom*sl}))
    const row={}
    rows.forEach((r,k)=>{row[r.key]=k})
    return {s,plate:-m.bottom*s,sl,rows,row,low:top-d.lane}
  }
  const yOf=v=>scale.plate+v*scale.s
  const rowOf=i=>scale.rows[scale.row[data.kind[i]]]||scale.rows[0]
  const laneY=(v,i)=>rowOf(i).zero+v*scale.sl

  function build(){
    floor?.release()
    const base=-(d.gap+d.lane+d.below)
    floor=ground(stage,{boxes:[[-d.side-d.gut,base,d.back,d.side+d.col,0,d.front],[-d.L/2-.3-d.gut,0,d.back,d.L/2+.3+d.col,d.rise+.18,d.back+d.wall]],level:base})
  }
  function drawRidge(){
    const n=data.n,net=show.net,gross=show.gross,fees=show.fees,zf=d.zf,zb=d.zb,draw=data.draw
    body.reset();cost.reset();edges.reset()
    if(!n){body.done();cost.done();edges.done();return}
    const ny=new Float64Array(n+1),gy=new Float64Array(n+1),fy=new Float64Array(n+1),dn=new Float64Array(n+1)
    for(let i=0;i<=n;i++){ny[i]=net[i]*scale.s;gy[i]=gross[i]*scale.s;fy[i]=fees[i]*scale.s}
    slopes(ny,x,n,dn)
    const p0=scale.plate,count=Math.min(n,Math.ceil(grown*n)),sink=draw?0:(zf-zb)*.3
    const up=(k,sign)=>{const l=Math.hypot(k,1);return [-k/l*sign,1/l*sign,0]}
    // Net body: front, back and the smooth upper (or, under zero, lower) surface.
    for(const [xa,ya,xb,yb] of crossings(Array.from(ny.subarray(0,count+1)),x)){
      const sign=(ya+yb)>=0?1:-1,col=sign>0?gain:loss,ia=Math.round((xa+d.L/2)/d.L*n),ib=Math.round((xb+d.L/2)/d.L*n)
      const na=up(dn[Math.min(n,ia)],sign),nb=up(dn[Math.min(n,ib)],sign)
      // Under zero the profile runs below its base, so the winding flips to keep the front face facing out.
      // Above zero the upper surface falls away toward the back, so from the
      // resting camera it never shows over the front edge: where costs are
      // thin a level roof peeked above the line before costs and read as a
      // result after costs higher than the result before them.
      const ra=sign>0?Math.max(0,ya-sink):ya,rb=sign>0?Math.max(0,yb-sink):yb
      const face=[[xa,p0,zf,0,0,1],[xb,p0,zf,0,0,1],[xb,p0+yb,zf,0,0,1],[xa,p0+ya,zf,0,0,1]]
      const rear=[[xb,p0,zb,0,0,-1],[xa,p0,zb,0,0,-1],[xa,p0+ra,zb,0,0,-1],[xb,p0+rb,zb,0,0,-1]]
      // The face darkens toward the plate it stands on, so the ridge reads as
      // a lit form rising off the zero line rather than a flat cut-out. Every
      // column has the same tone at its top edge, so no value is shaded.
      const base=tint(col,.8),peak=tint(col,1.04)
      if(sign>0){body.quad(...face,[base,base,peak,peak]);body.quad(...rear,col)}
      else{body.quad(face[3],face[2],face[1],face[0],[peak,peak,base,base]);body.quad(rear[3],rear[2],rear[1],rear[0],col)}
      const top=[[xa,p0+ya,zf,...na],[xb,p0+yb,zf,...nb],[xb,p0+rb,zb,...nb],[xa,p0+ra,zb,...na]]
      if(sign>0)body.quad(...top,tint(col,1.08))
      else body.quad(top[3],top[2],top[1],top[0],tint(col,.92))
    }
    const xe=x(count),ye=ny[count]
    if(Math.abs(ye)>1e-4){
      const col=ye>0?gain:loss,lo=Math.min(p0,p0+ye),hi=Math.max(p0,p0+ye),back=ye>0?p0+Math.max(0,ye-sink):hi
      body.quad([xe,lo,zf,1,0,0],[xe,lo,zb,1,0,0],[xe,back,zb,1,0,0],[xe,hi,zf,1,0,0],tint(col,.9))
    }
    body.done()
    // Cost: the volume between after and before costs, open underneath: fee
    // and slippage next to the result after costs, the spread above it, and a
    // crisp lip along the top edge (the result before costs).
    const wide=stage.pixels(0,p0,zf)
    if(!draw){
      const z=zf+.003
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
        edges.quad([xa,ga-h,zf+.006,0,0,1],[xb,gb-h,zf+.006,0,0,1],[xb,gb,zf+.006,0,0,1],[xa,ga,zf+.006,0,0,1],lipTone)
      }
      // A finer seam where after costs meets the cost layer.
      const k=Math.max(.012,wide*1.1),netCol=new Color(GAIN.edge)
      for(let i=0;i<count;i++){
        const xa=x(i),xb=x(i+1),na=p0+ny[i],nb=p0+ny[i+1]
        edges.quad([xa,na-k,zf+.005,0,0,1],[xb,nb-k,zf+.005,0,0,1],[xb,nb+k*.4,zf+.005,0,0,1],[xa,na+k*.4,zf+.005,0,0,1],netCol)
      }
    }
    cost.done();edges.done()
  }
  function part(geo,tpl,slot,x0,y0,z0,x1,y1,z1,fillet,col){
    if(x1-x0<.001||y1-y0<.001){block(geo,tpl,slot,none,0);return}
    box.x=(x0+x1)/2;box.y=(y0+y1)/2;box.z=(z0+z1)/2;box.hx=(x1-x0)/2;box.hy=(y1-y0)/2;box.hz=(z1-z0)/2
    box.r=col?.r??1;box.g=col?.g??1;box.b=col?.b??1
    block(geo,tpl,slot,box,fillet)
  }
  function drawSet(){
    const base=-(d.gap+d.lane+d.below),L=d.L,open=scale.plate>.01
    part(set,fine,0,-d.side-d.gut,base,d.back,d.side+d.col,0,d.front,.08)
    part(set,fine,1,-L/2-.3-d.gut,0,d.back,L/2+.3+d.col,d.rise+.18,d.back+d.wall,.04)
    // The plate at zero, on two posts, when the ridge has anything under zero.
    part(set,fine,2,-L/2-.3,scale.plate-.035,d.zb-.12,L/2+.3,open?scale.plate+.0:0,d.zf+.12,.02)
    part(set,fine,3,-L/2-.3,0,d.zb-.12,-L/2-.12,open?scale.plate:0,d.zf+.12,.02)
    part(set,fine,4,L/2+.12,0,d.zb-.12,L/2+.3,open?scale.plate:0,d.zf+.12,.02)
    // Lane: one recessed panel per row across the front, each with its zero line.
    const zt=Math.max(.008,stage.pixels(0,-d.gap,d.front)*.55),pad=Math.max(.06,stage.pixels(0,-d.gap,d.front)*4)
    for(let k=0;k<4;k++){
      const r=scale.rows[k]
      if(!r){block(panelGeo,rough,k,none,0);block(pieces,rough,k,none,0);continue}
      part(panelGeo,rough,k,-L/2-.2,r.bottom-pad,d.front,L/2+.2,r.top+pad,d.front+.012,.04)
      part(pieces,rough,k,-L/2-.2,r.zero-zt,d.front+.012,L/2+.2,r.zero+zt,d.front+.018,.004)
    }
    // Level lines, one per numbered level, in the plane of the ridge's front
    // edge (just behind it, so the ridge covers them where it stands higher):
    // a label, its line and the value it names are read at one depth. They
    // run from the label to the last exit and no further.
    let k=0
    for(let v=data.bottom;v<=data.top+1e-9&&k<12;v+=data.step){
      const y=yOf(v),h=Math.max(.006,stage.pixels(0,y,d.zf)*(Math.abs(v)<1e-9?.75:.5))
      part(grid,rough,k++,-L/2-.12,y-h,d.zf-.016,L/2,y+h,d.zf-.01,.002,Math.abs(v)<1e-9?zeroTone:levelTone)
    }
    while(k<12)block(grid,rough,k++,none,0)
  }
  // Lane marks: a gain rises, a loss hangs, each in its own row, so how a
  // trade closed reads from its row. A lit group keeps its colour, the rest fade.
  const faded={gain:mix(gain,'#e3e7ee',.72),loss:mix(loss,'#e3e7ee',.72)}
  function drawLane(){
    const n=data.n,trade=show.trade,front=d.front+.012,pitch=d.L/Math.max(1,n)
    // Under about 1.6 px per exit the marks are allowed to touch and read as a band.
    const dense=pitch/stage.pixels(0,-d.gap,front)<1.6
    let k=0
    for(const i of slots){
      if(k>=MOST)break
      if(i+1>grown*n+1e-9){block(marks,rough,k++,none,0);continue}
      const r=rowOf(i),xc=x(i+1),least=stage.atLeast(.001,xc,r.zero,front,1.25)
      // Every mark has the same width: its row says how the trade closed. A
      // time exit drawn half as wide went under a pixel on a phone and read as noise.
      const v=trade[i],full=dense?Math.max(pitch*.5,least):Math.min(pitch*.4,Math.max(pitch*.3,least)),y0=r.zero,y1=laneY(v,i)
      const hx=full,dim=lit&&data.kind[i]!==lit
      const lo=Math.min(y0,y1),hi=Math.max(y0,y1,lo+.01)
      part(marks,rough,k++,xc-hx,lo,front,xc+hx,hi,front+d.out,Math.min(hx*.6,.02),v>=0?(dim?faded.gain:gain):(dim?faded.loss:loss))
    }
    // Draw and upload only the slots in use.
    marks.setDrawRange(0,k*rough.index.length)
    for(const name of ['position','color']){const a=marks.getAttribute(name);a.clearUpdateRanges();a.addUpdateRange(0,Math.max(1,k)*rough.count*3);a.needsUpdate=true}
  }
  // The selected exit: a hairline through the ridge and the lane with a dot on
  // each edge, its mark forward and lit, and its own path: stop, entry,
  // target, and its cost from after to before costs.
  function drawPick(){
    const i=selected,n=data.n
    for(let k=0;k<12;k++)block(hero,fine,k,none,0)
    block(capGeo,fine,0,none,0)
    if(!i||!n||i>grown*n+1e-9||handlers.veiled?.())return
    const xc=x(i),net=show.net[i],gross=show.gross[i],top=yOf(Math.max(0,gross,net))
    const px=stage.pixels(xc,top,d.zf),hair=Math.max(.006,px*.75)
    // Hairline: from the deck to just above the higher edge, then on through the lane.
    part(hero,fine,0,xc-hair,Math.min(scale.plate,yOf(net)),d.zf+.012,xc+hair,top+px*14,d.zf+.02,.003,paint.cord)
    part(hero,fine,1,xc-hair,scale.low-px*4,d.front+.03,xc+hair,-d.gap+px*4,d.front+.038,.003,paint.cord)
    // A dot on the result after costs and one on the result before costs.
    // Coins, not beads: flat on the face, so no occlusion halo prints round them.
    const dot=px*4.5,thin=Math.max(.012,px*1.2)
    part(hero,fine,2,xc-dot,yOf(net)-dot,d.zf+.012,xc+dot,yOf(net)+dot,d.zf+.012+thin,dot*.96,net>=0?tint(gain,.8):tint(loss,.86))
    if(!data.draw&&gross-net>1e-4)part(hero,fine,3,xc-dot,yOf(gross)-dot,d.zf+.012,xc+dot,yOf(gross)+dot,d.zf+.012+thin,dot*.96,lipTone)
    // The selected mark steps forward only a little: a deep step printed an occlusion smear on the panel.
    const v=data.trade[i-1],g=data.tradeGross[i-1],r=rowOf(i-1),front=d.front+.012+push*.03,deep=front+d.out*1.1
    const col=v>=0?gain:loss,bright=tint(col,lift),hx=Math.max(d.L/n*.42,px*3.5)
    const y0=r.zero,y1=laneY(v,i-1)
    // The trade itself, stepped forward: its result bar from entry (the row's
    // zero) with the cost an amber cap from after to before costs, and beside
    // it its plan: a rod from stop to target, a red foot at the stop, a green
    // head at the target and a dark tick at the entry.
    const stop=data.stop[i-1],target=data.target[i-1],clip=y=>Math.max(scale.low-px*3,Math.min(-d.gap+px*3,y))
    const known=Number.isFinite(stop)&&Number.isFinite(target)
    part(hero,fine,4,xc-hx-px,Math.min(y0,y1)-px,d.front+.012,xc+hx+px,Math.max(y0,y1,Math.min(y0,y1)+.012)+px,deep-.004,.02,paint.cord)
    part(hero,fine,5,xc-hx,Math.min(y0,y1),front,xc+hx,Math.max(y0,y1,Math.min(y0,y1)+.012),deep,.02,bright)
    if(Math.abs(g-v)>1e-4)part(capGeo,fine,0,xc-hx,Math.min(laneY(g,i-1),y1),front,xc+hx,Math.max(laneY(g,i-1),y1),deep+.004,.012)
    // The plan stands right of the bar, or left of it where the right would leave the lane panel.
    const arm=px*4,rim=d.L/2+.2,right=xc+hx+px*5
    // The plan lies flat on the panel face (a raised rod printed a grey smear beside the bar).
    const t=Math.max(.01,px*1.1),rod=right+arm>rim-px*2?xc-hx-px*5:right,face=d.front+.012+thin
    if(known){
      const a=clip(laneY(Math.min(stop,target),i-1)),b=clip(laneY(Math.max(stop,target),i-1)),z0=d.front+.013
      part(hero,fine,6,rod-Math.max(.005,px*.6),a,z0,rod+Math.max(.005,px*.6),b,face,.002,paint.cord)
      part(hero,fine,7,rod-arm,clip(laneY(stop,i-1))-t,z0,rod+arm,clip(laneY(stop,i-1))+t,face+.002,.004,tint(loss,.9))
      part(hero,fine,8,rod-arm,clip(laneY(target,i-1))-t,z0,rod+arm,clip(laneY(target,i-1))+t,face+.002,.004,tint(gain,.8))
      part(hero,fine,9,rod-arm*.7,y0-t*.8,z0,rod+arm*.7,y0+t*.8,face+.002,.003,paint.cord)
    }
  }
  const dirty={ridge:true,set:true,lane:true,pick:true}
  const touch=(...list)=>{for(const g of list){g.getAttribute('position').needsUpdate=true;g.getAttribute('color').needsUpdate=true}}
  function draw(){
    if(dirty.ridge)drawRidge()
    if(dirty.set){drawSet();touch(set,panelGeo,pieces,grid)}
    if(dirty.lane)drawLane()
    if(dirty.pick){drawPick();touch(hero,capGeo)}
    dirty.ridge=dirty.set=dirty.lane=dirty.pick=false
  }
  const redraw=()=>{dirty.ridge=dirty.set=dirty.lane=dirty.pick=true}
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
    if(grown<1){grown=snap?1:Math.min(1,(time-born)/900);moving=true;dirty.ridge=dirty.lane=dirty.pick=true}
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
    for(let i=0;i<n;i++)show.trade[i]=reach(show.trade[i],goal.trade[i],12,.001)
    if(moving)dirty.lane=dirty.pick=true
    was=was||moving;moving=false
    push=reach(push,1,14)
    if(moving)dirty.pick=true
    draw()
    leanTag()
    return was||moving
  }
  // The resting camera frames the whole run between the headline and the bar
  // and never moves while a selection changes.
  const home=size=>{
    const compact=phone(size)
    const inset=handlers.inset(size,compact,stage?.exploring)
    // A phone's stand takes the shape of the room it has: tall on a tall
    // screen, lower and wider on a short one, so it always fills the width.
    const stacked=handlers.row(compact)
    let next=compact===d.compact&&stacked===d.stacked?d:sizes(compact,stacked)
    if(compact&&!stage?.exploring){
      const w=size.width-inset.left-inset.right,h=size.height-inset.top-inset.bottom
      const fit=w>40&&h>40?(next.L+.9)*h/w*.98-(next.gap+next.lane+next.below+.3):next.rise
      const rise=Math.max(6.4,Math.min(18,fit))
      if(Math.abs(rise-next.rise)>.2)next={...next,rise}
    }
    // The cost card keeps its size in pixels, so the right column is as wide
    // as the card needs at this scale (wider on a 1024 px screen than at 1440).
    // The dates under the lane keep their size too, so the face below the
    // lane is tall enough to hold them on any screen.
    if(!compact&&!stage?.exploring){
      const w=size.width-inset.left-inset.right,h=size.height-inset.top-inset.bottom,dated=!handlers.small(false)
      const least=stacked?1:.8
      let col=next.col,below=next.below
      for(let k=0;k<3;k++){
        const unit=Math.max(1,Math.min(w/(next.L+next.gut+col+.9),h/(next.rise+next.gap+next.lane+below+1.2)))
        if(!stacked)col=Math.max(4.5,(CARD.w+54)/unit)
        below=dated?Math.max(least,44/unit):least
      }
      if(Math.abs(col-next.col)>.15||Math.abs(below-next.below)>.05)next={...next,col,below}
    }
    if(next!==d){d=next;if(stage&&data){scale=measure(data);build();label(true)}}
    // A new resting camera changes how many pixels a world unit covers.
    redraw()
    const base=-(d.gap+d.lane+d.below)
    // Square to the stand: a turned camera skewed the plinth and pulled the
    // levels off the lines they name. The low elevation keeps the deck and the
    // depth of the strata readable without bending a comparison.
    return {azimuth:0,elevation:compact?.13:.15,box:[[-d.side-d.gut,base,d.back],[d.side+d.col,d.rise+.3,d.front+.2]],inset}
  }
  function start(){
    stage=createStage(host,{
      look:{...daylight,keyRise:.07,sunPower:6.2,fillPower:.75},
      home,
      scrub:{...scrubbing(handlers,()=>data?.n||0,(p,event)=>handlers.hover(p,event),()=>{
        const at=selected?stage.project(x(selected),yOf(Math.max(0,show.gross[selected],show.net[selected]))+.3,d.zf,[0,0]):null
        return at
      }),
      axis:()=>{const n=data?.n||1;return [[x(Math.min(1,n)),0,d.front],[x(n),0,d.front]]},
      relay:targets.relay},
      explore:{label:'Explore the result in 3D',lift:true},
      lost(){fallback()},
      restored(){if(flat)revive()}
    })
    if(!stage)return false
    const leave=stage.dispose
    // Another view that borrows the shared renderer disposes this stage first.
    stage.dispose=()=>{leave();if(!closing)handlers.gone?.()}
    labelled=''
    stage.add(...meshes)
    anchors()
    host.classList.add('sp-live')
    handlers.flat?.(false)
    return true
  }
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
      out.set(x(selected),yOf(Math.max(0,show.gross[selected],show.net[selected])),d.zf);return true
    },wide)
    // The exit groups: on a wide screen each stands at the right end of its
    // own row; on a phone they share one row under the lane.
    kinds.forEach((node,k)=>stage.anchor(node,out=>{
      const r=scale.rows[k]
      if(!data?.n||!r)return false
      if(handlers.row(phone(stage))){out.set((d.col-d.gut)/2,-(d.gap+d.lane+d.below),d.front);return true}
      // Rows shorter than a button (a small window) fan the buttons apart.
      out.set(d.L/2+.2,rowButtons(scale.rows,stage.pixels(d.L/2,scale.low,d.front)*46)[k],d.front+.012)
      return true
    },()=>{
      // A phone's row is clamped as one, so its buttons never part.
      if(!handlers.row(phone(stage)))return [0,0,0,0]
      const h=handlers.half()+8
      return [0,h+(handlers.aside?.()||0),0,h+(handlers.lead?.()||0)]
    }))
    // Each row's swatch, centred in the stand's left margin and on its row
    // (the target and stop rows meet at their zero lines).
    rows.forEach((node,k)=>stage.anchor(node,out=>{
      const r=scale.rows[k]
      if(!data?.n||!r)return false
      out.set(-d.L/2-.33-d.gut/2,(r.top+r.bottom)/2,d.front+.012);return true
    }))
    stage.anchor(knob,out=>{
      if(!data?.n||data.draw)return false
      out.set(...card());return true
    })
    axes=stage.axes();lanes=stage.axes()
  }
  let labelled=''
  // The cost card's top-left corner: on the right column, level with the top
  // value line, at least 30 px right of the run's last point so a tag leaning
  // left from it (its stem 24 px from its right end) clears the card.
  const card=()=>[d.L/2+Math.max(.6,stage.pixels(d.L/2,yOf(data.top),d.zf)*30),yOf(data.top),d.zf]
  // Which way the flag leans, worked out when the selection or the frame
  // changes, never per drawn frame.
  const foot=[0,0],spot=[0,0],edge=[0,0]
  function leanTag(){
    if(flat||!stage||!data?.n||!selected)return
    const n=data.n,at=stage.project(x(selected),yOf(Math.max(0,show.gross[selected],show.net[selected])),d.zf,foot)
    if(!at)return
    const small=handlers.small(phone(stage)),knob=!data.draw&&!handlers.docked()&&stage.project(...card(),spot)
    // The value levels stand just left of the stand: the flag starts right of them.
    const levels=stage.project(-d.L/2-.36,yOf(data.top),d.zf,edge)
    const place=leanFor(n>1?(selected-1)/(n-1):.5,at,knob||null,small,stage.width,(a,b)=>handlers.roof(small,a,b),levels?levels[0]+8:4)
    tagTop=place.top
    handlers.lean(place)
  }
  let tagTop=0
  function label(force){
    if(!data||!axes)return
    // The levels move only when the round scale or the dates do, not on every cost step.
    const key=[data.n,data.draw,data.bottom,data.top,data.step,data.t[1],data.t[data.n],d.compact].join()
    if(!force&&key===labelled)return
    labelled=key
    const R=v=>(v<0?'−':'')+Math.abs(+v.toPrecision(6))+'R'
    // Printed on the wall's left margin, at the start of the line each names.
    axes.set({value:{min:data.bottom,max:data.top,most:d.compact?4:5,side:'left',format:R,at:v=>[-d.L/2-.12,yOf(v),d.zf],stop:v=>[-d.L/2,yOf(v),d.zf]}})
    // Printed on the stand's face under the lane: when the run began, ended,
    // and one day between. A phone reads the date of an exit in the headline
    // while a finger holds it, so its narrow face carries no dates.
    const below=scale.low-Math.max(.06,stage.pixels(0,scale.low,d.front)*7)
    lanes.set({along:{side:'below',ticks:handlers.small(d.compact)?[]:dateTicks(data.t,data.n,3).map(({i,text})=>({at:[x(i),below,d.front+.012],text}))}})
  }
  function fallback(){
    flat=true
    host.classList.remove('sp-live')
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
      data=next
      if(first){const compact=phone(stage.width?stage:{width:host.clientWidth});d=sizes(compact,handlers.row(compact))}
      scale=measure(next)
      slots=laneSlots(next.trade,MOST)
      goal={net:next.net,gross:next.gross,fees:next.fees,trade:next.trade}
      if(fresh){
        show={net:Float64Array.from(next.net),gross:Float64Array.from(next.gross),fees:Float64Array.from(next.fees),trade:Float64Array.from(next.trade)}
        born=performance.now();grown=first&&!stage.still?0:1
      }
      if(first){build();stage.animate(step)}
      if(selected>next.n)selected=next.n
      label()
      // A cost change keeps the frame: only a new run or a new chart reframes.
      if(fresh)stage.refit(!first)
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
      for(const item of [body.geometry,cost.geometry,edges.geometry,set,marks,hero,pieces,panelGeo,capGeo,grid,resin,glazed,inlay,capTone,line,rule,edgeMesh.material])item.dispose()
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
