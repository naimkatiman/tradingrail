import { scrubber } from './scrub.js'
import { phone } from './clay-world.js'
import { shore } from './lab-relief.js'
import { mapLabels, mapSpec, join } from './lab-labels.js'
import { markScrub, heldChip } from './lab-gesture.js'

// The cost map without depth, for Lite, browsers without WebGL and after a
// lost context: the same map seen from above, the same colours shaded as if
// lit from the front left, the same break-even line, marker, labels and
// gestures, and thin contour lines every data.step (named in the sheet) that
// the model, which shows height as height, does not draw. Spread cost runs
// left to right, delay bottom to top.
// Both sides start saturated at zero, as on the model. The height the model
// stands up is read in the strip under the map: every tested delay's result
// across the costs, numbered in R, with the marked delay drawn bold through
// exact readings, so the flat map loses no number the model shows.
const RIM=10,GAP=14
const ramp=[[0,[134,199,169]],[.6,[79,158,128]],[1,[35,97,76]]],sink=[[0,[230,152,122]],[.6,[204,114,83]],[1,[146,56,40]]]
function tone(list,t){
  for(let k=1;k<list.length;k++)if(t<=list[k][0]){
    const [a,p]=list[k-1],[b,q]=list[k],s=(t-a)/(b-a||1)
    return [p[0]+(q[0]-p[0])*s,p[1]+(q[1]-p[1])*s,p[2]+(q[2]-p[2])*s]
  }
  return list.at(-1)[1]
}
// The map as an image: result colour times a soft light from the front left.
function raster(field,doc){
  const {cols,rows}=field,w=(cols-1)*28+1,h=(rows-1)*28+1
  const canvas=doc.createElement('canvas')
  canvas.width=w;canvas.height=h
  const pen=canvas.getContext('2d')
  if(!pen)return ''
  const image=pen.createImageData(w,h),px=image.data
  const span=Math.max(1e-6,field.high-field.low),e=.12
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const u=x/(w-1)*(cols-1),v=(1-y/(h-1))*(rows-1),r=field.at(u,v)
    const ground=field.trust(u,v)<.999?[201,206,216]:r>=0?tone(ramp,Math.min(1,r/Math.max(field.high,1e-6))):tone(sink,Math.min(1,r/Math.min(field.low,-1e-6)))
    const sx=(field.at(u+e,v)-field.at(u-e,v))/span*3.2,sz=(field.at(u,v+e)-field.at(u,v-e))/span*3.2
    const light=Math.max(.8,Math.min(1.12,1-(sx*.6-sz*.45)*.5))
    const c=ground
    const o=(y*w+x)*4
    px[o]=Math.min(255,c[0]*light);px[o+1]=Math.min(255,c[1]*light);px[o+2]=Math.min(255,c[2]*light);px[o+3]=255
  }
  pen.putImageData(image,0,0)
  return canvas.toDataURL('image/png')
}

