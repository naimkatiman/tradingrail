// One small projection for every 3D view. The camera is orthographic, so equal
// values keep equal heights at any distance and any turn. Coordinates run from
// 0 to 1 on each axis. Depth 1 is nearest to the reader. Height is the value.
export const TURN_LIMIT=45
const radians=degrees=>degrees*Math.PI/180

export function projector({width,height,turn=-26,tilt=21,pad={},deep=1}) {
  const {left=62,right=74,top=26,bottom=34}=pad
  const w=Math.max(80,width-left-right),h=Math.max(80,height-top-bottom)
  const wide=Math.max(1.15,Math.min(2.1,1.25*w/h))
  const sinT=Math.sin(radians(tilt)),cosT=Math.cos(radians(tilt))
  // Fit the widest and tallest allowed turn once, so turning never rescales.
  let spanX=0,flat=0
  for(let a=0;a<=TURN_LIMIT;a++){
    const s=Math.sin(radians(a)),c=Math.cos(radians(a))
    spanX=Math.max(spanX,wide*c+deep*s)
    flat=Math.max(flat,(wide*s+deep*c)*sinT)
  }
  // A narrow screen has height to spare, so its value axis grows to use it.
  const tall=Math.max(.74,Math.min(1.2,(h*spanX/w-flat)/cosT))
  const scale=Math.min(w/spanX,h/(tall*cosT+flat))
  const angle=Math.max(-TURN_LIMIT,Math.min(TURN_LIMIT,turn))
  const s=Math.sin(radians(angle)),c=Math.cos(radians(angle))
  const midX=left+w/2,midY=top+h/2
  const at=(x,y,z)=>{
    const u=(x-.5)*wide,v=(z-.5)*deep
    const across=u*c+v*s,near=v*c-u*s
    return [midX+scale*across,midY-scale*((y-.5)*tall*cosT-near*sinT)]
  }
  // Larger is nearer. Used to paint from back to front.
  const near=(x,z)=>(z-.5)*deep*c-(x-.5)*wide*s
  return {at,near,turn:angle,width,height,unit:scale*tall*cosT}
}

const pair=p=>p[0].toFixed(1)+' '+p[1].toFixed(1)
export const trace=points=>points.map((p,i)=>(i?'L':'M')+pair(p)).join('')
const words=(p,text,anchor,cls='')=>`<text x="${p[0].toFixed(1)}" y="${p[1].toFixed(1)}" text-anchor="${anchor}" class="${cls}">${text}</text>`

// Floor, back walls and labelled axes. ticks are [position, label, strong].
export function box(view,{x=[],y=[],z=[],titles={}}) {
  const {at,turn,width}=view,aside=width<560?30:62
  const back=turn<0?0:1,front=1-back
  const out=[`<path class="space-floor" d="${trace([at(0,0,0),at(1,0,0),at(1,0,1),at(0,0,1)])}Z"/>`]
  for(const [v,,strong] of y)out.push(`<path class="space-grid${strong?' zero':''}" d="${trace([at(front,v,0),at(back,v,0),at(back,v,1)])}"/>`)
  for(const [v] of x)out.push(`<path class="space-grid" d="${trace([at(v,0,1),at(v,0,0)])}"/>`)
  const edge=turn<0?1:0
  for(const [v,label] of y)if(label){
    const p=at(0,v,edge)
    out.push(words([p[0]-9,p[1]+4],label,'end'))
  }
  for(const [v,label] of x)if(label){
    const p=at(v,0,1)
    const corner=front?v>.97:v<.03
    out.push(words([p[0]+(corner?front?-4:4:0),p[1]+17],label,corner?front?'end':'start':'middle'))
  }
  // Depth names never print over one another: a strong one (the selection) is
  // placed first, then the nearest, and one without room of its own is left out.
  const placed=[]
  for(const [v,label] of z.filter(t=>t[1]).sort((a,b)=>Boolean(b[2])-Boolean(a[2])||b[0]-a[0])){
    const p=at(front,0,v)
    if(placed.some(q=>Math.abs(q[1]-p[1])<16&&Math.abs(q[0]-p[0])<56))continue
    placed.push(p)
    out.push(words([p[0]+(front?9:-9),p[1]+5],label,front?'start':'end'))
  }
  if(titles.z){
    const p=at(front,0,.5)
    out.push(words([p[0]+(front?aside:-aside),p[1]+(width<560?26:16)],titles.z,front?'start':'end','space-title'))
  }
  return out.join('')
}

