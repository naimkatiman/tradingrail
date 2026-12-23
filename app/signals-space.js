import { verifySignals, defaults } from '../lib/proof.js'
import { summary } from '../lib/research.js'
import { box, slices } from './space.js'
import { niceScale, dateTicks } from './scale.js'
import { multiple } from './ui.js'

// The result after costs, replayed at a row of spreads (slippage on recorded
// quotes, which already carry the spread). Every curve is a full replay by
// lib/proof.js at that cost; the other costs stay as set. Depth is the cost.
const LIMIT=2500
let memo=null
export function spreadLevels(market,inputs,costs){
  const base={...defaults,...costs},axis=market.step?'spread':'slip'
  const steps=axis==='spread'?[0,2,4,6,8,10,12,14,16]:[0,1,2,3,4,5,6,7,8]
  const all=inputs.length>LIMIT?[0,steps[4],steps[8]]:steps
  const wanted=[...new Set([...all,base[axis]])].sort((a,b)=>a-b)
  // A drag of this cost reuses the replays at every other level.
  const {[axis]:moved,...fixed}=base,key=JSON.stringify([axis,fixed])
  if(memo?.market!==market||memo.inputs!==inputs||memo.key!==key)memo={market,inputs,key,at:new Map()}
  const replay=cost=>{
    if(all.includes(cost)&&memo.at.has(cost))return memo.at.get(cost)
    const out=summary(verifySignals(inputs,market,{...base,[axis]:cost}))
    if(all.includes(cost))memo.at.set(cost,out)
    return out
  }
  const levels=wanted.map(cost=>({...replay(cost),level:cost,now:cost===moved})).filter(l=>l.n)
  return {axis,unit:'bps',levels}
}

// Keeps the ends and the local extremes, so a short loss between two gains stays visible.
export function samples(points,most=300){
  const stride=Math.max(1,Math.ceil(points.length/(most/2))),keep=new Set([0,points.length-1])
  for(let start=0;start<points.length;start+=stride){
    let lo=start,hi=start
    for(let i=start;i<Math.min(points.length,start+stride);i++){if(points[i].net<points[lo].net)lo=i;if(points[i].net>points[hi].net)hi=i}
    keep.add(lo);keep.add(hi)
  }
  return [...keep].sort((a,b)=>a-b).map(i=>points[i])
}

export function levelScene(view,levels,at,unit){
  const start=Math.min(...levels.map(l=>l.series[0].t)),end=Math.max(start+1,...levels.map(l=>l.series.at(-1).t))
  const nets=levels.flatMap(l=>l.series.map(p=>p.net)),scale=niceScale(Math.min(0,...nets),Math.max(0,...nets),6)
  const most=levels.at(-1).level||1,X=t=>(t-start)/(end-start),Y=v=>(v-scale.min)/(scale.max-scale.min),Z=c=>1-c/most
  const sets=levels.map((l,i)=>{
    const series=[{t:start,net:0},...l.series]
    return {z:Z(l.level),tone:(i===at?'now':'')+(l.net<=0?' over':'')+(l.now?' used':''),mark:[X(l.series.at(-1).t),Y(l.net)],points:samples(series).map(p=>[X(p.t),Y(p.net)])}
  })
  const tip=view.at(sets[at].mark[0],sets[at].mark[1],sets[at].z)
  // Cost labels thin out where two levels stand close together.
  let last=-9
  const z=levels.map(l=>[Z(l.level),l.level+' '+unit]).filter(([v],i)=>{const free=Math.abs(v-last)>.17||i===0;if(free)last=v;return free})
  return {svg:box(view,{x:dateTicks(start,end,view.width<560?3:5).map(([t,label])=>[X(t),label]),y:scale.ticks.map(v=>[Y(v),(v<0?'−':'')+Math.abs(v)+'R',v===0]),z})+
      slices(view,sets,Y(0))+`<text class="pick-label" x="${(tip[0]-8).toFixed(1)}" y="${(tip[1]-12).toFixed(1)}" text-anchor="end">${multiple(levels[at].net)}</text>`,
    marks:sets.flatMap((s,i)=>[.25,.5,.75,1].map(u=>{const p=s.points.reduce((a,b)=>Math.abs(b[0]-u)<Math.abs(a[0]-u)?b:a);return [...view.at(p[0],p[1],s.z),i]}))}
}
