import { createStage, ease } from './stage-kit.js'
import { paint, phone, daylight, materials, corners, blocks, block, ground, SheetMaterial } from './clay-world.js'
import { Mesh, Group, BoxGeometry, CylinderGeometry, MeshStandardMaterial, DataTexture, RGBAFormat, RepeatWrapping, LinearFilter } from '../lib/three.js'
import { flatDesk, scrubbing, frameOf } from './replay-flat.js'
import { tagLayer } from './replay-tags.js'
import { depthAt } from './replay-model.js'
import { multiple } from './ui.js'

// The revealed candles stand on a porcelain board, newest at the right. Past
// "now" the board is covered by a block of frosted glass: the hidden history.
// A step slides one candle out from under it. Nothing behind the glass is
// drawn from data, and the scale and framing come from revealed candles only.
// The trade is drawn where it lives: the plan over the hidden part, an open
// position from its fill candle onward, a closed one between fill and exit.
//
// The board leans back by LEAN and the camera looks at it from exactly that
// height, so its face is square to the view: prices read as on a flat chart.
// In front of it lies the floor, where depth carries one variable: for every
// revealed close, the result in R after costs of the desk's plan placed there
// (outcomes() in replay-model.js). A fin runs toward the viewer for a gain,
// back toward the board for a loss; rails mark -1R (the stop), 0 and the
// target. The newest close has no fin: it is the live order.
const RISE=6,EDGE=.34,TOP=RISE+EDGE*2,BOARD=.22,LIP=.2,BODY=.2,THIN=.12,SHELF=.7,SLOTS=56,TICKS=10,TRAY=.08,STUD=BODY+.07,LEVEL=TRAY+.012
const LEAN=.3,COS=Math.cos(LEAN),SIN=Math.sin(LEAN),FIN=.13,FRONT=1.45,PLATE=.05,CAPTION=40
const hash=t=>((Math.sin(t*.0001+12.9898)*43758.5453)%1+1)%1
const none={r:0,g:0,b:0,x:0,y:0,z:0,hx:0,hy:0,hz:0}

// A tangent-space normal map of one convex flute across u, generated here so
// the page needs no image.
function fluted(){
  const W=64,H=2,bytes=new Uint8Array(W*H*4)
  for(let i=0;i<W;i++){
    const x=((i+.5)/W)*2-1,nx=Math.sign(x)*Math.pow(Math.abs(x),1.6)*.34,nz=Math.sqrt(1-nx*nx)
    for(let j=0;j<H;j++)bytes.set([Math.round((nx+1)*127.5),128,Math.round((nz+1)*127.5),255],(j*W+i)*4)
  }
  const texture=new DataTexture(bytes,W,H,RGBAFormat)
  texture.wrapS=texture.wrapT=RepeatWrapping
  texture.magFilter=texture.minFilter=LinearFilter
  texture.needsUpdate=true
  return texture
}

