import { chipAt } from '../lib/gesture.js'

// What the model and the flat map both hand to the kit's scrubber. The marker
// is the costs being tested. A sideways drag moves it along the cost axis and
// never scrolls the page; a mouse drag also follows the pointer across the
// delay rows (a finger keeps its delay, the bar's stepper changes it); a tap
// sets both. Arrow keys, Page keys, Home and End step the cost in 0.5 bps.
// locate(event) maps a pointer to grid units {u,v} on the map or null.
export const KEY_STEP=.5

// Where the kit's reading chip is, in host px, while it shows (held, and for a
// moment after a release or a tap), so the map's tags that may move step out
// of it instead of hiding under it; null when it is not on screen. Its size
// and the safe box are read once each time it appears, then the kit's own
// chipAt() gives the place on every frame, so no frame reads layout.
const GROW=24

export function heldChip(host){
  const box={x:0,y:0,w:0,h:0,soft:false},doc=host.ownerDocument
  let seen=null,chip=null
  return {
    at(fx,fy){
      if(!chip||chip.isConnected===false)chip=doc.querySelector('.stage-chip')
      if(!chip||!chip.dataset?.state){seen=null;return null}
      if(!seen){
        const safe=doc.querySelector('.stage-safe')
        if(!safe||!chip.offsetWidth)return Object.assign(box,{x:fx-120,y:fy-150,w:240,h:180})
        const r=host.getBoundingClientRect()
        seen={w:chip.offsetWidth*1.08,h:chip.offsetHeight*1.08,safe:safe.getBoundingClientRect(),dx:r.left,dy:r.top}
      }
      const p=chipAt(fx+seen.dx,fy+seen.dy,seen.w,seen.h,seen.safe)
      // Sized once per press, by the kit too: a longer reading later widens it past that size.
      return Object.assign(box,{x:p.x-seen.dx-6-GROW,y:p.y-seen.dy-6,w:seen.w+12+GROW*2,h:seen.h+12+GROW/2})
    }
  }
}

export function markScrub(handlers,locate,anchor){
  const pointer=event=>event&&'pointerType' in event
  function go(p,event,how){
    if(!pointer(event)){
      if(event&&event.type==='keydown')handlers.pickCost(p*handlers.most(),how)
      return
    }
    if(event.type==='pointercancel')return
    const at=locate(event,how==='tap')
    if(!at)return
    if(event.pointerType==='mouse'||how==='tap')handlers.pickGrid(at.u,at.v,how)
    else handlers.pickGrid(at.u,null,how)
  }
  return {
    label:handlers.label,
    steps:()=>Math.round(handlers.most()/KEY_STEP)+1,
    position:()=>handlers.most()>0?handlers.cost()/handlers.most():0,
    start(p,event){handlers.quiet(true);handlers.grip(true);go(p,event,'drag')},
    move(p,event){go(p,event,'drag')},
    end(p,event){go(p,event,'drag');handlers.grip(false);handlers.quiet(false);handlers.settle()},
    tap(p,event){go(p,event,'tap');handlers.settle()},
    hover(p,event){handlers.preview(p===null?null:locate(event,true))},
    read:handlers.read,
    anchor
  }
}
