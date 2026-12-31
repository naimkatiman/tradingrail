import { connections, connectDemo } from './connections.js'
import { connectReview } from './trade-review.js'
import { fillEvidence, cancelEvidence } from './evidence.js'
import { mountMarket } from './reference-market.js'
import { openSpread } from './spread-review.js'
import { toggleExperiment,restoreExperiment,editExperiment,arrangeFiles } from './experiment.js'
import { navigation,updateTools,toolKeys,railMore,connectMore } from './navigation.js'
import { describe, keep, settle, guardDialog } from './focus.js'
import { mountDesk } from './replay-desk.js'
import { connectVault, clearVault } from './vault.js'
import { connectPattern } from './position-review.js'
import { connectWeek, offsets } from './week.js'
import { connectPaths, pathSlot } from './paths.js'
import { splitPanel,splitContent,connectDivider } from './periods.js'
import { mountLandscape, landscapeSlot } from './landscape.js'
import { bindSignalMap } from './outcome-map.js'
import { signalStage } from './signals-stage.js'
import { chartMode } from './signals-view.js'
import { defaults, verifySignals } from '../lib/proof.js'
import { summary } from '../lib/research.js'
import { analyze, available, loadFiles, views } from '../lib/workspace.js'
import { decode, FILE_LIMIT, symbolOf } from '../lib/files.js'
import { TRADE_LIST_LABELS } from '../lib/trade-lists.js'
import { tradeList, chartSymbol, convertedRow } from './trade-import.js'
import { extractTelegram, extractedCsv, SKIP_REASONS } from '../lib/telegram-extract.js'
import { exampleWithCharges as example, template } from '../lib/examples.js'
import { advance, begin } from '../lib/practice.js'
import { report, checkReport, rowCSV } from '../lib/reports.js'
import { escape, icon, small, button, mirror, names, badge, date } from './ui.js'
import { chartData, plot } from './charts.js'
import { ledger, research, resultPanel, strategyControls, randomLine } from './proof-view.js'
import { compareRandom } from './random-cache.js'
import { risk, trader } from './portfolio-view.js'
import { replay } from './desk.js'
import { startDesk } from './replay-model.js'
import { openDialog, fields, requirements, syncImport } from './dialogs.js'
import { checkFiles, verificationResult } from './record-view.js'
import { cardInfo } from './card-data.js'
import { shareSummary } from './scorecard.js'
import { paperSize } from './paper.js'
import { watchMinus } from './minus.js'
import { remember, recall, forget, welcomed, markWelcomed } from './memory.js'
import { snapshot, restore, viewFor } from '../lib/saved.js'

const el = id => document.getElementById(id)
const dialog = document.querySelector('dialog')
function inputById(id) {
  const input=el(id)
  if (!(input instanceof HTMLInputElement)) throw Error('Missing input '+id)
  return input
}
const hashView = () => location.hash==='#market' ? 'market' : views.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'signals'
const ctx = {
  lite:new URLSearchParams(location.search).get('lite')==='1',
  data:example(), view:hashView(), controls:null, chart:null, space:{}, depth:{}, views:{surface:{},paths:{},market:{},week:{},risk:{}}, page:0, filter:'all', query:'', flagged:false,
  snapshot:null,episode:0,riskMode:'balance',flatBalance:false,journalMode:'review',review:null, pattern:null, record:null, segment:null, subset:null, offset:0, labPane:'periods', rank:499, limit:15, flatRisk:false, flatSurface:false, scenarioIndex:null, practice:null, practiceSample:null, practicePlan:null, playing:false, speed:1,candles:null, experiment:null, comparison:null, practiceStop:30, practiceReward:1.5, practiceSide:1, advanced:false
}
paperSize()
watchMinus()
let closeMarket, closeReview, desk, current, timer, notice, generation=0
// Entry windows open on the visitor's own clock, when the week picker offers it.
const localOffset=()=>{const o=-new Date().getTimezoneOffset();return offsets.includes(o)?o:0}

// A toast sits under the top bar; it moves above the dock (data-place=bottom) when it would cover the control that caused it.
function toast(message) {
  const box=el('toast')
  clearTimeout(notice)
  box.textContent=message
  box.hidden=false
  box.removeAttribute('data-place')
  const cause=document.activeElement
  if(cause instanceof HTMLElement&&cause!==document.body&&cause.id!=='page'){
    const covers=r=>{const t=box.getBoundingClientRect();return r.width>0&&t.left<r.right&&r.left<t.right&&t.top<r.bottom+12&&r.top-12<t.bottom}
    // The floating bar that holds the control counts too, unless it is a whole stage.
    let bar=cause
    while(bar&&!['fixed','absolute','sticky'].includes(getComputedStyle(bar).position))bar=bar.parentElement
    const strip=bar&&bar.getBoundingClientRect().height<innerHeight/3?bar.getBoundingClientRect():null
    if(covers(cause.getBoundingClientRect())||(strip&&covers(strip)))box.dataset.place='bottom'
  }
  notice=setTimeout(()=>{box.hidden=true},4500)
}
function problem(err) {
  if (dialog.open && el('problem')) {
    el('problem').textContent=err.message
    el('problem').className='problem'
    el('problem').scrollIntoView({block:'nearest'})
  } else toast(err.message)
}
function intervalText(market) {
  if (!market.step) return 'Bid/ask ticks'
  return (market.step%60000?market.step/1000+'s':market.step/60000+'m')+' candles'
}
// The shell owns the masthead (product name, Lite, Export and one primary
// action) and the heading of every view: its name, its dataset and its period.
const questions={signals:'What is left of these signals after trading costs?',lab:'How much cost and delay can this strategy absorb?',market:'What did holding this position do before?',
  journal:'Where do these trades lose money?',risk:'How far did equity fall below balance?',replay:'Practice entries on hidden prices'}
