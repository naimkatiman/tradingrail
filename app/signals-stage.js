import { signalChart } from './signals-flat.js'
import { costPicture } from './signals-cost.js'
import { breakEven } from './signals-even.js'
import { spreadLevels, levelScene } from './signals-space.js'
import { connectSpace } from './space.js'
import { signalModel, heldReading } from './signals-shape.js'
import { states } from './proof-view.js'
import { multiple, day, time, tone, icon } from './ui.js'

// The chart controller. One selection (an exit from 1 to n, kept by its signal
// ID across cost changes) drives the hairline, the exit reader and the slider
// value. The chart itself is drawn by signals-flat.js or, in 3D, by
// signals-space.js.
let live=null
const stamp=t=>day(t)+' · '+time(t)
const signed=v=>'<b class="'+tone(v)+'">'+multiple(v)+'</b>'

// The selected exit in words: the trade itself, then where the run stood.
export function exitWords(points,model,i){
  const p=i>0&&i<=model.n?points[i]:null
  if(!p)return null
  const o=p.order,run=heldReading(model,i,multiple,model.n+' trades'),state=states[o?.state]||''
  return {id:p.id,when:stamp(p.t),state,net:o?.net??0,cost:Number.isFinite(o?.cost)?-o.cost:NaN,run,
    said:'Exit '+i+' of '+model.n+', '+stamp(p.t)+', '+state.toLowerCase()+' '+multiple(o?.net??0)+(model.draw?', worst losing streak so far '+run.streak:', running after costs '+run.figure)}
}

function write(i){
  const {board,points,model}=live,w=exitWords(points,model,i),line=board.querySelector('.sp-exit'),total=board.querySelector('.sp-run')
  if(!line||!w)return w
  line.innerHTML='<span>Exit <b>'+i+'</b> of '+model.n+'</span><span>'+w.when+' UTC</span><span>'+w.state+' '+signed(w.net)+'</span>'+(Number.isFinite(w.cost)?'<span>Cost <b>'+multiple(w.cost)+'</b></span>':'')
  total.innerHTML=model.draw?'<span>Below the high '+signed(model.net[i])+'</span><span>Worst losing streak so far <b>'+w.run.streak+'</b></span>':
    '<span>Run to here</span><span>Before costs <b>'+w.run.gross+'</b></span><span>Spread <b>'+w.run.spread+'</b></span><span>Fee + slippage <b>'+w.run.charges+'</b></span><span>After costs '+signed(model.net[i])+'</span>'
  for(const b of board.querySelectorAll('[data-exit]')){const next=i+Number(b.dataset.exit);b.disabled=next<1||next>model.n}
  board.querySelector('.sp-open').setAttribute('aria-label','Inspect exit '+i+', '+w.id)
  for(const node of board.querySelectorAll('.sp-kind'))node.classList.toggle('here',node.dataset.kind===model.kind[i-1])
  return w
}

function select(i){
  const {model,points,selection}=live,at=Math.max(1,Math.min(model.n,i))
  if(!model.n)return
  live.selected=at
  selection.id=points[at].id
  live.chart.point(at,write(at)?.said)
}

// One button per way a trade closed, with what those exits added up to.
// Pressing one lights its trades and picks the most telling of them.
function kinds(){
  const {board,model}=live,row=board.querySelector('.sp-kinds')
  row.innerHTML=model.kinds.map(g=>{
    const name=states[g.key]||'Other'
    return `<button type="button" class="sp-kind" data-kind="${g.key}" aria-pressed="false" aria-label="${g.n} ${name.toLowerCase()} ${g.n===1?'exit':'exits'}, ${multiple(g.net)} after costs. Show them"><span>${name} <small>${g.n}</small></span>${signed(g.net)}</button>`
  }).join('')
  row.onclick=event=>{
    const node=event.target.closest('.sp-kind')
    if(!node)return
    const key=live.lit===node.dataset.kind?null:node.dataset.kind
    live.lit=key
    for(const b of row.children)b.setAttribute('aria-pressed',String(b.dataset.kind===key))
    live.chart.focus(key)
    if(key)select(model.kinds.find(g=>g.key===key).pick+1)
  }
}

