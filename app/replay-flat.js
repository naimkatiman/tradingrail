import { scrubber } from './scrub.js'
import { phone } from './clay-world.js'
import { tagLayer } from './replay-tags.js'
import { stripAt, stripBars } from './replay-model.js'

// Space the headline and the control bar claim, measured from the page, so
// the board and the flat chart always clear them. Read on resize only.
export function frameOf(host,targets,size,compact,exploring=false){
  const base=host.getBoundingClientRect(),result=targets.result.getBoundingClientRect(),bar=targets.bar.getBoundingClientRect()
  // On a phone the progress strip sits on the bar: the board ends above it.
  const strip=targets.corner?.getBoundingClientRect(),low=strip&&strip.height&&strip.top>base.top+size.height/2?Math.min(bar.top,strip.top):bar.top
  // Where the corner buttons sit at the top (landscape phone), the board starts under them.
  const high=strip&&strip.height&&strip.bottom<base.top+size.height/2?strip.bottom-base.top+10:0
  const top=Math.max(compact?96:120,result.bottom-base.top+(compact?8:18),high)
  const bottom=exploring?112:Math.max(40,base.top+size.height-low+(compact?8:22))
  const side=compact?6:Math.max(28,size.width*.035)
  return {top,bottom,left:side,right:side}
}

// The strip's height in pixels on a board of the given free height: about
// an eighth of it, so a short screen keeps most of its height for the
// candles, within 34 and 52 px on a phone and 64 px elsewhere.
export const stripHeight=(small,room)=>Math.round(Math.min(small?52:64,Math.max(34,room*.12)))

// What both the board and the flat chart hand to the kit's scrubber: p runs
// from the oldest candle on the desk (0) to the newest (1), one stop per
// candle. The axis ends at "now": a scrub inspects history, it never reveals.
export function scrubbing(handlers,count,hover){
  const last=()=>Math.max(1,count()-1)
  const pick=p=>{const i=Math.round(p*last());if(i!==handlers.current())handlers.select(i)}
  return {
    label:'Revealed candles. Drag sideways or use the arrow keys to inspect one.',
    steps:count,position:()=>Math.max(0,handlers.current())/last(),
    start(p){handlers.quiet(true);pick(p)},move:pick,end(p){pick(p);handlers.quiet(false)},tap:pick,
    hover:(p,event)=>hover(p===null?null:Math.round(p*last()),event),
    read:handlers.read
  }
}