let rough=null,fine=null
function model(host,targets,handlers){
  const {matte,porcelain,glaze,line}=materials()
  rough||=corners(4)
  fine||=corners(8)
  const labels=tagLayer(targets)
  let stage=null,set=null,data=null,now=[],goal=[],lay=null,hovered=-1,picked=-1,born=0,held=null,flat=false,chart=null,pitch=.3,framed='',tried=null,aside=false,axes=null,ticked=''
  const view={min:0,max:1},aim={min:0,max:1},lv={},lg={}
  const row=blocks(rough,SLOTS*2),marks=blocks(rough,TICKS+6),board=blocks(fine,3),field=blocks(rough,SLOTS),tray=blocks(fine,1)
  const pane=new BoxGeometry(1,1,1),rod=new CylinderGeometry(1,1,1,14),post=new CylinderGeometry(1,1,1,14)
  rod.rotateZ(Math.PI/2)
  const tint=(color,opacity)=>new SheetMaterial({color,roughness:.75,metalness:0,transparent:true,opacity,depthWrite:false,envMapIntensity:.3,rimColor:'#ffffff',rimStrength:.35})
  const zone={reward:tint(paint.gain,.26),risk:tint(paint.loss,.26),wasReward:tint(paint.gain,.13),wasRisk:tint(paint.loss,.13)}
  // Fluted frosted glass, one flute per candle slot: the hidden part reads as
  // covered slots, and nothing on it comes from the bars it hides.
  const flutes=fluted()
  const veil=new SheetMaterial({color:'#dde3ee',roughness:.42,metalness:0,transparent:true,opacity:.86,depthWrite:false,envMapIntensity:1.2,rimColor:'#ffffff',rimStrength:.55,normalMap:flutes})
  const solid=color=>new MeshStandardMaterial({color,roughness:.45,metalness:0})
  const made=[...Object.values(zone),veil]
  const zones={},rods={}
  for(const key of Object.keys(zone)){zones[key]=new Mesh(pane,zone[key]);zones[key].renderOrder=3}
  // Over the candles a zone is a shallow tray behind them, so it never tints a
  // candle or a stud; over the hidden part it stands in front of the glass.
  for(const key of ['reward','risk']){zones[key+'Past']=new Mesh(pane,zone[key]);zones[key+'Past'].renderOrder=3}
  for(const [key,color] of [['target',paint.gain],['stop',paint.deep],['entry',paint.cord],['wasTarget',paint.gain],['wasStop',paint.deep]]){
    const material=key==='entry'?line:solid(color)
    if(material!==line)made.push(material)
    rods[key]=new Mesh(rod,material)
    // Over the candles a level lies on the board at the depth of its zone, so
    // rod and box edge are one line on screen; the now line hides the step.
    if(!key.startsWith('was'))rods[key+'Past']=new Mesh(rod,material)
  }
  const latest=new Mesh(rod,glaze),edge=new Mesh(post,glaze),path=new Mesh(rod,new MeshStandardMaterial({color:paint.gain,roughness:.7,metalness:0,transparent:true,opacity:.5}))
  const curtain=new Mesh(pane,veil)
  curtain.renderOrder=2
  const setPieces=new Mesh(board,porcelain),data3d=new Mesh(row,matte),bits=new Mesh(marks,matte),fins=new Mesh(field,matte)
  // The floor's plate spans exactly the revealed closes and the depth scale,
  // lo to hi: it takes the fins' shadows, and it ends where the scale ends.
  // Matte, not porcelain: a clearcoat seen at a low angle mirrors the dark
  // lower half of the studio and the plate turns grey.
  const plate=new Mesh(tray,matte)
  plate.receiveShadow=true;plate.frustumCulled=false
  for(const mesh of [setPieces,data3d,bits,fins]){mesh.castShadow=mesh.receiveShadow=true;mesh.frustumCulled=false}
  // The board casts nothing: a leaning card's shadow on the wall behind it
  // would be a drop shadow that says nothing.
  bits.castShadow=setPieces.castShadow=false
  made.push(path.material)
  // The floor's three rails: the stop's -1R, zero and the target.
  const rails={stop:new Mesh(rod,solid(paint.deep)),zero:new Mesh(rod,line),target:new Mesh(rod,solid(paint.gain))}
  made.push(rails.stop.material,rails.target.material)
  const lines=[...Object.values(rods),latest,edge,path]
  for(const mesh of [...lines,...Object.values(zones),curtain,...Object.values(rails)]){mesh.frustumCulled=false;mesh.castShadow=false}
  // Everything on the board leans back together.
  const lean=new Group()
  lean.rotation.x=-LEAN
  lean.add(setPieces,data3d,bits,...lines,...Object.values(zones),curtain)
  const spot=[0,0]
  const touch=()=>stage?.invalidate()
  const Y=value=>EDGE+(value-view.min)/(view.max-view.min||1)*RISE
  // A level beyond the scale waits on the edge of the well.
  const shelf=value=>Math.max(.06,Math.min(TOP-.06,Y(value)))
  const nowX=()=>lay.wide/2-lay.future
  // Board coordinates to the world: the board pivots on its foot.
  const floorY=()=>-(lay?.base??.6)
  const W=(x,y,z,out=[0,0,0])=>{const dy=y-floorY();out[0]=x;out[1]=floorY()+dy*COS+z*SIN;out[2]=-dy*SIN+z*COS;return out}
  const P=(x,y,z,o)=>{const w=W(x,y,z);return stage.project(w[0],w[1],w[2],o)}
  // The floor: z of a result in R.
  const depth=()=>lay.floor
  const floorZ=v=>lay.front+depthAt(data.depth,v,depth())

  // The board takes the shape of the free part of the canvas, so a phone gets
  // a taller board with fewer candles instead of a shrunken wide one.
  function fit(size){
    const narrow=phone(size),exploring=Boolean(stage?.exploring)
    const inset=frameOf(host,targets,size,narrow||size.height<=610&&size.width>size.height,exploring)
    const roomW=Math.max(40,size.width-inset.left-inset.right),roomH=Math.max(40,size.height-inset.top-inset.bottom)
    // The margins carry the labels: the left one the prices, the bottom one
    // the times. Both are sized in screen pixels, so no label leaves the board.
    let base=.6,label=.9,wide=10,unit=40,floor=3,front=FRONT
    for(let pass=0;pass<5;pass++){
      // The floor takes about a fifth of the picture's height on screen.
      floor=(TOP+LIP+base)*(narrow?.26:.22)/SIN
      const tall=(TOP+LIP+base)+floor*SIN+front*SIN
      wide=Math.max(4.6,Math.min(24,roomW/roomH*tall*.97-label-LIP))
      unit=roomW/(wide+label+LIP)
      label=Math.max(.4,Math.min(1.8,labels.gutter(narrow)/unit))
      base=Math.max(.36,Math.min(1.2,(narrow?30:34)/unit))
      // The gap between the board's foot and the floor holds the floor's
      // name: at least CAPTION pixels on screen, however small the board.
      front=Math.max(FRONT,CAPTION/(SIN*unit))
    }
    const future=Math.max(narrow?wide*.2:wide*.13,labels.rail(narrow)/unit)
    const next={wide,label,base,small:narrow,future,unit,floor,front,gutter:labels.gutter(narrow),rail:labels.rail(narrow)}
    if(!lay||['wide','label','base','future','floor','front'].some(key=>Math.abs(next[key]-lay[key])>.01)||next.small!==lay.small){lay=next;relay()}
    else axis()
    // The box around the leaning board and the floor in front of it.
    const x0=-wide/2-label,x1=wide/2+LIP,top=W(0,TOP+LIP,-BOARD),foot=W(0,-base,SHELF)
    return {azimuth:0,elevation:LEAN,box:[[x0,-base,top[2]],[x1,top[1],Math.max(foot[2],front+floor)]],inset}
  }
  function relay(){
    if(!stage||!lay)return
    const x0=-lay.wide/2-lay.label,x1=lay.wide/2+LIP
    // The pivot is the board's foot: the group turns about it.
    const b=lay.base
    lean.position.set(0,-b+b*COS,-b*SIN)
    block(board,fine,0,{x:(x0+x1)/2,y:(TOP+LIP-lay.base)/2,z:-BOARD/2,hx:(x1-x0)/2,hy:(TOP+LIP+lay.base)/2,hz:BOARD/2,r:1,g:1,b:1},.17)
    block(board,fine,1,none,0)
    block(board,fine,2,none,0)
    board.getAttribute('position').needsUpdate=true
    const n=nowX(),right=lay.wide/2
    // A block of frosted glass over the hidden part, as deep as the shelf.
    curtain.scale.set(right-n,TOP,SHELF)
    curtain.position.set((n+right)/2,TOP/2,SHELF/2)
    edge.position.set(n,TOP/2,SHELF+.05)
    set?.release()
    // The studio's wall stands behind the board's top edge, wherever the
    // floor starts: ground() would set it from the plate alone.
    // The plate is the floor's only box and it is almost flat, so it bakes no
    // shade: at a low angle the baked layer's depth offset would lift it over
    // the plate and paint the whole floor grey. The fins' live shadows remain.
    set=ground(stage,{boxes:[[-lay.wide/2-.1,-b,lay.front-.1,n+.1,-b+PLATE,lay.front+lay.floor+.1]],level:-b,depth:.5,sun:0,sky:0,back:Math.min(lay.front-4.1,W(0,TOP+LIP,-BOARD)[2]-.25)})
    block(tray,fine,0,{x:(n-lay.wide/2)/2,y:-b+PLATE/2,z:lay.front+lay.floor/2,hx:(n+lay.wide/2)/2+.1,hy:PLATE/2,hz:lay.floor/2+.1,r:.953,g:.957,b:.969},.04)
    tray.getAttribute('position').needsUpdate=true
    if(data)aims()
  }
  function aims(){
    const n=data.points.length,start=-lay.wide/2+.12,end=nowX()-.1
    pitch=(end-start)/Math.max(n,6)
    flutes.repeat.x=Math.max(1,Math.round((lay.wide/2-nowX())/pitch))
    goal=data.points.map((p,i)=>({t:p.t,x:end-(n-i-.5)*pitch,o:p.o,h:p.h,l:p.l,c:p.c,lift:i===chosen()?1:0,fin:Number.isFinite(data.floor?.[i]?.net)?data.floor[i].net:0}))
    aim.min=data.min
    aim.max=data.max
    const plan=data.plan,closed=data.closed
    const t=tried
    Object.assign(lg,{stop:plan?.stop,target:plan?.target,entry:data.entry,last:data.last.c,exit:closed?.exit,was:closed?.entry,wasStop:closed?.stop,wasTarget:closed?.target,
      tryEntry:t?.entry??t?.plan,tryStop:t?.stop,tryTarget:t?.target,tryExit:t?.exit})
    for(const key of Object.keys(lg))if(!Number.isFinite(lv[key])||data.live)lv[key]=lg[key]
    axis()
  }
  // The floor's depth axis: -1R, 0 and the target at the left end of the rails.
  function axis(){
    if(!axes||!data?.depth)return
    const open=Boolean(stage?.exploring)
    const key=data.depth.ticks.map(t=>t.r).join()+'/'+data.depth.lo+'/'+data.depth.hi+'/'+lay.floor+'/'+lay.wide+'/'+lay.front+'/'+data.floorTitle+'/'+open
    if(key===ticked)return
    ticked=key
    // Under the hidden part the floor holds no fin: its scale is read there,
    // just right of now, beside the ends of the rails.
    const x=nowX()+.12,y=floorY()
    // Its name is a caption over the middle of the floor, between the board's
    // foot and the floor's back rail. Opened, the camera drops toward the
    // floor and that gap closes, so the name moves to the floor's front edge.
    // At rest it sits half its height plus a gap behind the plate's back edge.
    const z=open?lay.front+lay.floor+.75:lay.front-.1-14/(SIN*lay.unit)
    axes.set({depth:{ticks:data.depth.ticks.map(t=>({at:[x,y,floorZ(t.r)],text:multiple(t.r)})),side:'right',
      title:{text:data.floorTitle,at:[(nowX()-lay.wide/2)/2,y,z]}},quiet:true})
  }
  const chosen=()=>hovered>=0?hovered:picked
  // A flat bar of a volume between two prices, from x0 to x1.
  // A thin one at the front of the glass shows no side face past its edge.
  function slab(mesh,x0,x1,a,b,depth,z=depth/2+.004){
    const on=Number.isFinite(a)&&Number.isFinite(b)&&x1>x0
    mesh.visible=on
    if(!on)return
    const y0=shelf(Math.min(a,b)),y1=shelf(Math.max(a,b))
    mesh.scale.set(x1-x0,Math.max(.012,y1-y0),depth)
    mesh.position.set((x0+x1)/2,(y0+y1)/2,z)
  }
  function bar(mesh,x0,x1,value,radius,z){
    const on=Number.isFinite(value)&&x1>x0
    mesh.visible=on
    if(!on)return
    mesh.scale.set(x1-x0,radius,radius)
    mesh.position.set((x0+x1)/2,shelf(value),z)
  }
  // A rail on the floor at the depth of v R, from x0 to x1.
  function rail(mesh,x0,x1,v,radius){
    const on=Number.isFinite(v)&&x1>x0&&Boolean(data.depth)
    mesh.visible=on
    if(!on)return
    mesh.scale.set(x1-x0,radius,radius)
    mesh.position.set((x0+x1)/2,floorY()+PLATE+radius,floorZ(v))
  }
  function rebuild(){
    const w=W(now[0]?.x??0,TOP/2,BODY),at=now[0]?stage.pixels(w[0],w[1],w[2]):0
    const body=Math.max(pitch*.34,at*1.5),wick=Math.max(pitch*.05,at*.75)
    for(let i=0;i<SLOTS;i++){
      const c=now[i]
      if(!c){block(row,rough,i*2,none,.02);block(row,rough,i*2+1,none,.02);continue}
      const up=c.c>=c.o,base=up?paint.gain:paint.loss,lit=(.95+.08*hash(c.t))*(1+c.lift*.16)
      const top=Y(Math.max(c.o,c.c)),low=Y(Math.min(c.o,c.c)),hy=Math.max((top-low)/2,at*1.2,.02)
      // Every candle stands the same depth proud of the board: depth on the
      // board says nothing, so it shows nothing.
      const deep=BODY+c.lift*.12,grow=c.grow
      block(row,rough,i*2,{x:c.x,y:(Y(c.h)+Y(c.l))/2,z:deep/2,hx:wick*grow,hy:Math.max((Y(c.h)-Y(c.l))/2,hy),hz:Math.min(.05,deep/2),r:base.r*.7,g:base.g*.7,b:base.b*.7},.012)
      block(row,rough,i*2+1,{x:c.x,y:(top+low)/2,z:deep/2,hx:body*grow,hy,hz:deep/2,r:base.r*lit,g:base.g*lit,b:base.b*lit},Math.min(.05,body*.3))
    }
    // The floor: one fin per scored close, from zero to its result.
    const y0=floorY(),fade=now.reduce((m,c)=>Math.max(m,c.lift),0)
    for(let i=0;i<SLOTS;i++){
      const c=now[i],o=data.floor?.[i]
      if(!c||!o||!Number.isFinite(o.net)||!data.depth){block(field,rough,i,none,.02);continue}
      const a=floorZ(0),b=floorZ(c.fin),gain=c.fin>=0,base=gain?paint.gain:paint.loss
      // A plan still open at the last close is lighter: its result can still change.
      // While one close is read, its fin stands taller and deeper in tone and
      // the others step back toward the plate, so the eye finds it at once.
      const lit=(o.open?1.28:1)*(1-c.lift*.2),mix=(o.open?.35:0)+(1-c.lift)*.55*fade
      const r=Math.min(1,base.r*lit*(1-mix)+mix*.95),g=Math.min(1,base.g*lit*(1-mix)+mix*.95),bl=Math.min(1,base.b*lit*(1-mix)+mix*.96)
      block(field,rough,i,{x:c.x,y:y0+PLATE+FIN/2*(1+c.lift),z:(a+b)/2,hx:body*c.grow,hy:FIN/2*(1+c.lift),hz:Math.max(.02,Math.abs(b-a)/2),r,g,b:bl},Math.min(.05,body*.4))
    }
    const xa=-lay.wide/2,xb=nowX()
    rail(rails.stop,xa,xb,-1,.018)
    rail(rails.zero,xa,xb,0,.012)
    rail(rails.target,xa,xb,data.depth?.ticks.at(-1).r,.018)
    const groove=paint.ground
    for(let k=0;k<TICKS;k++){
      const tick=data.ticks[k],y=tick?Y(tick.v):-1
      block(marks,rough,k,tick&&y>.06&&y<TOP-.06?{x:0,y,z:.002,hx:lay.wide/2-.04,hy:.009,hz:.004,r:groove.r*.86,g:groove.g*.86,b:groove.b*.9}:none,.004)
    }
    const c=now[chosen()]
    // The inspected candle: a crisp cobalt hairline through it, from the top
    // of the well to the time margin, behind the candle.
    block(marks,rough,TICKS,c?{x:c.x,y:TOP/2,z:.003,hx:Math.max(.006,at*.75),hy:TOP/2-.02,hz:.004,r:.42,g:.52,b:.92}:none,.002)
    const n=nowX(),right=lay.wide/2-.06,last=now.at(-1)
    const fill=now[data.filled],closed=data.closed&&now[data.closed.from]&&now[data.closed.to]?data.closed:null
    // Fills and exits are short ticks beside their candle, as an OHLC bar
    // marks its open (left) and close (right): they never sit on a body.
    const mark=(k,c,side,value,colour)=>{
      if(!c||!Number.isFinite(value)){block(marks,rough,k,none,.004);return}
      const len=Math.min(pitch*.2,Math.max(pitch*.13,at*2.5)),thick=Math.max(at*1.6,.018)
      block(marks,rough,k,{x:c.x+side*(body*c.grow+len+at*.5),y:shelf(value),z:STUD,hx:len,hy:thick,hz:.03,r:colour.r,g:colour.g,b:colour.b},thick*.9)
    }
    const ink=paint.glaze
    // The fill of an open position, in cobalt.
    mark(TICKS+1,fill,-1,lv.entry,ink)
    // A closed trade: where it entered and where it left, in the colour of its result.
    const out=closed&&!tried?now[closed.to]:null,tone=closed?.net<0?paint.loss:paint.gain
    mark(TICKS+2,out,1,lv.exit,{r:tone.r*.85,g:tone.g*.85,b:tone.b*.85})
    mark(TICKS+3,closed&&!closed.cut&&!tried?now[closed.from]:null,-1,lv.was,ink)
    // Once its box is gone, a past trade keeps a fine cord on the board from
    // its fill to its exit, behind the candles, so its two marks read as one trade.
    {
      const from=closed&&!closed.fresh&&!closed.cut&&!tried?now[closed.from]:null,to=out
      path.visible=Boolean(from&&to&&Number.isFinite(lv.was)&&Number.isFinite(lv.exit))
      if(path.visible){
        const x0=from.x-body,y0=shelf(lv.was),x1=to.x+body,y1=shelf(lv.exit),dx=x1-x0,dy=y1-y0
        path.scale.set(Math.hypot(dx,dy),Math.max(at*.6,.008),Math.max(at*.6,.008))
        path.rotation.z=Math.atan2(dy,dx)
        path.position.set((x0+x1)/2,(y0+y1)/2,.012)
        path.material.color.copy(closed.net<0?paint.loss:paint.gain)
      }
    }
    // Plan or position: risk and reward as tinted volumes. The plan lives over
    // the hidden part; a position runs from its fill candle to the edge.
    // A plan not yet traded is a draft: faint zones and thin rods. A position
    // makes them solid. A plan resting beside a trade that just closed is not drawn, nor a
    // draft while a finger or pointer tries a plan on an earlier candle.
    const plan=data.rest||aside&&!data.plan?.locked?null:data.plan,since=now[data.since],from=since?since.x-pitch/2:n,base=Number.isFinite(lv.entry)?lv.entry:lv.last
    const draft=Boolean(plan)&&!plan.locked,thick=draft?.018:.026
    // While another plan is tried on a candle, the next order steps back.
    zone.reward.opacity=zone.risk.opacity=(draft?.12:.26)*(tried?.45:1)
    slab(zones.reward,n,right,base,plan?lv.target:NaN,.03,SHELF+.02)
    slab(zones.risk,n,right,base,plan?lv.stop:NaN,.03,SHELF+.02)
    slab(zones.rewardPast,from,n,base,plan?lv.target:NaN,TRAY)
    slab(zones.riskPast,from,n,base,plan?lv.stop:NaN,TRAY)
    const level=(key,x0,value,radius)=>{bar(rods[key],Math.max(x0,n),right,value,radius,SHELF+.04);bar(rods[key+'Past'],x0,n,value,radius,LEVEL)}
    level('target',from,plan?lv.target:NaN,thick)
    level('stop',from,plan?lv.stop:NaN,thick)
    level('entry',fill?fill.x:since?since.x-pitch/2:n,since?lv.entry:NaN,.016)
    // Its zones stay only for the step that closed it; then the studs remain.
    // The plan tried on an inspected candle takes the same place: its zones
    // from its fill to where it ended, a stud at the fill and one at the exit.
    const t=tried&&now[tried.from]&&now[tried.to]?tried:null
    const filled=t&&now[t.fill]?now[t.fill]:null
    const was=t?null:closed?.fresh?closed:null
    const a=t?(filled?filled.x-pitch/2:now[t.from].x+pitch/2):was?now[was.from].x-pitch/2:0
    const b=t?Math.max(a+pitch*.5,now[t.to].x+pitch/2):was?now[was.to].x+pitch/2:0
    const named=key=>t?lv['try'+key]:was?lv[key==='Entry'?'was':'was'+key]:NaN
    zone.wasReward.opacity=t?.24:.34;zone.wasRisk.opacity=t?.2:.28
    slab(zones.wasReward,a,b,named('Entry'),named('Target'),TRAY)
    slab(zones.wasRisk,a,b,named('Entry'),named('Stop'),TRAY)
    // A level past the scale has no rod: its zone runs off the edge instead of
    // drawing a line at a price it is not at.
    const onScale=v=>v>=view.min&&v<=view.max?v:NaN
    // The trade that just closed is the one on the desk, and a tried plan is the
    // one under the pointer: their levels run on to now, where their tags stand.
    const reach=was&&data.rest||t?Math.max(b,n):b
    // They lie at the depth of their zones, so a rod and its box edge are one line on screen.
    bar(rods.wasTarget,a,reach,onScale(named('Target')),.014,LEVEL)
    bar(rods.wasStop,a,reach,onScale(named('Stop')),.014,LEVEL)
    mark(TICKS+4,filled&&t.entry!=null?filled:null,-1,lv.tryEntry,ink)
    const toned=t?.net<0?paint.loss:paint.gain
    mark(TICKS+5,t&&!t.open&&t.entry!=null?now[t.to]:null,1,lv.tryExit,{r:toned.r*.85,g:toned.g*.85,b:toned.b*.85})
    // The latest close runs to the edge of the hidden part.
    // Beside a trade that just closed, its levels own the edge; the last close is its candle.
    bar(latest,last?last.x:n,n,last&&!data.rest?lv.last:NaN,Math.max(at*.9,.012),BODY+.04)
    // The now line is a hairline of light, not the heaviest stroke on the board.
    const e=W(n,TOP/2,SHELF+.05),px=stage.pixels(e[0],e[1],e[2])
    edge.scale.set(px*1.15,TOP+.04,px*1.15)
    for(const g of [row,marks,field]){g.getAttribute('position').needsUpdate=true;g.getAttribute('color').needsUpdate=true}
  }
  function step(dt,time){
    if(!data)return false
    let moving=false
    const snap=stage.still
    const near=(aim.max-aim.min)*.001
    const reach=(value,target,speed,close=.002)=>{
      const next=snap||Math.abs(target-value)<close?target:ease(value,target,dt,speed)
      if(next!==target)moving=true
      return next
    }
    if(!held){view.min=reach(view.min,aim.min,8,near);view.max=reach(view.max,aim.max,8,near)}
    for(let i=0;i<goal.length;i++){
      const c=now[i],t=goal[i]
      if(!snap&&time<born+i/goal.length*420){moving=true;continue}
      c.x=reach(c.x,t.x,11);c.grow=reach(c.grow,1,12);c.lift=reach(c.lift,t.lift,16);c.fin=reach(c.fin,t.fin,10,.001)
      c.o=reach(c.o,t.o,10,near);c.h=reach(c.h,t.h,8,near);c.l=reach(c.l,t.l,8,near);c.c=reach(c.c,t.c,10,near)
    }
    for(const key of Object.keys(lg))lv[key]=held||!Number.isFinite(lg[key])?lg[key]:reach(lv[key],lg[key],12,near)
    rebuild()
    return moving
  }
  // Screen geometry for the labels, from projections only: no layout reads.
  function geometry(){
    if(!data||!lay||!now.length)return null
    const n=nowX(),p=(x,y,z)=>P(x,y,z,spot)?.slice()||[0,0]
    // A turned camera slants the now line and the glass's far edge: the tags
    // and the curtain's word keep right of the line's rightmost point and
    // left of the edge's leftmost, so none crosses either.
    const left=p(-lay.wide/2,TOP/2,0)[0],now0=Math.max(p(n,TOP,SHELF)[0],p(n,0,SHELF)[0]),right=Math.min(p(lay.wide/2-.06,TOP,SHELF)[0],p(lay.wide/2-.06,0,SHELF)[0])
    // The band labels may use: where the front of the glass and the board overlap on screen.
    const top=Math.max(p(n,TOP,SHELF)[1],p(n,TOP,0)[1]),bottom=Math.min(p(n,0,SHELF)[1],p(n,0,0)[1])
    const a=p(-lay.wide/2-lay.label,TOP+LIP,0),b=p(lay.wide/2+LIP,-lay.base,0)
    return {left,now:now0,right,top,bottom,n:now.length,board:[a[0],a[1],b[0],b[1]],edge:v=>p(-lay.wide/2,Y(v),0)[1],under:i=>(p(now[i].x,0,0)[1]+p(now[i].x,-lay.base,0)[1])/2,small:lay.small,width:stage.width,height:stage.height,
      y:v=>p(n,shelf(v),SHELF)[1],back:v=>p(n,shelf(v),LEVEL)[1],x:i=>p(now[i].x,TOP/2,BODY)[0],high:i=>p(now[i].x,Y(now[i].h),BODY)[1],low:i=>p(now[i].x,Y(now[i].l),BODY)[1]}
  }
  // A pointer over the face of the well, found on the leaning board.
  const inWell=event=>{
    const r=stage.ray(event),o=r.origin,v=r.direction,f=floorY()
    if(!data)return false
    // The ray in board coordinates (the inverse of W).
    const oy=o.y-f,lo=[o.x,oy*COS-o.z*SIN+f,oy*SIN+o.z*COS],lv2=[v.x,v.y*COS-v.z*SIN,v.y*SIN+v.z*COS]
    if(Math.abs(lv2[2])<1e-9)return false
    const t=(BODY-lo[2])/lv2[2],x=lo[0]+lv2[0]*t,y=lo[1]+lv2[1]*t
    return x>=-lay.wide/2&&x<=nowX()&&y>=-.1&&y<=TOP+.1
  }
  function hover(i){
    const next=i??-1
    host.style.cursor=next<0?'':'ew-resize'
    if(next===hovered)return
    hovered=next
    if(data){aims();touch()}
    handlers.hover(next)
  }
  function start(){
    stage=createStage(host,{
      // A near-frontal key: each candle's shadow hugs it, so no shadow can be
      // read as a second candle.
      look:{...daylight,background:'#eceff5',sunFrom:[-.4,.62,.8],softness:4,shadowDepth:.85,occlusionRadius:.3},
      home:fit,
      // Sideways scrubs back through the revealed candles; it never reveals.
      scrub:{...scrubbing(handlers,()=>now.length,(i,event)=>hover(i!==null&&inWell(event)?i:null)),axis:()=>{
        const a=W(now[0]?.x??-1,TOP/2,BODY),b=W(now.at(-1)?.x??1,TOP/2,BODY)
        return [a,b]
      },claim:event=>inWell(event)},
      // Opened, the camera turns a little and rises over the floor, so every
      // fin's length reads against the rails. Offsets from the resting pose.
      explore:{dock:targets.dock,text:'Every entry',label:'Open 3D: the result of this plan from every revealed close',
        pose:({width})=>width<700?{azimuth:.42,elevation:.5,zoom:1}:{azimuth:.45,elevation:.55,zoom:.9}},
      drawn(){labels.place(geometry(),data,chosen(),held)},
      lost(){fallback()},
      restored(){if(flat)revive()}
    })
    if(!stage)return false
    stage.add(lean,plate,fins,...Object.values(rails))
    axes=stage.axes()
    ticked=''
    relay()
    stage.animate(step)
    host.classList.add('rp-live')
    return true
  }
  function fallback(){
    flat=true
    host.classList.remove('rp-live')
    set?.release()
    set=null
    // The 3D floor's scale labels leave with it: the flat strip draws its own.
    axes?.release()
    axes=null
    chart=flatDesk(host,targets,handlers)
    if(data){chart.set(data);chart.pick(picked);chart.trial(tried,aside)}
  }
  // The context came back. The slider stays focused across the swap.
  function revive(){
    const had=host.ownerDocument.activeElement===host
    chart?.destroy()
    chart=null
    // The flat desk moved the shared tags: this layer places every one again.
    labels.forget()
    stage?.dispose()
    stage=null
    flat=false
    if(!start()){fallback();return}
    if(data){const keep=data,was=picked;data=null;now=[];api.set(keep);api.pick(was)}
    if(had&&host.hasAttribute('tabindex'))host.focus({preventScroll:true})
  }
  const api={
    set(next){
      if(chart){data=next;chart.set(next);return}
      const old=new Map(now.map(c=>[c.t,c])),first=!data||!next.points.some(p=>old.has(p.t))
      data=next
      data.trial=tried
      if(!next.live)hovered=-1
      aims()
      // A new candle slides out from under the hidden part.
      now=goal.map(t=>{
        const from=old.get(t.t)
        return from?{...from}:first?{...t,grow:1}:{...t,x:t.x+pitch,h:t.o,l:t.o,c:t.o,grow:.2,lift:0,fin:0}
      })
      if(first){born=performance.now();view.min=aim.min;view.max=aim.max;Object.assign(lv,lg)}
      labels.measure()
      // A headline that grew or shrank (a result chip wrapping on a phone)
      // moves the board's top: frame it again so no text sits on the board.
      const room=targets.result.offsetHeight+'/'+targets.bar.offsetHeight+'/'+(targets.corner?.offsetHeight||0)+'/'+labels.gutter(true)+'/'+labels.rail(Boolean(lay?.small))
      // The first set also refits when the measured price ticks need another margin.
      if(stage&&room!==framed){const again=framed!==''||Boolean(lay)&&(lay.gutter!==labels.gutter(lay.small)||lay.rail!==labels.rail(lay.small));framed=room;if(again)stage.refit(true)}
      touch()
    },
    pick(i){
      picked=i
      if(chart){chart.pick(i);return}
      hovered=-1
      if(data){aims();touch()}
      stage?.synced()
    },
    hold(on){held=on;if(!on)touch()},
    // The plan tried on the inspected candle (trial() in replay-model.js).
    // live: a finger or pointer is on it, and an unplaced draft steps aside.
    trial(next,live=false){
      tried=next;aside=Boolean(next)&&live
      if(chart){chart.trial(next,live);return}
      if(data){data.trial=next;aims();touch()}
    },
    measure(){if(chart)chart.measure();else{labels.measure();touch()}},
    // Pixels on screen for one unit of price, for a handle dragged in the page.
    span(){
      if(chart)return chart.span()
      const a=P(nowX(),Y(view.max),SHELF,[0,0]),b=P(nowX(),Y(view.min),SHELF,[0,0])
      return a&&b?Math.abs(b[1]-a[1])/(view.max-view.min||1):1
    },
    // Print uses the flat drawing, then the stage takes over again.
    paper(on){
      if(flat||Boolean(chart)===on)return
      if(on){host.classList.remove('rp-live');chart=flatDesk(host,targets,handlers,false);if(data)chart.set(data)}
      else{chart.destroy();chart=null;host.classList.add('rp-live');labels.forget();touch()}
    },
    destroy(){
      chart?.destroy()
      labels.release()
      set?.release()
      stage?.dispose()
      stage=null
      axes=null
      for(const item of [row,marks,board,field,tray,pane,rod,post,flutes,...made])item.dispose()
      host.classList.remove('rp-live')
      host.style.cursor=''
    }
  }
  flat=!start()
  if(flat)fallback()
  return api
}

// data: see deskModel(). handlers: select(i), current(), read(), quiet(on), hover(i).
export function candleScene(host,lite,targets,handlers){
  if(!lite)return model(host,targets,handlers)
  const chart=flatDesk(host,targets,handlers)
  return {set:chart.set,pick:chart.pick,span:chart.span,hold:chart.hold,measure:chart.measure,trial:chart.trial,paper(){},destroy:chart.destroy}
}
