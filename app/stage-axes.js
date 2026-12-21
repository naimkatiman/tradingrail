import { levels, thin, beside, titleAt, clearOf } from '../lib/levels.js'

// Numbered axes for a stage: labels that always face the camera, sit outside
// the data, never overlap one another and never go under 12 px. A value axis
// gets at least three round levels including zero; the other axes get named
// ticks. Labels are measured once when their text changes; each frame only
// projects their anchors and moves them, so a drag never reads layout.
//
// spec: {
//   value: {min, max, at(v) -> [x,y,z], format(v) -> text, side: 'left'|'right', most, stop(v) -> [x,y,z], title}
//   along: {ticks: [{at:[x,y,z], text}], side: 'below'|'above', title}
//   depth: {ticks: [{at:[x,y,z], text}], side: 'right'|'left'|'below'|'above', title}
//   avoid: [element] or () => [element | {x,y,w,h} in host px]
//   quiet: true
// }
// value.stop is optional: the point where the data starts beside the axis. A
// label on the left of its anchor must end before it, one on the right must
// start after it, or the label is dropped rather than laid over the data.
// along runs with the object, depth runs away from the camera (rows one
// behind another); depth labels sit beside their anchors, on the right
// unless side says otherwise. Ticks come in priority order: when two collide
// the earlier one stays. Value levels win over titles, titles over along
// ticks, along ticks over depth ticks.
// title is a short name of what runs along that axis: a string, or
// {text, at:[x,y,z]} to centre it on a point of your own. By default a value
// title sits above the top level, an along or depth title at the middle of
// its axis, beyond its tick labels.
// avoid names what holds its place over the stage (a tag, a card): a label
// it covers gives way. Elements are read once per drawn frame, after the
// stage's anchors have moved and before options.drawn() runs, so a tag your
// drawn() places is seen one frame late: return its box from your own
// placement instead (a box costs nothing).
// quiet sets the labels in the quiet style (no pill; a tight backing only
// where the picture behind them would read under 4.5:1, see stage-kit.css).
const PAD=6