function header() {
  const { data:d, view }=ctx
  const m=d.market
  const source=d.broker?d.broker.currency:view==='risk'||view==='journal'?'Account':m?.symbol??'Account'
  if(!el('rail').querySelector('nav')) {
    el('rail').innerHTML=`<div class="rail-top"><b>Tools</b>${small('menu','Close menu','close')}</div>
    <nav aria-label="Tools">${navigation()}</nav>
    <div class="rail-view" role="group" aria-label="This view"></div>
    ${railMore()}`
    connectMore(el('rail'))
  }
  updateTools(ctx)
  el('rail').querySelector('button[data-action="clear"]').toggleAttribute('hidden',d.demo)
  document.body.dataset.view=view
  document.body.classList.toggle('lite',ctx.lite)
  const exporting=view!=='market'
  const invite=view==='market'?'Use my data':view==='signals'?'Test my signals':view==='journal'?'Import trades':view==='risk'?'Import equity':'Import'
  // On a phone the button shows only "Import", so its accessible name starts with that word at every width.
  const named=invite.startsWith('Import')?invite:'Import: '+invite
  el('rail').querySelector('.rail-view').innerHTML=`<h2>This view</h2>
    <button type="button" id="menu-lite" class="rail-link lite-switch" data-action="lite" aria-pressed="${ctx.lite}" aria-label="Lite view, flat charts only">${icon('chart',20)}<span class="tool-title">Lite view</span><i class="switch" aria-hidden="true"></i></button>
    ${exporting?`<button type="button" class="rail-link" data-action="export" ${current?'':'disabled'}>${icon('export',20)}<span class="tool-title">Export report</span></button>`:''}`
  const key=JSON.stringify([view,Boolean(current),ctx.lite])
  if (key!==el('topbar').dataset.key) {
    el('topbar').innerHTML=`<button type="button" id="lite" class="lite-switch" data-action="lite" aria-pressed="${ctx.lite}"
        title="Flat charts only" aria-label="Lite view, flat charts only"><span>Lite</span><i class="switch" aria-hidden="true"></i></button>
      ${exporting?`<button type="button" class="btn quiet" data-action="export" aria-label="Export report" title="Export report" ${current?'':'disabled'}>${icon('export')}<span>Export</span></button>`:''}
      <button type="button" class="btn primary" data-action="import" aria-label="${named}" title="${invite}">${icon('import')}<span>${invite}</span><b class="bar-short" aria-hidden="true">Import</b></button>`
    el('topbar').dataset.key=key
  }
  document.title='TradingRail · '+names[view]
  const kind=d.broker?'StocksTrader demo':d.demo?'Synthetic':'Local files'
  const chip=view==='market'?connections():`<button class="asset" type="button" data-action="source" aria-label="Select dataset. Current ${escape(source)}, ${kind}" title="Choose a dataset">
    <b>${escape(source)}</b>${badge(kind,d.demo||d.broker?'sample':'positive')}${icon('down',15)}</button>`
  const name=`<div class="tool-name"><h1>${names[view]}</h1><p>${questions[view]}</p></div>`
  if(view==='market'){
    el('heading').innerHTML=name+'<div class="dataset">'+chip+'</div>'
    el('sheet-line').textContent=''
    return
  }
  const rows=view==='journal'?d.trades:view==='risk'?d.equity:m?.bars
  const count={ journal:d.trades.length+(d.broker?' settled deals':' positions'),risk:d.equity.length+' snapshots',replay:'Practice session',
    signals:d.signals.length+' signals', lab:(current?.rows?.length??0)+' candidates' }[view]
  const last=view==='replay'&&ctx.practice?ctx.practice.cursor-1:rows?.length-1
  const start=rows?.length?date(rows[0].t):'',end=rows?.length?date(rows[last].t):''
  const period=start?(start.slice(-4)===end.slice(-4)&&start!==end?start.slice(0,-5):start)+(end===start?'':' – '+end):''
  const sub=[count,!['journal','risk'].includes(view)&&m?intervalText(m):'',period,'UTC'].filter(Boolean)
  el('heading').innerHTML=name+`<div class="dataset">${chip}<div class="sub">${sub.map(x=>'<span'+(x===period?' class="period"':'')+'>'+x+'</span>').join('')}</div></div>`
  // A phone heading keeps the period; the dataset's whole line stands at the foot of the page.
  el('sheet-line').textContent=sub.join(' · ')
}

