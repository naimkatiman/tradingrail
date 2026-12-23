import { decide, along, keyStep, holds, frameGate } from '../lib/gesture.js'
import { readout } from './readout.js'

// A layout change under a resting pointer fires a move with no travel.
// Only real travel counts as a hover.
export function moved(event,seen){
  const real=event.movementX!==0||event.movementY!==0||(!Number.isNaN(seen.x)&&(event.screenX!==seen.x||event.screenY!==seen.y))
  seen.x=event.screenX;seen.y=event.screenY
  return real
}

// One owner for pointer, touch and keys on a scrubbed surface, 3D or flat.
// The first 7 px decide a press: sideways is a scrub along the view's axis,
// holds the pointer, never scrolls the page and never turns the camera;
// vertical belongs to the page (the host keeps touch-action:pan-y, so the
// browser scrolls and the stage does nothing). A press that never travelled
// is a tap. A mouse without buttons gives a hover reading. Arrow keys, Page
// keys, Home and End drive the same callbacks.
//
// options:
//   span()          axis on screen in host px: [ax,ay,bx,by], start to end. Read once per press.
//   start(p,e) move(p,e) end(p,e)   a scrub, p from 0 at the axis start to 1 at its end
//   tap(p,e)        a press that did not travel (default: start, then end)
//   hover(p,e)      mouse over the host without buttons; p is null off the axis ends
//   read()          lines for the chip: {what, value, money, sign}; omit for no chip
//   steps()         stops on the axis for the keyboard; position() the current p
//   anchor()        host px [x,y] the keyboard chip points at
//   label           accessible name of the slider
//   claim(e)        return false to leave a press alone (a handle inside the host)
//   relay           elements laid over the host (chips, tags) whose presses
//                   scrub when they go sideways; a press that does not travel
//                   stays the element's own click
//
// A second finger makes the press a pinch: the scrubber lets go and the
// browser zooms the page. A scrub or key burst cut short (a pinch, explore
// opening, the stage going) still ends with end(), at the last position.
export function scrubber(host,options){
  const chip=options.read?readout():null
  const view=host.ownerDocument.defaultView
  const relays=options.relay||[]
  let press=null,paused=false,keying=null,last=NaN,swallow=false
  const seen={x:NaN,y:NaN}
  host.classList.add('stage-scrub')
  host.tabIndex=0
  host.setAttribute('role','slider')
  host.setAttribute('aria-orientation','horizontal')
  host.setAttribute('aria-valuemin','0')
  host.setAttribute('aria-valuemax','100')
  if(options.label)host.setAttribute('aria-label',options.label)
  const lines=()=>options.read?.()||null
  function where(event,clamp=true){
    const s=press.span
    return along(event.clientX-press.left,event.clientY-press.top,s[0],s[1],s[2],s[3],clamp)
  }
  // The live value for assistive technology, written when a reading settles.
  function settleValue(){
    const p=options.position?.()
    if(Number.isFinite(p))host.setAttribute('aria-valuenow',String(Math.round(p*100)))
    const l=lines()
    if(l)host.setAttribute('aria-valuetext',[l.what,l.value,l.money].filter(Boolean).join(', '))
  }
  function apply(p,event,x,y){
    if(p!==last){last=p;options.move?.(p,event)}
    chip?.move(lines(),x,y)
  }
  // At most one move reaches the view per display frame, never a frame late.
  const gate=frameGate(apply,f=>view.requestAnimationFrame(f))
  // A scrub or key burst cut short still ends, so whatever the view silenced
  // at start speaks again and the chip settles.
  function finish(event){
    const was=press?.state==='scrub'||Boolean(keying)
    clearTimeout(keying?.timer)
    keying=null
    gate.drop()
    press=null
    delete host.dataset.gesture
    if(!was)return
    options.end?.(last,event)
    chip?.settle(lines())
    settleValue()
  }
  function down(event){
    if(paused||event.button>0)return
    // A second finger: a pinch, which belongs to the browser.
    if(event.pointerType==='touch'&&!event.isPrimary){finish(event);return}
    // A press whose release landed elsewhere is stale once its pointer comes down again.
    if(!event.isPrimary||press&&press.id!==event.pointerId)return
    if(options.claim&&options.claim(event)===false)return
    const box=host.getBoundingClientRect(),relayed=event.currentTarget!==host
    press={id:event.pointerId,x:event.clientX,y:event.clientY,left:box.left,top:box.top,span:options.span(),state:null,type:event.pointerType,relayed}
    // A mouse holds the pointer from the start, so a drag may leave the host.
    // On a relayed chip it waits for travel, so a click stays the chip's.
    if(event.pointerType==='mouse'&&!relayed)try{host.setPointerCapture(event.pointerId)}catch{}
  }
  function move(event){
    if(paused)return
    if(!press){
      if(event.currentTarget===host&&event.pointerType==='mouse'&&event.buttons===0&&options.hover&&moved(event,seen)){
        const box=host.getBoundingClientRect(),s=options.span(),p=along(event.clientX-box.left,event.clientY-box.top,s[0],s[1],s[2],s[3],false)
        options.hover(p<-.02||p>1.02?null:Math.max(0,Math.min(1,p)),event)
      }
      return
    }
    if(event.pointerId!==press.id)return
    if(press.state===null){
      press.state=decide(event.clientX-press.x,event.clientY-press.y)
      if(press.state===null)return
      if(press.state!=='scrub')return
      try{host.setPointerCapture(event.pointerId)}catch{}
      host.dataset.gesture='scrub'
      options.hover?.(null,event)
      last=where(event)
      options.start?.(last,event)
      chip?.hold(lines(),event.clientX,event.clientY)
    }
    if(press.state==='scrub')gate.feed(where(event),event,event.clientX,event.clientY)
  }
  function up(event){
    if(!press||event.pointerId!==press.id)return
    const held=press
    if(held.state==='scrub'){
      gate.drop()
      const p=event.type==='pointerup'?where(event):last
      apply(p,event,event.clientX,event.clientY)
      options.end?.(p,event)
      chip?.settle(lines())
      settleValue()
    }else if(held.state===null&&event.type==='pointerup'&&!held.relayed){
      // The tap moves the selection and the chips with it: the click a browser
      // makes after touchend must not land on a chip that arrived under the finger.
      swallow=held.type==='touch'
      const p=where(event)
      if(options.tap)options.tap(p,event)
      else{options.start?.(p,event);options.end?.(p,event)}
      last=p
      if(chip){chip.hold(lines(),event.clientX,event.clientY);chip.settle(lines())}
      settleValue()
    }
    press=null
    delete host.dataset.gesture
  }
  // Once one finger scrubs, the page must not take the gesture over. A second
  // finger (whose own pointerdown may have landed off the host) hands the
  // whole gesture to the browser.
  function hold(event){
    const fingers=event.touches?.length??1
    if(press&&fingers>1){finish(event);return}
    if(holds(press?.state,fingers)&&event.cancelable)event.preventDefault()
  }
  function lift(event){
    if(swallow&&event.cancelable)event.preventDefault()
    swallow=false
  }
  const leave=event=>{if(!press&&event.pointerType==='mouse')options.hover?.(null,event)}
  function key(event){
    if(event.altKey||event.ctrlKey||event.metaKey||!options.position)return
    const now=options.position(),p=keyStep(event.key,now,options.steps?.()??101)
    if(p===null)return
    event.preventDefault()
    const anchor=()=>{
      const a=options.anchor?.()
      if(!a)return null
      const box=host.getBoundingClientRect()
      return [box.left+a[0],box.top+a[1]]
    }
    if(!keying){
      options.start?.(now,event)
      keying={}
    }
    clearTimeout(keying.timer)
    if(p!==now)options.move?.(p,event)
    last=p
    const at=anchor()
    if(chip&&at){if(chip.held)chip.move(lines(),at[0],at[1]);else chip.hold(lines(),at[0],at[1])}
    // A burst of keys is one scrub: it settles when the keys rest.
    keying.timer=setTimeout(()=>{
      keying=null
      options.end?.(last,event)
      if(chip&&at)chip.settle(lines());else chip?.say(lines())
      settleValue()
    },450)
  }
  const pointers=[['pointerdown',down],['pointermove',move],['pointerup',up],['pointercancel',up],['touchmove',hold,{passive:false}]]
  for(const node of [host,...relays])for(const [type,f,o] of pointers)node.addEventListener(type,f,o)
  for(const node of relays)node.classList.add('stage-relay')
  host.addEventListener('pointerleave',leave)
  host.addEventListener('touchend',lift)
  host.addEventListener('touchcancel',lift)
  host.addEventListener('keydown',key)
  return {
    // Explore mode takes the host's pointer while it is open. Keys still scrub.
    pause(on){if(on)finish(null);paused=on},
    get active(){return press?.state==='scrub'||Boolean(keying)},
    // The reading changed outside a gesture (a button, new data). During a
    // gesture the value is written once, when it settles.
    sync(){if(!(press?.state==='scrub'||keying))settleValue()},
    destroy(){
      finish(null)
      for(const node of [host,...relays])for(const [type,f] of pointers)node.removeEventListener(type,f)
      for(const node of relays)node.classList.remove('stage-relay')
      host.removeEventListener('pointerleave',leave)
      host.removeEventListener('touchend',lift)
      host.removeEventListener('touchcancel',lift)
      host.removeEventListener('keydown',key)
      host.classList.remove('stage-scrub')
      for(const name of ['role','tabindex','aria-orientation','aria-valuemin','aria-valuemax','aria-valuenow','aria-valuetext','aria-label'])host.removeAttribute(name)
      chip?.hide()
    }
  }
}
