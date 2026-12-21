import { WebGLRenderer, PerspectiveCamera, OrthographicCamera, Scene, Color, Vector2, Vector3, Vector4, Raycaster, DirectionalLight, HemisphereLight, PMREMGenerator, Mesh, SphereGeometry, PlaneGeometry, MeshBasicMaterial, ShaderMaterial, BackSide, DoubleSide, VSMShadowMap, NeutralToneMapping, WebGLRenderTarget, HalfFloatType, EffectComposer, RenderPass, GTAOPass, BokehPass, BufferGeometry, Float32BufferAttribute, Fog } from '../lib/three.js'
import { studioLight, studioKey } from './studio-light.js'
import { restSample, reveal, pace, spread, footprint, keepInFrame, bearing, worldPerPixel, minHalf, tapped, approach } from '../lib/stage-math.js'
import { clampView, opened } from '../lib/gesture.js'
import { colour, backing } from '../lib/legible.js'
import { scrubber } from './scrub.js'
import { explorer } from './explore.js'
import { axisLayer } from './stage-axes.js'

// One WebGL context serves every view. A view borrows it with createStage()
// and returns it with dispose(). Nothing is drawn unless something moved.
// While anything moves the stage draws the real-time picture. Once everything
// rests it converges: jittered samples of the camera, the sun and the
// occlusion pattern accumulate into a float target until the picture is
// clean, then it stops drawing. Occlusion and focus belong to the picture at
// rest: in the live picture they cost 8 to 12 ms of GPU time a frame on an
// integrated GPU, which would break the frame budget of a drag.
let gpu=null
let owner=null

// Objects of a lost context must never be deleted against its replacement.
// Every object made in the current context is remembered; deleting anything
// else is skipped.
const KINDS=['Buffer','Texture','Framebuffer','Renderbuffer','VertexArray','Program','Shader','Query','Sampler','TransformFeedback']
function guard(context){
  const life={born:new WeakSet()}
  for(const kind of KINDS){
    const make=context['create'+kind],drop=context['delete'+kind]
    if(typeof make!=='function'||typeof drop!=='function')continue
    context['create'+kind]=function(...args){const made=make.apply(this,args);if(made)life.born.add(made);return made}
    context['delete'+kind]=function(item){if(item&&life.born.has(item))drop.call(this,item)}
  }
  return life
}

function device(){
  if(gpu)return gpu.lost?null:gpu
  const canvas=document.createElement('canvas')
  let context=null
  try{context=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'high-performance'})}catch{}
  if(!context)return null
  const life=guard(context)
  const renderer=new WebGLRenderer({canvas,context,alpha:true,antialias:true})
  renderer.toneMapping=NeutralToneMapping
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=VSMShadowMap
  renderer.shadowMap.autoUpdate=false
  renderer.setClearColor(0,0)
  // A software rasteriser gets the lean path from the first frame.
  const info=context.getExtension('WEBGL_debug_renderer_info')
  const soft=/swiftshader|llvmpipe|software|basic render/i.test(info?String(context.getParameter(info.UNMASKED_RENDERER_WEBGL)):'')
  gpu={canvas,renderer,soft,lost:false,rooms:new Map(),studios:new Map(),composer:null,passes:null,finish:null,rest:null,revive:null}
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault()
    gpu.lost=true
    gpu.revive=owner?.revive||null
    owner?.stage.fail()
  })
  canvas.addEventListener('webglcontextrestored',()=>{
    // The old objects died with the old context. Their JavaScript handles are
    // released here; the guard keeps them from touching the new context.
    life.born=new WeakSet()
    for(const map of gpu.rooms.values())map.dispose()
    gpu.rooms.clear()
    for(const made of gpu.studios.values())made.then(target=>target.dispose(),()=>{})
    gpu.studios.clear()
    if(gpu.rest){for(const target of gpu.rest.targets)target.dispose();gpu.rest=null}
    gpu.lost=false
    gpu.warmed=false
    const back=gpu.revive
    gpu.revive=null
    back?.()
  })
  return gpu
}

// A daylight studio for reflections and fill: a graded dome, a large soft
// window on the sun side and a cool strip opposite. Rendered once per look.
function room(g,look){
  const key=JSON.stringify(look)
  if(g.rooms.has(key))return g.rooms.get(key)
  const world=new Scene(),made=[]
  const dome=new SphereGeometry(40,32,16)
  const top=new Color(look.sky),mid=new Color(look.horizon),low=new Color(look.ground),tint=new Color(),colors=[]
  const at=dome.getAttribute('position')
  for(let i=0;i<at.count;i++){
    const y=at.getY(i)/40
    tint.copy(mid).lerp(y>0?top:low,Math.min(1,Math.abs(y)*1.6))
    colors.push(tint.r,tint.g,tint.b)
  }
  dome.setAttribute('color',new Float32BufferAttribute(colors,3))
  const shell=new MeshBasicMaterial({vertexColors:true,side:BackSide})
  world.add(new Mesh(dome,shell))
  made.push(dome,shell)
  for(const [direction,width,height,color,power] of look.panels){
    const geometry=new PlaneGeometry(width,height)
    const material=new MeshBasicMaterial({color:new Color(color).multiplyScalar(power),side:DoubleSide})
    const panel=new Mesh(geometry,material)
    panel.position.set(direction[0],direction[1],direction[2]).normalize().multiplyScalar(24)
    panel.lookAt(0,0,0)
    world.add(panel)
    made.push(geometry,material)
  }
  const pmrem=new PMREMGenerator(g.renderer)
  const map=pmrem.fromScene(world,.035).texture
  pmrem.dispose()
  for(const item of made)item.dispose()
  g.rooms.set(key,map)
  return map
}

// A Blender-rendered studio, prefiltered once per page. Until it is ready,
// or when its light fails the check, the procedural room lights the scene, so
// the picture is never dark.
function studio(g,name){
  if(!g.studios.has(name))g.studios.set(name,studioLight(g.renderer,name))
  return g.studios.get(name)
}

// Tone mapping and display encoding happen here, once, after everything is
// blended in linear light. The accumulation holds tone-mapped linear values,
// so averaging bright edges does not leave ringing halos.
const quadVertex='varying vec2 vUv;void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}'
const quadFragment=`
varying vec2 vUv;
uniform sampler2D source;uniform sampler2D previous;uniform sampler2D base;
uniform float weight;uniform float fade;uniform float exposure;uniform int mode;
// Light falls off away from the side the key comes from: xy the key in uv,
// z the loss at the far side, w the aspect.
uniform vec4 falloff;
// The top of the sweep falls into shade, as in a studio photograph.
uniform float rise;
vec3 lit(vec3 c){vec2 d=(vUv-falloff.xy)*vec2(falloff.w,1.);return c*(1.-falloff.z*smoothstep(.3,1.6,length(d)))*(1.-rise*smoothstep(.45,1.,vUv.y));}
vec3 neutral(vec3 color){
  float x=min(color.r,min(color.g,color.b));
  float offset=x<.08?x-6.25*x*x:.04;
  color-=offset;
  float peak=max(color.r,max(color.g,color.b));
  if(peak<.76)return color;
  float d=.24,top=1.-d*d/(peak+d-.76);
  color*=top/peak;
  float g=1.-1./(.15*(peak-top)+1.);
  return mix(color,vec3(top),g);
}
vec3 encode(vec3 c){
  c=clamp(c,0.,1.);
  vec3 e=mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(vec3(.0031308),c));
  // Half a code value of triangular noise hides banding in soft gradients.
  float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float m=fract(52.9829189*fract(dot(gl_FragCoord.xy+vec2(17.,43.),vec2(.06711056,.00583715))));
  return e+(n+m-1.)/255.;
}
void main(){
  if(mode==0){
    vec3 c=neutral(max(texture2D(source,vUv).rgb,0.)*exposure);
    gl_FragColor=vec4(mix(texture2D(previous,vUv).rgb,c,weight),1.);
  }else if(mode==1){
    gl_FragColor=vec4(encode(lit(mix(texture2D(base,vUv).rgb,texture2D(previous,vUv).rgb,fade))),1.);
  }else{
    gl_FragColor=vec4(encode(lit(neutral(max(texture2D(source,vUv).rgb,0.)*exposure))),1.);
  }
}`

