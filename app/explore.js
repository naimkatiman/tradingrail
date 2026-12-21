import { steer, pinch, exploreRoom } from '../lib/gesture.js'
import { scrubber } from './scrub.js'

// Explore mode: one labelled button on a stage opens it over the whole page
// as an in-page overlay. Inside, one finger tilts, then steers once it has
// moved 12 px sideways; two fingers or the wheel zoom within limits; Reset
// brings the camera home and keeps the view's selection. The view's scrub
// moves to a strip of its own along the bottom, so turning the object and
// choosing a reading never compete. Escape or Close leave; focus moves in,
// stays in and returns to the button.
//
// camera: {get(), set(view), home(glide), busy(on), open(on), limits}
// scrub:  the stage's scrub options, driven by the strip
// paused: the host's own scrubber, paused while open
const icons={
  open:'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0"/></svg>',
  close:'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  reset:'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4"/></svg>',
  help:'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 9a2.6 2.6 0 1 1 3.6 2.4c-.7.3-1.1.9-1.1 1.6v.5M12 17.2v.1"/><circle cx="12" cy="12" r="9"/></svg>'
}
let told=false
const RATE=.0065,FOCUSABLE='button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])'

// What one ancestor must give up, from its computed style, so the fixed frame
// covers the page: [[property, inline value], ...]. An ancestor that makes its
// own stacking context paints the frame inside it, under the shell's top bar
// and rail (Signals' isolated stage at 1440): a positioned one rises to the
// frame's level, a static isolated one drops its isolation. A transform, a
// perspective, a filter, containment or a will-change make it the frame's
// containing block, so the frame would fill that box and not the viewport:
// they are dropped while open (the frame covers the ancestor meanwhile).
// container-type also does that, but dropping it would change the frame's own
// container queries, so it is left: a stage must not sit inside a container.
const CONTAINS=['transform','translate','rotate','scale','perspective','filter','backdrop-filter']
export function untrap(style){
  const get=name=>style.getPropertyValue(name).trim()
  const placed=(get('position')||'static')!=='static',z=get('z-index')||'auto',isolated=get('isolation')==='isolate'
  const out=[]
  if(placed&&(isolated||z!=='auto')&&!(Number(z)>=1000))out.push(['z-index','1000'])
  else if(!placed&&isolated)out.push(['isolation','auto'])
  for(const name of CONTAINS)if((get(name)||'none')!=='none')out.push([name,'none'])
  if((get('contain')||'none')!=='none')out.push(['contain','none'])
  if((get('will-change')||'auto')!=='auto')out.push(['will-change','auto'])
  return out
}

// The explore button's name, its hint and its visible words. A view whose
// opened picture changes with its data names it again.
export function named(button,label,text){
  button.setAttribute('aria-label',label)
  button.title=label+': drag to turn, pinch or wheel to zoom'
  button.lastChild.textContent=text
}

