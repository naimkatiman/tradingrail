import { doubleCosts, inputRole } from '../lib/experiment.js'
import { icon, multiple } from './ui.js'

export function netNote(ctx,s) {
  const base=ctx.experiment
  if(!base&&ctx.comparison){
    const previous=ctx.comparison
    const diff=s.n&&previous.n?multiple(s.net-previous.net)+' · ':''
    return `<button type="button" class="net-note changed" data-action="restore-model">${icon('reset',14)} ${diff}Restore</button>`
  }
  if(!base)return '<button type="button" class="net-note" data-action="units">1R = planned risk '+icon('info',14)+'</button>'
  const delta=base.n&&s.n?multiple(s.net-base.net):'No comparison'
  const amount=base.n?multiple(base.net):'Unscored'
  return `<button type="button" class="net-note changed" data-action="review-costs" title="Compare the original and tested results">
    <b>${delta}</b> vs ${amount} ${icon('right',14)}</button>`
}

export function comparisonControl(ctx,s) {
  const base=ctx.experiment
  const ticks=!ctx.data.market.step
  const scenario=doubleCosts(ctx.controls.costs,ticks)
  const caption=ticks?'2× slippage':'2× spread & slippage'
  const unavailable=scenario.reason?.startsWith('2×')?'2× exceeds limits':'Set nonzero costs'
  const label=base?'Restore original':scenario.reason?unavailable:'Try '+caption
  const reason=base&&base.summary.gross!==s.gross?'Why did gross change?':'Compare trades'
  return `<div class="cost-lab${base?' testing':''}">
    <button id="stress-costs" class="btn" type="button" data-action="stress-costs" ${!base&&scenario.reason?'disabled':''}
       aria-pressed="${!!base}" title="${base?'Return to your inputs':scenario.reason||'Hypothetical test. Fees and delay stay fixed.'}">
       ${icon(base?'reset':'lab',16)}<span>${label}</span></button>
    ${base?`<button class="why-cost" type="button" data-action="review-costs">${reason} ${icon('right',15)}</button>`:''}
  </div>`
}

export function toggleExperiment(ctx,current) {
  if(ctx.experiment){
    restoreExperiment(ctx)
    return
  }
  const scenario=doubleCosts(ctx.controls.costs,!ctx.data.market.step)
  if(!scenario.costs)throw Error(scenario.reason)
  ctx.experiment={summary:current.summary,rows:current.rows,costs:ctx.controls.costs,n:current.summary.n,net:current.summary.net,previous:ctx.comparison}
  ctx.comparison=null
  ctx.controls.costs=scenario.costs
}

export function restoreExperiment(ctx){
  if(!ctx.experiment)return
  ctx.controls.costs=ctx.experiment.costs
  ctx.comparison=ctx.experiment.previous
  ctx.experiment=null
}

// A manual change starts a normal comparison against the original inputs.
export function editExperiment(ctx) {
  if(!ctx.experiment)return
  const {costs,n,net}=ctx.experiment
  ctx.comparison={costs,n,net}
  ctx.experiment=null
}

export async function arrangeFiles(files,read) {
  if(!files.length||files.length>2)throw Error('Drop one price history and one signal file, or choose them below.')
  const chosen=new Map()
  for(const file of files){
    const key=inputRole(await read(file))
    if(chosen.has(key))throw Error('Two files match the same slot. Choose one for each field.')
    chosen.set(key,file)
  }
  return chosen
}
