import test from 'node:test'
import assert from 'node:assert/strict'
import { exampleWithCharges } from '../lib/examples.js'
import { analyze } from '../lib/workspace.js'
import { tradeReview } from '../lib/trade-review.js'
import { bucketChart, tradeRows } from '../app/review-chart.js'
import { money, shade, bucketTable, reviewPanel, finding, leak, chipFor, unnamed, inCurrency } from '../app/trade-review.js'
import { trader } from '../app/portfolio-view.js'
import { weekPanel } from '../app/week.js'
import { patternPanel } from '../app/position-review.js'
import { journal } from '../lib/portfolio.js'
import { defaults } from '../lib/proof.js'

const close=(a,b,eps=1e-9)=>assert.ok(Math.abs(a-b)<eps,a+' != '+b)

test('the bucket\'s own trades stand in two rows on one scale, each ending at its total',()=>{
  const trades=list=>list.map((v,k)=>({v,k,name:'T'+k}))
  const [won,lost]=tradeRows([{tone:'gain',trades:trades([300,120,60])},{tone:'loss',trades:trades([-500,-250,-200,-2,-1])}],760,12)
  // The longer row takes the full width; the shorter one keeps the same scale.
  assert.equal(Math.round(lost.end),Math.round(760*953/953))
  assert.ok(Math.abs(won.end-760*480/953)<1e-9)
  // Trades too small to touch share the last piece, which says how many it holds.
  assert.deepEqual(lost.tiles.map(t=>t.k),[0,1,2,-1])
  assert.equal(lost.tiles.at(-1).more,2)
  for(const row of [won,lost]){
    row.tiles.reduce((x,t)=>{assert.ok(Math.abs(t.x-x)<1e-9,'no gap between trades');return x+t.wide},0)
    assert.ok(Math.abs(row.tiles.reduce((x,t)=>x+t.wide,0)-row.end)<1e-9)
  }
  assert.deepEqual(tradeRows([{tone:'gain',trades:[]},{tone:'loss',trades:[]}],760,12).map(r=>[r.tiles.length,r.end]),[[0,0],[0,0]])
})

test('every bucket is drawn to one zero line with its own signed value, and only the chosen one is marked',t=>{
  const was=globalThis.ResizeObserver
  globalThis.ResizeObserver=class{observe(){}disconnect(){}}
  t.after(()=>{globalThis.ResizeObserver=was})
  const svg={innerHTML:''},attrs={}
  const host=Object.assign(new EventTarget(),{dataset:{},style:{},tabIndex:-1,clientWidth:800,clientHeight:320,classList:{add(){},remove(){}},
    setAttribute(k,v){attrs[k]=v},removeAttribute(){},querySelector:()=>svg,ownerDocument:{defaultView:{requestAnimationFrame(){}}}})
  const values=[180.87,-78.94,null],chart=bucketChart(host,{select(){},quiet(){}})
  chart.set({names:['00–04','04–08','08–12'],notes:['21 trades','22 trades','0 trades'],values,texts:values.map(money),tones:['gain','loss','flat'],selected:1,label:'Entry window, time',said:'04:00–08:00 · 22 trades, -78.94'})
  for(const word of ['+180.87','-78.94','04–08','22 trades'])assert.ok(svg.innerHTML.includes(word),word)
  assert.equal((svg.innerHTML.match(/class="zero"/g)||[]).length,1)
  assert.doesNotMatch(svg.innerHTML,/NaN|undefined|Infinity/)
  assert.equal(attrs['aria-valuetext'],'04:00–08:00 · 22 trades, -78.94')
  chart.destroy()
})

