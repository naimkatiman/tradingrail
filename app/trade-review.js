import { icon, escape, price, amount, stamp, exact, statsTable, tr, card } from './ui.js'
import { tradeReview, contribution, reviewCSV, zone } from '../lib/trade-review.js'
import { bucketChart, tradeRows } from './review-chart.js'

// The places money leaks, one word each: when a trade opened, a trade bigger
// than usual, what the broker charged, and trading on after a bad start to the day.
const lenses=[['timing','Time','clock'],['size','Oversize','stack'],['costs','Charges','file'],['stop','Day stop','pause']]
// Lenses that model a change: a positive value is money the change would have kept.
const modeled=lens=>lens==='size'||lens==='stop'
// One sign and one rounding for every amount on this screen: the model, the
// headline, the reading under the finger and the table below.
export const money=n=>!Number.isFinite(n)?'–':(n>=.005?'+':'')+amount(Math.abs(n)<.005?0:n)
export const shade=n=>!Number.isFinite(n)?'':n<=-.005?'negative':n>=.005?'positive':''
// The rest of the page colours by the same rounding: a value that prints 0.00 is neither.
export const trend=n=>({negative:'down',positive:'up'})[shade(n)]||''
// One wording wherever an imported file's amounts would name a currency. The
// bundled example is not a file, so it says what it is.
export const unnamed='Currency not read from file'
export const noCurrency=demo=>demo?'Example amounts, no currency':unnamed
export const inCurrency=(broker,demo=false)=>broker?'All amounts in '+broker.currency+'.':noCurrency(demo)+'.'
const tone=n=>({negative:'loss',positive:'gain'})[shade(n)]||'flat'
const count=(n,one='trade',many='trades')=>n.toLocaleString('en-US')+' '+(n===1?one:many)
const cut=6,SMALL=30
// The two rows of trades in each lens: what the positive and the negative amounts are.
const rows={timing:['Won','Lost'],size:['Saved','Given up'],costs:['Credited','Charged'],stop:['Saved','Given up']}
const splits={timing:['Wins','Losses'],size:['Smaller losses','Gains given up'],costs:['Credits','Debits'],stop:['Losses skipped','Gains skipped']}
const pad=h=>String(h).padStart(2,'0')
// A bucket's name in words, one spelling everywhere: "04:00–08:00 UTC" or "12:00–16:00 UTC+08:00".
const named=g=>g.label.replace(' – ','–')
// The window without its zone.
const bare=g=>named(g).replace(/ UTC.*$/,'')
// A bucket's short name under its bar.
const short=(lens,g)=>lens==='timing'?g.short+'–'+pad(Number(g.short)+4):g.short
// A bucket's name in the reading line: the window without its zone, the cap, the charge.
const plain=(lens,g)=>lens==='timing'?bare(g):lens==='size'?g.short+' cap':lens==='stop'?(g.key[0]==='l'?g.key.slice(1)+'-loss stop':g.short+' stop'):g.label

// The lens a trader opens on: the bucket that answers "where do I lose".
// Entry time and charges open on their most negative bucket; size cap on the
// cap that would have saved the most, or, when no cap saves anything, on the
// usual 1.5x model. The answer is a bucket the library already computed.
export function finding(lens,groups,initial){
  let at=-1
  groups.forEach((g,i)=>{
    if(g.value===null)return
    if(modeled(lens)?g.value>0&&(at<0||g.value>groups[at].value):g.value<0&&(at<0||g.value<groups[at].value))at=i
  })
  return at>=0?at:initial
}
// What a lens tab says before it is opened: the leak it found, or none.
// The spoken reading of a bucket: its name, its trades and its net.
export function chipFor(lens,group,n,broker=null){
  if(!group)return null
  const what=(lens==='timing'?bare(group):plain(lens,group))+' · '+count(n)
  return {what,value:group.value===null?'no data':money(group.value)+(broker?' '+broker.currency:''),sign:group.value??0}
}
// The big number reads the selected bucket, and says which bucket it is, so
// it is never taken for the account's result.
export function heroFor(lens,group,broker=null){
  const scope=(lens==='timing'?short(lens,group)+' net':plain(lens,group))+(broker?' · '+broker.currency:'')
  return {figure:group.value===null?'–':money(group.value),scope,tone:shade(group.value)}
}
// The account's own result under it, signed and toned like every other amount.
export const overall=net=>'Overall <b class="tone" data-tone="'+tone(net)+'">'+money(net)+'</b>'
export function leak(lens,group){
  if(!group||group.value===null)return {text:'no data',tone:'flat'}
  const bad=modeled(lens)?group.value>=.005:group.value<=-.005
  return bad?{text:money(group.value),tone:tone(group.value)}:{text:'no leak',tone:'flat'}
}

