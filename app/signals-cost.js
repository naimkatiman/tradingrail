import { scrubber } from './scrub.js'
import { niceScale } from './scale.js'
import { evenWords, evenBand } from './signals-even.js'
import { multiple } from './ui.js'

const f=v=>v.toFixed(1)
const plain=v=>(v>0?'+':v<0?'−':'')+Math.abs(+v.toPrecision(6))+'R'
const text=(kind,x,y,body,anchor='start')=>'<text class="'+kind+'" x="'+f(x)+'" y="'+f(y)+'" text-anchor="'+anchor+'">'+body+'</text>'

// The product's own picture: one history replayed at every spread. The top
// edge is the result before costs. Each cost takes a layer from it, the layer
// of the cost being moved widens as that cost grows, and what is left is blue.
// Where nothing is left the history breaks even; past it the blue turns to a
// red loss. The upright cut is the cost in use: drag it, or use the arrow keys.
export function costPicture(host,handlers){
  const svg=host.querySelector('svg')
  let data=null,area=null
  function layout(){
    const w=host.clientWidth,h=host.clientHeight
    if(!data||w<2||h<2)return
    const {cells,moved,max,axis,net,gross}=data,small=w<620
    const left=small?50:72,right=w-(small?14:28),top=small?38:46,bottom=h-(small?62:66)
    const known=cells.filter(c=>c.net!=null)
    if(known.length<2||bottom-top<60){svg.innerHTML='';return}
    const scale=niceScale(Math.min(0,net,...known.map(c=>c.net)),Math.max(0,gross,...known.map(c=>c.gross)),small?5:7)
    const x=v=>left+v/max*(right-left),y=v=>top+(scale.max-v)/(scale.max-scale.min)*(bottom-top),zero=y(0)
    // The fixed layer sits against the result before costs; the moving one hangs under it.
    const first=c=>c.gross-(axis==='spread'?c.fees:c.spread)
    const fixed=axis==='spread'?'fee':'spread',moving=axis==='spread'?'spread':'fee',names={spread:'Spread',fee:'Fee + slippage'}
    const edge=(list,value)=>list.map(c=>f(x(c.cost))+' '+f(y(value(c)))).join('L')
    const back=(list,value)=>edge(list.slice().reverse(),value)
    const layer=(kind,a,b)=>'<path class="'+kind+'" d="M'+edge(known,a)+'L'+back(known,b)+'Z"/>'
    // Everything above zero is drawn in the cost and result colours, everything below it as loss.
    let body='<defs><clipPath id="sp-above"><rect x="0" y="0" width="'+f(w)+'" height="'+f(zero)+'"/></clipPath><clipPath id="sp-below"><rect x="0" y="'+f(zero)+'" width="'+f(w)+'" height="'+f(h)+'"/></clipPath></defs>'
    for(const v of scale.ticks)body+='<path class="grid" d="M'+f(left)+' '+f(y(v))+'H'+f(right)+'"/>'+text('sp-axis',left-10,y(v)+5,plain(v),'end')
    body+='<g clip-path="url(#sp-above)">'+layer('cost-kept',c=>c.net,()=>0)+layer('cost-'+fixed,c=>c.gross,first)+layer('cost-'+moving,first,c=>c.net)+'</g>'+
      '<g clip-path="url(#sp-below)">'+layer('cost-lost',()=>0,c=>c.net)+'</g>'+
      '<path class="cost-before" d="M'+edge(known,c=>c.gross)+'"/><path class="cost-net" d="M'+edge(known,c=>c.net)+'"/><path class="zero" d="M'+f(left)+' '+f(zero)+'H'+f(right)+'"/>'
    const cx=x(moved),band=evenBand(data.even),unit=axis==='spread'?'bps spread':'bps slippage'
    // Names stand inside their own colour, where that colour is thick enough to hold them.
    const thick=(c,a,b)=>Math.abs(y(b(c))-y(a(c))),at=u=>known.reduce((a,b)=>Math.abs(b.cost-u*max)<Math.abs(a.cost-u*max)?b:a)
    let word=small?.66:.6
    // The name steps past the break-even band instead of lying on it.
    if(band&&Math.abs(x(word*max)-x((band[0]+band[1])/2))<(x(band[1])-x(band[0]))/2+(small?34:74))word=Math.min(.8,band[1]/max+(small?.13:.1))
    const wide=at(word),end=at(.9)
    const seat=(c,a,b,kind,word,anchor='middle')=>{
      const hi=Math.min(zero,y(a(c))),lo=Math.min(zero,y(b(c)))
      if(lo-hi>24)body+=text(kind,x(c.cost),(hi+lo)/2+6,word,anchor)
    }
    seat(wide,first,c=>c.net,'cost-name on-'+moving,small?names[moving]:names[moving]+' takes this')
    seat(end,c=>c.gross,first,'cost-name on-'+fixed,names[fixed])
    const mid=at(small?.24:.26)
    if(zero-y(mid.net)>54&&!(net>0&&cx<x(mid.cost)&&cx>x(mid.cost)-230&&!small)&&(cx<x(mid.cost)-70||cx>x(mid.cost)+90))body+=text('cost-name on-kept',x(mid.cost),(zero+y(mid.net))/2+16,'Left after costs','middle')
    const last=known.at(-1)
    if(y(last.net)-zero>34)body+=text('cost-name on-lost',right-10,Math.min(bottom-10,zero+(y(last.net)-zero)*.5+5),multiple(last.net),'end')
    // The break-even, named on the picture where the blue runs out.
    if(band){
      const a=x(band[0]),b=x(band[1]),tag=evenWords(data.even)
      body+='<rect class="cost-turn" x="'+f(a-1)+'" y="'+f(top-8)+'" width="'+f(Math.max(3,b-a+2))+'" height="'+f(bottom-top+8)+'"/>'+
        text('cost-even',Math.min(right-(small?84:104),Math.max(left+(small?84:104),(a+b)/2)),top-16,tag,'middle')
      const from=moved<band[0]?cx:b,to=moved<band[0]?a:cx,room=Math.abs(moved<band[0]?band[0]-moved:moved-band[1])
      if(to-from>(small?96:120)&&(moved<band[0]||moved>band[1])){
        const line=moved<band[0]?zero+22:zero-22,say=+room.toFixed(1)+' bps '+(moved<band[0]?'to spare':'past it')
        body+='<path class="cost-room" d="M'+f(from+4)+' '+f(line)+'H'+f(to-4)+'M'+f(from+10)+' '+f(line-5)+'L'+f(from+4)+' '+f(line)+'L'+f(from+10)+' '+f(line+5)+'M'+f(to-10)+' '+f(line-5)+'L'+f(to-4)+' '+f(line)+'L'+f(to-10)+' '+f(line+5)+'"/>'+
          text('cost-say'+(moved<band[0]?'':' past'),(from+to)/2,moved<band[0]?line+21:line-10,say,'middle')
      }
    }
    for(let v=0;v<=max;v+=small?5:axis==='spread'?2:1)body+=text('sp-axis',x(v),bottom+(small?18:20),String(v),'middle')
    if(!small)body+=text('sp-pane',right,h-8,axis==='spread'?'Spread, bps':'Slippage per side, bps','end')
    // The cut: the exact result at the cost in use.
    const flip=cx>left+(right-left)*.68,ny=y(net),side=flip?-14:14,anchor=flip?'end':'start'
    body+='<path class="cost-cut" d="M'+f(cx)+' '+f(top-8)+'V'+f(bottom)+'"/><circle class="cost-dot'+(net<0?' loss':'')+'" cx="'+f(cx)+'" cy="'+f(ny)+'" r="6"/>'
    // The figure stands inside its colour, clear of the edge over its whole width.
    const reach=cx+side+(flip?-1:1)*multiple(net).length*(small?16:21),cap=small?26:34
    const over=known.filter(c=>{const v=x(c.cost);return v>=Math.min(cx,reach)-20&&v<=Math.max(cx,reach)+20}).map(c=>y(c.net)).concat(ny)
    const edgeY=net>0?Math.max(...over):Math.min(...over),base=net>0?edgeY+cap+8:zero+cap+8
    if(net>0?base<zero-8:edgeY>base+8)body+=text('cost-value '+(net>0?'on-kept':'on-lost'),cx+side,base,multiple(net),anchor)
    const tag=f(Math.max(48,Math.min(w-48,cx))),low=bottom+(small?26:28)
    body+='<g class="cost-handle"><path d="M'+f(cx)+' '+f(bottom+1)+'l7 8h-14z"/><rect x="'+f(+tag-(small?44:46))+'" y="'+f(low)+'" width="'+(small?88:92)+'" height="30" rx="3"/>'+text('',+tag,low+21,moved+' bps','middle')+'</g>'
    svg.innerHTML=body
    area={left:x(0),right:x(max),y:bottom}
    host.setAttribute('aria-valuetext',moved+' '+unit+', '+multiple(net)+' after costs. '+evenWords(data.even)+'.')
  }
  // The cost last asked for. A held key steps on from it, not from the picture
  // still being redrawn, so no step is lost.
  let aim=null
  const set=(p,done)=>{aim=Math.round(Math.max(0,Math.min(1,p))*data.max*10)/10;handlers.move(aim,done)}
  const scrub=scrubber(host,{label:'Cost to test',steps:()=>data?data.max*10+1:2,position:()=>data?(aim??data.moved)/data.max:0,
    start:p=>set(p,false),move:p=>set(p,false),end:p=>set(p,true),
    span:()=>area?[area.left,area.y,area.right,area.y]:[0,0,host.clientWidth,0]})
  const watch=new ResizeObserver(layout)
  watch.observe(host)
  return {
    host,
    set(next){data=next;if(next.moved===aim||!scrub.active)aim=null;host.setAttribute('aria-label',(next.axis==='spread'?'Spread':'Slippage')+' to test. Arrow keys move it by 0.1 bps.');layout();scrub.sync()},
    destroy(){watch.disconnect();scrub.destroy();svg.innerHTML=''}
  }
}
