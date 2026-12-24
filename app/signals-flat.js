import { scrubber } from './scrub.js'
import { niceScale } from './scale.js'
import { crossings, exitAt, placeOf, dateTicks } from './signals-shape.js'
import { multiple, day, time } from './ui.js'
import { rail, railTall, post } from './rail.js'

const f=v=>v.toFixed(1)
const plain=v=>(v<0?'−':'')+Math.abs(+v.toPrecision(6))+'R'
const rect=(kind,x,y,w,h)=>!(w>0&&h>0)?'':'<rect class="'+kind+'" x="'+f(x)+'" y="'+f(y)+'" width="'+f(w)+'" height="'+f(h)+'"/>'
const text=(kind,x,y,body,anchor='end')=>'<text class="'+kind+'" x="'+f(x)+'" y="'+f(y)+'" text-anchor="'+anchor+'">'+body+'</text>'
const short={target:'Target',stop:'Stopped',time:'Time'}

// SignalProof's chart: three panes on one time axis. On top the result after
// costs. Under it what the costs had taken by each exit, on the same R scale,
// so a centimetre of cost equals a centimetre of result. At the foot one row
// per way a trade closed, each trade a bar from its own zero line. The
// drawdown chart keeps the first and the last pane.
export function signalChart(host,targets,handlers){
  const svg=host.querySelector('svg')
  let data=null,selected=0,area=null,lit=null
  function layout(){
    if(!data)return
    const w=host.clientWidth,h=host.clientHeight
    if(w<2||h<2)return
    const small=w<620,left=small?66:68,right=w-(small?12:158),n=data.n
    const top=12,floorY=h-railTall(small),foot=floorY-6,rows=data.rows.rows
    const tall=rows.length?Math.min((foot-top)*.34,rows.length*(small?24:34)):0
    const laneTop=foot-tall,floor=laneTop-(rows.length?22:0)
    if(right-left<20||floor-top<40){svg.innerHTML='';return}
    let lo=0,hi=0
    for(const v of data.net){lo=Math.min(lo,v);hi=Math.max(hi,v)}
    const taken=data.draw||!n?0:Math.max(0,...data.gross.map((g,i)=>g-data.net[i]))
    const scale=niceScale(lo,hi,h<330?3:5),between=taken?24:0
    // One scale for both panes: pixels per R.
    const s=(floor-top-between)/((scale.max-scale.min)+taken)
    const y=v=>top+(scale.max-v)*s,zero=y(0),low=y(scale.min),costTop=low+between
    const x=i=>left+(n?i/n:0)*(right-left)
    let body=''
    for(const v of scale.ticks)body+='<path class="'+(v===0?'zero':'grid')+'" d="M'+left+' '+f(y(v))+'H'+f(right)+'"/>'+text('sp-axis',left-9,y(v)+4,plain(v))
    if(n){
      let up='',down='',line='M'+f(x(0))+' '+f(y(data.net[0]))
      for(const [xa,ya,xb,yb] of crossings(Array.from(data.net,v=>v*s),i=>x(i))){
        const piece='M'+f(xa)+' '+f(zero)+'L'+f(xa)+' '+f(zero-ya)+'L'+f(xb)+' '+f(zero-yb)+'L'+f(xb)+' '+f(zero)+'Z'
        if(ya+yb>=0)up+=piece;else down+=piece
      }
      for(let i=1;i<=n;i++)line+='L'+f(x(i))+' '+f(y(data.net[i]))
      body+='<path class="sp-net" d="'+up+'"/><path class="sp-net loss" d="'+down+'"/><path class="sp-curve'+(data.draw?' fall':'')+'" d="'+line+'"/>'
      if(taken){
        // What the costs had taken: the spread from the pane's zero down, then fee and slippage under it.
        const strip=(a,b)=>{
          let d='M'+f(x(0))+' '+f(costTop)
          for(let i=1;i<=n;i++)d+='L'+f(x(i))+' '+f(costTop+a(i)*s)
          for(let i=n;i>=0;i--)d+='L'+f(x(i))+' '+f(costTop+b(i)*s)
          return d+'Z'
        }
        const spread=i=>data.gross[i]-data.fees[i],all=i=>data.gross[i]-data.net[i]
        body+='<path class="sp-band" d="'+strip(()=>0,spread)+'"/><path class="sp-band fee" d="'+strip(spread,all)+'"/><path class="zero" d="M'+left+' '+f(costTop)+'H'+f(right)+'"/>'+
          text('sp-axis',left-9,costTop+4,'0R')+text('sp-pane',left,costTop-7,'Costs paid, same scale','start')
        if(!small)body+=text('sp-end cost',right+10,costTop+all(n)*s+4,multiple(-all(n)),'start')
      }
      if(data.draw){
        // The deepest fall is this chart's figure, so it is named where it happened.
        let k=0
        for(let i=1;i<=n;i++)if(data.net[i]<data.net[k])k=i
        const flip=x(k)>left+(right-left)*.7
        if(k&&k!==selected)body+=text('sp-value fall',x(k)+(flip?-10:10),Math.min(low-4,y(data.net[k])+2),'Deepest '+multiple(data.net[k]),flip?'end':'start')
      }else if(!small){if(selected&&selected<n)body+=text('sp-end',right+10,Math.min(low,y(data.net[n]))+5,multiple(data.net[n]),'start')}
    }
    // One row per way a trade closed, all on one R scale.
    const sl=tall/data.rows.span,index={}
    const lanes=rows.map((r,j)=>{index[r.key]=j;return {key:r.key,top:laneTop+r.top*sl,zero:laneTop+r.zero*sl,bottom:laneTop+r.bottom*sl}})
    if(n)body+=text('sp-pane',left,laneTop-7,'Each trade, by how it closed','start')
    const pitch=n?(right-left)/n:0,full=Math.max(.6,Math.min(pitch*.34,4))
    for(let i=0;i<n;i++){
      const v=data.trade[i],r=lanes[index[data.kind[i]]]||lanes[0],tip=r.zero-v*sl,now=i===selected-1
      body+=rect('sp-mark '+(v>=0?'gain':'loss')+(lit&&data.kind[i]!==lit&&!now?' dim':''),x(i+1)-full,Math.min(tip,r.zero),full*2,Math.max(1,Math.abs(tip-r.zero)))
    }
    for(const r of lanes)body+='<path class="sp-zero" d="M'+left+' '+f(r.zero)+'H'+f(right)+'"/>'+text('sp-axis lane',left-9,(r.top+r.bottom)/2+4,short[r.key]||'Other')
    if(selected&&n){
      const cx=x(selected),net=data.net[selected],k=selected-1,r=lanes[index[data.kind[k]]]||lanes[0]
      body+=post(cx,top,floorY)+'<circle class="sp-dot" cx="'+f(cx)+'" cy="'+f(y(net))+'" r="4.5"/>'
      // At the last exit the headline has this figure already.
      if(selected<n){
        const flip=cx>left+(right-left)*.7
        body+=text('sp-value',cx+(flip?-10:10),Math.max(top+12,y(net)-10),multiple(net),flip?'end':'start')
      }
      // The trade's own plan: how far its stop and its target sat, in R.
      const stop=data.stop[k],target=data.target[k],clip=v=>Math.max(r.top-2,Math.min(r.bottom+2,r.zero-v*sl))
      if(Number.isFinite(stop)&&Number.isFinite(target))for(const [v,kind] of [[stop,'stop'],[target,'target']])
        body+='<path class="sp-notch '+kind+'" d="M'+f(cx-6)+' '+f(clip(v))+'h12"/>'
    }
    body+=rail({w,y:floorY,small,ticks:n?dateTicks(data.t,n,small?3:7).map(tick=>({x:x(tick.i),text:tick.text,gap:12})):[],
      cut:selected&&n?{x:x(selected),text:day(data.t[selected])+' '+time(data.t[selected])}:null,unit:'UTC',left})
    svg.innerHTML=body
    area={x,n,y:laneTop-20}
    host.parentElement.style.setProperty('--lane-top',f(laneTop)+'px')
    host.parentElement.style.setProperty('--lane-tall',f(tall)+'px')
  }
  const pick=p=>{const i=exitAt(p,data?.n||0);if(i&&i!==handlers.current())handlers.select(i)}
  const scrub=scrubber(host,{
    label:'Scored exits, oldest to latest',steps:()=>data?.n||0,position:()=>placeOf(handlers.current(),data?.n||0),
    start(p){handlers.quiet(true);pick(p)},move:pick,end(p){pick(p);handlers.quiet(false)},tap:pick,
    hover:p=>{if(p!==null)pick(p)},
    span:()=>area&&area.n?[area.x(1),area.y,area.x(area.n),area.y]:[0,0,host.clientWidth,0]})
  const watch=new ResizeObserver(layout)
  watch.observe(host)
  return {
    set(next){data=next;if(selected>next.n)selected=next.n;layout()},
    point(i,words){if(i!==selected){selected=i;layout()}scrub.sync();if(words)host.setAttribute('aria-valuetext',words)},
    focus(key){if(key!==lit){lit=key;layout()}},
    destroy(){watch.disconnect();scrub.destroy();svg.innerHTML=''}
  }
}
