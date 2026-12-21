const caps=[1,1.25,1.5,1.75,2,3]
const charges=['commission','fee','swap']
const hours=i=>String(i*4).padStart(2,'0')

// Index every contribution in the same close order used by PositionContext.
// Store just the indices, since many size caps may affect the same row.
function bucket(label,short,key){
  return {label,short,key,indices:[],value:null,positive:0,negative:0}
}

function add(group,index,value){
  group.indices.push(index)
  group.value=(group.value??0)+value
  if(value<0)group.negative+=value
  else group.positive+=value
}

export function contribution(lens,group,row) {
  if(lens==='timing')return row.net
  if(lens==='costs')return row.charges[group.key]
  const factor=group.key*row.baseline/row.lots
  return row.net*(factor-1)
}

// A clock offset in minutes east of UTC, written the way a trader reads it.
export function zone(offset=0){
  if(!offset)return 'UTC'
  const a=Math.abs(offset)
  return 'UTC'+(offset>0?'+':'−')+String(Math.floor(a/60)).padStart(2,'0')+':'+String(a%60).padStart(2,'0')
}
// Entry windows follow the trader's clock. Offset is minutes east of UTC.
export function tradeReview(rows,offset=0){
  if(!Number.isInteger(offset)||Math.abs(offset)>840)throw Error('Choose a UTC offset from -840 to 840 minutes.')
  const timing=Array.from({length:6},(_,i)=>bucket(hours(i)+':00 – '+hours(i+1)+':00 '+zone(offset),hours(i),i))
  const window=t=>Math.floor((((Math.floor(t/60000)+offset)%1440)+1440)%1440/240)
  const size=caps.map(cap=>bucket(cap+'× the prior median',cap+'×',cap))
  const costs=charges.map((key,i)=>{
    const title=['Commission','Fees','Swap'][i]
    return bucket(title,title,key)
  })
  let eligible=0
  rows.forEach((row,index)=>{
    add(timing[window(row.open)],index,row.net)
    if(row.baseline>0){
      eligible++
      for(const group of size){
        const limit=group.key*row.baseline
        // A decimal lot count equal to its cap must not trigger a resize.
        if(row.lots>limit+4*Number.EPSILON*row.lots) add(group,index,contribution('size',group,row))
      }
    }
    for(const group of costs){
      const value=row.charges?.[group.key]
      if(Number.isFinite(value))add(group,index,value)
    }
  })
  // No changed trades means zero effect only if there is a usable baseline.
  if(eligible)for(const group of size)group.value??=0
  let weakest=0
  for(const [i,group] of timing.entries()){
    if(group.value!==null&&group.value<(timing[weakest].value??Infinity))weakest=i
  }
  return {timing,size,costs,eligible,initial:{
    timing:weakest,size:2,costs:Math.max(0,costs.findIndex(g=>g.value!==null))
  }}
}

// A separate opt-in download. Never mix row evidence into aggregate JSON.
export function reviewCSV(lens,group,rows,demo,broker=null) {
  const columns=['source','view','selection','id','symbol','opened_utc','closed_utc','side','lots',
    'net','prior_median_lots','modeled_lots','contribution','commission','fee','swap']
  if(broker)columns.splice(8,4,'units','settled_profit_'+broker.currency,'prior_median_units','modeled_units')
  const lines=group.indices.map(i=>{
    const row=rows[i]
    return [broker?'StocksTrader demo':demo?'synthetic':'local',lens,group.key,row.id,row.symbol,new Date(row.open).toISOString(),
      new Date(row.t).toISOString(),row.dir===1?'buy':'sell',row.lots,row.net,row.baseline,
      lens==='size'?group.key*row.baseline:null,contribution(lens,group,row),
      ...charges.map(k=>row.charges?.[k])].map(value=>{
        if(typeof value!=='string')return value
        const text=/^[=+@-]/.test(value)?"'"+value:value
        return '"'+text.replaceAll('"','""')+'"'
      }).join(',')
  })
  return [columns.join(','),...lines].join('\r\n')+'\r\n'
}
