// Where every piece of the Checkup model sits, in model units, for the 3D
// stage and the flat chart alike. Pure: no DOM, no three.js.
//
// The plinth's top is break-even, one unbroken plane for every bucket. Each
// bucket owns one equal slot along it, so the axis stays even and linear. A
// gain stands on the top; a loss hangs under it: a bar in a well cut into the
// plinth's face under a thin roof of the plane itself, as deep as the loss,
// its front a little behind the face so the well's walls show its depth.
// Both on one scale per lens: a bar's far end is its value. Under the
// deepest well a lip names the buckets.
//
// Behind the gains rises a wall. Its face carries the value scale; its top
// carries the trades: behind every bucket, two rows running away from the
// reader, the bucket's winning trades on the left of its slot and its losing
// trades on the right, one bar per trade, as tall as the trade's own amount
// on the same scale as the bucket bars. Each row is ranked by size with the
// largest at the back, so every bar's top shows over the smaller ones in
// front of it. The depth is the rank: how far forward a row reaches is how
// many trades it holds.
export const FRONT=.55,FACE=FRONT-.16,DEEP=.9,BACK=FACE-DEEP-.02,GAP=.1,ROW=.4,LIP=.7,BASE=.2,CUT=.22
// A loss bar sits in its well with this much clearance at the sides and the floor.
export const SEAT=.028
// The most trades a row shows: past that the smallest are left off the wall
// and its count says so (the sheet lists them all).
export const MOST=24
// A wide plinth for a desk, a short one in the hand. share: block width per
// slot; most: the tallest the value scale may get, in model units; step: the
// depth one trade takes on the wall.
export const wide={length:13,block:1.45,share:.56,most:6.4,margin:.34,cap:.36,step:.3,narrow:false}
export const slim={length:7.2,block:.9,share:.6,most:7.6,margin:.1,cap:.14,step:.2,narrow:true}
export const side=form=>form.length/2+form.margin+form.cap
// The resting camera looks down far enough to see the wall top, never so far
// that the bars' faces foreshorten away.
export const REST=form=>form.narrow?.34:.3
// Clear margin on the wall top in front of the first row and behind the last.
export const PAD=.12

// The levels of one lens: the highest gain and the deepest loss among bucket
// totals, and the largest single trade, which stands on the wall.
export function level(values,splits=[]){
  let up=0,down=0,most=0
  for(const v of values){if(v===null)continue;up=Math.max(up,v);down=Math.max(down,-v)}
  for(const s of splits)for(const v of [...s.up,...s.down])most=Math.max(most,Math.abs(v))
  return {up,down,most}
}

// One linear scale for a lens: model units per account-currency unit. The
// span from the deepest loss to the highest gain, plus the largest trade on
// the wall, takes the budget the screen leaves. The plinth is as deep as the
// deepest pocket plus room for its label, so no well stands empty below the
// data. room is that label room; least the shallowest a non-zero bar may be
// drawn (a few pixels). roof is the thickness of break-even over a well; a
// loss is never drawn shorter than the roof plus least. The wall top (shelf)
// stands a label's room above the tallest gain.
export function measure(lv,form,budget,room=.45,least=.05,roof=.05,base=BASE){
  const most=lv.most??0,total=lv.up+lv.down+most,scale=total>0?budget/total:1
  const short=roof+least
  const high=lv.up*scale,low=Math.max(lv.down?short:0,lv.down*scale)
  const shelf=high+room,tallest=most?Math.max(most*scale,least):0
  return {scale,high,low,pit:Math.max(.42,low+room),shelf,peak:shelf+tallest+(most?room:0),room,least,roof,base}
}
// Model units of value height the screen leaves once the fixed parts (lip,
// base, the label rooms and the wall's depth as the camera sees it) are paid
// for. unit is CSS px per model unit at the width the plinth spans.
// A value label's room past its block's end, in CSS px: its own line, its gap
// and the clearance that keeps it off the bucket names on the lip.
export const ROOM=34
export function budget(view,inset,form,deep=0){
  const unit=Math.max(40,view.width-inset.left-inset.right)/(side(form)*2)
  const fixed=LIP+baseOf(unit)+(deep*form.step+2*PAD)*Math.sin(REST(form))
  const free=(view.height-inset.top-inset.bottom)/unit-fixed-(form.narrow?2:3)*(ROOM/unit)
  return {unit,value:Math.max(1.6,Math.min(form.most,free))}
}
// The lip of face under the names: a few pixels of porcelain, never less than BASE.
export const baseOf=unit=>Math.max(BASE,16/unit)
export const bottom=size=>-(size.pit+LIP+(size.base??BASE))
// The rounding on every edge of the plinth, in model units.
export const BEVEL=.03
// The roof over a well: at least 4 CSS px, so it reads as the plane's own
// edge, and always thicker than the bevel on both its edges, or the face's
// outline and the well's would cross and the face would close over the well.
export const roofOf=unit=>Math.max(2*BEVEL+.015,4/unit)

