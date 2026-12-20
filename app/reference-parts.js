import { BoxGeometry, ExtrudeGeometry, Shape } from '../lib/three.js'

// Proportions of the exposure plate, in world units. The plate is a thin
// porcelain tile standing on the floor, seen straight on. Two shallow wells
// are pressed into it: in one every window stands in the slot of its last
// day, in the other the same windows stand ranked from best to worst, so the
// limit cuts the ranked row where the losses begin to count. On wider
// screens the wells sit side by side on one value scale, with the numbered
// levels on the plate between them. A portrait phone stacks the ranked well
// under the dated one, so both get the plate's full width; the levels and
// the limit handle share a column right of the dated well, the ranked well
// runs on under that column, and it keeps
// the same levels on a shorter scale. The month names and the ranked well's
// name sit on the plate under their wells; the shown window's dates sit on
// the plate above them. The bars stand out of the wells in relief.
//
// The margins are set in screen pixels, since they carry 12 to 14 px text,
// and turned into world units for the room the plate is given (CSS px).
const MARGIN={
  compact:{edge:7,column:54,top:34,bottom:28,well:4,gap:30,share:.27},
  short:{edge:7,column:44,top:32,bottom:26,well:4,share:.26},
  wide:{edge:14,column:58,top:40,bottom:32,well:6,share:.22}
}
const DEPTH={
  compact:{deck:.07,depth:.15,rod:.026,line:.03,sheet:.07,grid:.02,lift:.22,recess:.06,thick:.34,bevel:.05},
  short:{deck:.06,depth:.18,rod:.024,line:.026,sheet:.06,grid:.016,lift:.24,recess:.07,thick:.4,bevel:.06},
  wide:{deck:.065,depth:.2,rod:.026,line:.026,sheet:.07,grid:.016,lift:.3,recess:.09,thick:.5,bevel:.08}
}
export function sizes(mode,room={width:1100,height:620}){
  const compact=mode==='compact',stack=compact,m=MARGIN[mode]
  // A portrait phone's plate is drawn at half scale, so the long lens can
  // frame its tall field from a camera distance the stage can reach.
  const L=compact?8:16
  const fields=Math.max(120,room.width-2*m.edge-(stack?2:4)*m.well-m.column+(stack?m.edge:0))
  // k: screen px per world unit, rounded so a small resize keeps the set.
  const k=Math.max(4,Math.round(fields*(stack?1:1-m.share)/L*4)/4)
  const s={mode,compact,stack,k,L,...DEPTH[mode]}
  s.S=stack?L:Math.round(fields*m.share/4)*4/k
  s.well=m.well/k;s.edge=m.edge/k;s.column=m.column/k;s.mt=m.top/k;s.mb=m.bottom/k
  // The wells take the height the screen offers, in quarter steps; stacked,
  // the ranked well takes its share of it under the months' gap.
  const gap=stack?m.gap:0
  const [low,high]=compact?[L*.3,L*2.8]:mode==='short'?[L*.16,L*.7]:[L*.2,L*.9]
  const room_=(room.height-m.top-m.bottom-2*m.well-(stack?gap+2*m.well:0))/k
  const want=stack?room_*(1-m.share):room_
  s.H=Math.round(Math.max(low,Math.min(high,want))*4)/4
  s.Hr=stack?Math.round(Math.max(L*.12,s.H*m.share/(1-m.share))*4)/4:s.H
  if(stack){
    // The column on the right holds the levels and the limit handle; the
    // plate's edge on that side is the column's own air.
    const width=s.edge+2*s.well+L+s.column
    s.x0=-width/2;s.t0=s.x0+s.edge+s.well;s.t1=s.t0+L
    s.in0=s.t0-s.well;s.w1=s.t1+s.well;s.w2=s.in0;s.x1=s.w1+s.column
    // The ranked well runs on under the column, as far from the edge as on the left.
    s.in1=s.x1-(s.in0-s.x0);s.r0=s.t0;s.r1=s.in1-s.well;s.S=s.r1-s.r0
  }else{
    const width=2*s.edge+4*s.well+s.column+L+s.S
    s.x0=-width/2;s.t0=s.x0+s.edge+s.well;s.t1=s.t0+L
    s.r0=s.t1+2*s.well+s.column;s.r1=s.r0+s.S;s.x1=s.r1+s.well+s.edge
    // The wells: their edges, a little outside the data.
    s.in0=s.t0-s.well;s.in1=s.r1+s.well;s.w1=s.t1+s.well;s.w2=s.r0-s.well
  }
  s.top=s.H+s.well;s.low=-s.well
  // The ranked well: the dated one's own edges side by side, or under the gap.
  s.rtop=stack?s.low-gap/k:s.top;s.rlow=stack?s.rtop-s.Hr-2*s.well:s.low
  s.yb=s.rlow-s.mb;s.yt=s.top+s.mt
  // In z: the plate's face, the floor of its wells, its back. Bars stand on
  // the well floor and come forward out of it; the gridlines are grooves in
  // the well floor and the cursor a wire just in front of it.
  s.zf=0;s.zp=-s.recess;s.zb=-s.thick
  s.front=s.zp+s.depth;s.barZ=s.zp+s.depth/2+.004
  s.rodZ=s.zp+s.rod*1.5
  s.wireZ=s.zp+.004
  // The camera looks down a little, so the deck, the limit glass and the
  // bar tops show as surfaces; equal values stay equal through a long lens.
  s.tilt=compact?.28:mode==='short'?.22:.24
  s.key=[mode,k,s.S,s.H,s.Hr].join(':')
  return s
}

