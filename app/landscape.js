import { landscape } from '../lib/landscape.js'
import { frontier, delayUnit } from './lab-relief.js'
import { reader, verdict, costText, delayText, quantize, rounded, toneOf } from './lab-reading.js'
import { box, trace, spaceTools, connectSpace } from './space.js'
import { niceScale } from './scale.js'
import { multiple, escape, icon, control, mirror } from './ui.js'

// The cost map: how much spread (or slippage) and entry delay the strategy
// absorbs before it stops making money. Every cell replays all signals at one
// cost and one delay and prints its own result; the marker is the costs being
// tested, at 0.1 bps, and its reading is an exact replay, never a blend.
// The 49 replays depend on the data, the signals and every cost except the two
// being varied, so a re-render with the same inputs reuses them.
let memo=null,watch=null
function scenarios(ctx,r){
  const {spread,slip,delay,...fixed}=r.settings
  const axis=ctx.data.market.step?'spread':'slip'
  const key=JSON.stringify([fixed,axis==='spread'?slip:spread,ctx.controls.rule,ctx.controls.rule==='import'?0:[ctx.controls.length,ctx.controls.reward,ctx.controls.stopBps],r.inputs.length])
  if(memo?.data===ctx.data&&memo.key===key)return memo
  const grid=landscape(ctx.data.market,r.inputs,r.settings)
  memo={data:ctx.data,key,grid,read:grid.cells.length?reader({market:ctx.data.market,inputs:r.inputs,settings:r.settings,grid,current:r.summary}):null}
  return memo
}

// Near white at zero, stronger with the size of the result.
export function shade(value,range){
  const u=Math.min(1,Math.sqrt(Math.abs(value)/(range||1)))
  const mix=(a,b)=>Math.round(a+(b-a)*u),[r,g,b]=value<0?[226,138,131]:[112,184,153]
  return `rgb(${mix(246,r)},${mix(247,g)},${mix(249,b)})`
}

// Height, colour and the printed value all show the same average. The dark
// line is break-even. The marker stands at the exact cost and delay in test.
export function surfaceScene(view,grid,mark,range,{unit,wait}){
  const {cells,columns:cols,rows}=grid,n=cols.length
  const known=cells.filter(c=>c.n).map(c=>c.avg)
  const scale=niceScale(Math.min(0,...known),Math.max(0,...known),4)
  const y=v=>(v-scale.min)/(scale.max-scale.min),X=i=>i/(n-1),Z=j=>1-j/(rows.length-1)
  const at=(u,v,h)=>view.at(X(u),y(h),Z(v)),point=c=>at(c.i,c.j,c.avg)
  const faces=[]
  for(let j=0;j<rows.length-1;j++)for(let i=0;i<n-1;i++){
    const a=cells[j*n+i],b=cells[j*n+i+1],c=cells[(j+1)*n+i],d=cells[(j+1)*n+i+1]
    if([a,b,c,d].some(p=>!p?.n))continue
    const parts=[[a,b,d],[a,d,c]].map(set=>{
      const crossing=[]
      for(const [p,q] of [[set[0],set[1]],[set[1],set[2]],[set[2],set[0]]])if((p.avg<0)!==(q.avg<0)){
        const t=-p.avg/(q.avg-p.avg)
        crossing.push(at(p.i+(q.i-p.i)*t,p.j+(q.j-p.j)*t,0))
      }
      const fill=shade(set.reduce((s,p)=>s+p.avg,0)/3,range)
      return `<path d="${trace(set.map(point))}Z" fill="${fill}" stroke="${fill}"/>`+(crossing.length===2?`<path class="zero-line" d="${trace(crossing)}"/>`:'')
    }).join('')
    faces.push([view.near(X(i+.5),Z(j+.5)),`<g class="patch">${parts}<path class="patch-edge" d="${trace([a,b,d,c].map(point))}Z"/></g>`])
  }
  faces.sort((a,b)=>a[0]-b[0])
  let pick=''
  if(mark.avg!=null){
    const p=at(mark.u,mark.v,mark.avg),foot=at(mark.u,mark.v,0)
    pick=`<path class="drop" d="${trace([p,foot])}"/><circle class="pick" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="6"/>
      <text class="pick-label" x="${p[0].toFixed(1)}" y="${(p[1]-14).toFixed(1)}" text-anchor="middle">${multiple(rounded(mark.avg))}</text>`
  }
  return {svg:box(view,{x:cols.map((v,i)=>[X(i),i%2?'':v+(i===n-1?' '+unit:'')]),y:scale.ticks.map(v=>[y(v),(v<0?'−':'')+Math.abs(v)+'R',v===0]),
      z:rows.map((v,j)=>[Z(j),j%2?'':(wait==='min'?v/60:v)+' '+wait])})+faces.map(f=>f[1]).join('')+
      cells.filter(c=>c.n).map(c=>{const p=point(c);return `<circle class="node" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="1.8"/>`}).join('')+pick,
    marks:cells.map((c,k)=>c.n?[...point(c),k]:null).filter(Boolean)}
}

