import { icon, escape, price, amount, stamp, exact, statsTable, tr, card } from './ui.js'
import { tradeReview, contribution, reviewCSV, zone } from '../lib/trade-review.js'
import { journalScene } from './journal-scene.js'
import { level } from './journal-layout.js'

// The three places money leaks, one word each: when a trade opened, a trade
// bigger than usual, and what the broker charged.
const lenses=[['timing','Time','clock'],['size','Oversize','stack'],['costs','Charges','file']]
// One sign and one rounding for every amount on this screen: the model, the
// headline, the reading under the finger and the table below.
export const money=n=>!Number.isFinite(n)?'–':(n>=.005?'+':'')+amount(Math.abs(n)<.005?0:n)
export const shade=n=>!Number.isFinite(n)?'':n<=-.005?'negative':n>=.005?'positive':''
// The rest of the page colours by the same rounding: a value that prints 0.00 is neither.
export const trend=n=>({negative:'down',positive:'up'})[shade(n)]||''
// One wording wherever an imported file's amounts would name a currency. The
// bundled example is not a file, so it says what it is.
export const unnamed='No currency in the file'
export const noCurrency=demo=>demo?'Example amounts, no currency':unnamed
export const inCurrency=(broker,demo=false)=>broker?'All amounts in '+broker.currency+'.':noCurrency(demo)+'.'
const tone=n=>({negative:'loss',positive:'gain'})[shade(n)]||'flat'
const count=(n,one='trade',many='trades')=>n.toLocaleString('en-US')+' '+(n===1?one:many)
const cut=6,most=6,SMALL=30
// The two tray rows of each lens: what the positive and the negative amounts are.
const rows={timing:['won','lost'],size:['saved','given up'],costs:['credited','charged']}
const splits={timing:['Wins','Losses'],size:['Smaller losses','Gains given up'],costs:['Credits','Debits']}
const pad=h=>String(h).padStart(2,'0')
// A bucket's name in words, one spelling everywhere: "04:00–08:00 UTC" or "12:00–16:00 UTC+08:00".
const named=g=>g.label.replace(' – ','–')
// The window without its zone.
const bare=g=>named(g).replace(/ UTC.*$/,'')
// A bucket's short name on the lip.
const short=(lens,g)=>lens==='timing'?g.short+'–'+pad(Number(g.short)+4):g.short
// A bucket's name in the reading line: the window without its zone, the cap, the charge.
const plain=(lens,g)=>lens==='timing'?bare(g):lens==='size'?g.short+' cap':g.label

// The lens a trader opens on: the bucket that answers "where do I lose".
// Entry time and charges open on their most negative bucket; size cap on the
// cap that would have saved the most, or, when no cap saves anything, on the
// usual 1.5x model. The answer is a bucket the library already computed.
export function finding(lens,groups,initial){
  let at=-1
  groups.forEach((g,i)=>{
    if(g.value===null)return
    if(lens==='size'?g.value>0&&(at<0||g.value>groups[at].value):g.value<0&&(at<0||g.value<groups[at].value))at=i
  })
  return at>=0?at:initial
}
// What a lens tab says before it is opened: the leak it found, or none.
// The kit's chip while a finger, pointer or key scrubs: the bucket and its
// trades on one line, its net under it. Two lines, so it covers little, and the
// same for a finger as for a pointer.
export function chipFor(lens,group,n,broker=null){
  if(!group)return null
  const what=(lens==='timing'?bare(group):lens==='size'?group.short+' cap':group.label)+' · '+count(n)
  return {what,value:group.value===null?'no data':money(group.value)+(broker?' '+broker.currency:''),sign:group.value??0}
}
// The big number reads the selected bucket, and says which bucket it is, so
// it is never taken for the account's result.
export function heroFor(lens,group,broker=null){
  const scope=(lens==='timing'?short(lens,group)+' net':lens==='size'?group.short+' cap':group.label)+(broker?' · '+broker.currency:'')
  return {figure:group.value===null?'–':money(group.value),scope,tone:shade(group.value)}
}
// The account's own result under it, signed and toned like every other amount.
export const overall=net=>'Overall <b class="tone" data-tone="'+tone(net)+'">'+money(net)+'</b>'
export function leak(lens,group){
  if(!group||group.value===null)return {text:'no data',tone:'flat'}
  const bad=lens==='size'?group.value>=.005:group.value<=-.005
  return bad?{text:money(group.value),tone:tone(group.value)}:{text:'no leak',tone:'flat'}
}