// The Checkup: what each lens found, the chosen bucket in figures, every
// bucket as a bar, the trades that made it, and those trades in a list.
export function reviewPanel(switches){
  return switches+`<section class="ck" data-review aria-label="Trade checkup">
  <div class="ck-main">
    <div class="ck-lenses" role="group" aria-label="Look for losses by">${lenses.map(([key,title,symbol])=>
      `<button type="button" data-lens="${key}" aria-pressed="false">${icon(symbol,18)}<span>${title}</span><b></b><small></small></button>`).join('')}</div>
    <div class="ck-head">
      <div class="ck-said" role="status" aria-live="polite" aria-atomic="true">
        <p class="ck-figure"><strong></strong><small></small></p>
        <p class="ck-line"></p>
      </div>
      <p class="ck-probe"><span class="ck-overall"></span><button type="button" class="ck-back" hidden></button></p>
    </div>
    <div class="ck-chart"><svg width="100%" height="100%" aria-hidden="true"></svg></div>
    <div class="ck-empty" hidden></div>
    <div class="ck-rows"></div>
  </div>
  <section class="ck-side" aria-labelledby="ck-title">
    <div class="card-head"><h2 id="ck-title"></h2><button type="button" class="ck-save" title="CSV includes individual trade IDs">${icon('export',16)}CSV</button></div>
    <dl class="ck-facts"></dl>
    <div class="ck-list"></div>
    <div class="ck-pages"><button type="button" class="step" aria-label="Previous trades">${icon('left',16)}</button><span></span><button type="button" class="step" aria-label="Next trades">${icon('right',16)}</button></div>
    <p class="ck-note"></p>
  </section>
</section>`
}

// The table under the stage: the same buckets, numbers and signs as the bars.
export function bucketTable(lens,groups,selected=-1,broker=null){
  const unit=broker?'P&L':'Net'
  const clock=lens==='timing'?(groups[0]?.label.match(/ (UTC\S*)$/)?.[1]??'UTC'):''
  const titles={timing:'By entry time · '+clock,size:'By size cap · model',costs:'By charge type',stop:'By day stop · model'}
  // The average per trade sits beside each total, as the old entry-time table had it.
  const heads={timing:['Opened',broker?'Deals':'Trades','Wins','Losses',broker?'Avg. P&L':'Avg. net',unit],size:['Cap','Trades capped','Smaller losses','Gains given up','Avg. change','Change in '+unit.toLowerCase()],
    costs:['Charge','Trades','Credits','Debits','Avg. charge','Net charges'],
    stop:['Rule','Trades skipped','Losses skipped','Gains skipped','Avg. change','Change in '+unit.toLowerCase()]}
  const body=groups.map((g,i)=>tr([escape(lens==='timing'?bare(g):lens==='size'?g.short+' usual size':g.label),g.indices.length.toLocaleString('en-US'),
    g.value===null?'–':money(g.positive),g.value===null?'–':money(g.negative),g.value===null||!g.indices.length?'–':money(g.value/g.indices.length),
    '<b class="'+shade(g.value)+'">'+money(g.value)+'</b>']).replace('<tr>',i===selected?'<tr class="now">':'<tr>')).join('')
  return card(titles[lens],statsTable(heads[lens],body),'','ck-table')
}

function explanation(lens,group,model,demo,broker){
  if(broker&&lens==='costs')return 'The broker supplies settled P&L without itemized charges. Missing charges are unknown.'
  if(broker&&lens==='size'&&model.eligible)return 'Model only. Your usual size is the median of up to 20 earlier same-symbol closes. Reported P&L scales with broker units.'
  if(lens==='timing')return 'Grouped by entry hour, including winning trades. Hours alone cannot explain a loss.'
  if(lens==='stop')return 'Model only, and a description of the past, not a suggestion. Days follow the clock shown in Time. Once a rule triggers, later entries that day are skipped and open trades run to their close.'+
    (model.medianLoss>0?' Your median losing trade is '+amount(model.medianLoss)+'.':'')+' Five rules are compared; keeping whichever looks best afterwards flatters it.'
  if(lens==='size')return model.eligible?
    'Model only. Your usual size is the median of the last 5–20 earlier closes in that market. Net and costs scale with lots.':
    'A size comparison needs five positions in the same market that closed before the next entry.'
  if(group.value==null)return 'Use profit plus signed commission, fee or swap columns, or an itemized MT5 Positions report. Net alone cannot reveal charges.'
  return (demo?'Simulated charges. ':'')+'Signed amounts are already in net. Swap is financing. Spread and slippage cannot be inferred.'
}