function post(g){
  if(!g.composer){
    const target=new WebGLRenderTarget(4,4,{type:HalfFloatType,samples:4})
    const composer=new EffectComposer(g.renderer,target)
    const render=new RenderPass(new Scene(),new PerspectiveCamera())
    const shade=new GTAOPass(render.scene,render.camera,4,4)
    // The denoiser turns its kernel by a random angle per pixel. Where a thin
    // block stands in front of a wall only some taps pass the depth test, so a
    // random turn leaves a fixed salt-and-pepper speckle that no amount of
    // accumulation removes. One turn for every pixel keeps it a smooth,
    // edge-aware blur.
    shade.pdNoiseTexture.image.data.fill(0)
    shade.pdNoiseTexture.needsUpdate=true
    const lens=new BokehPass(render.scene,render.camera,{focus:10,aperture:0,maxblur:0})
    composer.addPass(render)
    composer.addPass(shade)
    composer.addPass(lens)
    g.composer=composer
    g.passes={render,shade,lens}
    const geometry=new BufferGeometry()
    geometry.setAttribute('position',new Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3))
    const material=new ShaderMaterial({vertexShader:quadVertex,fragmentShader:quadFragment,depthTest:false,depthWrite:false,
      uniforms:{source:{value:null},previous:{value:null},base:{value:null},weight:{value:1},fade:{value:1},exposure:{value:1},mode:{value:2},falloff:{value:new Vector4(.5,.5,0,1)},rise:{value:0}}})
    const quad=new Mesh(geometry,material)
    quad.frustumCulled=false
    const scene=new Scene()
    scene.add(quad)
    g.finish={scene,camera:new OrthographicCamera(-1,1,1,-1,0,1),material}
  }
  return g.composer
}

function tune(g,scene,camera,look){
  const {render,shade,lens}=g.passes
  render.scene=shade.scene=lens.scene=scene
  render.camera=shade.camera=lens.camera=camera
  shade.enabled=look.occlusion>0
  shade.blendIntensity=look.occlusion
  shade.updateGtaoMaterial({radius:look.occlusionRadius,distanceExponent:1.4,thickness:.7,scale:1,samples:16,distanceFallOff:1,screenSpaceRadius:false})
  shade.updatePdMaterial({lumaPhi:10,depthPhi:2,normalPhi:3,radius:8,radiusExponent:2,rings:4,samples:24})
  lens.enabled=false
  lens.uniforms.aperture.value=look.aperture
  lens.uniforms.maxblur.value=look.blur
  lens.uniforms.nearClip.value=camera.near
  lens.uniforms.farClip.value=camera.far
}

// Turns the occlusion pattern, so each sample at rest probes new directions.
function spin(pass,turn){
  const map=pass.gtaoNoiseTexture,data=map.image.data
  if(!pass.angles){
    pass.angles=new Float32Array(data.length/4)
    for(let i=0;i<pass.angles.length;i++)pass.angles[i]=Math.atan2(data[i*4+1]/127.5-1,data[i*4]/127.5-1)
  }
  for(let i=0;i<pass.angles.length;i++){
    const a=pass.angles[i]+turn*Math.PI*2
    data[i*4]=Math.round((Math.cos(a)*.5+.5)*255)
    data[i*4+1]=Math.round((Math.sin(a)*.5+.5)*255)
    data[i*4+3]=turn?Math.round(((i*.6180339887+turn)%1)*255):255
  }
  map.needsUpdate=true
}

// Linear render of the scene with occlusion and focus when fine is set.
// Returns the target that holds it.
function chain(g,fine,read=g.composer.readBuffer,write=g.composer.writeBuffer){
  const {renderer,passes}=g
  passes.render.render(renderer,write,read)
  if(fine)for(const pass of [passes.shade,passes.lens]){
    if(!pass.enabled)continue
    pass.render(renderer,write,read,0,false)
    const swap=read;read=write;write=swap
  }
  return read
}

function quad(g,target,mode,values){
  const {renderer,finish}=g,u=finish.material.uniforms
  u.mode.value=mode
  for(const key in values)u[key].value=values[key]
  u.exposure.value=renderer.toneMappingExposure
  renderer.setRenderTarget(target)
  renderer.render(finish.scene,finish.camera)
  renderer.setRenderTarget(null)
}

// Three accumulation targets (two running means and the base) and a pair
// without multisampling for the samples themselves: jitter is the
// anti-aliasing at rest, so four samples per pixel would be wasted.
function restTargets(g,width,height){
  if(!g.rest){
    const make=depthBuffer=>new WebGLRenderTarget(width,height,{type:HalfFloatType,depthBuffer})
    g.rest={targets:[make(false),make(false),make(false),make(true),make(true)],width,height}
  }
  const rest=g.rest
  if(rest.width!==width||rest.height!==height){
    for(const target of rest.targets)target.setSize(width,height)
    rest.width=width;rest.height=height
  }
  return rest
}

// A focus ring drawn above the canvas, shown while the host has keyboard focus.
function ring(host){
  const node=document.createElement('div')
  node.setAttribute('aria-hidden','true')
  node.dataset.stageFocus=''
  Object.assign(node.style,{position:'absolute',inset:'0',pointerEvents:'none',borderRadius:'inherit',boxShadow:'inset 0 0 0 2px #ffffff,inset 0 0 0 5px #2348d0',zIndex:'3',display:'none'})
  const check=()=>{
    let shown=false
    try{shown=document.activeElement===host&&host.matches(':focus-visible')}catch{}
    node.style.display=shown?'':'none'
  }
  host.addEventListener('focus',check)
  host.addEventListener('blur',check)
  host.addEventListener('keyup',check)
  host.append(node)
  return ()=>{
    host.removeEventListener('focus',check)
    host.removeEventListener('blur',check)
    host.removeEventListener('keyup',check)
    node.remove()
  }
}

