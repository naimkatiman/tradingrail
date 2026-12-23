// Pure choices behind numbered axes and gain and loss marks: round levels
// that always include zero, labels that never overlap, and a sign, direction
// and shape for every value so colour is never the only cue.

const NICE=[1,2,2.5,5,10]

// The smallest round step (1, 2, 2.5 or 5 times a power of ten) at least raw.
function round(raw){
  const power=10**Math.floor(Math.log10(raw))
  for(const n of NICE)if(n*power>=raw*(1-1e-9))return n*power
  return 10*power
}

// Round levels for a value axis from min to max, ascending. Zero is always
// one of them: a range that does not reach zero is extended to it. Between
// three and most+1 levels, all inside the (extended) range.
export function levels(min,max,most=5){
  const a=Math.min(min,max,0),b=Math.max(min,max,0)
  if(!(b-a>0))return [-1,0,1]
  let step=round((b-a)/Math.max(1,most-1))
  const make=s=>{
    const out=[]
    for(let k=Math.ceil(a/s-1e-9);k<=Math.floor(b/s+1e-9);k++)out.push(Number((k*s).toPrecision(12))||0)
    return out
  }
  let out=make(step)
  // Too few: the next finer round step.
  for(let i=0;out.length<3&&i<4;i++){step=round(step/2.01);out=make(step)}
  return out
}

// Indexes of the boxes {x,y,w,h} to keep, in priority order: a box is kept
// unless it comes within gap px of one already kept, or overlaps one of the
// pinned boxes (a tag or a card that holds its place; the gap does not
// apply to them). Missing boxes are skipped.
export function thin(boxes,gap=4,pinned=[]){
  const kept=[],pins=pinned.filter(Boolean)
  boxes.forEach((a,i)=>{
    if(!a)return
    if(pins.some(b=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y))return
    const clash=kept.some(k=>{const b=boxes[k];return a.x<b.x+b.w+gap&&a.x+a.w+gap>b.x&&a.y<b.y+b.h+gap&&a.y+a.h+gap>b.y})
    if(!clash)kept.push(i)
  })
  return kept
}

// Top-left corner of a w by h label pad px beside its anchor p, on side
// 'left', 'right', 'above' or 'below', centred on the anchor across that side.
export function beside(p,w,h,side,pad=6){
  if(side==='left')return {x:p[0]-pad-w,y:p[1]-h/2}
  if(side==='right')return {x:p[0]+pad,y:p[1]-h/2}
  if(side==='above')return {x:p[0]-w/2,y:p[1]-pad-h}
  return {x:p[0]-w/2,y:p[1]+pad}
}

// Top-left corner of a w by h axis title. It sits at the middle of the axis
// on screen (the midpoint of the two ticks farthest apart, so a receding
// axis is measured as drawn), beyond its tick labels on side: clear is how
// far those labels reach out from the axis (their height below or above,
// their widest width left or right), pad the labels' own distance.
export function titleAt(points,side,w,h,clear,pad=6){
  if(!points.length)return null
  let a=points[0],b=points[0],far=-1
  for(let i=0;i<points.length;i++)for(let j=i;j<points.length;j++){
    const d=Math.hypot(points[i][0]-points[j][0],points[i][1]-points[j][1])
    if(d>far){far=d;a=points[i];b=points[j]}
  }
  // A slanted axis drops (or climbs) under the title's own width or height:
  // the title steps out by that much more, so it clears the labels beside it.
  const dx=Math.abs(b[0]-a[0]),dy=Math.abs(b[1]-a[1]),across=side==='left'||side==='right'
  const slant=across?(dy>1e-6?dx/dy*h/2:0):(dx>1e-6?dy/dx*w/2:0)
  const mx=(a[0]+b[0])/2,my=(a[1]+b[1])/2,out=pad+clear+4+Math.min(slant,across?w:h*2)
  if(side==='left')return {x:mx-out-w,y:my-h/2}
  if(side==='right')return {x:mx+out,y:my-h/2}
  if(side==='above')return {x:mx-w/2,y:my-out-h}
  return {x:mx-w/2,y:my+out}
}

// A title box moved step [dx,dy] px at a time until it is gap px clear of
// every one of others (its own axis' tick labels). On a slanted axis the
// title's first place can land on a tick label; it steps out instead of
// pushing that label off. null after tries steps: the title gives way.
export function clearOf(a,others,step,tries=8,gap=4){
  const hit=(x,y)=>others.some(b=>b&&x<b.x+b.w+gap&&x+a.w+gap>b.x&&y<b.y+b.h+gap&&y+a.h+gap>b.y)
  for(let k=0;k<=tries;k++){
    const x=a.x+step[0]*k,y=a.y+step[1]*k
    if(!hit(x,y))return {x,y,w:a.w,h:a.h}
  }
  return null
}

// How a value reads without colour: its sign, its direction from zero and a
// shape. Views use tone for the class and name for spoken text.
export function polarity(value){
  if(value>0)return {tone:'gain',sign:'+',direction:'up',shape:'▲',name:'gain'}
  if(value<0)return {tone:'loss',sign:'−',direction:'down',shape:'▼',name:'loss'}
  return {tone:'flat',sign:'',direction:'none',shape:'●',name:'no change'}
}
