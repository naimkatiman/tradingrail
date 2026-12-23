import { createStage, ease } from './stage-kit.js'
import { phone, daylight, materials, ground, ClayMaterial } from './clay-world.js'
import { BufferGeometry, BufferAttribute, DynamicDrawUsage, Mesh, MeshStandardMaterial, SphereGeometry, CylinderGeometry, Color, Vector2, Raycaster, DoubleSide } from '../lib/three.js'
import { flatBoard } from './lab-flat.js'
import { mapLabels, mapSpec, join, floorLevel } from './lab-labels.js'
import { markScrub, heldChip } from './lab-gesture.js'

// The cost map as a block of clay cut from the data. Spread cost runs left
// to right, entry delay from the front (none) to the back, and height is the
// average result per signal in R on one linear scale: the block stands on a
// round R level, so every wall is a cut through the results with its levels
// engraved and the front one numbered. Green ground makes money, terracotta
// ground loses it, and the white line between them is break-even. Each
// measured delay is a rib across the ground, so the rows read as profiles one
// behind another. The marker is the costs being tested: a cobalt pin whose row
// and column are drawn on the surface and down the walls to the axes. Text
// states every value; this places it.
const S=10,PIN=.62
// Footprint, height of the whole result span and camera pitch per screen. A
// low pitch shows the relief in silhouette; the front stays square to the
// camera, so the no-delay cut reads as an exact profile.
// A landscape phone fits the map beside the reading: a narrower block, so it
// stands taller. A short phone gets a shallower one, so it is fitted by its
// width and the tags that name the ground still fit on it.
const low=size=>size.width>size.height*1.5&&size.height<520
const frame=size=>phone(size)?{W:7.2,D:size.height<700?9:12,span:3.6,tilt:.5,turn:0,pin:1.3,key:size.height<700?'p9':'p12'}
  :low(size)?{W:10,D:9,span:3.6,tilt:.5,turn:0,pin:1.3,key:'low'}:{W:13,D:9,span:4,tilt:.44,turn:0,pin:1.4,key:'wide'}
const hex=value=>new Color(value)

