import { createStage, ease } from './stage-kit.js'
import { phone, daylight, materials, ground, ClayMaterial } from './clay-world.js'
import { BufferGeometry, BufferAttribute, DynamicDrawUsage, Mesh, MeshStandardMaterial, SphereGeometry, CylinderGeometry, Color, Vector2, Raycaster, DoubleSide } from '../lib/three.js'
import { slab } from './lab-ticks.js'
import { flatBoard } from './lab-flat.js'
import { mapLabels, mapSpec, join } from './lab-labels.js'
import { markScrub, heldChip } from './lab-gesture.js'

// The cost map as a clay relief on a porcelain base. Spread cost runs left
// to right, entry delay from the front (none) to the back, and height is the
// average result per signal in R on one linear scale. Green ground makes
// money, terracotta ground loses it, and the white line between them is
// break-even. The front wall is the cut through the map at no delay, its
// result levels engraved and numbered beside it. The marker is the costs
// being tested: a cobalt pin whose row and column are drawn on the surface
// and down the walls to the axes. Text states every value; this places it.
const S=10,SINK=.16,THICK=.3,PIN=.62
// Footprint, height of the whole result span and camera tilt per screen.
const frame=small=>small?{W:7.2,D:12,rim:.3,span:2.8,tilt:.8,turn:0,pin:1.3}:{W:13,D:8.2,rim:.36,span:3,tilt:.66,turn:0,pin:1.4}
const hex=value=>new Color(value)

