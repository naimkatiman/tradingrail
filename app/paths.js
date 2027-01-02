import { stressPaths,breachSummary } from '../lib/research.js'
import { percent, control, mirror } from './ui.js'
import { box, slices, spaceTools, connectSpace } from './space.js'
import { niceScale } from './scale.js'
import { highest, lowest } from '../lib/extent.js'

export function pathSlot(r) {
  if(!r.stress)return '<section class="panel intro" id="paths">At least 10 scored results are needed for stress tests.</section>'
  return '<section class="panel split drop-study" id="paths"></section>'
}

function shell(ctx,r,spatial,risk) {
  return `<div class="drop-field">
    <div class="drop-top"><p class="drop-count" role="status"></p>${ctx.lite?'':`<div class="segmented" role="group" aria-label="Stress view"><button data-risk-flat type="button" aria-pressed="${!spatial}">All paths</button><button data-risk-volume type="button" aria-pressed="${spatial}">3D curves</button></div>`}</div>
    ${spatial?`<div class="space" tabindex="0" role="group" aria-label="Simulated capital curves ordered by drawdown rank. Arrow keys move the rank."></div>
      ${spaceTools('turn-paths','Depth is the drawdown rank, largest in front. 21 of 1,000 curves shown.')}`:
    `<div class="risk-flat"><div class="risk-bars" role="img" aria-label="One column per simulated path, ordered from the smallest to the largest drawdown"></div>
      <span class="risk-line" aria-hidden="true"><b></b></span></div>
    <div class="drop-axis"><span data-least></span><span data-most></span></div>`}
    ${control({id:'rank',label:'Path rank',hint:'1 has the smallest drawdown',min:1,max:1000,step:1,value:ctx.rank+1})}
  </div>
  <div class="path-settings">
    <div class="path-readout" aria-live="polite"></div>
    <div class="presets" role="group" aria-label="Jump to a path"><button type="button" data-rank="500">Median</button>
      <button type="button" data-rank="950">95th</button><button type="button" data-rank="1000">Worst</button></div>
    ${control({id:'risk-size',label:'Risk per trade',min:.1,max:5,step:.1,value:risk,unit:'%'})}
    ${control({id:'risk-limit',label:'Drawdown limit',min:1,max:100,step:1,value:ctx.limit,unit:'%'})}
    <p class="helper">${r.stress.horizon} trades per path in blocks of five. Excludes overlaps and margin. Simulations are not forecasts.</p>
  </div>`
}
function pathShape(p,k,hit) {
  const hi=highest(p.curve),lo=lowest(p.curve)
  const x=i=>i/(p.curve.length-1)*300
  const y=v=>86-78*(v-lo)/(hi-lo||1)
  const d=Array.from(p.curve,(v,i)=>(i?'L':'M')+x(i).toFixed(1)+' '+y(v).toFixed(1)).join('')
  let top=0,loss=0,a=0,b=0
  for(let i=1;i<p.curve.length;i++){
    if(p.curve[i]>p.curve[top])top=i
    const dd=1-p.curve[i]/p.curve[top]
    if(dd>loss){loss=dd;a=top;b=i}
  }
  const span=`M${x(a)} ${y(p.curve[a])} L${x(b)} ${y(p.curve[b])}`
  return `<div class="path-numbers"><span>Max drawdown<b class="down">${percent(p.worst)}</b></span>
     <span>Finish vs start<b>${p.finish>0?'+':''}${percent(p.finish)}</b></span></div>
    <svg class="path-line" viewBox="0 0 300 94" preserveAspectRatio="none" role="img" aria-label="Simulated capital, with its largest peak-to-trough loss highlighted">
      <rect class="loss-span" x="${x(a)}" width="${x(b)-x(a)}" y="1" height="92"/>
      <path class="zero" d="M0 ${y(1)}H300"/>
      <path class="line ink-main" d="${d}"/>
      <path class="line ink-loss" d="${span}" stroke-dasharray="4 3"/>
    </svg>
    <small>Path ${k+1} · ${hit?'reached the limit':'stayed inside the limit'} · ${loss>0?'largest decline over trades '+(a+1)+' to '+b:'no decline'}</small>`
}

