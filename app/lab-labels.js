// Labels on the cost map: the numbered ticks of both axes and their names,
// the result levels on the wall, the marker's caret and delay tick, the
// break-even line, the two sides of it, the costs in use and the hovered
// point. The model and the flat board both describe where things are in host
// pixels and call place() once per drawn frame. Text is measured with canvas
// metrics when it changes, so a frame writes positions and never reads layout.
// Every label is pointer-transparent: a press on one reaches the map below.
const EDGE=12,GAP=4
// The places around a ground tag, nearest first, out to 140 px across and 100 px up or down.
const near=Array.from({length:29*21},(_,k)=>[(k%29-14)*10,(Math.floor(k/29)-10)*10]).sort((a,b)=>Math.hypot(a[0],a[1]*1.4)-Math.hypot(b[0],b[1]*1.4))

export function mapLabels(host){
  const doc=host.ownerDocument
  const layer=doc.createElement('div')
  layer.className='lab-labels'
  layer.setAttribute('aria-hidden','true')
  const ink=doc.createElementNS('http://www.w3.org/2000/svg','svg')
  ink.setAttribute('class','lab-leads')
  const stroke=name=>{const p=doc.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('class',name);ink.append(p);return p}
  // Tick marks and dimension lines are drawn in screen pixels, so they stay
  // straight, upright and crisp at any camera.
  const marks=stroke('lab-marks'),lead=stroke('lab-lead'),room=stroke('lab-room'),past=stroke('lab-room lab-past'),pinLead=stroke('lab-pinlead')
  layer.append(ink)
  host.append(layer)
  const pen=doc.createElement('canvas').getContext('2d')
  const face=getComputedStyle(host).fontFamily||'system-ui,sans-serif'
  // Type per kind: [weight, size px, horizontal padding, height]. One scale:
  // ticks, names and levels share the small size, tags the next one up.
  // A wide map takes a size up so its labels keep their weight beside it.
  const small={tick:[640,13,3,16],name:[620,13,4,16],level:[640,13,4,16],caret:[400,13,6,9],side:[640,13,9,24],line:[680,13,9,24],ghost:[640,13,7,22],hover:[650,13,9,24],span:[680,13,8,22]}
  const large={tick:[640,14,4,18],name:[620,14,5,18],level:[640,14,4,18],caret:[400,14,7,10],side:[640,15,11,28],line:[680,15,11,28],ghost:[640,14,8,24],hover:[650,15,11,28],span:[680,14,9,24]}
  let kinds=small
  const items=new Map()
  let lastPath='',lastMarks='',lastRoom='',lastPast='',lastPin=''
  function item(key,kind){
    let it=items.get(key)
    if(it&&it.kind===kind)return it
    if(it)it.node.remove()
    const node=doc.createElement('span')
    // Text that names data on the map is a quiet label: no pill, and the kit
    // backs it only where the picture behind it would make it hard to read.
    // The caret is a mark and the hover reading a chip, so both keep their own look.
    node.className='lab-l lab-l-'+kind+(kind==='caret'||kind==='hover'?'':' stage-quiet')
    node.style.visibility='hidden'
    layer.append(node)
    it={node,kind,text:null,html:null,w:0,h:kinds[kind][3],shown:false,x:NaN,y:NaN,used:false}
    items.set(key,it)
    return it
  }
  function measure(it,text){
    const [weight,size,pad]=kinds[it.kind]
    pen.font=weight+' '+size+'px '+face
    // Borders and the side tags' arrow are part of the box the label claims.
    it.w=Math.ceil(pen.measureText(text).width)+pad*2+2+(it.kind==='side'?14:0)
    it.node.style.width=it.w+'px'
  }
  function show(it,on){
    if(it.shown===on)return
    it.shown=on
    it.node.style.visibility=on?'visible':'hidden'
  }
  function put(it,x,y){
    const px=Math.round(x),py=Math.round(y)
    if(px===it.x&&py===it.y)return
    it.x=px;it.y=py
    it.node.style.transform='translate('+px+'px,'+py+'px)'
  }
  // Whether segment p-q crosses segment s=[x0,y0,x1,y1].
  const cut=(px,py,qx,qy,s)=>{const d=(ax,ay,bx,by,cx,cy)=>(bx-ax)*(cy-ay)-(by-ay)*(cx-ax),[x0,y0,x1,y1]=s
    return d(px,py,qx,qy,x0,y0)*d(px,py,qx,qy,x1,y1)<0&&d(x0,y0,x1,y1,px,py)*d(x0,y0,x1,y1,qx,qy)<0}
  const hits=(a,b)=>a.x<b.x+b.w+GAP&&a.x+a.w+GAP>b.x&&a.y<b.y+b.h+GAP&&a.y+a.h+GAP>b.y
  // spec.labels: [{key, kind, text, tone, at:[x,y], align:'center'|'left'|'right', valign:'top'|'middle'|'bottom',
  //   tries:[[dx,dy,align?,valign?],...], keep:true (clamp inside instead of dropping), lead:[x,y],
  //   clear:true (never across a line of spec.lines), ground:true (above spec.edge, inside spec.outline),
//   wall:true (below spec.edge, above spec.foot)}] in priority order.
  // spec.avoid: [{x,y,w,h,soft}] boxes no label may cover (the headline, the bar, the explore button);
  //   a soft one (the pin) only keeps off the labels that may move or drop.
  // spec.lines: [[x0,y0,x1,y1],...] drawn data (break-even, the marker's lines) a clear label keeps off.
  function place(spec){
    const width=spec.width,height=spec.height,placed=[...(spec.avoid||[])],lines=spec.lines||[],edge=spec.edge||[],foot=spec.foot||[],outline=spec.outline||[],shore=spec.shore||[]
    // The ground's outline on screen: a ground tag stands wholly on it, never half off a side.
    const inside=(px,py)=>{let k=false;for(let i=0,j=outline.length-1;i<outline.length;j=i++){const [ax,ay]=outline[i],[bx,by]=outline[j];if((ay>py)!==(by>py)&&px<(bx-ax)*(py-ay)/(by-ay)+ax)k=!k}return k}
    // The front edge of the ground in host px, left to right: a ground tag keeps both feet above it.
    // The front wall's foot the same way: a number on the wall keeps above it.
    const along=line=>x=>{for(let k=1;k<line.length;k++)if(x<=line[k][0]||k===line.length-1){const [a,b]=[line[k-1],line[k]],t=(x-a[0])/((b[0]-a[0])||1);return a[1]+(b[1]-a[1])*Math.max(0,Math.min(1,t))}return Infinity}
    const edgeAt=along(edge),footAt=along(foot)
    const want=width>=700&&height>=500?large:small
    if(want!==kinds){
      kinds=want
      layer.classList.toggle('lab-big',want===large)
      for(const it of items.values()){it.text=null;it.h=kinds[it.kind][3]}
    }
    for(const it of items.values())it.used=false
    let path=''
    for(const l of spec.labels){
      const it=item(l.key,l.kind)
      it.used=true
      const text=String(l.text)
      if(it.text!==text){it.text=text;it.node.textContent=text;measure(it,text)}
      const tone=l.tone||''
      if(it.node.dataset.tone!==tone){if(tone)it.node.dataset.tone=tone;else delete it.node.dataset.tone}
      if(!l.at||!Number.isFinite(l.at[0])||!Number.isFinite(l.at[1])){show(it,false);continue}
      const w=it.w,h=it.h
      const corner=(x,y,align,valign)=>[align==='left'?x:align==='right'?x-w:x-w/2,valign==='top'?y:valign==='bottom'?y-h:y-h/2]
      let box=null
      let lead=l.lead
      const fits=(x,y,beyond)=>{
        const b={x,y,w,h}
        if(x<EDGE||y<EDGE||x+w>width-EDGE||y+h>height-EDGE)return null
        // A soft box (the pin) gives way to the labels that must stay: the caret and the axis names.
        if(placed.some(p=>hits(b,p)&&!(p.soft&&l.keep)))return null
        if(l.clear&&lines.some(s=>crosses(b,s)))return null
        if(l.ground&&edge.length>1&&(y+h>edgeAt(x)-2||y+h>edgeAt(x+w)-2))return null
        // It stays on the side of break-even it names: the way from its set place to it crosses no break-even.
        // A lead from beyond the edge runs where it will be drawn and passes under no other label.
        if(beyond){const lx=Math.max(x+6,Math.min(x+w-6,beyond[0]));return shore.some(s=>cut(beyond[0],beyond[1],lx,y+h,s))||placed.some(p=>crosses(p,[lx,y+h,beyond[0],beyond[1]]))?null:b}
        if(l.ground&&shore.some(s=>cut(l.at[0],l.at[1],x+w/2,y+h/2,s)))return null
        // A number on the wall stays under the ground's front edge, on the wall's face.
        if(l.wall&&edge.length>1&&(y<edgeAt(x)+2||y<edgeAt(x+w)+2))return null
        if(l.wall&&foot.length>1&&(y+h>footAt(x)-1||y+h>footAt(x+w)-1))return null
        // A tag that names a line on the ground stands off the ground.
        if(l.off&&outline.length>2&&[[x,y],[x+w,y],[x,y+h],[x+w,y+h],[x+w/2,y+h]].some(([px,py])=>inside(px,py)))return null
        if(l.ground&&outline.length>2&&!(inside(x+w/2,y+h/2)&&inside(x+w*.25,y+h)&&inside(x+w*.75,y+h)&&inside(x+w*.25,y)&&inside(x+w*.75,y)))return null
        return b
      }
      for(const [dx,dy,align,valign] of [[0,0],...(l.tries||[])]){
        let [x,y]=corner(l.at[0]+dx,l.at[1]+dy,align||l.align,valign||l.valign)
        if(l.keep){x=Math.max(EDGE,Math.min(width-EDGE-w,x));y=Math.max(EDGE,Math.min(height-EDGE-h,y))}
        box=fits(x,y)
        if(box)break
      }
      // A tag that names the ground and found none of its set places takes
      // the nearest clear place on that ground, nearest first, 10 px apart.
      if(!box&&l.ground)for(const [dx,dy] of near){
        const [x,y]=corner(l.at[0]+dx,l.at[1]+dy,l.align,l.valign)
        box=fits(x,y)
        if(box)break
      }
      // A side with no room for its tag is named from just beyond its back
      // edge, nearest first, with a lead onto its own ground.
      if(!box&&l.out)for(const [dx,dy] of near){
        if(dy>0)continue
        const [x,y]=corner(l.out[0]+dx,l.out[1]+dy,'center','bottom')
        box=fits(x,y,l.outLead)
        if(box){lead=l.outLead;break}
      }
      if(!box){show(it,false);continue}
      placed.push(box)
      put(it,box.x,box.y)
      show(it,true)
      if(lead){
        const [tx,ty]=lead,cx=Math.max(box.x+6,Math.min(box.x+w-6,tx)),cy=ty<box.y?box.y:ty>box.y+h?box.y+h:null
        if(cy!==null&&Math.abs(cy-ty)>3)path+='M'+tx.toFixed(1)+' '+ty.toFixed(1)+'L'+cx.toFixed(1)+' '+cy.toFixed(1)
      }
    }
    for(const it of items.values())if(!it.used)show(it,false)
    if(path!==lastPath){lastPath=path;lead.setAttribute('d',path)}
    const m=spec.marks||''
    if(m!==lastMarks){lastMarks=m;marks.setAttribute('d',m)}
    // A dimension path along the ground with an end stop across each end,
    // from the marker to break-even (or to the last tested delay).
    let gain='',loss=''
    for(const s of spec.spans||[]){
      const pts=s.pts,a=pts[0],b=pts.at(-1)
      if(!(Math.hypot(b[0]-a[0],b[1]-a[1])>16))continue
      const stop=(p,q)=>{const len=Math.hypot(q[0]-p[0],q[1]-p[1])||1,nx=-(q[1]-p[1])/len*5,ny=(q[0]-p[0])/len*5;return 'M'+f(p[0]+nx)+' '+f(p[1]+ny)+'L'+f(p[0]-nx)+' '+f(p[1]-ny)}
      const d='M'+pts.map(p=>f(p[0])+' '+f(p[1])).join('L')+stop(a,pts[1])+stop(b,pts.at(-2))
      if(s.tone==='loss')loss+=d;else gain+=d
    }
    if(gain!==lastRoom){lastRoom=gain;room.setAttribute('d',gain)}
    if(loss!==lastPast){lastPast=loss;past.setAttribute('d',loss)}
    const pin=spec.pin||''
    if(pin!==lastPin){lastPin=pin;pinLead.setAttribute('d',pin)}
  }
  const f=n=>n.toFixed(1)
  return {
    place,
    // The host size changed: positions are rewritten on the next place().
    reset(){for(const it of items.values()){it.x=it.y=NaN}},
    release(){layer.remove();for(const it of items.values())it.node.remove();items.clear()},
    // The map is back after a lost graphics context: labels fill in on the next place().
    attach(){if(!layer.isConnected)host.append(layer)}
  }
}

