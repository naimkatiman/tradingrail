import { signalMap, bucket, lossRun } from './outcome-map.js'
import { timeline } from './timeline.js'
import { splitLabel } from './periods.js'
import { signalPanel } from './signals-view.js'
import { control, icon, option, small, card, metric, tr, statsTable, badge, note, escape, price, tone, percent, stamp, exact, multiple } from './ui.js'
import { explanations } from '../lib/proof.js'
import { edgeTest, edgeSentence, asBets } from '../lib/edge.js'
import { randomEntries, randomSentence } from '../lib/random-entries.js'
import { sharpeGate, sharpeSentence } from '../lib/sharpe-gate.js'

// The random-entry comparison replays every signal hundreds of times, so it runs on request and
// is kept per result. The key names the scored rows and the cost settings.
const compared=new Map()
const comparisonKey=r=>{
  const scored=r.rows.filter(x=>Number.isFinite(x.net))
  return JSON.stringify([r.settings,scored.length,scored[0]?.id,scored.at(-1)?.id,scored.reduce((s,x)=>s+x.net,0)])
}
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
export function randomLine(r){
  const e=compared.get(comparisonKey(r))
  if(e)return `<div class="random-line" tabindex="-1">${randomBars(e)}<p class="helper"><b>Random entries.</b> ${randomSentence(e)}${e.status==='none'?'':' Same side, stop, target, time limit and costs, at random moments in the same period.'}</p></div>`
  return `<div class="random-line"><p class="helper"><b>Random entries.</b> In a market that rose, random buys can pass the luck test.</p>
    <button type="button" class="btn" data-action="random-entries">Compare with random entries</button><p class="random-problem" role="alert"></p></div>`
}

export const states = { target:'Target', stop:'Stopped', time:'Time exit', edited:'Edited', missing:'Missing', different:'Other market',
  invalidated:'Invalidated', gap:'Data gap', missed:'Missed entry', overlap:'Overlap', ambiguous:'Ambiguous', expired:'Expired',
  partial:'Partial', unfinished:'Unfinished', manual:'Manual', limit:'Time limit' }

export function resultBadge(r) {
  const cls = r.net == null ? 'neutral' : r.net < 0 ? 'negative' : r.net > 0 ? 'positive' : 'neutral'
  return badge(states[r.state],cls)
}

function metrics(s) {
  const curve = s.series.filter((_,i) => i % Math.max(1,Math.ceil(s.n/28))===0)
  return `<div class="metrics">
    ${metric('Win rate',percent(s.rate),s.wins+' of '+s.n+' scored signals')}
    ${metric('Expectancy',multiple(s.avg),'Per scored signal',tone(s.avg))}
    ${metric('Max drawdown',s.n?multiple(-s.drawdown):'–','Peak to trough','down',curve.map(p=>-p.drawdown))}
    ${metric('Longest losing run',s.n?String(s.longest):'–','Consecutive losses')}
  </div>`
}

// The luck test and its caveat, word for word the same wherever a result is read.
export function luckLine(rows) {
  const luck=edgeSentence(edgeTest(asBets(rows)))
  return `<b>Luck test.</b> ${luck} This assumes one version was tried. If you tried 20 settings and kept the best, it needs 20 times the evidence.`
}

export function slider(key,label,min,max,step,value,unit='',extra={}) {
  return control({id:'ctrl-'+key,label,min,max,step,value,unit,hint:key==='spread'?(value/100).toFixed(3)+'%':'',attrs:'data-field="'+key+'" data-unit="'+unit+'"',...extra})
}

function compareBar(ctx,s) {
  const ref=ctx.comparison
  // Assumptions moved back to where they started: nothing to compare.
  const same=ref&&Object.keys(ref.costs).every(key=>ref.costs[key]===ctx.controls.costs[key])
  if(!ref||same) return `<div class="compare-net idle">${icon('settings',15)} <span>Adjust costs to compare</span></div>`
  const delta=s.net-ref.net
  const changed=ref.n!==s.n
  const comparison=!ref.n||!s.n?'Scored results changed':delta===0?'No change':(delta>0?'Up ':'Down ')+multiple(Math.abs(delta),false)
  const oldSpread=ref.costs.spread
  const latest=ctx.controls.costs.spread
  const spreadChange=ctx.data.market.step && oldSpread!==latest
  const spread=spreadChange?'Spread '+oldSpread+' → '+latest+' bps':'Assumptions changed'
  const net=(ref.n?multiple(ref.net):'Unscored')+' → '+(s.n?multiple(s.net):'Unscored')
  return `<div class="compare-net" aria-live="polite">
    <div><strong class="${ref.n&&s.n?tone(delta):''}">${comparison}</strong>
    <small>${spread}</small><small>${net}${changed?' · '+ref.n+' → '+s.n+' scored':''}</small></div>
    <button type="button" data-action="undo-costs" title="Restore initial assumptions" aria-label="Restore initial assumptions${spreadChange?', including '+oldSpread+' bps spread':''}">${icon('reset',14)} Restore</button>
  </div>`
}