// Curves standing one behind another. Each point is [x, height].
export function slices(view,sets,zero=0) {
  return sets.map((set,i)=>({set,z:set.z??(sets.length<2?.5:i/(sets.length-1))}))
    .sort((a,b)=>a.z-b.z).map(({set,z})=>{
      if(!set.points.length)return ''
      const curve=set.points.map(([x,y])=>view.at(x,y,z))
      const first=set.points[0][0],last=set.points.at(-1)[0]
      const dot=set.mark?view.at(set.mark[0],set.mark[1],z):null
      return `<g class="slice ${set.tone??''}"><path class="slice-fill" d="${trace(curve)}L${pair(view.at(last,zero,z))}L${pair(view.at(first,zero,z))}Z"/>
        <path class="slice-foot" d="${trace([view.at(first,zero,z),view.at(last,zero,z)])}"/>
        <path class="slice-line" d="${trace(curve)}"/>
        ${dot?`<path class="slice-drop" d="${trace([dot,view.at(set.mark[0],zero,z)])}"/><circle cx="${dot[0].toFixed(1)}" cy="${dot[1].toFixed(1)}" r="${set.tone?.includes('now')?4.5:3}"/>`:''}</g>`
    }).join('')
}

// Signed columns on a shared zero plane. Losses hang below it.
export function columns(view,cells,zero) {
  const {at,near,turn}=view
  const plate=(...p)=>trace(p.map(q=>at(...q)))+'Z'
  const one=c=>{
    const [x0,x1,z0,z1]=c.box,[lo,hi]=c.y<zero?[c.y,zero]:[zero,c.y]
    const side=turn<0?x1:x0
    return `<g class="column ${c.tone}" data-key="${c.key}">
      <path class="front" d="${plate([x0,lo,z1],[x1,lo,z1],[x1,hi,z1],[x0,hi,z1])}"/>
      <path class="side" d="${plate([side,lo,z0],[side,lo,z1],[side,hi,z1],[side,hi,z0])}"/>
      <path class="top" d="${plate([x0,hi,z0],[x1,hi,z0],[x1,hi,z1],[x0,hi,z1])}"/></g>`
  }
  const order=cells.slice().sort((a,b)=>near((a.box[0]+a.box[1])/2,(a.box[2]+a.box[3])/2)-near((b.box[0]+b.box[1])/2,(b.box[2]+b.box[3])/2))
  return order.filter(c=>c.y<zero).map(one).join('')+
    `<path class="space-plane" d="${plate([0,zero,0],[1,zero,0],[1,zero,1],[0,zero,1])}"/>`+
    order.filter(c=>c.y>=zero).map(one).join('')
}

export function spaceTools(id,hint) {
  return `<div class="space-tools"><label for="${id}">Turn view</label>
    <input type="range" id="${id}" min="${-TURN_LIMIT}" max="${TURN_LIMIT}" step="1"><output for="${id}"></output>
    <button type="button" data-front>Face front</button><small>${hint}</small></div>`
}

// Drag sideways, use the slider or face front. A tap selects the nearest mark.
export function connectSpace(host,{tools,state,paint,select,move,pad}) {
  const slider=tools.querySelector('input'),output=tools.querySelector('output'),front=tools.querySelector('[data-front]')
  let marks=[],drag=null
  state.turn??=-26
  function draw(){
    const width=host.clientWidth,height=host.clientHeight
    if(!width||!height)return
    const view=projector({width,height,turn:state.turn,pad:width<560?{left:54,right:62,top:20}:pad})
    const scene=paint(view)
    marks=scene.marks??[]
    host.innerHTML=`<svg width="100%" height="100%" viewBox="0 0 ${width} ${height}" aria-hidden="true">${scene.svg}</svg>`
    slider.value=String(state.turn)
    slider.style.setProperty('--pct',50+50*state.turn/TURN_LIMIT+'%')
    slider.setAttribute('aria-valuetext',state.turn+' degrees')
    output.textContent=(state.turn<0?'−':'')+Math.abs(state.turn)+'°'
    front.disabled=state.turn===0
  }
  const turn=n=>{state.turn=Math.round(Math.max(-TURN_LIMIT,Math.min(TURN_LIMIT,n)));draw()}
  slider.oninput=()=>turn(+slider.value)
  front.onclick=()=>{turn(0);slider.focus({preventScroll:true})}
  host.onpointerdown=e=>{
    if(drag||e.button!==0)return
    drag={id:e.pointerId,x:e.clientX,from:state.turn,moved:false}
    host.setPointerCapture(e.pointerId)
  }
  host.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return
    const shift=e.clientX-drag.x
    if(Math.abs(shift)>4)drag.moved=true
    if(drag.moved)turn(drag.from+shift*.25)
  }
  host.onpointerup=e=>{
    if(drag?.id!==e.pointerId)return
    const {moved}=drag
    drag=null
    if(moved||!select)return
    const b=host.getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top
    let best=null,gap=44
    for(const [px,py,key] of marks){const d=Math.hypot(px-x,py-y);if(d<gap){gap=d;best=key}}
    if(best!=null)select(best)
  }
  host.onpointercancel=()=>{if(drag){const from=drag.from;drag=null;turn(from)}}
  host.onkeydown=e=>{
    if(!move||!/^(Arrow|Home$|End$)/.test(e.key))return
    e.preventDefault()
    move(e.key)
  }
  const watch=new ResizeObserver(()=>{if(host.isConnected)draw();else watch.disconnect()})
  watch.observe(host)
  draw()
  return draw
}