// The Checkup is one stage: the model carries the comparison, the headline
// states the lens's finding in a sentence, the line under it reads whatever
// bucket is selected, and the trades wait in one sheet.
export function reviewPanel(switches){
  const each=make=>Array.from({length:most},(_,i)=>make(i)).join('')
  return `<section class="dna-stage" data-review aria-label="Trade checkup">
  ${switches}
  <div class="dna-readout">
    <div class="dna-said" role="status" aria-live="polite" aria-atomic="true">
      <p class="dna-figure"><strong></strong><small></small></p>
      <p class="dna-line"></p>
    </div>
    <p class="dna-probe"><span class="dna-overall"></span><button type="button" class="dna-back" hidden></button></p>
  </div>
  <div class="dna-scene"><svg width="100%" height="100%" aria-hidden="true"></svg></div>
  <div class="dna-pins" aria-hidden="true">
    ${each(()=>'<span class="dna-pin dna-value"></span>')}
    <span class="dna-pin dna-zero">0 break-even</span>
    <span class="dna-pin dna-total"></span><span class="dna-pin dna-total"></span>
    ${Array.from({length:5},()=>'<span class="dna-pin dna-level"></span>').join('')}
    ${Array.from({length:3},()=>'<span class="dna-pin dna-worst"></span>').join('')}
    ${Array.from({length:2},()=>'<span class="dna-pin dna-crest"></span>').join('')}
    ${Array.from({length:2},()=>'<span class="dna-pin dna-rank"></span>').join('')}
    <span class="dna-pin dna-tag"></span>
  </div>
  <div class="dna-names" aria-hidden="true">${each(i=>`<button type="button" class="dna-pin dna-name" tabindex="-1" data-group="${i}"></button>`)}</div>
  <button type="button" class="dna-pin dna-trade" hidden></button>
  <div class="dna-empty" hidden></div>
  <div class="dna-bar">
    <div class="dna-switch" role="group" aria-label="Look for losses by">${lenses.map(([key,title,symbol])=>
      `<button type="button" data-lens="${key}" aria-pressed="false">${icon(symbol,16)}<span>${title}</span></button>`).join('')}</div>
    <button type="button" class="dna-summary" aria-expanded="false" aria-controls="dna-drawer"></button>
  </div>
  <div class="dna-sheet" id="dna-drawer" role="region" aria-label="Trades behind this result" hidden>
    <div class="dna-head"><h2></h2><button type="button" class="dna-save" title="CSV includes individual trade IDs">${icon('export',16)}CSV</button>
      <button type="button" class="dna-close" aria-label="Close trades">${icon('close',18)}</button></div>
    <dl class="dna-facts"></dl>
    <div class="dna-list"></div>
    <div class="dna-pages"><button type="button" aria-label="Previous trades">${icon('left')}</button><span></span><button type="button" aria-label="Next trades">${icon('right')}</button></div>
    <p class="dna-note"></p>
  </div>
</section>`
}

