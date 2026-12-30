import { randomEntries } from '../lib/random-entries.js'

// The random-entry comparison replays every signal hundreds of times, so it runs on request and
// is kept per result. The key names the scored rows and the cost settings.
export const compared=new Map()
export const comparisonKey=r=>{
  const scored=r.rows.filter(x=>Number.isFinite(x.net))
  return JSON.stringify([r.settings,scored.length,scored[0]?.id,scored.at(-1)?.id,scored.reduce((s,x)=>s+x.net,0)])
}
export const cachedRandom=r=>compared.get(comparisonKey(r))
export function compareRandom(r,market){
  const key=comparisonKey(r)
  if(!compared.has(key)){
    if(compared.size>20)compared.delete(compared.keys().next().value)
    compared.set(key,randomEntries(r.rows,market,r.settings))
  }
  return compared.get(key)
}
// Both averages on one scale from one zero. The sentence under them states the figures and the
// verdict, so the bars carry neither, and no colour here says pass.
export function randomBars(e){
  if(![e.yours,e.random].every(Number.isFinite))return ''
  const low=Math.min(0,e.yours,e.random),high=Math.max(0,e.yours,e.random),span=high-low||1,at=v=>(v-low)/span*100
  const bar=(name,v,kind)=>`<span>${name}</span><i class="random-track"><i class="random-bar ${kind}" style="left:${at(Math.min(0,v)).toFixed(1)}%;width:${(Math.abs(v)/span*100).toFixed(1)}%"></i><i class="random-zero" style="left:${at(0).toFixed(1)}%"></i></i>`
  return `<div class="random-bars" aria-hidden="true">${bar('These signals',e.yours,'yours')}${bar('Random entries',e.random,'random')}<span></span><small>Average per signal after costs, from the 0R line</small></div>`
}