// Matte clay whose colour is the result: pale near zero, deeper with size,
// green above zero and terracotta below, grey where a scenario had no scored
// signal. Contours, the break-even line and the marker's cross are drawn in
// screen pixels, so they stay crisp at any distance.
class ReliefMaterial extends ClayMaterial{
  constructor(parameters){
    super(parameters)
    this.relief={reliefHigh:{value:1},reliefLow:{value:-1},markAt:{value:new Vector2(-9,-9)},
      // Both sides start saturated at zero, so the break-even line meets a
      // clear green on one side and a clear terracotta on the other.
      gainPale:{value:hex('#86c7a9')},gainMid:{value:hex('#4f9e80')},gainDeep:{value:hex('#23614c')},
      lossPale:{value:hex('#e6987a')},lossMid:{value:hex('#cc7253')},lossDeep:{value:hex('#923828')},
      inkColor:{value:hex('#1b2947')},glazeColor:{value:hex('#1a45cc')},noneColor:{value:hex('#c9ced8')}}
  }
  onBeforeCompile(shader){
    super.onBeforeCompile(shader)
    Object.assign(shader.uniforms,this.relief)
    shader.vertexShader='attribute vec4 relief;\nvarying vec4 vRelief;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvRelief=relief;')
    shader.fragmentShader=`varying vec4 vRelief;
uniform float reliefHigh,reliefLow;
uniform vec2 markAt;
uniform vec3 gainPale,gainMid,gainDeep,lossPale,lossMid,lossDeep,inkColor,glazeColor,noneColor;
`+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
float rv=vRelief.x,known=step(.999,vRelief.w);
float rg=clamp(rv/max(reliefHigh,1e-4),0.,1.),rl=clamp(rv/min(reliefLow,-1e-4),0.,1.);
vec3 rUp=mix(mix(gainPale,gainMid,smoothstep(0.,.32,rg)),gainDeep,smoothstep(.5,1.,rg));
vec3 rDown=mix(mix(lossPale,lossMid,smoothstep(0.,.3,rl)),lossDeep,smoothstep(.5,1.,rl));
vec3 rTone=rv>=0.?rUp:rDown;
// Each measured delay is a rib across the ground: an ink hairline whose
// shape is that row's profile, numbered on the delay axis. Measured
// columns are fainter, tying the ground to the cost ticks.
vec2 gq=vRelief.yz,gw=max(fwidth(gq),vec2(1e-4));
vec2 gl=1.-smoothstep(.45,1.25,abs(fract(gq+.5)-.5)/gw);
rTone=mix(rTone,inkColor,known*(.07*gl.x+.3*gl.y));
// The break-even line is centred on zero, its white core cased in ink: the
// zero level is continuous across the facets, so the line stays one smooth
// curve where the ground is steep (an offset from it stepped at every facet).
float rd=abs(rv/max(fwidth(rv),1e-6));
float rCase=known*(1.-smoothstep(2.2,3.,rd)),rCore=known*(1.-smoothstep(.9,1.6,rd));
rTone=mix(rTone,inkColor,rCase);
rTone=mix(rTone,vec3(1.),rCore);
float rdu=abs(vRelief.y-markAt.x)/max(fwidth(vRelief.y),1e-5),rdv=abs(vRelief.z-markAt.y)/max(fwidth(vRelief.z),1e-5);
rTone=mix(rTone,glazeColor,.88*(1.-smoothstep(.55,1.35,min(rdu,rdv))));
rTone=mix(noneColor,rTone,max(known,.0));
// Colour is the result alone; light and shade come from the key on the form.
diffuseColor.rgb=rTone;`).replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(.42)*rCore;')
  }
  customProgramCacheKey(){return 'lab-relief'}
}

// The walls of the relief: plain pale clay with a thin groove at zero all
// round, tinted toward gain between zero and the surface, and the marker's
// row and column running down them to the axes.
class WallMaterial extends MeshStandardMaterial{
  constructor(parameters){
    super(parameters)
    this.wall={wallScale:{value:1},wallHigh:{value:1},wallLevel:{value:1},gainTint:{value:hex("#4f9e80")},markX:{value:-99},markZ:{value:-99},inkColor:{value:hex('#1b2947')},glazeColor:{value:hex('#1a45cc')}}
  }
  onBeforeCompile(shader){
    Object.assign(shader.uniforms,this.wall)
    shader.vertexShader='attribute float side,top;\nvarying vec3 vWall;\nvarying float vSide,vTop;\n'+shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nvWall=(modelMatrix*vec4(transformed,1.)).xyz;vSide=side;vTop=top;')
    shader.fragmentShader='varying vec3 vWall;\nvarying float vSide,vTop;\nuniform float markX,markZ,wallScale,wallHigh,wallLevel;\nuniform vec3 inkColor,glazeColor,gainTint;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
float wy=vWall.y;
float wr=wy/wallScale;
// The cut through ground that makes money is tinted like it, deeper with height.
// Strongest just under the surface edge, so the cut reads as the same clay as the ground above it.
vec3 wTone=mix(diffuseColor.rgb,gainTint,step(0.,wy)*step(wy,vTop)*min(.9,.4+.34*clamp(wr/max(wallHigh,1e-4),0.,1.)+.22*(1.-smoothstep(0.,.3,vTop-wy))));
// Engraved result levels, numbered beside the wall, and the groove at zero.
float wq=wy/wallLevel,ww=max(fwidth(wq),1e-4);
wTone=mix(wTone,inkColor,.16*step(wy,vTop+.001)*(1.-smoothstep(.4,1.2,abs(fract(wq+.5)-.5)/ww)));
wTone=mix(wTone,inkColor,.6*(1.-smoothstep(.6,1.4,abs(wy)/max(fwidth(wy),1e-6))));
float wa=vSide<.5?vWall.x:vWall.z,wm=vSide<.5?markX:markZ;
wTone=mix(wTone,glazeColor,.88*(1.-smoothstep(.55,1.35,abs(wa-wm)/max(fwidth(wa),1e-6))));
// A lit lip two pixels deep runs under the surface edge, so the cut and the
// ground read as one solid; the key models the rest.
float wLip=(vTop-wy)/max(fwidth(wy),1e-6);
wTone=mix(wTone,vec3(1.),.5*step(-.5,wLip)*(1.-smoothstep(1.2,2.6,wLip)));
diffuseColor.rgb=wTone;`)
  }
  customProgramCacheKey(){return 'lab-wall'}
}

