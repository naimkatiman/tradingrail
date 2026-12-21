import { signalScene } from './signals-scene.js'
import { signalModel, exitAt, exitMoney, heldReading } from './signals-shape.js'
import { states } from './proof-view.js'
import { breakEven, depthRows } from './signals-even.js'
import { multiple, day, time } from './ui.js'

// SignalProof stage controller. The model, its labels and its selection
// outlive a re-render: a cost change or a chart switch reuses them, so the
// stand morphs instead of being rebuilt. One selection (an exit index from 1
// to n) drives the tag, the chip, the slider value and the model.
let live=null
// The landscape phone layout of signals-stage.css.
const SIDEWAYS='(max-height:610px) and (orientation:landscape)'
// The phone layout, where the first screen hides the selected exit until one is picked.
const PHONE='(max-width:699px)'
// Under this width the stand has no right column: the cost control sits in the bar and the exit groups in a row under the lane.
const STACKED='(max-width:999px)'

// The stacked and landscape-phone layouts, as one query list made once.
let rowQuery=null
export const rowList=(media=q=>globalThis.matchMedia(q))=>rowQuery||(rowQuery=media(STACKED+','+SIDEWAYS))

// Up to four exit groups (target, stop, time and one other), one button each.
const GROUPS=4
function labels(world){
  const make=(name,style,quiet=true,into=world)=>{
    const node=document.createElement(name)
    node.className=style+' sp-pin'
    if(quiet)node.setAttribute('aria-hidden','true')
    into.append(node)
    return node
  }
  const tag=make('button','sp-tag',false)
  tag.type='button';tag.tabIndex=-1
  // The exit groups sit in one labelled group; each button rides its own row.
  const group=document.createElement('div')
  group.className='sp-kinds'
  group.setAttribute('role','group');group.setAttribute('aria-label','Result after costs by how the trades closed')
  world.append(group)
  const kinds=Array.from({length:GROUPS},()=>{const node=make('button','sp-kind',false,group);node.type='button';node.hidden=true;return node})
  const knob=make('div','sp-knob',false)
  // Each row of the lane carries its group's swatch at its left end, so the
  // rows read without the buttons.
  const rows=Array.from({length:GROUPS},()=>{const node=make('i','sp-row');node.hidden=true;node.append(document.createElement('i'));return node})
  return {tag,group,kinds,knob,rows,relay:[tag,...kinds]}
}

const stamp=t=>day(t)+' · '+time(t)
const toneOf=v=>v>0?'gain':v<0?'loss':'flat'
const signed=v=>'<b class="tone" data-tone="'+toneOf(v)+'">'+multiple(v)+'</b>'

function exit(i){
  const {points,model}=live.now
  return i>0&&i<=model.n?points[i]:null
}
// The selected exit, in words, for the tag, the chip and screen readers.
function words(i){
  const p=exit(i),{model}=live.now
  if(!p)return null
  const o=p.order,v=o?.net??0,state=states[o?.state]||''
  // The trade's own cost, so the cost is read on one exit as well as on the total.
  return {what:'Closed '+stamp(p.t)+' · exit '+i+' of '+model.n,value:multiple(v)+(state?' · '+state.toLowerCase():''),
    money:exitMoney(p,i,model.n,model.draw,multiple),sign:v,state,v}
}

function write(i){
  const {tag,kinds}=live.targets,w=words(i)
  // The selected exit's group button is ringed, so the lane, the row and its total read as one.
  const key=w?live.now.model.kind[i-1]:null
  for(const node of kinds)node.classList.toggle('sp-here',!!key&&node.dataset.kind===key)
  if(!w){tag.innerHTML='';return}
  // The one reading of the selected exit stands on its hairline: when it
  // closed, its result and how, its cost and where the run stood. A phone's
  // flag keeps the result and how it closed; the headline above reads the
  // run while a finger holds it. The ridge and the lane are drawn at exits,
  // so the reading names the close (the ledger lists the signal time).
  tag.innerHTML='<span class="sp-tag-what">'+w.what+'</span><span class="sp-tag-value">'+signed(w.v)+(w.state?'<em>'+w.state.toLowerCase()+'</em>':'')+'</span>'+
    (w.money?'<span class="sp-tag-money">'+w.money+'</span>':'')
  tag.setAttribute('aria-label','Open exit '+i+': '+[w.what,w.value,w.money].filter(Boolean).join(', '))
  if(live.following)follow(i)
}

