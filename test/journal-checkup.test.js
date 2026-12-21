import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { exampleWithCharges } from '../lib/examples.js'
import { analyze } from '../lib/workspace.js'
import { tradeReview } from '../lib/trade-review.js'
import { wide, slim, slots, measure, level, field, fieldAt, pockets, tall, SEAT, MOST, BACK } from '../app/journal-layout.js'
import { labelLayer } from '../app/journal-labels.js'
import { money, shade, bucketTable, reviewPanel, finding, leak, chipFor, unnamed, inCurrency } from '../app/trade-review.js'
import { trader } from '../app/portfolio-view.js'
import { weekPanel } from '../app/week.js'
import { patternPanel } from '../app/position-review.js'
import { journal } from '../lib/portfolio.js'
import { defaults } from '../lib/proof.js'

const close=(a,b,eps=1e-9)=>assert.ok(Math.abs(a-b)<eps,a+' != '+b)

test('the bucket axis is even: equal slots, equal blocks, centred',()=>{
  for(const form of [wide,slim])for(const n of [3,6]){
    const list=slots(n,form)
    const step=list[1].x-list[0].x
    list.forEach((s,i)=>{close(s.x1-s.x0,step);close(s.w,list[0].w);if(i)close(s.x-list[i-1].x,step)})
    close(list[0].x0,-form.length/2)
    close(list.at(-1).x1,form.length/2)
  }
})

test('the face is only as deep as the deepest loss plus its label room',()=>{
  const lv=level([-80,40,200])
  const size=measure(lv,wide,6,.3)
  close(size.low,80*size.scale)
  close(size.pit,Math.max(.42,size.low+.3))
  close(size.high+size.low,6)
})

test('every loss is a well under an unbroken break-even roof, its bar ending at its value',()=>{
  const size=measure({up:200,down:80},slim,6,.3,.12,.05)
  const values=[-80,40,null,-1,200,0]
  const cut=pockets(values,slim,size),list=slots(6,slim)
  assert.equal(cut.length,2)
  close(cut[0].depth,80*size.scale+SEAT)
  // The roof of break-even stays whole over every well.
  assert.ok(cut.every(p=>p.top===-.05&&p.depth>-p.top))
  // A tiny loss still shows a bar under the roof.
  close(cut[1].depth,.05+.12+SEAT)
  close(tall(-1,size),-(.05+.12))
  close(tall(-80,size),-80*size.scale)
  assert.ok(cut[0].x0<list[0].x-list[0].w/2&&cut[0].x1>list[0].x+list[0].w/2)
  assert.ok(cut.every(p=>p.depth<size.pit),'every well ends above the lip')
})