// Flat desk for Lite, for browsers without WebGL, after a lost context and
// for print. Same board, same hidden part, same trade, same labels, same
// gestures.
export function flatDesk(host,targets,handlers,live=true){
  const svg=host.querySelector('svg'),labels=tagLayer(targets)
  let model=null,area=null,hovered=-1,picked=-1,held=false,tried=null,aside=false
  const chosen=()=>hovered>=0?hovered:picked
  const n0=v=>Math.max(0,v)
  function draw(){
    const w=host.clientWidth,h=host.clientHeight
    if(w<2||h<2||!model)return
    const small=phone({width:w}),inset=frameOf(host,targets,{width:w,height:h},small||h<=610&&w>h)
    const {points,min,max,plan}=model,n=points.length
    const x0=inset.left,x1=w-inset.right,y0=inset.top,y1=h-inset.bottom
    // Under the times, the strip: one bar per revealed close, under its candle.
    const rows=model.floor?.some(row=>Number.isFinite(row?.net))?model.floor:null,S=rows?stripHeight(small,y1-y0):0
    const left=x0+labels.gutter(small),right=n0(x1-10),top=y0+10,bottom=Math.max(top+40,y1-34-(S&&S+14))
    const future=Math.max((right-left)*(small?.24:.13),labels.rail(small)),now=right-future
    const start=left+8,end=now-8,pitch=n0(end-start)/Math.max(n,6),half=Math.max(1.25,Math.min(16,pitch*.34)),wick=Math.max(.75,pitch*.05)
    const pad=10,X=i=>end-(n-i-.5)*pitch,Y=v=>bottom-pad-(v-min)/(max-min||1)*n0(bottom-top-pad*2)
    const shelf=v=>Math.max(top+3,Math.min(bottom-3,Y(v)))
    const fy=bottom+34
    area={left,right,now,top,bottom,start,end,pitch,n,low:S?fy+S:bottom}
    const rect=(cls,x,y,width,height,r=0,extra='')=>'<rect class="'+cls+'" x="'+x.toFixed(1)+'" y="'+y.toFixed(1)+'" width="'+n0(width).toFixed(1)+'" height="'+n0(height).toFixed(1)+'" rx="'+n0(Math.min(r,width/2,height/2)).toFixed(1)+'"'+extra+'/>'
    const line=(cls,a,b,y)=>b>a?'<path class="'+cls+'" d="M'+a.toFixed(1)+' '+y.toFixed(1)+'H'+b.toFixed(1)+'"/>':''
    const band=(cls,a,b,p,q)=>Number.isFinite(p)&&Number.isFinite(q)&&b>a?rect(cls,a,Math.min(shelf(p),shelf(q)),b-a,Math.abs(shelf(p)-shelf(q)),2):''
    let body=rect('rp-board',x0,y0,x1-x0,y1-y0,16)+rect('rp-well',left,top,right-left,bottom-top,6)
    for(const tick of model.ticks){const y=Y(tick.v);if(y>top+2&&y<bottom-2)body+=line('rp-groove',left+4,right-4,y)}
    const c=chosen()
    // The inspected candle's hairline runs down through its bar on the strip.
    if(points[c])body+='<path class="rp-column" d="M'+X(c).toFixed(1)+' '+(top+3).toFixed(1)+'V'+(S?bottom+34+S:bottom-3).toFixed(1)+'"/>'
    const closed=model.closed&&points[model.closed.from]&&points[model.closed.to]?model.closed:null
    // The plan tried on the inspected candle, else a trade closed this step.
    const t=tried&&points[tried.from]&&points[tried.to]?tried:null
    if(t){
      const a=points[t.fill]?X(t.fill)-pitch/2:X(t.from)+pitch/2,b=Math.max(a+pitch/2,X(t.to)+pitch/2),base=t.entry??t.plan
      body+=band('rp-zone was gain',a,b,base,t.target)+band('rp-zone was loss',a,b,base,t.stop)+(t.target>=min&&t.target<=max?line('rp-rail target thin',a,Math.max(b,now),shelf(t.target)):'')+(t.stop>=min&&t.stop<=max?line('rp-rail stop thin',a,Math.max(b,now),shelf(t.stop)):'')
    }else if(closed?.fresh){
      const a=X(closed.from)-pitch/2,b=X(closed.to)+pitch/2
      body+=band('rp-zone gain',a,b,closed.entry,closed.target)+band('rp-zone loss',a,b,closed.entry,closed.stop)
      // The trade that just closed is the one on the desk: its levels run on to now.
      const reach=model.rest?Math.max(b,now):b
      for(const [kind,v] of [['target',closed.target],['stop',closed.stop]])if(v>=min&&v<=max)body+=line('rp-rail thin '+kind,a,reach,shelf(v))
    }
    // Once its box is gone, a past trade keeps a fine cord from its fill to its exit, behind the candles.
    if(closed&&!closed.fresh&&!closed.cut&&!t)body+='<path class="rp-path'+(closed.net<0?' loss':'')+'" d="M'+(X(closed.from)-half).toFixed(1)+' '+shelf(closed.entry).toFixed(1)+'L'+(X(closed.to)+half).toFixed(1)+' '+shelf(closed.exit).toFixed(1)+'"/>'
    points.forEach((p,i)=>{
      const up=p.c>=p.o,kind=(up?'up':'down')+(i===c?' on':''),high=Y(Math.max(p.o,p.c)),tall=Math.max(2.5,Math.abs(Y(p.o)-Y(p.c)))
      body+=rect('rp-wick '+kind,X(i)-wick,Y(p.h),wick*2,Math.max(2,Y(p.l)-Y(p.h)),wick)+rect('rp-body '+kind,X(i)-half,high-(tall>Math.abs(Y(p.o)-Y(p.c))?(tall-Math.abs(Y(p.o)-Y(p.c)))/2:0),half*2,tall,Math.min(3,half*.4))
    })
    // The hidden part and its hard edge at now.
    // Reeded glass, one flute per candle slot, as on the board.
    body+='<defs><linearGradient id="rp-flute" x1="0" x2="1"><stop offset="0" stop-color="#dde2eb"/><stop offset=".45" stop-color="#f4f6fa"/><stop offset="1" stop-color="#e1e6ee"/></linearGradient><pattern id="rp-flutes" patternUnits="userSpaceOnUse" x="'+now.toFixed(1)+'" y="0" width="'+Math.max(4,pitch).toFixed(2)+'" height="8"><rect width="'+Math.max(4,pitch).toFixed(2)+'" height="8" fill="url(#rp-flute)"/></pattern></defs>'
    body+=rect('rp-veil',now,top,right-now,bottom-top,0)+rect('rp-reed',now,top,right-now,bottom-top,0)
    const fill=model.filled>=0&&points[model.filled]?model.filled:-1,base=model.entry??model.last.c,since=model.since>=0&&points[model.since]?model.since:-1,from=since>=0?X(since)-pitch/2:now
    if(plan&&!model.rest&&!(aside&&!plan.locked)){
      // A plan not yet traded is a draft: faint zones and dashed rails.
      const draft=plan.locked?'':' draft'
      body+=band('rp-zone gain'+draft,from,right,base,plan.target)+band('rp-zone loss'+draft,from,right,base,plan.stop)
      body+=line('rp-rail target'+draft+(held==='target'?' on':''),from,right,shelf(plan.target))+line('rp-rail stop'+draft+(held==='stop'?' on':''),from,right,shelf(plan.stop))
    }
    if(since>=0)body+=line('rp-cord',fill>=0?X(fill):from,right,shelf(model.entry))
    // Fills and exits are short ticks beside their candle, as an OHLC bar
    // marks its open (left) and close (right): they never sit on a body.
    const len=Math.max(4,pitch*.26)
    const mark=(cls,i,side,v)=>rect('rp-stud'+cls,side<0?X(i)-half-1.5-len:X(i)+half+1.5,shelf(v)-1.75,len,3.5,1.75)
    if(fill>=0)body+=mark('',fill,-1,model.entry)
    if(closed&&!t&&!closed.cut)body+=mark('',closed.from,-1,closed.entry)
    if(closed&&!t)body+=mark(closed.net<0?' loss':' gain',closed.to,1,closed.exit)
    if(t&&t.entry!=null&&points[t.fill])body+=mark('',t.fill,-1,t.entry)
    if(t&&t.entry!=null&&!t.open)body+=mark(t.net<0?' loss':' gain',t.to,1,t.exit)
    body+=(model.rest?'':line('rp-now',X(n-1)+half,now,Y(model.last.c)))+'<path class="rp-edge" d="M'+now.toFixed(1)+' '+(top-2).toFixed(1)+'V'+(bottom+2).toFixed(1)+'"/>'
    // The strip ends at now: past it nothing is scored.
    const ry=v=>fy+stripAt(model.depth,v,S)
    if(S){
      body+=rect('rp-well rp-strip',left,fy-5,now-left,S+10,5)
      for(const t of model.depth.ticks)body+=line(t.r<0?'rp-rail thin stop':t.r>0?'rp-rail thin target':'rp-groove zero',left+4,now-4,ry(t.r))
      for(const b of stripBars(rows,model.depth,fy,S))body+=rect('rp-fin '+b.tone+(b.i===c?' on':''),X(b.i)-half,Math.min(b.a,b.b),half*2,Math.max(1.5,Math.abs(b.b-b.a)),Math.min(2,half*.4))
    }
    svg.innerHTML=body
    labels.place({left,now,right,top,bottom,board:[x0,y0,x1,y1],under:()=>bottom+17,strip:S?{at:v=>[left,ry(v)],name:[now,fy+S/2],end:x1}:null,n,small,width:w,height:h,y:shelf,x:X,high:i=>Y(points[i].h),low:i=>Y(points[i].l)},model,c,held)
  }
  const inside=event=>{
    if(!area)return false
    const box=host.getBoundingClientRect(),x=event.clientX-box.left,y=event.clientY-box.top
    return x>=area.left&&x<=area.now&&y>=area.top-6&&y<=area.low+6
  }
  function hover(i){
    const next=i??-1
    host.style.cursor=next<0?'':'ew-resize'
    if(next===hovered)return
    hovered=next
    draw()
    handlers.hover(next)
  }
  const count=()=>model?model.points.length:1
  const scrub=live?scrubber(host,{...scrubbing(handlers,count,(i,event)=>hover(i!==null&&inside(event)?i:null)),claim:inside,span:()=>{
    if(!area)return [0,0,host.clientWidth,0]
    const a=area.end-(area.n-.5)*area.pitch,b=area.end-.5*area.pitch
    return [a,area.bottom,b,area.bottom]
  }}):null
  const watch=new ResizeObserver(draw)
  watch.observe(host)
  return {
    set(next){model=next;model.trial=tried;if(!next.live)hovered=-1;labels.measure();draw()},
    pick(i){picked=i;hovered=-1;draw();scrub?.sync()},
    hold(on){held=on;draw()},
    trial(next,live=false){tried=next;aside=Boolean(next)&&live;if(model){model.trial=next;draw()}},
    measure(){labels.measure();draw()},
    span:()=>area&&model?Math.max(0,area.bottom-area.top-20)/(model.max-model.min||1):1,
    destroy(){
      watch.disconnect()
      labels.release()
      scrub?.destroy()
      host.style.cursor=''
      svg.innerHTML=''
    }
  }
}
