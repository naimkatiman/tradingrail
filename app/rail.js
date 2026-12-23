// The rail: every main chart ends in one navy bar that carries its axis, from
// edge to edge, and a blue block on it that names where the reading stands. It
// is the same mark as the tool rail, where the blue block is the open tool.
const f=v=>v.toFixed(1)
const wide=(text,small)=>String(text).length*(small?7.1:7.5)

export const railTall=small=>small?30:34

// w: the bar's width, from the chart's own left edge. y: its top.
// ticks: [{x,text}] in order of worth, the first ones keep their place.
// cut: {x,text} the block. zone: [x0,x1] a stretch named above the bar, a strip
// along its top edge so that no number stands behind it.
// unit: what the numbers count, set in the gutter that ends at `left`.
export function rail({w,y,small=false,ticks=[],cut=null,zone=null,unit='',left=0}){
  const h=railTall(small),base=y+h/2+5,taken=[]
  let body='<rect class="rail" x="0" y="'+f(y)+'" width="'+f(w)+'" height="'+h+'"/>',block=''
  if(zone)body+='<rect class="rail-zone" x="'+f(zone[0])+'" y="'+f(y)+'" width="'+f(Math.max(3,zone[1]-zone[0]))+'" height="5"/>'
  if(cut?.text){
    const span=Math.round(wide(cut.text,small)+(small?18:24)),x=Math.max(0,Math.min(w-span,cut.x-span/2))
    taken.push([x,x+span])
    block='<g class="rail-cut"><rect x="'+f(x)+'" y="'+f(y)+'" width="'+span+'" height="'+h+'"/><text x="'+f(x+span/2)+'" y="'+f(base)+'" text-anchor="middle">'+cut.text+'</text></g>'
  }
  const free=(a,b,gap)=>!taken.some(t=>a<t[1]+gap&&b+gap>t[0])
  for(const t of ticks){
    const half=wide(t.text,small)/2,x=Math.max(half+4,Math.min(w-half-6,t.x))
    if(!free(x-half,x+half,t.gap??8))continue
    taken.push([x-half,x+half])
    body+='<path class="rail-notch" d="M'+f(t.x)+' '+f(y)+'v5"/><text class="rail-tick" x="'+f(x)+'" y="'+f(base)+'" text-anchor="middle">'+t.text+'</text>'
  }
  if(unit&&free(left-10-wide(unit,small),left-10,4))body+='<text class="rail-tick" x="'+f(left-10)+'" y="'+f(base)+'" text-anchor="end">'+unit+'</text>'
  return body+block
}
// The post that stands on the block and crosses the chart.
export const post=(x,top,y)=>'<path class="rail-post" d="M'+f(x)+' '+f(top)+'V'+f(y)+'"/>'
