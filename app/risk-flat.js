import { scrubber } from './scrub.js'
import { levels } from '../lib/levels.js'
import { tagLayer, footprint } from './risk-labels.js'

// What the chart hands to the scrubber: p
// runs from the first snapshot (0) to the latest (1), one stop per snapshot.
// A press silences the headline so only the settled reading is spoken.
// length() is the axis on screen in px. A hover previews the snapshot a press at the same place picks.
export function scrubbing(handlers,count,hover,anchor,length=()=>0){
  const last=()=>Math.max(1,count()-1)
  // Keys step one snapshot at a time; only a finger or pointer is drawn to a named moment.
  const at=(p,e,still)=>{const x=p*last();return e&&!String(e.type).startsWith('key')&&handlers.detent?handlers.detent(x,length()/last(),!still):Math.round(x)}
  const pick=(p,live,e)=>{const i=at(p,e);if(i!==handlers.current())handlers.select(i,live);else handlers.held?.(live)}
  return {
    label:'Snapshot',steps:count,position:()=>Math.max(0,handlers.current())/last(),
    start(p,e){handlers.quiet(true);handlers.clear();pick(p,true,e)},move:(p,e)=>pick(p,true,e),
    // The settled reading is written with the headline speaking again.
    end(p,e){handlers.quiet(false);handlers.select(at(p,e),false)},tap:(p,e)=>pick(p,false,e),
    hover:(p,event)=>hover(p===null?null:at(p,event,true),event),
    read:handlers.read,anchor
  }
}

// The value the axis counts from, so the levels (which always include
// zero) number an account in money: a round level of their own step,
// nearest the anchor (the opening balance) and inside the plotted range.
export function anchored(floor,top,most,anchor=0){
  if(!(top>floor))return 0
  const marks=levels(0,top-floor,most),step=marks[1]-marks[0]
  if(!(step>0))return 0
  const lo=Math.ceil(floor/step-1e-9)*step,hi=Math.floor(top/step+1e-9)*step
  if(lo>hi)return 0
  return Math.max(lo,Math.min(hi,Math.round(anchor/step)*step))
}

// Runs of the band between the upper edge (balance, or the peak) and the
// lower edge (equity) along the time axis, one sign per run: -1 where equity
// is below, +1 where it is above. A run ends where the edges cross (at the
// crossing) or a value is unknown. Very long files keep the widest gap of
// each of about 720 bins. Each point is [x, y upper, y lower, snapshot].
export function bandRuns(hi,lo,x,y){
  const n=lo.length,per=Math.max(1,Math.ceil(n/720)),points=[]
  const ok=i=>Number.isFinite(hi[i])&&Number.isFinite(lo[i])
  for(let b=0;b*per<n;b++){
    let pick=-1
    for(let i=b*per;i<Math.min(n,(b+1)*per);i++)if(ok(i)&&(pick<0||Math.abs(lo[i]-hi[i])>Math.abs(lo[pick]-hi[pick])))pick=i
    points.push(pick<0?null:{i:pick,h:hi[pick],l:lo[pick],g:lo[pick]-hi[pick]})
  }
  const runs=[]
  let run=null
  const close=()=>{
    if(run&&run.length>1&&run.sign){const out=run.map(p=>[x(p.i),y(p.h),y(p.l),p.i]);out.sign=run.sign;runs.push(out)}
    run=null
  }
  for(const p of points){
    if(!p){close();continue}
    const s=Math.sign(p.g)
    if(run&&s&&run.sign&&s!==run.sign){
      const q=run.at(-1),t=q.g/(q.g-p.g),h=q.h+(p.h-q.h)*t
      const cut={i:q.i+(p.i-q.i)*t,h,l:h,g:0}
      run.push(cut)
      close()
      run=[cut]
    }
    if(!run)run=[]
    run.sign||=s
    run.push(p)
  }
  close()
  return runs
}

// A line: one polyline per stretch of known values, each point [x, y, snapshot].
export function edgeRuns(values,x,y){
  const out=[]
  let run=[]
  for(let i=0;i<values.length;i++){
    if(!Number.isFinite(values[i])){if(run.length>1)out.push(run);run=[];continue}
    run.push([x(i),y(values[i]),i])
  }
  if(run.length>1)out.push(run)
  return out
}

