// Where every piece of the Checkup model sits, in model units, for the 3D
// stage and the flat chart alike. Pure: no DOM, no three.js.
//
// The plinth's top is break-even, one unbroken plane for every bucket. Each
// bucket owns one equal slot along it, so the axis stays even and linear. A
// gain stands on the top; a loss hangs under it: a bar in a well cut into the
// plinth's face under a thin roof of the plane itself, as deep as the loss,
// its front a little behind the face so the well's walls show its depth.
// Both on one scale per lens: a bar's far end is its value. Under the
// deepest well a lip names the buckets. Under the lip a tray holds the trades
// of the selected bucket in two rows, wins over losses, each trade a tile
// whose length is its share of the bucket. Both rows start at the same edge,
// so the longer row is the side that won.
export const FRONT=.55,FACE=FRONT-.16,DEEP=.9,BACK=FACE-DEEP-.02,GAP=.1,ROW=.4,LIP=.7,BASE=.2,CUT=.22
export const CHANNEL=ROW*2+GAP*3
// The one front plane every bucket's face sits on, a gain standing on the top
// or a loss hanging in its well: both meet break-even on the same edge.
export const FOOT=FRONT-.05
// A loss bar sits in its well with this much clearance at the sides and the floor.
export const SEAT=.028
// A wide plinth for a desk, a short one in the hand. share: block width per
// slot; most: the tallest the value scale may get, in model units; tray: the
// share of the tray the longer row takes, the rest holds its caption.
// The longer row stops short of the tray's end, so each row's total sits past it.
// step: the depth one trade takes on the wall opened 3D raises.
export const wide={length:13,block:1.45,share:.56,most:6.4,margin:.34,cap:.36,tray:.8,step:.3,narrow:false}
export const slim={length:7.2,block:.9,share:.6,most:7.6,margin:.1,cap:.14,tray:.72,step:.2,narrow:true}
export const side=form=>form.length/2+form.margin+form.cap

// The levels of one lens: the highest gain and the deepest loss among bucket totals.
export function level(values){
  let up=0,down=0
  for(const v of values){if(v===null)continue;up=Math.max(up,v);down=Math.max(down,-v)}
  return {up,down}
}