// text: the button's visible words. dock: an element of the view's own bar
// the button is mounted in (last child), instead of floating over the stage.
// lift: true when an ancestor of the frame would hold it under the shell or
// inside its own box while open (see raise below); off, nothing outside the
// frame is restyled.
export function explorer({host,frame,before,camera,scrub,paused,label='Explore in 3D',text='Explore',dock=null,lift=false}){
  const doc=host.ownerDocument,view=doc.defaultView
  const motion=view.matchMedia('(prefers-reduced-motion: reduce)')
  const button=doc.createElement('button')
  button.type='button'
  button.className='stage-explore'
  button.innerHTML=icons.open+'<span></span>'
  named(button,label,text)
  if(dock){dock.append(button);button.classList.add('stage-explore-docked')}
  else if(before&&before.parentNode===frame)frame.insertBefore(button,before)
  else host.after(button)
  const ui=doc.createElement('div')
  ui.className='stage-explore-ui'
  const legendId='stage-legend-'+Math.random().toString(36).slice(2,8)
  ui.innerHTML=`<div class="stage-legend" id="${legendId}" role="note"><p><b>Drag</b> tilts, then turns</p><p><b>Pinch</b> or <b>wheel</b> zooms</p><p><b>Strip</b> below chooses</p></div>
    <div class="stage-explore-row">
      <button type="button" class="stage-reset" aria-label="Reset view">${icons.reset}<span>Reset</span></button>
      <div class="stage-strip"><i aria-hidden="true"></i></div>
      <button type="button" class="stage-help" aria-label="Gestures" aria-expanded="false" aria-controls="${legendId}">${icons.help}</button>
    </div>`
  // Close sits at the top edge, so it leads the frame and Tab meets it first;
  // the row along the bottom comes after the frame's own controls.
  const close=doc.createElement('button')
  close.type='button'
  close.className='stage-close'
  close.setAttribute('aria-label','Close explore')
  close.innerHTML=icons.close+'<span>Close</span>'
  const [legend,row]=ui.children
  const [reset,strip,help]=row.children
  const thumb=strip.firstElementChild
  let open=false,strips=null,inerted=[],pointers=new Map(),gesture=null,legendTimer=0,wheelTimer=0,scrolled=0
  const put=p=>{if(Number.isFinite(p))thumb.style.setProperty('--p',String(Math.max(0,Math.min(1,p))))}
  function showLegend(on){
    clearTimeout(legendTimer)
    legend.hidden=!on
    help.setAttribute('aria-expanded',String(on))
    if(on)legendTimer=setTimeout(()=>showLegend(false),6000)
  }
  // With lift, while open, every ancestor of the frame gives up what would
  // trap it (untrap below). Inline values are put back on close.
  let lifted=[]
  function raise(on){
    if(!on){for(const [node,name,value] of lifted)node.style.setProperty(name,value);lifted=[];return}
    for(let node=frame.parentElement;node&&node!==doc.body&&node!==doc.documentElement;node=node.parentElement){
      for(const [name,value] of untrap(view.getComputedStyle(node))){
        lifted.push([node,name,node.style.getPropertyValue(name)])
        node.style.setProperty(name,value)
      }
    }
  }
  // Insets in host px that clear Close and the bottom row, for home(size).
  const rect=node=>{if(!node?.isConnected)return null;const r=node.getBoundingClientRect();return r.width&&r.height?{x:r.left,y:r.top,w:r.width,h:r.height}:null}
  function clearance(){
    const h=host.getBoundingClientRect()
    return exploreRoom({x:h.left,y:h.top,w:h.width,h:h.height},rect(close),rect(row),8)
  }
  // Everything outside the frame stops taking focus and pointer while open.
  function seal(on){
    if(!on){for(const node of inerted)node.inert=false;inerted=[];return}
    for(let node=frame;node&&node!==doc.body;node=node.parentElement){
      for(const sibling of node.parentElement?.children||[]){
        if(sibling===node||sibling.inert||/^(SCRIPT|STYLE|TEMPLATE)$/.test(sibling.tagName)||sibling.matches('.stage-chip,.stage-live,.stage-safe'))continue
        sibling.inert=true
        inerted.push(sibling)
      }
    }
  }
  function keys(event){
    if(!open)return
    if(event.key==='Escape'&&!event.defaultPrevented){event.preventDefault();shut(true);return}
    if(event.key!=='Tab')return
    const items=[...frame.querySelectorAll(FOCUSABLE)].filter(node=>!node.disabled&&!node.closest('[hidden],[inert]')&&node.getClientRects().length)
    if(!items.length)return
    const first=items[0],last=items.at(-1),at=items.indexOf(doc.activeElement)
    if(event.shiftKey&&(at<=0)){event.preventDefault();last.focus()}
    else if(!event.shiftKey&&(at<0||at===items.length-1)){event.preventDefault();first.focus()}
  }
  function start(){
    if(open)return
    open=true
    // The stage leaves the page flow while it is open: the page would forget its scroll.
    scrolled=view.scrollY
    paused.pause(true)
    seal(true)
    if(lift)raise(true)
    doc.documentElement.classList.add('stage-locked')
    frame.classList.add('stage-exploring')
    frame.setAttribute('role','dialog')
    frame.setAttribute('aria-modal','true')
    frame.setAttribute('aria-label',button.getAttribute('aria-label'))
    frame.prepend(close)
    frame.append(ui)
    strips=scrubber(strip,{...scrub,label:scrub.label||'Choose',relay:null,
      start:(p,e)=>{put(p);scrub.start?.(p,e)},
      move:(p,e)=>{put(p);scrub.move?.(p,e)},
      tap:(p,e)=>{put(p);(scrub.tap||scrub.move)?.(p,e)},
      span:()=>{const w=strip.clientWidth,h=strip.clientHeight;return [22,h/2,w-22,h/2]},
      anchor:null})
    put(scrub.position?.())
    showLegend(!told)
    told=true
    camera.open(true)
    host.focus({preventScroll:true})
    doc.addEventListener('keydown',keys)
  }
  function shut(focus){
    if(!open)return
    open=false
    pointers.clear()
    gesture=null
    camera.busy(false)
    strips?.destroy()
    strips=null
    showLegend(false)
    close.remove()
    ui.remove()
    frame.classList.remove('stage-exploring')
    for(const name of ['role','aria-modal','aria-label'])frame.removeAttribute(name)
    doc.documentElement.classList.remove('stage-locked')
    view.scrollTo(0,scrolled)
    seal(false)
    raise(false)
    doc.removeEventListener('keydown',keys)
    paused.pause(false)
    camera.home(false)
    camera.open(false)
    if(focus&&button.isConnected&&!button.hidden)button.focus({preventScroll:true})
  }
  // Camera gestures on the object while open.
  const spread=()=>{const [a,b]=[...pointers.values()];return Math.hypot(a.x-b.x,a.y-b.y)}
  function down(event){
    if(!open||event.button>0)return
    event.preventDefault()
    try{host.setPointerCapture(event.pointerId)}catch{}
    pointers.set(event.pointerId,{x:event.clientX,y:event.clientY})
    showLegend(false)
    const v=camera.get()
    gesture=pointers.size>=2?{pinch:spread(),zoom:v.zoom}:{x:event.clientX,y:event.clientY,view:v}
    camera.busy(true)
  }
  function move(event){
    const p=pointers.get(event.pointerId)
    if(!open||!p||!gesture)return
    p.x=event.clientX;p.y=event.clientY
    const limits=camera.limits
    if(gesture.pinch){
      if(pointers.size<2)return
      camera.set({...camera.get(),zoom:pinch(gesture.zoom,gesture.pinch,spread(),limits.near,limits.far)})
      return
    }
    const [turn,tilt]=steer(event.clientX-gesture.x,event.clientY-gesture.y)
    camera.set({azimuth:gesture.view.azimuth-turn*RATE,elevation:gesture.view.elevation+tilt*RATE,zoom:gesture.view.zoom})
  }
  function up(event){
    if(!pointers.delete(event.pointerId))return
    if(pointers.size===1){
      // The finger left on the glass carries on steering from here.
      const [rest]=pointers.values()
      gesture={x:rest.x,y:rest.y,view:camera.get()}
      return
    }
    gesture=null
    camera.busy(false)
  }
  function wheel(event){
    if(!open)return
    event.preventDefault()
    const v=camera.get(),limits=camera.limits
    camera.busy(true)
    camera.set({...v,zoom:Math.max(limits.near,Math.min(limits.far,v.zoom*Math.exp(event.deltaY*.0012)))})
    clearTimeout(wheelTimer)
    wheelTimer=setTimeout(()=>camera.busy(false),180)
  }
  host.addEventListener('pointerdown',down)
  host.addEventListener('pointermove',move)
  host.addEventListener('pointerup',up)
  host.addEventListener('pointercancel',up)
  host.addEventListener('wheel',wheel,{passive:false})
  button.onclick=start
  close.onclick=()=>shut(true)
  reset.onclick=()=>camera.home(!motion.matches)
  help.onclick=()=>showLegend(legend.hidden)
  return {
    button,
    get open(){return open},
    // While open: insets {top,right,bottom,left} in host px clear of Close and the bottom row.
    room(){return open?clearance():null},
    sync(){if(open)put(scrub.position?.())},
    destroy(){
      shut(false)
      clearTimeout(legendTimer)
      clearTimeout(wheelTimer)
      host.removeEventListener('pointerdown',down)
      host.removeEventListener('pointermove',move)
      host.removeEventListener('pointerup',up)
      host.removeEventListener('pointercancel',up)
      host.removeEventListener('wheel',wheel)
      button.remove()
    }
  }
}