export function signalStage(node,data,openRow,options,selection){
  const board=node.closest('.sp-stage')
  if(!board)return
  if(options.mode==='spread'){
    // One picture lives through a drag, so the pointer that moves the cost keeps it.
    if(live?.host!==node){release();live=costPicture(node,{move:options.move})}
    const even=breakEven(options.market,options.inputs,options.costs),axis=even.axis
    return live.set({even,axis,cells:even.cells??[],moved:options.costs[axis],max:axis==='spread'?20:10,net:options.summary.net,gross:options.summary.gross})
  }
  release()
  if(options.mode==='3d')return space(node,board,options)
  const points=data.points,model=signalModel(points,data.lines.length===1)
  const known=selection.id==null?-1:points.findIndex((p,i)=>i&&p.id===selection.id)
  const probe=board.querySelector('.sp-probe')
  live={board,points,model,selection,selected:0,lit:null,chart:null}
  live.chart=signalChart(node,{},{current:()=>live?.selected||0,select,
    // While a finger or key scrubs, only the settled reading is spoken.
    quiet(on){probe.setAttribute('aria-live',on?'off':'polite')}})
  kinds()
  live.chart.set(model)
  if(model.n)select(known>0?known:model.n)
  const inspect=()=>{if(live?.selected)openRow(points[live.selected].id)}
  board.querySelector('.sp-open').onclick=inspect
  for(const b of board.querySelectorAll('[data-exit]'))b.onclick=()=>{
    select(live.selected+Number(b.dataset.exit))
    if(b.disabled)node.focus({preventScroll:true})
  }
  node.onkeydown=event=>{
    if(event.key!=='Enter'||!live?.selected)return
    // The dialog opens on keydown, so the key's default must not reach the button it focuses.
    event.preventDefault()
    if(!event.repeat)inspect()
  }
}

// 3D by spread: the same history replayed at each cost level, one curve behind
// another. Choosing a curve reads it; Use puts its cost into the panel.
function space(node,board,{market,inputs,costs,state,use}){
  const {axis,levels,unit}=spreadLevels(market,inputs,costs),out=board.querySelector('.sp-level')
  const now=levels.findIndex(l=>l.now)
  let at=levels.findIndex(l=>l.level===state.level)
  if(at<0)at=now
  let draw=null
  function read(i){
    at=Math.max(0,Math.min(levels.length-1,i))
    const l=levels[at]
    state.level=l.level
    out.innerHTML=`<p><span>${axis==='spread'?'Spread':'Slippage'} <b>${l.level} ${unit}</b>${l.now?' in use':''}</span><span>Before costs <b>${multiple(l.gross)}</b></span><span>After costs ${signed(l.net)}</span></p>
      <div class="sp-steps"><button type="button" class="step" data-level="-1" aria-label="Lower ${axis==='spread'?'spread':'slippage'} curve" ${at?'':'disabled'}>${icon('left',16)}</button><button type="button" class="step" data-level="1" aria-label="Higher ${axis==='spread'?'spread':'slippage'} curve" ${at<levels.length-1?'':'disabled'}>${icon('right',16)}</button>
      <button type="button" class="btn" data-use ${l.now?'disabled':''}>Use ${l.level} ${unit}</button></div>`
    node.setAttribute('aria-label','Result after costs at '+levels.length+' cost levels. '+l.level+' '+unit+', '+multiple(l.net)+'. Arrow keys choose a level.')
    for(const b of out.querySelectorAll('[data-level]'))b.onclick=()=>{const d=Number(b.dataset.level);read(at+d);draw();(out.querySelector('[data-level="'+d+'"]:enabled')||node).focus({preventScroll:true})}
    out.querySelector('[data-use]').onclick=()=>use(axis,l.level)
  }
  read(at)
  draw=connectSpace(node,{tools:board.querySelector('.space-tools'),state,paint:view=>levelScene(view,levels,at,unit),pad:{top:26,left:58,right:80},
    select:i=>{read(i);draw()},move:key=>{read(key==='Home'?0:key==='End'?levels.length-1:at+(key==='ArrowRight'||key==='ArrowUp'?1:-1));draw()}})
}

function release(){
  live?.chart?.destroy()
  live?.destroy?.()
  live=null
}
export const releaseSignals=release