const exitSelection={id:null}
function refreshChart(r=current) {
  const node=document.querySelector('.plot')
  if (!node || !r) return
  const openRow = id => {
    const i=r.rows.findIndex(r=>r.id===id)
    if(i>=0) openDialog(dialog,'detail',ctx,r,i)
  }
  if(!node.closest('.sp-stage'))return void plot(node,chartData(ctx,r))
  const drive=(axis,cost,done)=>{
    const input=inputById('ctrl-'+axis)
    if(input.value!==String(cost)){
      input.value=String(cost)
      input.dispatchEvent(new Event('input',{bubbles:true}))
    }
    if(!done||Number(input.value)===ctx.controls.costs[axis])return
    // Committing a cost redraws the view; the keyboard stays on the picture.
    const held=document.activeElement?.closest('.sp-picture')
    input.dispatchEvent(new Event('change',{bubbles:true}))
    if(held)document.querySelector('.sp-picture')?.focus({preventScroll:true})
  }
  signalStage(node,chartData(shown(),r),openRow,{mode:chartMode(shown(),r.summary),market:ctx.data.market,inputs:r.inputs,summary:r.summary,costs:r===current?ctx.controls.costs:r.costs,state:ctx.space,
    move:(cost,done)=>drive(ctx.data.market.step?'spread':'slip',cost,done),use:(axis,cost)=>drive(axis,cost,true)},exitSelection)
}
// The lab has its own 3D view of cost and delay, so its result panel stays flat.
const shown=()=>ctx.view==='lab'?{...ctx,lite:true}:ctx
function labPanel(r) {
  const modes=[['periods','Holdout','history'],['paths','Stress','bars']]
  const tabs=modes.map(([key,label,ico])=>`<button id="mode-${key}" type="button" data-action="study" data-key="${key}" aria-pressed="${ctx.labPane===key}">${icon(ico,16)}${label}</button>`).join('')
  const experiment=ctx.labPane==='periods'?splitPanel(r.rows,ctx.controls.fraction):pathSlot(r)
  return landscapeSlot()+strategyControls(ctx)+`<div class="lab-below"><div class="lab-tabs"><div class="lab-modes" role="group" aria-label="Research checks">${tabs}</div></div>`+experiment+resultPanel(shown(),r)+
    `<details class="lab-extra"><summary>${icon('table',17)}Sensitivity, regimes and random entries${icon('down',15)}</summary>${research(r)}</details>`+ledger(ctx,r)+'</div>'
}