// Where data sits: slot t of n across the dated field, rank k of m across
// the ranked field, and a change v (a fraction) on one linear scale from lo
// to hi with zero at y0. pad keeps room above the highest and below the
// lowest value for the chips that name them. ry is the ranked well's scale:
// the same one side by side, its own shorter one when stacked (no chips
// there, so a little air only).
export function field(d,slots,lo,hi,pad=0){
  const u=d.L/Math.max(1,slots),span=Math.max(1e-9,hi-lo),room=Math.max(d.H*.4,d.H-2*pad),K=room/span,y0=(d.H-room)/2-lo*K
  const base=d.rlow+d.well,inner=d.Hr*.9,rK=d.stack?inner/span:K,ry0=d.stack?base+(d.Hr-inner)/2-lo*rK:y0
  return {u,K,y0,rK,ry0,x:t=>d.t0+(t+.5)*u,y:v=>y0+v*K,ry:v=>ry0+v*rK,rank:(k,m)=>d.r0+(k+.5)*d.S/Math.max(1,m),pitch:m=>d.S/Math.max(1,m)}
}

// The value range a period is drawn on: its own lowest and highest change,
// and always the loss limit, with a little air. Each period fits its own
// bars; the numbered levels say which scale is in use.
export function extent(values,limit){
  let low=-limit,high=0
  for(const v of values){if(v<low)low=v;if(v>high)high=v}
  const air=(high-low)*.03
  return {lo:low-air,hi:Math.max(high,(high-low)*.04)+air}
}

// Windows ranked from the best change to the worst; ties keep date order.
export function ranked(values){
  const order=values.map((v,i)=>i).sort((a,b)=>values[b]-values[a]||a-b)
  const rank=new Array(values.length)
  order.forEach((i,k)=>{rank[i]=k})
  return {order,rank}
}

// Which frame a screen gets: a landscape phone, a portrait phone or wider.
// The landscape phone matches the shell's: at most 959 by 610, wider than tall.
export function modeOf(size,screen=size){
  if(screen.height<=610&&screen.width<=959&&screen.width>screen.height)return 'short'
  return size.width<700?'compact':'wide'
}

// The two wells as [left, bottom, right, top]: the dated one, then the ranked one.
export const wellsOf=d=>[[d.in0,d.low,d.w1,d.top],[d.w2,d.rlow,d.in1,d.rtop]]