// A test between two printed costs or delays has no cell of its own: say so,
// and name its neighbours. On a cell there is nothing to explain.
export function bracket(grid,mark,noun){
  const near=(list,v)=>{const i=list.findIndex(n=>n>=v);return list.includes(v)||i<1?null:[list[i-1],list[i]]}
  const a=near(grid.columns,mark.cost),b=near(grid.rows,mark.delay),wait=v=>delayText(v)
  if(!a&&!b)return ''
  const exact='Replayed at exactly '
  if(a&&b)return exact+costText(mark.cost)+' and '+wait(mark.delay)+', between the printed rows and columns.'
  return a?exact+costText(mark.cost)+', between the '+a[0]+' and '+a[1]+' bps columns.':exact+wait(mark.delay)+' delay, between the '+wait(b[0])+' and '+wait(b[1])+' rows.'
}

export function mountLandscape(ctx,r,apply){
  const root=document.getElementById('cost-surface')
  if(!root)return
  const {grid,read,key}=scenarios(ctx,r)
  if(!grid.cells.some(p=>p.n)){
    root.innerHTML='<p class="empty">'+escape(grid.reason||'These scenarios have no scored results.')+'</p>'
    return
  }
  const axis=grid.axis,noun=axis==='spread'?'spread':'slippage',title=axis==='spread'?'Spread':'Slippage per side'
  const cols=grid.columns.length,rows=grid.rows.length,colStep=grid.columns[1],rowStep=grid.rows[1],most=grid.columns.at(-1),longest=grid.rows.at(-1)
  const wait=delayUnit(grid.rows),turn=frontier(grid.cells,cols,rows)
  const avgs=grid.cells.filter(c=>c.n).map(c=>c.avg),range=Math.max(...avgs.map(Math.abs)),bounds=[Math.min(...avgs),Math.max(...avgs)]
  const use={cost:quantize(r.settings[axis]),delay:r.settings.delay},kept=ctx.scenarioIndex
  const mark=kept&&kept.key===key&&Number.isFinite(kept.cost)?{cost:kept.cost,delay:kept.delay}:{...use}
  const spatial=!ctx.lite&&Boolean(ctx.depth.surface)
  const fine=!ctx.data.market.step||rowStep%30?1:30
  const px=u=>(u+.5)/cols*100,py=v=>(v+.5)/rows*100
  root.innerHTML=`<section class="lab-map">
    <div class="sp-head">
      <div class="lab-read" role="status" aria-live="polite" aria-atomic="true">
        <p class="sp-label">Average per signal after costs</p>
        <div class="sp-figure"><strong id="lab-avg"></strong><p class="sp-side"><span id="lab-at"></span><span id="lab-what"></span></p></div>
        <p class="lab-say" id="lab-say"></p>
      </div>
      ${ctx.lite?'':`<div class="segmented" role="group" aria-label="Cost map view"><button type="button" data-flat aria-pressed="${!spatial}">Map</button><button type="button" data-volume aria-pressed="${spatial}">3D surface</button></div>`}
    </div>
    ${spatial?`<div class="space" id="lab-probe" tabindex="0" role="group" aria-label="Average result by ${noun} and entry delay. Left and right change the ${noun}, up and down the entry delay, Enter uses them."></div>
      ${spaceTools('turn-surface','Drag sideways to turn. Tap a point to test it.')}`:
    `<div class="lab-grid" style="--cols:${cols};--rows:${rows}">
      <p class="lab-y">Average R per signal, by entry delay and ${noun}<span class="sr" id="lab-between"></span></p>
      <div class="lab-delays" aria-hidden="true">${grid.rows.map(v=>`<span>${delayText(v)}</span>`).join('')}<b class="lab-wait"></b></div>
      <div class="lab-cells" role="group" aria-label="Average result in R by ${noun} and entry delay. Arrow keys move, Enter picks." aria-describedby="lab-between">
        ${grid.cells.map((c,k)=>`<button type="button" data-cell="${k}" ${c.n?`style="background:${shade(c.avg,range)}"`:''} aria-label="${costText(c.cost)} ${noun}, ${delayText(c.delay)} delay, ${c.n?multiple(rounded(c.avg)):'no scored signals'}"><span>${c.n?multiple(rounded(c.avg)).slice(0,-1):'–'}</span></button>`).join('')}
        <svg viewBox="0 0 ${cols} ${rows}" preserveAspectRatio="none" aria-hidden="true"><path class="zero-line" d="${turn.map(s=>`M${s[0]} ${s[1]}L${s[2]} ${s[3]}`).join('')}"/></svg>
        <i class="lab-post"></i><i class="lab-post across"></i><i class="lab-use" title="Costs in use"></i><i class="lab-mark"></i>
      </div>
      <p class="lab-unit" aria-hidden="true">bps</p>
      <div class="lab-costs" aria-hidden="true">${grid.columns.map(v=>`<span>${v}</span>`).join('')}<i class="lab-turn"></i><b class="lab-block"></b></div>
    </div>`}
    <div class="scale-key"><span>${multiple(rounded(bounds[0]))}</span><i style="background:linear-gradient(to right,${[0,.25,.5,.75,1].map(t=>shade(bounds[0]+(bounds[1]-bounds[0])*t,range)).join(',')})"></i><span>${multiple(rounded(bounds[1]))}</span>
      ${turn.length?'<span class="key-zero">Break-even</span>':`<span>${bounds[0]>0?'Every tested scenario makes money':bounds[1]<=0?'No tested scenario makes money':''}</span>`}
      ${spatial?'':'<span class="key-mark">Costs in test</span>'}</div>
  </section>
  <section class="lab-panel" aria-labelledby="lab-panel-title">
    <div class="card-head"><h2 id="lab-panel-title">Test a scenario</h2></div>
    ${control({id:'lab-cost',label:title,name:'Test '+noun,min:0,max:most,step:.1,value:mark.cost,unit:' bps'})}
    ${control({id:'lab-wait',label:'Entry delay',name:'Test entry delay',min:0,max:longest,step:fine,value:mark.delay,unit:' s'})}
    <dl class="lab-room"><div><dt>${title} to break-even</dt><dd id="lab-room-cost"></dd></div><div><dt>Delay to break-even</dt><dd id="lab-room-delay"></dd></div><div hidden><dt>Against costs in use</dt><dd id="lab-diff"></dd></div></dl>
    <p class="lab-note" id="lab-note"></p>
    <button class="btn primary full" id="lab-apply" type="button"></button>
    <details class="model-more"><summary>How this map works ${icon('down',15)}</summary>
      <p class="helper">Each cell replays every signal at one ${noun} and one entry delay and shows the average result per signal in R, where 1R is the planned risk of one trade. The dark line is break-even: it runs between the cells that make money and the cells that do not. The light mark on the scale below is the exact break-even ${noun} at the delay in test.</p>
      <p class="helper">The marker is the costs being tested. Its result is an exact replay, not a blend of the cells around it. Each limit in the sentence is measured along one axis through the marker, with the other cost held. Use copies its ${noun} and delay into the results below. Fills are modeled from quotes; broker fills are unverified. Tuning costs or rules after seeing a result makes it exploratory.</p></details>
  </section>`
  const q=s=>root.querySelector(s)
  const stage=spatial?q('.space'):null,cells=q('.lab-cells'),commit=q('#lab-apply'),live=q('.lab-read'),costInput=q('#lab-cost'),waitInput=q('#lab-wait')
  const buttons=Array.from(root.querySelectorAll('button[data-cell]'))
  const u=cost=>Math.min(cols-1,Math.max(0,cost/colStep)),v=delay=>Math.min(rows-1,Math.max(0,delay/rowStep))
  let draw=null,ready=false

  function refresh(sized=false){
    const s=verdict(read,grid,mark,use,{noun}),scored=s.avg!=null,big=q('#lab-avg')
    big.textContent=scored?multiple(rounded(s.avg)):'No result'
    big.className=s.tone==='gain'?'up':s.tone==='loss'?'down':''
    q('#lab-at').textContent=costText(mark.cost)+' '+noun+', '+delayText(mark.delay)+' delay'
    q('#lab-what').textContent=s.here?'Costs in use':'What if'
    q('#lab-say').textContent=s.say
    const room=(span,none)=>span?`<span class="${span.tone==='gain'?'up':'down'}">${span.text}</span>`:none
    const gone={gain:'None in the tested range',loss:'Loses at every tested value',many:'More than one crossing',gap:'Unscored cells in this line',earlier:'A shorter delay already loses',cross:'At break-even'}
    q('#lab-room-cost').innerHTML=room(s.spans.cost,gone[s.cost.state])
    q('#lab-room-delay').innerHTML=room(s.spans.delay,s.delay.state==='loss'?'Already past it':gone[s.delay.state])
    // Nothing to compare and nothing to apply while the test is the costs in use.
    q('#lab-diff').parentElement.hidden=s.here||s.diff==null
    q('#lab-diff').innerHTML=s.here||s.diff==null?'':`<span class="${s.diff>0?'up':s.diff<0?'down':''}">${s.diff===0?'No change':multiple(s.diff)}</span> vs ${multiple(rounded(s.base))}`
    q('#lab-note').textContent=s.n>0&&s.n<30?'Small sample: '+s.n+' scored signals':s.n+' of '+r.inputs.length+' signals scored'
    commit.hidden=s.here
    commit.disabled=s.here||!scored
    commit.innerHTML='Use this scenario '+icon('arrow',17)
    commit.setAttribute('aria-label','Use '+costText(mark.cost)+' '+noun+' and '+delayText(mark.delay)+' delay in the results below')
    for(const [input,value] of [[costInput,mark.cost],[waitInput,mark.delay]]){input.value=String(value);mirror(input)}
    if(ready&&!sized)ctx.scenarioIndex={key,cost:mark.cost,delay:mark.delay}
    ready=true
    if(cells){
      const x=px(u(mark.cost)),y=py(v(mark.delay)),pin=(node,a,b)=>{node.style.left=a+'%';node.style.top=b+'%'}
      const held=grid.cells.some(c=>c.cost===mark.cost&&c.delay===mark.delay)
      pin(q('.lab-mark'),x,y)
      q('.lab-mark').hidden=held
      pin(q('.lab-use'),px(u(use.cost)),py(v(use.delay)))
      q('.lab-use').hidden=s.here
      // The post and the notches show where a test between two columns stands; the words are for a screen reader.
      q('#lab-between').textContent=' '+bracket(grid,mark,noun)
      q('.lab-wait').textContent=delayText(mark.delay)
      const exact=s.cost.state==='cross'?(s.cost.last+s.cost.first)/2:null
      q('.lab-turn').hidden=exact==null
      if(exact!=null)q('.lab-turn').style.left=px(u(exact))+'%'
      settle(x,y,held)
      buttons.forEach(b=>{const c=grid.cells[+b.dataset.cell],on=c.cost===mark.cost&&c.delay===mark.delay;b.setAttribute('aria-pressed',String(on))})
      const near=Math.round(v(mark.delay))*cols+Math.round(u(mark.cost))
      buttons.forEach((b,k)=>b.tabIndex=k===near?0:-1)
    }
    draw?.()
    return s
  }
  // The marks beside the map and the results in it give way to the marker, so
  // none of them is ever half covered. Sizes are read here, after the texts.
  function settle(x,y,held){
    const w=cells.clientWidth/cols,h=cells.clientHeight/rows
    if(!(w>0&&h>0))return
    // In narrow columns the gutter's bps serves the block too, so its neighbours keep their numbers.
    q('.lab-block').textContent=w<90?mark.cost.toFixed(1):costText(mark.cost)
    const block=q('.lab-block'),wait=q('.lab-wait'),mx=x/100*w*cols,my=y/100*h*rows,r=w<60?7:10,span=cells.clientWidth
    const at=Math.max(-20,Math.min(span+20-block.offsetWidth,mx-block.offsetWidth/2))
    block.style.left=at+'px'
    wait.style.top=my+'px'
    // The post rises from the block to the dot; a delay between two rows gets one from its own mark.
    const post=q('.lab-post'),across=q('.lab-post.across')
    post.style.left=mx+'px'
    post.style.top=(held?(Math.floor(my/h)+1)*h:my)+'px'
    across.hidden=grid.rows.includes(mark.delay)
    across.style.top=my+'px'
    across.style.width=mx+'px'
    q('.lab-costs').querySelectorAll('span').forEach((n,i)=>{const c=(i+.5)*w;n.style.color=c>at-9&&c<at+block.offsetWidth+9?'transparent':''})
    root.querySelectorAll('.lab-delays>span').forEach((n,j)=>{n.style.visibility=Math.abs((j+.5)*h-my)<24?'hidden':''})
    // The marker, and the ring that keeps the costs in use while another test is on.
    const printed=(cost,delay)=>grid.cells.some(c=>c.cost===cost&&c.delay===delay)
    const dots=[...held?[]:[[mx,my]],...use.cost===mark.cost&&use.delay===mark.delay||printed(use.cost,use.delay)?[]:[[(u(use.cost)+.5)*w,(v(use.delay)+.5)*h]]]
    buttons.forEach((b,k)=>{
      const cx=(k%cols+.5)*w,cy=(Math.floor(k/cols)+.5)*h,half=b.firstElementChild.offsetWidth/2,reach=half+r+1
      // Its own place if that is clear of every mark, else sideways while it stays inside its cell, else down or up.
      const clear=([x,y])=>dots.every(p=>Math.abs(cx+x-p[0])>=reach-.1||Math.abs(cy+y-p[1])>=r+8.9)
      const ways=dots.flatMap(([px])=>[[px+reach-cx,0],[px-reach-cx,0]]).filter(([x])=>Math.abs(x)<=w/2-half)
      const steps=dots.flatMap(([,py])=>[[0,py+r+9-cy],[0,py-r-9-cy]]).sort((m,n)=>Math.abs(m[1])-Math.abs(n[1]))
      const [x,y]=[[0,0],...ways,...steps].find(clear)??[0,0]
      b.firstElementChild.style.transform=x||y?`translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`:''
    })
  }
  // The map is rebuilt on every render and leaves with a switch to 3D, so an old watcher must stop.
  watch?.disconnect()
  if(cells){watch=new ResizeObserver(()=>cells.isConnected&&ready&&refresh(true));watch.observe(cells)}
  function pick(cost,delay){
    const c=quantize(Math.min(most,Math.max(0,cost))),d=Math.min(longest,Math.max(0,delay))
    if(c===mark.cost&&d===mark.delay)return
    mark.cost=c;mark.delay=d
    refresh()
  }
  const cell=k=>pick(grid.cells[k].cost,grid.cells[k].delay)
  const take=from=>{if(!commit.disabled)apply({...r.settings,[axis]:mark.cost,delay:mark.delay},from)}
  if(stage){
    draw=connectSpace(stage,{tools:q('.space-tools'),state:ctx.views.surface,select:cell,pad:{top:34,right:84},
      paint:view=>surfaceScene(view,grid,{u:u(mark.cost),v:v(mark.delay),avg:read.at(mark.cost,mark.delay).avg},range,{unit:'bps',wait}),
      move:dir=>pick(dir==='Home'?0:dir==='End'?most:mark.cost+({ArrowRight:.5,ArrowLeft:-.5}[dir]??0),mark.delay+({ArrowUp:rowStep,ArrowDown:-rowStep}[dir]??0))})
    stage.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();take('lab-probe')}})
  }
  if(cells){
    // A press on a cell picks that scenario. A drag sets the exact cost under
    // the pointer; a finger only takes over once it moves sideways, so the
    // page still scrolls.
    let grip=null,dragged=false
    cells.onpointerdown=event=>{
      if(!event.isPrimary||event.button>0)return
      dragged=false
      grip={id:event.pointerId,x:event.clientX,y:event.clientY,from:{...mark}}
    }
    cells.onpointermove=event=>{
      if(grip?.id!==event.pointerId)return
      if(!dragged){
        const dx=Math.abs(event.clientX-grip.x),dy=Math.abs(event.clientY-grip.y)
        if(Math.max(dx,dy)<6||(event.pointerType==='touch'&&dx<=dy))return
        dragged=true
        cells.setPointerCapture(event.pointerId)
        live.setAttribute('aria-live','off')
      }
      const b=cells.getBoundingClientRect()
      pick(((event.clientX-b.left)/b.width*cols-.5)*colStep,grid.rows[Math.min(rows-1,Math.max(0,Math.floor((event.clientY-b.top)/b.height*rows)))])
    }
    const end=event=>{
      if(grip?.id!==event.pointerId)return
      if(event.type==='pointercancel'&&dragged)pick(grip.from.cost,grip.from.delay)
      grip=null
      live.setAttribute('aria-live','polite')
    }
    cells.onpointerup=cells.onpointercancel=end
    cells.onclick=event=>{
      const b=event.target.closest('[data-cell]')
      if(b&&!(dragged&&event.detail))cell(+b.dataset.cell)
      dragged=false
    }
    cells.onkeydown=event=>{
      const k=buttons.indexOf(event.target)
      if(k<0||!/^(Arrow|Home$|End$)/.test(event.key))return
      event.preventDefault()
      const i=k%cols,j=Math.floor(k/cols)
      const [ni,nj]={ArrowLeft:[i-1,j],ArrowRight:[i+1,j],ArrowUp:[i,j-1],ArrowDown:[i,j+1],Home:[0,j],End:[cols-1,j]}[event.key]
      const next=Math.min(rows-1,Math.max(0,nj))*cols+Math.min(cols-1,Math.max(0,ni))
      cell(next)
      buttons[next].focus()
    }
  }
  costInput.oninput=()=>pick(+costInput.value,mark.delay)
  waitInput.oninput=()=>pick(mark.cost,+waitInput.value)
  commit.onclick=()=>take('lab-apply')
  const mode=value=>{
    ctx.depth.surface=value
    mountLandscape(ctx,r,apply)
    document.querySelector(value?'[data-volume]':'[data-flat]')?.focus({preventScroll:true})
  }
  if(!ctx.lite){q('[data-flat]').onclick=()=>mode(false);q('[data-volume]').onclick=()=>mode(true)}
  refresh()
  if(!kept)ctx.scenarioIndex=null
}

export function landscapeSlot(){
  return '<div id="cost-surface" class="lab-desk"></div>'
}