// While a finger holds the run on a phone, the headline reads where the run
// stood at that exit: the result after costs, which exit, how many trades
// that covers, and the same terms as the whole history (the worst losing
// streak so far on the drawdown chart). The comparison beside it is whole
// history, so it steps aside (signals-stage.css .sp-following). All of it
// returns to the whole history on release.
function follow(i){
  const {board,model}=live.now,result=board.querySelector('.sp-result')
  if(!result||!model.n)return
  if(!live.saved||live.saved.node!==result)live.saved={node:result,html:result.innerHTML,tone:result.className,scope:result.querySelector('.sp-scope')?.textContent||''}
  const w=words(i)
  followInto(result,heldReading(model,i,multiple,live.saved.scope),w?w.what:'')
}
// Writes a held reading (signals-shape.js heldReading) into the headline.
export function followInto(result,held,what){
  const put=(q,text)=>{const node=result.querySelector(q);if(node&&node.textContent!==text)node.textContent=text}
  put('.sp-figure strong',held.figure)
  put('.sp-scope',held.scope)
  put('.sp-verdict',what)
  put('.sp-gross b',held.gross)
  put('.sp-spread b',held.spread)
  put('.sp-fee b',held.charges)
  put('.sp-streak b',held.streak)
  result.classList.toggle('gain',held.net>0)
  result.classList.toggle('loss',held.net<0)
}
function unfollow(){
  const saved=live?.saved
  live.following=false
  live.now.board.classList.remove('sp-following')
  if(saved&&saved.node.isConnected){saved.node.innerHTML=saved.html;saved.node.className=saved.tone}
  live.saved=null
}
// The model or the flat chart says which way the tag leans (see leanFor).
function lean({side,lift,shift=0}){
  const {tag}=live.targets,up=Math.round(lift/2)*2+'px',over=Math.round(shift)+'px'
  if(tag.dataset.lean!==side){
    tag.dataset.lean=side
    tag.classList.toggle('sp-left',side==='sp-left')
    tag.classList.toggle('sp-right',side==='sp-right')
  }
  if(tag.style.getPropertyValue('--lift')!==up)tag.style.setProperty('--lift',up)
  if(tag.style.getPropertyValue('--shift')!==over)tag.style.setProperty('--shift',over)
}
// One button per way a trade closed, with what those exits added up to.
// Pressing one picks its most telling exit and lights its marks on the lane.
function marks(){
  const {model}=live.now,{kinds,rows}=live.targets
  if(live.focus&&!model.kinds.some(g=>g.key===live.focus))live.focus=null
  const shown=model.kinds.slice(0,GROUPS)
  kinds.forEach((node,k)=>{
    const g=shown[k]
    node.hidden=!g;rows[k].hidden=!g
    if(!g){node.removeAttribute('data-kind');return}
    rows[k].firstChild.className='sp-kind-mark '+g.key
    const name=states[g.key]||'Other'
    node.dataset.kind=g.key
    node.setAttribute('aria-pressed',String(live.focus===g.key))
    node.setAttribute('aria-label',g.n+' '+name.toLowerCase()+(g.n===1?' exit':' exits')+', '+multiple(g.net)+' after costs. Show them')
    node.innerHTML='<i class="sp-kind-mark '+g.key+'" aria-hidden="true"></i><span>'+name+'</span>'+signed(g.net)
  })
  // On a phone the buttons share one row under the lane: each is offset from
  // the row's centre by the widths before it, measured once per render, so
  // the row is kept inside the screen without reading layout per frame.
  const widths=kinds.map(node=>node.hidden?0:node.offsetWidth),gap=5
  const total=widths.reduce((a,w)=>a+w,0)+gap*Math.max(0,widths.filter(Boolean).length-1)
  let at=-total/2
  kinds.forEach((node,k)=>{if(!node.hidden){node.style.setProperty('--dx',Math.round(at)+'px');at+=widths[k]+gap}})
  live.now.kindsHalf=total/2
}
function choose(key){
  const {model}=live.now,g=model.kinds.find(item=>item.key===key)
  if(!g)return
  live.focus=live.focus===key?null:key
  for(const node of live.targets.kinds)node.setAttribute('aria-pressed',String(!!live.focus&&node.dataset.kind===live.focus))
  live.scene.focus(live.focus)
  if(live.focus){if(!live.touched)touched();handlers.select(g.pick+1)}
}
// The first pick: the hairline, the flag, the reading and the trade's plan appear.
// Until then the first screen is the whole history and nothing else.
function touched(){
  live.touched=true
  live.now.board.classList.add('sp-touched')
  live.scene.reveal()
}