function render(focus='') {
  const memo=describe(document.activeElement)
  let html
  current=null
  closeReview?.()
  closeReview=null
  closeMarket?.()
  closeMarket=null
  desk?.destroy()
  desk=null
  if(ctx.view==='market'){
    clearVault()
    header()
    closeMarket=mountMarket(el('content'),ctx.lite,download)
    markStage()
    keep(focus,memo)
    return
  }
  if (!available(ctx.data)[ctx.view]) {
    html=`<section class="panel intro">${icon(ctx.view,34)}<h2>${names[ctx.view]} needs data</h2><p>${requirements[ctx.view]}</p>${button('import','Import data','import','btn primary')} ${button('source','Try a sample','stack')}</section>`
  } else {
    try {
      current=analyze(ctx.view,ctx.data,ctx.controls,ctx.practice)
      if (ctx.view==='signals'||ctx.view==='lab') {
        html=ctx.view==='lab'?labPanel(current):resultPanel(ctx,current)+ledger(ctx,current)
      } else html=({journal:trader,risk,replay})[ctx.view](ctx,current)
    } catch(err) {
      if(ctx.experiment){
        restoreExperiment(ctx)
        toast(err.message)
        return render('stress-costs')
      }
      current=null
      stop()
      html=(ctx.view==='lab'?strategyControls(ctx):'')+`<section role="alert" class="panel intro"><p>${escape(err.message)}</p>${button('import','Change data','import')}</section>`
    }
  }
  header()
  el('content').innerHTML=html
  if(ctx.view==='journal')el('heading').insertAdjacentHTML('beforeend',connections(true))
  refreshChart()
  connectDivider()
  connectPaths(ctx,current)
  connectWeek(ctx,current,render)
  connectPattern(ctx,current,render)
  closeReview=connectReview(ctx,current,download)
  connectVault(ctx,current)
  if(ctx.view==='replay'&&current)desk=mountDesk(el('content'),ctx,current)
  bindSignalMap()
  mountLandscape(ctx,current,(costs,from)=>{
    if(!ctx.comparison) ctx.comparison={costs:{...ctx.controls.costs},n:current.summary.n,net:current.summary.net}
    ctx.controls.costs=costs
    ctx.page=0
    // Applying a scenario disables its own button, so focus moves on to the scenario probe.
    render(from==='lab-apply'?['lab-apply','lab-probe']:from)
    toast('Scenario in use. Results below now use it.')
  })
  if(ctx.view==='signals'&&current){const r=current;fillEvidence(r,ctx.data.market,()=>current===r)}
  markStage()
  keep(focus,memo)
}
// A view whose first block is a full-height stage starts under the floating top bar (body.staged).
function markStage() {
  const first=el('content').firstElementChild
  const stage=first&&(first.matches('[class*="-stage"]')||first.firstElementChild?.matches('[class*="-stage"]'))
  document.body.classList.toggle('staged',Boolean(stage))
}
// The practice desk updates in place, so its stage and focus survive a step.
function redraw(focus='') {
  if(ctx.view!=='replay'||!desk||!current)return render(focus)
  const memo=describe(document.activeElement)
  current=analyze('replay',ctx.data,ctx.controls,ctx.practice)
  desk.update(current)
  updateTools(ctx)
  keep(focus,memo)
}
function stop() {
  clearInterval(timer)
  ctx.playing=false
}
function clearFilters() {
  exitSelection.id=null
  restoreExperiment(ctx)
  ctx.subset=null
  ctx.scenarioIndex=null
  ctx.comparison=null
  Object.assign(ctx,{filter:'all',query:'',flagged:false,page:0,chart:null,space:{}})
}
function replace(data) {
  generation++
  dialog.close()
  stop()
  clearFilters()
  ctx.journalMode='review'
  ctx.review=null
  ctx.pattern=ctx.record=null
  ctx.snapshot=null
  ctx.riskMode='balance'
  ctx.episode=0
  ctx.segment=null
  ctx.offset=localOffset()
  ctx.data=data
  ctx.labPane='periods'
  ctx.rank=499
  ctx.limit=15
  ctx.controls={costs:{...defaults},rule:data.signals.length?'import':'breakout',length:12,reward:1.5,stopBps:30,riskPct:1,fraction:0.3}
  const first=startDesk(data,ctx.controls.costs)
  ctx.practice=first.practice
  ctx.practiceSample=first.sample
  ctx.advanced=false
  ctx.practiceStop=30
  ctx.practiceReward=1.5
  ctx.practiceSide=1
  ctx.speed=1
  ctx.candles=null
  if (ctx.view!=='market'&&!available(data)[ctx.view]) {
    ctx.view=views.find(k=>available(data)[k])
    history.replaceState(null,'','#'+ctx.view)
  }
  render()
  window.scrollTo(0,0)
}
// A rebuilt list keeps focus on the same pager button, or its neighbour when that button is now disabled.
function drawLedger() {
  if(ctx.view==='replay')return redraw()
  const box=document.querySelector('.ledger')
  if(!box) return render()
  const memo=describe(document.activeElement)
  box.outerHTML=ledger(ctx,current)
  bindSignalMap()
  keep('',memo)
}
function menu(show) {
  if(show)pausePractice()
  el('backdrop').hidden=!show
  el('rail').classList.toggle('open',show)
  el('shell').inert=show
  for(const b of document.querySelectorAll('.menu-button'))b.setAttribute('aria-expanded',String(show))
  if(show) el('rail').querySelector('button').focus()
  // From 960px the menu button is gone and the drawer is the rail again: focus its current view instead.
  else settle([document.querySelector('.menu-button'),el('rail').querySelector('nav a[aria-current]')],describe(document.activeElement))
}
async function textFile(file) {
  if (file.size>FILE_LIMIT) throw Error('Limit each file to 24 MiB.')
  return decode(await file.arrayBuffer())
}
// Dropping files only fills the normal review form. Submit remains explicit.
function isFileDrag(event) {
  return event.dataTransfer?.types.includes('Files')
}
window.addEventListener('dragover',event=>{
  if(!isFileDrag(event)||dialog.open||ctx.view!=='signals')return
  event.preventDefault()
  const over=event.target instanceof Element&&event.target.closest('.sp-stage')
  document.querySelector('.sp-stage')?.classList.toggle('receiving',!!over)
  if(event.dataTransfer)event.dataTransfer.dropEffect=over?'copy':'none'
})
window.addEventListener('dragleave',event=>{
  if(!event.relatedTarget)document.querySelector('.receiving')?.classList.remove('receiving')
})
window.addEventListener('drop',async event=>{
  if(!isFileDrag(event)||dialog.open||ctx.view!=='signals')return
  event.preventDefault()
  document.querySelector('.receiving')?.classList.remove('receiving')
  if(!(event.target instanceof Element)||!event.target.closest('.sp-stage'))return
  const files=Array.from(event.dataTransfer.files)
  openDialog(dialog,'import',ctx,current,0)
  const form=el('import-form')
  const ticket=++generation
  const active=()=>ticket===generation&&dialog.open&&form.isConnected
  form.inert=true
  try{
    const chosen=await arrangeFiles(files,textFile)
    if(!active())return
    for(const [key,file] of chosen){
      const transfer=new DataTransfer()
      transfer.items.add(file)
      inputById('file-'+key).files=transfer.files
    }
    syncImport(form)
  }catch(error){
    if(active())problem(error)
  }finally{
    form.inert=false
  }
})
async function load(event) {
  event.preventDefault()
  const form=event.target
  const key=++generation
  const submit=form.querySelector('[type="submit"]')
  submit.disabled=true
  try {
    if (form.id==='records-form') {
      const selected=Array.from(inputById('records-files').files)
      const out=el('verification')
      el('problem').textContent=''
      el('problem').className=''
      out.replaceChildren()
      if (selected.length>501 || selected.reduce((n,file)=>n+file.size,0)>FILE_LIMIT) throw Error('Limit the combined check to 24 MiB.')
      const files=[]
      for(const file of selected) {
        const text=await textFile(file)
        try {files.push(JSON.parse(text))} catch {throw Error('Choose valid JSON exports.')}
      }
      const result=await checkFiles(files,form.elements.pair.value.trim().toUpperCase(),form.elements.month.value)
      if (generation!==key || !dialog.open || !form.isConnected) return
      out.innerHTML=verificationResult(result)
      out.scrollIntoView({block:'nearest'})
      return
    }
    // Read every selection at submit time. Later choices belong to a new import.
    const readInput=input=>input.type==='file'?input.files[0]:input.value
    const submitted=new Map()
    for(const input of form.querySelectorAll('input,select'))submitted.set(input,readInput(input))
    const options={offset:+form.elements.offset.value,interval:+form.elements.interval.value*1000,symbol:form.elements.symbol.value}
    const route=form.querySelector('#use-case').value
    const files={},names={}
    for(const kind of Object.keys(fields)) {
      const input=inputById('file-'+kind)
      if(input.closest('[data-slot]').hasAttribute('hidden')) continue
      const file=submitted.get(input)
      if(file)files[kind]=await textFile(file)
      if(file)names[kind]=file.name
    }
    if(key!==generation||!dialog.open||!form.isConnected)return
    for(const [input,original] of submitted){
      if(readInput(input)!==original)throw Error('Selection changed during import. Review the files and submit again.')
    }
    // A backtester's trade list (TradingView, freqtrade) becomes the closed-positions CSV first,
    // so the remembered copy reopens without converting again.
    let listNote='',fills=null
    if(files.trades){
      const list=tradeList(files.trades,options.symbol,names.trades)
      if(list){files.trades=list.csv;fills=list.fills??null;listNote=' Read as a '+TRADE_LIST_LABELS[list.kind]+'.'+(list.note?' '+list.note:'')}
    }
    if(route==='signals' && !files.signals) throw Error('Add signals and matching prices, or select Test a strategy to use prices alone.')
    if(route==='journal' && !files.trades) throw Error('Add your closed positions. Candles beside them are optional.')
    // Candles beside trades often name no market. Take TradingView's chart export name, or the one
    // market every trade is in, so the random-trades check can run without typing it.
    let priceNote=''
    // A price file's usual name (TradingView, MetaTrader 5, Binance) names its market.
    // Not beside signals: a broker suffix in the name (EURUSD.r) would stop the signals matching.
    if(files.prices&&!files.signals&&!options.symbol)options.symbol=chartSymbol(names.prices)??''
    if(files.prices&&files.trades&&!options.symbol){
      let alone
      try{alone=loadFiles({trades:files.trades},options)}
      catch(err){throw listNote&&/^trades · /.test(err.message)?Error(convertedRow(err.message,files.trades)):err}
      const markets=new Set(alone.trades.map(t=>t.symbol))
      if(markets.size===1){options.symbol=[...markets][0];priceNote=' Candles read as '+options.symbol+'.'}
    }
    let next
    try{next=loadFiles(files,options)}
    catch(err){
      if(listNote&&/^trades · /.test(err.message))throw Error(convertedRow(err.message,files.trades))
      // On Review trades the candles are optional: a candle file that cannot be read must not
      // stop the trades. Load them alone and say why the candles were left out.
      if(route!=='journal'||!files.prices||!/^prices · /.test(err.message))throw err
      delete files.prices
      next=loadFiles(files,options)
      priceNote=' Candles not used: '+err.message.replace(/^prices · /,'')
    }
    if(route==='lab' && !next.market?.step) throw Error('Choose candles to test a strategy. Use Practice for ticks.')
    // Entry and exit prices from a backtester's list, for the clock check and the cost inside it.
    // Not remembered: a reopened list shows the other checks without these two.
    if(fills)next.fills=fills
    ctx.view=viewFor(route,next)
    history.replaceState(null,'','#'+ctx.view)
    const keepIt=form.elements.remember?.checked
    replace(next)
    let kept=''
    if(keepIt){
      try {kept=await remember(snapshot(files,options,route))?' Remembered on this device.':' This browser could not remember them.'}
      catch(err){kept=' '+err.message}
    } else await forget()
    toast('Local files loaded.'+listNote+priceNote+(next.skipped?' '+next.skipped+' messages skipped.':'')+kept)
  } catch(error) {
    if(form.id!=='records-form'||(generation===key&&form.isConnected&&dialog.open))throw error
  } finally { submit.disabled=false }
}
function download(name,content,type) {
  const url=URL.createObjectURL(new Blob([content],{type}))
  const link=document.createElement('a')
  link.href=url
  link.download=name
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
const activeReport=()=>report(ctx.view,ctx.data,ctx.controls,ctx.practice)

function pausePractice(){
  if(!ctx.playing)return
  stop()
  redraw('desk-play')
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)pausePractice()})
window.addEventListener('pagehide',pausePractice)

