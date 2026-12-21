import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { exampleWithCharges } from '../lib/examples.js'
import { analyze } from '../lib/workspace.js'
import { tradeReview } from '../lib/trade-review.js'
import { wide, slim, slots, measure, level, tray, tileAt, rows, pockets, tall, SEAT } from '../app/journal-layout.js'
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
  const lv=level([-80,40,200],[{up:10,down:90},{up:60,down:20},{up:220,down:20}])
  const size=measure(lv,wide,6,.3)
  close(size.low,80*size.scale)
  close(size.pit,Math.max(.42,size.low+.3))
  close(size.high+size.low,6)
})

test('each tray row ends at its total, also when the smallest trades share a tile',()=>{
  const up=Array.from({length:120},(_,i)=>120-i),down=[-50,-30,-5]
  const split={up,upAt:up.map((_,i)=>i),down,downAt:down.map((_,i)=>120+i)}
  const total=up.reduce((a,b)=>a+b,0)
  const size=measure({up:1,down:1},wide,4)
  // A trade shorter than a tenth of a unit is too short to see: it joins the rest.
  const t=tray(split,wide,size,.1)
  close(t.ends.win-t.start,total*t.per,1e-6)
  close(t.ends.loss-t.start,85*t.per,1e-6)
  // Trades too short to see share one paler tile at their summed length, never picked:
  // a comb of hairline ribs would shimmer and read as noise.
  const rest=t.tiles.filter(tile=>tile.fine)
  assert.ok(rest.length>0&&rest.every(tile=>tile.at<0))
  for(const row of [1,-1])assert.ok(t.tiles.filter(tile=>tile.row===row&&tile.fine).length<=1,'one merged tile per row')
  const r=rows(size),rib=rest.find(tile=>tile.row===1)
  assert.equal(tileAt(t,(rib.x0+rib.x1)/2,r.win),-1)
  for(const tile of t.tiles.filter(tile=>tile.at>=0))assert.ok(Math.abs(tile.v)*t.per>=.1)
  // A row holds at most 90 tiles: the smallest trades past that share the last one.
  assert.ok(tray(split,wide,size,0,90).tiles.filter(tile=>tile.row===1).length<=90)
  assert.equal(tray(split,wide,size,0,200).tiles.filter(tile=>tile.row===1).length,120)
  // Room kept past the rows for their totals shortens the longer row, never past half the tray.
  const kept=tray(split,slim,measure({up:1,down:1},slim,4),0,90,2)
  assert.ok(Math.max(kept.ends.win,kept.ends.loss)<=kept.end-2+1e-9)
  assert.ok(Math.max(kept.ends.win,kept.ends.loss)-kept.start>=(kept.end-kept.start)*.5-1e-9)
})

test('the longer row takes the tray share from its left edge, the shorter one the same scale',()=>{
  const split={up:[30,20],upAt:[0,1],down:[-60,-40],downAt:[2,3]}
  for(const form of [wide,slim]){
    const size=measure({up:1,down:1},form,4)
    const t=tray(split,form,size)
    close(t.start,-form.length/2+.14)
    close(t.ends.loss-t.start,(form.length-.28)*form.tray)
    close(t.ends.win-t.start,(t.ends.loss-t.start)/2)
    assert.ok(t.end>=Math.max(t.ends.win,t.ends.loss)-1e-9,'the rows end inside the tray')
  }
  // A trade long enough to touch keeps its rank, so a tap names it.
  const one=tray({up:[50,1],upAt:[7,9],down:[],downAt:[]},wide,measure({up:1,down:1},wide,4),.4)
  assert.deepEqual(one.tiles.map(tile=>tile.at),[7,-1])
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
  assert.match(tablet,/\.stage-explore \{ width:44px/)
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

test('each tray row leaves room past its end for its own total',async()=>{
  for(const form of [wide,slim])assert.ok(form.tray<=.8,'the longer row stops short of the tray end')
  const {wire}=await import('../app/journal-flat.js')
  const added=[],node=()=>({})
  const targets={pin:node(),tag:node(),names:[],captions:[],values:[],totals:[node(),node()],zero:node()}
  const size=measure({up:1,down:1},wide,4)
  const t=tray({up:[30,20],upAt:[0,1],down:[-60,-40],downAt:[2,3]},wide,size)
  const s={bars:[],n:0,selected:0,tray:t,pinned:-1,hovered:null,grow:1,pit:size.pit,size,unit:90,data:{values:[-50]},known:()=>true}
  wire({add:(n,spec)=>{added.push([n,spec]);return {...spec,w:80,h:16}}},targets,()=>s)
  const out=[0,0,0],spec=n=>added.find(([m])=>m===n)[1]
  assert.equal(spec(targets.totals[0]).at(out),true)
  assert.ok(out[0]>t.ends.win&&Math.abs(out[1]-t.rows.win)<1e-9,'the won total starts past the won row')
  assert.equal(spec(targets.totals[1]).at(out),true)
  assert.ok(out[0]>t.ends.loss&&Math.abs(out[1]-t.rows.loss)<1e-9,'the lost total starts past the lost row')
  // One row alone adds up to the bucket's own value, already on its bar: no total repeats it.
  s.tray=tray({up:[],upAt:[],down:[-60,-40],downAt:[2,3]},wide,size)
  assert.equal(spec(targets.totals[1]).at(out),false)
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
  // On a desk the levels end at the plinth's right end, inside it, on their lines.
  const desk=levelMarks(data,size,wide,false)
  assert.ok(desk.every(m=>m.side==='left'&&m.at[0]<side(wide)))
  // In the hand a level the first bar would stand in front of is left unnamed.
  const tall=levelMarks({values:[210,-79,216,219,180,80],level:{up:219,down:79}},measure({up:219,down:79},slim,6),slim,true)
  assert.equal(tall.length,0)
  // No level is named above the tallest gain's own height.
  assert.ok(desk.every(m=>m.v*size.scale<=size.high+1e-9))
})

test('on a desk a level line starts at the first bar that reaches it, so no line runs behind the headline',async()=>{
  const {ruleSpans}=await import('../app/journal-flat.js')
  const {side}=await import('../app/journal-layout.js')
  const data={values:[-8,-79,216,219,180,80],level:{up:219,down:79}},size=measure(data.level,wide,6),list=slots(6,wide)
  const desk=ruleSpans(data,size,wide)
  assert.deepEqual(desk.map(r=>Math.round(r.y/size.scale)),[100,200])
  // Both levels are first reached by 08-12, the third slot: the lines start just before it.
  for(const r of desk){assert.ok(r.x0<list[2].x-list[2].w/2&&r.x0>list[1].x+list[1].w/2);close(r.x1,side(wide))}
  // In the hand the levels are named at the left end, so their lines run the full width.
  for(const r of ruleSpans(data,measure(data.level,slim,6),slim))close(r.x0,-side(slim))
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