export function resultPanel(ctx,r) {
  const s=r.summary
  return signalPanel(ctx,r,{slider,compare:compareBar(ctx,s),metrics:metrics(s),luck:luckLine(r.rows)})
}

export function pager(ctx,n) {
  const pages=Math.max(1,Math.ceil(n/10))
  return `<div class="pages"><span>${n?ctx.page*10+1:0}–${Math.min(ctx.page*10+10,n)} of ${n}</span>
    <button data-action="prev" class="small" aria-label="Previous page" ${ctx.page?'':'disabled'}>${icon('left',16)}</button>
    <button data-action="next" class="small" aria-label="Next page" ${ctx.page+1<pages?'':'disabled'}>${icon('right',16)}</button></div>`
}

export function ledger(ctx,r) {
  const {filter,query}=ctx
  const run=lossRun(r.rows)
  const ordered=filter==='streak'?[...run]:r.rows.map((item,index)=>({item,index}))
  const list=ordered.reverse().filter(({item:x})=>{
    const include=filter==='streak'||filter==='all'||bucket(x)===filter||x.state===filter
    return include && (x.id+' '+x.symbol).toLowerCase().includes(query.toLowerCase().trim())
  })
  ctx.page=Math.max(0,Math.min(ctx.page,Math.ceil(list.length/10)-1))
  const rows=list.slice(10*ctx.page,10*ctx.page+10).map(({item:x,index})=>`<tr data-row="${index}">
    <td><button class="id-btn" data-action="detail" data-index="${index}"><span>${escape(x.id)}</span><small class="ledger-stamp">${stamp(x.t)}</small></button></td>
    <td>${stamp(x.t)}</td><td>${escape(x.symbol)}</td>
    <td>${direction(x.dir)}</td><td>${resultBadge(x)}</td><td>${multiple(x.gross)}</td>
    <td>${multiple(x.cost==null?null:-x.cost)}</td>
    <td class="${tone(x.net)} emph">${multiple(x.net)}</td><td>${icon('right',16)}</td></tr>`).join('')
  const table=statsTable(['Signal','Published · UTC','Market','Side','Outcome','Gross','Costs','Net',''],rows)
  const search=`<div class="table-controls"><label class="search">${icon('search',16)}
    <input id="query" type="search" aria-label="Search signal ID or market" placeholder="Search signals" maxlength="60" value="${escape(query)}"></label>
    <select id="filter" aria-label="Filter outcomes">${[['all','All outcomes'],['wins','Profitable'],['losses','Losses'],['flat','Flat'],['streak','Longest losing run'],['unscored','Unscored'],['target','Target'],['stop','Stopped'],['time','Time exit']].map(([k,v])=>option(k,v,filter)).join('')}</select></div>`
  const details=card('Signal ledger',(rows?table:'<p class="empty">No matching signals.</p>')+pager(ctx,list.length),search,'entries')
  return '<div class="ledger">'+signalMap(ctx,r.rows,list,run)+details+'</div>'
}

export function direction(dir) {
  return `<span class="side ${dir===1?'up':'down'}">${icon(dir===1?'trend':'drop',15)}${dir===1?'Buy':'Sell'}</span>`
}

export function detail(x,market=null) {
  const entries=[['Published',exact(x.t)],['Eligible from',exact(x.ready)],['Expiry',exact(x.end)],
    ['Planned entry',price(x.planned)],['Stop',price(x.stop)],['Target',price(x.target)],
    ['Entry bucket',exact(x.entryAt)],['Entry midpoint',price(x.entry)],['Resolved',exact(x.at)],['Exit midpoint',price(x.exit)],
    ['Gross result',multiple(x.gross)],['Spread',multiple(x.spread,false)],['Slippage and fees',multiple(x.charges,false)],['Net result',multiple(x.net)]]
  const chart=timeline(x,market)
  const outcome=x.net==null?'Unscored':multiple(x.net)
  const fills=x.entry==null?'':`<div class="fill-route">
    <div>Entry midpoint<b>${price(x.entry)}</b><small>${stamp(x.entryAt)} UTC</small></div>
    ${icon('arrow',22)}
    <div>Exit midpoint<b>${price(x.exit)}</b><small>${x.exit==null?'Unresolved':stamp(x.at)+' UTC'}</small></div>
  </div>`
  return `<article class="inspect">
    <div class="inspect-head">
      <div class="row">${direction(x.dir)} <strong>${escape(x.symbol)}</strong> ${resultBadge(x)}</div>
      <div><span>Net result</span><strong class="${tone(x.net)}">${outcome}</strong></div>
    </div>
    ${fills}
    ${chart}
    <div class="conclusion">${icon('info',16)}<span>${explanations[x.state]}</span></div>
    ${x.net==null?'':`<div class="fill-equation">
      <span>Gross <b>${multiple(x.gross)}</b></span>
      <span>Spread <b>${multiple(-x.spread)}</b></span>
      <span>Slip + fees <b>${multiple(-x.charges)}</b></span>
      <span>Net <b class="${tone(x.net)}">${multiple(x.net)}</b></span>
    </div>`}
    <small class="fill-limit">Modeled from quotes. Broker fills are unverified.</small>
    <details class="raw-detail"><summary>Exact prices and times ${icon('down',16)}</summary>
      <dl>${entries.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
      ${note('An entry bucket is the start of a candle or a tick timestamp. Quotes alone cannot establish a broker fill. Times are UTC.')}
    </details></article>`
}

