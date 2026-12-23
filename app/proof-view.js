import { railInspector } from './rail-inspector.js'
import { comparisonControl, netNote } from './experiment.js'
import { signalMap, bucket, lossRun } from './outcome-map.js'
import { timeline } from './timeline.js'
import { signalPanel } from './signals-view.js'
import { icon, option, small, card, metric, tr, statsTable, badge, note, escape, price, tone, percent, stamp, exact, multiple } from './ui.js'
import { frame } from './charts.js'
import { explanations } from '../lib/proof.js'
import { edgeTest, edgeSentence, asBets } from '../lib/edge.js'
import { randomEntries, randomSentence } from '../lib/random-entries.js'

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
export function randomLine(r){
  const e=compared.get(comparisonKey(r))
  if(e)return `<p class="helper random-line"><b>Random entries.</b> ${randomSentence(e)} Same side, stop, target, time limit and costs, at random moments in the same period.</p>`
  return `<p class="helper random-line"><b>Random entries.</b> In a market that rose, random buys can pass the luck test. <button type="button" class="link-button" data-action="random-entries">Compare with random entries</button></p>`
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

function outcomeLine(ctx,s) {
  const draw=ctx.chart==='drawdown'
  const title=draw?'Deepest decline':ctx.experiment?(ctx.data.market.step?'2× spread & slippage':'2× slippage'):'After costs'
  const first=ctx.view==='signals'
  const share=s.gross>0?s.cost/s.gross:null
  const ratio=first&&share!=null&&share>=0&&share<=1?`<i class="fee-meter" aria-hidden="true" style="--share:${share*100}%"></i>`:''
  const show=(n)=>s.n?multiple(n):'–'
  return `<div class="equation">
    <div class="headline"><span>${title}</span>
    <strong class="${draw||s.net<0?'coral':''}">${show(draw?-s.drawdown:s.net)}</strong>${first?netNote(ctx,s):''}</div>
    <div class="terms">${draw?
      `<span>Worst streak <b>${s.n?s.longest:'–'}</b></span>`:
      `<span>Before costs <b>${show(s.gross)}</b></span><span class="fee-label">Costs <b>${show(-s.cost||0)}</b></span>
       ${s.gross>0&&Number.isFinite(s.cost/s.gross)?'<small>'+ratio+percent(s.cost/s.gross)+' of gross'+(first?'<span class="share-label"> went to costs</span>':'')+'</small>':''}`}
    </div></div>`
}

export function slider(key,label,min,max,step,value,unit='') {
  const pct=(value-min)/(max-min)*100
  return `<div class="slider">
    <label for="ctrl-${key}">${label}${key==='spread'?'<small class="rate-hint">'+(value/100).toFixed(3)+'%</small>':''}</label><output for="ctrl-${key}">${value}${unit}</output>
    ${key==='spread'?'<span class="fine"><button type="button" aria-label="Decrease spread by 0.1 bps" data-action="decrease">−</button><button type="button" aria-label="Increase spread by 0.1 bps" data-action="increase">+</button></span>':''}
    <input type="range" id="ctrl-${key}" data-field="${key}" data-unit="${unit}" style="--pct:${pct}%" min="${min}" max="${max}" step="${step}" value="${value}">
  </div>`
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

export function model(ctx,r) {
  const { spread, slip, delay, fee, minutes, gap } = ctx.controls.costs
  const ticks = !ctx.data.market.step
  const delayMax=ticks?120:Math.max(1800,Math.min(86400,Math.floor(ctx.data.market.step*6/1000)))
  const feedback=compareBar(ctx,r.summary)
  const body = `${ctx.view==='signals'?'':feedback}<div class="model-body">
    ${ticks ? note('Uses recorded bid and ask quotes.') : slider('spread','Spread',0,20,0.1,spread,' bps')}
    ${slider('slip','Slippage per side',0,10,0.1,slip,' bps')}
    ${slider('delay','Entry delay',0,delayMax,ticks||ctx.data.market.step%30000?1:30,delay,' s')}
    <details class="model-more" ${ctx.advanced?'open':''}>
      <summary>${icon('settings',16)} More assumptions ${icon('down',14)}</summary>
      ${slider('fee','Round-trip fee',0,20,0.1,fee,' bps')}
      ${slider('minutes','Holding limit',1,1440,1,minutes,' min')}
      ${ticks?slider('gap','Max tick gap',1,900,1,gap,' s'):''}
      <p class="helper">1 bp = 0.01%. Prices use the first observation at or after the delay. An explicit signal expiry overrides the holding limit.</p>
    </details>
    <div class="cost-total">Modeled costs <b>${r.summary.n?multiple(-r.summary.cost):'–'}</b></div></div>${ctx.view==='signals'?feedback:''}`
  return card((ctx.view==='signals'?'Costs':'Execution model')+'<small class="turn-hint">Turn dial</small>',body,small('reset-costs','Reset assumptions','reset'),'model')
}

export function resultPanel(ctx,r) {
  const s=r.summary
  if(ctx.view==='signals')return signalPanel(ctx,r,{slider,compare:compareBar(ctx,s),metrics:metrics(s)})
  const active=ctx.lite&&ctx.chart==='3d'?'result':ctx.chart
  const modes=ctx.lite?[['result','Net result'],['drawdown','Drawdown']]:[['3d','3D'],['result','2D'],['drawdown','Drawdown']]
  const buttons=modes.map(([k,label])=>`<button data-action="chart" data-key="${k}" aria-pressed="${active===k}">${label}</button>`).join('')
  const probe=ctx.lite&&s.n?`<div class="price-probe">
    <div class="probe-detail"><span>Exit <b data-probe-index></b> of ${s.n} <time></time></span><output for="probe-exit"></output></div>
    <div class="probe-controls">
      <button data-probe-step="-1" type="button" aria-label="Previous scored exit">${icon('left',16)}</button>
      <input id="probe-exit" type="range" aria-label="Inspect cumulative result by scored exit" min="1" max="${s.n}" value="${s.n}" step="1">
      <button data-probe-step="1" type="button" aria-label="Next scored exit">${icon('right',16)}</button>
    </div>
    <button type="button" class="open-probe">Inspect ${icon('arrow',14)}</button>
  </div>`:ctx.lite?'<div class="price-probe" hidden></div>':''
  const signal=ctx.view==='signals'
  const impact=signal&&ctx.experiment
  const foot = `<div class="chart-foot"><span>${icon('check',15)} ${s.n} scored</span>
    <button data-action="unscored">${icon('info',15)} ${s.total-s.n} unscored</button>
    ${r.skipped ? `<span>${r.skipped} skipped messages</span>`:''}
    ${signal&&s.n&&!impact?'<button class="push" data-action="latest-exit">Inspect last exit '+icon('arrow',14)+'</button>':
      `<button class="push" data-action="${impact?'review-costs':'units'}">${impact?'Compare exits':'What is R?'}</button>`}</div>`
  const inspector=ctx.lite||active==='drawdown'?'':s.n?
    '<div class="track-host">'+railInspector+'</div>':'<div class="track-host" hidden></div>'
  const trial=signal?comparisonControl(ctx,s):''
  const plot = card(ctx.chart==='drawdown'?'Net drawdown':'Cumulative result',
    outcomeLine(ctx,s)+frame+probe+inspector+(active==='3d'&&s.n?
    '<div class="depth-tools"><span class="key-net">After costs</span><span class="key-cost">Costs</span><details class="tilt-options"><summary>'+icon('settings',16)+' Tilt</summary><label>Tilt <input aria-label="Chart tilt" type="range" min="0" max="45" value="30" data-tilt></label></details></div>':'')+trial+foot,`<div class="segmented">${buttons}</div>`,'plot-panel'+(active==='3d'?' cutaway':''))
  return `<div class="pair stage${signal?' workbench':''}">${plot}${model(ctx,r)}</div>`+metrics(s)+
    (s.n<30 ? note('Fewer than 30 scored signals. Treat these results as a small sample.'):'')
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
  const luck=edgeSentence(edgeTest(asBets(r.rows)))
  const periods = [['Earlier',split.train],['Later',split.test]].map(([label,x])=>tr([label,x.n,percent(x.rate),multiple(x.avg)])).join('')
  const a=card('Chronological holdout',statsTable(['Period','Scored','Wins','Avg. net'],periods)+
    `<p class="helper">${split.cutoff==null?'No entries.':'Split at '+stamp(split.cutoff)+' UTC.'} ${split.purged} earlier outcomes excluded at the boundary.</p>
    <p class="helper"><b>Luck test.</b> ${luck} This assumes one version was tried. If you tried 20 settings and kept the best, it needs 20 times the evidence.</p>${randomLine(r)}`,
    badge(split.status,'neutral'))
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
