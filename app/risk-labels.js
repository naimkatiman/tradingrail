// Chips that name places on the risk model: the worst moment, the recovery,
// a cash flow, the two edges and the hovered snapshot. Each chip sits on the
// first place near its anchor that is inside the panel, clear of the chips
// placed before it and clear of the drawn data, and a short leader joins the
// two. Sizes are measured only when a chip's text changes (measure), so
// placing never reads layout and only writes a transform when a chip moves.
const NS='http://www.w3.org/2000/svg'
const GAP=9
// How much farther out a chip may step, in px, when its first place is taken.
const REACH=[0,14,30,52]

// Where the data is drawn on screen, as boxes [x, y, w, h]: one per run of
// columns at least `least` px wide, from the upper edge to the lower edge.
// points: [[x, y upper, y lower], ...] in screen order (null breaks a run).
export function footprint(points,least=4,pad=3){
  const out=[]
  let box=null
  const flush=()=>{if(box){out.push([box[0]-pad,box[1]-pad,box[2]-box[0]+pad*2,box[3]-box[1]+pad*2]);box=null}}
  for(let k=0;k+1<points.length;k++){
    const a=points[k],b=points[k+1]
    if(!a||!b){flush();continue}
    const y0=Math.min(a[1],a[2],b[1],b[2]),y1=Math.max(a[1],a[2],b[1],b[2])
    if(box&&b[0]-box[0]<=least){box[2]=b[0];box[1]=Math.min(box[1],y0);box[3]=Math.max(box[3],y1);continue}
    flush()
    box=[a[0],y0,b[0],y1]
    if(b[0]-a[0]>least)flush()
  }
  flush()
  return out
}

export function tagLayer(ties){
  const sizes=new Map(),moved=new Map(),seen=new Map()
  const line=document.createElementNS(NS,'path'),dots=document.createElementNS(NS,'path')
  dots.setAttribute('class','vault-dot')
  ties.replaceChildren(line,dots)
  let drawn='',dotted=''
  const box=(side,x,y,w,h,g=GAP)=>side==='below'?[x-w/2,y+g]:side==='above'?[x-w/2,y-g-h]:side==='right'?[x+g,y-h/2]:[x-g-w,y-h/2]
  const clash=(a,b,mx=6,my=6)=>a[0]<b[0]+b[2]+mx&&a[0]+a[2]+mx>b[0]&&a[1]<b[1]+b[3]+my&&a[1]+a[3]+my>b[1]
  function show(node,on){
    if(seen.get(node)===on)return
    seen.set(node,on)
    node.style.visibility=on?'':'hidden'
  }
  return {
    // Text or state changed: read each size once, outside any frame.
    measure(nodes){for(const node of nodes)sizes.set(node,[node.offsetWidth,node.offsetHeight])},
    // items: [{node, at:[x,y] or null (or ats: a list of them), sides:['below','right',...], dot, gap, over, frame}] or
    // {zone:[x,y,w,h]}, a mark on the model that later chips must leave visible.
    // panel: {left, top, right, bottom} in host px, the frame a chip stays in unless it has its own; avoid: boxes [x,y,w,h] already taken;
    // data: boxes the drawn data covers (footprint), which no chip may cover unless it is `over`.
    place(items,panel,avoid=[],data=[]){
      const taken=avoid.slice(),held=[]
      let path='',marks=''
      for(const item of items){
        if('zone' in item){if(item.zone)taken.push(item.zone);continue}
        const size=sizes.get(item.node)
        // A chip may offer several anchors (a line it names can be named anywhere along it): the first that finds a place wins.
        const anchors=(item.ats||[item.at]).filter(Boolean)
        if(!anchors.length||!size||!size[0]){show(item.node,false);continue}
        const [w,h]=size,frame=item.frame||panel
        let x=0,y=0
        const inside=b=>!(b[0]<frame.left-.5||b[1]<frame.top-.5||b[0]+b[2]>frame.right+.5||b[1]+b[3]>frame.bottom+.5)
        const free=b=>inside(b)&&!taken.some(t=>clash(b,t))&&(item.over||!data.some(d=>clash(b,d,0,0)))
        // A chip beside its anchor must keep the anchor level with it; one above or below keeps it within its ends.
        const near=(b,level)=>level?x>=b[0]-24&&x<=b[0]+b[2]+24:y>=b[1]-12&&y<=b[1]+b[3]+12
        let spot=null
        search:for(const at of anchors)for(const reach of REACH)for(const side of item.sides){
          x=at[0];y=at[1]
          const level=side==='below'||side==='above'
          const [bx,by]=box(side,x,y,w,h,(item.gap??GAP)+reach)
          // Along its row (or column) a chip slides to either side of the box in the way, and to the panel edge.
          const shifts=level?[0,-w*.35,w*.35,-w*.7,w*.7]:[0,-h*.9,h*.9]
          const slid=[]
          for(const s of shifts)slid.push(level?[Math.max(frame.left,Math.min(frame.right-w,bx+s)),by]:[bx,Math.max(frame.top,Math.min(frame.bottom-h,by+s))])
          if(level)for(const t of taken.concat(item.over?[]:data))for(const nx of [t[0]+t[2]+7,t[0]-w-7])slid.push([nx,by])
          // A chip beside its anchor that steps past the panel edge is pulled back in, while it stays on its own side.
          else{
            const nx=side==='right'?Math.min(bx,frame.right-w):Math.max(bx,frame.left)
            if(nx!==bx&&(side==='right'?nx>=x+4:nx+w<=x-4))for(const s of shifts)slid.push([nx,Math.max(frame.top,Math.min(frame.bottom-h,by+s))])
          }
          for(const [cx,cy] of slid){
            const b=[cx,cy,w,h]
            if(near(b,level)&&free(b)){spot=b;break search}
          }
        }
        if(!spot){show(item.node,false);continue}
        taken.push(spot)
        held.push(spot)
        const key=Math.round(spot[0]*2)/2+'px,'+Math.round(spot[1]*2)/2+'px'
        if(moved.get(item.node)!==key){moved.set(item.node,key);item.node.style.transform='translate('+key+')'}
        show(item.node,true)
        // The leader runs from the anchor to the nearest point of the chip.
        const ex=Math.max(spot[0]+4,Math.min(spot[0]+w-4,x)),ey=Math.max(spot[1],Math.min(spot[1]+h,y))
        if(Math.hypot(ex-x,ey-y)>3)path+='M'+x.toFixed(1)+' '+y.toFixed(1)+'L'+ex.toFixed(1)+' '+ey.toFixed(1)
        if(item.dot)marks+='M'+(x-2.5).toFixed(1)+' '+y.toFixed(1)+'a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0'
      }
      if(path!==drawn){drawn=path;line.setAttribute('d',path)}
      if(marks!==dotted){dotted=marks;dots.setAttribute('d',marks)}
      // The boxes the chips now hold: others can keep clear of them without reading layout.
      return held
    },
    release(){ties.replaceChildren();sizes.clear();moved.clear();seen.clear()}
  }
}