function practice(order) {
  const focused=document.activeElement
  const previous=ctx.practice.history.length
  ctx.practice=advance(ctx.practice,ctx.data.market,order,{...ctx.controls.costs,stopBps:ctx.practiceStop,reward:ctx.practiceReward})
  if(ctx.practice.history.length>previous) { ctx.page=0;stop() }
  const done=ctx.practice.cursor===ctx.data.market.bars.length
  if(done)stop()
  if(order!=='next')ctx.practiceSide=1
  redraw(done?'desk-restart':order==='next'?'':'desk-step')
  // A control that left the desk with this step hands its focus to Step.
  if(focused instanceof HTMLElement&&!focused.isConnected)el('desk-step')?.focus({preventScroll:true})
}
function play() {
  if(ctx.playing)return pausePractice()
  ctx.playing=true
  redraw('desk-play')
  timer=setInterval(()=>{
    if(document.hidden||dialog.open||!el('backdrop').hidden)return pausePractice()
    try {practice('next')} catch(e) {stop();problem(e)}
  },1000/ctx.speed)
}

// Step buttons commit one step at a time through the same events as a drag.
function nudge(id,direction,trigger) {
  const input=inputById(id)
  const before=input.value
  if(direction>0) input.stepUp()
  else input.stepDown()
  if(input.value===before)return
  mirror(input,true)
  input.dispatchEvent(new Event('input',{bubbles:true}))
  input.dispatchEvent(new Event('change',{bubbles:true}))
  el(trigger)?.focus({preventScroll:true})
}

let pressed=false
document.addEventListener('pointerdown',()=>pressed=true,true)
for(const type of ['pointerup','pointercancel'])document.addEventListener(type,()=>pressed=false,true)
// Tab applies the number first, so focus moves on from the redrawn field.
document.addEventListener('keydown',event=>{
  const field=event.target
  if(event.key==='Tab'&&field instanceof HTMLInputElement&&field.dataset.range&&field.value!==field.defaultValue)typeNumber(field,true)
},true)

// A typed number drives its range input. The range enforces limits and step.
function typeNumber(field,commit) {
  const range=inputById(field.dataset.range)
  const value=Number(field.value)
  if(field.value===''||!Number.isFinite(value)) {
    if(commit)field.value=range.value
    return
  }
  const old=range.value
  range.value=field.value
  if(range.value!==old)range.dispatchEvent(new Event('input',{bubbles:true}))
  if(!commit)return
  if(value<Number(range.min)||value>Number(range.max))toast(range.getAttribute('aria-label')+': enter '+range.min+' to '+range.max+'.')
  field.value=range.value
  const id=field.id,stay=document.activeElement===field
  const apply=()=>{
    if(!range.isConnected)return
    range.dispatchEvent(new Event('change',{bubbles:true}))
    if(stay)el(id)?.focus({preventScroll:true})
  }
  // Applying redraws the page, which would swallow a click already under way.
  // Wait for that click and apply just before its own action runs.
  if(!pressed)return apply()
  document.addEventListener('click',apply,{once:true,capture:true})
  document.addEventListener('pointerup',()=>setTimeout(()=>{document.removeEventListener('click',apply,true);apply()}),{once:true})
}