export function flatBoard(host,targets,handlers){
  const svg=host.querySelector('svg'),doc=host.ownerDocument,labels=mapLabels(host),chip=heldChip(host)
  let data=null,field=null,area=null,picture='',avoid=[],box=null
  const mark={u:0,v:0},view={ghost:null,bead:null,hover:null,text:null}
  let held=false,frame=0,finger=null,recheck=0,seen=''
  const px=u=>area.left+u/(field.cols-1)*(area.right-area.left)
  const py=v=>area.bottom-v/(field.rows-1)*(area.bottom-area.top)
  // The strip's R scale: zero and every round level inside the results.
  const ry=r=>area.cut.bottom-6-(r-area.cut.lo)/(area.cut.hi-area.cut.lo)*(area.cut.bottom-area.cut.top-12)
  function room(width,height){
    const rect=host.getBoundingClientRect()
    const near=node=>{
      if(!node||!node.getClientRects().length)return null
      const r=node.getBoundingClientRect()
      return {x:r.left-rect.left,y:r.top-rect.top,w:r.width,h:r.height}
    }
    const result=join(near(targets.result),near(targets.result?.querySelector('.lab-what'))),bar=near(targets.bar)
    avoid=[result,bar].filter(Boolean)
    const top=result?result.y+result.h:80,below=bar?bar.y:height
    if(result&&bar&&bar.x+bar.w<width*.5&&width>height*1.5)return {top:104,bottom:48,left:Math.max(result.x+result.w,bar.x+bar.w)+28,right:96}
    // Room for the 0 tick under the left edge and the delay numbers beside the right one.
    if(phone({width}))return {top:top+50,bottom:height-below+66,left:28,right:62}
    return {top:top+64,bottom:height-below+74,left:Math.max(48,width*.05),right:Math.max(120,width*.09)}
  }
  function layout(){
    const width=host.clientWidth,height=host.clientHeight
    if(width<2||height<2||!field){area=null;return}
    const inset=room(width,height),small=phone({width})
    const roomW=Math.max(0,width-inset.left-inset.right),roomH=Math.max(0,height-inset.top-inset.bottom)
    // The map keeps the model's proportions: deeper than wide on a phone, half as deep on a wide screen.
    const ratio=small?.95:.42,strip=small?92:104,mapH=Math.max(0,roomH-strip-GAP-RIM*2)
    let w=roomW,h=w*ratio
    if(h>mapH){h=mapH;w=h/ratio}
    const left=inset.left+(roomW-w)/2,top=inset.top+(roomH-h-strip-GAP-RIM*2)/2
    const bottom=top+Math.max(0,h),[lo,hi]=reach()
    area={left,top,right:left+Math.max(0,w),bottom,width,height,cut:{top:bottom+RIM+GAP,bottom:bottom+RIM+GAP+strip,lo,hi}}
    labels.reset()
    draw()
  }
  // The strip's R range: zero, every measured result and every exact reading
  // of the marked delay, which between rows may lie past them all, padded.
  function reach(){
    const r=(view.cut||[]).map(p=>p.r).filter(n=>n!=null)
    const lo=Math.min(0,field.low,...r),hi=Math.max(0,field.high,...r),pad=(hi-lo||1)*.06
    return [lo-pad,hi+pad]
  }
  const path=list=>list.map(s=>'M'+px(s[0]).toFixed(1)+' '+py(s[1]).toFixed(1)+'L'+px(s[2]).toFixed(1)+' '+py(s[3]).toFixed(1)).join('')
  function draw(){
    if(!area||!field)return
    const {left,top,right,bottom}=area,w=right-left,h=bottom-top
    if(w<2||h<2){svg.innerHTML='';return}
    let out='<rect class="lab-plinth" x="'+(left-RIM)+'" y="'+(top-RIM)+'" width="'+(w+RIM*2)+'" height="'+(h+RIM*2)+'" rx="12"/>'
    out+='<image href="'+picture+'" x="'+left+'" y="'+top+'" width="'+w+'" height="'+h+'" preserveAspectRatio="none"/>'
    const step=data.step,levels=[]
    for(let k=Math.ceil(field.low/step);k*step<=field.high;k++)if(k)levels.push(k*step)
    out+='<path class="lab-contour" d="'+levels.map(level=>path(shore(field,6,level))).join('')+'"/>'
    const zero=path(shore(field,8,0))
    out+='<path class="lab-shore-case" d="'+zero+'"/><path class="lab-shore" d="'+zero+'"/>'
    out+=strip()
    out+='<g class="lab-moving"></g>'
    svg.innerHTML=out
    frame=0
    moving()
  }
  // Every tested delay as a faint line of its measured results; zero and the
  // round levels numbered on whichever end of the strip the lines leave clear.
  function strip(){
    const {left,right,cut}=area,{cols,rows,value,known}=field
    let out='<rect class="lab-plinth" x="'+(left-RIM)+'" y="'+(cut.top-RIM+4)+'" width="'+(right-left+RIM*2)+'" height="'+(cut.bottom-cut.top+RIM*2-8)+'" rx="10"/>'
    const lines=[]
    for(let j=0;j<rows;j++){
      let d='',pen='M'
      for(let i=0;i<cols;i++){
        if(!known[j*cols+i]){pen='M';continue}
        d+=pen+px(i).toFixed(1)+' '+ry(value[j*cols+i]).toFixed(1);pen='L'
      }
      lines.push(d)
    }
    out+='<path class="lab-rows" d="'+lines.join('')+'"/>'
    const shown=(data.levels||[]).filter(l=>l.value>=cut.lo&&l.value<=cut.hi)
    for(const l of shown)if(l.value)out+='<path class="lab-level" d="M'+left.toFixed(1)+' '+ry(l.value).toFixed(1)+'H'+right.toFixed(1)+'"/>'
    out+='<path class="lab-zero" d="M'+left.toFixed(1)+' '+ry(0).toFixed(1)+'H'+right.toFixed(1)+'"/>'
    return out
  }
  // The levels the strip numbers: zero first, then the largest, as on the
  // wall; two on a phone. Each sits beside its line where no drawn line, the
  // marker or another number passes; one with no clear place is left out.
  function numbers(){
    const {left,right,cut}=area,small=phone({width:area.width}),{cols,rows,value,known}=field
    const shown=(data.levels||[]).filter(l=>l.value>=cut.lo&&l.value<=cut.hi&&(l.value===0||ry(l.value)-ry(cut.hi)>8)&&ry(cut.lo)-ry(l.value)>14)
    const order=[...shown].sort((a,b)=>(a.value!==0)-(b.value!==0)||Math.abs(b.value)-Math.abs(a.value)||b.value-a.value).slice(0,small?2:4)
    const lines=[]
    for(let j=0;j<rows;j++)lines.push(Array.from({length:cols},(_,i)=>known[j*cols+i]?[px(i),ry(value[j*cols+i])]:null))
    lines.push((view.cut||[]).map(p=>p.r==null?null:[px(p.u),ry(p.r)]))
    const x0=px(mark.u),taken=[]
    const clear=(x,y,w,h)=>{
      if(x0>x-4&&x0<x+w+4)return false
      if(taken.some(t=>x<t.x+t.w+6&&t.x<x+w+6&&y<t.y+t.h+2&&t.y<y+h+2))return false
      for(const line of lines)for(let k=1;k<line.length;k++){
        const p=line[k-1],q=line[k]
        if(!p||!q||q[0]<x-2||p[0]>x+w+2)continue
        // The segment's y range across the box, padded by the stroke.
        const ya=p[1]+(q[1]-p[1])*Math.max(0,Math.min(1,(x-2-p[0])/((q[0]-p[0])||1))),yb=p[1]+(q[1]-p[1])*Math.max(0,Math.min(1,(x+w+2-p[0])/((q[0]-p[0])||1)))
        if(Math.max(ya,yb)>y-2&&Math.min(ya,yb)<y+h+2)return false
      }
      return true
    }
    let out=''
    for(const l of order){
      const y=ry(l.value),w=l.text.length*7.2+2,h=12
      const spots=[[left+4,y-h-3],[right-4-w,y-h-3],[left+4,y+3],[right-4-w,y+3],[left+(right-left)*.3,y-h-3],[left+(right-left)*.55,y-h-3],[left+(right-left)*.3,y+3],[left+(right-left)*.55,y+3]]
      const at=spots.find(([x,top])=>top>cut.top-RIM+6&&top+h<cut.bottom+RIM-6&&clear(x,top,w,h))
      if(!at)continue
      taken.push({x:at[0],y:at[1],w,h})
      out+='<text class="lab-cut-num" x="'+at[0].toFixed(1)+'" y="'+(at[1]+h-1).toFixed(1)+'">'+l.text+'</text>'
    }
    return out
  }
  // The marked delay through exact readings: green above zero, terracotta below.
  function bold(){
    const c=view.cut||[],{cut}=area
    if(!c.length)return ''
    let d='',fill='',pen='M',run=[]
    const close=()=>{if(run.length>1)fill+='M'+run[0][0].toFixed(1)+' '+ry(0).toFixed(1)+run.map(p=>'L'+p[0].toFixed(1)+' '+p[1].toFixed(1)).join('')+'L'+run.at(-1)[0].toFixed(1)+' '+ry(0).toFixed(1)+'Z';run=[]}
    for(const p of c){
      if(p.r==null){pen='M';close();continue}
      const q=[px(p.u),ry(p.r)]
      d+=pen+q[0].toFixed(1)+' '+q[1].toFixed(1);pen='L';run.push(q)
    }
    close()
    const z=ry(0).toFixed(1),w=(area.right-area.left+2*RIM).toFixed(1),x=(area.left-RIM).toFixed(1)
    return '<clipPath id="lab-cut-up"><rect x="'+x+'" y="'+(cut.top-RIM)+'" width="'+w+'" height="'+(z-cut.top+RIM).toFixed(1)+'"/></clipPath>'
      +'<clipPath id="lab-cut-down"><rect x="'+x+'" y="'+z+'" width="'+w+'" height="'+(cut.bottom-z+RIM).toFixed(1)+'"/></clipPath>'
      +'<path class="lab-cut-gain" clip-path="url(#lab-cut-up)" d="'+fill+'"/><path class="lab-cut-loss" clip-path="url(#lab-cut-down)" d="'+fill+'"/>'
      +'<path class="lab-cut" d="'+d+'"/>'
  }
  // The marker, the costs in use, the bead and the hover dot: redrawn on change.
  function moving(){
    if(!area||!field)return
    const g=svg.querySelector('.lab-moving')
    if(!g)return
    const x=px(mark.u),y=py(mark.v),{left,top,right,bottom}=area
    let out=bold()+numbers()
    out+='<path class="lab-cross" d="M'+x.toFixed(1)+' '+(top-RIM+2)+'V'+(bottom+RIM-2)+'M'+(left-RIM+2)+' '+y.toFixed(1)+'H'+(right+RIM-2)+'"/>'
    const r=(view.cut||[]).find(p=>Math.abs(p.u-mark.u)<.026&&p.r!=null)
    if(r)out+='<circle class="lab-cut-dot" cx="'+x.toFixed(1)+'" cy="'+ry(r.r).toFixed(1)+'" r="4.5"/>'
    if(view.bead!=null)out+='<circle class="lab-bead" cx="'+px(view.bead).toFixed(1)+'" cy="'+y.toFixed(1)+'" r="5.5"/>'
    if(view.ghost)out+='<circle class="lab-ghost" cx="'+px(view.ghost.u).toFixed(1)+'" cy="'+py(view.ghost.v).toFixed(1)+'" r="6.5"/>'
    if(view.hover)out+='<circle class="lab-dot" cx="'+px(view.hover.u).toFixed(1)+'" cy="'+py(view.hover.v).toFixed(1)+'" r="5"/>'
    out+='<circle class="lab-pin'+(held?' held':'')+'" cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="'+(held?11:9)+'"/>'
    g.innerHTML=out
    // The pin is kept clear of every label, as on the model.
    const keep=[...avoid,{x:x-14,y:y-14,w:28,h:28,soft:true},...(view.ghost?[{x:px(view.ghost.u)-10,y:py(view.ghost.v)-10,w:20,h:20,soft:true}]:[]),{x:left-RIM,y:area.cut.top-RIM,w:right-left+RIM*2,h:area.cut.bottom-area.cut.top+RIM*2}]
    // The tags keep out of the kit's reading chip while it shows, and come back after.
    // A key moves the marker with no finger down: the kit floats the chip over the pin then.
    const from=finger||[x,y]
    const over=chip.at(from[0],from[1])
    if(!over)finger=null
    // The kit shows the chip after the move that draws this: look again once it can be there.
    const now=mark.u.toFixed(3)+' '+mark.v.toFixed(3),moved=now!==seen
    seen=now
    if(over)keep.push(over)
    if(over||moved){clearTimeout(recheck);recheck=setTimeout(later,300)}
    if(view.text)labels.place(mapSpec({...view.text,mark:{...view.text.mark,u:mark.u,v:mark.v},hover:view.hover&&view.text.hover?{...view.text.hover,u:view.hover.u,v:view.hover.v}:null,ghost:view.ghost,spans:view.spans},spot,{width:area.width,height:area.height,avoid:keep}))
  }
  const later=()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=0;moving()})}
  function spot(u,v,where){
    if(!area||where==='level')return null
    if(where==='front')return [px(u),area.cut.bottom+RIM-4]
    if(where==='foot')return [px(u),area.bottom]
    if(where==='back')return [px(u),area.top-RIM]
    if(where==='left')return [area.left-RIM,py(v)]
    if(where==='right')return [area.right+RIM,py(v)]
    return [px(u),py(v)]
  }
  function locate(event,strict){
    if(!area||!field)return null
    if(strict||!box)box=host.getBoundingClientRect()
    const x=event.clientX-box.left,y=event.clientY-box.top
    if(held||event.type!=='pointermove')finger=[x,y]
    const u=(x-area.left)/(area.right-area.left)*(field.cols-1)
    // A finger on the strip reads along the marked delay's line: it moves the cost only.
    const strip=y>=area.cut.top-RIM&&y<=area.cut.bottom+RIM
    const v=strip?mark.v:(area.bottom-y)/(area.bottom-area.top)*(field.rows-1)
    if(!Number.isFinite(u)||!Number.isFinite(v))return null
    const pad=.45
    if(strict&&(u<-pad||u>field.cols-1+pad||v<-pad||v>field.rows-1+pad))return null
    return {u:Math.min(field.cols-1,Math.max(0,u)),v:Math.min(field.rows-1,Math.max(0,v))}
  }
  const scrub=scrubber(host,{...markScrub(handlers,locate,()=>area&&field?[px(mark.u),py(mark.v)]:null),span:()=>{
    if(!area||!field)return [0,0,host.clientWidth||1,0]
    box=host.getBoundingClientRect()
    const y=py(mark.v)
    return [area.left,y,area.right,y]
  }})
  const watch=new ResizeObserver(layout)
  watch.observe(host)
  return {
    set(next){
      data=next
      field=next.field
      picture=raster(field,doc)
      const w=handlers.where()
      mark.u=w.u;mark.v=w.v
      layout()
    },
    mark(at){mark.u=at.u;mark.v=at.v;later()},
    // A marked delay whose readings change the strip's range redraws the strip on the new scale.
    show(next){
      Object.assign(view,next)
      const [lo,hi]=area&&next.cut?reach():[]
      if(area&&next.cut&&(lo!==area.cut.lo||hi!==area.cut.hi))layout()
      else later()
    },
    grip(on){held=on;later()},
    sync(){scrub.sync()},
    destroy(){
      cancelAnimationFrame(frame)
      clearTimeout(recheck)
      watch.disconnect()
      scrub.destroy()
      labels.release()
      svg.innerHTML=''
    }
  }
}
