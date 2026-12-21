// Labels for the Checkup model, 3D or flat. A label is measured once when its
// text changes; on each drawn frame only its anchor is projected and it is
// moved, so a scrub never reads layout. A label that would touch one placed
// before it, leave the stage or cross a claimed box (the headline, the bar) is
// hidden instead: earlier labels win.
//
// add(node,{at(out)->bool, side:'above'|'below'|'right'|'left'|'centre', gap, space, alt:{at, side, gap}, last:{at, side, gap} or a list of them, lead()->bool})
// space is the clear px a label keeps from any placed before it (3 by default).
// at writes a model point into out ([x,y,z]) or returns false to hide; a
// label whose lead() is true is placed before every other.
export function labelLayer(){
  const items=[],spot=[0,0,0],screen=[0,0]
  let keep=[]
  function hide(item){if(item.shown!==false){item.node.style.visibility='hidden';item.shown=false}}
  return {
    add(node,options){
      const item={node,side:'above',gap:8,...options,w:0,h:0,shown:null,x:NaN,y:NaN}
      node.style.left=node.style.top='0px'
      items.push(item)
      return item
    },
    // Text changed: measure again before the next placement.
    measure(){for(const item of items){item.w=item.node.offsetWidth;item.h=item.node.offsetHeight}},
    // Boxes in host px no label may cross, measured outside the frame loop.
    claim(boxes){keep=boxes.filter(Boolean)},
    // project(x,y,z,out) -> [px,py] in host px, or null.
    place(project,width,height){
      const kept=[...keep]
      // One try: the box a placement gives, or null when it clashes.
      const fit=(item,at,side,gap=item.gap)=>{
        if(!item.w||at(spot)===false)return null
        const p=project(spot[0],spot[1],spot[2],screen)
        if(!p)return null
        const {w,h}=item,where=typeof side==='function'?side():side
        let x=p[0]-w/2,y=p[1]-h/2
        if(where==='above')y=p[1]-gap-h
        else if(where==='below')y=p[1]+gap
        else if(where==='right')x=p[0]+gap
        else if(where==='left')x=p[0]-gap-w
        const out=x<2||y<2||x+w>width-2||y+h>height-2,s=item.space??3
        return out||kept.some(b=>x<b.x+b.w+s&&x+w+s>b.x&&y<b.y+b.h+2&&y+h+2>b.y)?null:{x,y,w,h}
      }
      const put=item=>{
        // A label with other places (alt, then last) tries them in order before it gives up.
        let box=fit(item,item.at,item.side)
        for(const alt of [item.alt??[],item.last??[]].flat()){if(box)break;box=fit(item,alt.at,alt.side,alt.gap??item.gap)}
        if(!box){hide(item);return}
        kept.push(box)
        const {x,y}=box,rx=Math.round(x),ry=Math.round(y)
        if(rx!==item.x||ry!==item.y){item.node.style.transform='translate('+rx+'px,'+ry+'px)';item.x=rx;item.y=ry}
        if(item.shown!==true){item.node.style.visibility='visible';item.shown=true}
      }
      // Labels that lead (the chosen bucket's) are placed before the rest.
      for(const item of items)if(item.lead?.())put(item)
      for(const item of items)if(!item.lead?.())put(item)
    },
    // Where a label sits now, in host px, or null when hidden.
    box(node){
      const item=items.find(i=>i.node===node)
      return item&&item.shown?{x:item.x,y:item.y,w:item.w,h:item.h}:null
    },
    // A label's measured width in px (0 before it is measured).
    width(node){return items.find(i=>i.node===node)?.w??0},
    clear(){items.length=0}
  }
}
