import { createStage, ease } from './stage-kit.js'
import { paint, phone, daylight, materials, corners, blocks, block, ground } from './clay-world.js'
import { BufferGeometry, BufferAttribute, Mesh, MeshStandardMaterial, MeshPhysicalMaterial, SphereGeometry, TorusGeometry, Color } from '../lib/three.js'
import { levels } from '../lib/levels.js'
import { flatVault, scrubbing, tagItems, bandRuns, edgeRuns, anchored } from './risk-flat.js'
import { tagLayer, footprint } from './risk-labels.js'
import { riskCut, riskFace, riskRules, riskRuler } from './risk-cut.js'

// The account as one porcelain block. Its face is the chart, read front on:
// balance (navy) over equity (red) on one money axis, time left to right.
// Where equity is below balance the face is cut away between the two lines
// and the cut goes into the block as deep as the open loss, on a ruler cut
// into the block's top (app/risk-cut.js). One key light from the front left
// lights the cut's lower wall and lets the rim above throw its shadow into
// it, so a deeper loss is a deeper, darker cut with a longer lit ledge. The
// block is as thick as the ruler: its depth is the scale, nothing else.
// A deposit lifts both lines together (drawn in cash grey, not as gain), so
// the cut keeps its depth across it. The chosen decline's climb back is a
// jade cord on equity, the cash flow and the latest snapshot are beads, and
// one cursor marks the snapshot the headline reads. Text states every value.
// The block is as tall as the room allows for its width (aspect is the free
// height over the free width), within limits that keep the levels readable.
export function sizes(compact,aspect=compact?1.3:.4){
  // cut: the ruler's full depth, the block's thickness behind its face.
  const d=compact
    ?{compact,L:5.9,post:1.3,end:.46,foot:.62,roof:.16,front:0,cut:1.6,cord:.034}
    :{compact,L:11.8,post:1.0,end:.42,foot:.42,roof:.22,front:0,cut:1.3,cord:.024}
  const room=(d.L+d.post+d.end)*aspect-d.foot-d.roof-.1
  d.deep=Math.round(Math.max(compact?3:2.4,Math.min(compact?7.6:5.2,room))*20)/20
  return d
}
// A long lens: at this field of view the block is nearly orthographic, so
// dates sit on one baseline and levels stay level and evenly spaced. The
// camera stands above and to the right, away from the key, so the cut's lit
// ledge and the rim's shadow both show.
const REST={azimuth:0,elevation:.42}
const look={...daylight,fov:9,drift:0,occlusion:.3,softness:1.5,sunFrom:[-.5,.62,.6],sun:'#fffaf5',bounce:'#eef0f5',orbit:{azimuth:.3,elevation:.12,rest:.8}}
const none={hx:0}
let fine=null,rough=null

const geometry=(position,normal,index,colour)=>{
  const g=new BufferGeometry()
  g.setAttribute('position',new BufferAttribute(position,3))
  g.setAttribute('normal',new BufferAttribute(normal,3))
  if(colour)g.setAttribute('color',new BufferAttribute(colour,3))
  g.setIndex(index)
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
  return geometry(new Float32Array(pos),new Float32Array(nrm),idx,new Float32Array(col))
}

