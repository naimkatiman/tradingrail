import { loadFiles } from '../lib/workspace.js'
import { decode, FILE_LIMIT } from '../lib/files.js'
import { spreadStats } from '../lib/spreads.js'
import { buildSpreadReceipt, ACCOUNT_TYPES } from '../lib/spread-index.js'
import { escape, small } from './ui.js'

const fmt=value=>value!==0 && (value<1e-7 || value>1e9)
  ?value.toExponential(4)
  :value.toLocaleString('en-US',{maximumSignificantDigits:7})
const ticks=n=>n.toLocaleString('en-US')+(n===1?' tick':' ticks')
const hourText=h=>String(h).padStart(2,'0')+':00'

function showReview(panel,market,units,save) {
  const {count,median,p95,typicalCost,tailCost,byHour}=spreadStats(market,units)
  const first=market.bars[0].t,last=market.bars.at(-1).t
  const day=t=>new Date(t).toISOString().slice(0,10)
  const peak=byHour.reduce((a,b)=>b.median>a.median?b:a)
  const scale=Math.max(...byHour.map(h=>h.p95))||1
  const columns=byHour.map(h=>
    `<button type="button" aria-label="${hourText(h.hour)} UTC, ${ticks(h.count)}, median ${fmt(h.median)}, P95 ${fmt(h.p95)}">
      <span class="tick-columns" aria-hidden="true">
        <i style="height:${100*h.p95/scale}%"></i>
        <i style="height:${100*h.median/scale}%"></i>
      </span>${hourText(h.hour).slice(0,2)}
    </button>`).join('')
  const tiers=ACCOUNT_TYPES.map(t=>`<option value="${t}">${t}</option>`).join('')
  const contribute=save?`<details class="tick-contribute">
    <summary>Export anonymized Open Spread Index receipt</summary>
    <p>Generates a signed <code>tradingrail-spread/0.1</code> JSON summary locally (hourly median &amp; P95 bps only). Raw ticks, timestamps, units, and account IDs are stripped.</p>
    <div class="tick-contribute-grid">
      <label>Broker name<input id="receipt-broker" type="text" maxlength="48" placeholder="Broker name" autocomplete="off"></label>
      <label>Account tier<select id="receipt-tier">${tiers}</select></label>
    </div>
    <div class="tick-contribute-actions">
      <button type="button" class="btn" id="receipt-export">Download receipt JSON</button>
      <small id="receipt-status" role="status" aria-live="polite"></small>
    </div>
  </details>`:''
  panel.innerHTML=`<div class="tick-summary">
    <div>${escape(market.symbol)} · ${count.toLocaleString('en-US')} ticks</div>
    <small>${day(first)}${day(first)===day(last)?'':' to '+day(last)} UTC</small>
    <div class="tick-costs">
      <div>Median cost<b>${fmt(typicalCost)}</b></div>
      <div>P95 cost<b>${fmt(tailCost)}</b></div>
    </div>
    <small>Quote currency · ${fmt(units)} base units</small>
  </div>
  <p>Median spread <b>${fmt(median)}</b> · P95 <b>${fmt(p95)}</b> in price units</p>
  <div class="tick-legend"><b>Spread by UTC hour, 0 to ${fmt(scale)}</b><span>Median</span><span>P95</span></div>
  <div class="tick-hours" role="group" aria-label="Hours with paired quotes">${columns}</div>
  <div class="tick-reading" role="status"></div>
  <p class="tick-caption">Only hours with data appear. Each tick counts equally. P95 means at least 95% of quotes had this spread or less. Cost is spread × units, before commission or slippage.</p>${contribute}`
  const buttons=Array.from(panel.querySelectorAll('.tick-hours button'))
  const strip=panel.querySelector('.tick-hours')
  function select(i) {
    const h=byHour[i]
    buttons.forEach((button,j)=>button.setAttribute('aria-pressed',String(i===j)))
    strip.scrollLeft=buttons[i].offsetLeft-(strip.clientWidth-buttons[i].offsetWidth)/2
    panel.querySelector('.tick-reading').innerHTML=`
      <b>${hourText(h.hour)} UTC · ${ticks(h.count)}</b>
      ${h.median===peak.median?'<strong>Highest median</strong>':''}
      <span>Median ${fmt(h.median)} · P95 ${fmt(h.p95)}</span>
      <span>Estimated median cost <b>${fmt(h.median*units)}</b> in quote currency</span>`
  }
  buttons.forEach((button,i)=>{
    button.onclick=()=>select(i)
    button.onkeydown=e=>{
      if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return
      e.preventDefault()
      const j=Math.min(buttons.length-1,Math.max(0,i+(e.key==='ArrowLeft'?-1:1)))
      buttons[j].focus({preventScroll:true})
      select(j)
    }
  })
  const exportBtn=panel.querySelector('#receipt-export')
  if(exportBtn && save){
    exportBtn.onclick=async()=>{
      const brokerInput=panel.querySelector('#receipt-broker')
      const tierSelect=panel.querySelector('#receipt-tier')
      const status=panel.querySelector('#receipt-status')
      exportBtn.disabled=true
      status.textContent=''
      try{
        const receipt=await buildSpreadReceipt(market,{broker:brokerInput.value,accountType:tierSelect.value})
        const slug=(receipt.broker+'-'+receipt.accountType+'-'+receipt.symbol+'-'+receipt.toDate).toLowerCase().replace(/[^a-z0-9]+/g,'-')
        save('tradingrail-spread-'+slug+'.json',JSON.stringify(receipt,null,2),'application/json')
        status.textContent='Saved · sha256 '+receipt.sha256.slice(0,12)+'… · Submit via PR to data/spread-index/'
      }catch(err){
        status.textContent=err.message
      }finally{
        exportBtn.disabled=false
      }
    }
  }
  select(byHour.indexOf(peak))
}

