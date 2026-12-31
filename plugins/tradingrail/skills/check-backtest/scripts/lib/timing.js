const MINUTE = 60000
const HOUR = 60 * MINUTE

// Only the first trigger or invalidation touch during the publication hour is
// classified. This check does not score a trade or replace any archived result.
function touched(row, plan) {
  const high=Number(row[2]),low=Number(row[3])
  return plan.direction==='long'
    ? high>=plan.trigger || low<=plan.stop
    : low<=plan.trigger || high>=plan.stop
}

function valid(row, t) {
  if (!Array.isArray(row) || Number(row[0])!==t || row[8]!=='1') return false
  const [o,h,l,c]=row.slice(1,5).map(Number)
  return [o,h,l,c].every(Number.isFinite) && l>0 && h>=Math.max(o,c) && l<=Math.min(o,c)
}

function aligned(parent, children, duration) {
  const start=Number(parent[0])
  return children.length===60 && children.every((row,i)=>valid(row,start+i*duration)) &&
    Number(parent[1])===Number(children[0][1]) && Number(parent[4])===Number(children[59][4]) &&
    Number(parent[2])===Math.max(...children.map(x=>Number(x[2]))) &&
    Number(parent[3])===Math.min(...children.map(x=>Number(x[3])))
}

export async function firstTouch(s, read) {
  const {signalBarClose:t, publishedAt:p, plan} = s
  if (s.instrumentId!=='BTCUSD'||!s.dataBasis?.sourceLabel?.includes('OKX BTC/USDT')||
      !Number.isSafeInteger(t)||t%HOUR!==0||!Number.isSafeInteger(p)||p<=t||p>=t+HOUR||
      !['long','short'].includes(plan?.direction)||!Number.isFinite(plan.trigger)||!Number.isFinite(plan.stop)) return 'unsupported'
  const dailyEnd = (Math.floor(t/(24*HOUR))+1)*24*HOUR
  const hour=(await read('1H',dailyEnd,24)).find(r=>Number(r[0])===t)
  if (!valid(hour,t) || !touched(hour,plan)) return 'unmatched'
  const minutes=await read('1m',t+HOUR,60)
  if (!aligned(hour,minutes,MINUTE)) return 'unmatched'
  const first=minutes.find(r=>touched(r,plan))
  const tick=Number(first[0])
  if (tick>=p) return 'after'
  if (tick+MINUTE<=p) return 'before'
  const seconds=await read('1s',tick+MINUTE,60)
  if(!aligned(first,seconds,1000)) return 'unmatched'
  const time=Number(seconds.find(r=>touched(r,plan))[0])
  return time>=p?'after':time+1000<=p?'before':'ambiguous'
}

export async function auditTiming(records, download) {
  const candidates=records.filter(r=>{
    const e=r.events.at(-1)
    return e.type==='unresolved' && e.data.reason==='publication_overlap'
  })
  const counts={ before:0, after:0, ambiguous:0, unsupported:0, unmatched:0, unavailable:0, omitted:0 }
  const cache=new Map()
  let previous=0
  async function read(bar,after,limit) {
    const url='https://www.okx.com/api/v5/market/history-candles?instId=BTC-USDT&bar='+bar+'&after='+after+'&limit='+limit
    if (!cache.has(url)) {
      const wait=150-(Date.now()-previous)
      if(wait>0) await new Promise(resolve=>setTimeout(resolve,wait))
      previous=Date.now()
      const res=await download(url)
      if(res?.code!=='0'||!Array.isArray(res.data)||res.data.length>limit) throw Error('Market data unavailable.')
      cache.set(url,[...res.data].sort((a,b)=>Number(a[0])-Number(b[0])))
    }
    return cache.get(url)
  }
  let errors=0
  for (const [i,record] of candidates.entries()) {
    if(i>=100 || errors>=3) {counts.omitted=candidates.length-i;break}
    try {
      const key=await firstTouch(record.scenario,read)
      counts[key]++
      errors=0
    } catch {
      counts.unavailable++
      errors++
    }
  }
  return { candidates:candidates.length, ...counts,
    limitation:'First level touch only, using current OKX BTC/USDT history. A pre-publication touch may recur. No execution or archive correction is implied.' }
}