function model(host,targets,handlers){
  const {glaze,porcelain,line}=materials()
  // Satin, not gloss: a broad highlight would wash out the colours either side of break-even.
  const surface=new ReliefMaterial({roughness:.58,metalness:0})
  const walls=new WallMaterial({color:'#eceef3',roughness:.74,metalness:0,side:DoubleSide})
  const veil=new MeshStandardMaterial({color:'#ffffff',roughness:.4,metalness:0,transparent:true,opacity:.86})
  const labels=mapLabels(host)
  const body=new BufferGeometry(),sides=new BufferGeometry()
  const stem=new CylinderGeometry(.034,.034,1,12),head=new SphereGeometry(.16,32,20),bead=new SphereGeometry(.1,20,14),cap=new CylinderGeometry(.15,.15,.07,32),dot=new SphereGeometry(.06,16,12)
  stem.translate(0,.5,0)
  const meshes={
    body:new Mesh(body,surface),sides:new Mesh(sides,walls),
    stem:new Mesh(stem,glaze),head:new Mesh(head,glaze),bead:new Mesh(bead,line),
    ghostStem:new Mesh(stem,line),ghost:new Mesh(cap,porcelain),hover:new Mesh(dot,veil)
  }
  // No shadow falls on the relief or the pins: a cast shadow across the surface
  // would read as a region of the data, and the pin's lay beside it as a dark
  // blot like a second marker. The stage's VSM shadow map draws every
  // receiver into the map as a caster too, so nothing here receives either.
  for(const mesh of Object.values(meshes))mesh.frustumCulled=false
  meshes.sides.castShadow=true
  let stage=null,data=null,dims=frame({width:1440,height:900}),small=false,flat=false,chart=null,set=null
  let field=null,scale=1,floor=-1,nu=0,nv=0
  let from=null,goal=null,now=null,grow=1,gripped=0,held=false,wall=null,finger=null
  const mark={u:0,v:0,tu:0,tv:0,placed:false},view={ghost:null,bead:null,hover:null,text:null}
  let box=null,avoid=[],what=null,quiet=null
  const x=u=>(u/(field.cols-1)-.5)*dims.W
  const z=v=>(.5-v/(field.rows-1))*dims.D
  // The floor the block stands on and its soft shadow. No base under it: the
  // block's own bottom is a round R level, engraved on every wall.
  function dress(){
    set?.release()
    const f=dims,top=Math.max(floor+.2,field.value.reduce((a,b)=>a+b,0)/field.value.length*scale)
    set=ground(stage,{boxes:[[-f.W/2,floor,-f.D/2,f.W/2,top,f.D/2]],level:floor})
  }
  // Buffers for the surface and the walls of the current grid.
  function mould(){
    const {cols,rows}=field
    nu=(cols-1)*S;nv=(rows-1)*S
    const count=(nu+1)*(nv+1)
    const index=[]
    for(let b=0;b<nv;b++)for(let a=0;a<nu;a++){
      const k=b*(nu+1)+a
      index.push(k,k+1,k+nu+1,k+1,k+nu+2,k+nu+1)
    }
    body.dispose()
    body.setIndex(index)
    body.setAttribute('position',new BufferAttribute(new Float32Array(count*3),3).setUsage(DynamicDrawUsage))
    body.setAttribute('normal',new BufferAttribute(new Float32Array(count*3),3).setUsage(DynamicDrawUsage))
    body.setAttribute('relief',new BufferAttribute(new Float32Array(count*4),4))
    // Walls: front, back, left and right, a top and a bottom vertex per sample.
    const edges=[[nu,0],[nu,1],[nv,2],[nv,3]],total=edges.reduce((n,[m])=>n+(m+1)*2,0)
    const p=new Float32Array(total*3),n=new Float32Array(total*3),s=new Float32Array(total),wi=[]
    let o=0
    wall=[]
    for(const [m,kind] of edges){
      const start=o
      for(let t=0;t<=m;t++){
        const a=kind<2?t:kind===2?0:nu,b=kind<2?(kind===0?0:nv):t
        wall.push([a,b,o])
        const nx=kind===2?-1:kind===3?1:0,nz=kind===0?1:kind===1?-1:0
        for(let e=0;e<2;e++){n[(o+e)*3]=nx;n[(o+e)*3+2]=nz;s[o+e]=kind<2?0:1}
        o+=2
      }
      for(let t=0;t<m;t++){
        const k=start+t*2,flip=kind===1||kind===2
        if(flip)wi.push(k,k+2,k+1,k+1,k+2,k+3);else wi.push(k,k+1,k+2,k+1,k+3,k+2)
      }
    }
    sides.dispose()
    sides.setIndex(wi)
    sides.setAttribute('position',new BufferAttribute(p,3).setUsage(DynamicDrawUsage))
    sides.setAttribute('normal',new BufferAttribute(n,3))
    sides.setAttribute('side',new BufferAttribute(s,1))
    sides.setAttribute('top',new BufferAttribute(new Float32Array(total),1).setUsage(DynamicDrawUsage))
  }
  // Fixed per data: the result each vertex shows and how trusted it is.
  function paint(){
    const rel=body.getAttribute('relief').array
    goal=new Float32Array((nu+1)*(nv+1))
    for(let b=0;b<=nv;b++)for(let a=0;a<=nu;a++){
      const k=b*(nu+1)+a,u=a/S,v=b/S,r=field.at(u,v)
      goal[k]=r*scale
      rel[k*4]=r;rel[k*4+1]=u;rel[k*4+2]=v;rel[k*4+3]=field.trust(u,v)
    }
    body.getAttribute('relief').needsUpdate=true
    const u=surface.relief
    u.reliefHigh.value=Math.max(1e-4,field.high)
    u.reliefLow.value=Math.min(-1e-4,field.low)
    walls.wall.wallScale.value=scale
    walls.wall.wallHigh.value=Math.max(1e-4,field.high)
    const lv=data.levels||[]
    // The engraved step is the round levels' step; the floor level may sit between two.
    walls.wall.wallLevel.value=lv.length>1?(lv.at(-1).value-lv.at(-2).value)*scale:1e3
  }
  // Positions and normals of the shape on show.
  function sculpt(){
    const pos=body.getAttribute('position').array,nor=body.getAttribute('normal').array,f=dims
    const dx=f.W/nu,dz=f.D/nv,row=nu+1
    for(let b=0;b<=nv;b++)for(let a=0;a<=nu;a++){
      const k=b*row+a
      now[k]=from?from[k]+(goal[k]-from[k])*grow:goal[k]*grow
      pos[k*3]=-f.W/2+a*dx;pos[k*3+1]=now[k];pos[k*3+2]=f.D/2-b*dz
    }
    for(let b=0;b<=nv;b++)for(let a=0;a<=nu;a++){
      const k=b*row+a,a0=Math.max(0,a-1),a1=Math.min(nu,a+1),b0=Math.max(0,b-1),b1=Math.min(nv,b+1)
      const sx=(now[b*row+a1]-now[b*row+a0])/((a1-a0)*dx),sz=-(now[b1*row+a]-now[b0*row+a])/((b1-b0)*dz)
      const l=1/Math.hypot(sx,1,sz)
      nor[k*3]=-sx*l;nor[k*3+1]=l;nor[k*3+2]=-sz*l
    }
    const wp=sides.getAttribute('position').array,wt=sides.getAttribute('top').array
    for(const [a,b,o] of wall){
      const k=b*row+a,px=-f.W/2+a*dx,pz=f.D/2-b*dz
      // The wall is the cut: it rises exactly to the ground's edge.
      wp[o*3]=px;wp[o*3+1]=now[k];wp[o*3+2]=pz
      wp[o*3+3]=px;wp[o*3+4]=floor;wp[o*3+5]=pz
      wt[o]=wt[o+1]=now[k]
    }
    body.getAttribute('position').needsUpdate=true
    body.getAttribute('normal').needsUpdate=true
    sides.getAttribute('position').needsUpdate=true
    sides.getAttribute('top').needsUpdate=true
  }
  // Height on show at any grid point, bilinear between the sampled vertices.
  function at(u,v){
    if(!now)return 0
    const fu=Math.min(nu,Math.max(0,u*S)),fv=Math.min(nv,Math.max(0,v*S))
    const a=Math.min(nu-1,Math.floor(fu)),b=Math.min(nv-1,Math.floor(fv)),s=fu-a,t=fv-b,row=nu+1,k=b*row+a
    return (now[k]*(1-s)+now[k+1]*s)*(1-t)+(now[k+row]*(1-s)+now[k+row+1]*s)*t
  }
  // Everything that follows the marker, the costs in use and the pointer.
  function place(){
    // The pin grows with the map so it reads at the same size on any screen.
    const lift=gripped*.22,k=dims.pin
    const px=x(mark.u),pz=z(mark.v),py=at(mark.u,mark.v)
    // The stem never thins under two pixels, so the pin reads as one object on a phone.
    const thick=stage.atLeast(.034*k,px,py+PIN*.5,pz,2)/.034
    meshes.stem.position.set(px,py,pz)
    meshes.stem.scale.set(thick,PIN*k+lift,thick)
    meshes.head.position.set(px,py+PIN*k+lift,pz)
    // Its head stays at least 16 px across, so a small map still shows a pin to grab.
    meshes.head.scale.setScalar(stage.atLeast(.16*k,px,py+PIN*k,pz,16)/.16*(1+gripped*.14))
    surface.relief.markAt.value.set(mark.u,mark.v)
    walls.wall.markX.value=px
    walls.wall.markZ.value=pz
    const g=view.ghost
    meshes.ghost.visible=meshes.ghostStem.visible=Boolean(g)
    if(g){
      // The costs in use: a white cap on an ink stem, lower than the cobalt pin.
      const gy=at(g.u,g.v),gt=Math.max(gy,0)+PIN*.5*k,gx=x(g.u),gz=z(g.v)
      const gs=stage.atLeast(.034*.8*k,gx,gt,gz,1.6)/.034
      meshes.ghostStem.position.set(gx,gy,gz)
      meshes.ghostStem.scale.set(gs,gt-gy,gs)
      meshes.ghost.position.set(gx,gt,gz)
      meshes.ghost.scale.setScalar(k)
    }
    meshes.bead.visible=view.bead!=null
    if(view.bead!=null){meshes.bead.position.set(x(view.bead),at(view.bead,mark.v)+.02,pz);meshes.bead.scale.setScalar(k)}
    const h=view.hover
    meshes.hover.visible=Boolean(h)
    if(h)meshes.hover.position.set(x(h.u),at(h.u,h.v)+.06,z(h.v))
    stage.focus([px,py,pz])
  }
  function step(dt){
    if(!field||!goal)return false
    let moving=false
    const snap=stage.still
    const go=(value,target,speed)=>{
      const next=snap?target:ease(value,target,dt,speed)
      if(next!==target)moving=true
      return next
    }
    // The first rise lands in about a second, so the stage reaches rest (and the
    // kit compiles its at-rest shaders) before a hand is likely on the map.
    if(grow<1){grow=snap?1:ease(grow,1,dt,6,.003);if(grow<1)moving=true;sculpt()}
    mark.u=held?mark.tu:go(mark.u,mark.tu,16)
    mark.v=held?mark.tv:go(mark.v,mark.tv,16)
    gripped=go(gripped,held?1:0,14)
    place()
    return moving
  }
  // The grid point under a pointer: where its ray meets the relief on show.
  function locate(event,strict){
    if(!field||!stage)return null
    const fresh=strict||!box
    if(fresh)box=host.getBoundingClientRect()
    // A press, a drag or a tap: where the kit's reading chip will float. A hover is not one.
    if(held||event.type!=='pointermove')finger=[event.clientX-box.left,event.clientY-box.top]
    const ray=cast(event,box)
    if(!ray)return null
    const o=ray.origin,d=ray.direction,{cols,rows}=field
    if(Math.abs(d.y)<1e-6)return null
    const u=t=>((o.x+d.x*t)/dims.W+.5)*(cols-1),v=t=>(.5-(o.z+d.z*t)/dims.D)*(rows-1)
    let t=(at(mark.u,mark.v)-o.y)/d.y
    for(let k=0;k<10;k++)t+=(at(u(t),v(t))-(o.y+d.y*t))/d.y*.8
    const pu=u(t),pv=v(t),pad=.45
    if(strict&&(pu<-pad||pu>cols-1+pad||pv<-pad||pv>rows-1+pad))return null
    return {u:Math.min(cols-1,Math.max(0,pu)),v:Math.min(rows-1,Math.max(0,pv))}
  }
  // The camera ray from client coordinates and a host box read once per press.
  const ndc=new Vector2(),raycaster=new Raycaster()
  function cast(event,rect){
    if(!rect.width||!rect.height)return null
    ndc.set((event.clientX-rect.left)/rect.width*2-1,-((event.clientY-rect.top)/rect.height)*2+1)
    raycaster.setFromCamera(ndc,stage.camera)
    return raycaster.ray
  }
  const home=size=>{
    if(data&&frame(size).key!==dims.key)queueMicrotask(()=>{if(stage&&data)api.set(data,true)})
    const rect=host.getBoundingClientRect(),inset=room(rect,size)
    // The box runs from the round level the block stands on to the pin's head
    // over the highest ground; in 3D the kit fits it into the room it opens.
    // The top follows the back row: the box's back corners set its top on
    // screen, and the ground falls away toward the longest delay, so a top at
    // the highest result left a band of nothing under the words.
    const f=frame(size),head=PIN*f.pin+.2,back=field?Math.max(0,...field.value.slice(-field.cols))*scale:1
    const peak=Math.max(.3,back+head,field?field.high*scale+head-f.D*Math.tan(f.tilt)*.8:1)
    const b=[[-f.W/2,floor,-f.D/2],[f.W/2,peak,f.D/2]]
    return {azimuth:f.turn,elevation:f.tilt,box:b,inset}
  }
  // Opened, the camera rises and turns to the right, away from the key: every
  // delay row separates from the next and the cut at the highest cost shows its
  // own profile. A drag down from there lowers it into the relief.
  const opened=({width})=>phone({width})?{azimuth:.9,elevation:.65,zoom:.86}:{azimuth:.9,elevation:.65,zoom:.66}
  // What the page lays over the stage, measured on resize only: the headline
  // and the bar with the 3D button in it. The model is fitted into what is
  // left, and the labels keep clear of both.
  // Opened, the room the kit leaves clear of Close and its bottom row is
  // narrowed to keep the headline clear and the axis numbers on screen.
  function room(rect,size){
    const r=size.room,out=layout(rect,size)
    return r?{top:Math.max(out.top,r.top),bottom:Math.max(out.bottom,r.bottom+56),left:Math.max(out.left,r.left),right:Math.max(out.right,r.right)}:out
  }
  function layout(rect,size){
    const near=node=>{
      if(!node||!node.getClientRects().length)return null
      const r=node.getBoundingClientRect()
      return {x:r.left-rect.left,y:r.top-rect.top,w:r.width,h:r.height}
    }
    // The what-if line may reach past the headline's box on a phone: the two as one box.
    what=targets.result?.querySelector('.lab-what')||null
    const line=near(what),result=join(near(targets.result),line),bar=near(targets.bar)
    avoid=[result,bar].filter(Boolean)
    // The what-if line keeps its room in the headline. While it is empty the
    // labels may use that room, so the break-even tag sits close under the words:
    // the headline without it is the number and the sentence alone.
    quiet=line?near(targets.result?.querySelector('.lab-read')):null
    box=null
    labels.reset()
    const below=bar&&bar.y>size.height*.5?bar.y:size.height
    const top=result?result.y+result.h:80
    // A landscape phone: the reading (and the bar, unless opened) in a column on the left.
    if(result&&result.x+result.w<size.width*.5&&size.width>size.height*1.5)return {top:72,bottom:28,left:Math.max(result.x+result.w,bar?bar.x+bar.w:0)+24,right:92}
    // The fitted box reaches the pin's height over the back row, so the box's top
    // stays under the headline and a pin at the longest delay never covers words.
    // Under the base: the caret, the cost numbers and the axis name.
    if(phone(size))return {top:top-6,bottom:size.height-below+62,left:16,right:48}
    // A wide screen sets the what-if line beside the sentence, so no empty line
    // under the words is left for the box to reach into.
    return {top:top+4,bottom:size.height-below+70,left:Math.max(96,size.width*.07),right:Math.max(110,size.width*.08)}
  }
  // Host px of a map point. 'top' is on the ground; 'front' is on the floor
  // just before the front wall's foot, the cost axis; 'foot' is where the
  // front wall meets the floor; 'right' is just past the ground's right edge
  // at that row's height, the delay axis, so each tick names the rib it ends; 'level'
  // is height u (in R) on the front wall's left end, where the no-delay cut is
  // tallest, so its number stands on the line it names.
  const GAP=.14
  function spot(u,v,where){
    const f=dims
    let p=null
    if(where==='top')p=stage.project(x(u),at(u,v),z(v))
    else if(where==='front')p=stage.project(x(u),floor,f.D/2+GAP)
    else if(where==='foot')p=stage.project(x(u),floor,f.D/2)
    else if(where==='back')p=stage.project(x(u),at(u,field.rows-1),-f.D/2-GAP)
    else if(where==='left')p=stage.project(-f.W/2-GAP,at(0,v),z(v))
    else if(where==='right')p=stage.project(f.W/2+GAP,at(field.cols-1,v),z(v))
    else if(where==='level'){
      // Numbered only where the wall stands a label's height above the line.
      const y=u*scale*grow
      if(y<floor-1e-6)return null
      p=stage.project(-f.W/2,y,f.D/2)
      const top=stage.project(-f.W/2,at(0,0),f.D/2)
      if(!p||!top||p[1]-top[1]<20)return null
    }
    return p?[p[0],p[1]]:null
  }
  // The pin's head is kept clear too, so a tag never sits on the marker.
  // While a finger is down the kit's reading chip floats above it: the tags
  // that may move step out of that box instead of hiding under the chip.
  const headAt=[0,0],pinBox={x:0,y:0,w:0,h:0,soft:true},capAt=[0,0],capBox={x:0,y:0,w:0,h:0,soft:true}
  const chip=heldChip(host)
  let recheck=0,seen=''
  function drawn(){
    if(!field||!view.text)return
    const p=meshes.head.position,r=small?16:22
    const near=stage.project(p.x,p.y,p.z,headAt)
    const rest=quiet&&!what.classList.contains('on')?avoid.map((b,i)=>i===0?quiet:b):avoid
    const keep=near?[...rest,Object.assign(pinBox,{x:near[0]-r,y:near[1]-r,w:r*2,h:r*2})]:[...rest]
    // The costs in use stand as a white cap: its tag sits beside it, never on it.
    const g=meshes.ghost.visible?stage.project(meshes.ghost.position.x,meshes.ghost.position.y,meshes.ghost.position.z,capAt):null
    if(g)keep.push(Object.assign(capBox,{x:g[0]-12,y:g[1]-10,w:24,h:20}))
    // While the chip shows the tags keep out of it, and a later frame puts them
    // back once the kit has faded it.
    // A key moves the marker with no finger down: the kit floats the chip over the pin's head then.
    const from=finger||(near&&[near[0],near[1]])
    const over=from&&chip.at(from[0],from[1])
    if(!over)finger=null
    // The kit shows the chip after the move that draws this frame: look again once it can be there.
    const now=mark.u.toFixed(3)+' '+mark.v.toFixed(3),moved=now!==seen
    seen=now
    if(over)keep.push(over)
    if(over||moved){clearTimeout(recheck);recheck=setTimeout(()=>stage?.invalidate(false),300)}
    labels.place(mapSpec({...view.text,mark:{...view.text.mark,u:mark.u,v:mark.v},hover:view.hover&&view.text.hover?{...view.text.hover,u:view.hover.u,v:view.hover.v}:null,ghost:view.ghost,spans:view.spans},spot,{width:stage.width,height:stage.height,avoid:keep}))
  }
  function start(){
    stage=createStage(host,{
      look:{...daylight,drift:.03,orbit:{azimuth:.5,elevation:.2,rest:.8}},
      home,
      scrub:{...markScrub(handlers,locate,()=>{
        const p=stage&&field?stage.project(x(mark.u),at(mark.u,mark.v)+PIN,z(mark.v)):null
        return p?[p[0],p[1]]:null
      }),axis:()=>{
        const v=mark.v
        return [[x(0),at(0,v),z(v)],[x(field.cols-1),at(field.cols-1,v),z(v)]]
      }},
      explore:{dock:targets.bar,text:'3D map',label:'Open the cost map in 3D: turn it to read the heights of every delay row',pose:opened},
      drawn,
      lost(){fallback()},
      restored(){if(flat)revive()}
    })
    if(!stage)return false
    stage.add(...Object.values(meshes))
    // A phone shows the button's first word under its glyph; wider screens both.
    const words=targets.bar?.querySelector('.stage-explore span')
    if(words){words.textContent='3D';const rest=host.ownerDocument.createElement('span');rest.className='lab-wide';rest.textContent=' map';words.append(rest)}
    stage.animate(step)
    host.classList.add('lab-live')
    return true
  }
  function fallback(){
    flat=true
    host.classList.remove('lab-live')
    labels.release()
    chart=flatBoard(host,targets,handlers)
    if(data){chart.set(data);chart.mark(handlers.where());chart.show(view)}
  }
  function scrap(){
    set?.release();set=null
    stage?.dispose()
    stage=null
  }
  function revive(){
    const had=host.ownerDocument.activeElement===host
    chart?.destroy()
    chart=null
    scrap()
    flat=false
    if(!start()){fallback();return}
    labels.attach()
    if(data){const keep=data;data=null;field=null;api.set(keep)}
    if(had&&host.hasAttribute('tabindex'))host.focus({preventScroll:true})
  }
  const api={
    // data: {field, step, columns, delays, names, compact...}; the shape glides from the last one.
    set(next,relayout){
      if(flat){data=next;chart.set(next);return}
      const first=!field
      const old=now&&field&&next.field.cols===field.cols&&next.field.rows===field.rows&&!relayout?now.slice():null
      const kept=!first?null:memory&&memory.cols===next.field.cols&&memory.rows===next.field.rows?memory.now:null
      data=next
      field=next.field
      small=phone(stage)
      dims=frame(stage)
      const span=Math.max(0,field.high)-Math.min(0,field.low)
      scale=span>0?dims.span/span:1
      floor=floorLevel(next.levels||[],field.low)*scale
      mould()
      now=new Float32Array((nu+1)*(nv+1))
      paint()
      // A new shape glides from the last one; a first visit rises from flat,
      // unless the same map was on show before (a re-render after Use).
      from=old&&old.length===now.length?old:null
      grow=relayout||kept||stage.still?1:0
      if(grow>=1)from=null
      dress()
      sculpt()
      if(first){const w=handlers.where();mark.u=mark.tu=w.u;mark.v=mark.tv=w.v}
      stage.refit(!first)
      stage.invalidate()
    },
    // The marker's grid position, the costs in use, the bead on the line and the labels' texts.
    mark(at){
      if(flat){chart.mark(at);return}
      mark.tu=at.u;mark.tv=at.v
      if(!mark.placed||stage.still){mark.u=at.u;mark.v=at.v;mark.placed=true}
      stage?.invalidate()
    },
    show(next){
      if(flat){chart.show(next);return}
      Object.assign(view,next)
      stage?.invalidate(false)
    },
    sync(){if(flat)chart.sync();else stage?.synced()},
    grip(on){
      if(flat){chart.grip(on);return}
      held=on
      if(on){mark.u=mark.tu;mark.v=mark.tv}
      stage?.invalidate()
    },
    destroy(){
      if(field&&!flat&&now)memory={cols:field.cols,rows:field.rows,now:goal?Float32Array.from(goal):now.slice()}
      chart?.destroy()
      clearTimeout(recheck)
      labels.release()
      scrap()
      for(const item of [body,sides,stem,head,bead,cap,dot,surface,walls,veil])item.dispose()
      host.classList.remove('lab-live')

    }
  }
  flat=!start()
  if(flat)fallback()
  return api
}
let memory=null

// data: {field, step, columns, delays, names, ...}; handlers from landscape.js
export function terrainScene(host,lite,targets,handlers){
  if(!lite)return model(host,targets,handlers)
  return flatBoard(host,targets,handlers)
}