const handlers={
  current:()=>live?.now.selected||0,
  select(i){
    const {model,selection}=live.now
    const at=Math.max(1,Math.min(model.n,i))
    if(!model.n||at===live.now.selected)return
    live.now.selected=at
    selection.id=exit(at).id
    write(at)
    live.scene.point(at)
  },
  read(){const w=words(live?.now.selected);return w&&{what:w.what,value:w.value,money:w.money,sign:w.sign}},
  // A press on the run starts and ends a reading. On a phone the headline
  // follows the held exit and returns to the whole history 1.2 s after release.
  quiet(on){
    if(!live)return
    clearTimeout(live.reading)
    // A phone shows the tag once the trader has picked an exit; the first screen leads with the totals.
    if(on&&!live.touched)touched()
    if(on){
      // A phone's headline reads the held exit; a wide screen's reading stands on the hairline.
      if(handlers.small(matchMedia(PHONE).matches)&&!live.following){
        live.following=true
        live.now.board.classList.add('sp-following')
        follow(live.now.selected)
      }
    }
    else live.reading=setTimeout(()=>{if(live?.following)unfollow()},1200)
  },
  // A mouse over the run selects what it points at, as a finger does when it slides.
  hover(p,event){
    if(p===null||!live?.now.model.n)return
    const band=live.now.band
    const y=event?event.clientY-live.world.getBoundingClientRect().top:NaN
    if(band&&(y<band[0]||y>band[1]))return
    if(!live.touched)touched()
    handlers.select(exitAt(p,live.now.model.n))
  },
  inspect(){
    const p=exit(live?.now.selected)
    if(p&&live.now.openRow)live.now.openRow(p.id)
  },
  // Room the headline and the bar claim, so the stand never sits under them.
  // Read only when the camera rests are worked out, never while scrubbing.
  inset(size,compact,exploring){
    if(exploring)return {top:compact?132:96,bottom:118,left:compact?40:80,right:compact?16:80}
    const board=live?.now.board,host=board?.querySelector('.plot')
    if(!host)return {top:200,bottom:140,left:40,right:20}
    const base=host.getBoundingClientRect(),head=board.querySelector('.sp-head').getBoundingClientRect(),bar=board.querySelector('.sp-bar').getBoundingClientRect()
    live.now.roof=roof(board,base)
    // A landscape phone keeps the answer and the bar in a left column and the stand to its right.
    live.now.sideways=matchMedia(SIDEWAYS).matches
    if(live.now.sideways){
      live.now.band=null
      // The exit groups' row is wider than the stand: it keeps right of the bar.
      live.now.lead=bar.right-base.left+14
      return {top:92,bottom:100,left:Math.max(head.right,bar.right)-base.left+46,right:112}
    }
    // The exit groups hang under the lane, so the room below keeps them clear of the bar.
    // On a short phone the ridge's high end needs room above it for the tag.
    const top=Math.max(90,head.bottom-base.top+(compact?(size.height<720?30:10):34))
    const above=Math.min(bar.top,board.querySelector('.sp-honest').getBoundingClientRect().top)
    // A phone adds the group row under the lane, a stacked screen the dates and
    // the group row, a wide screen only the dates.
    const row=handlers.row(compact)
    const bottom=Math.max(60,base.top+size.height-above+(compact||row?62:30))
    // The levels print on the stand's own left margin and a wide screen's
    // cost card and exit groups on its right column, so the stand runs close
    // to the screen's edges. A phone's cost control sits in the bar.
    const inset=compact?{top,bottom,left:8,right:10}:{top,bottom,left:Math.max(40,size.width*.03),right:Math.max(40,size.width*.03)}
    live.now.band=[top-40,size.height-bottom+40]
    // A phone's group row centres on the screen, not on the stand (its left and right insets differ).
    live.world.style.setProperty('--kinds-shift',row?Math.round((inset.right-inset.left)/2)+'px':'0px')
    return inset
  },
  // The highest the flag's foot may sit for a flag from a to b: the flag
  // stays under the top bar, and under the headline where it would meet it.
  roof:(small,a=-Infinity,b=Infinity)=>{
    // A landscape phone's top bar ends at about 54 px. A wide screen's tag is a
    // three-line card (signals-shape.js TAG.wide), a phone's a one-line pill.
    const tall=small?48:96,bar=(live?.now.sideways?58:small?64:72)+tall,head=live?.now.roof
    return head&&a<head[1]&&b>head[0]?Math.max(bar,head[2]+tall):bar
  },
  lean:place=>{if(live)lean(place)},
  // The cost control sits in the bar (phone, stacked, Lite, drawdown), not on the stand.
  docked:()=>!!live?.now.board.classList.contains('sp-docked'),
  // A short landscape screen uses the phone's two-line tag and ring handle.
  small:phone=>phone||!!live?.now.sideways,
  // Under 1000 px (and on a landscape phone) the exit groups share one row under the lane.
  // Asked on every drawn frame, so it reads one kept query list, never a new one.
  row:phone=>phone||rowList().matches,
  // A phone's first screen leads with the totals: the selected exit is drawn once one is picked.
  veiled:()=>!!live&&!live.touched,
  // Half the width of the exit-group row, to keep it inside the screen.
  half:()=>live?.now.kindsHalf||0,
  // A landscape phone's Explore button sits right of the exit groups' row.
  aside:()=>live?.now.sideways?128:0,
  lead:()=>live?.now.sideways?live.now.lead||0:0,
  flat(on){
    if(!live)return
    live.now.board.classList.toggle('sp-flat',on)
    dock()
  },
  // Another view took the renderer: forget this stand so a return builds a new one.
  gone:()=>gone(),
  // The bar the 3D button docks in, and the button itself once the kit made it
  // (null when the stand went flat): a render brings a new bar, and the button moves into it.
  bar:()=>live?.now.board.querySelector('.sp-bar')||null,
  explored(button){if(live)live.explore=button}
}