test('each lens opens on its finding and its tab says the leak in one figure',()=>{
  const data=exampleWithCharges(),r=analyze('journal',data),t=tradeReview(r.rows)
  const timing=finding('timing',t.timing,t.initial.timing)
  assert.equal(timing,1)
  assert.equal(leak('timing',t.timing[timing]).text,money(t.timing[1].value))
  // Every cap would cost money in this file: size opens on the usual model and says so.
  const size=finding('size',t.size,t.initial.size)
  assert.equal(size,t.initial.size)
  assert.equal(leak('size',t.size[size]).text,'no leak')
  const costs=finding('costs',t.costs,t.initial.costs)
  assert.equal(t.costs[costs].label,'Commission')
  assert.equal(leak('costs',t.costs[costs]).tone,'loss')
  // A cap that would have saved money is the size finding.
  const saved=[{value:-5},{value:12},{value:30},{value:null}]
  assert.equal(finding('size',saved,0),2)
  assert.equal(leak('size',saved[2]).tone,'gain')
  assert.equal(leak('costs',{value:null}).text,'no data')
})

test('the spoken reading names the bucket, its trades and its money',()=>{
  const data=exampleWithCharges(),r=analyze('journal',data),t=tradeReview(r.rows)
  const g=t.timing[1],chip=chipFor('timing',g,g.indices.length)
  // No time zone and no lens title: the reading stays short.
  assert.equal(chip.what,'04:00–08:00 · 22 trades')
  assert.equal(chip.value,money(g.value))
  assert.equal(chip.sign,g.value)
  assert.match(chipFor('size',t.size[2],11).what,/^1\.5× cap · 11 trades$/)
  assert.equal(chipFor('costs',{label:'Fees',value:null},0).value,'no data')
  assert.equal(chipFor('timing',null,0),null)
})

test('sign and shade agree at every boundary: no red zero, no unsigned gain',()=>{
  for(const n of [-1,-.006,-.005,-.0049,-.004,0,.004,.0049,.005,.006,1,609.44]){
    const text=money(n),tone=shade(n)
    assert.equal(text.startsWith('-'),tone==='negative',n+' → '+text+' '+tone)
    assert.equal(text.startsWith('+'),tone==='positive',n+' → '+text+' '+tone)
  }
  assert.equal(money(-.004),'0.00')
  assert.equal(money(609.44),'+609.44')
})

test('the table under the chart uses the same buckets, numbers and signs',()=>{
  const data=exampleWithCharges(),r=analyze('journal',data),t=tradeReview(r.rows)
  const html=bucketTable('timing',t.timing,1)
  assert.equal((html.match(/<tr/g)||[]).length-1,6)
  for(const g of t.timing){
    assert.ok(html.includes(g.label.replace(' – ','–').replace(' UTC','')),g.label)
    assert.ok(html.includes('>'+money(g.value)+'</b>'),g.label)
  }
  assert.match(html,/<tr class="now">\s*<td>04:00–08:00/)
  // The old table summed 8-hour windows that no block showed.
  assert.doesNotMatch(html,/08:00 – 16:00|00:00 – 08:00/)
})

test('the table gives the average result per trade of each bucket, for every lens and both sources',()=>{
  const data=exampleWithCharges(),r=analyze('journal',data),t=tradeReview(r.rows)
  const cells=row=>[...row.matchAll(/<t[dh][^>]*>(.*?)<\/t[dh]>/g)].map(m=>m[1])
  for(const lens of ['timing','size','costs','stop'])for(const broker of [null,{currency:'USD'}]){
    const [head,...body]=bucketTable(lens,t[lens],-1,broker).match(/<tr[^>]*>.*?<\/tr>/g)
    const at=cells(head).findIndex(h=>h.startsWith('Avg.'))
    assert.ok(at>0,lens+' has an average column')
    if(lens==='timing')assert.equal(cells(head)[at],broker?'Avg. P&L':'Avg. net')
    assert.equal(body.length,t[lens].length)
    t[lens].forEach((g,i)=>{
      const n=g.indices.length,shown=cells(body[i])[at]
      if(!n||g.value===null)return assert.equal(shown,'–',lens+' '+g.label)
      assert.equal(shown,money(g.value/n))
      const avg=Number(shown.replace(/[+,]/g,''))
      assert.ok(Math.abs(avg*n-g.value)<=.005*n+1e-9,lens+' '+g.label+': '+avg+' × '+n+' != '+g.value)
    })
  }
  // An empty window has no average.
  assert.match(bucketTable('timing',[{label:'00:00 – 04:00 UTC',short:'00',indices:[],value:null,positive:0,negative:0}]),/<td>0<\/td><td>–<\/td><td>–<\/td><td>–<\/td>/)
})

