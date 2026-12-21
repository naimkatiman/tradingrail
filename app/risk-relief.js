// The open loss as a clay relief: for each run of one sign between the
// balance edge and the equity edge, a rounded bead pressed onto the wall.
// Its height is the gap (as on the flat drawing) and it stands out from
// the wall in proportion to the gap too, so a sliver is a low wash and the
// worst moment is the fullest, most lit and most shadowed volume on the set.
// The bead's cross-section is a half round that bellies a little below its
// middle, like weight hanging from the balance cord; a narrow inked strip
// runs along the equity edge. Pure numbers, so the shape can be tested.

// Rows across the bead, balance (0) to equity (1), denser at the rounded
// edges where the surface turns fastest. The last two rows are placed per
// column: the start of the inked strip and the equity edge itself.
const ROWS=[0,.015,.06,.14,.25,.38,.52,.66,.78,.88]

// How far the bead stands out at the middle of a column whose gap is t of
// the widest (0..1): never flat, fullest at the widest gap.
export function swell(t,thin,full){
  return thin+(full-thin)*Math.pow(Math.max(0,Math.min(1,t)),.72)
}
// The cross-section at s (0 balance, 1 equity), 0..1: already well out
// from the wall under the balance cord (a lit shelf, so no dark crevice
// opens along the balance), fullest about halfway down, and back to the
// wall at the equity edge.
export function profile(s){
  const u=Math.pow(Math.max(0,Math.min(1,s)),1.25)*.88+.12,q=2*u-1
  return Math.sqrt(Math.max(0,1-q*q))
}

// runs: from bandRuns, each point [x, y balance, y equity, snapshot], run.sign.
// widest: the largest |y equity - y balance|. o: {wall, thin, full, ink}.
// Returns flat arrays: position and normal (xyz), rest (the position the
// bead grows from, on the balance edge against the wall), and per vertex
// t (gap share of the widest), s (place across the bead), edge (1 on the
// inked strip), sign and snapshot; plus the triangle index.
export function relief(runs,widest,o){
  const pos=[],soft=[],rest=[],tone=[],idx=[]
  // Row 0 is the shelf under the cord, flat against the wall.
  const rows=ROWS.length+3
  const at=(k,j)=>k*rows+j
  let base=0
  for(const run of runs){
    const m=run.length,sign=run.sign
    // How far each column stands out, eased along time over a few
    // snapshots, so the bead is one smooth form and not a row of ridges.
    const ease=(list,reach)=>list.map((_,k)=>{
      let sum=0,weight=0
      for(let j=-reach;j<=reach;j++){const q=list[k+j];if(q==null)continue;const w=reach+1-Math.abs(j);sum+=q*w;weight+=w}
      return sum/weight
    })
    const eased=ease(run.map(p=>swell(Math.abs(p[2]-p[1])/Math.max(1e-12,widest),o.thin,o.full)),3)
    // The light follows a gently eased equity edge, so a jagged edge keeps
    // its true outline but never streaks the bead with ridges of shade.
    const calm=ease(run.map(p=>p[2]),2)
    for(let k=0;k<m;k++){
      const [x,yh,yl,i]=run[k],tall=Math.abs(yl-yh),t=Math.min(1,tall/Math.max(1e-12,widest))
      // A short bead stays low, so its rounded underside never reads as a dark tooth,
      // and a small dip lies flat on the face: only a gap that matters takes depth.
      const q=Math.max(0,Math.min(1,(t-.1)/.3)),lift=Math.min(eased[k],o.thin*.15+tall*.08)*q*q*(3-2*q)
      // The inked strip: about o.ink wide, never more than a third of a sliver.
      const e=tall>1e-9?Math.min(.34,o.ink/tall):.34
      const across=[0,...ROWS.map(s=>s*(1-e)/ROWS.at(-1)*.985),1-e,1]
      across.forEach((s,j)=>{
        const y=yh+(yl-yh)*s,z=o.wall+(j?lift*profile(s):0)
        pos.push(x,y,z)
        // Light is figured on a deeper copy (o.relief times), as on a
        // bas-relief: the form reads full while the bead stays inside the frame.
        soft.push(x,yh+(calm[k]-yh)*s,o.wall+(z-o.wall)*(o.relief??1))
        rest.push(x,yh,o.wall+.001)
        tone.push(t,s,j===rows-1||j===rows-2&&e<.34?1:0,sign,i)
      })
    }
    for(let k=0;k+1<m;k++)for(let j=0;j+1<rows;j++){
      const a=base+at(k,j),b=base+at(k+1,j),c=base+at(k,j+1),e=base+at(k+1,j+1)
      // Front faces toward the viewer (+z) for both signs.
      if(sign<0)idx.push(a,c,b,b,c,e);else idx.push(a,b,c,b,e,c)
    }
    base+=m*rows
  }
  // Normals from the surface itself, by central differences along and across.
  const count=pos.length/3,nrm=new Float32Array(count*3)
  const P=v=>[soft[v*3],soft[v*3+1],soft[v*3+2]]
  base=0
  for(const run of runs){
    const m=run.length
    for(let k=0;k<m;k++)for(let j=0;j<rows;j++){
      const v=base+at(k,j)
      const ka=base+at(Math.max(0,k-1),j),kb=base+at(Math.min(m-1,k+1),j)
      // The shelf faces up under a loss (down under a gain).
      if(j===0){nrm[v*3]=0;nrm[v*3+1]=-run.sign;nrm[v*3+2]=0;continue}
      const ja=Math.max(1,j-1),jb=Math.min(rows-1,j+1)
      const A=P(ka),B=P(kb),C=P(base+at(k,ja)),D=P(base+at(k,jb))
      const tx=[B[0]-A[0],B[1]-A[1],B[2]-A[2]],ts=[D[0]-C[0],D[1]-C[1],D[2]-C[2]]
      let n=[tx[1]*ts[2]-tx[2]*ts[1],tx[2]*ts[0]-tx[0]*ts[2],tx[0]*ts[1]-tx[1]*ts[0]]
      let l=Math.hypot(n[0],n[1],n[2])
      if(!(l>1e-12)){n=[0,0,1];l=1}
      const flip=n[2]<0?-1:1
      nrm[v*3]=n[0]/l*flip;nrm[v*3+1]=n[1]/l*flip;nrm[v*3+2]=n[2]/l*flip
    }
    base+=m*rows
  }
  return {position:new Float32Array(pos),normal:nrm,rest:new Float32Array(rest),tone,index:idx,rows}
}