// The block behind the face: top, sides, foot and back, as thick as the ruler.
// The face itself is drawn from the data (riskFace), with the cut left open.
function slab(x0,x1,floor,top,back){
  const pos=[],nrm=[],idx=[]
  const quad=(corners,n)=>{
    const v=pos.length/3
    for(const c of corners){pos.push(...c);nrm.push(...n)}
    idx.push(v,v+1,v+2,v,v+2,v+3)
  }
  quad([[x0,top,0],[x1,top,0],[x1,top,back],[x0,top,back]],[0,1,0])
  quad([[x0,floor,back],[x1,floor,back],[x1,floor,0],[x0,floor,0]],[0,-1,0])
  quad([[x1,floor,0],[x1,floor,back],[x1,top,back],[x1,top,0]],[1,0,0])
  quad([[x0,floor,back],[x0,floor,0],[x0,top,0],[x0,top,back]],[-1,0,0])
  quad([[x1,floor,back],[x0,floor,back],[x0,top,back],[x1,top,back]],[0,0,-1])
  return geometry(new Float32Array(pos),new Float32Array(nrm),idx)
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

function model(host,targets,handlers){
  const {matte,glaze,line}=materials()
  fine||=corners(6)
  rough||=corners(3)
  const tags=tagLayer(targets.ties)
  // The block: a whiter porcelain than the shared set, so the face stands clear of the room.
  const face=new MeshPhysicalMaterial({color:'#fdfdfe',emissive:'#eef2f9',emissiveIntensity:.16,roughness:.5,metalness:0,sheen:.5,sheenRoughness:.45,sheenColor:new Color('#ffffff'),clearcoat:.2,clearcoatRoughness:.35})
  // The inside of the cut: one fired clay, matte, so light alone tells how deep it goes.
  const clay=new MeshStandardMaterial({vertexColors:true,roughness:.72,metalness:0,emissive:'#b8442b',emissiveIntensity:.1})
  // The ruler on the cut itself: a fine dark line wherever the cut's surface passes a ruler
  // depth, so its walls carry strata (count them to read the depth) and its floor carries the
  // contours where the loss crossed each amount. Antialiased by the screen rate of change.
  const strata={value:1e9}
  clay.onBeforeCompile=shader=>{
    shader.uniforms.strata=strata
    shader.vertexShader='varying float vCut;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvCut=abs(position.z);')
    shader.fragmentShader='varying float vCut;\nuniform float strata;\n'+shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n{float q=vCut/strata,w=max(fwidth(q),1e-5),f=abs(fract(q+.5)-.5)/w;diffuseColor.rgb*=mix(1.,.58,(1.-clamp(f-.6,0.,1.))*step(.5,q));}')
  }
  clay.customProgramCacheKey=()=>'risk-strata'
  const rope=new MeshStandardMaterial({vertexColors:true,roughness:.42,metalness:0})
  const etch=new MeshStandardMaterial({vertexColors:true,roughness:.9,metalness:0})
  const bits=blocks(rough,96),rods=blocks(fine,1)
  let rules=blocks(rough,1)
  const bitMesh=new Mesh(bits,matte),rodMesh=new Mesh(rods,matte)
  const bead=new SphereGeometry(.068,20,14),ring=new TorusGeometry(.085,.03,10,28)
  const rider=new Mesh(bead,glaze),beads=[0,1,2,3].map(()=>new Mesh(bead,line)),halo=new Mesh(ring,glaze)
  const spot=[0,0]
  let stage=null,d=sizes(false),set=null,built=[],hung=[],flat=null,chart=null,parked=[],later=0
  let data=null,selected=-1,hovered=-1,slide=0,slideGoal=0,room=null,scale=1,live=false,perUnit=1,ruler=[]
  let seen='',print=[],plot=null
  const top=()=>-d.roof,bottom=()=>-d.roof-d.deep,floorY=()=>-d.roof-d.deep-d.foot
  const left=()=>-d.L/2-d.post,right=()=>d.L/2+d.end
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
    built=[new Mesh(slab(left(),right(),floorY(),0,-d.cut),face)]
    for(const mesh of built){mesh.castShadow=mesh.receiveShadow=true;mesh.frustumCulled=false}
    stage.add(...built)
    set=ground(stage,{boxes:[[left(),floorY(),-d.cut,right(),0,d.front]],depth:.3})
  }
  function refresh(){
    scale=d.deep/Math.max(1e-12,data.top-data.floor)
    seen=''
    hang()
    marks()
  }
  const ink={balance:paint.cord,equity:new Color('#b23f28'),climb:new Color('#23805f'),open:new Color('#8f9ab0'),cash:new Color('#8f9ab0')}
  const tone={loss:new Color('#ec9a7e'),floor:new Color('#b9472c'),gain:new Color('#4d9c82')}
  // The face, the cut and the cords for this data and scale.
  function hang(){
    for(const old of hung){stage.scene.remove(old);old.geometry.dispose()}
    hung=[]
    if(!data)return
    const runs=bandRuns(data.hi,data.lo,xAt,v=>yOf(v))
    // The ruler: round amounts down to past the widest gap, its last mark at the block's full depth.
    let widest=0
    for(let i=0;i<data.n;i++)if(Number.isFinite(data.hi[i])&&Number.isFinite(data.lo[i]))widest=Math.max(widest,data.hi[i]-data.lo[i])
    const marks0=riskRuler(widest,1,3)
    perUnit=d.cut/Math.max(1e-12,marks0.at(-1).value)
    ruler=riskRuler(widest,perUnit,3)
    // Strata at the finer round step (500 where the ruler names 1,000s), each a line on the cut.
    const fine=riskRuler(widest,perUnit,5)
    strata.value=fine.length>1?fine[1].depth:1e9
    // Depth per unit of height on the face: the same at every snapshot.
    const k=perUnit/scale
    const c=riskCut(runs,{k})
    const col=new Float32Array(c.sign.length*3)
    // The floor is fired darker than the walls, so the wall's lit band between rim and floor reads as a drop.
    c.sign.forEach((s,v)=>{const t=s<0?(c.part[v]===1?tone.floor:tone.loss):tone.gain;col[v*3]=t.r;col[v*3+1]=t.g;col[v*3+2]=t.b})
    const cut=new Mesh(geometry(c.position,c.normal,c.index,col),clay)
    const f=riskFace(runs,{left:left(),right:right(),top:0,bottom:floorY()})
    const front=new Mesh(geometry(f.position,f.normal,f.index),face)
    const w=.018
    const balance=cashSplit(edgeRuns(data.hi,xAt,v=>yOf(v)),data.cash),equity=cashSplit(edgeRuns(data.lo,xAt,v=>yOf(v)),data.cash)
    const parts=[cut,front,
      new Mesh(cord(balance.kept,d.cord,ink.balance,w+.012,0),rope),
      // Equity is its own thin line everywhere, so the cut always has two named edges.
      new Mesh(cord(equity.kept,d.cord*.62,ink.equity,w,0),rope)]
    // The cash flow's step, in both lines, in cash grey: money moved in, not earned.
    if(balance.steps.length)parts.push(new Mesh(cord(balance.steps.concat(equity.steps),d.cord*.55,ink.cash,w,0),rope))
    // The climb back, low to recovery, as a jade cord over the equity line (grey while not recovered).
    const e=data.episode
    if(e){
      const stop=e.recovered??e.end,path=data.lo.map((v,i)=>i>=e.trough&&i<=stop?v:NaN)
      parts.push(new Mesh(cord(edgeRuns(path,xAt,v=>yOf(v)),d.cord*.9,e.recovered==null?ink.open:ink.climb,w+.016,0),rope))
    }
    // The face and the cut cast and take the key's shadow: the rim's shadow in the cut is the depth made visible.
    // Cords lie on the face and cast nothing, so no dark copy of a line reads as a second series.
    for(const mesh of parts){const solid=mesh===cut||mesh===front;mesh.castShadow=solid;mesh.receiveShadow=true;mesh.frustumCulled=false}
    hung=parts
    stage.add(...parts)
  }
  // Static marks: level rules on the face (broken at the cut), day notches
  // under the plot, the recovery's span on the foot and the depth ruler cut
  // across the block's top.
  function marks(){
    let slot=0
    const put=(x,y,z,hx,hy,hz,c,f=.01)=>block(bits,rough,slot++,{x,y,z,hx,hy,hz,r:c.r,g:c.g,b:c.b},f)
    const tick=new Color('#7d889f'),rule=new Color('#dde2ea'),groove=new Color('#9aa4b8'),half=d.L/2,most=d.compact?4:6
    const ref=anchored(data.floor,data.top,most,data.anchor)
    const ys=[]
    for(const v of levels(data.floor-ref,data.top-ref,most)){
      const y=yOf(v+ref)
      if(y>=bottom()+.02&&y<=top()-.02)ys.push(y)
    }
    const runs=bandRuns(data.hi,data.lo,xAt,v=>yOf(v))
    const lines=riskRules(runs,ys,-half,half)
    const old=rules
    rules=blocks(rough,Math.max(1,lines.length))
    lines.forEach((r,i)=>block(rules,rough,i,{x:(r[0]+r[1])/2,y:r[2],z:.002,hx:(r[1]-r[0])/2,hy:stage.atLeast(.005,0,r[2],0,1),hz:.002,r:rule.r,g:rule.g,b:rule.b},.002))
    rules.computeBoundingSphere()
    ruleMesh.geometry=rules
    old.dispose()
    for(const t of data.ticks.slice(0,60)){
      const tall=t.major?.09:.05
      put(xAt(t.i),bottom()-.03-tall/2,.004,stage.atLeast(.008,xAt(t.i),bottom(),0,1.5),tall/2,.003,tick,.004)
    }
    // The recovery's span, trough to recovery, as a jade bar along the plot's floor.
    const e=data.episode
    if(e){
      const a=xAt(e.trough),b=xAt(e.end),c=e.recovered==null?ink.open:ink.climb
      put((a+b)/2,bottom()+.012,.004,Math.max(.01,(b-a)/2),.012,.003,c,.006)
    }
    // The ruler, grooved across the block's top at the right end: one groove per round amount, front (0) to back (the full depth).
    const r0=d.L/2-(d.compact?1.1:1.6),r1=right()-.08
    for(const m of ruler)put((r0+r1)/2,.001,-m.depth,(r1-r0)/2,.003,stage.atLeast(.005,(r0+r1)/2,0,-m.depth,1.2),groove,.002)
    while(slot<96)block(bits,rough,slot++,none,0)
    for(const geometry of [bits]){geometry.getAttribute('position').needsUpdate=true;geometry.getAttribute('color').needsUpdate=true;geometry.computeBoundingSphere()}
    const at=(mesh,i,y,z)=>{mesh.visible=i!=null;if(i!=null)mesh.position.set(xAt(i),y,z)}
    at(beads[0],data.worst,data.worst!=null?yAt(data.lo,data.worst):0,.05)
    at(beads[1],e?.recovered??null,e?.recovered!=null?yAt(data.lo,e.recovered):0,.05)
    at(beads[2],data.flow,data.flow!=null?yAt(data.hi,data.flow):0,.06)
    // Now: the latest snapshot closes the balance cord.
    at(beads[3],data.n>1?data.n-1:null,data.n>1?yAt(data.hi,data.n-1):0,.06)
    axes?.set({
      value:{min:data.floor-ref,max:data.top-ref,most,format:v=>data.format(v+ref),side:'left',
        at:v=>[-half-.12,yOf(v+ref),0],stop:v=>[-half-.02,yOf(v+ref),0]},
      along:{side:'below',ticks:(d.compact?data.labels.narrow:data.labels.wide).map(t=>({at:[xAt(t.i),bottom()-.1,0],text:t.text}))},
      // On a phone the pressed measure under the model names the ruler, so it carries figures only.
      // Every groove is a step of the ruler; every other one is named (0, 1,000, 2,000), so the figures never crowd.
      depth:{side:'left',ticks:ruler.filter((m,i)=>i%2===0||ruler.length<4).map(m=>({at:[r0-.06,0,-m.depth],text:data.depthFormat(m.value)})),title:d.compact?null:data.depthTitle},
      // A ruler figure under the cursor's handle or a chip gives way to it.
      avoid:()=>held,
      quiet:true
    })
  }
  // Where a fractional snapshot index lies on a list, for the cursor bead while it glides.
  const yFrac=(list,f)=>{
    const a=Math.max(0,Math.min(data.n-1,Math.floor(f))),b=Math.min(data.n-1,a+1),u=f-a
    const ya=yAt(list,a),yb=yAt(list,b)
    return ya+(yb-ya)*u
  }
  // One cursor: the hovered snapshot while a pointer rests on the model, else
  // the selected one, with a glazed bead on equity where it reads. It lies on
  // the face, so it marks the same date from any angle.
  function cursors(){
    const z=.04,w=stage.atLeast(.007,slide,(top()+bottom())/2,z,2)
    const shownAt=hovered>=0?hovered:selected
    if(shownAt>=0){
      const c=paint.cord,lo=bottom(),hi=.05
      block(rods,fine,0,{x:slide,y:(lo+hi)/2,z,hx:w,hy:(hi-lo)/2,hz:.008,r:c.r,g:c.g,b:c.b},w*.9)
    }else block(rods,fine,0,none,0)
    rods.getAttribute('position').needsUpdate=true
    rods.getAttribute('color').needsUpdate=true
    rider.visible=halo.visible=shownAt>=0
    if(shownAt>=0){
      const f=data.n>1?(slide-xAt(0))/Math.max(1e-9,xAt(data.n-1)-xAt(0))*(data.n-1):0
      const k=Math.round(f),h=data.hi[k],l=data.lo[k]
      const y=Number.isFinite(h)&&Number.isFinite(l)?yFrac(data.lo,f):bottom()
      rider.position.set(slide,y,.06)
      halo.position.set(slide,y,.06)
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
    slideGoal=data&&(hovered>=0||selected>=0)?xAt(hovered>=0?hovered:selected):slideGoal
    slide=live?slideGoal:reach(slide,slideGoal,hovered>=0?40:24,.0005)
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
    held=tags.place(tagItems(targets,data,{
      low:i=>p(xAt(i),yAt(data.lo,i),d.front),
      post:()=>{const a=p(-d.L/2-.02,top(),d.front),b=p(-d.L/2-.02,bottom()-d.foot,d.front);return a&&b?[0,a[1]-10,a[0],b[1]-a[1]+10]:null},
      high:i=>p(xAt(i),yAt(data.hi,i),d.front),
      rim:()=>p(slide,.05,.04),
      screen:room.frame,
      climb:(u=.5)=>{const k=Math.round(e.trough+((e.recovered??e.end)-e.trough)*u);return p(xAt(k),yAt(data.lo,k),d.front)}
    },cursor),plot,room.avoid,print)
  }
  // The chips' boxes as last placed: the ruler's figures give way to them, a frame late, with no layout read.
  let axes=null,ruleMesh=null,held=[]
  const home=size=>{
    room=targets.room(size,stage?.exploring)
    const inset=room.inset,free=(size.height-inset.top-inset.bottom)/Math.max(1,size.width-inset.left-inset.right)
    const next=sizes(phone(size),free)
    seen=''
    // A new size can fold a chip (phone widths): read the chip sizes again, once per resize.
    if(data)tags.measure(targets.chips)
    // The set is rebuilt only for a real change of room, never during the first fit.
    if(next.compact!==d.compact||next.deep!==d.deep){d=next;if(built.length){build();if(data)refresh()}}
    // A phone looks further down at rest, so the ruler on the block's top and the floor of the cut show on the first screen.
    return {...REST,elevation:d.compact?.54:REST.elevation,box:[[left(),floorY(),-d.cut],[right(),0,d.front+.06]],inset:room.inset}
  }
  // Opened, the camera swings further round and up, away from the key, to look down into the cut.
  // High enough that a turn or a tilt from here still looks down into the cut, never level with the face.
  const pose=({width})=>width<700?{azimuth:.7,elevation:.4,zoom:1.08}:{azimuth:.75,elevation:.45,zoom:.94}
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
      explore:{dock:targets.bar,text:'See depth',label:'Turn the block to see how deep each open loss goes',fill:true,pose},
      drawn(){place()},
      lost(){fallback()},
      restored(){if(flat)revive()}
    })
    if(!stage)return false
    axes=stage.axes()
    ruleMesh=new Mesh(rules,etch)
    // Marks take no shadow: a shadow over a notch or the recovery span would read as data.
    for(const mesh of [bitMesh,rodMesh,ruleMesh,rider,halo,...beads]){mesh.castShadow=false;mesh.receiveShadow=mesh===rider||mesh===halo;mesh.frustumCulled=false}
    stage.add(bitMesh,rodMesh,ruleMesh,rider,halo,...beads)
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
    hung=[]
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
    set(next){
      if(flat){data=next;chart.set(next);return}
      const first=!data
      data=next
      tags.measure(targets.chips)
      hovered=-1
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
      for(const item of [face,clay,rope,etch,bits,rods,rules,bead,ring])item.dispose()
      host.classList.remove('vault-live')
    }
  }
  if(!start())fallback()
  return api
}

// data: {n, hi, lo, values, floor, top, anchor, format, depthFormat, depthTitle, ticks, labels, episode, worst, flow, cash, named}
// A flat drawing serves Lite, browsers without WebGL and a lost context.
export function vaultScene(host,lite,targets,handlers){
  if(lite)return flatVault(host,targets,handlers)
  return model(host,targets,handlers)
}