async function action(btn) {
  const {action:a,key,index}=btn.dataset
  if(a==='menu') return menu(el('backdrop').hidden)
  if(a==='random-entries'){
    // Replaced in place, so the open section stays open.
    const r=current,line=btn.closest('.random-line'),label=btn.textContent,problemLine=line?.querySelector('.random-problem')
    btn.disabled=true;btn.textContent='Comparing…'
    if(problemLine)problemLine.textContent=''
    await new Promise(done=>setTimeout(done,20))
    try{compareRandom(r,ctx.data.market)}catch(problem){
      btn.disabled=false;btn.textContent=label;btn.focus({preventScroll:true})
      if(problemLine)problemLine.textContent='Could not compare: '+problem.message
      return
    }
    if(line?.isConnected&&r===current){
      // The button is gone, so the answer takes its place and is read out.
      const home=line.parentElement
      line.outerHTML=randomLine(r)
      home.querySelector('.random-line').focus({preventScroll:true})
    }
    return
  }
  if(!el('backdrop').hidden) menu(false)
  if(a==='lite'){
    stop()
    ctx.lite=!ctx.lite
    const url=new URL(location.href)
    if(ctx.lite)url.searchParams.set('lite','1')
    else url.searchParams.delete('lite')
    // Local file origins may forbid changing a query string.
    try{history.replaceState(null,'',url)}catch{}
    render('lite')
    return
  }
  if(a==='connect-demo')return connectDemo(dialog,data=>{
    ctx.view='journal'
    history.replaceState(null,'','#journal')
    replace(data)
    el('page').focus({preventScroll:true})
  })
  if(a==='spread-review')return openSpread(dialog,download)
  if(a==='review-file')return openDialog(dialog,'import',{...ctx,view:'journal'},current,0)
  if(a==='review-signals')return openDialog(dialog,'import',{...ctx,view:'signals'},current,0)
  if(a==='dismiss') {dialog.close();return}
  if(a==='play') return play()
  if(ctx.playing) {stop();redraw()}
  if(a==='confirm-clear') forget()
  if(a==='sample'||a==='confirm-clear') return replace(example(key||'XAUUSD'))
  if(a==='remove-file') {
    const input=inputById('file-'+key)
    input.value=''
    syncImport(input.form)
    input.focus()
    return
  }
  if(a==='template') return download('synthetic-'+key+'.csv',template(key),'text/csv')
  // The same review step as 'tradingrail telegram': a CSV a person checks before any test. The
  // test itself still reads only that CSV or the strict one-line template.
  if(a==='telegram-csv'){
    const form=el('import-form'),file=inputById('file-signals').files[0],out=el('problem')
    out.className=''
    try{
      if(!file)throw Error('Choose the Telegram export (result.json) as Signal history first.')
      const text=await textFile(file)
      if(!dialog.open||!form.isConnected)return
      if(!text.replace(/^\uFEFF/,'').trimStart().startsWith('{'))throw Error('This is not a Telegram export. Choose result.json from Telegram Desktop here, or choose your signal CSV as Signal history and load it.')
      const {rows,considered,skipped}=extractTelegram(text,{symbol:form.elements.symbol.value.trim()?symbolOf(form.elements.symbol.value):''})
      const why=Object.entries(skipped).filter(([,n])=>n).map(([k,n])=>n+' '+SKIP_REASONS[k]).join(', ')
      if(!rows.length)throw Error('No signals with an entry, a stop and a target in '+considered+' messages that mention BUY or SELL.'+(why?' Skipped: '+why+'.':'')+(skipped.noSymbol?' For a one-market channel, enter its symbol under Clock and price settings.':''))
      download(file.name.replace(/\.json$/i,'')+'-signals.csv',extractedCsv(rows),'text/csv')
      out.textContent='Saved '+rows.length+' of '+considered+' messages as a signal CSV.'+(why?' Skipped: '+why+'.':'')+' Check it, then choose it as Signal history.'
    }catch(err){problem(err)}
    return
  }
  if(a==='png') {
    const canvas=el('evidence-image')
    if(!(canvas instanceof HTMLCanvasElement))return
    const file='tradingrail-'+ctx.view+'.png'
    const mark=generation
    const label=canvas.getAttribute('aria-label')
    btn.disabled=true
    try{
      const image=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
      if(mark!==generation||!dialog.open||!canvas.isConnected||canvas.getAttribute('aria-label')!==label)return
      if(!image)throw Error('Could not encode this image. Save the JSON report instead.')
      download(file,image,'image/png')
    }finally{btn.disabled=false}
    return
  }
  if(a==='copy-png') {
    const canvas=el('evidence-image')
    if(!(canvas instanceof HTMLCanvasElement))return
    btn.disabled=true
    try{
      if(!navigator.clipboard?.write || typeof ClipboardItem==='undefined') throw Error('Image copy is unavailable in this browser. Use Save PNG instead.')
      const image=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
      if(!image)throw Error('Could not encode this image. Use Save PNG instead.')
      await navigator.clipboard.write([new ClipboardItem({'image/png':image})])
      toast('PNG copied to clipboard.')
    }finally{btn.disabled=false}
    return
  }
  if(a==='copy-summary') {
    if(!current)return
    const counts=dialog.querySelector('button[data-card-mode="counts"]')?.getAttribute('aria-pressed')==='true'
    const text=shareSummary(cardInfo(ctx.view,ctx.data.demo,current,counts,!!ctx.data.broker,ctx.offset??0))
    if(!navigator.clipboard?.writeText) throw Error('Clipboard access is unavailable here. Use Save PNG or Save JSON instead.')
    await navigator.clipboard.writeText(text)
    toast('Summary copied to clipboard.')
    return
  }
  if(a==='save') return download('tradingrail-'+ctx.view+'.json',JSON.stringify(await activeReport(),null,2),'application/json')
  if(a==='rows') return download('tradingrail-results.csv',rowCSV(current.rows),'text/csv')
  if(a==='print') {dialog.close();window.print();return}
  if(a==='nudge') return nudge(btn.dataset.for,Number(btn.dataset.dir),btn.id)
  if(a==='risk-mode'){
    ctx.riskMode=btn.dataset.riskMode
    render(btn.id)
    return
  }
  if(a==='journal-mode'){
    ctx.journalMode=btn.dataset.journalMode
    ctx.subset=null;ctx.page=0;ctx.flagged=false
    render('journal-'+ctx.journalMode)
    return
  }
  if(a==='inspect-position'){
    ctx.journalMode='pattern'
    ctx.pattern='all'
    ctx.record=Number(index)
    render('pattern')
    el('pattern-panel').scrollIntoView({block:'center'})
    return
  }
  if(a==='all-positions') {
    ctx.subset=null;ctx.page=0;ctx.flagged=false
    render()
    document.querySelector('.journal-table')?.scrollIntoView({block:'start'})
    return
  }
  if(a==='stress-costs'&&ctx.view==='signals'&&current){
    cancelAnimationFrame(pendingCost)
    ctx.advanced=Boolean(document.querySelector('.model-more[open]'))
    toggleExperiment(ctx,current)
    ctx.page=0
    render('stress-costs')
    return
  }
  if(a==='undo-costs'||a==='restore-model') return restoreCost()
  if(a==='reset-costs') {ctx.experiment=null;ctx.comparison=null;ctx.controls.costs={...defaults};ctx.page=0;return render()}
  if(a==='study') {
    ctx.labPane=key
    render('mode-'+key)
    return
  }
  if(a==='chart') {
    ctx.chart=key
    render()
    const active=document.querySelector('.sp-head .segmented button[aria-pressed="true"]')
    if(active instanceof HTMLElement) active.focus({preventScroll:true})
    return
  }
  if(a==='outcomes') {
    ctx.page=0;ctx.filter=key;ctx.query='';drawLedger()
    const active=document.querySelector('.map-filters [aria-pressed=true]')
    if(active instanceof HTMLElement) active.focus({preventScroll:true})
    return
  }
  if(a==='inspect-tile') {
    const selected=document.querySelector('.trade-tile[aria-current]')
    if(selected) openDialog(dialog,'detail',ctx,current,Number(selected.getAttribute('data-row')))
    return
  }
  if(a==='latest-exit'&&current?.summary?.n) {
    const id=current.summary.series.at(-1).id
    const i=current.rows.findIndex(row=>row.id===id)
    if(i>=0)openDialog(dialog,'detail',ctx,current,i)
    return
  }
  if(a==='unscored') {
    ctx.filter='unscored';ctx.query='';ctx.page=0;drawLedger()
    document.querySelector('.ledger').scrollIntoView({block:'start'})
    settle(['filter',document.querySelector('.ledger [data-row],.ledger button')],null)
    return
  }
  if(a==='prev'||a==='next') {
    ctx.page=Math.max(0,ctx.page+(a==='next'?1:-1))
    drawLedger()
    return
  }
  if(a==='buy'||a==='sell'||a==='close-trade'||a==='step') return practice(a==='close-trade'?'close':a==='step'?'next':a)
  if(a==='restart-confirm') {
    const start=el('start-at')
    if (!(start instanceof HTMLSelectElement)) throw Error('Select a starting point.')
    const i=Math.max(1,Math.floor(ctx.data.market.bars.length*Number(start.value)/100))
    ctx.practice=begin(ctx.data.market,i)
    ctx.practiceSample=null
    ctx.page=0;dialog.close();return redraw('desk-step')
  }
  openDialog(dialog,a==='restart'?'reset-session':a,ctx,current,Number(index))
}