const defaults={
  fov:30,near:.5,far:300,background:'#e9edf3',exposure:1,
  sky:'#cfdcf2',horizon:'#f4f6fa',ground:'#dfe4ec',
  panels:[[[-.55,.62,.56],26,18,'#fff8ee',7],[[.8,.25,-.5],6,20,'#d5e4ff',1.6]],
  environment:.5,sun:'#fff7ec',sunPower:2.3,sunFrom:[-.55,.62,.56],softness:5,shadowSize:2048,shadowSamples:14,shadowBias:-.0002,shadowLift:.02,
  fill:'#dbe6ff',bounce:'#f1efea',fillPower:.9,
  occlusion:.85,occlusionRadius:.45,aperture:0,blur:0,haze:null,studio:null,studioPower:1,studioTurn:null,shadowDepth:1,
  // At rest: samples to converge, at most restBatch of them per frame (one
  // sample costs about 6 to 8 ms of GPU time on an integrated GPU, so a
  // press that lands mid-convergence waits at most one short frame), the
  // sun's angular radius in radians (the
  // penumbra grows with distance from the caster, so contacts stay crisp) and
  // the shadow filter of one sample in texels, wide enough that neighbouring
  // sun positions merge. keepShadow lifts the sun by at most keyRise radians
  // (and never above keyHighest) until the dense part of the home box's
  // shadow (shadowReach of its full run) lands inside the frame. The authored
  // key wins over a perfect fit: a key lifted to the cap or swung toward the
  // camera models nothing, and a soft shadow tail that leaves the frame reads
  // as light. keySwing also lets it turn toward the camera azimuth (never
  // within about 34 degrees of it). settle is the quiet time in ms before
  // converging starts.
  samples:32,restBatch:2,sunSize:.045,restSoftness:3,keepShadow:true,shadowReach:.85,keyRise:.09,keyHighest:1.05,keySwing:false,settle:150,
  // The picture loses falloff of its light toward the side away from the
  // key, and skyFall toward the top of the frame.
  falloff:.13,skyFall:.07,
  orbit:{azimuth:.5,elevation:.22,rest:.9},drift:0
}