// The labels on the chart, in the order they claim space. The cursor's date
// comes first so a held reading always has its place, on the cursor's top end
// above the plot (the only chip allowed outside it, and over the data).
// Every other chip stays inside the plot and off the data (risk-labels.js).
export function tagItems(t,data,spot,cursor){
  return [
    // The level labels' column: no chip covers a number.
    {zone:spot.post?spot.post():null},
    {node:t.cursor,at:cursor>=0?spot.rim(cursor):null,sides:['above'],gap:-4,over:true,frame:spot.screen},
    // Beside the low rather than under it, so the chip never sits on the plot floor.
    {node:t.worst,at:data.worst!=null?spot.low(data.worst):null,sides:['left','right','below']},
    // Named halfway up the climb, on its open side.
    {node:t.recover,at:data.episode?spot.climb():null,sides:['right','below','left','above']},
    {node:t.flow,at:data.flow!=null?spot.high(data.flow):null,sides:['above','left','right','below'],gap:14,dot:true},
    // The two lines are named in their own ink beside them, never on them.
    // Balance is named above its line, early on where the room is, or later on when
    // a narrow plot gives the early room to the recovery chip.
    {node:t.balance,ats:data.n>1?[.04,.12,.22,.3,.62,.72].map(f=>spot.high(Math.min(data.n-1,Math.round((data.n-1)*f)))):[],sides:['above'],gap:8},
    {node:t.equity,at:data.named!=null?spot.low(data.named):null,sides:['left','below','right'],gap:8}
  ]
}

const f=v=>Number.isFinite(v)?v.toFixed(1):'0'
const path=pts=>'M'+pts.map(p=>f(p[0])+' '+f(p[1])).join('L')
const NS='http://www.w3.org/2000/svg'
const text=(x,y,body,anchor)=>'<text class="sp-axis" x="'+f(x)+'" y="'+f(y)+'" text-anchor="'+anchor+'">'+body+'</text>'