export function openSpread(dialog,save) {
  dialog.innerHTML=`<header><h2 id="dialog-title">Broker spread check</h2>${small('dismiss','Close window','close')}</header>
    <div class="dialog-body tick-review">
      <section class="tick-fields">
        <b>MT5 · Market Watch → Symbols → Ticks</b>
        <p>Choose one symbol and date range. Select Request, then Export. Use paired Bid and Ask quotes with unique timestamps.</p>
        <label>Tick file · up to ${FILE_LIMIT/1048576} MiB
          <input type="file" accept=".csv,.tsv,.txt" required>
        </label>
        <label>Symbol if missing<input type="text" maxlength="24" placeholder="EURUSD" autocomplete="off"></label>
        <label>Broker UTC offset in minutes
          <input type="number" min="-840" max="840" step="1" placeholder="UTC+2 = 120" required>
          <small>Enter 0 for UTC. Split the export if the offset changed.</small>
        </label>
        <label>Base units<input type="number" min="1" max="100000000" step="any" placeholder="Enter units" required>
          <small>For lots, multiply by your broker’s contract size.</small>
        </label>
        <div role="alert"></div>
        <button type="button" class="btn primary">Measure spreads</button>
        <small>Local only. Closing clears this review. Your workspace stays unchanged.</small>
      </section>
      <section class="tick-results" hidden></section>
      <button class="btn tick-back" type="button" hidden>Change inputs</button>
    </div>`
  const body=dialog.querySelector('.tick-review')
  const fields=body.querySelector('.tick-fields'), panel=body.querySelector('.tick-results')
  const [file,symbol,offset,size]=fields.querySelectorAll('input')
  const submit=fields.querySelector('button'), back=body.querySelector('.tick-back')
  const alert=fields.querySelector('[role=alert]')
  let revision=0
  function reset() {
    revision++
    alert.textContent=''
    submit.disabled=false
    submit.textContent='Measure spreads'
    fields.hidden=false
    panel.hidden=back.hidden=true
    panel.replaceChildren()
  }
  fields.oninput=fields.onchange=reset
  back.onclick=()=>{
    reset()
    dialog.scrollTop=0
    file.focus()
  }
  submit.onclick=async()=>{
    if(![file,offset,size].every(input=>input.reportValidity()))return
    const snapshot=++revision, source=file.files[0]
    const current=()=>snapshot===revision&&body.isConnected&&dialog.open
    const options={symbol:symbol.value.trim(),offset:offset.valueAsNumber}
    const units=size.valueAsNumber
    submit.disabled=true
    submit.textContent='Reading ticks…'
    alert.textContent=''
    try {
      if(source.size>FILE_LIMIT)throw Error('Choose a file up to 24 MiB.')
      const bytes=await source.arrayBuffer()
      if(!current())return
      const {market}=loadFiles({prices:decode(bytes)},options)
      if(options.symbol&&market.symbol!==options.symbol.toUpperCase())throw Error('Entered symbol differs from the tick file.')
      fields.hidden=true
      panel.hidden=back.hidden=false
      showReview(panel,market,units,save)
      dialog.scrollTop=0
      panel.querySelector('[aria-pressed=true]').focus({preventScroll:true})
    } catch(err) {
      if(current()){
        reset()
        alert.textContent=err.message
        submit.focus()
      }
    }
  }
  dialog.addEventListener('close',()=>{
    revision++
    file.value=''
    panel.replaceChildren()
    body.remove()
  },{once:true})
  if(!dialog.open)dialog.showModal()
  dialog.scrollTop=0
  dialog.querySelector('.small').focus()
}