// The table under the stage: the same buckets, numbers and signs as the model.
export function bucketTable(lens,groups,selected=-1,broker=null){
  const unit=broker?'P&L':'Net'
  const clock=lens==='timing'?(groups[0]?.label.match(/ (UTC\S*)$/)?.[1]??'UTC'):''
  const titles={timing:'By entry time · '+clock,size:'By size cap · model',costs:'By charge type'}
  // The average per trade sits beside each total, as the old entry-time table had it.
  const heads={timing:['Opened',broker?'Deals':'Trades','Wins','Losses',broker?'Avg. P&L':'Avg. net',unit],size:['Cap','Trades capped','Smaller losses','Gains given up','Avg. change','Change in '+unit.toLowerCase()],
    costs:['Charge','Trades','Credits','Debits','Avg. charge','Net charges']}
  const body=groups.map((g,i)=>tr([escape(lens==='timing'?bare(g):lens==='size'?g.short+' usual size':g.label),g.indices.length.toLocaleString('en-US'),
    g.value===null?'–':money(g.positive),g.value===null?'–':money(g.negative),g.value===null||!g.indices.length?'–':money(g.value/g.indices.length),
    '<b class="'+shade(g.value)+'">'+money(g.value)+'</b>']).replace('<tr>',i===selected?'<tr class="now">':'<tr>')).join('')
  return card(titles[lens],statsTable(heads[lens],body),'','dna-table')
}

function explanation(lens,group,model,demo,broker){
  if(broker&&lens==='costs')return 'The broker supplies settled P&L without itemized charges. Missing charges are unknown.'
  if(broker&&lens==='size'&&model.eligible)return 'Model only. Your usual size is the median of up to 20 earlier same-symbol closes. Reported P&L scales with broker units.'
  if(lens==='timing')return 'Grouped by entry hour, including winning trades. Hours alone cannot explain a loss.'
  if(lens==='size')return model.eligible?
    'Model only. Your usual size is the median of the last 5–20 earlier closes in that market. Net and costs scale with lots.':
    'A size comparison needs five positions in the same market that closed before the next entry.'
  if(group.value==null)return 'Use profit plus signed commission, fee or swap columns, or an itemized MT5 Positions report. Net alone cannot reveal charges.'
  return (demo?'Simulated charges. ':'')+'Signed amounts are already in net. Swap is financing. Spread and slippage cannot be inferred.'
}

