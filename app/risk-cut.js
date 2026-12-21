import { levels } from '../lib/levels.js'

// The open loss cut into the tablet. The face of the tablet is the chart:
// balance and equity over time, on the money axis. Where equity is below
// balance the face is cut away between the two edges, and the cut goes into
// the tablet as deep as the open loss: k world units of depth for each unit
// of height on the face, the same k at every snapshot. So the deepest point
// of the cut is the worst open loss, every snapshot is measured from the
// one face plane against one ruler, and a deposit, which lifts both edges
// together, leaves the depth unchanged. Where equity is above balance (an
// open gain) the same shape stands out of the face instead. In Drawdown the
// upper edge is the running peak, so the cut is the fall below it.
// Pure numbers: the geometry is tested against lib/ before it is drawn.

// Each triangle is wound so it faces where its normal points.
function wind(pos,nrm,idx,a,b,c){
  const ax=pos[a*3],ay=pos[a*3+1],az=pos[a*3+2]
  const ux=pos[b*3]-ax,uy=pos[b*3+1]-ay,uz=pos[b*3+2]-az,vx=pos[c*3]-ax,vy=pos[c*3+1]-ay,vz=pos[c*3+2]-az
  const cx=uy*vz-uz*vy,cy=uz*vx-ux*vz,cz=ux*vy-uy*vx
  const nx=nrm[a*3]+nrm[b*3]+nrm[c*3],ny=nrm[a*3+1]+nrm[b*3+1]+nrm[c*3+1],nz=nrm[a*3+2]+nrm[b*3+2]+nrm[c*3+2]
  if(cx*nx+cy*ny+cz*nz<0)idx.push(a,c,b)
  else idx.push(a,b,c)
}
const unit=(x,y,z)=>{const l=Math.hypot(x,y,z)||1;return [x/l,y/l,z/l]}

// runs: from bandRuns, each point [x, y upper edge, y lower edge, snapshot], run.sign
// (-1 where equity is below, +1 above). o.k: depth per unit of gap on the face.
// Returns flat arrays: position and normal (xyz), and per vertex the part
// (0 rim wall under the upper edge, 1 floor, 2 wall over the lower edge, 3 end),
// the run's sign and the snapshot (fractional where two edges cross), plus the index.
export function riskCut(runs,o){
  const pos=[],nrm=[],part=[],sign=[],snapshot=[],idx=[]
  const put=(x,y,z,n,p,s,i)=>{pos.push(x,y,z);nrm.push(n[0],n[1],n[2]);part.push(p);sign.push(s);snapshot.push(i);return pos.length/3-1}
  for(const run of runs){
    const m=run.length,s=run.sign<0?-1:1
    // Upper and lower edge of the opening, and how far the cut goes at each column.
    const up=run.map(p=>Math.max(p[1],p[2])),low=run.map(p=>Math.min(p[1],p[2]))
    const depth=run.map((p,k)=>(up[k]-low[k])*o.k)
    const slope=(list,k)=>{const a=Math.max(0,k-1),b=Math.min(m-1,k+1),dx=run[b][0]-run[a][0];return dx>1e-12?(list[b]-list[a])/dx:0}
    const cols=[]
    for(let k=0;k<m;k++){
      const x=run[k][0],z=s*depth[k],i=run[k][3]
      // A loss: the wall under the upper edge faces down into the cut, the one over the lower edge faces up.
      // A gain stands out of the face, so both walls face away from it.
      const wallUp=s<0?unit(slope(up,k),-1,0):unit(-slope(up,k),1,0)
      const wallLow=s<0?unit(-slope(low,k),1,0):unit(slope(low,k),-1,0)
      // The floor is lit as the plane it is at each snapshot, facing the viewer: its depth
      // changes along time, but shading that lean would print a crease at every turn of the
      // loss. The rim's shadow and the lit ledge carry the depth instead.
      const floor=[0,0,1]
      cols.push([
        put(x,up[k],0,wallUp,0,s,i),put(x,up[k],z,wallUp,0,s,i),
        put(x,up[k],z,floor,1,s,i),put(x,low[k],z,floor,1,s,i),
        put(x,low[k],z,wallLow,2,s,i),put(x,low[k],0,wallLow,2,s,i)
      ])
    }
    for(let k=0;k+1<m;k++)for(const j of [0,2,4]){
      const a=cols[k][j],b=cols[k+1][j],c=cols[k][j+1],e=cols[k+1][j+1]
      wind(pos,nrm,idx,a,b,c);wind(pos,nrm,idx,b,e,c)
    }
    // A run that stops where the edges do not meet (an unknown value) is closed by an end wall.
    for(const [k,dir] of [[0,-1],[m-1,1]]){
      if(depth[k]<1e-12)continue
      const x=run[k][0],z=s*depth[k],n=[dir,0,0],i=run[k][3]
      const a=put(x,up[k],0,n,3,s,i),b=put(x,up[k],z,n,3,s,i),c=put(x,low[k],z,n,3,s,i),e=put(x,low[k],0,n,3,s,i)
      wind(pos,nrm,idx,a,b,c);wind(pos,nrm,idx,a,c,e)
    }
  }
  return {position:new Float32Array(pos),normal:new Float32Array(nrm),part,sign,snapshot,index:idx}
}

