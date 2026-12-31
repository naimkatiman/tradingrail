import { shaText } from './reports.js'

// Reimplement the public Clasig receipt format. JSON.parse has already removed
// whitespace. Explicit serialization also orders integer-like keys by UTF-16.
function canonical(value, depth = 0) {
  if (depth > 64) throw Error('Record nesting too deep.')
  if (Array.isArray(value)) return '['+value.map(v=>canonical(v,depth+1)).join(',')+']'
  if (value && typeof value==='object') {
    return '{'+Object.keys(value).sort().map(k => canonical(k,depth+1)+':'+canonical(value[k],depth+1)).join(',')+'}'
  }
  if ((typeof value==='number' && !Number.isFinite(value)) ||
      (typeof value==='string' && /[\uD800-\uDFFF]/u.test(value)) || value===undefined) {
    throw Error('Invalid canonical value.')
  }
  return JSON.stringify(value)
}

export function fingerprint(value) {
  return shaText(canonical(value))
}

export async function checkArchive(root, pages) {
  if (!root || !/^[0-9a-f]{64}$/.test(root.root) || !Number.isSafeInteger(root.scenarioCount) ||
      root.scenarioCount<0 || root.scenarioCount>25000 || !Number.isSafeInteger(root.eventCount) ||
      !pages.length || pages.some(p=>!Array.isArray(p?.records)||p.root!==root.root||
        p.asOf!==root.asOf||p.total!==root.scenarioCount)) throw Error('Supply the root and archive pages for one publication.')
  const records=pages.flatMap(p=>p.records)
  if (records.length!==root.scenarioCount) throw Error('Archive incomplete. Include every page exactly once.')
  const ids=new Set(), heads=[], states=new Map(), unresolved=new Map()
  let count=0
  for(const row of records) {
    const {scenario,events}=row
    const id=scenario?.id
    if(typeof id!=='string'||!id||ids.has(id)) throw Error('Invalid or duplicate scenario identifier.')
    ids.add(id)
    if(!Array.isArray(events)||events[0]?.type!=='published') throw Error('Missing first publication.')
    let previous='0'.repeat(64)
    for(let seq=0; seq<events.length; seq++) {
      const {hash,...body}=events[seq]
      if(Object.keys(body).sort().join(',')!=='at,data,prevHash,scenarioId,seq,type' ||
        body.seq!==seq || body.scenarioId!==id || body.prevHash!==previous ||
        !Number.isSafeInteger(body.at) || !body.data || typeof body.type!=='string') throw Error('Invalid event sequence or shape.')
      if (await fingerprint(body)!==hash) throw Error('Event digest mismatch.')
      if (!seq && body.data.scenarioHash!==await fingerprint(scenario)) throw Error('Publication digest mismatch.')
      previous=hash
      count++
    }
    heads.push([id,previous])
    const {type,data}=events.at(-1)
    const status=type==='correction'?data.status:({published:'pending',stopped:'evaluated',target_hit:'evaluated',time_exit:'evaluated'}[type]??type)
    if (!['pending','triggered','invalidated','expired','evaluated','unresolved'].includes(status)) throw Error('Unknown final event state.')
    states.set(status,(states.get(status)??0)+1)
    if(status==='unresolved') {
      const reason=type==='correction'?data.unresolvedReason:data.reason
      const label=['publication_overlap','source_revision','data_gap','ambiguous_intrabar'].includes(reason)?reason:'other'
      unresolved.set(label,(unresolved.get(label)??0)+1)
    }
  }
  heads.sort(([a],[b])=>a<b?-1:a>b?1:0)
  if (count!==root.eventCount||await fingerprint(heads)!==root.root) throw Error('Published archive fingerprint or event count does not match.')
  return {source:'Clasig',root:root.root,asOf:root.asOf,records:ids.size,events:count,
    counts:Object.fromEntries(states),unresolved:Object.fromEntries(unresolved),
    limitation:'Matches the supplied root only. This does not authenticate publication time or confirm fills.'}
}

export function checkCosts(data, {pair='', month=''} = {}) {
  const { count, ids, t, cls, classes, grossR, costR, provenance, window }=data
  if (!Number.isInteger(count)||count<=0||count>100000||!Array.isArray(classes)||
      [ids,t,cls,grossR,costR,provenance].some(column=>!Array.isArray(column)||column.length!==count) ||
      new Set(ids).size!==count) throw Error('Supply one complete cost-field export with provenance and unique IDs.')
  if (month && !/^\d{4}-(0[1-9]|1[012])$/.test(month)) throw Error('Use a UTC month in YYYY-MM format.')
  if (pair && !/^[A-Z0-9._/-]{2,24}$/.test(pair)) throw Error('Use the exact uppercase pair identifier.')
  let gross=0, cost=0, wins=0, after=0, n=0, first=Infinity, last=-Infinity
  for(let i=0;i<count;i++) {
    const p=provenance[i]
    if (!p || ids[i]!==p.id || !Number.isSafeInteger(t[i]) || t[i]!==p.signalTimestamp ||
        !Number.isSafeInteger(cls[i]) || !classes[cls[i]] || !['string','number'].includes(typeof p.id) ||
        typeof p.pair!=='string'||!/^[A-Za-z0-9._/-]{2,24}$/.test(p.pair) ||
        ![grossR[i],costR[i],p.grossR,p.modeledCostR,p.modeledNetR].every(Number.isFinite) ||
        p.modeledCostR<0 || costR[i]<0 || Math.abs(p.grossR-grossR[i])>0.00051 ||
        Math.abs(p.modeledCostR-costR[i])>0.00051 || Math.abs(p.grossR-p.modeledCostR-p.modeledNetR)>1e-6) {
      throw Error('Cost result does not reconcile at row '+(i+1)+'.')
    }
    if ((pair && p.pair!==pair) || (month && new Date(t[i]).toISOString().slice(0,7)!==month)) continue
    n++
    first=Math.min(first,t[i])
    last=Math.max(last,t[i])
    gross+=p.grossR
    cost+=p.modeledCostR
    if(p.grossR>0) wins++
    if(p.modeledNetR>0) after++
  }
  if(!n) throw Error('No signals for this pair and month in the supplied window.')
  return {source:'TradeClaw', pair:pair||'all',month:month||'available', n, positivesBefore:wins, positivesAfter:after,
    grossMeanR:gross/n, costMeanR:cost/n, netMeanR:(gross-cost)/n, from:new Date(first).toISOString(),
    to:new Date(last).toISOString(), possiblyTruncated:window?.potentiallyTruncatedBeforeStart!==false,
    limitation:'This checks supplied model arithmetic, not executions or completeness of the source window.'}
}