// Balance over equity on one money scale, or the peak over the drawdown. The
// band between the two lines is the loss, the marked stretch is the chosen
// decline's way back, and the named moments are buttons placed clear of the data.
export function flatVault(host,targets,handlers){
  const svg=host.querySelector('svg'),tags=tagLayer(targets.ties)
  let data=null,selected=-1,hovered=-1,area=null,print=[]
  const make=(name,cls)=>{const node=document.createElementNS(NS,name);node.setAttribute('class',cls);return node}
  const base=make('g','risk-base'),line=make('path','risk-cursor'),bead=make('circle','risk-bead now')
  svg.replaceChildren(base,line,bead)
  const xAt=i=>area.left+5+(data.n>1?i/(data.n-1):.5)*(area.right-area.left-10)
  const yOf=v=>area.bottom-(v-data.floor)*area.scale
  const at=(list,i)=>[xAt(i),yOf(Number.isFinite(list[i])?list[i]:data.floor)]
  function layout(){
    const w=host.clientWidth,h=host.clientHeight
    if(w<2||h<2||!data)return
    const small=w<620,most=small?5:7,left=small?56:74,right=w-(small?10:24),top=44,bottom=h-30
    area={left,right,top,bottom,w,h,scale:(bottom-top)/Math.max(1e-12,data.top-data.floor)}
    const ref=anchored(data.floor,data.top,most,data.anchor),e=data.episode
    let body=''
    if(e){const a=xAt(e.trough),b=xAt(e.end);body+='<rect class="risk-span'+(e.recovered==null?' open':'')+'" x="'+f(a)+'" y="'+f(top)+'" width="'+f(Math.max(1,b-a))+'" height="'+f(bottom-top)+'"/>'}
    for(const v of levels(data.floor-ref,data.top-ref,most)){
      const y=yOf(v+ref)
      if(y<top-1||y>bottom+1)continue
      body+='<path class="'+(v+ref===0?'zero':'grid')+'" d="M'+f(left)+' '+f(y)+'H'+f(right)+'"/>'+text(left-9,y+5,data.format(v+ref),'end')
    }
    let mass='',gains=''
    for(const run of bandRuns(data.hi,data.lo,xAt,v=>yOf(v)))for(let k=0;k+1<run.length;k++){
      const a=run[k],b=run[k+1]
      const quad='M'+f(a[0])+' '+f(a[1])+'L'+f(b[0])+' '+f(b[1])+'L'+f(b[0])+' '+f(b[2])+'L'+f(a[0])+' '+f(a[2])+'Z'
      if(run.sign>0)gains+=quad;else mass+=quad
    }
    if(mass)body+='<path class="risk-band" d="'+mass+'"/>'
    if(gains)body+='<path class="risk-band gain" d="'+gains+'"/>'
    for(const run of edgeRuns(data.hi,xAt,v=>yOf(v)))body+='<path class="risk-balance" d="'+path(run)+'"/>'
    for(const run of edgeRuns(data.lo,xAt,v=>yOf(v)))body+='<path class="risk-equity" d="'+path(run)+'"/>'
    if(e){
      const climb=[]
      for(let i=e.trough;i<=(e.recovered??e.end);i++)climb.push(at(data.lo,i))
      if(climb.length>1)body+='<path class="risk-climb'+(e.recovered==null?' open':'')+'" d="'+path(climb)+'"/>'
    }
    // Dates in their order of worth: the first, the last, then the rest that fit.
    const placed=[]
    for(const t of small?data.labels.narrow:data.labels.wide){
      const half=t.text.length*3.8,x=Math.max(left+half,Math.min(right-half,xAt(t.i)))
      if(placed.some(p=>Math.abs(p[0]-x)<p[1]+half+12))continue
      placed.push([x,half])
      body+='<path class="grid" d="M'+f(xAt(t.i))+' '+f(bottom)+'v5"/>'+text(x,h-8,t.text,'middle')
    }
    print=footprint(data.hi.map((v,i)=>Number.isFinite(v)&&Number.isFinite(data.lo[i])?[xAt(i),yOf(v),yOf(data.lo[i])]:null),4,4)
    const dot=(list,i,cls)=>{const [x,y]=at(list,i);body+='<circle class="risk-bead '+cls+'" r="4" cx="'+f(x)+'" cy="'+f(y)+'"/>'}
    if(data.worst!=null)dot(data.lo,data.worst,'worst')
    if(data.flow!=null)dot(data.hi,data.flow,'flow')
    base.innerHTML=body
    moving()
  }
  // One cursor (the hovered snapshot, else the selected one) and the names: no layout reads.
  function moving(){
    if(!area)return
    const cursor=hovered>=0?hovered:selected
    line.setAttribute('d',cursor<0?'':'M'+f(xAt(cursor))+' '+f(area.top-10)+'V'+f(area.bottom))
    const [x,y]=cursor>=0?at(data.lo,cursor):[0,0]
    bead.setAttribute('cx',f(x));bead.setAttribute('cy',f(y));bead.setAttribute('r',cursor>=0?'5':'0')
    const e=data.episode
    if(cursor>=0)handlers.cursor(cursor)
    tags.place(tagItems(targets,data,{
      low:i=>at(data.lo,i),high:i=>at(data.hi,i),rim:i=>[xAt(i),area.top-16],post:()=>[0,area.top,area.left-2,area.bottom-area.top],screen:{left:2,top:0,right:area.w-2,bottom:area.h},
      climb:()=>at(data.lo,Math.round(e.trough+((e.recovered??e.end)-e.trough)*.5))
    },cursor),{left:area.left+3,top:area.top-8,right:area.right-3,bottom:area.bottom-3},[],print)
  }
  function hover(i){
    const next=i??-1
    if(next===hovered)return
    hovered=next
    handlers.preview(next<0?null:next)
    moving()
  }
  const inside=event=>{
    if(!area)return false
    const box=host.getBoundingClientRect(),x=event.clientX-box.left
    return x>=area.left-8&&x<=area.right+8
  }
  const count=()=>data?data.n:1
  const scrub=scrubber(host,{...scrubbing(handlers,count,(i,event)=>hover(i!==null&&inside(event)?i:null),()=>area&&selected>=0?at(data.lo,selected):null,
    ()=>area?area.right-area.left:0),read:undefined,relay:targets.marks,span:()=>area?[area.left,area.bottom,area.right,area.bottom]:[0,0,host.clientWidth,0]})
  const watch=new ResizeObserver(layout)
  watch.observe(host)
  return {
    set(next){data=next;hovered=-1;tags.measure(targets.chips);layout()},
    point(i,said){selected=i;moving();scrub.sync();host.setAttribute('aria-valuetext',said)},
    clear(){hover(null)},
    destroy(){
      watch.disconnect()
      scrub.destroy()
      tags.release()
      svg.replaceChildren()
    }
  }
}