// Columns hang from the top edge: the deeper the column, the larger the drawdown.
const DEEP=150
const reachOf=paths=>Math.max(.02,paths.at(-1).worst)
function drawFlat(paths,limit,k) {
  const most=reachOf(paths)
  const bars=paths.map((p,i)=>`<rect class="${p.worst>=limit/100?'over':'safe'}" x="${i}" y="0" width="1.1" height="${(1+(DEEP-1)*p.worst/most).toFixed(2)}"/>`).join('')
  return `<svg viewBox="0 0 1000 ${DEEP}" preserveAspectRatio="none" aria-hidden="true">${bars}
    <rect class="pick-bar" x="${Math.max(0,k-2)}" y="0" width="5" height="${(1+(DEEP-1)*paths[k].worst/most).toFixed(2)}"/></svg>`
}

// Twenty-one ranks spread across the 1,000 paths, plus the selected one.
export function rankSample(index,count=1000) {
  const ranks=Array.from({length:21},(_,i)=>Math.round(i*(count-1)/20))
  return [...new Set([...ranks,index])].sort((a,b)=>a-b)
}

function curveScene(view,paths,limit,index) {
  const shown=rankSample(index,paths.length)
  const values=shown.flatMap(i=>[lowest(paths[i].curve),highest(paths[i].curve)]).map(v=>v-1)
  const scale=niceScale(Math.min(0,...values),Math.max(0,...values),4)
  const last=paths[0].curve.length-1
  const y=v=>(v-scale.min)/(scale.max-scale.min),z=i=>i/(paths.length-1)
  const sets=shown.map(i=>({z:z(i),tone:(i===index?'now ':'')+(paths[i].worst>=limit/100?'over':'quiet'),
    points:Array.from(paths[i].curve,(v,k)=>[k/last,y(v-1)]),mark:i===index?[1,y(paths[i].finish)]:null}))
  return {svg:box(view,{x:[0,.5,1].map(v=>[v,v?Math.round(v*last)+(v===1?' trades':''):'Start']),
      y:scale.ticks.map(v=>[y(v),(v>0?'+':v<0?'−':'')+Math.abs(Math.round(v*100))+'%',v===0]),z:[[0,'Rank 1'],[1,'Rank 1,000']]})+slices(view,sets,y(0)),
    marks:shown.flatMap(i=>[0,.25,.5,.75,1].map(t=>{const k=Math.round(t*last);return [...view.at(k/last,y(paths[i].curve[k]-1),z(i)),i]}))}
}

