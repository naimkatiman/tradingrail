import { scrubber } from './scrub.js'
import { levels } from '../lib/levels.js'
import { crossings, exitAt, placeOf, leanFor, dateTicks, depthTicks, rowButtons } from './signals-shape.js'

// What both the model and the flat chart hand to the kit's scrubber: p runs
// from the first scored exit (0) to the last (1), one stop per exit. A press
// silences the live text so only the settled reading is spoken.
export function scrubbing(handlers,count,hover,anchor){
  const pick=p=>{const i=exitAt(p,count());if(i&&i!==handlers.current())handlers.select(i)}
  return {
    label:'Scored exits, oldest to latest',steps:count,position:()=>placeOf(handlers.current(),count()),
    start(p){handlers.quiet(true);pick(p)},move:pick,end(p){pick(p);handlers.quiet(false)},tap(p){handlers.quiet(true);pick(p);handlers.quiet(false)},
    hover:(p,event)=>hover(p,event),read:handlers.read,anchor
  }
}

// Same proportions as the porcelain stand, so Lite reads like the model.
const SHARE={rise:6.4,gap:.5,lane:2.1,below:.36},TALL={rise:9.6,gap:.62,lane:3.6,below:.42}
const f=v=>v.toFixed(1)
const signed=v=>(v>0?'+':v<0?'−':'')+Math.abs(+v.toPrecision(6))+'R'
const plain=v=>(v<0?'−':'')+Math.abs(+v.toPrecision(6))+'R'

