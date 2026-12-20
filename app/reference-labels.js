// Chips on the exposure plate. Best sits just above its bar and Worst just
// below its bar, in the air the scale keeps above the highest and below the
// lowest change, so a chip never covers a bar and its leader is a short stem.
// Latest takes the lane on its own side of zero. Lanes are fixed, so chips
// never trade places during a scrub; a chip steps aside when its window is
// the shown or the selected one (the headline names it then), and slides
// clear of the cursor and of the numbered levels between the wells. The
// shown window's dates sit on the plate above its cursor, joined by a thin
// line to the same window in the ranked well beside it (stacked on a phone,
// the twin is marked in its own well). The limit handle rides the limit in
// the gutter right of the plate, or on a phone in the plate's column of
// levels, clear of the data and of the screen edge. The model and the flat chart both call place() with the same
// description of where things are, in host pixels.
const EDGE=6,GAP=8,STEM=5,ROW=11

export function labelLayer(host,targets){
  // Every write is skipped when its value is the one already there, so a
  // frame that moves nothing touches no DOM.
  const sizes=new Map(),shown=new Map(),moved=new Map(),placed=[],dots=[]
  // A chip is measured once per text it has shown at this host size, so a
  // limit drag reads layout only the first time the handle shows a value.
  function size(node,geo){
    const text=node.textContent,k=geo.width+'x'+geo.height+':'+node.className
    let s=sizes.get(node)
    if(!s||s.k!==k){s={k,texts:new Map()};sizes.set(node,s)}
    let box=s.texts.get(text)
    if(!box){box={w:node.offsetWidth,h:node.offsetHeight};s.texts.set(text,box)}
    return box
  }
  function show(node,on){
    if(!node||shown.get(node)===on)return
    shown.set(node,on)
    node.style.visibility=on?'':'hidden'
  }
  function put(node,x,y){
    const t='translate('+Math.round(x*2)/2+'px,'+Math.round(y*2)/2+'px)'
    if(moved.get(node)===t)return
    moved.set(node,t)
    node.style.transform=t
  }
  function draw(path,d){if(path&&moved.get(path)!==d){moved.set(path,d);path.setAttribute('d',d)}}
  const clash=(a,x,w)=>x<a.x+a.w+GAP&&x+w+GAP>a.x
  // The free x in one lane nearest to want, or null when the lane is full.
  // Soft places (the cursor and its rank) are given up before a chip is.
  function slot(want,w,low,high,lane,hard=false){
    const clamp=v=>Math.max(low,Math.min(high,v))
    let x=clamp(want)
    const taken=placed.filter(a=>a.lane===lane&&!(hard&&a.soft))
    if(!taken.some(a=>clash(a,x,w)))return x
    let best=null
    for(const a of taken)for(const c of [a.x-w-GAP,a.x+a.w+GAP]){
      if(c<low||c>high||taken.some(b=>clash(b,c,w)))continue
      if(best===null||Math.abs(c-want)<Math.abs(best-want))best=c
    }
    return best===null&&!hard?slot(want,w,low,high,lane,true):best
  }
  const mark=(x,y)=>'M'+(x-2.5)+' '+y+'a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0Z'
  // A stem from the chip's near edge to the bar tip: straight when the chip
  // sits over the bar, with one bend when it had to slide.
  function leader(box,tx,ty,above){
    const r=Math.min(10,box.h/2),ax=Math.max(box.x+r,Math.min(box.x+box.w-r,tx)),ay=above?box.y+box.h:box.y
    dots.push(mark(tx,ty))
    if(Math.abs(ax-tx)<.5)return 'M'+tx+' '+ay+'V'+ty
    const bend=ay+(above?1:-1)*Math.min(10,Math.abs(ty-ay)*.5)
    return 'M'+ax+' '+ay+'V'+bend+'L'+tx+' '+(bend+(above?1:-1)*Math.min(8,Math.abs(ty-bend)))+'V'+ty
  }
  // spare: when the chip's own lane is full it may take the other lane; its
  // stem then meets the bar where it leaves the deck, through the empty
  // side of its own slot.
  function chip(node,geo,i,lane,lines,spare){
    const bar=i>=0?geo.bar(i):null
    if(!bar){show(node,false);return null}
    const {w,h}=size(node,geo)
    if(!w){show(node,false);return null}
    // The lanes lie above the highest and below the lowest bar, so a chip may
    // slide over the ranked well beside it too without covering data; over
    // the dated well only when the ranked one is under it.
    const low=Math.max(EDGE,geo.timeline.left),high=Math.min(geo.width-EDGE,geo.stack?geo.timeline.right:geo.ranked.right)-w
    const own=lane==='top'?bar.gain:!bar.gain
    for(const k of spare?[lane,lane==='top'?'bottom':'top']:[lane]){
      // Further than its own width from the bar, its leader would run across
      // the data: over the cursor rather than that, else the other lane, or no chip.
      const far=x=>x===null||Math.abs(x+w/2-bar.x)>w*1.1
      let x=high<low?null:slot(bar.x-w/2,w,low,high,k)
      if(far(x)&&high>=low)x=slot(bar.x-w/2,w,low,high,k,true)
      if(far(x))continue
      const y=k==='top'?geo.lanes.top-STEM-h:geo.lanes.bottom+STEM,box={x,y,w,h,lane:k}
      placed.push(box)
      put(node,x,y)
      show(node,true)
      const end=k===lane&&own?bar.tip:bar.root
      lines.push(leader(box,bar.x,k==='top'?end-2:end+2,k==='top'))
      return box
    }
    show(node,false)
    return null
  }
  // The dates of the shown window on the plate above its cursor, and a thin
  // line from them to the same window in the ranked well.
  function cursor(geo,path){
    const node=targets.when,bar=geo.shown>=0?geo.bar(geo.shown):null
    if(!node)return ''
    if(!bar){show(node,false);return ''}
    const {w,h}=size(node,geo)
    if(!w){show(node,false);return ''}
    const x=Math.max(geo.timeline.left,Math.min(geo.timeline.right-w,bar.x-w/2)),y=Math.max(2,geo.plate.top+(geo.top-geo.plate.top-h)/2)
    put(node,x,y)
    show(node,true)
    let d='M'+bar.x+' '+(y+h)+'V'+geo.top
    if(!geo.stack&&geo.twin!==null&&geo.twin>x+w)d+='M'+(x+w)+' '+(y+h/2)+'H'+(geo.twin-4)+'Q'+geo.twin+' '+(y+h/2)+' '+geo.twin+' '+(y+h/2+4)+'V'+geo.top
    return d
  }
  function place(geo){
    placed.length=dots.length=0
    const lines=[],[worst,best,latest]=geo.indices,at=geo.shown
    // The cursor and the ranked twin are taken in both lanes; so is the
    // column between the wells wherever a numbered level sits at a lane's height.
    const lanes={top:[geo.lanes.top-STEM-32,geo.lanes.top-STEM],bottom:[geo.lanes.bottom+STEM,geo.lanes.bottom+STEM+32]}
    for(const lane of ['top','bottom']){
      if(at>=0){const bar=geo.bar(at);if(bar)placed.push({x:bar.x-2,w:4,lane,soft:true})}
      if(geo.stack)continue
      if(geo.twin!==null)placed.push({x:geo.twin-2,w:4,lane,soft:true})
      const [y0,y1]=lanes[lane]
      if(geo.levels.some(y=>y+ROW>y0&&y-ROW<y1))placed.push({x:geo.timeline.right,w:geo.ranked.left-geo.timeline.right,lane})
    }
    // Fixed marks: aside when their window is the shown or the selected one.
    const side=i=>{const bar=i>=0?geo.bar(i):null;return bar&&bar.gain?'top':'bottom'}
    const want=[[0,worst,'bottom'],[1,best,'top'],[2,latest,side(latest)]]
    for(const [k,i,lane] of want){
      const node=targets.marks[k]
      if(i===at||i===geo.selected||node.hidden||i<0)show(node,false)
      else chip(node,geo,i,lane,lines,k===2)
    }
    const wire=cursor(geo)
    // The ranked well's name, on the plate under it.
    const title=targets.title,under=geo.stack?geo.rank.bottom:geo.bottom
    if(title){
      const {w,h}=size(title,geo)
      if(w){put(title,geo.ranked.left,under+(geo.plate.bottom-under-h)/2);show(title,true)}else show(title,false)
    }
    // The limit handle sits in the gutter right of the plate, or stacked in
    // the plate's column right of the wells, centred on the limit.
    const knob=targets.knob
    if(geo.limit!==null){
      const {w,h}=size(knob,geo)
      const x=Math.min(geo.width-EDGE-w,geo.stack?(geo.timeline.right+geo.plate.right-w)/2:geo.plate.right+GAP),y=Math.max(geo.top-h/2,Math.min(geo.bottom-h/2,geo.limit-h/2))
      put(knob,x,y)
      show(knob,true)
    }else show(knob,false)
    draw(targets.ties[0],lines.join(''))
    draw(targets.ties[1],dots.join(''))
    draw(targets.ties[2],wire)
  }
  return {place}
}
