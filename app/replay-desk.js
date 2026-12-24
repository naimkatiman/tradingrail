import { replay, ending } from './desk.js'
import { deskModel, fromStop, fromTarget, levelLines, levelR, trial, STOP, REWARD } from './replay-model.js'
import { flatDesk } from './replay-flat.js'
import { states } from './proof-view.js'
import { exact, multiple, escape, mirror } from './ui.js'

// Attributes the running desk owns. Everything else follows the markup.
const OWN=new Set(['style','data-drag','data-scrub','data-hover','data-trial'])
// Swap the tagged parts of the desk in place. The chart and the focused
// control stay mounted.
function sync(root,html){
  const fresh=document.createElement('template')
  fresh.innerHTML=html
  for(const next of fresh.content.querySelectorAll('[data-rp],[data-rpa]')){
    const whole=next.hasAttribute('data-rp'),name=whole?'data-rp':'data-rpa'
    const pick='['+name+'="'+next.getAttribute(name)+'"]'
    const live=root.matches(pick)?root:root.querySelector(pick)
    if(!live)continue
    for(const {name:key,value} of next.attributes)if(!OWN.has(key)&&live.getAttribute(key)!==value)live.setAttribute(key,value)
    for(const {name:key} of Array.from(live.attributes))if(!OWN.has(key)&&!next.hasAttribute(key))live.removeAttribute(key)
    if(whole&&live.innerHTML!==next.innerHTML)live.innerHTML=next.innerHTML
  }
}
const signed=(show,n)=>(n>0?'+':n<0?'-':'')+show(Math.abs(n))
const polar=n=>n>0?'gain':n<0?'loss':'flat'
// How a tried plan ended, in plain words with its result in R.
export const outcome=t=>t.entry==null?states[t.state]:t.open?'Still open '+multiple(t.net):ending(t)+' '+multiple(t.net)