// The finding in plain words: where this lens says the money goes.
export function phrase(lens,g,demo){
  const n=g.indices.length,label='<span>'+escape(named(g))+'</span>',v=g.value
  if(v===null)return lens==='size'?'A size cap needs five earlier closes in the same market':lens==='costs'?'No itemized charges in this file':'No trades opened '+label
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

// Each bucket's trades, ordered by the size of their effect (ties: the later
// trade first), and split by sign: what the tray and the opened wall show.
// The rank a trade keeps (upAt, downAt) is how a tile names its trade.
export function splitOf(lens,groups,rows){
  const sorted=groups.map(g=>{
    const size=j=>Math.abs(contribution(lens,g,rows[j]))
    return [...g.indices].sort((a,b)=>size(b)-size(a)||b-a)
  })
  const splits=sorted.map((list,i)=>{
    const split={up:[],upAt:[],down:[],downAt:[]}
    list.forEach((j,k)=>{
      const v=contribution(lens,groups[i],rows[j])
      if(v<0){split.down.push(v);split.downAt.push(k)}
      else{split.up.push(v);split.upAt.push(k)}
    })
    return split
  })
  return {sorted,splits,level:level(groups.map(g=>g.value),splits)}
}

// The line under the big number speaks about the same bucket the number
// reads. On the finding it states the finding; on any other bucket it names
// that bucket and its trades and says nothing about losing most.
export function lineFor(lens,g,finding,demo){
  const n=g.indices.length,small=n&&n<SMALL&&lens!=='costs'?' <i>Small sample</i>':''
  if(finding||lens==='size'||g.value===null)return phrase(lens,g,demo)+(g.value===null?'':small)
  return '<span>'+escape(named(g))+'</span>'+(lens==='timing'?' entries':'')+' · <b>'+count(n)+'</b>'+small
}
// A bucket's value on the model; under a pointer or a held finger it also
// counts its trades, so the reading sits on the bar it names.
export function valueLabel(g,over){
  return g&&g.value!==null&&g.indices.length?'<b class="tone" data-tone="'+tone(g.value)+'">'+money(g.value)+'</b>'+(over?'<span> · '+count(g.indices.length)+'</span>':''):''
}

function rowButton(lens,g,row,index,broker,offset=0){
  const delta=contribution(lens,g,row)
  const description=lens==='size'?price(row.lots)+' → '+price(row.baseline*g.key)+(broker?' units':' lots'):
    lens==='timing'?stamp(row.open+offset*60000)+' '+zone(offset):g.label+' · Net '+money(row.net)
  return `<button class="review-trade" type="button" data-action="inspect-position" data-index="${index}" title="${escape(row.id)} · ${exact(row.open)}">
    <span><b>${escape(row.symbol)} · ${row.dir===1?'Buy':'Sell'}</b><small>${escape(row.id)}</small></span>
    <span>${description}</span><b class="${shade(delta)}">${money(delta)}</b>${icon('arrow',16)}</button>`
}

export function connectReview(ctx,r,save){
  const root=document.querySelector('[data-review]')
  if(!root)return
  const broker=ctx.data.broker
  // The hosted build puts two links under the top bar: the stage steps down for them.
  root.classList.toggle('dna-hosted',Boolean(document.querySelector('#heading .connections')))
  const offset=ctx.offset??0
  const data=tradeReview(r.rows,offset)
  const answers=Object.fromEntries(lenses.map(([lens])=>[lens,finding(lens,data[lens],data.initial[lens])]))
  const state=ctx.review??={lens:'timing',group:{...answers},page:0}
  let group,indices=[],pinned=-1,hovered=-1
  const get=s=>root.querySelector(s)
  const all=s=>Array.from(root.querySelectorAll(s))
  const tabs=all('[data-lens]'),names=all('.dna-name'),values=all('.dna-value'),totals=all('.dna-total'),levels=all('.dna-level'),zero=get('.dna-zero')
  const crest=all('.dna-crest'),ranks=all('.dna-rank')
  const tag=get('.dna-pins .dna-tag'),worst=all('.dna-worst'),trade=get('.dna-trade'),readout=get('.dna-readout'),said=get('.dna-said'),summary=get('.dna-summary'),drawer=get('#dna-drawer')
  const figure=get('.dna-figure'),back=get('.dna-back')
  const list=get('.dna-list'),pages=get('.dna-pages'),download=get('.dna-save')
  const [prev,next]=pages.querySelectorAll('button')
  const packs={}
  // Everything the model needs for one lens. Trades are ordered by absolute
  // impact and keep their rank, which is how a tile names its trade.
  function pack(lens){
    if(packs[lens])return packs[lens]
    const groups=data[lens],{sorted,splits,level:lv}=splitOf(lens,groups,r.rows)
    return packs[lens]={key:lens,values:groups.map(g=>g.value),splits,sorted,worst:answers[lens],level:lv}
  }
  const label=(row,delta)=>'<b>'+escape(row.symbol)+'</b><span>'+(row.dir===1?'Buy':'Sell')+' · '+stamp(row.open).slice(-5)+'</span><b class="tone" data-tone="'+tone(delta)+'">'+money(delta)+'</b>'
  const delta=k=>contribution(state.lens,group,r.rows[indices[k]])
  function pin(k){
    pinned=k>=0&&k<indices.length?k:-1
    trade.hidden=pinned<0
    if(pinned>=0){
      trade.innerHTML=label(r.rows[indices[pinned]],delta(pinned))+icon('arrow',14)
      trade.setAttribute('aria-label','Show trade '+r.rows[indices[pinned]].id+' in the list')
    }
    scene.pick(pinned)
  }
  // A bucket's value on the model. Under the pointer it also counts its
  // trades, so the reading sits on the bar it names, not across the screen.
  function valueText(i,over=false){
    const g=data[state.lens][i],node=values[i]
    if(!node)return
    node.innerHTML=valueLabel(g,over)
    node.classList.toggle('over',over)
  }
  // While a finger or the pointer holds a scrub, the bucket under it shows its
  // trade count on its bar: the hand sees the model answer, not only the headline.
  let held=false
  function preview(hit){
    const i=hit&&hit.kind==='b'&&hit.i!==state.group[state.lens]?hit.i:-1
    if(i!==hovered){
      if(hovered>=0)valueText(hovered)
      hovered=i
      if(i>=0)valueText(i,true)
      scene.measure()
    }
    if(!hit||hit.kind!=='t'||hit.i>=indices.length||hit.i===pinned){tag.classList.remove('on');return}
    tag.innerHTML=label(r.rows[indices[hit.i]],delta(hit.i))
    tag.classList.add('on')
    scene.measure()
  }
  const scene=journalScene(get('.dna-scene'),ctx.lite,{values,names,totals,zero,levels,worst,crest,ranks,tag,pin:trade,readout,bar:get('.dna-bar'),head:get('.journal-modes')},{
    select(i){if(state.group[state.lens]!==i)choose(i)},
    tile(k,open){
      pin(k)
      if(open&&pinned>=0)show(pinned)
    },
    preview,
    // While a scrub is held the headline follows it silently; on release the
    // settled reading is written again so it is spoken once.
    quiet(on){
      said.setAttribute('aria-live',on?'off':'polite')
      held=on
      valueText(state.group[state.lens],on)
      scene.measure()
      if(!on)hero(state.group[state.lens])
    },
    current:()=>state.group[state.lens],
    count:()=>data[state.lens].length,
    label:()=>title(state.lens)
  })
  function title(lens){
    return lens==='timing'?'Entry window':lens==='size'?'Size cap':'Charge type'
  }
  function evidence(mark=-1){
    if(drawer.hidden&&mark<0)return
    const n=indices.length,start=state.page*cut
    get('.dna-head h2').innerHTML=n?'<b>'+count(n)+'</b> '+escape(state.lens==='size'?group.short+' usual size':named(group)):'Trade details'
    list.innerHTML=n?indices.slice(start,start+cut).map(i=>rowButton(state.lens,group,r.rows[i],i,broker,offset)).join(''):
      '<p class="review-missing">'+(group.value===null?'No supporting trades in this file.':'No positions exceeded this size cap.')+'</p>'
    pages.hidden=n<=cut
    prev.disabled=start===0
    next.disabled=start+cut>=n
    pages.querySelector('span').textContent=(start+1)+'–'+Math.min(start+cut,n)+' of '+n
    download.hidden=!n
    if(!n&&state.lens==='costs')list.insertAdjacentHTML('beforeend','<button class="review-template" data-action="template" data-key="itemized">'+icon('export',16)+' Download itemized example</button>')
    const row=mark>=0?list.children[mark-start]:null
    if(row){row.classList.add('hit');row.focus({preventScroll:true})}
  }
  // One sheet. Escape closes it from anywhere on the page and returns focus.
  let guard=0
  drawer.addEventListener('click',event=>{
    if(performance.now()<guard){event.stopPropagation();event.preventDefault()}
  },true)
  function keys(event){
    if(event.key!=='Escape'||drawer.hidden||event.defaultPrevented||root.classList.contains('stage-exploring'))return
    event.preventDefault()
    sheet(false,true)
  }
  function sheet(open,focus){
    if(open&&drawer.hidden)guard=performance.now()+280
    if(!open&&!drawer.hidden&&focus&&(drawer.contains(document.activeElement)||document.activeElement===document.body))summary.focus({preventScroll:true})
    drawer.hidden=!open
    summary.setAttribute('aria-expanded',String(open))
    root.classList.toggle('dna-open',open)
    document.removeEventListener('keydown',keys)
    if(open)document.addEventListener('keydown',keys)
    scene.room(open&&root.clientWidth>=700?Math.min(420,root.clientWidth*.32):0)
    if(open){evidence();if(focus)drawer.querySelector('.dna-close').focus({preventScroll:true})}
  }
  function show(k){
    state.page=Math.floor(k/cut)
    sheet(true,false)
    evidence(k)
  }
  // The parts of the headline that hold for the whole lens: the account's own
  // result, the way back to the finding, and one width for every bucket's
  // figure. The number and the line under it follow the selection (choose).
  function headline(lens){
    const g=data[lens][answers[lens]],strong=get('.dna-figure strong')
    get('.dna-overall').innerHTML=overall(r.net)+(broker?' '+escape(broker.currency):'')
    back.textContent='Back to '+short(lens,g)
    back.setAttribute('aria-label','Back to the finding, '+named(g))
    // One size and one width for every bucket's figure, measured once per lens,
    // so the headline never reflows and the camera never moves while it reads.
    // The scope follows the number; the line keeps the widest bucket's room.
    const heroes=data[lens].map(x=>heroFor(lens,x,broker)),small=get('.dna-figure small')
    figure.style.setProperty('--chars',String(Math.max(6,...heroes.map(h=>h.figure.length))))
    figure.style.minWidth=''
    let widest=0
    for(const h of heroes){strong.textContent=h.figure;small.textContent=h.scope;widest=Math.max(widest,figure.offsetWidth)}
    if(widest)figure.style.minWidth=widest+'px'
  }
  // The big number: the selected bucket, scoped, toned by the same rounding as its text.
  function hero(i){
    const g=data[state.lens][i]
    if(!g)return
    const h=heroFor(state.lens,g,broker)
    get('.dna-figure strong').textContent=h.figure
    get('.dna-figure small').textContent=h.scope
    figure.className='dna-figure '+h.tone
    root.dataset.sign=h.tone
  }
  function choose(i,fresh=false){
    const lens=state.lens,model=pack(lens)
    state.group[lens]=i
    group=data[lens][i]
    indices=model.sorted[i]
    state.page=0
    pinned=-1
    trade.hidden=true
    preview(null)
    hero(i)
    get('.dna-line').innerHTML=lineFor(lens,group,i===answers[lens],ctx.data.demo)
    if(held)values.forEach((node,k)=>{if(node.classList.contains('over')!==(k===i))valueText(k,k===i)})
    back.hidden=i===answers[lens]
    names.forEach((b,k)=>{b.classList.toggle('now',k===i);b.setAttribute('aria-pressed',String(k===i))})
    values.forEach((b,k)=>b.classList.toggle('now',k===i))
    const [up,down]=rows[lens]
    // Each tray row's total, past the row's own end: what the row adds up to.
    totals[0].innerHTML='<b class="tone" data-tone="gain">'+money(group.positive)+'</b> '+up
    totals[1].innerHTML='<b class="tone" data-tone="loss">'+money(group.negative)+'</b> '+down
    const split=model.splits[i]
    // The trades that prove the bucket's sign, named on their own tiles: the
    // largest of the side that decides it.
    const proof=(group.value??0)<0?split.down:split.up
    worst.forEach((node,k)=>{node.innerHTML=k<proof.length?'<b class="tone" data-tone="'+tone(proof[k])+'">'+money(proof[k])+'</b>':''})
    // Opened in 3D: the largest won and lost trade, over its bar at the back of the wall.
    ;[split.up[0],split.down[0]].forEach((v,k)=>{if(crest[k])crest[k].innerHTML=Number.isFinite(v)&&shade(v)?'<b class="tone" data-tone="'+tone(v)+'">'+money(v)+'</b>':''})
    const n=indices.length
    summary.innerHTML='<span>View</span><b>'+n.toLocaleString('en-US')+'</b><span>'+(n===1?'trade':'trades')+'</span>'+icon('right',16)
    summary.disabled=!n&&group.value===null&&lens!=='costs'
    summary.setAttribute('aria-label','View the '+count(n)+' behind '+(i===answers[lens]?'this finding':plain(lens,group)))
    const value=group.value,[upper,lower]=splits[lens]
    const total=lens==='size'&&value!==null?['Modeled '+(broker?'P&L':'net'),money(r.net+value)]:[broker?'Settled P&L':'Account net',money(r.net)]
    get('.dna-facts').innerHTML=[...(value===null?[]:[[upper,money(group.positive)],[lower,money(group.negative)]]),total,
      ['Coverage',lens==='size'?count(n)+' capped of '+data.eligible+' eligible':count(n)+' of '+r.rows.length]].map(([a,b])=>'<div><dt>'+a+'</dt><dd>'+b+'</dd></div>').join('')
    get('.dna-note').textContent=explanation(lens,group,data,ctx.data.demo,broker)+(n&&n<SMALL&&lens!=='costs'?' Fewer than '+SMALL+' trades: a small sample can mislead.':'')+' '+inCurrency(broker,ctx.data.demo)
    const table=document.querySelector('.dna-table')
    if(table)table.querySelectorAll('tbody tr').forEach((row,k)=>row.classList.toggle('now',k===i))
    const reading=chipFor(lens,group,n,broker)
    scene.value(reading.what+', '+reading.value)
    scene.point(i)
    scene.measure(fresh)
    evidence()
  }
  function change(lens){
    state.lens=lens
    for(const tab of tabs)tab.setAttribute('aria-pressed',String(tab.dataset.lens===lens))
    const groups=data[lens],model=pack(lens)
    names.forEach((b,i)=>{
      const g=groups[i]
      b.hidden=!g
      if(!g)return
      b.textContent=short(lens,g)
      b.setAttribute('aria-label',named(g)+', '+(g.value==null?'no data':money(g.value)))
    })
    hovered=-1
    values.forEach((node,i)=>{node.hidden=!groups[i];valueText(i)})
    const known=groups.some(g=>g.value!==null)
    const empty=get('.dna-empty')
    empty.hidden=known
    empty.innerHTML=known?'':icon(lens==='size'?'stack':'file',30)+'<b>'+(lens==='size'?'More closed trades needed':'No itemized charges')+'</b>'
    root.dataset.lens=lens
    const table=document.querySelector('.dna-table')
    if(table)table.outerHTML=bucketTable(lens,groups,state.group[lens],broker)
    headline(lens)
    scene.label(title(lens)+', '+lenses.find(row=>row[0]===lens)[1].toLowerCase())
    scene.set(model)
    choose(state.group[lens],true)
  }
  // A lens tab is a plain name; its finding is in its accessible name only,
  // so the bar reads as one switch and the headline says the answer.
  for(const tab of tabs){
    const lens=tab.dataset.lens,said=leak(lens,data[lens][answers[lens]])
    tab.setAttribute('aria-label',lenses.find(row=>row[0]===lens)[1]+', '+(said.text==='no leak'?'no leak found':said.text))
    tab.onclick=()=>{if(lens!==state.lens)change(lens)}
  }
  for(const b of names)b.onclick=()=>{scene.clear();choose(+b.dataset.group)}
  back.onclick=()=>{
    scene.clear()
    choose(answers[state.lens])
    get('.dna-scene').focus({preventScroll:true})
  }
  for(const b of [prev,next])b.onclick=()=>{
    state.page+=b===prev?-1:1
    evidence()
    if(b.disabled)(b===prev?next:prev).focus({preventScroll:true})
  }
  trade.onclick=()=>{if(pinned>=0)show(pinned)}
  summary.onclick=()=>sheet(drawer.hidden,true)
  get('.dna-close').onclick=()=>sheet(false,true)
  download.onclick=()=>save('tradingrail-'+state.lens+'-trades.csv',reviewCSV(state.lens,group,r.rows,ctx.data.demo,broker),'text/csv')
  change(state.lens)
  return ()=>{
    document.removeEventListener('keydown',keys)
    scene.destroy()
  }
}
