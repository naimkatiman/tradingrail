import { day, time } from './ui.js'

// Round axis steps that always include both ends of the data.
export function niceScale(low,high,count=5,flat=1) {
  const rough=(high-low||flat)/count
  const magnitude=10**Math.floor(Math.log10(rough))
  const stride=[1,2,2.5,5,10].find(n=>n*magnitude>=rough*(1-1e-9))*magnitude
  const min=Math.floor(low/stride+1e-9)*stride
  let max=Math.ceil(high/stride-1e-9)*stride
  if(max<=min)max=min+stride
  const ticks=Array.from({length:Math.round((max-min)/stride)+1},(_,i)=>{
    const v=min+i*stride
    return Math.abs(v)<stride*1e-8?0:Number(v.toPrecision(12))
  })
  return {min,max,stride,ticks}
}

export function dateTicks(start,end,count) {
  const oneDay=end-start<86400000
  return Array.from({length:count},(_,i)=>{
    const t=start+(end-start)*i/(count-1)
    return [t,oneDay?time(t):day(t)]
  })
}
