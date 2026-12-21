import { scrubber } from './scrub.js'
import { axisLayer } from './stage-axes.js'
import { levels } from '../lib/levels.js'
import { tagLayer, footprint } from './risk-labels.js'
import { riskRuler, riskStrata } from './risk-cut.js'

// What both the model and the flat drawing hand to the kit's scrubber: p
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

// The value the axis counts from, so the kit's levels (which always include
// zero) number an account in money: a round level of the kit's own step,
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

// The chips on the model, in the order they claim space. The cursor's date
// comes first so a held reading always has its place, on the cursor's top end
// above the plot (the only chip allowed outside it, and over the data).
// Every other chip stays inside the plot and off the data (risk-labels.js).
export function tagItems(t,data,spot,cursor){
  return [
    // The level labels' column: no chip covers a number.
    {zone:spot.post?spot.post():null},
    // The handle's border is a transparent 6 px touch margin, so the pill itself meets the cursor's end.
    {node:t.cursor,at:cursor>=0?spot.rim(cursor):null,sides:['above'],gap:-6,over:true,frame:spot.screen},
    // Beside the low rather than under it, so the chip never sits on the plot floor.
    {node:t.worst,at:data.worst!=null?spot.low(data.worst):null,sides:['left','right','below']},
    // Named halfway up the climb, on its open side, else lower or higher up it.
    {node:t.recover,ats:data.episode?[.5,.3,.7].map(spot.climb):[],sides:['right','below','left','above']},
    // The cash step is named at its top, else at its foot, where a narrow plot has room beside the riser.
    {node:t.flow,ats:data.flow!=null?[spot.high(data.flow),...(data.flow>0?[spot.high(data.flow-1)]:[])]:[],sides:['above','left','right','below'],gap:14,dot:true},
    // The two lines are named in their own ink beside them, never on them.
    // Balance is named above its line, early on where the room is, or later on when
    // a narrow plot gives the early room to the recovery chip.
    {node:t.balance,ats:data.n>1?[.04,.12,.22,.3,.62,.72].map(f=>spot.high(Math.min(data.n-1,Math.round((data.n-1)*f)))):[],sides:['above'],gap:8},
    {node:t.equity,at:data.named!=null?spot.low(data.named):null,sides:['left','below','right'],gap:8}
  ]
}