// One linear scale for a lens: model units per account-currency unit. The
// span from the deepest loss to the highest gain takes the budget the screen
// leaves. The plinth is as deep as the deepest pocket plus room for its
// label, so no well stands empty below the data. room is that label room;
// least the shallowest a non-zero bucket may be drawn (a few pixels).
// roof is the thickness of break-even over a well; a loss is never drawn
// shorter than the roof plus least, so its bar always shows under it.
export function measure(lv,form,budget,room=.45,least=.05,roof=.05,base=BASE){
  const total=lv.up+lv.down,scale=total>0?budget/total:1
  const short=roof+least
  const high=lv.up*scale,low=Math.max(lv.down?short:0,lv.down*scale)
  // shelf: the top of the wall opened 3D raises behind the gains, a label's room over the tallest.
  return {scale,high,low,pit:Math.max(.42,low+room),peak:high+room,shelf:high+room,room,least,roof,base}
}
// Opening keeps the resting scale: every bar stays the height it had, only the
// camera moves. kept: {form, data, size} of the last measure. Returns that
// size while opened on the same form and data, else null: measure again.
export const keptSize=(kept,form,data,exploring)=>exploring&&kept&&kept.form===form&&kept.data===data?kept.size:null
// Model units of value height the screen leaves once the fixed parts (lip,
// tray, base and the label rooms) are paid for. unit is CSS px per model unit
// at the width the plinth spans.
// A value label's room past its block's end, in CSS px: its own line, its gap
// and the clearance that keeps it off the bucket names on the lip.
export const ROOM=34
export function budget(view,inset,form){
  const unit=Math.max(40,view.width-inset.left-inset.right)/(side(form)*2)
  const fixed=LIP+CHANNEL+baseOf(unit)
  const free=(view.height-inset.top-inset.bottom)/unit-fixed-2*(ROOM/unit)
  return {unit,value:Math.max(1.6,Math.min(form.most,free))}
}
// The lip of face under the tray: a few pixels of porcelain, never less than BASE.
export const baseOf=unit=>Math.max(BASE,16/unit)
export const bottom=size=>-(size.pit+LIP+CHANNEL+(size.base??BASE))
// The roof over a well: at least 4 CSS px, so it reads as the plane's own edge.
export const roofOf=unit=>Math.max(.05,4/unit)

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
// Where break-even is named: on the face, hanging from its top edge, beside
// the deepest well, so the name sits by the loss it measures: it starts just
// past the well's right side ({x, side:'right'}) or, with no room there, ends
// just before its left side ({x, side:'left'}). Failing both it takes the
// rightmost stretch no well cuts that holds width model units with pad on
// each side. With no such stretch it sits on the top edge at the right end
// ({x, side, above:true}) when no gain stands there, else it is null: not
// named over a well or a bar.
export function zeroAt(values,form,size,width,pad=.12){
  const s=side(form),cuts=pockets(values,form,size).sort((a,b)=>a.x0-b.x0),runs=[]
  let from=-s
  for(const p of cuts){runs.push([from,p.x0]);from=p.x1}
  runs.push([from,s])
  const fits=([a,b])=>b-a-2*pad>=width
  const deep=cuts.reduce((at,p,k)=>at<0||p.depth>cuts[at].depth?k:at,-1)
  if(deep>=0){
    if(fits(runs[deep+1]))return {x:runs[deep+1][0]+pad,side:'right'}
    if(fits(runs[deep]))return {x:runs[deep][1]-pad,side:'left'}
  }
  for(let k=runs.length-1;k>=0;k--){const [a,b]=runs[k];if(fits(runs[k]))return {x:b-pad,side:'left'}}
  const list=slots(values.length,form),last=values.reduce((at,v,i)=>v>0?i:at,-1)
  const clear=last<0?-s:list[last].x+list[last].w/2
  return s-clear-2*pad>=width?{x:s-pad,side:'left',above:true}:null
}

// The two tray rows, wins (row 1) over losses (row -1).
export function rows(size){
  const top=-(size.pit+LIP)
  return {top,low:top-CHANNEL,win:top-GAP-ROW/2,loss:top-GAP*2-ROW*1.5}
}
// Tiles of the selected bucket. split: {up, upAt, down, downAt} with amounts
// largest first. The longer row takes form.tray of the tray, both rows start
// at its left edge, so their ends compare the bucket's gains with its losses.
// Each tile spans its share of the row; the gap between tiles is carved out
// of the tiles, so a row always ends exactly at its total. Trades too short
// to touch (under least model units) share one paler tile at their summed
// length, never picked (at -1): the sheet lists them. Past most tiles in a
// row the smallest share it too, so the row still ends at its total.
export function tray(split,form,size,least=0,most=90,keep=0){
  const r=rows(size),start=-form.length/2+.14,span=form.length-.28
  // keep: model units held free past the longer row for its total, never more than half.
  const reach=Math.max(span*.5,Math.min(span*form.tray,span-keep))
  const sum=list=>list.reduce((a,b)=>a+Math.abs(b),0)
  const longest=split?Math.max(sum(split.up),sum(split.down)):0
  const per=longest>0?reach/longest:0
  const tiles=[],ends={win:start,loss:start}
  const lay=(list,at,row,y)=>{
    let x=start
    const put=(v,rank,fine)=>{
      const len=Math.abs(v)*per,cut=Math.min(.028,len*.3)
      tiles.push({x0:x+cut/2,x1:Math.max(x+cut/2+.006,x+len-cut/2),y,row,v,at:fine?-1:rank,fine})
      x+=len
    }
    // Largest first: every trade from the first too-short one on joins one
    // paler tile at their summed length, as do the smallest past most tiles.
    let shown=list.findIndex(v=>Math.abs(v)*per<least)
    if(shown<0)shown=list.length
    if(shown+(shown<list.length?1:0)>most)shown=most-1
    for(let k=0;k<shown;k++)put(list[k],at[k],false)
    if(shown<list.length)put(list.slice(shown).reduce((a,b)=>a+b,0),-1,true)
    return x
  }
  if(split){
    ends.win=lay(split.up,split.upAt,1,r.win)
    ends.loss=lay(split.down,split.downAt,-1,r.loss)
  }
  return {tiles,ends,start,end:start+(form.length-.28),per,rows:r}
}
// Whether a tile is drawn picked: its trade is pinned or under the pointer.
// The merged tile of the smallest trades (at -1) is not one trade, so it never
// is, also when nothing is pinned (-1).
export const litTile=(tile,pinned,over)=>tile.at>=0&&(tile.at===pinned||tile.at===over)
// The tile under a model point on the tray's face, or -1.
export function tileAt(t,x,y){
  const r=t.rows,half=ROW/2+GAP/2
  const row=Math.abs(y-r.win)<=half?1:Math.abs(y-r.loss)<=half?-1:0
  if(!row)return -1
  for(let k=0;k<t.tiles.length;k++){
    const tile=t.tiles[k]
    if(tile.row===row&&x>=tile.x0-.02&&x<=tile.x1+.02)return tile.at<0?-1:k
  }
  return -1
}