// Matte clay whose colour is the result: pale near zero, deeper with size,
// green above zero and terracotta below, grey where a scenario had no scored
// signal. Contours, the break-even line and the marker's cross are drawn in
// screen pixels, so they stay crisp at any distance.
class ReliefMaterial extends ClayMaterial{
  constructor(parameters){
    super(parameters)
    this.relief={reliefHigh:{value:1},reliefLow:{value:-1},levelStep:{value:.1},markAt:{value:new Vector2(-9,-9)},reliefGrow:{value:0},
      // Both sides start saturated at zero, so the break-even line meets a
      // clear green on one side and a clear terracotta on the other.
      gainPale:{value:hex('#86c7a9')},gainMid:{value:hex('#4f9e80')},gainDeep:{value:hex('#23614c')},
      lossPale:{value:hex('#e6987a')},lossMid:{value:hex('#cc7253')},lossDeep:{value:hex('#923828')},
      inkColor:{value:hex('#1b2947')},glazeColor:{value:hex('#1a45cc')},noneColor:{value:hex('#c9ced8')}}
  }
  onBeforeCompile(shader){
    super.onBeforeCompile(shader)
    Object.assign(shader.uniforms,this.relief)
    shader.vertexShader='attribute vec4 relief;\nattribute float shade;\nvarying vec4 vRelief;\nvarying float vShade;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvRelief=relief;vShade=shade;')
    shader.fragmentShader=`varying vec4 vRelief;
varying float vShade;
uniform float reliefHigh,reliefLow,levelStep,reliefGrow;
uniform vec2 markAt;
uniform vec3 gainPale,gainMid,gainDeep,lossPale,lossMid,lossDeep,inkColor,glazeColor,noneColor;
`+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
float rv=vRelief.x,known=step(.999,vRelief.w);
float rg=clamp(rv/max(reliefHigh,1e-4),0.,1.),rl=clamp(rv/min(reliefLow,-1e-4),0.,1.);
vec3 rUp=mix(mix(gainPale,gainMid,smoothstep(0.,.32,rg)),gainDeep,smoothstep(.5,1.,rg));
vec3 rDown=mix(mix(lossPale,lossMid,smoothstep(0.,.3,rl)),lossDeep,smoothstep(.5,1.,rl));
vec3 rTone=rv>=0.?rUp:rDown;
float rq=rv/levelStep,rw=max(fwidth(rq),1e-4);
rTone*=1.-.16*known*(1.-smoothstep(.35,1.1,abs(fract(rq+.5)-.5)/rw));
// Faint lines on the measured columns and rows tie the ground to its ticks.
vec2 gq=vRelief.yz,gw=max(fwidth(gq),vec2(1e-4));
vec2 gl=1.-smoothstep(.5,1.3,abs(fract(gq+.5)-.5)/gw);
rTone*=1.-.08*known*max(gl.x,gl.y);
// The break-even line is drawn just on the gain side of zero, its white core cased in ink.
float rd=abs(rv/max(fwidth(rv),1e-6)-2.2);
float rCase=known*(1.-smoothstep(2.2,3.,rd)),rCore=known*(1.-smoothstep(.9,1.6,rd));
rTone=mix(rTone,inkColor,rCase);
rTone=mix(rTone,vec3(1.),rCore);
float rdu=abs(vRelief.y-markAt.x)/max(fwidth(vRelief.y),1e-5),rdv=abs(vRelief.z-markAt.y)/max(fwidth(vRelief.z),1e-5);
rTone=mix(rTone,glazeColor,.88*(1.-smoothstep(.55,1.35,min(rdu,rdv))));
rTone=mix(noneColor,rTone,max(known,.0));
diffuseColor.rgb=rTone*mix(1.,vShade,reliefGrow);`).replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(.42)*rCore;')
  }
  customProgramCacheKey(){return 'lab-relief'}
}

// The walls of the relief: plain pale clay with a thin groove at zero all
// round, tinted toward gain between zero and the surface, and the marker's
// row and column running down them to the axes.
class WallMaterial extends MeshStandardMaterial{
  constructor(parameters){
    super(parameters)
    this.wall={wallScale:{value:1},wallHigh:{value:1},wallLevel:{value:1},wallFloor:{value:-1},gainTint:{value:hex("#4f9e80")},markX:{value:-99},markZ:{value:-99},inkColor:{value:hex('#1b2947')},glazeColor:{value:hex('#1a45cc')}}
  }
  onBeforeCompile(shader){
    Object.assign(shader.uniforms,this.wall)
    shader.vertexShader='attribute float side,top;\nvarying vec3 vWall;\nvarying float vSide,vTop;\n'+shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nvWall=(modelMatrix*vec4(transformed,1.)).xyz;vSide=side;vTop=top;')
    shader.fragmentShader='varying vec3 vWall;\nvarying float vSide,vTop;\nuniform float markX,markZ,wallScale,wallHigh,wallLevel,wallFloor;\nuniform vec3 inkColor,glazeColor,gainTint;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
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
// Depth: the cut darkens a little toward the base it stands in, and a lit lip
// two pixels deep runs under the surface edge, so the relief reads as solid.
wTone*=mix(.84,1.,smoothstep(0.,.55,wy-wallFloor));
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
  let stage=null,data=null,dims=frame(false),small=false,flat=false,chart=null,set=null,plinth=null
  let field=null,scale=1,floor=-1,nu=0,nv=0
  let from=null,goal=null,now=null,grow=1,gripped=0,held=false,wall=null,finger=null
  const mark={u:0,v:0,tu:0,tv:0,placed:false},view={ghost:null,bead:null,hover:null,text:null}
  let box=null,avoid=[],what=null,quiet=null
  const x=u=>(u/(field.cols-1)-.5)*dims.W
  const z=v=>(.5-v/(field.rows-1))*dims.D
  // The static set for this data and layout: plinth, floor and shadow.
  function dress(){
    set?.release()
    if(plinth){stage.scene.remove(plinth);plinth.geometry.dispose()}
    const f=dims,x0=-f.W/2-f.rim,x1=f.W/2+f.rim,z0=-f.D/2-f.rim,z1=f.D/2+f.rim
    plinth=new Mesh(slab(x0,x1,z0,z1,floor,THICK,.2,.045),porcelain)
    plinth.castShadow=plinth.receiveShadow=true
    stage.add(plinth)
    const top=Math.max(floor+.2,field.value.reduce((a,b)=>a+b,0)/field.value.length*scale)
    set=ground(stage,{boxes:[[x0,floor-THICK,z0,x1,floor,z1],[-f.W/2,floor,-f.D/2,f.W/2,top,f.D/2]]})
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
    body.setAttribute('shade',new BufferAttribute(new Float32Array(count),1))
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
  // Fixed per data: the result each vertex shows, how trusted it is and how
  // much sky the fold around it sees.
  function paint(){
    const rel=body.getAttribute('relief').array,shade=body.getAttribute('shade').array
    goal=new Float32Array((nu+1)*(nv+1))
    for(let b=0;b<=nv;b++)for(let a=0;a<=nu;a++){
      const k=b*(nu+1)+a,u=a/S,v=b/S,r=field.at(u,v)
      goal[k]=r*scale
      rel[k*4]=r;rel[k*4+1]=u;rel[k*4+2]=v;rel[k*4+3]=field.trust(u,v)
    }
    // A fold (a point below the mean of its neighbours) sees less sky.
    const reach=3,at=(a,b)=>goal[Math.min(nv,Math.max(0,b))*(nu+1)+Math.min(nu,Math.max(0,a))]
    // Hillshade from the key's side: a slope that turns away from the light is
    // darker, so the steps where a little more cost or delay costs a lot read
    // as drops in the ground, not only as a change of colour.
    const f=dims,dx=f.W/nu,dz=f.D/nv,L=[-.6,.66,.45],ll=Math.hypot(...L)
    for(let b=0;b<=nv;b++)for(let a=0;a<=nu;a++){
      const k=b*(nu+1)+a,around=(at(a-reach,b)+at(a+reach,b)+at(a,b-reach)+at(a,b+reach))/4
      const sx=(at(a+1,b)-at(a-1,b))/(2*dx),sz=-(at(a,b+1)-at(a,b-1))/(2*dz)
      const lit=(-sx*L[0]+L[1]-sz*L[2])/(Math.hypot(sx,1,sz)*ll)-L[1]/ll
      const hill=Math.min(1.1,Math.max(.7,1+lit*1.5))
      shade[k]=(1-Math.min(.22,Math.max(0,around-goal[k])*.9))*hill
    }
    body.getAttribute('relief').needsUpdate=true
    body.getAttribute('shade').needsUpdate=true
    const u=surface.relief
    u.reliefHigh.value=Math.max(1e-4,field.high)
    u.reliefLow.value=Math.min(-1e-4,field.low)
    u.levelStep.value=data.step
    walls.wall.wallScale.value=scale
    walls.wall.wallHigh.value=Math.max(1e-4,field.high)
    const lv=data.levels||[]
    walls.wall.wallLevel.value=lv.length>1?(lv[1].value-lv[0].value)*scale:1e3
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
    surface.relief.reliefGrow.value=grow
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
    const next=phone(size)
    if(data&&next!==small)queueMicrotask(()=>{if(stage&&data)api.set(data,true)})
    const rect=host.getBoundingClientRect(),inset=room(rect,size)
    const f=frame(next),peak=Math.max(.3,field?field.high*scale:1)+PIN+.2,bottom=floor-THICK
    const b=[[-f.W/2-f.rim,bottom,-f.D/2-f.rim],[f.W/2+f.rim,peak,f.D/2+f.rim]]
    if(stage?.exploring)return {azimuth:next?0:.1,elevation:next?.86:.64,box:b,inset:next?{top:120,bottom:120,left:16,right:48}:{top:90,bottom:110,left:60,right:110}}
    return {azimuth:f.turn,elevation:f.tilt,box:b,inset}
  }
  // What the page lays over the stage, measured on resize only: the headline,
  // the bar, the explore button. The model is fitted into what is left, and
  // the labels keep clear of all three.
  function room(rect,size){
    const near=node=>{
      if(!node||!node.getClientRects().length)return null
      const r=node.getBoundingClientRect()
      return {x:r.left-rect.left,y:r.top-rect.top,w:r.width,h:r.height}
    }
    // The what-if line may reach past the headline's box on a phone: the two as one box.
    what=targets.result?.querySelector('.lab-what')||null
    const line=near(what),result=join(near(targets.result),line),node=host.parentElement.querySelector('.stage-explore')
    let bar=near(targets.bar),button=near(node)
    // On a wide screen Explore sits at the end of the bar, the two centred as
    // one group; set here, on a resize, never per frame.
    const deck=host.parentElement.style
    if(bar&&button&&!phone(size)&&size.width>size.height*.9&&size.height>610){
      const gap=12,shift=Number(deck.getPropertyValue('--lab-bar-shift').replace('px',''))||0,want=(button.w+gap)/2
      bar={...bar,x:bar.x+shift-want}
      button={...button,x:bar.x+bar.w+gap,y:bar.y+(bar.h-button.h)/2}
      deck.setProperty('--lab-bar-shift',want+'px')
      deck.setProperty('--stage-explore-right',Math.round(size.width-button.x-button.w)+'px')
      deck.setProperty('--stage-explore-bottom',Math.round(size.height-button.y-button.h)+'px')
    }else if(deck.getPropertyValue('--lab-bar-shift')){
      for(const name of ['--lab-bar-shift','--stage-explore-right','--stage-explore-bottom'])deck.removeProperty(name)
      bar=near(targets.bar);button=near(node)
    }
    avoid=[result,bar,button].filter(Boolean)
    // The what-if line keeps its room in the headline. While it is empty the
    // labels may use that room, so the break-even tag sits close under the words:
    // the headline without it is the number and the sentence alone.
    quiet=line?near(targets.result?.querySelector('.lab-read')):null
    box=null
    labels.reset()
    const below=Math.min(...[bar,button].filter(r=>r&&r.y>size.height*.5).map(r=>r.y),size.height)
    const top=result?result.y+result.h:80
    if(result&&bar&&bar.x+bar.w<size.width*.5&&size.width>size.height*1.5)return {top:72,bottom:28,left:Math.max(result.x+result.w,bar.x+bar.w)+24,right:92}
    // The fitted box reaches the pin's height over the back row, so the box's top
    // stays under the headline and a pin at the longest delay never covers words.
    // Under the base: the caret, the cost numbers and the axis name.
    if(phone(size))return {top:top-6,bottom:size.height-below+62,left:16,right:48}
    // A wide screen sets the what-if line beside the sentence, so no empty line
    // under the words is left for the box to reach into.
    return {top:top+4,bottom:size.height-below+70,left:Math.max(96,size.width*.07),right:Math.max(110,size.width*.08)}
  }
  // Host px of a map point. 'top' is on the ground; 'front' is the foot of
  // the base under the front edge, the cost axis; 'foot' is where the front
  // wall meets the base; 'right' is the base's top right edge, the delay
  // axis, so each tick lines up with its row; 'level' is height u (in R) in the
  // plane of the front wall, out past the base's rim, so its number lines up
  // with the groove it names and clears the rim.
  function spot(u,v,where){
    const f=dims
    let p=null
    if(where==='top')p=stage.project(x(u),at(u,v),z(v))
    else if(where==='front')p=stage.project(x(u),floor-THICK,f.D/2+f.rim)
    else if(where==='foot')p=stage.project(x(u),floor,f.D/2)
    else if(where==='back')p=stage.project(x(u),at(u,field.rows-1),-f.D/2-f.rim)
    else if(where==='left')p=stage.project(-f.W/2-f.rim,at(0,v),z(v))
    else if(where==='right')p=stage.project(f.W/2+f.rim,floor,z(v))
    else if(where==='level'){
      // Numbered on the face of the cut, only where the wall reaches that high.
      const y=u*scale*grow
      if(y>at(0,0)-.08||y<floor+.08)return null
      p=stage.project(-f.W/2-f.rim,y,f.D/2)
    }
    return p?[p[0],p[1]]:null
  }
  // The pin's head is kept clear too, so a tag never sits on the marker.
  // While a finger is down the kit's reading chip floats above it: the tags
  // that may move step out of that box instead of hiding under the chip.
  const headAt=[0,0],pinBox={x:0,y:0,w:0,h:0,soft:true}
  const chip=heldChip(host)
  let recheck=0,seen=''
  function drawn(){
    if(!field||!view.text)return
    const p=meshes.head.position,r=small?16:22
    const near=stage.project(p.x,p.y,p.z,headAt)
    const rest=quiet&&!what.classList.contains('on')?avoid.map((b,i)=>i===0?quiet:b):avoid
    const keep=near?[...rest,Object.assign(pinBox,{x:near[0]-r,y:near[1]-r,w:r*2,h:r*2})]:[...rest]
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
      explore:{before:targets.bar,label:'Explore the cost map in 3D'},
      drawn,
      lost(){fallback()},
      restored(){if(flat)revive()}
    })
    if(!stage)return false
    stage.add(...Object.values(meshes))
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
    if(plinth){plinth.geometry.dispose();plinth=null}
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
      dims=frame(small)
      const span=Math.max(0,field.high)-Math.min(0,field.low)
      scale=span>0?dims.span/span:1
      floor=Math.min(0,field.low)*scale-SINK
      walls.wall.wallFloor.value=floor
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