const f=v=>Number.isFinite(v)?v.toFixed(1):'0'
// The depth scale's column, right of the plot: its figures and its bar.
const SCALE=56
const path=pts=>'M'+pts.map(p=>f(p[0])+' '+f(p[1])).join('L')
// Flat drawing for Lite, for browsers without WebGL and after a lost
// context: the same band, the same scale, the same chips, the same gestures.
export function flatVault(host,targets,handlers){
  const svg=host.querySelector('svg'),axes=axisLayer(host),tags=tagLayer(targets.ties)
  const NS='http://www.w3.org/2000/svg'
  let data=null,selected=-1,hovered=-1,held=false,area=null,room=null,print=[],scaleBox=null
  const make=(name,cls)=>{const node=document.createElementNS(NS,name);node.setAttribute('class',cls);return node}
  const base=make('g','vault-flat'),line=make('path','vault-cursor'),bead=make('circle','vault-bead now')
  bead.setAttribute('r','5')
  svg.replaceChildren(base,line,bead)
  const xAt=i=>area.left+5+(data.n>1?i/(data.n-1):.5)*(area.right-area.left-10)
  const yOf=v=>area.bottom-(v-data.floor)*area.scale
  const at=(list,i)=>[xAt(i),yOf(Number.isFinite(list[i])?list[i]:data.floor)]
  function layout(){
    const w=host.clientWidth,h=host.clientHeight
    if(w<2||h<2||!data)return
    room=targets.room({width:w,height:h},false)
    const small=w<700,inset=room.inset,most=6
    const x0=inset.left,x1=Math.max(x0+40,w-inset.right),yTop=inset.top,yLow=Math.max(yTop+60,h-inset.bottom)
    const post=small?62:70,foot=small?30:34
    const left=x0+post,right=Math.max(left+20,x1-SCALE-6),top=yTop+12,bottom=Math.max(top+20,yLow-foot)
    const scale=(bottom-top)/Math.max(1e-12,data.top-data.floor)
    area={left,right,top,bottom,scale,x0,x1,yTop,yLow}
    const ref=anchored(data.floor,data.top,most,data.anchor)
    const r=(x,y,wd,ht,rx,cls)=>'<rect class="'+cls+'" x="'+f(x)+'" y="'+f(y)+'" width="'+f(Math.max(0,wd))+'" height="'+f(Math.max(0,ht))+'" rx="'+Math.max(0,rx)+'"/>'
    // The tablet, with the plot printed on its face.
    let body=r(x0,yTop,x1-x0,yLow-yTop,14,'vault-base')
    const e=data.episode
    if(e){const a=xAt(e.trough),b=xAt(e.end);body+=r(a,top,b-a,bottom-top,0,'vault-span'+(e.recovered==null?' open':''))}
    for(const v of levels(data.floor-ref,data.top-ref,most)){
      const y=yOf(v+ref)
      if(y<top-1||y>bottom+1)continue
      body+='<path class="vault-grid" d="M'+f(left)+' '+f(y)+'H'+f(right)+'"/>'
    }
    // The band in one clay. The model's depth is read here as its ruler: a line
    // at each step below the balance, wherever the open loss is that deep, and
    // a scale of the same steps in a free corner of the plot.
    const runs=bandRuns(data.hi,data.lo,xAt,v=>yOf(v))
    let mass='',gains='',widest=0
    scaleBox=null
    for(const run of runs)for(let k=0;k+1<run.length;k++){
      const a=run[k],b=run[k+1]
      const quad='M'+f(a[0])+' '+f(a[1])+'L'+f(b[0])+' '+f(b[1])+'L'+f(b[0])+' '+f(b[2])+'L'+f(a[0])+' '+f(a[2])+'Z'
      if(run.sign>0)gains+=quad;else mass+=quad
    }
    for(let i=0;i<data.n;i++)if(Number.isFinite(data.hi[i])&&Number.isFinite(data.lo[i]))widest=Math.max(widest,data.hi[i]-data.lo[i])
    if(mass)body+='<path class="vault-mass" d="'+mass+'"/>'
    if(gains)body+='<path class="vault-mass gain" d="'+gains+'"/>'
    if(widest>0&&data.depthFormat){
      const marks=riskRuler(widest,scale,3),fine=riskRuler(widest,scale,5),step=fine.length>1?fine[1].depth:0
      body+='<path class="vault-strata" d="'+riskStrata(runs,step).map(path).join('')+'"/>'
      body+=gauge(marks,fine)
    }
    // The scale: a bar with a groove per step, its first and last named, in its own column right of the plot,
    // so no chip or data ever meets it. It hangs from the plot's top: 0 at the top, the full step below.
    function gauge(marks,fine){
      const last=marks.at(-1).depth,x=x1-10,y=top
      scaleBox=[x-SCALE+4,y-8,SCALE,last+16]
      let out='<path class="vault-gauge" d="M'+f(x)+' '+f(y)+'V'+f(y+last)+fine.map(m=>'M'+f(x-4)+' '+f(y+m.depth)+'h8').join('')+'"/>'
      const text=(t,ty)=>'<text class="vault-gauge-text" x="'+f(x-8)+'" y="'+f(ty+4.5)+'" text-anchor="end">'+t+'</text>'
      return out+text(data.depthFormat(0),y)+text(data.depthFormat(marks.at(-1).value),y+last)
    }
    // Equity is its own thin line everywhere, under the climb back and the balance.
    for(const run of edgeRuns(data.lo,xAt,v=>yOf(v)))body+='<path class="vault-low" d="'+path(run)+'"/>'
    if(e){
      const stop=e.recovered??e.end,climb=[]
      for(let i=e.trough;i<=stop;i++)climb.push(at(data.lo,i))
      if(climb.length>1)body+='<path class="vault-climb'+(e.recovered==null?' open':'')+'" d="'+path(climb)+'"/>'
      if(e.recovered!=null)body+='<circle class="vault-bead" r="4" cx="'+f(xAt(e.recovered))+'" cy="'+f(at(data.lo,e.recovered)[1])+'"/>'
    }
    for(const run of edgeRuns(data.hi,xAt,v=>yOf(v)))body+='<path class="vault-cord" d="'+path(run)+'"/>'
    body+='<path class="vault-notch" d="'+data.ticks.slice(0,60).map(t=>'M'+f(xAt(t.i))+' '+f(bottom+3)+'v'+(t.major?6:3.5)).join('')+'"/>'
    print=footprint(data.hi.map((v,i)=>Number.isFinite(v)&&Number.isFinite(data.lo[i])?[xAt(i),yOf(v),yOf(data.lo[i])]:null),4,4)
    if(data.worst!=null)body+='<circle class="vault-bead" r="4" cx="'+f(xAt(data.worst))+'" cy="'+f(at(data.lo,data.worst)[1])+'"/>'
    if(data.n>1)body+='<circle class="vault-bead" r="4" cx="'+f(xAt(data.n-1))+'" cy="'+f(at(data.hi,data.n-1)[1])+'"/>'
    if(data.flow!=null)body+='<circle class="vault-bead flow" r="4" cx="'+f(xAt(data.flow))+'" cy="'+f(at(data.hi,data.flow)[1])+'"/>'
    base.innerHTML=body
    axes.set({value:{min:data.floor-ref,max:data.top-ref,most,format:v=>data.format(v+ref),side:'left',at:v=>[left-8,yOf(v+ref),0],stop:v=>[left-2,yOf(v+ref),0]},
      along:{side:'below',ticks:(small?data.labels.narrow:data.labels.wide).map(t=>({at:[xAt(t.i),bottom+6,0],text:t.text}))}})
    axes.place((x,y,z,out)=>{out[0]=x;out[1]=y;return out},w,h)
    moving()
  }
  // One cursor (the hovered snapshot, else the selected one) and the chips: no layout reads.
  function moving(){
    if(!area)return
    const cursor=hovered>=0?hovered:selected
    line.setAttribute('d',cursor<0?'':'M'+f(xAt(cursor))+' '+f(area.yTop-4)+'V'+f(area.bottom))
    if(cursor>=0){const [x,y]=at(data.lo,cursor);bead.setAttribute('cx',f(x));bead.setAttribute('cy',f(y));bead.setAttribute('r','5')}
    else bead.setAttribute('r','0')
    const e=data.episode
    if(cursor>=0)handlers.cursor(cursor)
    tags.place(tagItems(targets,data,{
      low:i=>at(data.lo,i),high:i=>at(data.hi,i),rim:i=>[xAt(i),area.yTop-4],post:()=>[0,area.top-10,area.left-2,area.yLow-area.top+10],screen:room.frame,
      climb:(u=.5)=>at(data.lo,Math.round(e.trough+((e.recovered??e.end)-e.trough)*u))
    },cursor),{left:area.left+3,top:area.top-8,right:area.right-3,bottom:area.bottom-3},scaleBox?[...room.avoid,scaleBox]:room.avoid,print)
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
    const box=host.getBoundingClientRect(),x=event.clientX-box.left,y=event.clientY-box.top
    return x>=area.left-8&&x<=area.right+8&&y>=area.yTop-10&&y<=area.yLow+10
  }
  const count=()=>data?data.n:1
  const scrub=scrubber(host,{...scrubbing(handlers,count,(i,event)=>hover(i!==null&&inside(event)?i:null),()=>{
    if(!area||selected<0)return null
    return at(data.lo,selected)
  },()=>area?area.right-area.left:0),relay:targets.marks,span:()=>area?[area.left,area.bottom,area.right,area.bottom]:[0,0,host.clientWidth,0]})
  const watch=new ResizeObserver(layout)
  watch.observe(host)
  return {
    set(next){data=next;hovered=-1;tags.measure(targets.chips);layout()},
    remeasure(){tags.measure(targets.chips);moving()},
    point(i,live){held=Boolean(live);selected=i;moving();scrub.sync()},
    held(on){held=on;moving()},
    clear(){hover(null)},
    destroy(){
      watch.disconnect()
      scrub.destroy()
      axes.release()
      tags.release()
      svg.replaceChildren()
    }
  }
}