// Opened in 3D, a wall rises behind the gains, its top a label's room over
// the tallest (size.shelf). On it every bucket stands its own trades in two
// rows running away from the reader, won on the left of its slot and lost on
// the right, one bar per trade, as tall as the trade's own amount on the same
// scale as the bucket bars. Each row is ranked by size, largest at the back,
// so every top shows over the smaller ones in front: the depth is the rank.
// The most trades a row shows: past that the smallest are left off (the sheet
// lists them), and the front of the depth is named for its rank (see ends).
export const MOST=24
// Clear margin on the wall top in front of the first row and behind the last.
const PAD=.12
// splits[i]: {up, upAt, down, downAt}, amounts largest first and each one's
// rank in the bucket's list. Each bar: {i, row (1 won, -1 lost), k (0 the
// largest, at the back), at, v, x, z (centre), w, d, h}. cut: some row holds
// more trades than the wall shows.
export function field(splits,form,size,most=MOST){
  const list=slots(splits.length,form),step=form.step
  const deep=Math.max(1,...splits.map(s=>Math.min(most,Math.max(s.up.length,s.down.length))))
  const cut=splits.some(s=>Math.max(s.up.length,s.down.length)>most)
  const back=BACK-2*PAD-deep*step,first=back+PAD+step/2
  const bars=[]
  splits.forEach((s,i)=>{
    const u=list[i].x1-list[i].x0,w=u*.3,off=u*.19
    const lay=(amounts,ranks,row)=>amounts.slice(0,most).forEach((v,k)=>{
      const a=Math.abs(v),h=a>=.005?Math.max(a*size.scale,size.least??.05):0
      bars.push({i,row,k,at:ranks[k],v,x:list[i].x-row*off,z:first+k*step,w,d:step*.7,h})
    })
    lay(s.up,s.upAt,1)
    lay(s.down,s.downAt,-1)
  })
  return {bars,deep,cut,back,step,first,zOf:k=>first+k*step}
}
const nth=n=>n+(n%100>10&&n%100<14?'th':['th','st','nd','rd'][n%10]??'th')
// The field for one lens, form and scale, laid out again only when one of
// them changes: a hover or a pixel update keeps the same wall, so the scene
// writes none of its slots again.
export const wallFor=(last,splits,form,size)=>last&&last.splits===splits&&last.form===form&&last.size===size?last:{...field(splits,form,size),splits,form,size}
// The depth's two names: the largest trade at the back, the smallest in front.
// With a row cut short the front trade is not its smallest: it is named by rank.
export const ends=(deep,cut=false)=>deep>1?[{k:0,text:'largest'},{k:deep-1,text:cut?nth(deep)+' largest':'smallest'}]:[{k:0,text:'largest'}]
// The box the opened camera fits: the plinth, the wall behind it and its tallest trade with its label room.
export function wallBox(form,size,f){
  const s=side(form),tallest=Math.max(0,...f.bars.map(b=>b.h))
  return [[-s,bottom(size),f.back-.05],[s,size.shelf+tallest+size.room,FRONT+.2]]
}
