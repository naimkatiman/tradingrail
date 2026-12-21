// The open loss as an inlay on the tablet's face: for each run of one sign,
// a flat glazed strip between the balance edge and the equity edge, standing
// off the face by one even height. Its height is the same everywhere, so the
// only thing that shows how far equity fell is the gap on the money axis and
// the fired colour, never a depth to decode. Pure numbers, so it can be tested.

// Rows across the strip, balance (0) to equity (1).
const ROWS=[0,.2,.45,.7,.88,1]

// How far a place in the band is fired, 0 (pale wash) to 1 (the headline's red):
// t is the column's gap as a share of the widest, s the place across it
// (0 under the balance, 1 at equity). Already well into the red under the
// balance at the widest gap, so the boundary there stays sharp, not a white rim.
export function firing(t,s){
  const k=Math.max(0,Math.min(1,t)),q=Math.max(0,Math.min(1,s))
  return k*(.62+.38*q)
}

// runs: from bandRuns, each point [x, y balance, y equity, snapshot], run.sign.
// widest: the largest |y equity - y balance|. o: {wall, lift}.
// Returns flat arrays: position, normal and rest (xyz; rest is the balance
// edge against the face, where the strip grows from), tone per vertex
// (t, s, sign, snapshot), the triangle index and the row count per column.
export function inlay(runs,widest,o){
  const pos=[],nrm=[],rest=[],tone=[],idx=[],rows=ROWS.length,z=o.wall+o.lift
  let base=0
  for(const run of runs){
    const m=run.length
    for(let k=0;k<m;k++){
      const [x,yh,yl,i]=run[k],t=Math.min(1,Math.abs(yl-yh)/Math.max(1e-12,widest))
      for(const s of ROWS){
        pos.push(x,s===1?yl:yh+(yl-yh)*s,z)
        nrm.push(0,0,1)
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
  return {position:new Float32Array(pos),normal:new Float32Array(nrm),rest:new Float32Array(rest),tone,index:idx,rows}
}