export function axisLayer(host){
  const layer=document.createElement('div')
  layer.className='stage-axis'
  layer.setAttribute('aria-hidden','true')
  host.append(layer)
  let items=[],spec=null
  const spot=[0,0]
  function label(text,kind){
    const node=document.createElement('span')
    node.textContent=text
    if(kind)node.className=kind
    return node
  }
  const named=t=>t==null||t===''?null:typeof t==='string'?{text:t}:t.text?t:null
  // Pinned boxes in host px: elements are read here, once per frame.
  function pins(){
    const list=typeof spec.avoid==='function'?spec.avoid():spec.avoid
    if(!list?.length)return []
    let origin=null
    return list.map(item=>{
      if(!item)return null
      if(!(item instanceof Element))return item
      if(!item.isConnected||item.hidden)return null
      origin||=host.getBoundingClientRect()
      const r=item.getBoundingClientRect()
      if(!r.width||!r.height)return null
      return {x:r.left-origin.left,y:r.top-origin.top,w:r.width,h:r.height}
    })
  }
  return {
    set(next){
      spec=next
      const {value,along,depth}=next
      layer.classList.toggle('stage-axis-quiet',Boolean(next.quiet))
      const marks=value?levels(value.min,value.max,value.most||5):[]
      // Zero first, then the outer levels, then the rest: thinning keeps the most telling.
      const order=marks.map((v,i)=>({v,i})).sort((a,b)=>(a.v===0?-1:b.v===0?1:0)||((b.i===0||b.i===marks.length-1)-(a.i===0||a.i===marks.length-1)))
      const titles=[['value',value],['along',along],['depth',depth]].map(([axis,part])=>{
        const t=named(part?.title)
        return t&&{kind:'title',axis,title:t,node:label(t.text,'title')}
      }).filter(Boolean)
      items=[
        ...order.map(({v})=>({kind:'value',v,top:v===marks.at(-1),node:label(value.format?value.format(v):String(v),v===0?'zero':'')})),
        ...titles,
        ...(along?.ticks||[]).map(t=>({kind:'along',tick:t,node:label(t.text,'')})),
        ...(depth?.ticks||[]).map(t=>({kind:'depth',tick:t,node:label(t.text,'depth')}))
      ]
      layer.replaceChildren(...items.map(item=>item.node))
      for(const item of items){item.w=item.node.offsetWidth;item.h=item.node.offsetHeight;item.shown=null}
    },
    // project(x,y,z,out) -> [px,py] in host pixels, or null behind the camera.
    place(project,width,height){
      if(!spec)return
      for(const item of items)if(!item.w){item.w=item.node.offsetWidth;item.h=item.node.offsetHeight}
      const tickRoom=kind=>{
        const side=spec[kind]?.side||(kind==='depth'?'right':'below'),across=side==='left'||side==='right'
        let clear=0
        for(const item of items)if(item.kind===kind)clear=Math.max(clear,across?item.w:item.h)
        return {side,clear}
      }
      const boxes=items.map(item=>{
        // Set before the host was laid out: measured once, above.
        if(!item.w)return null
        let x,y
        if(item.kind==='title'){
          const t=item.title,part=spec[item.axis]
          if(t.at){
            const p=project(t.at[0],t.at[1],t.at[2],spot)
            if(!p)return null
            x=p[0]-item.w/2;y=p[1]-item.h/2
          }else if(item.axis==='value'){
            const marks=items.filter(i=>i.kind==='value'),top=marks.find(i=>i.top)
            if(!top)return null
            const at=part.at(top.v),p=project(at[0],at[1],at[2],spot)
            if(!p)return null
            x=part.side==='right'?p[0]+PAD:p[0]-PAD-item.w
            y=p[1]-top.h/2-4-item.h
          }else{
            const points=[]
            for(const tick of part.ticks||[]){const p=project(tick.at[0],tick.at[1],tick.at[2],[0,0]);if(p)points.push(p)}
            const {side,clear}=tickRoom(item.axis)
            const at=titleAt(points,side,item.w,item.h,clear,PAD)
            if(!at)return null
            x=at.x;y=at.y
          }
        }else{
          const at=item.kind==='value'?spec.value.at(item.v):item.tick.at
          const p=project(at[0],at[1],at[2],spot)
          if(!p)return null
          if(item.kind==='value'){
            const right=spec.value.side==='right'
            ;({x,y}=beside(p,item.w,item.h,right?'right':'left',PAD))
            const stop=spec.value.stop?.(item.v)
            const s=stop&&project(stop[0],stop[1],stop[2],[0,0])
            if(s&&(right?x<s[0]+2:x+item.w>s[0]-2))return null
          }else{
            const side=item.kind==='depth'?spec.depth.side||'right':spec.along.side==='above'?'above':'below'
            ;({x,y}=beside(p,item.w,item.h,side,PAD))
          }
        }
        if(x<2||y<2||x+item.w>width-2||y+item.h>height-2)return null
        return {x,y,w:item.w,h:item.h}
      })
      // An along or depth title placed by the kit steps out past its own
      // axis' tick labels (a slanted axis can bring them under it), so it
      // never pushes a tick off; when it cannot clear them it gives way.
      items.forEach((item,i)=>{
        if(item.kind!=='title'||item.axis==='value'||item.title.at||!boxes[i])return
        const side=tickRoom(item.axis).side,step=side==='left'?[-6,0]:side==='right'?[6,0]:side==='above'?[0,-6]:[0,6]
        const moved=clearOf(boxes[i],items.map((other,k)=>other.kind===item.axis?boxes[k]:null),step)
        boxes[i]=moved&&moved.x>=2&&moved.y>=2&&moved.x+moved.w<=width-2&&moved.y+moved.h<=height-2?moved:null
      })
      const kept=new Set(thin(boxes,4,spec.avoid?pins():[]))
      items.forEach((item,i)=>{
        const on=kept.has(i)
        if(on)item.node.style.transform='translate('+Math.round(boxes[i].x)+'px,'+Math.round(boxes[i].y)+'px)'
        if(item.shown!==on){item.node.style.visibility=on?'visible':'hidden';item.shown=on}
      })
    },
    release(){layer.remove();items=[];spec=null}
  }
}