// What the headline covers, for the tag: its words, and the comparison when
// one shows, as [left, right, bottom] in the stage's pixels. Read when the
// page renders or resizes, never per frame.
function roof(board,base){
  const words=[board.querySelector('.sp-result'),board.querySelector('.sp-compare .compare-net:not(.idle)')].filter(Boolean).map(node=>node.getBoundingClientRect()).filter(r=>r.width)
  return words.length?[Math.min(...words.map(r=>r.left))-base.left,Math.max(...words.map(r=>r.right))-base.left,Math.max(...words.map(r=>r.bottom))-base.top]:null
}

function sheets(board){
  const all=Array.from(board.querySelectorAll('details'))
  for(const sheet of all)sheet.ontoggle=()=>{
    if(sheet.open)for(const other of all)if(other!==sheet)other.open=false
    board.classList.toggle('sp-open',all.some(item=>item.open))
  }
}
// One listener for the page: a press outside an open sheet closes it, and
// Escape closes it with focus back on its summary wherever focus is.
let watching=false
function outside(event){
  for(const sheet of document.querySelectorAll('.sp-stage details[open]'))if(!sheet.contains(event.target))sheet.open=false
}
function escape(event){
  if(event.key!=='Escape')return
  const open=document.querySelector('.sp-stage details[open]')
  if(!open||document.querySelector('dialog[open]'))return
  event.stopPropagation()
  open.open=false
  open.querySelector('summary').focus({preventScroll:true})
}