test('the roof over a well stays thicker than the plinth\'s two bevels, so the face never closes over a well',async()=>{
  const {roofOf,BEVEL}=await import('../app/journal-layout.js')
  // The cap face shrinks the outline by one bevel and grows each hole by one:
  // a roof thinner than both plus a hair makes the two contours cross.
  for(const unit of [20,40,60,80,100,140,200])assert.ok(roofOf(unit)>=2*BEVEL+.015,'unit '+unit+' roof '+roofOf(unit))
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

test('the scrub chip names the bucket, its trades and its money on two short lines',()=>{
  const data=exampleWithCharges(),r=analyze('journal',data),t=tradeReview(r.rows)
  const g=t.timing[1],chip=chipFor('timing',g,g.indices.length)
  // No time zone and no lens title: the chip covers as little of the model as it can.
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

test('the table under the stage uses the model buckets, numbers and signs',()=>{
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
  for(const lens of ['timing','size','costs'])for(const broker of [null,{currency:'USD'}]){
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
  // The week pane: a win is signed as in the table, a rounded zero is neutral on the face too.
  const won=weekPanel({},journal([pos(1,12)]).rows)
  assert.match(won,/<b class="up">\+12\.00<\/b>/)
  assert.match(won,/P&L \+12\.00/)
  const flat=weekPanel({},journal([pos(1,-.004)]).rows)
  assert.doesNotMatch(flat,tinted)
  assert.match(flat,/P&L 0\.00<\/title>/)
  assert.match(flat,/fill="#b6c8bb"/)
  assert.match(flat,/class="week-sign"[^>]*>(?:\d\d )?0</)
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
  assert.equal((html.match(/class="dna-stage"/g)||[]).length,1)
  assert.match(reviewPanel(''),/aria-controls="dna-drawer"/)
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

test('labels never overlap: a clash takes the second place or hides',()=>{
  const node=(w,h)=>({style:{},offsetWidth:w,offsetHeight:h})
  const layer=labelLayer(),a=node(50,18),b=node(50,18),c=node(50,18)
  const at=(x,y)=>out=>{out[0]=x;out[1]=y;out[2]=0;return true}
  layer.add(a,{side:'above',gap:6,at:at(100,100)})
  layer.add(b,{side:'above',gap:6,at:at(120,100),alt:{side:'above',gap:30,at:at(120,100)}})
  layer.add(c,{side:'above',gap:6,at:at(110,100)})
  layer.measure()
  layer.place((x,y,z,out)=>{out[0]=x;out[1]=y;return out},400,400)
  assert.equal(a.style.visibility,'visible')
  assert.equal(b.style.visibility,'visible')
  assert.equal(c.style.visibility,'hidden')
  const A=layer.box(a),B=layer.box(b)
  assert.ok(B.y+B.h<=A.y,'the second label steps one line further out')
  // A label that would leave the stage is hidden, never clipped.
  const edge=labelLayer(),d=node(50,18)
  edge.add(d,{side:'right',gap:8,at:at(380,50)})
  edge.measure()
  edge.place((x,y,z,out)=>{out[0]=x;out[1]=y;return out},400,400)
  assert.equal(d.style.visibility,'hidden')
})

test('the chosen bucket wins a clash: its name and value are placed before a neighbour\'s',async()=>{
  const node=(w,h)=>({style:{},offsetWidth:w,offsetHeight:h})
  const at=(x,y)=>out=>{out[0]=x;out[1]=y;out[2]=0;return true}
  // Two names touching on the lip, as on a landscape phone: the chosen one stays.
  const layer=labelLayer(),first=node(50,20),chosen=node(50,20)
  layer.add(first,{side:'centre',at:at(100,100)})
  layer.add(chosen,{side:'centre',at:at(130,100),lead:()=>true})
  layer.measure()
  layer.place((x,y,z,out)=>{out[0]=x;out[1]=y;return out},400,400)
  assert.equal(chosen.style.visibility,'visible')
  assert.equal(first.style.visibility,'hidden')
  // The wiring leads with the selected bucket's name and value, nobody else's.
  const {wire}=await import('../app/journal-flat.js')
  const added=[],blank=()=>({})
  const targets={pin:blank(),tag:blank(),names:[blank(),blank()],captions:[blank()],values:[blank(),blank()]}
  const s={bars:[{x:0,w:1,h:1,lift:0},{x:2,w:1,h:-1,lift:0}],n:2,selected:1,tray:null,pinned:-1,hovered:null,grow:1,pit:1,known:()=>true}
  wire({add:(n,spec)=>{added.push([n,spec]);return spec}},targets,()=>s)
  const lead=n=>added.find(([m])=>m===n)[1].lead?.()===true
  assert.equal(lead(targets.names[1]),true)
  assert.equal(lead(targets.values[1]),true)
  assert.equal(lead(targets.names[0]),false)
  assert.equal(lead(targets.values[0]),false)
  // Crowded out, a gain's value steps up a line; a loss's moves beside its well,
  // never down onto the bucket names.
  const spec=n=>added.find(([m])=>m===n)[1]
  const lost=spec(targets.values[1]).alt,won=spec(targets.values[0]).alt,out=[0,0,0]
  assert.equal(lost.side(),'right')
  assert.equal(lost.gap,6)
  assert.equal(lost.at(out),true)
  assert.equal(out[0],2+.5+SEAT)
  assert.equal(won.side(),'above')
  assert.equal(won.gap,30)
  // The last gain tries the open corner beside its top; when that leaves the
  // stage too (a phone's edge) it still steps up a line rather than hide.
  const end={bars:[{x:0,w:1,h:-1,lift:0},{x:2,w:1,h:1,lift:0}],n:2,selected:0,pinned:-1,hovered:null,grow:1,pit:1,known:()=>true}
  const more=[]
  wire({add:(n,spec)=>{more.push([n,spec]);return spec}},targets,()=>end)
  const last=more.find(([m])=>m===targets.values[1])[1]
  assert.equal(last.alt.side(),'right')
  const [stepUp,beside]=last.last
  assert.equal(stepUp.side,'above')
  assert.equal(stepUp.gap,30)
  assert.equal(stepUp.at(out),true)
  // Crowded above as well (a short gain beside a tall one), it sits beside its top's corner.
  assert.equal(beside.side,'right')
  assert.equal(beside.at(out),true)
  assert.equal(out[0],2.5)
  const loss=more.find(([m])=>m===targets.values[0])[1].last
  assert.ok(loss.slice(0,2).every(p=>p.at(out)===false),'a loss never steps up onto the plane')
  // A crowded loss tries the left of its well's floor, never above the plane.
  assert.equal(loss[2].side,'left')
  assert.equal(loss[2].at(out),true)
  assert.ok(out[1]<0&&out[0]<-.5)
  // The layer tries that place after the second one.
  const layer2=labelLayer(),p=node(50,18),q=node(50,18)
  layer2.add(p,{side:'above',gap:6,at:at(100,100)})
  layer2.add(q,{side:'above',gap:6,at:at(110,100),alt:{side:'right',gap:6,at:at(380,100)},last:{side:'above',gap:30,at:at(110,100)}})
  layer2.measure()
  layer2.place((x,y,z,o)=>{o[0]=x;o[1]=y;return o},400,400)
  assert.equal(q.style.visibility,'visible')
  assert.ok(layer2.box(q).y+18<=layer2.box(p).y)
})

test('a value under its well has room for its own line above the bucket names',async()=>{
  const {ROOM}=await import('../app/journal-layout.js')
  // Line 20 px, gap 6, the label layer's clearance 2 on each side.
  assert.ok(ROOM>=20+6+2*2,'room '+ROOM)
})


test('the stage sheet leaves the shell its layout and gives phones a landscape layout',()=>{
  const css=readFileSync(new URL('../app/journal-stage.css',import.meta.url),'utf8')
  assert.doesNotMatch(css,/#topbar|#page\b|#heading h1/)
  // :has() on the body restyled the whole page on every label move during a scrub.
  assert.doesNotMatch(css,/:has\(/)
  assert.match(css,/max-height:610px\) and \(orientation:landscape\)/)
  // Between phone and desk the centred bar ran under Explore: there both move apart.
  const tablet=css.slice(css.indexOf('(min-width:700px) and (max-width:1000px)')).split('@media')[0]
  assert.match(tablet,/\.dna-bar \{ left:var\(--gutter\); translate:none/)
  assert.doesNotMatch(css,/--stage-explore-(bottom|right)/,'the 3D button lives in the bar, not over the stage')
  assert.doesNotMatch(css,/cursor:grab/)
  // The empty content keeps the first screen, so the footer does not paint at the top and jump.
  assert.match(css,/#content:empty \{ min-height:100svh \}/)
})

test('break-even is named on the plinth face where no well cuts it, at the right end when it can be',async()=>{
  const {zeroAt,side}=await import('../app/journal-layout.js')
  const size=measure({up:220,down:80},wide,6,.3,.12,.05)
  // The example: the last bucket gains, so the name ends at the plinth's right end.
  const at=zeroAt([-8.66,-78.94,216,219,180,80],wide,size,1)
  close(at.x,side(wide)-.12)
  assert.equal(at.side,'left')
  // Every free run is the face between the wells: the name never crosses one.
  const values=[200,-80,30,-5,-40,-60],narrow=measure({up:200,down:80},slim,6,.3,.12,.05)
  const spot=zeroAt(values,slim,narrow,1.1)
  const wells=pockets(values,slim,narrow)
  assert.ok(spot,'a run wide enough exists')
  assert.ok(wells.every(p=>spot.x<=p.x0-.04||spot.x-1.1>=p.x1+.04),'clear of every well')
  // No run on the face but nothing stands at the right end: the name sits on
  // the plinth's top edge there, above the face, never over a well.
  const top=zeroAt([-1,-1,-1,-1,-1,-1],slim,narrow,1.1)
  assert.equal(top.above,true)
  close(top.x,side(slim)-.12)
  // A gain at the right end and no run on the face: no name rather than one over a well or a bar.
  assert.equal(zeroAt([-1,-1,-1,-1,-1,1],slim,narrow,3),null)
  assert.equal(zeroAt([-1,-1,-1,-1,-1,-1],slim,narrow,3).above,true)
  assert.equal(at.above,undefined)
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

test('the line under the headline carries the selected bucket\'s won and lost totals, so all three move together',async()=>{
  const {lineFor}=await import('../app/trade-review.js')
  const t=tradeReview(analyze('journal',exampleWithCharges()).rows)
  const text=html=>html.replace(/<[^>]+>/g,'')
  assert.equal(text(lineFor('timing',t.timing[1],true,true)),'04:00–08:00 UTC entries lose most+436.96 won · -515.90 lost Small sample')
  // Another bucket: its own totals, never the finding's.
  const other=text(lineFor('timing',t.timing[3],false,true))
  assert.match(other,new RegExp(money(t.timing[3].positive).replace('+','\\+')+' won · '+money(t.timing[3].negative)+' lost'))
  assert.doesNotMatch(other,/436\.96|515\.90|lose most/)
  assert.match(text(lineFor('size',t.size[2],true,true)),/ saved · .* given up/)
  // A row that adds up to nothing is not printed: commission credits nobody.
  const costs=text(lineFor('costs',t.costs[0],true,true))
  assert.match(costs,/-112\.70 charged/)
  assert.doesNotMatch(costs,/credited/)
  // A bucket with no trades has no totals to give.
  assert.doesNotMatch(text(lineFor('timing',{...t.timing[1],value:null,indices:[]},false,true)),/won/)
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

test('the lens tabs are plain names: no finding printed in them, and the scrub needs no floating chip',async()=>{
  assert.doesNotMatch(reviewPanel(''),/dna-leak/)
  const {scrubbing}=await import('../app/journal-flat.js')
  const s=scrubbing({count:()=>6,current:()=>1,select(){},quiet(){},label:()=>'Entry window',read:()=>({what:'x'})},()=>{},()=>{},()=>null)
  assert.equal('read' in s,false)
})

test('every bucket is solid clay at its true value; the chosen one steps forward under its light',()=>{
  const scene=readFileSync(new URL('../app/journal-scene.js',import.meta.url),'utf8')
  assert.doesNotMatch(scene,/ghost|glass|SheetMaterial/i)
  const css=readFileSync(new URL('../app/journal-stage.css',import.meta.url),'utf8')
  assert.doesNotMatch(css,/\.dna-col\.gain \{ fill:#e2eee9/)
  assert.doesNotMatch(css,/\.dna-held \.dna-value/)
})

test('labels keep a clear space from their neighbours, not a hairline',()=>{
  const node=(w,h)=>({style:{},offsetWidth:w,offsetHeight:h})
  const at=(x,y)=>out=>{out[0]=x;out[1]=y;out[2]=0;return true}
  const layer=labelLayer(),a=node(50,18),b=node(50,18)
  layer.add(a,{side:'above',gap:6,space:6,at:at(100,100)})
  layer.add(b,{side:'above',gap:6,space:6,at:at(154,100),alt:{side:'above',gap:30,at:at(154,100)}})
  layer.measure()
  layer.place((x,y,z,out)=>{out[0]=x;out[1]=y;return out},400,400)
  assert.ok(layer.box(b).y+18<=layer.box(a).y,'four pixels apart is a clash: the second steps up')
})

test('the value scale names round levels only, in the same label layer as the values; break-even has its own name',async()=>{
  const {levelMarks}=await import('../app/journal-flat.js')
  const {side}=await import('../app/journal-layout.js')
  const data={values:[-8,-79,216,219,180,80],level:{up:219,down:79}},size=measure(data.level,wide,6)
  for(const narrow of [false,true]){
    const marks=levelMarks(data,size,narrow?slim:wide,narrow)
    assert.ok(marks.every(m=>m.v!==0),'zero is not a level label')
    assert.deepEqual(marks.filter(m=>m.v>0).map(m=>m.text),['+100','+200'])
    for(const m of marks)close(m.at[1],m.v*size.scale)
  }
  // On a desk the levels and break-even stand just past the wall's right
  // end, on their lines, where no bar can stand over them.
  const {zeroMark}=await import('../app/journal-flat.js')
  const desk=levelMarks(data,size,wide,false)
  assert.ok(desk.every(m=>m.side==='right'&&m.at[0]>=side(wide)))
  const zero=zeroMark(data,wide,false)
  assert.ok(zero.side==='right'&&zero.at[0]>=side(wide)&&zero.at[1]===0)
  // In the hand a level the first bar would stand in front of is left unnamed.
  const tall=levelMarks({values:[210,-79,216,219,180,80],level:{up:219,down:79}},measure({up:219,down:79},slim,6),slim,true)
  assert.equal(tall.length,0)
  // No level is named above the tallest gain's own height.
  assert.ok(desk.every(m=>m.v*size.scale<=size.high+1e-9))
})

test('every level line runs across the whole wall, so losing buckets read against the same scale',async()=>{
  const {ruleSpans}=await import('../app/journal-flat.js')
  const {side}=await import('../app/journal-layout.js')
  const data={values:[-8,-79,216,219,180,80],level:{up:219,down:79}},size=measure(data.level,wide,6),list=slots(6,wide)
  const desk=ruleSpans(data,size,wide)
  assert.deepEqual(desk.map(r=>Math.round(r.y/size.scale)),[100,200])
  for(const form of [wide,slim])for(const r of ruleSpans(data,measure(data.level,form,6),form)){close(r.x0,-side(form));close(r.x1,side(form))}
  assert.equal(list.length,6)
})

test('small fixes: one position is singular, a zero drawdown is not red, the example says it is an example',()=>{
  const pos=(i,net)=>({id:String(i),symbol:'XAUUSD',open:i*3600000,t:i*3600000+2000,net,lots:1,hasStop:true,charges:{commission:-1,fee:null,swap:.5}})
  assert.doesNotMatch(weekPanel({},journal([pos(1,12)]).rows),/\b1 positions\b/)
  const data=exampleWithCharges(),r=analyze('journal',data)
  const html=trader({data,view:'journal',journalMode:'week',controls:{costs:defaults},page:0,review:null},{...r,drawdown:0})
  assert.match(html,/<span>Max drawdown<\/span><div class="metric-number "><strong>0\.00<\/strong>/)
  assert.doesNotMatch(html,/in the file/,'the bundled example is not a file')
})

test('a crowded loss value never moves onto a neighbouring well: it steps a line down instead',async()=>{
  const {wire}=await import('../app/journal-flat.js')
  const added=[],node=()=>({})
  const targets={pin:node(),tag:node(),names:[],values:[node(),node(),node()],totals:[],worst:[]}
  const s={bars:[{x:-1,w:.8,h:-.5},{x:0,w:.8,h:-2},{x:1,w:.8,h:-.3}],n:3,pockets:[.6,2.1,.4],selected:-1,hovered:null,pinned:-1,grow:1,unit:40,known:()=>true}
  wire({add:(n,spec)=>{added.push([n,spec]);return spec}},targets,()=>s)
  const alt=k=>added.find(([m])=>m===targets.values[k])[1].alt
  // Beside the shallow well stands a deeper one: down, never onto it.
  assert.equal(alt(0).side(),'below')
  assert.ok(alt(0).gap>20)
  // Beside the deep well stands a shallow one: its floor's corner is open face.
  assert.equal(alt(1).side(),'right')
  assert.equal(alt(1).gap,6)
  // A crowded gain stays over its own column, a line up, even beside a lower
  // neighbour: a corner there would sit over the neighbour's own value. Only
  // the last gain, with open plinth to its right, takes the corner.
  s.bars=[{x:-1,w:.8,h:3},{x:0,w:.8,h:1},{x:1,w:.8,h:2}];s.pockets=[]
  assert.equal(alt(0).side(),'above')
  assert.ok(alt(0).gap>20)
  assert.equal(alt(2).side(),'right')
})

test('the selected bucket keeps its value on the model',async()=>{
  const {wire}=await import('../app/journal-flat.js')
  const added=[]
  const layer={add:(node,spec)=>added.push([node,spec])}
  const node=()=>({})
  const targets={pin:node(),tag:node(),names:[node(),node()],captions:[node(),node()],values:[node(),node()]}
  const s={bars:[{x:0,w:1,h:1,lift:.1},{x:2,w:1,h:-1,lift:0}],n:2,selected:0,tray:null,pinned:-1,hovered:null,grow:1,pit:1,known:()=>true}
  wire(layer,targets,()=>s)
  const out=[0,0,0]
  const value=added.find(([n])=>n===targets.values[0])[1]
  assert.equal(value.at(out),true,'the selected bar shows its own number')
})

test('every window stands its own trades on the wall top, one bar per trade at its true size, largest at the back',async()=>{
  const {splitOf}=await import('../app/trade-review.js')
  const data=exampleWithCharges(),r=analyze('journal',data),t=tradeReview(r.rows)
  for(const lens of ['timing','size','costs']){
    const groups=t[lens],{splits,sorted}=splitOf(lens,groups,r.rows)
    const values=groups.map(g=>g.value),lv=level(values,splits)
    for(const form of [wide,slim]){
      const size=measure(lv,form,6,.3,.05,.05),f=field(splits,form,size)
      const lanes=slots(groups.length,form)
      groups.forEach((g,i)=>{
        assert.equal(sorted[i].length,g.indices.length)
        const won=f.bars.filter(b=>b.i===i&&b.row===1),lost=f.bars.filter(b=>b.i===i&&b.row===-1)
        // Every trade of the window is drawn, on the side its sign puts it.
        assert.equal(won.length+lost.length,Math.min(MOST,splits[i].up.length)+Math.min(MOST,splits[i].down.length))
        if(splits[i].up.length<=MOST)close(won.reduce((a,b)=>a+b.v,0),g.positive,1e-6)
        if(splits[i].down.length<=MOST)close(lost.reduce((a,b)=>a+b.v,0),g.negative,1e-6)
        for(const b of [...won,...lost]){
          // Height is the trade's own amount on the front's scale.
          close(b.h,Math.abs(b.v)>=.005?Math.max(Math.abs(b.v)*size.scale,size.least):0)
          assert.ok(b.z-b.d/2>=f.back-1e-9&&b.z+b.d/2<=BACK+1e-9,'on the wall top')
        }
        for(const row of [won,lost])for(let k=1;k<row.length;k++){
          // Largest at the back: the next trade forward is never larger.
          assert.ok(row[k].z>row[k-1].z)
          assert.ok(Math.abs(row[k].v)<=Math.abs(row[k-1].v)+1e-12)
        }
        // Won stands left of the window's centre, lost right of it, both inside its slot.
        for(const b of won)assert.ok(b.x+b.w/2<lanes[i].x&&b.x-b.w/2>lanes[i].x0)
        for(const b of lost)assert.ok(b.x-b.w/2>lanes[i].x&&b.x+b.w/2<lanes[i].x1)
      })
      // The wall is as deep as the longest row, no more.
      const deep=Math.max(...splits.map(s=>Math.min(MOST,Math.max(s.up.length,s.down.length))))
      assert.equal(f.deep,deep)
      // The tallest trade on the wall is the largest of the lens, on the same scale.
      close(Math.max(...f.bars.map(b=>b.h)),Math.max(lv.most*size.scale,size.least))
    }
  }
})

test('a row longer than the wall shows its largest trades and says how many it holds',()=>{
  const up=Array.from({length:40},(_,i)=>40-i),split={up,upAt:up.map((_,i)=>i),down:[-3],downAt:[40]}
  const size=measure({up:1,down:1,most:40},wide,6),f=field([split],wide,size)
  assert.equal(f.bars.filter(b=>b.row===1).length,MOST)
  assert.deepEqual(f.counts[0],{up:40,down:1})
  assert.equal(Math.min(...f.bars.filter(b=>b.row===1).map(b=>b.v)),40-MOST+1)
})

test('a ray picks the trade it meets first, and nothing between the bars',()=>{
  const split={up:[50,20],upAt:[0,2],down:[-30],downAt:[1]}
  const size=measure({up:50,down:30,most:50},wide,6),f=field([split,split],wide,size)
  const b=f.bars.find(x=>x.i===1&&x.row===-1)
  // Straight down onto its top.
  assert.equal(f.bars[fieldAt(f,size,{x:b.x,y:50,z:b.z},{x:0,y:-1,z:0})],b)
  // From the front, level with the bars: the front one wins over the one behind it.
  const won=f.bars.filter(x=>x.i===0&&x.row===1),front=won.reduce((a,c)=>c.z>a.z?c:a)
  const y=size.shelf+front.h/2
  assert.equal(f.bars[fieldAt(f,size,{x:front.x,y,z:20},{x:0,y:0,z:-1})],front)
  // Between the two rows of a window: nothing.
  const lane=slots(2,wide)[0]
  assert.equal(fieldAt(f,size,{x:lane.x,y:50,z:front.z},{x:0,y:-1,z:0}),-1)
})

test('at rest every front bar keeps its order on screen: perspective never makes a smaller value look larger',async()=>{
  const {REST,side}=await import('../app/journal-layout.js')
  const values=[-8.66,-78.94,216.66,219.38,180.87,80.13]
  for(const form of [wide,slim]){
    const size=measure({up:219.38,down:78.94,most:144},form,6),lanes=slots(6,form),e=REST(form)
    // A pinhole on the model's axis at the rest elevation, with the stage's 17 degree
    // lens, no farther than it must be to fit the plinth's width on a wide screen.
    const dist=side(form)/(Math.tan(8.5*Math.PI/180)*(form.narrow?.6:1.6)),cy=Math.sin(e)*dist,cz=Math.cos(e)*dist
    const screen=(x,y,z)=>{const dy=y-cy,dz=z-cz,depth=-(dy*Math.sin(e)+dz*Math.cos(e)),up=dy*Math.cos(e)-dz*Math.sin(e);return [x/depth,up/depth]}
    // A gain's face is at FACE, a loss's at the well's front.
    const span=(v,x)=>{const h=tall(v,size),z=v>0?.39:.5,[,a]=screen(x,0,z),[,b]=screen(x,h,z);return Math.abs(b-a)}
    const spans=values.map((v,i)=>span(v,lanes[i].x))
    for(let i=0;i<6;i++)for(let j=0;j<6;j++)if(Math.abs(values[i])>Math.abs(values[j]))assert.ok(spans[i]>spans[j],form.length+': '+values[i]+' vs '+values[j])
    // The lens magnifies what stands above break-even a little against what hangs below it:
    // any two buckets whose amounts differ by 8% or more keep their order, gain against loss included.
    for(const a of [20,60,140,219])for(const sign of [1,-1]){const b=-sign*a*1.08;assert.ok(span(b,lanes[0].x)>span(sign*a,lanes[5].x),form.length+': '+b+' vs '+sign*a)}
    assert.ok(e>=.2&&e<=.5,'the rest pose looks down onto the wall top')
  }
})

test('the depth ticks name trade ranks from the back of the wall',async()=>{
  const {ranks}=await import('../app/journal-layout.js')
  assert.deepEqual(ranks(22).map(r=>[r.k,r.text]),[[0,'largest'],[4,'5th'],[9,'10th'],[14,'15th'],[19,'20th']])
  assert.deepEqual(ranks(3).map(r=>r.text),['largest'])
  assert.deepEqual(ranks(7).map(r=>r.text),['largest','5th'])
})

test('opened in 3D the model still fits under the headline, and no label goes behind it',async()=>{
  const {claims}=await import('../app/journal-flat.js')
  const rect=(x,y,w,h)=>({getBoundingClientRect:()=>({left:x,top:y,width:w,height:h})})
  const host=rect(0,0,1440,930),readout={getBoundingClientRect:()=>({left:40,top:150,width:420,height:150})}
  for(const narrow of [false,true]){
    const c=claims(host,{readout,bar:null,head:null},narrow,true)
    // In the hand under the headline; on a desk beside it.
    if(narrow)assert.ok(c.inset.top>=300+10,'top '+c.inset.top)
    else assert.ok(c.inset.left>=460+10,'left '+c.inset.left)
    assert.ok(c.keep.some(b=>b&&b.y===150&&b.h===150),'the headline is claimed')
  }
  // Without a headline on screen the opened model keeps its own margin.
  assert.equal(claims(host,{readout:rect(0,0,0,0)},true,true).inset.top,118)
  assert.equal(claims(host,{readout:rect(0,0,0,0)},false,true).inset.left,40)
})
