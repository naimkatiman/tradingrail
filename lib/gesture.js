// Pure decisions behind the stage kit's pointer, touch and keyboard handling:
// which gesture a press is, where it is along a view's axis, how keys step
// that axis, how one finger turns the explore camera and where the reading
// chip sits so the thumb never covers it.

// The first slop px of travel decide a press. null while undecided, 'scrub'
// when it went sideways, 'page' when it went vertically. A perfect diagonal
// goes to the page: a scroll is never taken from someone who meant one.
export function decide(dx,dy,slop=7){
  const x=Math.abs(dx),y=Math.abs(dy)
  if(Math.max(x,y)<slop)return null
  return x>y?'scrub':'page'
}

// Whether the scrubber keeps a touch from the page: only while exactly one
// finger scrubs. A second finger makes it a pinch, which the browser owns
// (page zoom), and a vertical press was the page's from the start.
export function holds(state,fingers){
  return state==='scrub'&&fingers===1
}

// At most one move reaches the view per display frame, and never a frame
// late. Input arrives before the frame's callbacks, so the first move after a
// quiet frame applies at once and that frame's picture shows it. A move that
// arrives while the gate is shut waits for the frame's callback, which applies
// the newest one and keeps the gate shut for one more frame. schedule is
// requestAnimationFrame.
export function frameGate(apply,schedule){
  let open=true,queued=null
  function reopen(){
    if(!queued){open=true;return}
    const q=queued
    queued=null
    apply(...q)
    schedule(reopen)
  }
  return {
    feed(...args){
      if(!open){queued=args;return}
      open=false
      apply(...args)
      schedule(reopen)
    },
    drop(){queued=null}
  }
}

// Position of the point (x,y) along the segment from (ax,ay) to (bx,by): 0 at
// its start and 1 at its end. A slanted axis (perspective) projects the point
// onto it. Clamped to 0..1 unless clamp is false.
export function along(x,y,ax,ay,bx,by,clamp=true){
  const vx=bx-ax,vy=by-ay,length=vx*vx+vy*vy
  if(!(length>1e-12))return 0
  const t=((x-ax)*vx+(y-ay)*vy)/length
  return clamp?Math.max(0,Math.min(1,t)):t
}

const KEYS={ArrowRight:1,ArrowUp:1,ArrowLeft:-1,ArrowDown:-1}

// The next position for a key on an axis of count stops, or null for a key
// that does not scrub. A position between stops first lands on the nearest.
export function keyStep(key,p,count,page=10){
  const steps=Math.max(1,Math.round(count))-1
  let move
  if(key in KEYS)move=KEYS[key]
  else if(key==='PageUp')move=page
  else if(key==='PageDown')move=-page
  else if(key==='Home')return 0
  else if(key==='End')return 1
  else return null
  if(!steps)return 0
  const i=Math.max(0,Math.min(steps,Math.round(p*steps)+move))
  return i/steps
}

// One finger in explore mode: vertical travel tilts at once, sideways travel
// steers only past a dead zone, so a tilt that drifts does not turn the
// object. Returns [turn, tilt] in px.
export function steer(dx,dy,dead=12){
  return [Math.sign(dx)*Math.max(0,Math.abs(dx)-dead)||0,dy||0]
}

// The explore camera's offsets from home, held inside their limits:
// azimuth within plus or minus limits.azimuth, elevation within
// [limits.low, limits.high] and the distance factor within [near, far].
export function clampView(view,limits){
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
  return {azimuth:clamp(view.azimuth,-limits.azimuth,limits.azimuth),elevation:clamp(view.elevation,limits.low,limits.high),zoom:clamp(view.zoom,limits.near,limits.far)}
}

// The camera explore opens on: a view's declared pose {azimuth, elevation,
// zoom} in offsets from the resting camera, held inside the limits. A
// missing pose, or a value that is not a finite number, is the resting one.
export function opened(pose,limits){
  const pick=(v,rest)=>typeof v==='number'&&Number.isFinite(v)?v:rest
  return clampView({azimuth:pick(pose?.azimuth,0),elevation:pick(pose?.elevation,0),zoom:pick(pose?.zoom,1)},limits)
}

// Insets {top,right,bottom,left} in host px that keep a fitted object clear
// of explore's Close button at the top and its row along the bottom. Rects
// are {x,y,w,h} in viewport px; a missing one leaves only the gap.
export function exploreRoom(host,close,row,gap=8){
  const top=close?Math.max(0,close.y+close.h-host.y):0
  const bottom=row?Math.max(0,host.y+host.h-row.y):0
  return {top:top+gap,right:gap,bottom:bottom+gap,left:gap}
}

// Distance factor after a pinch from start to now px between the fingers.
// Spreading the fingers brings the camera closer.
export function pinch(zoom,start,now,near,far){
  if(!(start>0)||!(now>0))return zoom
  return Math.max(near,Math.min(far,zoom*start/now))
}

// Top-left corner of a w by h chip for a contact point (x,y), inside box
// {left,top,right,bottom} less gap. It sits centred lift px above the point.
// When the top of the box leaves no room, it moves beside the point, on the
// side with room, half a lift clear of it, so the thumb never covers it.
export function chipAt(x,y,w,h,box,{lift=56,gap=8}={}){
  const left=box.left+gap,right=box.right-gap,top=box.top+gap,bottom=box.bottom-gap
  const across=v=>Math.max(left,Math.min(right-w,v))
  const down=v=>Math.max(top,Math.min(bottom-h,v))
  const above=y-lift-h
  if(above>=top)return {x:across(x-w/2),y:down(above),side:'above'}
  const clear=lift/2
  if(x+clear+w<=right)return {x:Math.max(left,x+clear),y:down(y-h),side:'right'}
  if(x-clear-w>=left)return {x:Math.min(right-w,x-clear-w),y:down(y-h),side:'left'}
  return {x:across(x-w/2),y:top,side:'above'}
}