// Whether a segment [x0,y0,x1,y1] passes through a box grown by a 3 px
// margin: the segment is clipped against the box (Liang-Barsky).
function crosses(b,[x0,y0,x1,y1]){
  const m=3,dx=x1-x0,dy=y1-y0
  let t0=0,t1=1
  for(const [p,q] of [[-dx,x0-(b.x-m)],[dx,b.x+b.w+m-x0],[-dy,y0-(b.y-m)],[dy,b.y+b.h+m-y0]]){
    if(p===0){if(q<0)return false;continue}
    const r=q/p
    if(p<0){if(r>t1)return false;if(r>t0)t0=r}
    else{if(r<t0)return false;if(r<t1)t1=r}
  }
  return t0<=t1
}

// Every label of the map in priority order, from the map's state and a
// projection. at(u,v,where) returns host px for a grid point: 'top' on the
// surface; 'front' on the cost axis, the foot of the base under the front
// edge; 'foot' where the front wall meets the base; 'back', 'left' and
// 'right' just outside that edge of the map ('right' on the base's edge, the
// delay axis); 'level' is height u (in R) at the front wall's left edge.
// d holds the texts and positions:
//   {cols, rows, columns, delays, names:[cost, delay], short,
//    mark:{u,v,row,delay} (row: the measured row of the delay in use or null; delay: its exact tick text),
//    exit:{u,v,edge,gain:'before'|'after'}|null, everywhere:'gain'|'loss'|null,
//    zero:[[u0,v0,u1,v1],...] the break-even line, spans, levels,
//    hover:{u,v,text,tone}|null, ghost:{u,v}|null}
// The scale is placed first, so every tag steps around the numbers; the tags
// that name things on the map keep off its drawn lines.
// The box around two boxes, either of which may be missing.
export function join(a,b){
  if(!a||!b)return a||b||null
  const x=Math.min(a.x,b.x),y=Math.min(a.y,b.y)
  return {x,y,w:Math.max(a.x+a.w,b.x+b.w)-x,h:Math.max(a.y+a.h,b.y+b.h)-y}
}

