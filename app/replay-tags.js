// Labels for the practice desk, placed from screen geometry the 3D stage or
// the flat chart hands over. Every label lives outside the candles: prices
// on the left margin, times under the well, and the trade's tags in one
// column over the hidden part on the right, so nothing a trader is reading
// is ever covered. Sizes are measured when a text changes, never per frame.

// Column stacking: items {y,h,keep} in any order; returns tops, or null for
// an item dropped to make room. keep:true items are never dropped; others
// are dropped when they would have to leave their level by more than slack
// or leave the band [top,bottom]. Pure, tested.
export function stack(items,top,bottom,gap=6,slack=18){
  const order=items.map((item,i)=>({...item,i})).filter(item=>Number.isFinite(item.y)&&item.h>0).sort((a,b)=>a.y-b.y)
  let live=order.slice()
  for(let pass=0;pass<4;pass++){
    const out=place(live,top,bottom,gap)
    const drop=live.findIndex((item,k)=>!item.keep&&Math.abs(out[k]+item.h/2-item.y)>slack)
    if(drop<0)return finish(items.length,live,out)
    live=live.filter((_,k)=>k!==drop)
  }
  const out=place(live.filter(item=>item.keep),top,bottom,gap)
  return finish(items.length,live.filter(item=>item.keep),out)
}
function finish(n,live,out){
  const tops=new Array(n).fill(null)
  live.forEach((item,k)=>{tops[item.i]=out[k]})
  return tops
}
// Each item wants its centre on y. Overlapping neighbours form a group that
// centres on the mean of its wishes, a kept tag weighing four times a loose
// one, so the loose one gives way; groups are kept inside the band.
function place(items,top,bottom,gap){
  const groups=[]
  for(const item of items){
    let group={rows:[item],start:item.y-item.h/2,size:item.h}
    while(groups.length){
      const prev=groups.at(-1)
      if(prev.start+prev.size+gap<=group.start)break
      groups.pop()
      const rows=[...prev.rows,...group.rows],size=prev.size+gap+group.size
      let run=0,sum=0,weight=0
      for(const row of rows){const w=row.keep?4:1;sum+=w*(row.y-row.h/2-run);weight+=w;run+=row.h+gap}
      group={rows,start:sum/weight,size}
    }
    groups.push(group)
  }
  // Keep inside the band, pushing neighbours along.
  let floor=top
  for(const group of groups){group.start=Math.max(group.start,floor);floor=group.start+group.size+gap}
  let ceiling=bottom
  for(let k=groups.length-1;k>=0;k--){const group=groups[k];group.start=Math.min(group.start,ceiling-group.size);ceiling=group.start-gap}
  const out=[]
  for(const group of groups){let run=group.start;for(const row of group.rows){out.push(run);run+=row.h+gap}}
  return out
}

// A spot for a w x h tag centred near x, left of now, that covers no candle:
// above the highest high or below the lowest low of the candles it spans,
// preferring side. Returns [left,top] or null when neither fits the band.
export function clear(g,x,w,h,side='above',gap=8){
  const lo=g.left+2,hi=g.now-6-w
  if(hi<lo)return null
  const left=Math.max(lo,Math.min(hi,x-w/2))
  const pitch=g.n>1?Math.abs(g.x(1)-g.x(0)):w
  let top=Infinity,bottom=-Infinity
  for(let i=0;i<g.n;i++){
    const cx=g.x(i)
    if(cx+pitch/2<left||cx-pitch/2>left+w)continue
    top=Math.min(top,g.high(i));bottom=Math.max(bottom,g.low?g.low(i):g.high(i))
  }
  if(!Number.isFinite(top))return [left,Math.max(g.top,Math.min(g.bottom-h,(g.top+g.bottom-h)/2))]
  const up=top-gap-h,down=bottom+gap
  const fitsUp=up>=Math.max(2,g.top-h/2),fitsDown=down+h<=g.bottom+h/2
  const order=side==='below'?[[fitsDown,down],[fitsUp,up]]:[[fitsUp,up],[fitsDown,down]]
  const pick=order.find(([fits])=>fits)
  return pick?[left,pick[1]]:null
}