// costs: {market, signals, costs}, the replay behind the ridges in depth: the
// same sweep the handle's break-even words come from (signals-even.js).
export function signalStage(node,data,openRow,lite,selection,costs=null){
  const board=node.closest('.sp-stage')
  if(!board)return
  let world=node.parentElement
  if(live&&live.world!==world){
    if(live.lite===lite&&live.world.isConnected===false){world.replaceWith(live.world);world=live.world}
    else gone()
  }
  const points=data.points,draw=data.lines.length===1
  const sweep=!draw&&costs&&points.length>1?breakEven(costs.market,costs.signals,costs.costs):null
  const model=signalModel(points,draw,depthRows(sweep))
  // Where the chosen cost stands among the sampled steps.
  if(model.depth)model.chosen=costs.costs[model.depth.axis]
  if(!live){
    const targets=labels(world)
    live={world,lite,targets,now:{points,model,board,openRow,selection,selected:0,band:null},scene:null}
    live.scene=signalScene(world.querySelector('.plot'),lite,targets,handlers)
    targets.tag.onclick=()=>handlers.inspect()
    targets.group.onclick=event=>{const node=event.target.closest('.sp-kind');if(node?.dataset.kind)choose(node.dataset.kind)}
  }
  if(!watching){
    watching=true
    document.addEventListener('pointerdown',outside,true)
    document.addEventListener('keydown',escape,true)
  }
  const host=live.world.querySelector('.plot'),{scene,targets}=live
  const known=selection?.id==null?-1:points.findIndex((p,i)=>i&&p.id===selection.id)
  const fresh=live.now.points.length!==points.length||live.now.model.draw!==draw
  const keep=live.now.selected
  live.now={points,model,board,openRow,selection,selected:0,band:live.now.band,lead:live.now.lead,roof:null,sideways:matchMedia(SIDEWAYS).matches}
  live.now.roof=roof(board,live.world.querySelector('.plot').getBoundingClientRect())
  const n=model.n
  board.classList.toggle('sp-empty',!n)
  board.classList.toggle('sp-flat',!host.classList.contains('sp-live'))
  board.classList.toggle('sp-touched',!!live.touched)
  // A render replaces the headline: a held reading starts again from the whole history.
  clearTimeout(live.reading);live.following=false;live.saved=null
  if(!live.narrow){
    // Crossing the phone width moves the cost control between the stand and the bar.
    live.narrow=rowList()
    live.narrow.onchange=()=>{if(live)dock()}
  }
  dock()
  // The 3D button is the bar's last control; a render replaced the bar it sat in.
  const bar=board.querySelector('.sp-bar')
  if(live.explore&&bar&&live.explore.parentElement!==bar)carry(live.explore,bar)
  // A new run (another file, the other chart) starts without a group lit.
  if(fresh)live.focus=null
  marks()
  scene.focus(live.focus)
  scene.set(model)
  const at=!n?0:known>0?known:!fresh&&keep>0&&keep<=n?keep:n
  live.now.selected=0
  if(at)handlers.select(at)
  else{scene.point(0);write(0)}
  scene.synced()
  host.onkeydown=event=>{
    if(event.key!=='Enter'||!live.now.selected)return
    // The dialog opens on keydown, so the key's default must not reach the button it focuses.
    event.preventDefault()
    if(!event.repeat)handlers.inspect()
  }
  sheets(board)
}

// The cost handle rides the amber layer when there is one to ride; otherwise
// (flat drawing, no exits, the drawdown chart) it docks in the bar.
function dock(){
  const {board,model}=live.now,{knob}=live.targets
  const host=live.world.querySelector('.plot'),slot=board.querySelector('.sp-dock-slot')
  // A re-render brings a fresh handle in the bar's slot; the one the knob
  // carried from before is stale (its value and its id would be doubled).
  const fresh=slot?.querySelector('.sp-handle')
  if(fresh)for(const old of knob.querySelectorAll('.sp-handle'))old.remove()
  const handle=fresh||knob.querySelector('.sp-handle')
  // A phone keeps it in the bar: on the run's end it covered the newest exits where a thumb scrubs.
  const docked=!host.classList.contains('sp-live')||!model.n||model.draw||!!live.narrow?.matches
  board.classList.toggle('sp-docked',docked)
  if(!handle)return
  carry(handle,docked?slot:knob)
}
// Moves a node into a new parent. A move drops focus to the page, so a
// control focused inside it (the spread slider, its − and +) gets it back.
export function carry(node,into){
  if(!into||node.parentElement===into)return
  const active=node.ownerDocument?.activeElement,held=active&&active!==node.ownerDocument.body&&node.contains(active)?active:null
  into.append(node)
  if(held&&held.ownerDocument.activeElement!==held)held.focus({preventScroll:true})
}

function gone(){
  const old=live
  live=null
  if(old){clearTimeout(old.reading);if(old.narrow)old.narrow.onchange=null}
  old?.scene.destroy()
  old?.world.querySelectorAll('.sp-pin,.sp-kinds').forEach(node=>node.remove())
}