// The plate: one porcelain tile with rounded edges and two wells pressed
// into it, and the floor of each well.
export function frame(d){
  const outline=new Shape()
  const round=(path,x0,y0,x1,y1,radius)=>{
    path.moveTo(x0+radius,y0)
    path.lineTo(x1-radius,y0);path.absarc(x1-radius,y0+radius,radius,-Math.PI/2,0,false)
    path.lineTo(x1,y1-radius);path.absarc(x1-radius,y1-radius,radius,0,Math.PI/2,false)
    path.lineTo(x0+radius,y1);path.absarc(x0+radius,y1-radius,radius,Math.PI/2,Math.PI,false)
    path.lineTo(x0,y0+radius);path.absarc(x0+radius,y0+radius,radius,Math.PI,Math.PI*1.5,false)
  }
  const corner=12/d.k,inner=5/d.k
  round(outline,d.x0,d.yb,d.x1,d.yt,corner)
  for(const [a,y0,b,y1] of wellsOf(d)){
    const hole=new Shape()
    round(hole,a,y0,b,y1,inner)
    outline.holes.push(hole)
  }
  const plate=new ExtrudeGeometry(outline,{depth:d.zf-d.zb-d.bevel*2,bevelEnabled:true,bevelThickness:d.bevel,bevelSize:d.bevel,bevelOffset:-d.bevel,bevelSegments:6,curveSegments:14})
  plate.translate(0,0,d.zb+d.bevel)
  const wells=wellsOf(d).map(([a,y0,b,y1])=>{
    const g=new BoxGeometry(b-a+2*d.bevel,y1-y0+2*d.bevel,.02)
    g.translate((a+b)/2,(y0+y1)/2,d.zp-.01)
    return g
  })
  return {plate,wells,box:[d.x0,d.yb,d.zb,d.x1,d.yt,d.zf]}
}

// A box template with flat faces for blocks that touch side by side (the
// ranked row), so neighbours join into one surface instead of a comb of
// rounded edges. Use it with a fillet of 0.
export function flatBox(){
  const box=new BoxGeometry(1,1,1)
  const at=box.getAttribute('position'),normal=box.getAttribute('normal')
  const sign=new Float32Array(at.count*3),round=new Float32Array(normal.array)
  for(let i=0;i<at.count*3;i++)sign[i]=Math.sign(at.array[i])
  const index=Array.from(box.getIndex().array),count=at.count
  box.dispose()
  return {sign,round,index,count}
}

const month=day=>new Date(day+'T00:00Z').toLocaleDateString('en-GB',{month:'short',timeZone:'UTC'})
// Which slots carry a month name: the first publication day of each month,
// unless it is too close to either end of the field.
export function calendar(dates,compact){
  const marks=[],last=dates.length-1,clear=compact?5:3
  for(let t=clear;t<=last-clear;t++)if(dates[t].slice(5,7)!==dates[t-1].slice(5,7))marks.push({slot:t,text:month(dates[t])})
  return marks
}

// Clay for the blocks. Everything below the limit sheet takes the deeper
// colour, the crossing itself catches light, and gains are a little glossier
// than losses, so the three states differ in surface as well as in colour.
export function clay(material,dip,wet,edge,band,gloss){
  material.onBeforeCompile=shader=>{
    shader.uniforms.uDip=dip
    shader.uniforms.uWet=wet
    shader.uniforms.uEdge=edge
    shader.uniforms.uRim=band
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>','#include <begin_vertex>\nvAt=position;')
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>','#include <common>\nvarying vec3 vAt;uniform float uDip;uniform vec3 uWet;uniform float uEdge;uniform float uRim;')
      .replace('#include <color_fragment>','#include <color_fragment>\nfloat under=smoothstep(.012,-.012,vAt.y-uDip);diffuseColor.rgb*=mix(vec3(1.),uWet,under);')
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=diffuseColor.g>diffuseColor.r?'+gloss[0].toFixed(2)+':'+gloss[1].toFixed(2)+';')
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\nfloat rim=uEdge*smoothstep(uRim,0.,abs(vAt.y-uDip))*step(vAt.y,uDip+uRim);totalEmissiveRadiance+=vec3(1.,.78,.6)*rim*.9;')
  }
  material.customProgramCacheKey=()=>'fx-clay-'+gloss.join('-')
  return material
}