// The DOM side. targets: {ticks,times,rticks,rtitle,now,entry,exit,wasTarget,wasStop,tryTarget,tryStop,hidden,stop,target}.
export function tagLayer(targets){
  const size=new Map(),seen=new Map()
  const all=()=>[...targets.ticks,...targets.times,...targets.rticks||[],targets.rtitle,targets.now,targets.entry,targets.exit,targets.wasTarget,targets.wasStop,targets.tryTarget,targets.tryStop,targets.hidden,targets.stop,targets.target].filter(Boolean)
  let band=''
  function measure(){
    for(const node of all())if(!node.hidden)size.set(node,[node.offsetWidth,node.offsetHeight])
  }
  // The finger reading stays on the board, left of the hidden part: it rides
  // above the finger and never rises over the headline, the price tag or a
  // level. The kit's chip stays inside the page's safe box, so the desk
  // narrows that box to the board.
  const KEYS=['--rp-safe-top','--rp-safe-right','--rp-safe-left']
  // Layout is read only when the board or the window changed, in steps of
  // four pixels so the sub-pixel jitter of the converging still never reads it.
  // The window size is kept from resize events: reading innerWidth in a frame
  // forces a layout of its own.
  let view=[innerWidth,innerHeight]
  const resized=()=>{view=[innerWidth,innerHeight]}
  addEventListener('resize',resized)
  function dock(g){
    const root=document.documentElement,key=Math.round(g.board[1]/4)+'/'+Math.round(g.now/4)+'/'+Math.round(g.left/4)+'/'+view
    if(key===band)return
    band=key
    const box=targets.host.getBoundingClientRect(),head=targets.result.getBoundingClientRect().bottom
    const top=Math.round(Math.max(head,box.top+g.board[1])),right=Math.round(box.left+g.now-4)
    root.style.setProperty(KEYS[0],top+'px')
    root.style.setProperty(KEYS[1],Math.round(view[0]-right)+'px')
    // Clear of the price ticks on the left margin too.
    root.style.setProperty(KEYS[2],Math.round(box.left+g.left-10)+'px')
  }
  function release(){band='';removeEventListener('resize',resized);for(const key of KEYS)document.documentElement.style.removeProperty(key)}
  function put(node,x,y,show=true){
    const text=show?'translate('+Math.round(x)+'px,'+Math.round(y)+'px)':'hidden'
    if(seen.get(node)===text)return
    seen.set(node,text)
    if(!show){node.style.visibility='hidden';return}
    node.style.visibility='visible'
    node.style.transform=text
  }
  const dims=node=>size.get(node)||[0,0]
  // g: {left,now,right,top,bottom,y(price),x(i),high(i),n,small,width,height,
  //   strip: {at(R): the strip's left end at a result, name:[x,y], end} or null}
  // m: the desk model; chosen: the inspected candle or -1; held: the dragged level.
  function place(g,m,chosen,held){
    if(!g||!m)return
    // The keyboard ring follows the board, not the whole stage.
    if(targets.ring&&g.board){
      const [x0,y0,x1,y1]=g.board.map(Math.round),size=(x1-x0)+'x'+(y1-y0)
      put(targets.ring,x0,y0)
      if(targets.ring.dataset.size!==size){
        targets.ring.dataset.size=size
        targets.ring.style.width=(x1-x0)+'px'
        targets.ring.style.height=(y1-y0)+'px'
      }
    }
    if(targets.host&&g.board)dock(g)
    const inside=y=>y>=g.top-1&&y<=g.bottom+1
    // A phone names every other groove once there are more than four.
    const every=g.small&&m.ticks.length>4?2:1
    targets.ticks.forEach((node,k)=>{
      const tick=m.ticks[k],[w,h]=dims(node)
      // In a turned view the board's left edge slants: each price stands at
      // its own groove's end, not on one screen column.
      const y=tick?(g.edge??g.y)(tick.v):0,x=tick&&g.edgeX?g.edgeX(tick.v):g.left
      put(node,x-8-w,y-h/2,Boolean(tick)&&inside(y)&&k%every===0)
    })
    // Times sit centred in the board's bottom margin, under their candles,
    // and keep clear of the now line so the scale ends on a word, not on it.
    let right=-1e9
    targets.times.forEach((node,k)=>{
      const mark=m.times[k],[w,h]=dims(node)
      const x=mark?Math.max(g.left+w/2,Math.min(g.now-w/2-12,g.x(mark.i))):0
      const ok=Boolean(mark)&&x-w/2>right+8
      if(ok)right=x+w/2
      put(node,x-w/2,(mark?g.under(mark.i):0)-h/2,ok)
    })
    // The strip under the chart: its scale in the left margin, under the
    // prices and right-aligned with them; its name right of now, where the
    // strip ends, since nothing is scored past the newest close.
    {
      const s=g.strip,names=m.depth?.ticks.filter(t=>t.r!==0)||[]
      ;(targets.rticks||[]).forEach((node,k)=>{
        const tick=names[k],[w,h]=dims(node),at=s&&tick?s.at(tick.r):[0,0]
        put(node,at[0]-8-w,at[1]-h/2,Boolean(s&&tick))
      })
      // s.name is where the strip ends at its middle, s.end the board's edge there.
      const node=targets.rtitle
      if(node){
        const [w,h]=dims(node)
        // A turned board narrows that end on screen: the name may then run
        // past the board's edge, never past the picture's.
        const x=s?s.name[0]+8:0
        put(node,x,s?s.name[1]-h/2:0,Boolean(s)&&(w<=s.end-x-4||x+w<=g.width-12))
      }
    }
    // The trade column over the hidden part.
    const plan=m.plan,entry=m.entry
    const desk=targets.host?.parentElement,live=Boolean(m.trial)&&Boolean(desk?.hasAttribute('data-scrub')||desk?.hasAttribute('data-hover'))
    const shown=Boolean(m.trial)&&(live||m.rest||!plan)
    const keyed=[
      // While a finger or pointer tries a plan on a candle, the rail names
      // that plan's levels and the next order's handles step out of the way.
      // A tried plan left selected keeps the handles, faded.
      [targets.target,live?NaN:plan?.target,true,'right'],
      [targets.stop,live?NaN:plan?.stop,true,'right'],
      [targets.tryTarget,shown?m.trial.target:NaN,true,'left'],
      [targets.tryStop,shown?m.trial.stop:NaN,true,'left'],
      // Beside a trade that just closed, the last price gives way to its levels.
      [targets.now,m.last.c,!m.rest,'left'],
      [targets.entry,entry,false,'left'],
      // The trade that closed this step, at its own levels, where its box ends.
      // A stop the exit gapped through stands at the exit, the price it names.
      [targets.wasTarget,m.rest&&!m.trial?(m.closed?.state==='target'?m.closed.out:m.closed?.target):NaN,true,'left'],
      [targets.wasStop,m.rest&&!m.trial?(m.closed?.state==='stop'?m.closed.out:m.closed?.stop):NaN,true,'left']
    ]
    // A tried or closed trade's levels lie on the board, not at the front of the
    // glass, so their tags take the height their rods have on screen.
    const behind=new Set([targets.tryTarget,targets.tryStop,targets.wasTarget,targets.wasStop])
    const items=keyed.map(([node,value,keep])=>{
      const [,h]=dims(node)
      const on=Boolean(node)&&Number.isFinite(value)&&!node.hidden
      const y=on?Math.max(g.top,Math.min(g.bottom,(behind.has(node)&&g.back||g.y)(value))):NaN
      return {y,h:on?h:0,keep:keep&&on}
    })
    const tops=stack(items,g.top+8,g.bottom-8,5,held?1e9:16)
    keyed.forEach(([node,,,side],k)=>{
      const [w]=dims(node),t=tops[k]
      if(t==null){put(node,0,0,false);return}
      // A handle ends where its rod ends, so no rod sticks out past it.
      const x=side==='left'?g.now+6:side==='right'?g.right+3-w:(g.now+g.right)/2-w/2
      put(node,Math.max(g.now+4,x),t)
      // A leader from the tag back to its level when stacking moved it.
      // A leader shorter than the tag's own rounding would read as a stray dot.
      const shift=Math.round(items[k].y-(t+items[k].h/2)),lead=Math.abs(shift)<items[k].h/2?0:shift,text=String(lead)
      if(node.dataset.lead!==text){
        node.dataset.lead=text
        node.style.setProperty('--lead-top',Math.min(0,lead)+'px')
        node.style.setProperty('--lead-h',Math.abs(lead)+'px')
      }
    })
    // The closed trade's result stands over its exit candle.
    {
      const node=targets.exit,c=m.closed,[w,h]=dims(node),on=Boolean(c?.fresh)&&!m.trial&&!node.hidden&&c.to<g.n&&chosen!==c.to
      const spot=on?clear(g,g.x(c.to),w,h,c.net<0?'below':'above'):null
      put(node,spot?spot[0]:0,spot?spot[1]:0,Boolean(spot))
    }
    // The word on the curtain, at its top where the eye starts, else under the trade.
    {
      const node=targets.hidden,[w,h]=dims(node)
      const used=tops.map((t,k)=>t==null?null:[t,t+items[k].h]).filter(Boolean).sort((a,b)=>a[0]-b[0])
      // The free bands of the column, top first: the word takes the top one
      // when it has room, else the widest, centred in it.
      const bands=[]
      let from=g.top
      for(const [a,b] of used){bands.push([from,a]);from=Math.max(from,b)}
      bands.push([from,g.bottom])
      const room=bands.filter(([a,b])=>b-a>=h+20)
      const band=room[0]?.[0]===g.top?room[0]:room.sort((p,q)=>(q[1]-q[0])-(p[1]-p[0]))[0]
      const y=band?(band[0]===g.top?g.top+10:(band[0]+band[1]-h)/2):0
      put(node,(g.now+g.right)/2-w/2,y,Boolean(band)&&g.right-g.now>=w+8)
    }
  }
  // The left margin holds the price ticks: as wide as the widest one measured.
  function gutter(small){
    let w=0
    for(const node of [...targets.ticks,...targets.rticks||[]])w=Math.max(w,size.get(node)?.[0]||0)
    return w?Math.max(40,Math.ceil(w)+22):small?70:80
  }
  // The hidden part is at least as wide as its widest tag, so no tag hangs
  // over the board's edge.
  function rail(small){
    let w=0
    for(const node of [targets.target,targets.stop,targets.now,targets.entry,targets.wasTarget,targets.wasStop])if(node)w=Math.max(w,size.get(node)?.[0]||0)
    return w?Math.ceil(w)+18:small?108:210
  }
  return {measure,place,release,gutter,rail,forget(){seen.clear();band=''}}
}
