const caps=[1,1.25,1.5,1.75,2,3]
const charges=['commission','fee','swap']
const hours=i=>String(i*4).padStart(2,'0')
// Day stops: after this many losing closes, or after the day's closed net falls this many median
// losses below zero, no new trade opens until the next day on the trader's clock.
const stops=[['losses',1],['losses',2],['losses',3],['median',2],['median',3]]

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
  if(lens==='stop')return -row.net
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
  const stop=dayStops(rows,offset)
  let weakest=0
  for(const [i,group] of timing.entries()){
    if(group.value!==null&&group.value<(timing[weakest].value??Infinity))weakest=i
  }
  return {timing,size,costs,stop:stop.groups,medianLoss:stop.medianLoss,eligible,initial:{
    timing:weakest,size:2,costs:Math.max(0,costs.findIndex(g=>g.value!==null)),stop:1
  }}
}

// What a day stop would have skipped. Trades of a day are taken in the order they opened. A rule
// looks only at trades it kept that had closed by the next entry; once it triggers, every later
// entry that day is skipped, and trades already open run to their close.
function dayStops(rows,offset){
  const losses=rows.filter(r=>r.net<0).map(r=>-r.net).sort((a,b)=>a-b)
  const medianLoss=losses.length?(losses[(losses.length-1)>>1]+losses[losses.length>>1])/2:null
  // label names the rule, short fits under a bar, rule finishes the sentence "Stopping …".
  const groups=stops.map(([kind,k])=>kind==='losses'?
    {...bucket('Stop after '+k+' losing '+(k===1?'trade':'trades')+' in a day',k+(k===1?' loss':' losses'),'l'+k),rule:'after '+k+' losing '+(k===1?'trade':'trades')+' in a day'}:
    {...bucket('Stop once the day is down '+k+'× your median loss','Down '+k+'×','m'+k),rule:'once a day is down '+k+'× your median loss'})
  const days=new Map()
  rows.forEach((row,index)=>{
    const day=Math.floor((Math.floor(row.open/60000)+offset)/1440)
    if(!days.has(day))days.set(day,[])
    days.get(day).push(index)
  })
  stops.forEach(([kind,k],g)=>{
    if(kind==='median'&&!(medianLoss>0))return
    for(const list of days.values()){
      const order=[...list].sort((a,b)=>rows[a].open-rows[b].open||a-b),kept=[]
      let stopped=false
      for(const i of order){
        if(!stopped){
          const closed=kept.filter(j=>rows[j].t<=rows[i].open)
          stopped=kind==='losses'?closed.filter(j=>rows[j].net<0).length>=k:
            closed.reduce((s,j)=>s+rows[j].net,0)<=-k*medianLoss
        }
        if(stopped)add(groups[g],i,-rows[i].net)
        else kept.push(i)
      }
    }
  })
  if(rows.length)groups.forEach(({key},g)=>{if(key[0]==='l'||medianLoss>0)groups[g].value??=0})
  return {groups,medianLoss}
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
