// The open loss as an inlay on the tablet's face: for each run of one sign,
// a glazed strip between the balance edge and the equity edge. Its edges lie
// on the plane the two cords run on; across the strip it rises to a rounded
// crown that stands out in proportion to the gap there, so the widest gap is
// the tallest place on the set and a sliver hardly leaves the face. The money
// axis still says how far equity fell; the height says it again in 3D, and
// the fired colour a third time. Pure numbers, so it can be tested.

// Rows across the strip, balance (0) to equity (1), with one at the crown.
const ROWS=[0,.12,.3,.5,.7,.88,1]

// How far a place in the band is fired, 0 (pale wash) to 1 (the headline's red):
// t is the column's gap as a share of the widest, s the place across it
// (0 under the balance, 1 at equity). Already well into the red under the
// balance at the widest gap, so the boundary there stays sharp, not a white rim.
export function firing(t,s){
  const k=Math.max(0,Math.min(1,t)),q=Math.max(0,Math.min(1,s))
  return k*(.62+.38*q)
}

// runs: from bandRuns, each point [x, y balance, y equity, snapshot], run.sign.
// widest: the largest |y equity - y balance|. o: {wall, lift, rise}: the edges
// stand wall + lift off the face, the crown of the widest gap rise more.
// Returns flat arrays: position, normal and rest (xyz; rest is the balance
// edge against the face, where the strip grows from), tone per vertex
// (t, s, sign, snapshot), the triangle index and the row count per column.
export function inlay(runs,widest,o){
  const pos=[],rest=[],tone=[],idx=[],rows=ROWS.length,z=o.wall+o.lift
  let base=0
  for(const run of runs){
    const m=run.length
    for(let k=0;k<m;k++){
      const [x,yh,yl,i]=run[k],t=Math.min(1,Math.abs(yl-yh)/Math.max(1e-12,widest))
      for(const s of ROWS){
        pos.push(x,s===1?yl:yh+(yl-yh)*s,z+(o.rise||0)*t*Math.sin(Math.PI*s))
        rest.push(x,yh,o.wall+.001)
        tone.push(t,s,run.sign,i)
      }
    }
    for(let k=0;k+1<m;k++)for(let j=0;j+1<rows;j++){
      const a=base+k*rows+j,b=base+(k+1)*rows+j,c=a+1,e=b+1
      // Front faces toward the viewer (+z) for both signs.
      if(run.sign<0)idx.push(a,c,b,b,c,e);else idx.push(a,b,c,b,e,c)
    }
    base+=m*rows
  }
  // Normals from the surface: each vertex takes the area-weighted normals of
  // its triangles, turned to the viewer's side, so the key light models the crown.
  const nrm=new Float32Array(pos.length)
  for(let f=0;f<idx.length;f+=3){
    const [a,b,c]=[idx[f]*3,idx[f+1]*3,idx[f+2]*3]
    const ux=pos[b]-pos[a],uy=pos[b+1]-pos[a+1],uz=pos[b+2]-pos[a+2],vx=pos[c]-pos[a],vy=pos[c+1]-pos[a+1],vz=pos[c+2]-pos[a+2]
    let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx
    if(nz<0){nx=-nx;ny=-ny;nz=-nz}
    for(const v of [a,b,c]){nrm[v]+=nx;nrm[v+1]+=ny;nrm[v+2]+=nz}
  }
  for(let v=0;v<nrm.length;v+=3){
    const l=Math.hypot(nrm[v],nrm[v+1],nrm[v+2])
    if(l>1e-12){nrm[v]/=l;nrm[v+1]/=l;nrm[v+2]/=l}else{nrm[v]=0;nrm[v+1]=0;nrm[v+2]=1}
  }
  return {position:new Float32Array(pos),normal:nrm,rest:new Float32Array(rest),tone,index:idx,rows}
}