export function mapSpec(d,at,{width,height,avoid=[]}){
  // A phone, upright or on its side, gets the compact set.
  const labels=[],compact=width<700||height<500
  const nudge=(p,dx,dy)=>p?[p[0]+dx,p[1]+dy]:null
  const names=compact&&d.short?d.short:d.names
  // The drawn data a tag keeps off: break-even and the marker's row and column.
  const lines=[]
  const seg=(p,q)=>{if(p&&q)lines.push([p[0],p[1],q[0],q[1]])}
  for(const s of d.zero||[])seg(at(s[0],s[1],'top'),at(s[2],s[3],'top'))
  const shore=lines.slice()
  const along=f=>{let prev=null;for(let k=0;k<=8;k++){const p=f(k/8);seg(prev,p);prev=p}}
  along(t=>at(t*(d.cols-1),d.mark.v,'top'))
  along(t=>at(d.mark.u,t*(d.rows-1),'top'))
  // The front wall's foot and the cost axis: a tag never stands on the base.
  seg(at(0,0,'foot'),at(d.cols-1,0,'foot'))
  seg(at(0,0,'front'),at(d.cols-1,0,'front'))
  // The marker on the cost axis is a caret, joined to its line down the front
  // wall; its exact value is in the bar's stepper, so no tick is ever covered.
  const foot=at(d.mark.u,0,'foot'),axis=at(d.mark.u,0,'front')
  labels.push({key:'mark-cost',kind:'caret',text:'',at:nudge(axis,0,1),valign:'top',keep:true})
  seg(foot,axis)
  // The marker's column runs down the front wall too: a level number steps off it.
  seg(at(d.mark.u,0,'top'),foot)
  const path=(p,q)=>p&&q?'M'+p[0].toFixed(1)+' '+p[1].toFixed(1)+'L'+q[0].toFixed(1)+' '+q[1].toFixed(1):''
  // The row runs off the surface's right edge down the side to its delay tick.
  const end=at(d.cols-1,d.mark.v,'top'),side=at(0,d.mark.v,'right')
  seg(end,side)
  const pin=path(foot,axis)+path(end,side)
  // The numbered ticks, both ends first. A tick with a number gets a full
  // mark, the steps between a short one.
  const tick=(key,text,p,align,valign,tone)=>labels.push({key,kind:'tick',text,at:p,align,valign,tone})
  const order=(n,k,also)=>[...new Set([0,n-1,also,...Array.from({length:n},(_,i)=>i).filter(i=>i>0&&i<n-1&&i%k===0)])].filter(i=>i>=0)
  let marks=''
  const mark=(p,dx,dy)=>{if(p)marks+='M'+p[0].toFixed(1)+' '+p[1].toFixed(1)+'l'+dx+' '+dy}
  const left=at(0,0,'front'),last=at(d.cols-1,0,'front')
  const room=left&&last?Math.abs(last[0]-left[0]):width
  // A phone numbers the ends and the middle of the cost axis (its word budget
  // also pays for the R scale); every column keeps its tick mark.
  const every=compact?tickEvery(d.cols,3*56,56):tickEvery(d.cols,room+30,34)
  for(let i=0;i<d.cols;i++)mark(at(i,0,'front'),0,i%every?3:6)
  for(const i of order(d.cols,every,-1))tick('c'+i,d.columns[i],nudge(at(i,0,'front'),0,compact?15:16),'center','top')
  // The delay axis runs up the base's right edge. The delay in use is its
  // highlighted tick, always numbered; a drag or the bar's stepper changes it.
  // A delay between the measured rows (mark.row null) gets its own tick with
  // its exact value where the row line ends, placed first so the row ticks it
  // would touch give way.
  const low=at(0,0,'right'),high=at(0,d.rows-1,'right')
  const tall=low&&high?Math.abs(low[1]-high[1]):200
  // A phone numbers the delay axis at its ends and up to two steps between
  // (0, 30, 60 and 90 min); each rib between them keeps its mark.
  const step=compact?tickEvery(d.rows,4*44,44):tickEvery(d.rows,tall+20,22)
  const row=d.mark.row??-1
  for(let j=0;j<d.rows;j++)mark(at(0,j,'right'),j%step?3:6,0)
  if(row<0){mark(side,6,0);tick('mark-delay',d.mark.delay,nudge(side,10,0),'left','middle','mark')}
  for(const j of order(d.rows,step,row))tick('r'+j,d.delays[j],nudge(at(0,j,'right'),10,0),'left','middle',j===row?'mark':'')
  // Axis names: the cost name under its numbers, the delay name over its top tick.
  labels.push({key:'name-cost',kind:'name',text:names[0],at:nudge(at((d.cols-1)/2,0,'front'),0,compact?36:40),valign:'top',keep:true,tries:[[-70,0],[70,0]]})
  labels.push({key:'name-delay',kind:'name',text:names[1],at:nudge(high,8,compact?-14:-16),align:'left',valign:'bottom',keep:true,tries:[[0,-10],[0,-40],[-90,0],[-90,-30]]})
  // Result levels in R, numbered on the face of the no-delay cut as on a
  // contour map: each in a gap of its own engraved line, sliding along it
  // until no drawn line crosses it, with a tick where the line meets the
  // wall's edge. Zero first, then the outer levels, so a short wall keeps the
  // ones that frame the scale. The lowest is numbered last. The foot, the
  // level the block stands on, is the wall's bottom edge on the base line: a
  // number centred on it would hang half off the wall, so it has none, and no
  // tick that would name nothing.
  const foot0=Math.min(...(d.levels||[]).map(l=>l.value)),lv=(d.levels||[]).filter(l=>!l.foot)
  const ranked=[...lv].sort((a,b)=>(a.value!==0)-(b.value!==0)||(a.value===foot0)-(b.value===foot0)||Math.abs(b.value)-Math.abs(a.value)||b.value-a.value)
  let numbered=0
  for(const l of ranked){
    const p=at(l.value,0,'level')
    if(!p||compact&&numbered>=2)continue
    numbered++
    mark(p,-5,0)
    labels.push({key:'level'+l.value,kind:'level',text:l.text,value:l.value,at:nudge(p,compact?6:8,0),align:'left',valign:'middle',clear:true,wall:true,tries:[12,24,36,48,64,80,100,124,150].map(dx=>[dx,0])})
  }
  // The room left before break-even: a path on the ground itself, from the
  // marker along its row or column to the limit, so it rises and falls with
  // the relief it measures. It rides 2 px over the marker's own line.
  // Their tags are placed after the break-even tag, so a tag named from off
  // its path never takes the place that names the line.
  const spans=[],named=[]
  for(const [key,s] of [['span-cost',d.spans?.cost],['span-delay',d.spans?.delay]]){
    if(!s)continue
    const cost=key==='span-cost',n=Math.max(8,Math.ceil(Math.abs(s.b-s.a)*4))
    const pts=[]
    for(let k=0;k<=n;k++){
      const t=s.a+(s.b-s.a)*k/n,p=cost?at(t,d.mark.v,'top'):at(d.mark.u,t,'top')
      if(p)pts.push([p[0],p[1]-2])
    }
    if(pts.length<2)continue
    const p=pts[0],q=pts.at(-1)
    spans.push({pts,tone:s.tone,open:!s.text})
    for(let k=1;k<pts.length;k++)lines.push([pts[k-1][0],pts[k-1][1],pts[k][0],pts[k][1]])
    if(!s.text)continue
    const mid=pts[pts.length>>1],off=t=>{const r=pts[Math.round(t*(pts.length-1))];return [r[0]-mid[0],r[1]-mid[1]]}
    const ts=[.5,.32,.68,.18,.82]
    // Beside its own line, sliding along it to stay clear, then on the other side.
    // A line seen in perspective slopes, so the tag may stand a little higher
    // off it; on the other side it clears the marker's row line too.
    // With no room beside it (a path along the sloping back edge), it is named
    // from just above, with a lead onto the middle of its path.
    if(cost)named.push({key,kind:'span',text:s.text,tone:s.tone,at:nudge(mid,0,-6),valign:'bottom',clear:true,
      tries:[...[0,-8,-16].flatMap(dy=>ts.map(t=>{const [x,y]=off(t);return [x,y+dy]})),...[12,26,38].flatMap(dy=>ts.map(t=>{const [x,y]=off(t);return [x,y+dy,null,'top']}))],
      out:nudge(mid,0,-26),outLead:mid})
    else named.push({key,kind:'span',text:s.text,tone:s.tone,at:nudge(mid,8,0),align:'left',clear:true,
      tries:[...ts.map(t=>off(t)),...ts.map(t=>{const [x,y]=off(t);return [x-16,y,'right']})]})
  }
  // The point under the pointer is read beside it, before the side tags take the room.
  const slot=labels.length
  if(d.hover)labels.push({key:'hover',kind:'hover',text:d.hover.text,tone:d.hover.tone,at:nudge(at(d.hover.u,d.hover.v,'top'),0,-14),valign:'bottom',clear:true,
    tries:[[0,48,null,'top'],[16,0,'left','middle'],[-16,0,'right','middle'],[0,-30],[16,-24,'left'],[-16,-24,'right'],[16,24,'left','top'],[-16,24,'right','top'],[0,-50],[0,70,null,'top']]})
  // The break-even line is named where it leaves the map; each side of it is
  // named on its own ground.
  // One word each: the first screen's word budget pays for the numbered delay axis.
  const gainTag={key:'gain',kind:'side',text:'profit',tone:'gain',clear:true,ground:true},lossTag={key:'loss',kind:'side',text:'loss',tone:'loss',clear:true,ground:true}
  // Where a side too small for its tag is named from: just beyond the back
  // edge over it, with a lead onto that side's ground.
  const beyond=u=>({out:nudge(at(u,d.rows-1,'back'),0,-4),outLead:at(u,(d.rows-1)*.94,'top')})
  const inside=[[0,0],[0,26],[-30,0],[30,0],[0,52],[-30,26],[30,26],[-60,0],[60,0],[0,-26],[-60,26],[60,26],[0,78],[-30,52],[30,52],[40,78],[40,104],[0,104],[40,130],[0,130],[40,156],[-40,104],[0,156],[80,52],[80,104],[80,156],[80,182],[40,182],[0,182],[120,130],[120,182],[80,208],[40,208],[50,40],[60,52],[90,40],[90,64]]
  if(d.exit){
    const e=d.exit,p=at(e.u,e.v,e.edge)
    if(e.edge==='back'||e.edge==='front'){
      const out=e.edge==='back'?-1:1,base=nudge(p,0,out*8),valign=out<0?'bottom':'top'
      labels.push({key:'line',kind:'line',text:'break-even',at:base,valign,lead:p,clear:true,off:true,tries:[[0,out*24],[-72,0],[72,0],[-72,out*24],[72,out*24],[0,-out*44]]})
      const before=e.gain==='before'?gainTag:lossTag,after=e.gain==='before'?lossTag:gainTag
      const v=e.edge==='back'?(d.rows-1)*.84:(d.rows-1)*.16,flip=out<0?1:-1
      labels.push({...before,at:at(e.u*.48,v,'top'),tries:inside.map(([x,y])=>[x,y*flip]),...beyond(e.u*.5)})
      labels.push({...after,at:at(e.u+(d.cols-1-e.u)*.52,v,'top'),tries:inside.map(([x,y])=>[x,y*flip]),...beyond(e.u+(d.cols-1-e.u)*.5)})
    }else{
      const out=e.edge==='left'?-1:1,align=out<0?'right':'left',base=nudge(p,out*8,0)
      labels.push({key:'line',kind:'line',text:'break-even',at:base,align,lead:p})
      const below=e.gain==='before'?gainTag:lossTag,above=e.gain==='before'?lossTag:gainTag
      const u=e.edge==='left'?(d.cols-1)*.3:(d.cols-1)*.7
      labels.push({...above,at:at(u,e.v+(d.rows-1-e.v)*.5,'top'),tries:inside,...beyond(u)})
      labels.push({...below,at:at(u,e.v*.5,'top'),tries:inside})
    }
  }else if(d.everywhere){
    const tag=d.everywhere==='gain'?gainTag:lossTag
    labels.push({...tag,text:tag.text+' everywhere',at:nudge(at((d.cols-1)/2,d.rows-1,'back'),0,-8),valign:'bottom'})
  }
  const named0=labels.findIndex(l=>l.key==='line')
  labels.splice(named0>=0?named0+1:slot,0,...named)
  if(d.ghost)labels.push({key:'ghost',kind:'ghost',text:'in use',at:nudge(at(d.ghost.u,d.ghost.v,'top'),12,-8),align:'left',clear:true,ground:true,tries:[[-24,-8],[0,22],[-24,22],[12,-34],[-24,-34],[12,-56,'center'],[-40,-8,'right'],[12,30],[-40,30,'right']]})
  // The ground's front edge, for the tags that name the ground to stay on it,
  // and its whole outline: front, right side, back and left side.
  const edge=[],outline=[]
  for(let k=0;k<=12;k++){const p=at(k/12*(d.cols-1),0,'top');if(p)edge.push(p)}
  const rim=(f,n)=>{for(let k=0;k<n;k++){const p=f(k/n);if(p)outline.push(p)}}
  rim(t=>at(t*(d.cols-1),0,'top'),12)
  rim(t=>at(d.cols-1,t*(d.rows-1),'top'),8)
  rim(t=>at((1-t)*(d.cols-1),d.rows-1,'top'),12)
  rim(t=>at(0,(1-t)*(d.rows-1),'top'),8)
  edge.sort((a,b)=>a[0]-b[0])
  const base=[]
  for(let k=0;k<=12;k++){const p=at(k/12*(d.cols-1),0,'foot');if(p)base.push(p)}
  base.sort((a,b)=>a[0]-b[0])
  return {labels,width,height,avoid,marks,spans,lines,pin,edge,foot:base,outline,shore}
}