export function connectPaths(ctx,r) {
  const host=document.getElementById('paths')
  if(!host||!r?.stress)return
  const spatial=!ctx.lite&&Boolean(ctx.depth?.paths)
  let risk=ctx.controls.riskPct,draw=null
  host.innerHTML=shell(ctx,r,spatial,risk)
  const q=s=>host.querySelector(s)
  const flat=spatial?null:q('.risk-flat'),bars=spatial?null:q('.risk-bars'),mark=spatial?null:q('.risk-line')
  const rank=q('#rank'),size=q('#risk-size'),threshold=q('#risk-limit')
  const switches=host.querySelectorAll('button[data-rank]')
  let paths=stressPaths(r.rows,risk).paths
  function choose(index) {
    ctx.rank=Math.max(0,Math.min(paths.length-1,index))
    update()
  }
  function update() {
    const idx=ctx.rank,limit=ctx.limit
    const sample=paths[idx]
    const counts=breachSummary(paths,limit)
    const hit=sample.worst>=limit/100
    q('.drop-count').innerHTML='<strong>'+counts.count+'</strong><span>of 1,000 paths fell '+limit+'% or more</span><b>'+percent(counts.fraction)+'</b>'
    q('.path-readout').innerHTML=pathShape(sample,idx,hit)
    size.value=risk
    threshold.value=limit
    rank.value=idx+1
    for(const input of [size,threshold,rank])mirror(input)
    switches.forEach(btn=>btn.setAttribute('aria-pressed',String(+btn.getAttribute('data-rank')===idx+1)))
    draw?.()
    if(!flat)return
    q('[data-least]').textContent='Smallest '+percent(paths[0].worst)
    q('[data-most]').textContent='Largest '+percent(paths.at(-1).worst)
    bars.innerHTML=drawFlat(paths,limit,idx)
    // The limit is a line across the columns. Beyond the deepest path it rests on the bottom edge.
    const depth=Math.min(1,limit/100/reachOf(paths))
    // The line keeps its 2px inside the box at the bottom edge, and the 30px
    // pill on it stays whole inside the clipped box at either edge.
    mark.style.top=depth>=1?'calc(100% - 2px)':depth*100+'%'
    mark.classList.toggle('beyond',limit/100>reachOf(paths))
    const pill=mark.querySelector('b'),tall=flat.clientHeight||0,line=Math.min(tall-2,depth*tall)
    pill.textContent=limit+'%'
    pill.style.top=(tall?Math.max(2-line,Math.min(-15,tall-line-32)):-15)+'px'
  }
  if(spatial)draw=connectSpace(q('.space'),{tools:q('.space-tools'),state:ctx.views.paths,select:choose,pad:{right:92},
    paint:view=>curveScene(view,paths,ctx.limit,ctx.rank),
    move:key=>choose(key==='Home'?0:key==='End'?999:ctx.rank+(['ArrowRight','ArrowUp'].includes(key)?1:-1))})
  if(!ctx.lite&&q('[data-risk-flat]')){
    const mode=value=>{
      ctx.depth.paths=value
      connectPaths(ctx,r)
      document.querySelector(value?'[data-risk-volume]':'[data-risk-flat]')?.focus({preventScroll:true})
    }
    q('[data-risk-volume]').onclick=()=>mode(true)
    q('[data-risk-flat]').onclick=()=>mode(false)
  }
  if(flat)connectFlat()
  function connectFlat(){
  // Drag near the line to move the limit. Anywhere else picks the path under the pointer.
  let grip=null
  const edges=()=>flat.getBoundingClientRect()
  const pick=event=>choose(Math.floor((event.clientX-edges().left)*paths.length/edges().width))
  const lift=event=>{
    const next=Math.max(1,Math.min(100,Math.round(100*reachOf(paths)*(event.clientY-edges().top)/edges().height)))
    if(next!==ctx.limit){ctx.limit=next;update()}
  }
  // A finger only picks once it is known not to be scrolling the page: on a
  // sideways move or a lift without travel. A scroll the browser takes over
  // (pointercancel) puts back the path that was selected before the press.
  let press=null
  flat.onpointerdown=event=>{
    if(!event.isPrimary||event.button>0)return
    const line=edges().top+edges().height*Math.min(1,ctx.limit/100/reachOf(paths))
    grip=Math.abs(event.clientY-line)<=14&&event.pointerType!=='touch'||event.target.closest('.risk-line b')?'limit':'path'
    press=event.pointerType==='touch'&&grip==='path'?{x:event.clientX,y:event.clientY,rank:ctx.rank,sure:false}:null
    try{flat.setPointerCapture(event.pointerId)}catch{}
    if(grip==='path'&&!press)pick(event)
  }
  flat.onpointermove=event=>{
    if(!grip||!flat.hasPointerCapture(event.pointerId))return
    if(grip==='limit')return lift(event)
    if(press&&!press.sure){
      const dx=Math.abs(event.clientX-press.x),dy=Math.abs(event.clientY-press.y)
      if(dx<7||dx<=dy)return
      press.sure=true
    }
    pick(event)
  }
  flat.onpointerup=event=>{
    if(press&&!press.sure&&Math.hypot(event.clientX-press.x,event.clientY-press.y)<8)pick(event)
    grip=press=null
  }
  flat.onpointercancel=()=>{
    if(press&&ctx.rank!==press.rank)choose(press.rank)
    grip=press=null
  }
  }
  rank.oninput=()=>choose(+rank.value-1)
  threshold.oninput=()=>{ctx.limit=+threshold.value;update()}
  size.oninput=()=>{
    try{
      const simulated=stressPaths(r.rows,+size.value)
      risk=+size.value
      paths=simulated.paths
      ctx.controls.riskPct=risk
      update()
    }catch{
      size.value=risk
      mirror(size,true)
      q('.drop-count').innerHTML='<span>Risk too large for this sample. Check the stop distances.</span>'
    }
  }
  switches.forEach(btn=>btn.addEventListener('click',()=>choose(+btn.getAttribute('data-rank')-1)))
  update()
}