test('a result reads the same in every pane, and a value that prints as zero is never red or green',()=>{
  for(const n of [Infinity,-Infinity,NaN]){assert.equal(money(n),'–');assert.equal(shade(n),'')}
  const tinted=/class="[^"]*\b(?:up|down|negative|positive)\b[^"]*">(?:<strong>)?[+-]?0\.00</
  const data=exampleWithCharges(),base=analyze('journal',data),last=base.rows.length-1
  for(const n of [-.004,.003]){
    const r={...base,net:n,rows:base.rows.map((x,i)=>i===last?{...x,net:n}:x)}
    for(const journalMode of ['review','week']){
      const html=trader({data,view:'journal',journalMode,controls:{costs:defaults},page:0,review:null},r)
      assert.match(html,/<div class="metric-number "><strong>0\.00<\/strong>/,n+' metric')
      assert.doesNotMatch(html,tinted,n+' '+journalMode)
    }
  }
  const pos=(i,net)=>({id:String(i),symbol:'XAUUSD',open:i*3600000,t:i*3600000+2000,net,lots:1,hasStop:true,charges:{commission:-1,fee:null,swap:.5}})
  // The week pane: a win is signed as in the table, a rounded zero is neutral in the grid too.
  const won=weekPanel({},journal([pos(1,12)]).rows)
  assert.match(won,/<b class="up">\+12\.00<\/b>/)
  assert.match(won,/P&L \+12\.00/)
  const flat=weekPanel({},journal([pos(1,-.004)]).rows)
  assert.doesNotMatch(flat,tinted)
  assert.match(flat,/<button[^>]* class=""[^>]*P&L 0\.00"[^>]*><b>0<\/b>/)
  // The position dialog: the same signs for the last close, the result and its charges.
  const items=Array.from({length:12},(_,i)=>pos(i,-1))
  items[10].net=-.004
  items[11].net=12
  const dialog=patternPanel({pattern:'all',record:11},journal(items))
  assert.match(dialog,/<strong class="up">\+12\.00<\/strong>/)
  assert.match(dialog,/<strong class="">0\.00<\/strong>/)
  assert.match(dialog,/commission -1\.00 · swap \+0\.50/)
  assert.match(dialog,/lots · \+12\.00"/)
  assert.doesNotMatch(dialog,tinted)
})

test('the journal page signs every amount the same way as the Checkup',()=>{
  const data=exampleWithCharges(),r=analyze('journal',data)
  const ctx={data,view:'journal',journalMode:'review',controls:{costs:defaults},page:0,review:null}
  const html=trader(ctx,r)
  assert.match(html,/\+609\.44/)
  assert.doesNotMatch(html,/undefined|NaN|Infinity/)
  assert.doesNotMatch(html,/\b1 positions\b|How to read|dna-down/)
  assert.equal((html.match(/<section class="ck" /g)||[]).length,1)
  // The trades behind a bucket stand beside it, named by the section's own heading.
  assert.match(reviewPanel(''),/<section class="ck-side" aria-labelledby="ck-title">/)
})

test('a file without a currency is never captioned with one, and each place says so the same way',()=>{
  const data=exampleWithCharges(),r=analyze('journal',data)
  const page=(d,journalMode)=>trader({data:d,view:'journal',journalMode,controls:{costs:defaults},page:0,review:null},r)
  const file={...data,demo:false}
  assert.equal(inCurrency(null),unnamed+'.')
  assert.equal(inCurrency(null,true),'Example amounts, no currency.')
  for(const mode of ['review','week']){
    const html=page(file,mode)
    assert.doesNotMatch(html,/account currency/i,mode)
    assert.ok(html.includes('<small>'+unnamed+'</small>'),mode+': the net metric')
    assert.ok(page(data,mode).includes('<small>Example amounts, no currency</small>'),mode+': the example says what it is')
  }
  assert.ok(page(file,'week').includes(' · '+unnamed.toLowerCase()+'</span>'),'the week pane')
  // Settled deals always name their currency: that path is unchanged.
  const broker={currency:'USD',system:'hedging',from:0,to:7*86400000,pending:0}
  assert.equal(inCurrency(broker),'All amounts in USD.')
  const deals=page({...data,broker},'week')
  assert.ok(deals.includes('<small>USD</small>'))
  assert.ok(deals.includes(' · account currency</span>'))
  assert.ok(!deals.includes(unnamed))
})


test('the headline reads the selected bucket, scoped, and the account total sits under it',async()=>{
  const {heroFor,overall}=await import('../app/trade-review.js')
  const data=exampleWithCharges(),r=analyze('journal',data),t=tradeReview(r.rows)
  assert.deepEqual(heroFor('timing',t.timing[1]),{figure:'-78.94',scope:'04–08 net',tone:'negative'})
  assert.deepEqual(heroFor('timing',t.timing[2]),{figure:'+216.66',scope:'08–12 net',tone:'positive'})
  assert.equal(heroFor('size',t.size[2]).scope,'1.5× cap')
  assert.equal(heroFor('costs',t.costs[0]).scope,'Commission')
  assert.equal(heroFor('timing',t.timing[1],{currency:'USD'}).scope,'04–08 net · USD')
  assert.equal(heroFor('timing',{...t.timing[1],value:null}).figure,'–')
  assert.equal(overall(r.net),'Overall <b class="tone" data-tone="gain">+609.44</b>')
  assert.equal(overall(-.004),'Overall <b class="tone" data-tone="flat">0.00</b>')
})

test('the charges finding names the costliest charge and its trades; the amount is the headline\'s and the bar\'s, not said a third time',async()=>{
  const {phrase}=await import('../app/trade-review.js')
  const t=tradeReview(analyze('journal',exampleWithCharges()).rows)
  const line=phrase('costs',t.costs[0],true)
  assert.equal(line.replace(/<[^>]+>/g,''),'Simulated Commission cost most, on 128 trades')
  assert.doesNotMatch(line,/112\.70/)
  // No charge that cost money: the line says so, never "cost most".
  assert.equal(phrase('costs',{...t.costs[2],value:.24},false).replace(/<[^>]+>/g,''),'No charge type cost money')
  // The size finding says which way the cap moves net; its amount is the headline's and the bar's.
  const size=phrase('size',t.size[2],true)
  assert.equal(size.replace(/<[^>]+>/g,''),'Model Capping 11 trades at 1.5× your usual size lowers net')
  assert.doesNotMatch(size,/42\.28/)
  assert.match(phrase('size',{...t.size[2],value:12},true),/raises net$/)
  assert.match(phrase('size',{...t.size[2],value:0},true),/changes nothing$/)
})

test('small fixes: one position is singular, a zero drawdown is not red, the example says it is an example',()=>{
  const pos=(i,net)=>({id:String(i),symbol:'XAUUSD',open:i*3600000,t:i*3600000+2000,net,lots:1,hasStop:true,charges:{commission:-1,fee:null,swap:.5}})
  assert.doesNotMatch(weekPanel({},journal([pos(1,12)]).rows),/\b1 positions\b/)
  const data=exampleWithCharges(),r=analyze('journal',data)
  const html=trader({data,view:'journal',journalMode:'week',controls:{costs:defaults},page:0,review:null},{...r,drawdown:0})
  assert.match(html,/<span>Max drawdown<\/span><div class="metric-number "><strong>0\.00<\/strong>/)
  assert.doesNotMatch(html,/in the file/,'the bundled example is not a file')
})