export function mountDesk(el,ctx,first){
  const board=el.querySelector('.rp-stage')
  const q=s=>board.querySelector(s)
  const host=q('.rp-scene'),say=q('.rp-say')
  const targets={
    ticks:Array.from(board.querySelectorAll('.rp-tick')),times:Array.from(board.querySelectorAll('.rp-time')),
    tag:q('.rp-tag'),now:q('.rp-now'),entry:q('.rp-entry'),exit:q('.rp-exit'),wasTarget:q('.rp-was-target'),wasStop:q('.rp-was-stop'),tryTarget:q('.rp-try-target'),tryStop:q('.rp-try-stop'),hidden:q('.rp-hidden'),hint:q('.rp-hint'),
    stop:q('.rp-stop'),target:q('.rp-target'),result:q('.rp-result'),host
  }
  // An upright phone draws fewest and widest candles; a phone on its side,
  // with a short wide board, a middle count so candles keep their shape.
  const upright=matchMedia('(max-width:699px)'),side=matchMedia('(max-height:610px) and (orientation:landscape)')
  const narrow={get matches(){return upright.matches?true:side.matches?'short':false}}
  const clock=t=>exact(t).replace('.000','').slice(11,-4).replace(/:00$/,'')
  let r=first,model=null,hold=null,pinned=null,hovered=-1,quiet=false,tried=null,trying=false,seen={count:first.history.length,open:Boolean(first.position)}
  const current=()=>pinned==null?-1:model.points.findIndex(p=>p.t===pinned)
  const handlers={
    // The scrub, the keys and a tap all select a candle. Selecting from them
    // drops any mouse hover, so the tag never names one candle over another.
    select(i){
      const p=model.points[i]
      pinned=p?p.t:null
      hovered=-1
      board.removeAttribute('data-hover')
      scene.pick(p?i:-1,read())
      tag()
    },
    current,
    hover(i){hovered=i;board.toggleAttribute('data-hover',i>=0);tag()},
    quiet(on){quiet=on;board.toggleAttribute('data-scrub',on);if(on)say.textContent='';tag()}
  }
  // The inspected candle in words, for the slider's own value.
  function read(){
    const p=model?.points[current()]
    if(!p)return ''
    const t=trial(ctx,r,model,current())
    // An earlier candle reads as the plan tried from its close; the newest
    // as the candle itself.
    return t?(t.dir===1?'If bought at ':'If sold at ')+clock(p.t)+', '+model.show(p.c)+': '+outcome(t):
      clock(p.t)+', now. Open '+model.show(p.o)+', high '+model.show(p.h)+', low '+model.show(p.l)+', close '+model.show(p.c)
  }
  const scene=flatDesk(host,targets,handlers)

  // The tag over the inspected candle (hover first, else the selection): the
  // plan tried from its close and how it ended, from revealed candles only.
  function tag(){
    const i=hovered>=0?hovered:current(),p=model?.points[i]
    const node=targets.tag
    // The hint that the past answers what-ifs goes once a candle has been tried.
    if(p&&targets.hint&&!targets.hint.hidden){targets.hint.hidden=true;scene.measure()}
    const t=p?trial(ctx,r,model,i):null
    const live=Boolean(t)&&(quiet||hovered>=0)
    if(live!==trying||t!==tried&&JSON.stringify(t)!==JSON.stringify(tried)){tried=t;trying=live;tryLevels(t);scene.trial(t,live);scene.measure();board.toggleAttribute('data-trial',Boolean(t))}
    if(!p){if(node.dataset.on){delete node.dataset.on;node.textContent=''}return}
    const text=t?'<span>'+(t.dir===1?'If bought at ':'If sold at ')+clock(p.t)+'</span><b class="tone" data-tone="'+polar(t.net??0)+'">'+escape(outcome(t))+'</b>':
      '<span>'+clock(p.t)+' · now</span><b class="tone" data-tone="'+polar(p.c-p.o)+'">'+model.show(p.c)+'</b>'
    if(node.innerHTML!==text){node.innerHTML=text;node.dataset.on='1';scene.measure()}
  }
  // The tried plan's own stop and target, named on the rail at their levels
  // while it is on the board; its R is measured from its fill in the unit
  // it is scored in.
  function tryLevels(t){
    const trade=t?{...t,planned:t.plan}:null
    for(const [kind,name] of [['target','Target'],['stop','Stop']]){
      const node=targets['try'+kind[0].toUpperCase()+kind.slice(1)]
      if(!node)continue
      // A level past the scale stands at its edge, pointing the way it lies.
      const value=t?.[kind],on=Number.isFinite(value),off=!on?'':value>model.max?'up':value<model.min?'down':''
      node.hidden=!on
      if(off)node.dataset.off=off;else delete node.dataset.off
      if(!on){node.innerHTML='';continue}
      const r=levelR(trade,value),hit=!t.open&&t.state===kind
      node.innerHTML='<i></i><span>'+name+(hit?' hit':'')+'</span><b>'+model.show(value)+'</b><em class="tone" data-tone="'+polar(r)+'">'+multiple(r)+'</em>'
    }
  }
  // The words on the board: the levels, the latest price or the running
  // result, the zones and the last closed trade.
  function label(){
    const {plan,open,last,show,closed,rest}=model,free=Boolean(plan)&&!plan.locked
    const trade=plan?{...plan,entry:model.entry}:null
    for(const [kind,value,detail] of [['stop',ctx.practiceStop,ctx.practiceStop+' bps'],['target',ctx.practiceReward,ctx.practiceReward+'R']]){
      const node=targets[kind]
      node.hidden=!plan||rest
      if(!plan)continue
      node.querySelector('b').textContent=show(plan[kind])
      // Each level's distance from the fill, or from the close for a draft,
      // in units of the planned risk: a draft's stop is one R.
      const r=levelR(trade,plan[kind]),em=node.querySelector('em')
      em.textContent=multiple(r)
      em.className='tone'
      em.dataset.tone=polar(r)
      node.dataset.off=plan[kind]>model.max?'up':plan[kind]<model.min?'down':''
      node.setAttribute('aria-valuenow',String(value))
      node.setAttribute('aria-valuetext',show(plan[kind])+(free?', '+detail:', fixed for this position'))
      node.setAttribute('aria-disabled',String(!free))
      node.tabIndex=free?0:-1
    }
    const now=targets.now
    now.querySelector('b').textContent=open?multiple(open.net):show(last.c)
    now.querySelector('small').textContent=open?show(last.c):''
    now.dataset.tone=open?polar(open.net):polar(model.change)
    targets.entry.hidden=model.entry==null
    targets.entry.querySelector('b').textContent=show(model.entry)
    // The headline carries the number; the board names the event where it
    // happened. A stop or target hit is named on that level's own tag.
    const named=Boolean(closed)&&rest&&(closed.state==='target'||closed.state==='stop')
    targets.exit.hidden=!closed||named
    targets.exit.innerHTML=closed&&!named?'<b class="tone" data-tone="'+polar(closed.net??0)+'">'+ending(closed)+'</b>':''
    targets.ticks.forEach((node,k)=>{node.textContent=model.ticks[k]?.label??''})
    targets.times.forEach((node,k)=>{node.textContent=model.times[k]?.label??''})
  }
  function draw(live=false){
    model=deskModel(ctx,r,narrow.matches)
    if(hold)Object.assign(model,hold)
    model.live=live
    label()
    const at=current()
    if(at<0)pinned=null
    scene.set(model)
    scene.pick(at,read())
    tag()
  }
  function dial(id,value){
    const input=q('#ctrl-'+id)
    input.value=String(value)
    mirror(input,true)
  }
  // A changed plan shows at once everywhere it is written.
  function plan(){
    dial('practiceStop',ctx.practiceStop)
    dial('practiceReward',ctx.practiceReward)
    sync(board,replay(ctx,r,narrow.matches))
    draw(true)
  }
  // While a level moves, the note beside its price says what the plan risks and may win.
  function lines(kind){const l=levelLines(model,kind);say.textContent=[l.what,l.value,l.money].join(', ')}
  function grab(kind){
    hold={min:model.min,max:model.max,ticks:model.ticks}
    board.dataset.drag=kind
    scene.hold(kind)
  }
  function level(kind,value){
    if(!model.plan||model.plan.locked)return
    const close=model.last.c
    if(kind==='stop'){
      const next=fromStop(close,value)
      if(next.side===ctx.practiceSide&&next.bps===ctx.practiceStop)return
      ctx.practiceSide=next.side
      ctx.practiceStop=next.bps
    }else{
      const next=fromTarget(close,ctx.practiceSide===-1?-1:1,ctx.practiceStop,value)
      if(next===ctx.practiceReward)return
      ctx.practiceReward=next
    }
    plan()
  }
  function drop(){
    hold=null
    board.removeAttribute('data-drag')
    scene.hold(null)
    draw()
    scene.measure()
  }
  // Arrow keys move a level one setting at a time. The stop steps across the
  // price to plan the other side.
  function nudge(kind,steps){
    if(!model.plan||model.plan.locked)return
    if(kind==='stop'){
      const side=ctx.practiceSide===-1?-1:1
      let offset=-side*ctx.practiceStop+steps*STOP.step
      if(Math.abs(offset)<STOP.min)offset=steps>0?STOP.min:-STOP.min
      ctx.practiceSide=offset>0?-1:1
      ctx.practiceStop=Math.min(STOP.max,Math.abs(offset))
    }else{
      const side=ctx.practiceSide===-1?-1:1
      ctx.practiceReward=Math.max(REWARD.min,Math.min(REWARD.max,Math.round((ctx.practiceReward+side*steps*REWARD.step)*10)/10))
    }
    plan()
    scene.measure()
  }
  // A level moves only when its own tag is dragged up or down. The rest of
  // the chart keeps the page's vertical scroll.
  for(const kind of ['stop','target']){
    const node=targets[kind]
    let from=null
    node.onpointerdown=event=>{
      if(!event.isPrimary||event.button>0||!model.plan||model.plan.locked)return
      event.preventDefault()
      node.focus({preventScroll:true})
      try{node.setPointerCapture(event.pointerId)}catch{}
      from={y:event.clientY,level:model.plan[kind],span:scene.span()}
      grab(kind)
      lines(kind)
    }
    node.onpointermove=event=>{
      if(!from)return
      level(kind,from.level-(event.clientY-from.y)/from.span)
      lines(kind)
    }
    node.onpointerup=node.onpointercancel=()=>{
      if(!from)return
      from=null
      drop()
      lines(kind)
    }
    node.onkeydown=event=>{
      const steps={ArrowUp:1,ArrowRight:1,ArrowDown:-1,ArrowLeft:-1,PageUp:10,PageDown:-10}[event.key]
      if(!steps)return
      event.preventDefault()
      nudge(kind,steps)
      lines(kind)
    }
  }
  // Escape lets go of the inspected candle.
  host.addEventListener('keydown',event=>{if(event.key==='Escape'&&current()>=0){event.stopPropagation();handlers.select(-1)}})
  const sliders=event=>{
    const input=event.target
    if(!(input instanceof HTMLInputElement)||!input.dataset.field?.startsWith('practice'))return
    ctx[input.dataset.field]=+input.value
    // A plan being set is shown at once, even beside a trade that just closed.
    ctx.practicePlan=ctx.practice
    sync(board,replay(ctx,r,narrow.matches))
    draw(true)
  }
  board.addEventListener('input',sliders)

  const log=q('#rp-log')
  q('#desk-history').onclick=()=>{log.scrollIntoView({block:'start'});log.focus({preventScroll:true})}
  // Crossing the phone width changes the default window: the markup and the
  // board follow together.
  const resize=()=>{sync(board,replay(ctx,r,narrow.matches));draw();scene.measure()}
  for(const query of [upright,side])query.addEventListener('change',resize)

  sync(board,replay(ctx,r,narrow.matches))
  draw()
  return {
    update(next){
      r=next
      sync(board,replay(ctx,r,narrow.matches))
      draw()
      const row=r.history.at(-1)
      if(quiet)say.textContent=''
      else if(r.history.length>seen.count&&row)say.textContent=(row.net==null?states[row.state]+', unscored':ending(row)+', '+multiple(row.net))
      else if(r.position&&!seen.open)say.textContent=(r.position.signal.dir===1?'Long':'Short')+' filled at '+model.show(r.position.entry)
      else if(r.position)say.textContent='Open result '+multiple(model.open?.net)+', price '+model.show(model.last.c)
      else say.textContent='Revealed '+model.show(model.last.c)+', '+signed(model.show,model.change)
      seen={count:r.history.length,open:Boolean(r.position)}
    },
    destroy(){
      for(const query of [upright,side])query.removeEventListener('change',resize)
      scene.destroy()
    }
  }
}