// Up to four round result levels in R inside [low, high], zero always among
// them: the numbers up the wall that make the height a scale.
export function levelsOf(low,high,format){
  const span=Math.max(0,high)-Math.min(0,low)
  if(!(span>0))return [{value:0,text:format(0)}]
  const base=[.01,.02,.025,.05,.1,.2,.25,.5,1,2,5,10,20,50,100].find(b=>span/b<=3.2)||100
  const out=[]
  for(let k=Math.ceil(Math.min(0,low)/base-1e-9);k*base<=Math.max(0,high)+1e-9;k++)out.push({value:+(k*base).toFixed(6),text:format(+(k*base).toFixed(6))})
  return out
}

// The levels engraved on the walls: the round levels, and under them the
// round level the block stands on, its foot.
export function wallLevels(low,high,format){
  const round=levelsOf(low,high,format),bottom=floorLevel(round,low)
  return [{value:bottom,text:format(bottom),foot:true},...round]
}

// The round result level the relief stands on: the first round number below
// the lowest result (and below zero), on a step no coarser than half the
// levels' step, never flush with it, so the lowest ground still shows a wall
// under it, zero is always on the wall, and no blank band runs under the data.
// The wall's levels (wallLevels) already carry that floor as their foot: it
// is kept, so the block stands on the level the wall numbers there.
export function floorLevel(levels,low){
  const foot=levels.find(l=>l.foot)
  if(foot)return foot.value
  const step=levels.length>1?levels[1].value-levels[0].value:.1
  const q=[100,50,20,10,5,2,1,.5,.25,.2,.1,.05,.025,.02,.01,.005,.002,.001].find(n=>n<=step/2+1e-12)||step/2
  const least=Math.min(0,low)
  let k=Math.floor(least/q+1e-9)
  if(least-k*q<q*.3)k--
  return +(k*q).toFixed(6)
}

// Which numbered ticks a narrow map keeps: both ends and evenly spaced ones
// between, so 0 to 12 bps reads 0, 4, 8, 12 on a phone and every step wide.
export function tickEvery(count,room,each){
  const fit=Math.max(2,Math.floor(room/each))
  if(fit>=count)return 1
  for(let k=2;k<count;k++)if((count-1)%k===0&&(count-1)/k+1<=fit)return k
  return count-1
}
