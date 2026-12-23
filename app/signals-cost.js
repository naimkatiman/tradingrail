import { scrubber } from './scrub.js'
import { niceScale } from './scale.js'
import { evenWords, evenBand } from './signals-even.js'
import { multiple } from './ui.js'
import { rail, railTall, post } from './rail.js'

const f=v=>v.toFixed(1)
const plain=v=>(v>0?'+':v<0?'−':'')+Math.abs(+v.toPrecision(6))+'R'
const text=(kind,x,y,body,anchor='start')=>'<text class="'+kind+'" x="'+f(x)+'" y="'+f(y)+'" text-anchor="'+anchor+'">'+body+'</text>'

// The product's own picture: one history replayed at every spread. The top
// edge is the result before costs. Each cost takes a layer from it, the layer
// of the cost being moved widens as that cost grows, and what is left is blue.
// Where nothing is left the history breaks even; past it the blue turns to a
// red loss. The post is the cost in use: drag it, or use the arrow keys. The
// figures stay in the headline and the panel; here every layer has its name.
export function costPicture(host,handlers){
  const svg=host.querySelector('svg')
  let data=null,area=null
  function layout(){
    const w=host.clientWidth,h=host.clientHeight
    if(!data||w<2||h<2)return
    const {cells,moved,max,axis,net,gross}=data,small=w<620
    const left=small?48:72,right=w-(small?16:28),top=small?30:40,foot=h-railTall(small),bottom=foot
    const known=cells.filter(c=>c.net!=null)
    if(known.length<2||bottom-top<60){svg.innerHTML='';return}
    // The scale ends where the data ends, with a little air, not at the next round step.
    const lo=Math.min(0,net,...known.map(c=>c.net)),hi=Math.max(0,gross,...known.map(c=>c.gross)),air=(hi-lo||1)*.05
    const scale=niceScale(lo,hi,small?5:7),bound={min:lo-air,max:hi+air}
    const x=v=>left+v/max*(right-left),y=v=>top+(bound.max-v)/(bound.max-bound.min)*(bottom-top),zero=y(0)
    // The fixed layer sits against the result before costs; the moving one hangs under it.
    const first=c=>c.gross-(axis==='spread'?c.fees:c.spread)
    const fixed=axis==='spread'?'fee':'spread',moving=axis==='spread'?'spread':'fee',names={spread:'Spread',fee:'Fee + slippage'}
    const edge=(list,value)=>list.map(c=>f(x(c.cost))+' '+f(y(value(c)))).join('L')
    const back=(list,value)=>edge(list.slice().reverse(),value)
    const layer=(kind,a,b)=>'<path class="'+kind+'" d="M'+edge(known,a)+'L'+back(known,b)+'Z"/>'
    // Everything above zero is drawn in the cost and result colours, everything below it as loss.
    let body='<defs><clipPath id="sp-above"><rect x="0" y="0" width="'+f(w)+'" height="'+f(zero)+'"/></clipPath><clipPath id="sp-below"><rect x="0" y="'+f(zero)+'" width="'+f(w)+'" height="'+f(h)+'"/></clipPath></defs>'
    for(const v of scale.ticks)if(v>=bound.min&&v<=bound.max&&bottom-y(v)>6)body+='<path class="grid" d="M'+f(left)+' '+f(y(v))+'H'+f(right)+'"/>'+text('sp-axis',left-10,y(v)+5,plain(v),'end')
    body+='<g clip-path="url(#sp-above)">'+layer('cost-kept',c=>c.net,()=>0)+layer('cost-'+fixed,c=>c.gross,first)+layer('cost-'+moving,first,c=>c.net)+'</g>'+
      '<g clip-path="url(#sp-below)">'+layer('cost-lost',()=>0,c=>c.net)+'</g>'+
      '<path class="cost-before" d="M'+edge(known,c=>c.gross)+'"/><path class="cost-net" d="M'+edge(known,c=>c.net)+'"/><path class="zero" d="M'+f(left)+' '+f(zero)+'H'+f(right)+'"/>'
    const cx=x(moved),band=evenBand(data.even),unit=axis==='spread'?'bps spread':'bps slippage'
    // Names stand inside their own colour, where that colour is thick enough to hold them.
    const thick=(c,a,b)=>Math.abs(y(b(c))-y(a(c))),at=u=>known.reduce((a,b)=>Math.abs(b.cost-u*max)<Math.abs(a.cost-u*max)?b:a)
    let word=small?.74:.72
    // The name steps past the break-even band and the post instead of lying on them.
    const near=u=>band&&Math.abs(x(u*max)-x((band[0]+band[1])/2))<(x(band[1])-x(band[0]))/2+(small?34:46)||Math.abs(x(u*max)-cx)<(small?34:46)
    for(const u of [word,.84,.62,.5,.4])if(!near(u)&&thick(at(u),first,c=>Math.max(0,c.net))>40){word=u;break}
    const wide=at(word),hung=Math.max(0,wide.net),mid=(y(first(wide))+y(hung))/2
    if(y(hung)-y(first(wide))>26)body+=text('cost-name on-'+moving,x(wide.cost),mid+6,names[moving],'middle')
    // What is left is named beside the post, on the side where its blue is tall enough.
    const say='Left after costs',half=small?52:62
    for(const u of small?[.27,.34,.2]:[.2,.27,.14,.34]){
      const c=at(u),px=x(c.cost),low=y(Math.min(...known.filter(k=>Math.abs(x(k.cost)-px)<half+12).map(k=>k.net)))
      if(zero-low<34||Math.abs(px-cx)<half+10||band&&px+half>x(band[0])-8)continue
      body+=text('cost-name on-kept',px,zero-11,say,'middle')
      break
    }
    const last=known.at(-1)
    if(y(last.net)-zero>34&&cx<right-(small?70:80))body+=text('cost-name on-lost',right-10,Math.min(bottom-10,zero+(y(last.net)-zero)*.5+5),multiple(last.net),'end')
    // The break-even, named where the blue runs out. The panel states its figure.
    if(band){
      const a=x(band[0]),b=x(band[1])
      body+='<rect class="cost-turn" x="'+f(a-1)+'" y="'+f(top-6)+'" width="'+f(Math.max(3,b-a+2))+'" height="'+f(bottom-top+6)+'"/>'+
        text('cost-even',Math.min(right-40,Math.max(left+40,(a+b)/2)),top-13,'Break-even','middle')
    }
    const ny=y(net),ticks=[]
    for(let v=0;v<=max;v+=small?5:axis==='spread'?2:1)ticks.push({x:x(v),text:String(v)})
    // The post: the exact result at the cost in use.
    body+=post(cx,top-6,bottom)+'<circle class="cost-dot'+(net<0?' loss':'')+'" cx="'+f(cx)+'" cy="'+f(ny)+'" r="6.5"/>'+
      rail({w,y:foot,small,ticks,cut:{x:cx,text:moved+' bps'},zone:band&&[x(band[0]),x(band[1])],unit:'bps',left})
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
