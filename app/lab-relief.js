// Where the cost map turns, on the borders between its cells: a segment
// [x0,y0,x1,y1] in cells stands wherever a scenario that makes money meets one
// that does not. Nothing is drawn through a cell, so no result is crossed out,
// and nothing is estimated: every result on one side is a gain as replayed,
// every one on the other is not. An unscored cell has no sign and no border.
export function frontier(cells,cols,rows){
  const out=[],known=c=>c?.n>0&&Number.isFinite(c.avg),turns=(a,b)=>known(a)&&known(b)&&(a.avg>0)!==(b.avg>0)
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const here=cells[j*cols+i]
    if(i+1<cols&&turns(here,cells[j*cols+i+1]))out.push([i+1,j,i+1,j+1])
    if(j+1<rows&&turns(here,cells[(j+1)*cols+i]))out.push([i,j+1,i+1,j+1])
  }
  return out
}

export const delayUnit=rows=>rows.every(n=>n%60===0)?'min':'s'