document.addEventListener('click',event=>{
  if (!(event.target instanceof Element)) return
  const target=event.target
  const btn=target.closest('[data-action]')
  if(btn) {action(btn).catch(problem);return}
  const row=target.closest('[data-row]')
  if(row) openDialog(dialog,'detail',ctx,current,Number(row.getAttribute('data-row')))
  const tool=target.closest('nav a[data-tool]')
  if(tool){
    if(!el('backdrop').hidden)menu(false)
    if(tool.getAttribute('aria-current')==='page'){
      event.preventDefault()
      window.scrollTo(0,0)
      el('page').focus({preventScroll:true})
    }
  }
})
document.addEventListener('keydown',toolKeys)
guardDialog(dialog)
dialog.addEventListener('submit',event=>load(event).catch(problem))
dialog.addEventListener('close',()=>{
  if(dialog.open) return
  generation++
  dialog.replaceChildren()
})
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!el('backdrop').hidden)menu(false)})
window.addEventListener('hashchange',()=>{
  if(location.hash&&location.hash!=='#market'&&!views.includes(location.hash.slice(1))) return
  dialog.close()
  stop()
  clearFilters()
  ctx.view=hashView()
  render('page')
  window.scrollTo(0,0)
})
let pendingCost=0
function compareCost(input) {
  const key=input.dataset.field
  if(!current?.rows || !['signals','lab'].includes(ctx.view) || !(key in defaults)) return
  editExperiment(ctx)
  if (!ctx.comparison) ctx.comparison={costs:{...ctx.controls.costs},n:current.summary.n,net:current.summary.net}
  cancelAnimationFrame(pendingCost)
  // A drag replays new costs; the random-entry check waits for the commit.
  cancelEvidence()
  pendingCost=requestAnimationFrame(()=>{
    if(!input.isConnected)return
    const costs={...ctx.controls.costs,[key]:+input.value}
    try {
      // Only replay one price path during a drag. Stress simulations and the
      // full tables are recomputed on commit and never feed this measurement.
      const rows=verifySignals(current.inputs,ctx.data.market,costs)
      const trial={...current,rows,costs,summary:summary(rows)}
      const template=document.createElement('template')
      template.innerHTML=resultPanel({...shown(),controls:{...ctx.controls,costs}},trial)
      for (const q of ['.sp-result','.sp-even-line','.even-curve','.sp-compare','.cost-lab','.evidence','.sp-honest','.metrics']) {
        const original=document.querySelector(q), fresh=template.content.querySelector(q)
        if (original&&fresh) original.replaceWith(fresh)
      }
      refreshChart(trial)
    } catch (err) {problem(err)}
  })
}