// The finding in plain words: where this lens says the money goes.
export function phrase(lens,g,demo){
  const n=g.indices.length,label='<span>'+escape(named(g))+'</span>',v=g.value
  if(v===null)return lens==='size'?'A size cap needs five earlier closes in the same market':lens==='costs'?'No itemized charges in this file':lens==='stop'?'No losing trades to set a stop by':'No trades opened '+label
  if(lens==='stop'){
    // Only the rule's figure is the highlighted span, so the sentence can wrap.
    const k=g.key.slice(1),rule=g.key[0]==='l'?'after <span>'+k+' losing '+(k==='1'?'trade':'trades')+'</span> in a day':'once a day is down <span>'+k+'× your median loss</span>'
    if(!n)return '<i>Model</i> No day called for stopping '+rule
    return '<i>Model</i> Stopping '+rule+' skips <b>'+count(n)+'</b> and'+(!shade(v)?' changes nothing':v>0?' raises net':' lowers net')
  }
  if(lens==='timing'){
    if(v<=-.005)return label+' entries lose most'
    return 'No entry window lost money. The weakest opened '+label
  }
  if(lens==='size'){
    const cap='<span>'+escape(g.short)+' your usual size</span>'
    if(!n)return '<i>Model</i> No trade went above '+cap
    // Which way the cap moves net; the amount is the headline's and the bar's.
    return '<i>Model</i> Capping <b>'+count(n)+'</b> at '+cap+(!shade(v)?' changes nothing':v>0?' raises net':' lowers net')
  }
  // The amount is the headline's and the bar's; the sentence names which charge and how many trades.
  if(v>-.005)return 'No charge type cost money'
  return (demo?'<i>Simulated</i> ':'')+label+' cost most, on <b>'+count(n)+'</b>'
}

function rowButton(lens,g,row,index,broker,offset=0){
  const delta=contribution(lens,g,row)
  const description=lens==='size'?price(row.lots)+' → '+price(row.baseline*g.key)+(broker?' units':' lots'):
    lens==='timing'||lens==='stop'?stamp(row.open+offset*60000)+' '+zone(offset)+(lens==='stop'?' · Net '+money(row.net):''):g.label+' · Net '+money(row.net)
  return `<button class="review-trade" type="button" data-action="inspect-position" data-index="${index}" title="${escape(row.id)} · ${exact(row.open)}">
    <span><b>${escape(row.symbol)} · ${row.dir===1?'Buy':'Sell'}</b><small>${escape(row.id)}</small></span>
    <span>${description}</span><b class="${shade(delta)}">${money(delta)}</b>${icon('arrow',16)}</button>`
}