// options.home({width,height}) returns the resting camera:
// {azimuth, elevation, box:[[x,y,z],[x,y,z]], inset:{top,right,bottom,left}}.
// The box is fitted into the canvas minus the insets, so the HUD of a view
// can claim space without covering the subject.
export function createStage(host,options={}){
  const g=device()
  if(!g)return null
  owner?.stage.dispose()
  const look={...defaults,...options.look}
  const {renderer,canvas}=g
  const scene=new Scene()
  const camera=new PerspectiveCamera(look.fov,1,look.near,look.far)
  const motion=matchMedia('(prefers-reduced-motion: reduce)')
  const updaters=new Set(),anchors=new Set(),owned=new Set(),relights=new Set(),axes=new Set()
  const ray=new Raycaster(),ndc=new Vector2(),spot=new Vector3(),eye=new Vector3(),side=new Vector3(),rise=new Vector3(),centre=new Vector3(),focusPoint=new Vector3(),drawing=new Vector2()
  const pose={azimuth:0,elevation:.3,distance:0,shiftX:0,shiftY:0,target:new Vector3()}
  const turn={azimuth:0,elevation:0,va:0,ve:0,held:false,rest:0,drift:motion.matches?0:look.drift,age:0}
  // Explore mode's offsets from the home camera, and the home Reset glides to.
  // homeView is the pose explore opens on (explore.pose), resting otherwise;
  // fitView the offsets the home box is fitted at (the pose's angles at zoom
  // 1, unless pose.fit is false).
  const RESTING={azimuth:0,elevation:0,zoom:1}
  const view={...RESTING},homeView={...RESTING},fitView={...RESTING}
  let exploring=false,busy=false,coarse=false,gliding=false,posedFit=false
  // The shadow coverage is also where the subject is: floors read it from
  // scene.userData.cover to centre their pool of light.
  const coverage={x:0,y:0,z:0,radius:10}
  const home0=normal(look.sunFrom)
  let light=home0.slice()
  let want=null,width=0,height=0,ratio=1,frame=0,dead=false,gone=false,shadowsDue=true,owed=false,lean=false,polished=false,last=0,streak=0,speed=0,heavy=0,began=0,hasFocus=false
  let samples=0,batch=0,jittered=false,programs=-1,born=performance.now(),quiet=0,nudged=false,fresh=true,warming=false
  scene.background=new Color(look.background)
  scene.userData.cover=coverage
  if(look.haze)scene.fog=new Fog(look.background,1,1000)
  scene.environment=room(g,{sky:look.sky,horizon:look.horizon,ground:look.ground,panels:look.panels})
  scene.environmentIntensity=look.environment
  renderer.toneMappingExposure=look.exposure
  const sun=new DirectionalLight(look.sun,look.sunPower)
  sun.castShadow=true
  sun.shadow.mapSize.set(look.shadowSize,look.shadowSize)
  sun.shadow.radius=look.softness
  sun.shadow.blurSamples=look.shadowSamples
  sun.shadow.bias=look.shadowBias
  sun.shadow.normalBias=look.shadowLift
  sun.shadow.intensity=look.shadowDepth
  const sky=new HemisphereLight(look.fill,look.bounce,look.fillPower)
  scene.add(sun,sun.target,sky)
  post(g)
  tune(g,scene,camera,look)
  host.prepend(canvas)
  // The shared canvas may still hold the last view's picture: never show it
  // under this view while the first frame is prepared.
  renderer.setRenderTarget(null)
  renderer.clear()
  canvas.dataset.rest='live'
  const unring=ring(host)
  if(look.studio)studio(g,look.studio).then(target=>{
    if(gone||gpu.lost)return
    scene.environment=target.texture
    // Without an explicit turn the studio's brightest source is swung round
    // to the side the sun comes from, so reflections agree with shadows.
    const key=studioKey(look.studio)
    scene.environmentRotation.y=look.studioTurn??(key?bearing(home0)[0]-bearing(key)[0]:0)
    scene.environmentIntensity=look.studioPower
    fresh=true
    invalidate(false)
  },()=>{})

  function normal(v){const l=Math.hypot(v[0],v[1],v[2])||1;return [v[0]/l,v[1]/l,v[2]/l]}
  // The shadow camera covers one sphere, so texels are spent on the subject.
  function shine(direction){
    centre.set(coverage.x,coverage.y,coverage.z)
    sun.target.position.copy(centre)
    sun.position.set(direction[0],direction[1],direction[2]).multiplyScalar(coverage.radius*2.5).add(centre)
    sun.target.updateMatrixWorld()
    sun.updateMatrixWorld()
  }
  function cover(point,radius){
    coverage.x=point[0];coverage.y=point[1];coverage.z=point[2];coverage.radius=radius
    shine(light)
    const lens=sun.shadow.camera
    lens.left=lens.bottom=-radius
    lens.right=lens.top=radius
    lens.near=radius*.4
    lens.far=radius*5
    lens.updateProjectionMatrix()
    shadowsDue=true
  }
  function aim(){
    const azimuth=pose.azimuth+turn.azimuth+view.azimuth,elevation=pose.elevation+turn.elevation+view.elevation,distance=pose.distance*view.zoom
    const flat=Math.cos(elevation)*distance
    camera.position.set(pose.target.x+Math.sin(azimuth)*flat,pose.target.y+Math.sin(elevation)*distance,pose.target.z+Math.cos(azimuth)*flat)
    camera.lookAt(pose.target)
    camera.updateMatrixWorld()
    if(hasFocus)g.passes.lens.uniforms.focus.value=spot.copy(focusPoint).applyMatrix4(camera.matrixWorldInverse).z*-1
  }
  // Fit the home box into the canvas minus the insets. The first fit and
  // every resize land at once; later calls glide there (the camera follows).
  function rest(glide){
    if(!width||!height||!options.home)return
    // In explore the view also learns the room clear of Close and the bottom
    // row; with explore.fill the kit fits the box into exactly that room.
    const size={width,height}
    const clear=exploring?explore?.room():null
    if(clear)size.room=clear
    const home=options.home(size)
    const inset={top:0,right:0,bottom:0,left:0,...home.inset,...(clear&&options.explore?.fill?clear:null)}
    const [a,b]=home.box
    const keep={azimuth:pose.azimuth,elevation:pose.elevation,distance:pose.distance,x:pose.target.x,y:pose.target.y,z:pose.target.z,shiftX:pose.shiftX,shiftY:pose.shiftY}
    pose.azimuth=home.azimuth
    pose.elevation=home.elevation
    pose.target.set((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2)
    camera.clearViewOffset()
    camera.aspect=width/height
    camera.updateProjectionMatrix()
    const roomW=Math.max(40,width-inset.left-inset.right),roomH=Math.max(40,height-inset.top-inset.bottom)
    const tan=Math.tan(camera.fov*Math.PI/360)
    const saved=[turn.azimuth,turn.elevation],explored={...view}
    turn.azimuth=turn.elevation=0
    Object.assign(view,fitView)
    let low=1,high=400,bounds
    const measure=distance=>{
      pose.distance=distance
      aim()
      let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9
      for(let i=0;i<8;i++){
        spot.set(i&1?b[0]:a[0],i&2?b[1]:a[1],i&4?b[2]:a[2]).applyMatrix4(camera.matrixWorldInverse)
        const depth=Math.max(.01,-spot.z)
        x0=Math.min(x0,spot.x/depth);x1=Math.max(x1,spot.x/depth)
        y0=Math.min(y0,spot.y/depth);y1=Math.max(y1,spot.y/depth)
      }
      return [x0,x1,y0,y1]
    }
    for(let i=0;i<28;i++){
      const middle=(low+high)/2
      bounds=measure(middle)
      const fits=(bounds[1]-bounds[0])*height/(2*tan)<=roomW&&(bounds[3]-bounds[2])*height/(2*tan)<=roomH
      if(fits)high=middle
      else low=middle
    }
    bounds=measure(high)
    const scale=height/(2*tan)
    want={azimuth:home.azimuth,elevation:home.elevation,distance:high,x:pose.target.x,y:pose.target.y,z:pose.target.z,
      shiftX:inset.left+roomW/2-(width/2+(bounds[0]+bounds[1])/2*scale),shiftY:inset.top+roomH/2-(height/2-(bounds[2]+bounds[3])/2*scale)}
    // Keep the key light's shadow of the home box inside the frame.
    // A shadow may run past the frame only where the subject itself does.
    // A fit at an opened pose keeps the key as it is: turning the camera
    // must not move the light (or rebake a floor's shadow).
    if(look.keepShadow&&!posedFit){
      camera.setViewOffset(width,height,-want.shiftX,-want.shiftY,width,height)
      let x0=-.985,x1=.985,y0=-.985,y1=.985
      for(let i=0;i<8;i++){
        spot.set(i&1?b[0]:a[0],i&2?b[1]:a[1],i&4?b[2]:a[2]).project(camera)
        x0=Math.min(x0,spot.x);x1=Math.max(x1,spot.x);y0=Math.min(y0,spot.y);y1=Math.max(y1,spot.y)
      }
      const fits=direction=>footprint(home.box,direction,a[1],look.shadowReach).every(p=>{
        spot.set(p[0],p[1],p[2]).project(camera)
        return spot.x>=x0&&spot.x<=x1&&spot.y>=y0&&spot.y<=y1
      })
      const next=keepInFrame(home0,fits,look.keySwing?home.azimuth:null,Math.min(look.keyHighest,bearing(home0)[1]+look.keyRise))
      if(next.some((v,i)=>Math.abs(v-light[i])>1e-6)){
        light=next;shine(light);shadowsDue=true
        for(const listener of relights)listener(light.slice())
      }
    }
    ;[turn.azimuth,turn.elevation]=saved
    Object.assign(view,explored)
    if(glide&&!motion.matches&&keep.distance){
      Object.assign(pose,{azimuth:keep.azimuth,elevation:keep.elevation,distance:keep.distance,shiftX:keep.shiftX,shiftY:keep.shiftY})
      pose.target.set(keep.x,keep.y,keep.z)
    }else settlePose(want)
    seat()
  }
  function settlePose(to){
    Object.assign(pose,{azimuth:to.azimuth,elevation:to.elevation,distance:to.distance,shiftX:to.shiftX,shiftY:to.shiftY})
    pose.target.set(to.x,to.y,to.z)
    want=null
  }
  function seat(){
    // Depth is spent where the subject is, so far cameras keep clean occlusion.
    camera.near=Math.max(look.near,pose.distance*Math.min(1,view.zoom)*.2)
    g.passes.lens.uniforms.nearClip.value=camera.near
    camera.setViewOffset(width,height,-pose.shiftX,-pose.shiftY,width,height)
    if(scene.fog){scene.fog.near=pose.distance*look.haze[0];scene.fog.far=pose.distance*look.haze[1]}
    aim()
  }
  function follow(dt){
    if(!want)return false
    let far=0
    for(const key of ['azimuth','elevation','distance','shiftX','shiftY']){
      pose[key]=ease(pose[key],want[key],dt,6.5)
      far=Math.max(far,Math.abs(pose[key]-want[key])/(key.startsWith('shift')?40:key==='distance'?4:.1))
    }
    for(const key of ['x','y','z']){
      pose.target[key]=ease(pose.target[key],want[key],dt,6.5)
      far=Math.max(far,Math.abs(pose.target[key]-want[key])*2)
    }
    if(far<.004)settlePose(want)
    seat()
    return Boolean(want)
  }
  function place(anchor){
    let shown=anchor.at(spot)!==false,edge=''
    spot.applyMatrix4(camera.matrixWorldInverse)
    const behind=spot.z>-camera.near,side=spot.x
    spot.applyMatrix4(camera.projectionMatrix)
    let x=(spot.x+1)*width/2,y=(1-spot.y)*height/2
    if(anchor.pad){
      const [top,right,bottom,left]=anchor.pad()
      if(behind){x=side<0?-1:width+1;y=height/2}
      if(x<left){x=left;edge='left'}else if(x>width-right){x=width-right;edge='right'}
      y=Math.max(top,Math.min(height-bottom,y))
    }else if(behind)shown=false
    if(anchor.shown!==shown){anchor.node.style.visibility=shown?'':'hidden';anchor.shown=shown}
    if(anchor.edge!==edge){anchor.node.dataset.edge=edge;anchor.edge=edge}
    if(shown)anchor.node.style.transform='translate('+Math.round(x*2)/2+'px,'+Math.round(y*2)/2+'px)'
  }
  function placed(){
    for(const anchor of anchors)place(anchor)
    for(const axis of axes)axis.place(stage.project,width,height)
    options.drawn?.()
  }
  // Puts the camera, the sun and its filter back where the live picture has them.
  function steady(){
    if(!jittered)return
    jittered=false
    camera.setViewOffset(width,height,-pose.shiftX,-pose.shiftY,width,height)
    shine(light)
    polish(false)
    shadowsDue=true
  }
  // The samples at rest are many and accumulate, so each can be cheap: a
  // sharp shadow filtered by a few taps, half the occlusion rays and almost
  // no denoising. The live picture keeps the smooth single-frame settings.
  function polish(on){
    const shade=g.passes.shade
    sun.shadow.radius=on?look.restSoftness:look.softness
    sun.shadow.blurSamples=on?4:look.shadowSamples
    shade.updateGtaoMaterial({samples:on?4:16})
    shade.updatePdMaterial(on?{rings:2,samples:4,radius:3}:{rings:4,samples:24,radius:8})
    spin(shade,0)
    // Depth of field comes only from moving the eye over the lens at rest,
    // which converges to a true blur; the bokeh pass only holds the focus.
    g.passes.lens.enabled=false
  }
  function draw(){
    steady()
    if(shadowsDue){renderer.shadowMap.needsUpdate=true;shadowsDue=false}
    // Live frames go through the same linear target as the samples at rest,
    // so every material compiles once and transparent sheets blend alike.
    if(lean)renderer.render(scene,camera)
    else quad(g,null,2,{source:chain(g,false).texture,falloff:keySide(),rise:look.skyFall})
    polished=lean
    placed()
    // The camera in use, for harnesses that check a gesture left it alone.
    const posed=camera.matrixWorld.elements.map(v=>v.toFixed(4)).join(' ')
    if(canvas.dataset.camera!==posed)canvas.dataset.camera=posed
  }
  // Where the key comes from on screen: the subject centre and a point toward
  // the light, projected. The falloff centre sits beyond the frame centre on
  // that side.
  const keyed=new Vector4(.5,.5,0,1)
  function keySide(){
    spot.set(coverage.x,coverage.y,coverage.z).project(camera)
    const x0=spot.x,y0=spot.y,aspect=width/Math.max(1,height)
    spot.set(coverage.x+light[0]*coverage.radius,coverage.y+light[1]*coverage.radius,coverage.z+light[2]*coverage.radius).project(camera)
    let dx=(spot.x-x0)*aspect,dy=spot.y-y0
    const l=Math.hypot(dx,dy)
    if(l<1e-4){dx=0;dy=1}else{dx/=l;dy/=l}
    return keyed.set(.5+.6*dx/aspect,.5+.6*dy,look.falloff,aspect)
  }
  // Quiet labels (.stage-quiet, and the labels of a quiet axis) carry no pill.
  // Once the picture is still, the pixels behind each one are read back from
  // the frame just drawn, and a label whose text would read under 4.5:1
  // against them gets data-backed, a tight backing (stage-kit.css). Nothing is
  // read while anything moves; a view without quiet labels never reads.
  let sample=new Uint8Array(4)
  function legible(){
    const scope=host.parentElement||host
    const nodes=scope.querySelectorAll('.stage-quiet,.stage-axis-quiet>span')
    if(!nodes.length)return
    const gl=renderer.getContext(),box=canvas.getBoundingClientRect()
    if(!box.width||!box.height)return
    const sx=canvas.width/box.width,sy=canvas.height/box.height
    for(const node of nodes){
      const style=getComputedStyle(node),r=node.getBoundingClientRect()
      if(style.visibility==='hidden'||style.display==='none'||!r.width||!r.height)continue
      const x0=Math.max(0,Math.floor((r.left-box.left)*sx)),x1=Math.min(canvas.width,Math.ceil((r.right-box.left)*sx))
      const y0=Math.max(0,Math.floor((r.top-box.top)*sy)),y1=Math.min(canvas.height,Math.ceil((r.bottom-box.top)*sy))
      if(x1<=x0||y1<=y0)continue
      const w=x1-x0,h=y1-y0
      if(sample.length<w*h*4)sample=new Uint8Array(w*h*4)
      const pixels=sample.subarray(0,w*h*4)
      try{gl.readPixels(x0,canvas.height-y1,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels)}catch{continue}
      // Every ink the label holds (a <b> value, a tone) must read, not only its own.
      const inks=[style.color]
      for(const inner of node.querySelectorAll('*'))inks.push(getComputedStyle(inner).color)
      const need=inks.some(ink=>{const text=colour(ink);return Boolean(text)&&backing(text,pixels)})
      if(need!==node.hasAttribute('data-backed'))node.toggleAttribute('data-backed',need)
    }
  }
  function rested(state){
    const next=lean?'lean':state
    if(canvas.dataset.rest!==next)canvas.dataset.rest=next
  }
  // One converging step: the live picture becomes the base the first time,
  // then as many samples as the frame budget allows accumulate and the mean
  // fades in over the base.
  function converge(gap){
    renderer.getDrawingBufferSize(drawing)
    const store=restTargets(g,drawing.x,drawing.y),[first,second,base,read,write]=store.targets
    if(samples===0){
      steady()
      renderer.shadowMap.needsUpdate=true
      shadowsDue=false
      // No sampler may read the target being written, even one this mode ignores.
      quad(g,base,0,{source:chain(g,false).texture,previous:first.texture,base:first.texture,weight:1})
      batch=1
    }else batch=pace(batch,gap,look.samples-samples,look.restBatch)
    if(!jittered){polish(true);jittered=true}
    const r=renderer.getPixelRatio()
    // A thin lens matched to the bokeh filter: the same blur at the focus.
    const focus=hasFocus?Math.max(camera.near*2,g.passes.lens.uniforms.focus.value):pose.distance
    const pixels=height/(2*Math.tan(camera.fov*Math.PI/360)),aperture=look.aperture>0?look.aperture*width*focus*focus/pixels:0
    eye.copy(camera.position)
    for(let i=0;i<batch;i++){
      const k=samples++,p=restSample(k)
      let x=p.x/r,y=p.y/r
      if(aperture){
        const ax=p.lens[0]*aperture,ay=p.lens[1]*aperture
        camera.position.copy(eye).addScaledVector(side.setFromMatrixColumn(camera.matrixWorld,0),ax).addScaledVector(rise.setFromMatrixColumn(camera.matrixWorld,1),ay)
        camera.updateMatrixWorld()
        x-=ax*pixels/focus;y+=ay*pixels/focus
      }
      camera.setViewOffset(width,height,-pose.shiftX+x,-pose.shiftY+y,width,height)
      shine(spread(light,p.sun[0],p.sun[1],look.sunSize))
      renderer.shadowMap.needsUpdate=true
      spin(g.passes.shade,p.turn)
      const into=k&1?second:first,from=k&1?first:second
      quad(g,into,0,{source:chain(g,true,read,write).texture,previous:from.texture,base:base.texture,weight:1/(k+1)})
      store.latest=into
    }
    if(aperture){camera.position.copy(eye);camera.updateMatrixWorld()}
    camera.setViewOffset(width,height,-pose.shiftX,-pose.shiftY,width,height)
    quad(g,null,1,{base:base.texture,previous:store.latest.texture,fade:reveal(samples),falloff:keySide(),rise:look.skyFall})
    placed()
    rested(samples>=look.samples?'still':'converging')
    if(samples>=look.samples)legible()
  }
  // Orbit: velocity while held, glide on release, then a spring to rest. A
  // drift is one slow arrival move that ends in the home pose.
  function swing(dt){
    const limit=look.orbit
    if(turn.drift&&!turn.held&&!motion.matches&&!stage.slow){
      turn.age+=dt
      const t=Math.min(1,turn.age/1.2),glide=1-(1-t)**3
      turn.azimuth=turn.drift*3*(1-glide)
      if(t>=1){turn.drift=0;turn.azimuth=0}
      return true
    }
    if(turn.held)return false
    if(!turn.azimuth&&!turn.elevation&&!turn.va&&!turn.ve)return false
    if(motion.matches){turn.azimuth=turn.elevation=turn.va=turn.ve=0;return false}
    turn.rest+=dt
    const pull=turn.rest>limit.rest?52:0,damp=turn.rest>limit.rest?14:4.5
    turn.va+=(-pull*turn.azimuth-damp*turn.va)*dt
    turn.ve+=(-pull*turn.elevation-damp*turn.ve)*dt
    turn.azimuth=Math.max(-limit.azimuth,Math.min(limit.azimuth,turn.azimuth+turn.va*dt))
    turn.elevation=Math.max(-limit.elevation,Math.min(limit.elevation,turn.elevation+turn.ve*dt))
    if(pull&&Math.abs(turn.azimuth)<.0004&&Math.abs(turn.elevation)<.0004&&Math.abs(turn.va)<.002&&Math.abs(turn.ve)<.002){
      turn.azimuth=turn.elevation=turn.va=turn.ve=0
    }
    return true
  }
  // Reset in explore mode: the camera glides home; the selection stays.
  function glide(dt){
    if(!gliding)return false
    let far=0
    for(const key of ['azimuth','elevation','zoom']){
      view[key]=ease(view[key],homeView[key],dt,7)
      far=Math.max(far,Math.abs(view[key]-homeView[key]))
    }
    if(far<1e-4){Object.assign(view,homeView);gliding=false}
    seat()
    return true
  }
  function viewLimits(){
    return {azimuth:1.05,low:Math.max(-.45,.04-pose.elevation),high:Math.min(1.15,1.36-pose.elevation),near:.55,far:1.7}
  }
  // The camera explore mode drives, in offsets from the home pose.
  const steering={
    get:()=>({...view}),
    set(next){gliding=false;Object.assign(view,clampView(next,viewLimits()));seat();nudged=true;invalidate(false)},
    home(smooth){
      if(smooth&&!motion.matches)gliding=true
      else{gliding=false;Object.assign(view,homeView);seat()}
      nudged=true
      invalidate(false)
    },
    busy(on){
      if(busy===on)return
      busy=coarse=on
      if(width){width=0;resize()}
      invalidate(false)
    },
    // Opening glides to the view's declared pose (a jump under reduced
    // motion), fitted at that angle unless pose.fit is false; closing puts
    // the resting camera back. Without a pose nothing changes.
    open(on){
      exploring=on
      const declared=on?options.explore?.pose:null
      const asked=typeof declared==='function'?declared({width:stage.width,height:stage.height,room:explore?.room()??null}):declared
      Object.assign(homeView,opened(asked,viewLimits()))
      posedFit=Boolean(asked)&&asked.fit!==false
      Object.assign(fitView,posedFit?{azimuth:homeView.azimuth,elevation:homeView.elevation,zoom:1}:RESTING)
      if(!on){gliding=false;Object.assign(view,RESTING)}
      if(width){width=0;resize()}
      if(on&&asked){
        // The limits follow the resting elevation, which the open fit may change.
        Object.assign(homeView,opened(asked,viewLimits()))
        if(motion.matches){gliding=false;Object.assign(view,homeView);seat()}
        else gliding=true
        nudged=true
      }
      invalidate(false)
    },
    get limits(){return viewLimits()}
  }

  // New objects or a new environment mean new shader programs. Compiling them
  // in the middle of a frame blocks the page for up to a second on Direct3D,
  // so they are compiled first, in parallel where the browser can, while the
  // page stays responsive; the frame is drawn once they are ready.
  function warm(){
    fresh=false
    warming=true
    aim()
    placed()
    const target=renderer.getRenderTarget()
    let done
    try{
      renderer.setRenderTarget(g.composer.readBuffer)
      done=renderer.compileAsync(scene,camera)
      // The post passes, live and at rest, compile once per page.
      if(!g.warmed){g.warmed=true;done=Promise.all([done,...prewarm()])}
    }catch{done=Promise.resolve()}
    finally{renderer.setRenderTarget(target)}
    const ready=()=>{
      if(!warming)return
      warming=false
      last=0
      if(!dead&&!frame)frame=requestAnimationFrame(tick)
    }
    done.then(ready,ready)
    // A driver that never reports completion must not hold the stage.
    setTimeout(ready,2000)
  }
  // Occlusion in both its live and its at-rest settings and the finishing
  // pass, so the first converging sample does not stop the page to compile.
  function prewarm(){
    const {shade}=g.passes,quad=g.finish.scene.children[0].geometry,jobs=[]
    const pick=()=>{
      const set=new Scene()
      for(const material of [shade.gtaoMaterial,shade.pdMaterial,shade.blendMaterial,shade.normalMaterial,g.finish.material]){
        if(!material)continue
        const mesh=new Mesh(quad,material)
        mesh.frustumCulled=false
        set.add(mesh)
      }
      return set
    }
    for(const on of [true,false]){polish(on);jobs.push(renderer.compileAsync(pick(),g.finish.camera))}
    renderer.setRenderTarget(null)
    jobs.push(renderer.compileAsync(pick(),g.finish.camera))
    return jobs.map(job=>job.catch(()=>{}))
  }
  function tick(now){
    frame=0
    if(dead||gpu.lost||warming)return
    if(fresh&&!lean){warm();return}
    const gap=last?now-last:16.7
    const dt=Math.min(.25,gap/1000)
    last=now
    let moving=nudged
    nudged=false
    for(const update of updaters)if(update(dt,now)===true)moving=owed=true
    if(swing(dt))moving=true
    if(follow(dt))moving=true
    if(glide(dt))moving=true
    aim()
    // The lean path redraws shadows once things stop, not on every frame.
    if(owed&&!(lean&&moving)){shadowsDue=true;owed=false}
    // Anything that moved or changed shows the live picture at once.
    if(moving||stage.stale){
      samples=0
      quiet=now
      stage.stale=false
      rested('live')
      draw()
      if(moving){
        // Judge speed only on consecutive moving frames.
        streak++
        if(streak>2){
          speed=speed?speed*.85+gap*.15:gap
          // Start-up hitches and frames that compiled shaders are not a slow device.
          began||=now
          const compiled=renderer.info.programs?.length??0
          if(compiled!==programs){programs=compiled;heavy=0}
          else heavy=now-began>900&&now-born>3000&&gap>60?heavy+1:0
          if(!lean&&heavy>5)degrade()
        }
      }else{streak=0;speed=0}
      if(lean&&!moving){polished=true;last=0;legible();return}
      frame=requestAnimationFrame(tick)
      return
    }
    streak=0
    speed=0
    if(lean){
      // Every arrival at rest rechecks the quiet labels: the picture behind them may have moved.
      if(!polished||shadowsDue){draw();polished=true}
      legible()
      rested('lean')
      last=0
      return
    }
    // Shadows owed after motion start the convergence again.
    if(shadowsDue){samples=0;shadowsDue=false}
    // A held press is an interaction even between moves: the next move draws.
    if(samples>=look.samples||grip||busy){last=0;return}
    // Converge only once nothing has changed for a moment.
    if(now-quiet<look.settle){frame=requestAnimationFrame(tick);return}
    converge(gap)
    if(samples<look.samples)frame=requestAnimationFrame(tick)
    else last=0
  }
  // Lean path for slow devices: no post, a smaller and cheaper shadow, fewer pixels.
  function degrade(){
    if(lean)return
    lean=stage.slow=true
    sun.shadow.mapSize.set(1024,1024)
    sun.shadow.blurSamples=4
    sun.shadow.radius=Math.min(look.softness,3)
    look.softness=sun.shadow.radius
    sun.shadow.map?.dispose()
    sun.shadow.map=null
    shadowsDue=true
    if(width){width=0;resize()}
  }
  function invalidate(shadows=true){
    if(shadows)shadowsDue=true
    stage.stale=true
    if(!frame&&!dead)frame=requestAnimationFrame(tick)
  }
  function resize(){
    const w=host.clientWidth,h=host.clientHeight
    let next=Math.min(devicePixelRatio||1,lean?1.25:w*h>900000?1.5:2)
    // Fewer pixels while the explore camera moves; full quality at rest.
    if(coarse)next=Math.max(.6,next*.55)
    if(dead||!w||!h||(w===width&&h===height&&next===ratio))return
    width=w;height=h;ratio=next
    renderer.setPixelRatio(ratio)
    renderer.setSize(w,h,false)
    g.composer.setPixelRatio(ratio)
    g.composer.setSize(w,h)
    g.passes.lens.uniforms.aspect.value=w/h
    stage.width=w;stage.height=h
    rest(false)
    invalidate()
  }
  const watch=new ResizeObserver(resize)
  watch.observe(host)
  // A moved window or a zoom changes the device pixel ratio without a resize.
  let density=null
  const redensity=()=>{
    density?.removeEventListener('change',redensity)
    if(dead)return
    density=matchMedia('(resolution: '+(devicePixelRatio||1)+'dppx)')
    density.addEventListener('change',redensity)
    resize()
  }

  // Pointer: a view supplies hit(ray). A press on a hit drags the view's own
  // selection, a press on empty space turns the camera.
  let grip=null
  const seen={x:NaN,y:NaN}
  const cast=event=>{
    const box=canvas.getBoundingClientRect()
    ndc.set((event.clientX-box.left)/box.width*2-1,1-(event.clientY-box.top)/box.height*2)
    ray.setFromCamera(ndc,camera)
    return ray.ray
  }
  function down(event){
    if(dead||!event.isPrimary||event.button>0||!options.pointer)return
    turn.drift=0
    const hit=options.pointer.hit(cast(event),event)
    // A finger may be starting a page scroll, so its press waits for a tap or a sideways drag.
    grip={id:event.pointerId,x:event.clientX,y:event.clientY,hit,moved:false,wait:hit!==null&&event.pointerType==='touch',time:event.timeStamp,from:{x:event.clientX,y:event.clientY,t:event.timeStamp,type:event.pointerType}}
    try{host.setPointerCapture(event.pointerId)}catch{}
    if(hit===null){turn.held=true;turn.va=turn.ve=0}
    else if(!grip.wait)options.pointer.press?.(hit,event)
  }
  function move(event){
    if(dead||!options.pointer)return
    if(grip&&event.pointerId===grip.id){
      const dx=event.clientX-grip.x,dy=event.clientY-grip.y
      if(!grip.moved){
        if(Math.hypot(dx,dy)<4||(grip.wait&&Math.abs(dx)<=Math.abs(dy)))return
        grip.moved=true
        if(grip.wait){grip.wait=false;options.pointer.press?.(grip.hit,event)}
      }
      if(grip.hit!==null){options.pointer.drag?.(cast(event),event);return}
      const dt=Math.max(.004,(event.timeStamp-grip.time)/1000),limit=look.orbit
      const before=turn.azimuth,above=turn.elevation
      turn.azimuth=Math.max(-limit.azimuth,Math.min(limit.azimuth,turn.azimuth-dx*.0042))
      if(event.pointerType!=='touch')turn.elevation=Math.max(-limit.elevation,Math.min(limit.elevation,turn.elevation+dy*.003))
      turn.va=(turn.azimuth-before)/dt*.5
      turn.ve=(turn.elevation-above)/dt*.5
      grip.x=event.clientX;grip.y=event.clientY;grip.time=event.timeStamp
      nudged=true
      invalidate(false)
      return
    }
    if(event.pointerType!=='mouse'||!moved(event,seen))return
    turn.drift=0
    options.pointer.hover?.(options.pointer.hit(cast(event),event),event)
  }
  function up(event){
    if(!grip||event.pointerId!==grip.id)return
    const held=grip
    grip=null
    turn.held=false
    turn.rest=0
    // A finger that waited counts when it lifts where it landed, however long
    // it rested: a scroll travels, and a browser that takes the gesture over
    // sends pointercancel instead.
    if(held.wait&&event.type==='pointerup'&&tapped(held.from,{x:event.clientX,y:event.clientY,t:event.timeStamp}))options.pointer.press?.(held.hit,event)
    if(!held.moved&&held.hit===null&&event.type==='pointerup')options.pointer.miss?.(event)
    if(held.hit!==null)options.pointer.release?.(event)
    invalidate(false)
  }
  const leave=event=>{if(!dead&&event.pointerType==='mouse'&&!grip)options.pointer?.hover?.(null,event)}
  // A view that scrubs hands pointer, touch and keys to the scrubber: a
  // sideways drag selects, a vertical one scrolls the page, and the camera
  // moves only in explore mode. Other views keep the press, drag and orbit path.
  let scrubs=null,explore=null
  if(options.scrub){
    const s=options.scrub
    const span=()=>{
      if(s.span)return s.span()
      const [a,b]=s.axis(),p=stage.project(a[0],a[1],a[2],[0,0]),q=stage.project(b[0],b[1],b[2],[0,0])
      return p&&q?[p[0],p[1],q[0],q[1]]:[0,height/2,width,height/2]
    }
    scrubs=scrubber(host,{...s,span})
    host.classList.add('stage-host')
    if(options.explore!==false){
      const e=options.explore||{}
      explore=explorer({host,frame:e.frame||host.parentElement,before:e.before,label:e.label,text:e.text,dock:e.dock,lift:e.lift,scrub:s,paused:scrubs,camera:steering})
    }
  }else{
    host.addEventListener('pointerdown',down)
    host.addEventListener('pointermove',move)
    host.addEventListener('pointerup',up)
    host.addEventListener('pointercancel',up)
    host.addEventListener('pointerleave',leave)
  }
  function unscrub(){
    explore?.destroy()
    scrubs?.destroy()
    explore=scrubs=null
    host.classList.remove('stage-host')
  }
  const calm=()=>{if(motion.matches){turn.drift=0;turn.azimuth=0}invalidate(false)}
  motion.addEventListener('change',calm)

  const stage={
    scene,camera,renderer,sun,sky,width:0,height:0,slow:false,stale:true,
    get still(){return motion.matches},
    get turning(){return turn.held},
    // True while explore mode holds the stage over the page.
    get exploring(){return exploring},
    // The scrubbed reading changed outside a gesture: update the slider's value.
    synced(){scrubs?.sync();explore?.sync()},
    // The key light direction in use, after keepShadow lifted it if needed.
    get light(){return light.slice()},
    // Calls back with the new key direction whenever a resize moves it (for
    // example phone to desktop). Returns the unsubscribe. ground() uses it to
    // rebake, so a view does not have to.
    relit(listener){relights.add(listener);return ()=>relights.delete(listener)},
    add(...items){scene.add(...items);fresh=true;invalidate();return items[0]},
    own(...items){for(const item of items)owned.add(item);return items[0]},
    cover,invalidate,
    animate(update){updaters.add(update);invalidate();return ()=>updaters.delete(update)},
    anchor(node,at,pad){const anchor={node,at,pad,shown:null,edge:null};anchors.add(anchor);invalidate(false);return anchor},
    // Numbered axes (see stage-axes.js): set(spec) whenever the data or its
    // scale changes; the kit places the labels on every drawn frame.
    axes(){
      const layer=axisLayer(host)
      axes.add(layer)
      return {set(spec){layer.set(spec);invalidate(false)},release(){axes.delete(layer);layer.release()}}
    },
    focus(point){focusPoint.set(point[0],point[1],point[2]);hasFocus=true},
    // Canvas pixel position of a world point, or null when it is behind the camera.
    project(x,y,z,out=[0,0]){
      spot.set(x,y,z).applyMatrix4(camera.matrixWorldInverse)
      if(spot.z>-camera.near)return null
      spot.applyMatrix4(camera.projectionMatrix)
      out[0]=(spot.x+1)*width/2;out[1]=(1-spot.y)*height/2
      return out
    },
    // World units covered by one CSS pixel at a point, at the resting camera.
    pixels(x,y,z){
      const depth=-spot.set(x,y,z).applyMatrix4(camera.matrixWorldInverse).z
      return worldPerPixel(Math.max(camera.near,depth),camera.fov,height||1)
    },
    // A half width that keeps a bar at least `least` CSS pixels wide there.
    atLeast(half,x,y,z,least=2.5){
      const depth=-spot.set(x,y,z).applyMatrix4(camera.matrixWorldInverse).z
      return minHalf(half,Math.max(camera.near,depth),camera.fov,height||1,least)
    },
    pick(event,items){cast(event);return ray.intersectObjects(items,true)[0]||null},
    // The camera ray under a pointer event.
    ray(event){return cast(event)},
    refit(glide=true){rest(glide);invalidate(false)},
    // Stops idle camera motion: an arrival in progress springs home at once.
    settle(){if(turn.drift){turn.drift=0;turn.rest=look.orbit.rest}},
    // A lost context. Focus on the slider, the Explore button or inside the
    // open overlay goes back to the host once the view's fallback has taken it
    // (a flat chart scrubs the same host), so the keys keep working.
    fail(){
      dead=true
      cancelAnimationFrame(frame)
      const doc=host.ownerDocument,held=doc.activeElement
      const had=Boolean(scrubs)&&held!==doc.body&&(host.contains(held)||held===explore?.button||Boolean(explore?.open))
      unscrub()
      options.lost?.()
      if(had&&host.isConnected&&host.hasAttribute('tabindex'))host.focus({preventScroll:true})
    },
    dispose(){
      if(gone)return
      gone=dead=true
      if(gpu.revive===options.restored)gpu.revive=null
      cancelAnimationFrame(frame)
      watch.disconnect()
      density?.removeEventListener('change',redensity)
      motion.removeEventListener('change',calm)
      host.removeEventListener('pointerdown',down)
      host.removeEventListener('pointermove',move)
      host.removeEventListener('pointerup',up)
      host.removeEventListener('pointercancel',up)
      host.removeEventListener('pointerleave',leave)
      unscrub()
      unring()
      sun.shadow.map?.dispose()
      sun.dispose()
      sky.dispose()
      for(const item of owned)item.dispose()
      for(const axis of axes)axis.release()
      owned.clear();updaters.clear();anchors.clear();relights.clear();axes.clear()
      if(canvas.parentNode===host)canvas.remove()
      delete canvas.dataset.rest
      if(owner?.stage===stage)owner=null
    }
  }
  owner={stage,revive:options.restored}
  if(g.soft)degrade()
  redensity()
  resize()
  return stage
}

// A seamless studio floor that curves up into its own backdrop.
export function cove({width=160,front=60,back=-9,radius=5,height=40,level=0}={}){
  const profile=[[front,level,0,1],[back+radius,level,0,1]]
  for(let i=1;i<=16;i++){
    const a=i/16*Math.PI/2
    profile.push([back+radius-Math.sin(a)*radius,level+radius-Math.cos(a)*radius,Math.sin(a),Math.cos(a)])
  }
  profile.push([back,level+height,1,0])
  // uv: x across the width, y along the sweep from the front edge to the top of the wall.
  const positions=[],normals=[],uvs=[],index=[],total=front-back-radius+Math.PI/2*radius+height-radius
  let run=0
  profile.forEach(([z,y,nz,ny],i)=>{
    if(i)run+=Math.hypot(z-profile[i-1][0],y-profile[i-1][1])
    positions.push(-width/2,y,z,width/2,y,z)
    normals.push(0,ny,nz,0,ny,nz)
    uvs.push(0,run/total,1,run/total)
    if(i)index.push(i*2-2,i*2-1,i*2,i*2-1,i*2+1,i*2)
  })
  const geometry=new BufferGeometry()
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3))
  geometry.setAttribute('uv',new Float32BufferAttribute(uvs,2))
  geometry.setAttribute('normal',new Float32BufferAttribute(normals,3))
  geometry.setIndex(index)
  return geometry
}