function restoreCost() {
  cancelAnimationFrame(pendingCost)
  if(ctx.comparison) ctx.controls.costs=ctx.comparison.costs
  ctx.comparison=null
  ctx.page=0
  render()
}

document.addEventListener('input',event=>{
  const input=event.target
  if (!(input instanceof HTMLInputElement)) return
  if(input.dataset.range) return typeNumber(input,false)
  if(input.form?.id==='records-form') {
    generation++
    el('verification').replaceChildren()
    el('problem').textContent=''
  }
  if(input.id==='query') {
    ctx.query=input.value;ctx.page=0
    const pos=input.selectionStart
    drawLedger()
    inputById('query').focus({preventScroll:true})
    inputById('query').setSelectionRange(pos,pos)
  }
  if(input.type==='range' && input.dataset.field) {
    mirror(input)
    if(input.dataset.field==='fraction' && el('periods')){
      el('periods').querySelector('.era-result').innerHTML=splitContent(current.rows,Number(input.value)/100)
    }
    if(input.id==='ctrl-spread'){
      const rate=input.parentElement.querySelector('.rate-hint')
      if(rate)rate.textContent=(+input.value/100).toFixed(3)+'%'
    }
    compareCost(input)
  }
})
async function change(input) {
  if(input.dataset.range) return typeNumber(input,true)
  if(input.id==='use-case'||input.id.startsWith('file-')) {
    if(input.id.startsWith('file-') && input.closest('[data-slot]').hidden) {
      input.form.querySelector('#use-case').value='all'
    }
    syncImport(input.form)
  }
  const key=input.dataset.field
  if(key) {
    if(key in defaults)editExperiment(ctx)
    cancelAnimationFrame(pendingCost)
    ctx.scenarioIndex=null
    if (!(key in defaults)) ctx.comparison=null
    ctx.advanced=Boolean(document.querySelector('.model-more[open]'))
    if (key in defaults) ctx.controls.costs[key]=+input.value
    else if(key.startsWith('practice')) {ctx[key]=+input.value;return redraw(input.id)}
    else ctx.controls[key]=key==='fraction'?+input.value/100:+input.value
    ctx.page=0;render(input.id)
  }
  if(input.id==='risk-size')render('risk-size')
  if(input.id==='filter') {ctx.page=0;ctx.filter=input.value;drawLedger();el('filter').focus({preventScroll:true})}
  if(input.id==='flagged') {ctx.page=0;ctx.flagged=input.checked;render('flagged')}
  if(input.id==='desk-window') {
    stop()
    ctx.candles=+input.value
    redraw('desk-window')
  }
  if(input.id==='speed') {ctx.speed=+input.value;if(ctx.playing){stop();play()}}
  if(input.id==='rule') {ctx.controls.rule=input.value;clearFilters();render('rule')}
  if(input.id==='check-report'&&input.files[0]) {
    const key=generation
    const state=await checkReport(await textFile(input.files[0]),await activeReport())
    if(key!==generation||!dialog.open) return
    el('problem').textContent=state.reason
    el('problem').className=state.ok?'success':'problem'
    el('problem').scrollIntoView({block:'nearest'})
  }
}
document.addEventListener('change',event=>change(event.target).catch(problem))
window.addEventListener('resize',()=>{
  if(window.innerWidth>=960&&!el('backdrop').hidden)menu(false)
})
window.addEventListener('beforeprint',()=>refreshChart())
window.addEventListener('afterprint',()=>refreshChart())
replace(ctx.data)
// Reopen the files remembered on this device. A broken record is forgotten and the example stays.
const bootGeneration=generation
recall().then(async record=>{
  if(!record){
    // A first visit to the bare address asks what the visitor came to check.
    // Links to a view, and anyone who has seen it once, go straight in.
    if(location.hash||generation!==bootGeneration||dialog.open||await welcomed())return
    if(generation!==bootGeneration||dialog.open||location.hash)return
    markWelcomed()
    return openDialog(dialog,'welcome',ctx,current,0)
  }
  if(generation!==bootGeneration)return
  let saved
  try {saved=restore(record)} catch {forget();return}
  if(!saved||generation!==bootGeneration)return
  const asked=location.hash.slice(1)
  ctx.view=asked==='market'||(views.includes(asked)&&available(saved.data)[asked])?asked:saved.view
  history.replaceState(null,'','#'+ctx.view)
  replace(saved.data)
  toast('Reopened your files'+(saved.savedAt?' from '+date(saved.savedAt):'')+'. Clear data forgets them.')
})