export function connectReview(ctx,r,save){
  const root=document.querySelector('[data-review]')
  if(!root)return
  const broker=ctx.data.broker,offset=ctx.offset??0
  const data=tradeReview(r.rows,offset)
  const answers=Object.fromEntries(lenses.map(([lens])=>[lens,finding(lens,data[lens],data.initial[lens])]))
  const state=ctx.review??={lens:'timing',group:{...answers},page:0}
  let group,indices=[],pinned=-1
  const get=s=>root.querySelector(s)
  const tabs=Array.from(root.querySelectorAll('[data-lens]')),said=get('.ck-said'),figure=get('.ck-figure'),back=get('.ck-back'),strips=get('.ck-rows')
  const list=get('.ck-list'),pages=get('.ck-pages'),download=get('.ck-save')
  const [prev,next]=pages.querySelectorAll('button')
  const sorted={}
  // The trades of every bucket of a lens, the largest amount first.
  function ranked(lens){
    return sorted[lens]??=data[lens].map(g=>{
      const size=j=>Math.abs(contribution(lens,g,r.rows[j]))
      return [...g.indices].sort((a,b)=>size(b)-size(a)||b-a)
    })
  }
  const delta=k=>contribution(state.lens,group,r.rows[indices[k]])
  const title=lens=>lens==='timing'?'Entry window':lens==='size'?'Size cap':lens==='stop'?'Day stop':'Charge type'
  const chart=bucketChart(get('.ck-chart'),{
    select(i){if(state.group[state.lens]!==i)choose(i)},
    // While a scrub is held the headline follows it silently; on release the
    // settled reading is written again so it is spoken once.
    quiet(on){
      said.setAttribute('aria-live',on?'off':'polite')
      if(!on)hero(state.group[state.lens])
    }
  })
  function evidence(){
    const n=indices.length,start=state.page*cut
    get('#ck-title').innerHTML=n?count(n)+' <small>'+escape(state.lens==='size'?group.short+' usual size':state.lens==='stop'?'skipped by the '+plain('stop',group):named(group))+'</small>':'Trade details'
    list.innerHTML=n?indices.slice(start,start+cut).map(i=>rowButton(state.lens,group,r.rows[i],i,broker,offset)).join(''):
      '<p class="review-missing">'+(group.value===null?'No supporting trades in this file.':state.lens==='stop'?'No day reached this stop.':'No positions exceeded this size cap.')+'</p>'
    pages.hidden=n<=cut
    prev.disabled=start===0
    next.disabled=start+cut>=n
    pages.querySelector('span').textContent=(start+1)+'–'+Math.min(start+cut,n)+' of '+n
    download.hidden=!n
    if(!n&&state.lens==='costs')list.insertAdjacentHTML('beforeend','<button class="review-template" data-action="template" data-key="itemized">'+icon('export',16)+' Download itemized example</button>')
    if(n&&pinned>=start)list.children[pinned-start]?.classList.add('hit')
    for(const tile of strips.querySelectorAll('button'))tile.setAttribute('aria-pressed',String(+tile.dataset.trade===pinned))
  }
  // The finding of a lens: one sentence, fixed while the trader looks around
  // the bars, with the account's own result beside it. The big number above
  // it reads the selected bucket (hero).
  function headline(lens){
    const g=data[lens][answers[lens]],n=g.indices.length
    get('.ck-line').innerHTML=phrase(lens,g,ctx.data.demo)+(n&&n<SMALL&&lens!=='costs'?' <i>Small sample</i>':'')
    get('.ck-overall').innerHTML=overall(r.net)+(broker?' '+escape(broker.currency):'')
    back.textContent='Back to '+short(lens,g)
    back.setAttribute('aria-label','Back to the finding, '+named(g))
  }
  // The big number: the selected bucket, scoped, toned by the same rounding as its text.
  function hero(i){
    const g=data[state.lens][i]
    if(!g)return
    const h=heroFor(state.lens,g,broker)
    figure.querySelector('strong').textContent=h.figure
    figure.querySelector('small').textContent=h.scope
    figure.dataset.tone=tone(g.value)
  }
  // The trades of the bucket as two rows on one scale. A trade wide enough to
  // touch opens its own place in the list.
  function trades(){
    const split=[[],[]]
    indices.forEach((j,k)=>{const v=delta(k);split[v<0?1:0].push({v,k,name:r.rows[j].symbol+' '+money(v)})})
    const wide=strips.clientWidth
    if(!indices.length||wide<40){strips.innerHTML='';return}
    const sides=tradeRows([{tone:'gain',trades:split[0]},{tone:'loss',trades:split[1]}],wide,matchMedia('(pointer:coarse)').matches?44:12)
    strips.innerHTML=sides.map((side,s)=>`<div class="ck-row ${side.tone}"><p>${rows[state.lens][s]} <b class="tone" data-tone="${side.tone}">${money(s?group.negative:group.positive)}</b> <small>${count(split[s].length)}</small></p>
      <div>${side.tiles.map((t,at)=>t.k<0?`<i style="left:${t.x.toFixed(1)}px;width:${t.wide.toFixed(1)}px" title="${t.more} smaller"></i>`:
        `<button type="button" data-trade="${t.k}" style="left:${t.x.toFixed(1)}px;width:${t.wide.toFixed(1)}px" title="${escape(t.name)}" aria-label="${escape(t.name)}, show it in the list" tabindex="${at?-1:0}"></button>`).join('')}</div></div>`).join('')
  }
  strips.onclick=event=>{
    const tile=event.target.closest('[data-trade]')
    if(!tile)return
    pinned=+tile.dataset.trade
    state.page=Math.floor(pinned/cut)
    evidence()
    list.querySelector('.hit')?.scrollIntoView({block:'nearest'})
  }
  // One stop per row; the arrow keys walk along it.
  strips.onkeydown=event=>{
    const tile=event.target.closest('[data-trade]'),to=event.key==='ArrowRight'?tile?.nextElementSibling:event.key==='ArrowLeft'?tile?.previousElementSibling:null
    if(!to?.matches('button'))return
    event.preventDefault()
    tile.tabIndex=-1
    to.tabIndex=0
    to.focus({preventScroll:true})
  }
  function choose(i){
    const lens=state.lens,groups=data[lens]
    state.group[lens]=i
    group=groups[i]
    indices=ranked(lens)[i]
    state.page=0
    pinned=-1
    hero(i)
    back.hidden=i===answers[lens]
    const n=indices.length,value=group.value,[upper,lower]=splits[lens],reading=chipFor(lens,group,n,broker)
    chart.set({names:groups.map(g=>short(lens,g)),notes:groups.map(g=>count(g.indices.length)),values:groups.map(g=>g.value),texts:groups.map(g=>money(g.value)),tones:groups.map(g=>tone(g.value)),selected:i,
      label:title(lens)+', '+lenses.find(row=>row[0]===lens)[1].toLowerCase(),said:reading.what+', '+reading.value})
    const total=modeled(lens)&&value!==null?['Modeled '+(broker?'P&L':'net'),money(r.net+value)]:[broker?'Settled P&L':'Account net',money(r.net)]
    get('.ck-facts').innerHTML=[...(value===null?[]:[[upper,money(group.positive)],[lower,money(group.negative)]]),total,
      ['Coverage',lens==='size'?count(n)+' capped of '+data.eligible+' eligible':lens==='stop'?count(n)+' skipped of '+r.rows.length:count(n)+' of '+r.rows.length]].map(([a,b])=>'<div><dt>'+a+'</dt><dd>'+b+'</dd></div>').join('')
    get('.ck-note').textContent=explanation(lens,group,data,ctx.data.demo,broker)+(n&&n<SMALL&&lens!=='costs'?' Fewer than '+SMALL+' trades: a small sample can mislead.':'')+' '+inCurrency(broker,ctx.data.demo)
    document.querySelectorAll('.ck-table tbody tr').forEach((row,k)=>row.classList.toggle('now',k===i))
    trades()
    evidence()
  }
  function change(lens){
    state.lens=lens
    for(const tab of tabs)tab.setAttribute('aria-pressed',String(tab.dataset.lens===lens))
    const groups=data[lens],known=groups.some(g=>g.value!==null),empty=get('.ck-empty')
    empty.hidden=known
    get('.ck-chart').hidden=!known
    empty.innerHTML=known?'':icon(lens==='size'?'stack':lens==='stop'?'pause':'file',30)+'<b>'+(lens==='size'?'More closed trades needed':lens==='stop'?'No losing trades in this file':'No itemized charges')+'</b>'
    const table=document.querySelector('.ck-table')
    if(table)table.outerHTML=bucketTable(lens,groups,state.group[lens],broker)
    headline(lens)
    choose(state.group[lens])
  }
  // Each lens says where it found the leak before it is opened.
  for(const tab of tabs){
    const lens=tab.dataset.lens,g=data[lens][answers[lens]],found=leak(lens,g)
    tab.querySelector('b').textContent=found.text
    tab.querySelector('b').dataset.tone=found.tone
    tab.querySelector('small').textContent=found.tone==='flat'?'':short(lens,g)
    tab.setAttribute('aria-label',lenses.find(row=>row[0]===lens)[1]+', '+(found.text==='no leak'?'no leak found':found.text))
    tab.onclick=()=>{if(lens!==state.lens)change(lens)}
  }
  back.onclick=()=>{
    choose(answers[state.lens])
    get('.ck-chart').focus({preventScroll:true})
  }
  for(const b of [prev,next])b.onclick=()=>{
    state.page+=b===prev?-1:1
    evidence()
    if(b.disabled)(b===prev?next:prev).focus({preventScroll:true})
  }
  download.onclick=()=>save('tradingrail-'+state.lens+'-trades.csv',reviewCSV(state.lens,group,r.rows,ctx.data.demo,broker),'text/csv')
  change(state.lens)
  let known=strips.clientWidth
  const watch=new ResizeObserver(()=>{if(strips.clientWidth!==known){known=strips.clientWidth;trades();evidence()}})
  watch.observe(strips)
  return ()=>{
    watch.disconnect()
    chart.destroy()
  }
}