// Equal slots: centre, block width and the slot's own span.
export function slots(n,form){
  const u=form.length/Math.max(1,n),w=Math.min(u*form.share,form.block)
  return Array.from({length:n},(_,i)=>{const x0=-form.length/2+i*u;return {x:x0+u/2,x0,x1:x0+u,w}})
}
// A block's signed reach from break-even. A non-zero value never vanishes: a
// gain keeps the least height, a loss reaches at least past the roof.
export const tall=(v,size)=>v===null?0:v===0?0:v>0?Math.max(v*size.scale,size.least??.05):-Math.max(-v*size.scale,(size.roof??0)+(size.least??.05))
// The wells cut into the plinth's face for one lens: one per losing bucket,
// as wide as its bar plus the seat, from under the roof down past its bar's end.
export function pockets(values,form,size){
  const list=slots(values.length,form),out=[]
  values.forEach((v,i)=>{
    const h=tall(v,size)
    if(h<0)out.push({i,x0:list[i].x-list[i].w/2-SEAT,x1:list[i].x+list[i].w/2+SEAT,top:-(size.roof??0),depth:-h+SEAT})
  })
  return out
}
// Where break-even is named: on the face just under its top edge, in the
// rightmost stretch no well cuts that holds width model units with pad on
// each side. Returns the name's right end ({x, side:'left'}). With no such
// stretch it sits on the top edge at the right end ({x, side, above:true})
// when no gain stands there, else it is null: not named over a well or a bar.
export function zeroAt(values,form,size,width,pad=.12){
  const s=side(form),cuts=pockets(values,form,size).sort((a,b)=>a.x0-b.x0),runs=[]
  let from=-s
  for(const p of cuts){runs.push([from,p.x0]);from=p.x1}
  runs.push([from,s])
  for(let k=runs.length-1;k>=0;k--){const [a,b]=runs[k];if(b-a-2*pad>=width)return {x:b-pad,side:'left'}}
  const list=slots(values.length,form),last=values.reduce((at,v,i)=>v>0?i:at,-1)
  const clear=last<0?-s:list[last].x+list[last].w/2
  return s-clear-2*pad>=width?{x:s-pad,side:'left',above:true}:null
}

// The trades on the wall for one lens. splits[i]: {up, upAt, down, downAt},
// the bucket's positive and negative amounts largest first and each one's
// rank in the bucket's trade list. A row shows at most most trades, the
// largest. Each bar: {i, row (1 won, -1 lost), k (0 is the largest, at the
// back), at (rank in the bucket's list), v, x, z (centre), w, d, h}. Bars
// stand on the wall top (size.shelf). counts[i] is how many each row holds.
export function field(splits,form,size,most=MOST){
  const list=slots(splits.length,form),step=form.step
  const deep=Math.max(1,...splits.map(s=>Math.min(most,Math.max(s.up.length,s.down.length))))
  const back=BACK-2*PAD-deep*step,first=back+PAD+step/2
  const bars=[],counts=splits.map(s=>({up:s.up.length,down:s.down.length}))
  splits.forEach((s,i)=>{
    const u=list[i].x1-list[i].x0,w=u*.3,off=u*.19
    const lay=(amounts,ranks,row)=>amounts.slice(0,most).forEach((v,k)=>{
      const a=Math.abs(v),h=a>=.005?Math.max(a*size.scale,size.least??.05):0
      bars.push({i,row,k,at:ranks[k],v,x:list[i].x-row*off,z:first+k*step,w,d:step*.7,h})
    })
    lay(s.up,s.upAt,1)
    lay(s.down,s.downAt,-1)
  })
  return {bars,counts,deep,back,step,first,zOf:k=>first+k*step}
}
// The bar a ray meets first (origin o, direction d, both {x,y,z}), or -1.
export function fieldAt(f,size,o,d){
  let best=-1,near=Infinity
  f.bars.forEach((b,k)=>{
    if(!b.h)return
    const lo=[b.x-b.w/2,size.shelf,b.z-b.d/2],hi=[b.x+b.w/2,size.shelf+b.h,b.z+b.d/2],p=[o.x,o.y,o.z],v=[d.x,d.y,d.z]
    let t0=0,t1=Infinity
    for(let a=0;a<3;a++){
      if(Math.abs(v[a])<1e-12){if(p[a]<lo[a]||p[a]>hi[a])return;continue}
      let s=(lo[a]-p[a])/v[a],e=(hi[a]-p[a])/v[a]
      if(s>e)[s,e]=[e,s]
      t0=Math.max(t0,s);t1=Math.min(t1,e)
      if(t0>t1)return
    }
    if(t0<near){near=t0;best=k}
  })
  return best
}
// The depth's ticks: ranks counted from the back of the wall, where the
// largest trade of every row stands.
export function ranks(deep){
  const out=[{k:0,text:'largest'}]
  for(let k=4;k<deep;k+=5)out.push({k,text:(k+1)+'th'})
  return out
}