export function strategyControls(ctx) {
  const {rule,length,reward,stopBps,fraction,riskPct}=ctx.controls
  const rules=[]
  if(ctx.data.signals.length) rules.push(['import','Supplied signals'])
  if(ctx.data.market.step) rules.push(['breakout','Range breakout'],['reversion','Fade breakout'],['cross','Mean crossover'])
  const select=`<select id="rule" aria-label="Strategy rule">${rules.map(([k,v])=>option(k,v,rule)).join('')}</select>`
  return `<section class="panel rules"><div class="card-head"><h2>Strategy rules</h2>${select}</div><div class="rule-fields">
    ${rule!=='import'?slider('length','Lookback',3,50,1,length,' bars')+slider('stopBps','Stop distance',5,150,1,stopBps,' bps')+slider('reward','Target',0.5,5,0.1,reward,'R'):''}
    ${ctx.labPane==='periods'?'':slider('fraction','Later holdout',15,50,5,Math.round(fraction*100),'%')}
    ${ctx.labPane==='paths'?'':slider('riskPct','Stress risk per trade',0.1,5,0.1,riskPct,'%')}</div>
    <p class="helper">${rule==='import'?'Reuses the current signals and execution settings.':rule==='cross'?'Enter after the close crosses the mean of previous closes.':
      'Enter '+(rule==='reversion'?'against':'with')+' a close outside the previous high–low range.'} Adjusting a rule after you see the holdout makes the result exploratory.</p></section>`
}

export function research(r) {
  const { split, stress, regimes, sensitivity }=r
  const periods = [['Earlier',split.train],['Later',split.test]].map(([label,x])=>tr([label,x.n,percent(x.rate),multiple(x.avg)])).join('')
  const a=card('Chronological holdout',statsTable(['Period','Scored','Wins','Avg. net'],periods)+
    `<p class="helper">${split.cutoff==null?'No entries.':'Split at '+stamp(split.cutoff)+' UTC.'} ${split.purged} earlier outcomes excluded at the boundary.</p>
    <p class="helper">${luckLine(r.rows)}</p>${randomLine(r)}
    <p class="helper"><b>Sharpe gate.</b> ${sharpeSentence(sharpeGate(r.rows,{cutoff:split.cutoff}))}</p>`,
    badge(splitLabel(split.status),'neutral'))
  const b=card('Execution sensitivity',statsTable(['Costs and delay','Scored','Avg. net','Drawdown'],
    sensitivity.map(x=>tr([x.name,x.n,multiple(x.avg),x.n?multiple(-x.drawdown):'–'])).join(''))+
    '<p class="helper">The delayed case waits one extra bar or 30 seconds for ticks. Observed bid/ask spreads remain in every tick test.</p>')
  const c=card('Prior market conditions',statsTable(['Regime','Scored','Wins','Avg. net'],
    regimes.map(x=>tr([x.name,x.n,percent(x.rate),multiple(x.avg)])).join(''))+
    '<p class="helper">Direction uses only the 20 moves before publication. Small groups can be unreliable.</p>')
  const d=card('Drawdown stress',stress?`<dl>
    <div><dt>Drawdown of at least 25%</dt><dd>${percent(stress.quarter)} of paths</dd></div>
    <div><dt>Drawdown of at least 50%</dt><dd>${percent(stress.half)} of paths</dd></div>
    <div><dt>Capital depleted</dt><dd>${percent(stress.zero)} of paths</dd></div>
    <div><dt>Median simulated change</dt><dd>${percent(stress.median)}</dd></div>
    <div><dt>5th to 95th percentile</dt><dd>${percent(stress.p05)} to ${percent(stress.p95)}</dd></div></dl>
    <p class="helper">1,000 resampled paths of ${stress.horizon} sequential trades. Overlapping exposure and margin are excluded.</p>`:
    '<p class="empty">At least 10 scored results are required.</p>',badge('Simulation','neutral'))
  return `<div class="grid-two">${a+b+c+d}</div>`
}