// The face of the tablet, at z 0, facing the viewer: the rectangle from left to
// right and bottom to top, less the opening of every run (between its two edges).
export function riskFace(runs,{left,right,top,bottom}){
  const pos=[],idx=[]
  const quad=(x0,y0,x1,y1,x2,y2,x3,y3)=>{
    const v=pos.length/3
    pos.push(x0,y0,0,x1,y1,0,x2,y2,0,x3,y3,0)
    // Counter-clockwise from the viewer whichever way the corners were given.
    const area=(x1-x0)*(y2-y0)-(x2-x0)*(y1-y0)+(x2-x0)*(y3-y0)-(x3-x0)*(y2-y0)
    if(area>=0)idx.push(v,v+1,v+2,v,v+2,v+3)
    else idx.push(v,v+2,v+1,v,v+3,v+2)
  }
  const spans=runs.map(run=>[run[0][0],run.at(-1)[0],run]).sort((a,b)=>a[0]-b[0])
  let x=left
  for(const [a,b,run] of spans){
    if(a>x)quad(x,bottom,a,bottom,a,top,x,top)
    for(let k=0;k+1<run.length;k++){
      const p=run[k],q=run[k+1]
      const pu=Math.max(p[1],p[2]),pl=Math.min(p[1],p[2]),qu=Math.max(q[1],q[2]),ql=Math.min(q[1],q[2])
      quad(p[0],pu,q[0],qu,q[0],top,p[0],top)
      quad(p[0],bottom,q[0],bottom,q[0],ql,p[0],pl)
    }
    x=Math.max(x,b)
  }
  if(right>x)quad(x,bottom,right,bottom,right,top,x,top)
  const nrm=new Float32Array(pos.length)
  for(let v=2;v<nrm.length;v+=3)nrm[v]=1
  return {position:new Float32Array(pos),normal:nrm,index:idx}
}

// Level rules printed on the face: for each level y, the stretches from left to
// right that are not over an opening. Returns [x from, x to, y] in order.
export function riskRules(runs,ys,left,right){
  const out=[]
  for(const y of ys){
    const holes=[]
    for(const run of runs)for(let k=0;k+1<run.length;k++){
      const p=run[k],q=run[k+1]
      const pu=Math.max(p[1],p[2]),pl=Math.min(p[1],p[2]),qu=Math.max(q[1],q[2]),ql=Math.min(q[1],q[2])
      // Where along the segment (t from 0 to 1) the level is inside the opening: lower < y < upper.
      let t0=0,t1=1
      for(const [a,b,above] of [[pl,ql,true],[pu,qu,false]]){
        const d=b-a
        if(Math.abs(d)<1e-12){if(above?!(a<y):!(a>y)){t0=1;t1=0}continue}
        const t=(y-a)/d
        if(above===d>0)t1=Math.min(t1,t);else t0=Math.max(t0,t)
      }
      if(t1>t0+1e-12)holes.push([p[0]+(q[0]-p[0])*t0,p[0]+(q[0]-p[0])*t1])
    }
    holes.sort((a,b)=>a[0]-b[0])
    let x=left
    for(const [a,b] of holes){
      if(b<=x)continue
      if(a>x+1e-9)out.push([x,Math.min(a,right),y])
      x=Math.max(x,b)
    }
    if(right>x+1e-9)out.push([x,right,y])
  }
  return out
}

// The depth ruler: round amounts from the face (0) to the first one at or past
// the deepest cut, each with its depth in world units (perUnit per amount).
// The flat drawing's ruler inside the band: for each step k (k*step below the
// upper edge), a line wherever the loss band is at least that deep, ending
// where the gap crosses the level. Runs are bandRuns' [x, upper, lower]; the
// screen's y may point either way. Gain runs carry no lines.
export function riskStrata(runs,step){
  const out=[]
  if(!(step>0))return out
  for(const run of runs){
    if(run.sign>=0)continue
    const gap=p=>Math.abs(p[2]-p[1]),deepest=Math.max(...run.map(gap))
    for(let k=1;k*step<deepest-1e-9;k++){
      const level=k*step
      let line=[]
      const at=(a,b)=>{
        const t=(level-gap(a))/(gap(b)-gap(a)),x=a[0]+(b[0]-a[0])*t,u=a[1]+(b[1]-a[1])*t,l=a[2]+(b[2]-a[2])*t
        return [x,u+Math.sign(l-u)*level]
      }
      const end=()=>{if(line.length>1)out.push(line);line=[]}
      for(let j=0;j<run.length;j++){
        const p=run[j],inside=gap(p)>=level
        const prev=j>0?run[j-1]:null,was=prev&&gap(prev)>=level
        if(prev&&inside!==was)line.push(at(prev,p))
        if(inside)line.push([p[0],p[1]+Math.sign(p[2]-p[1])*level])
        else end()
      }
      end()
    }
  }
  return out
}

export function riskRuler(deepest,perUnit,most=5){
  const marks=levels(0,Math.max(deepest,1e-12),most).filter(v=>v>=0)
  const step=marks.length>1?marks[1]-marks[0]:1
  while(marks.at(-1)<deepest-1e-12)marks.push(Number((marks.length*step).toPrecision(12)))
  return marks.map(value=>({value,depth:value*perUnit}))
}
