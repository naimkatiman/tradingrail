import { recoveryEpisodes } from '../lib/recovery.js'
import { day, percent, option } from './ui.js'
import { box, slices } from './space.js'
import { niceScale } from './scale.js'
import { highest } from '../lib/extent.js'

// A duration in plain words, at most two units: "2 days", "5 days 20 hours", "3 hours 10 minutes".
export function spoken(ms){
  if(ms==null||!Number.isFinite(ms))return 'not observed'
  if(ms<60000)return 'under a minute'
  const minutes=Math.floor(ms/60000),hours=Math.floor(minutes/60),days=Math.floor(hours/24)
  const unit=(n,word)=>n+' '+word+(n===1?'':'s')
  if(days)return unit(days,'day')+(hours%24?' '+unit(hours%24,'hour'):'')
  if(hours)return unit(hours,'hour')+(minutes%60?' '+unit(minutes%60,'minute'):'')
  return unit(minutes,'minute')
}

export function selectedEpisode(r,choice) {
  const {ranked,slowest,end}=recoveryEpisodes(r.series)
  const idx=ranked[choice]?choice:0
  return {ranked,slowest,end,idx,selected:ranked[idx]}
}

// What the recovery bracket says: from the low back to the peak, the same
// span the Slowest shortcut ranks by.
// An unrecovered decline says how long it has stayed down since its low.
// The decline is measured with cash flows taken out, so a deposit inside it did not do the recovering.
export function recoveryWords(series,e,flow=null){
  if(!e)return ''
  const words=e.recovered==null?'Not recovered after '+spoken(series[e.end].t-series[e.trough].t):'Recovered in '+spoken(e.recovery)
  return flow!=null&&flow>e.peak&&flow<=e.end?words+', cash flows excluded':words
}

const said=ms=>{const words=spoken(ms);return words[0].toUpperCase()+words.slice(1)}

// The decline chooser and its durations. The model shows the same decline as a bracket.
export function episodeSheet(r,choice){
  const {ranked,slowest,idx,selected:e}=selectedEpisode(r,choice)
  if(!e)return '<p class="episode-none"><b>No drawdown recorded</b>No observed equity fell below its adjusted peak during the linked period.</p>'
  const fall=r.series[e.trough].t-r.series[e.peak].t
  const label=i=>(i+1)+' · '+day(r.series[ranked[i].trough].t)+' · '+percent(-ranked[i].depth)
  const options=ranked.slice(0,100).map((t,i)=>option(i,label(i),idx))
  if(idx>=100)options.push(option(idx,label(idx),idx))
  return `<div class="episode-pick"><label for="cycle">Decline</label>
      <select id="cycle">${options.join('')}</select>
      <div class="presets" role="group" aria-label="Shortcut">
        <button type="button" data-cycle="0" data-shortcut="deepest" aria-pressed="${idx===0}">Deepest</button>
        <button type="button" data-cycle="${slowest??''}" data-shortcut="slowest" ${slowest==null?'disabled':''} aria-pressed="${idx===slowest&&slowest!==0}">${slowest===0?'Also slowest':'Slowest'}</button>
      </div>
    </div>
    <div class="duration">
      <strong>${recoveryWords(r.series,e)}</strong>
      <div class="phase-bar ${e.recovered==null?'unresolved':''}" aria-hidden="true"><i style="width:${e.duration>0?100*fall/e.duration:0}%"></i></div>
      <span>Peak to low<b>${said(fall)}</b></span>
      <span>Low to recovery<b>${said(e.recovery)}</b></span>
    </div>
    <small>UTC · ${ranked.length} observed decline${ranked.length===1?'':'s'}${ranked.length>100?' · 100 deepest listed':''}. Cash flows excluded. Between snapshots the path is unknown.</small>`
}

// How many of the deepest declines stand in the 3D view at once.
export const SHOWN=8
// The deepest declines one behind another, each from its own earlier peak:
// across is the time since that peak, down is the depth, the deepest in front.
export function declineScene(view,series,ranked,idx){
  const list=ranked.slice(0,SHOWN).map((e,i)=>({e,i}))
  if(idx>=SHOWN&&ranked[idx])list[SHOWN-1]={e:ranked[idx],i:idx}
  const longest=Math.max(1,highest(list.map(({e})=>e.duration))),deep=highest(list.map(({e})=>e.depth))
  const unit=longest>=2*86400000?[86400000,'d']:longest>=2*3600000?[3600000,'h']:[60000,'min']
  const across=niceScale(0,longest/unit[0],view.width<560?3:5),down=niceScale(-deep,0,4)
  const X=ms=>ms/unit[0]/across.max,Y=v=>(v-down.min)/(down.max-down.min),Z=k=>list.length<2?.5:1-k/(list.length-1)
  const marks=[]
  const sets=list.map(({e,i},k)=>{
    const start=series[e.peak].t,points=[]
    for(let n=e.peak;n<=e.end;n++){
      const p=[X(series[n].t-start),Y(-series[n].dd)]
      points.push(p)
      marks.push([...view.at(p[0],p[1],Z(k)),i])
    }
    return {z:Z(k),tone:i===idx?'now':'',mark:[X(series[e.trough].t-start),Y(-e.depth)],points}
  })
  const at=list.findIndex(x=>x.i===idx),low=sets[at]?.mark,tip=low&&view.at(low[0],low[1],Z(at))
  return {svg:box(view,{x:across.ticks.map(v=>[v/across.max,v?v+unit[1]:'Peak']),y:down.ticks.map(v=>[Y(v),v?percent(v):'Peak',v===0]),z:list.map(({e,i},k)=>[Z(k),day(series[e.trough].t),i===idx])})+
      slices(view,sets,Y(0))+(tip?`<text class="pick-label" x="${(tip[0]-10).toFixed(1)}" y="${(tip[1]+4).toFixed(1)}" text-anchor="end">${percent(-list[at].e.depth)}</text>`:''),marks}
}