// A layout change under a resting pointer fires a move with no travel.
// Only real travel counts as a hover.
export function moved(event,seen){
  const real=event.movementX!==0||event.movementY!==0||(!Number.isNaN(seen.x)&&(event.screenX!==seen.x||event.screenY!==seen.y))
  seen.x=event.screenX;seen.y=event.screenY
  return real
}

// Tells a tap from a scroll for flat charts and other touch targets. Call
// down() on pointerdown and act on pointerup only when up() returns true: a
// finger that travelled was scrolling the page. A finger that rested and
// lifted in place still counts, as in the 3D stage; pass hold (ms) to refuse
// long presses. Mouse and pen presses always count.
//   const touch=tap()
//   node.addEventListener('pointerdown',event=>touch.down(event))
//   node.addEventListener('pointerup',event=>{if(touch.up(event))select(event)})
export function tap(slop=10,hold=Infinity){
  let from=null
  return {
    down(event){from={x:event.clientX,y:event.clientY,t:event.timeStamp,type:event.pointerType}},
    // True while a press is down and has not yet travelled past the slop.
    still(event){return Boolean(from)&&(from.type!=='touch'||Math.hypot(event.clientX-from.x,event.clientY-from.y)<slop)},
    up(event){const start=from;from=null;return tapped(start,{x:event.clientX,y:event.clientY,t:event.timeStamp},slop,hold)},
    cancel(){from=null}
  }
}

// Frame-rate independent approach to a target. Returns the new value. It
// lands within 1e-4, absolute: pass snap for values on a larger scale.
export function ease(value,target,dt,speed=11,snap=1e-4){
  return approach(value,target,dt,speed,snap)
}