// Flat drawing of the same picture for Lite, for browsers without WebGL and
// after a lost context: the ridge after costs, the amber cost band, the trade
// lane with its own zero, the selected exit and its path, numbered levels.
export function signalChart(host,targets,handlers){
  const svg=host.querySelector('svg')
  let data=null,selected=0,area=null,room=null,lit=null
  const put=(node,x,y,show=true)=>{
    if(!node)return
    node.style.visibility=show?'':'hidden'
    if(show)node.style.transform='translate('+Math.round(x)+'px,'+Math.round(y)+'px)'
  }
  const rect=(kind,x,y,w,h,r=0)=>!(w>0&&h>0)?'':'<rect class="'+kind+'" x="'+f(x)+'" y="'+f(y)+'" width="'+f(w)+'" height="'+f(h)+'" rx="'+f(Math.max(0,Math.min(r,w/2,h/2)))+'"/>'
  const text=(kind,x,y,body,anchor='end')=>'<text class="'+kind+'" x="'+f(x)+'" y="'+f(y)+'" text-anchor="'+anchor+'">'+body+'</text>'
  // measure: read the page's room again (resize, new data); a selection reuses it.
  function layout(measure=true){
    if(!data)return
    if(measure||!room){
      const w=host.clientWidth,h=host.clientHeight
      if(w<2||h<2){room=null;return}
      // No handle rides the flat drawing, so its right side only needs the lane's levels.
      const inset=handlers.inset({width:w,height:h},w<700,false)
      // A phone keeps 34 px: the last exit's tag leans left on a stem 24 px from its right end and stays off the screen edge.
      // With the sampled spreads drawn it keeps room for their names ("20 bps") at the lines' right end.
      room={w,h,inset:{...inset,right:w<700?Math.max(inset.right,data.depth?56:34):Math.min(inset.right,64)}}
      // The flat drawing centres its group row itself.
      host.parentElement.style.setProperty('--kinds-shift','0px')
    }
    const {w,h,inset}=room,compact=w<700,k=compact?TALL:SHARE,small=handlers.small(compact),row=handlers.row?.(compact)??small
    // Where the group row stands under the lane, the dates take a line above it.
    const left=inset.left+(compact?40:48),right=w-inset.right-(row?0:214),top=inset.top,bottom=h-inset.bottom-22-(row?16:0)
    if(right-left<20||bottom-top<40){svg.innerHTML='';return}
    const unit=(bottom-top)/(k.rise+k.gap+k.lane),n=data.n
    const ridgeLow=top+k.rise*unit,laneTop=ridgeLow+k.gap*unit,laneLow=laneTop+k.lane*unit
    const span=(data.top-data.bottom)||1,s=(ridgeLow-top)/span,zero=ridgeLow+data.bottom*s
    // One row per way a trade closed, all on one R scale (signals-shape.js laneRows).
    const sl=(laneLow-laneTop)/data.rows.span
    const rows=data.rows.rows.map(r=>({key:r.key,top:laneTop+r.top*sl,zero:laneTop+r.zero*sl,bottom:laneTop+r.bottom*sl})),index={}
    rows.forEach((r,j)=>{index[r.key]=j})
    const rowOf=i=>rows[index[data.kind[i]]]||rows[0]
    const x=i=>left+(n?i/n:0)*(right-left),y=v=>zero-v*s,ly=(v,i)=>rowOf(i).zero-v*sl
    area={left,right,top,bottom,zero,laneZero:laneTop+(laneLow-laneTop)/2,x,y,n}
    let body=rect('sp-wall',left-6,top-4,right-left+12,ridgeLow-top+4,10)
    // Every level has its line; with the depth drawn only zero and the ends are
    // named (a phone names zero and the top), as on the 3D stand.
    const named=v=>!data.depth||v===0||v===data.top||!compact&&v===data.bottom
    for(const v of levels(data.bottom,data.top,data.depth?7:5))body+='<path class="sp-level'+(v===0?' zero':'')+'" d="M'+f(left-6)+' '+f(y(v))+'H'+f(right+6)+'"/>'+(named(v)?text('sp-axis',left-12,y(v)+4,plain(v)):'')
    // Ridge: after costs, split at zero, then the two cost strata and the lip.
    if(n){
      let up='',down=''
      for(const [xa,ya,xb,yb] of crossings(Array.from(data.net,v=>v*s),i=>x(i))){
        const piece='M'+f(xa)+' '+f(zero)+'L'+f(xa)+' '+f(zero-ya)+'L'+f(xb)+' '+f(zero-yb)+'L'+f(xb)+' '+f(zero)+'Z'
        if(ya+yb>=0)up+=piece;else down+=piece
      }
      body+='<path class="sp-net'+(data.draw?' fall':'')+'" d="'+up+'"/><path class="sp-net loss" d="'+down+'"/>'
      // The depth, flat: every sampled spread's running result after costs as
      // one thin line, point for point as signals-even.js replayed it, green
      // when it ends above zero and red below. A sampled spread equal to the
      // chosen one is the filled ridge itself. The right end names the
      // dearest, the break-even band (on zero) and the cheapest.
      const depth=data.depth
      if(depth){
        for(const row of depth.rows){
          if(row.cost===data.chosen)continue
          let d=''
          for(let k=0;k<row.x.length;k++)d+=(k?'L':'M')+f(left+row.x[k]*(right-left))+' '+f(y(row.y[k]))
          body+='<path class="sp-depth '+row.tone+'" d="'+d+'"/>'
        }
        const end=v=>{const row=depth.rows.find(r=>r.cost===v);return row?y(row.final):zero}
        for(const tick of depthTicks(depth.columns.at(-1),depth.band,compact))
          body+=text('sp-depth-axis',right+8,(Number.isInteger(tick.v)?end(tick.v):zero)+4,tick.text,'start')
      }
      if(!data.draw){
        const strip=(lo,hi)=>{
          let d='M'+f(x(0))+' '+f(y(lo[0]))
          for(let i=1;i<=n;i++)d+='L'+f(x(i))+' '+f(y(lo[i]))
          for(let i=n;i>=0;i--)d+='L'+f(x(i))+' '+f(y(hi[i]))
          return d+'Z'
        }
        let lip='M'+f(x(0))+' '+f(y(data.gross[0])),seam='M'+f(x(0))+' '+f(y(data.net[0]))
        for(let i=1;i<=n;i++){lip+='L'+f(x(i))+' '+f(y(data.gross[i]));seam+='L'+f(x(i))+' '+f(y(data.net[i]))}
        body+='<path class="sp-band fee" d="'+strip(data.net,data.fees)+'"/><path class="sp-band" d="'+strip(data.fees,data.gross)+'"/><path class="sp-seam" d="'+seam+'"/><path class="sp-lip" d="'+lip+'"/>'
      }
    }
    // Lane: one row per way a trade closed, each mark on its row's zero, losses
    // hanging under it. Every mark has the same width, as on the model: its row
    // says how the trade closed.
    for(const r of rows)body+=rect('sp-lane',left-6,r.top-4,right-left+12,r.bottom-r.top+8,6)
    const pitch=n?(right-left)/n:0,full=Math.max(.8,Math.min(pitch*.32,4))
    for(let i=0;i<n;i++){
      if(i===selected-1&&!handlers.veiled?.())continue
      const v=data.trade[i],r=rowOf(i),a=ly(v,i)
      body+=rect('sp-mark '+(v>=0?'gain':'loss')+(lit&&data.kind[i]!==lit?' dim':''),x(i+1)-full,Math.min(a,r.zero),full*2,Math.max(1,Math.abs(a-r.zero)),Math.min(full,1.5))
    }
    for(const r of rows)body+='<path class="sp-zero" d="M'+f(left-6)+' '+f(r.zero)+'H'+f(right+6)+'"/>'
    // When the run began and ended, under the lane, on every screen.
    const ticks=dateTicks(data.t,n,2),placed=[]
    for(const tick of ticks){
      const cx=x(tick.i),half=tick.text.length*3.4+4
      if(cx-half<2||cx+half>w-2||placed.some(([a,b])=>cx+half>a-6&&cx-half<b+6))continue
      placed.push([cx-half,cx+half])
      body+=text('sp-axis',cx,laneLow+18,tick.text,'middle')
    }
    // The selected exit: a hairline with a dot on each edge, its mark, its cost and its plan.
    if(selected&&n&&!handlers.veiled?.()){
      const cx=x(selected),i=selected-1,v=data.trade[i],g=data.tradeGross[i],r=rowOf(i),hx=Math.max(pitch*.42,3.5)
      const net=data.net[selected],gross=data.gross[selected],high=y(Math.max(0,gross,net))
      body+='<path class="sp-hair" d="M'+f(cx)+' '+f(high-14)+'V'+f(Math.max(y(Math.min(0,net)),zero))+'M'+f(cx)+' '+f(laneTop-4)+'V'+f(laneLow+4)+'"/>'
      body+='<circle class="sp-dot '+(net>=0?'gain':'loss')+'" cx="'+f(cx)+'" cy="'+f(y(net))+'" r="4.5"/>'
      if(!data.draw&&gross-net>1e-4)body+='<circle class="sp-dot gross" cx="'+f(cx)+'" cy="'+f(y(gross))+'" r="4.5"/>'
      const stop=data.stop[i],target=data.target[i]
      const clip=p=>Math.max(laneTop-3,Math.min(laneLow+3,p))
      if(Number.isFinite(stop)&&Number.isFinite(target)){
        const a=clip(ly(Math.max(stop,target),i)),b=clip(ly(Math.min(stop,target),i))
        // The plan stands right of the bar, or left of it at the lane's right end.
        const at=cx+hx+10>right+4?cx-hx-10:cx+hx+2
        body+=rect('sp-rod',at+3,a,2,b-a,1)+rect('sp-notch stop',at,clip(ly(stop,i))-1.5,8,3,1.5)+
          rect('sp-notch target',at,clip(ly(target,i))-1.5,8,3,1.5)+rect('sp-notch entry',at+1,r.zero-1.25,6,2.5,1.25)
      }
      const a=ly(v,i)
      body+=rect('sp-mark now '+(v>=0?'gain':'loss'),cx-hx,Math.min(a,r.zero),hx*2,Math.max(1.5,Math.abs(a-r.zero)),2)
      if(Math.abs(g-v)>1e-4)body+=rect('sp-cap',cx-hx,Math.min(ly(g,i),a),hx*2,Math.abs(ly(g,i)-a),1)
    }
    svg.innerHTML=body
    // Readouts: the flag over the ridge, the exit groups on their rows (or under the lane on a phone).
    const at=i=>Math.max(left,Math.min(right,x(i)))
    const foot=[at(selected),selected?y(Math.max(0,data.gross[selected],data.net[selected]))-14:0]
    const flagged=Boolean(selected&&n&&!handlers.veiled?.())
    if(flagged){
      const place=leanFor(n>1?(selected-1)/(n-1):.5,foot,null,small,w,(a,b)=>handlers.roof(small,a,b),left-4)
      handlers.lean(place)
      foot[1]=Math.max(place.top,foot[1])
    }
    put(targets.tag,foot[0],foot[1],flagged)
    // A depth name the flag covers or touches gives way to it.
    const names=data.depth?svg.querySelectorAll?.('.sp-depth-axis'):null
    if(names?.length){
      const t=flagged?targets.tag.getBoundingClientRect():null
      for(const name of names){
        const r=t&&t.width?name.getBoundingClientRect():null
        name.style.visibility=r&&r.left<t.right+4&&t.left<r.right+4&&r.top<t.bottom+4&&t.top<r.bottom+4?'hidden':''
      }
    }
    // Rows shorter than a button fan the buttons apart, as on the model.
    const stand=row?null:rowButtons(rows,46)
    // The row is centred, kept inside the screen and, on a landscape phone, between the bar and Explore.
    const half=handlers.half()+8,mid=Math.max(half+handlers.lead(),Math.min(w-half-handlers.aside(),w/2))
    targets.rows?.forEach((node,j)=>{const r=rows[j];put(node,left-24,r?(r.top+r.bottom)/2:0,n>0&&!!r)})
    targets.kinds.forEach((node,j)=>{
      const r=rows[j]
      // The row stands under the dates.
      if(row)put(node,mid,laneLow+(placed.length?44:28),n>0&&!!r)
      else put(node,right+12,r?stand[j]:0,n>0&&!!r)
    })
  }
  const scrub=scrubber(host,{...scrubbing(handlers,()=>data?.n||0,(p,event)=>handlers.hover(p,event),()=>area&&selected?[area.x(selected),area.y(Math.max(0,data.gross[selected],data.net[selected]))-8]:null),
    relay:targets.relay,span:()=>area&&area.n?[area.x(1),area.laneZero,area.x(area.n),area.laneZero]:[0,0,host.clientWidth,0]})
  const watch=new ResizeObserver(()=>layout())
  watch.observe(host)
  handlers.flat?.(true)
  return {
    set(next){const fresh=!data||next.n!==data.n||next.draw!==data.draw;data=next;if(selected>next.n)selected=next.n;layout(fresh)},
    point(i){if(i!==selected){selected=i;layout(false)}scrub.sync()},
    synced(){scrub.sync()},
    reveal(){layout(false)},
    focus(key){if(key!==lit){lit=key;layout(false)}},
    relabel(){layout()},
    destroy(){
      watch.disconnect()
      scrub.destroy()
      svg.innerHTML=''
      handlers.flat?.(false)
    }
  }
}
