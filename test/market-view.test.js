import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { span, reached, horizons, ceilingOf, keepEnd, periods, lost, tally, countLine, limitValue, extent, ranked } from '../app/reference-windows.js'
import { windowTable } from '../app/reference-table.js'
import { scrubbing, windowChart, headline, rankedTitle, periodScene, pct } from '../app/reference-chart.js'
import { projector } from '../app/space.js'

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8')
const rows=JSON.parse(html.match(/<template id="ecb-fixings"[^>]*>([\s\S]*?)<\/template>/)[1])
const view=readFileSync(new URL('../app/reference-market.js',import.meta.url),'utf8')

test('the landing check value holds: EUR/USD long 10,000 over 5 intervals',()=>{
  const h=horizons(rows,'EUR/USD',10000,1),w=h.all[5],p=w.at(-1)
  assert.equal(p.pnl.toFixed(2),'-144.00')
  assert.equal((p.change*100).toFixed(2),'-1.33')
  assert.deepEqual([p.from,p.to],[1.0855,1.0711])
  assert.equal(span(p.start,p.end),'10–17 Dec')
  assert.equal(w.filter(q=>reached(q,1)).length,15)
  assert.equal(w.length,59)
})

test('each period is drawn on a scale fitted to its own windows that always shows the limit',()=>{
  const h=horizons(rows,'EUR/USD',10000,1)
  for(const n of periods)for(const limit of [.005,.01,.03,.05]){
    const v=h.all[n].map(p=>p.change),r=extent(v,limit)
    for(const x of v)assert.ok(x>=r.lo&&x<=r.hi)
    assert.ok(r.lo<=-limit&&r.hi>0)
    // fitted: no more than a few percent of air beyond the data and the limit
    const low=Math.min(-limit,...v),high=Math.max(0,...v)
    assert.ok(r.lo>=low-(high-low)*.05,n+' '+limit)
  }
  // the five-day scale no longer carries the twenty-day range
  const five=extent(h.all[5].map(p=>p.change),.01),twenty=extent(h.all[20].map(p=>p.change),.01)
  assert.ok(five.lo>-.022&&twenty.lo<-.036)
  // each slot holds the window that ends there
  for(const n of periods)h.all[n].forEach((p,j)=>assert.equal(h.bySlot[n][j+n],p.change))
})

test('the ranked row runs from the best change to the worst, and the windows past the limit are its tail',()=>{
  const w=horizons(rows,'EUR/USD',10000,1).all[5],v=w.map(p=>p.change),{order,rank}=ranked(v)
  for(let k=1;k<order.length;k++)assert.ok(v[order[k-1]]>=v[order[k]])
  order.forEach((i,k)=>assert.equal(rank[i],k))
  // the name the chart gives the ranked pane says that order: best first, worst last
  assert.equal(rankedTitle,'Best to worst')
  assert.equal(v[order[0]],Math.max(...v))
  assert.equal(v[order.at(-1)],Math.min(...v))
  const hits=w.filter(p=>reached(p,1)).length
  // the last `hits` ranks are exactly the windows that lost the limit or more
  assert.ok(order.slice(-hits).every(i=>reached(w[i],1)))
  assert.ok(order.slice(0,-hits).every(i=>!reached(w[i],1)))
})

test('"How this works" describes only what the chart draws, in words true on a desktop and on a phone',()=>{
  const said=view.match(/<summary>How this works[\s\S]*?<\/summary>([\s\S]*?)<\/details>/)[1]
  // the ranked pane sits right of the dated one on a desktop and under it on a phone, so it is named, not placed
  assert.doesNotMatch(said,/on the (left|right)/i)
  assert.ok(said.includes('under '+rankedTitle+' the same windows stand ranked'),said)
  assert.match(said,/Each holding period is drawn on its own scale/)
  assert.match(said,/the count describes this sample only/)
  assert.match(said,/Losses can exceed it/)
  // the text names no part of the retired model
  assert.doesNotMatch(said,/bracket|\blip\b|line in|\bwell\b|\bdeck\b|plinth/i)
})

test('3D by period draws one curve per holding period and names the limit and the shown change',()=>{
  const h=horizons(rows,'EUR/USD',10000,1),dates=rows.map(row=>row[0]),slot=dates.length-1
  const scene=periodScene(projector({width:900,height:420}),{periods,bySlot:h.bySlot,dates,steps:5,slot,limit:.01})
  assert.doesNotMatch(scene.svg,/NaN|undefined|Infinity/)
  assert.match(scene.svg,/class="fx-cut"/)
  assert.ok(scene.svg.includes('>'+pct(h.all[5].at(-1).change)+'<'),'the shown change is written on its curve')
  for(const n of periods)assert.ok(scene.svg.includes(n+(n===1?' day':' days')),n+' is named on the depth axis')
  // every window can be picked, and nothing else
  assert.equal(scene.marks.length,periods.reduce((sum,n)=>sum+h.all[n].length,0))
})

test('the limit cannot sit deeper than the deepest loss of any period',()=>{
  const h=horizons(rows,'USD/MYR',10000,1)
  const top=ceilingOf(h.deepest)
  assert.ok(top>=.1)
  assert.ok(top<=h.deepest*100+1e-9)
  assert.equal(ceilingOf(0),.1)
})

test('a change of period keeps the shown end date, and a first visit opens on the latest window',()=>{
  const h=horizons(rows,'EUR/USD',10000,1)
  const five=h.all[5],twenty=h.all[20]
  assert.equal(keepEnd(five,''),five.length-1)
  const shown=five[30]
  const kept=twenty[keepEnd(twenty,shown.end)]
  assert.equal(kept.end,shown.end)
  // an end date before the first 20-interval window lands on that first window
  assert.equal(keepEnd(twenty,five[0].end),0)
})

test('a window that lost exactly the limit counts, and every place that states the count says "or more"',t=>{
  const w=c=>({start:'2024-12-10',end:'2024-12-17',change:c,pnl:c*1e4})
  assert.equal(reached(w(-.01),1),true)
  assert.equal(reached(w(-.005),.5),true)
  assert.equal(reached(w(-.0099),1),false)
  const phrase='lost 1% or more',text=h=>h.replace(/<[^>]*>/g,'')
  assert.equal(lost(1),phrase)
  // the chip under the headline is the short form (a phone has room for few words); the sheet's note and the limit handle's spoken value spell it out
  assert.equal(text(countLine(15,59,1)),'15 of 59 lost 1%+')
  assert.equal(tally(15,59,1),'15 of 59 windows '+phrase)
  assert.equal(limitValue(15,59,1),'1%, 15 of 59 windows '+phrase)
  assert.equal(lost(.5),'lost 0.5% or more')
  // the table under the frame: its caption, its column, and a Yes for the exact limit
  t.mock.timers.enable({apis:['setTimeout']})
  const section={innerHTML:''},table=windowTable(section)
  table.set([w(-.01),w(-.0099)],{quote:'USD',limit:1,span})
  const page=text(section.innerHTML)
  assert.ok(page.includes('A window counts when it '+phrase),page)
  assert.ok(page.includes('L'+phrase.slice(1)),page)
  assert.deepEqual(section.innerHTML.match(/<td>(<b>Yes<\/b>|No)<\/td>/g),['<td>No</td>','<td><b>Yes</b></td>'])
  for(const said of [text(countLine(15,59,1)),tally(15,59,1),limitValue(15,59,1),page])assert.doesNotMatch(said,/more than|lost over/i)
})

// A stand-in for the chip nodes: fixed sizes, a style and a transform.
function node(text,w=80){
  const attrs={}
  return {textContent:text,className:'fx-pin',hidden:false,offsetWidth:w,offsetHeight:28,dataset:{},style:{},
    setAttribute(k,v){attrs[k]=v},attrs}
}
test('a scrub silences the headline until it settles and picks one window per stop; a tap picks without a press',()=>{
  const said=[],picked=[]
  let at=58
  const s=scrubbing({quiet:on=>said.push(on),current:()=>at,select:i=>{at=i;picked.push(i)}},()=>59,()=>{})
  s.start(.5);s.move(.5);s.move(.4);s.end(.4)
  assert.deepEqual(said,[true,false])
  assert.deepEqual(picked,[29,23])
  s.tap(0)
  assert.deepEqual(said,[true,false])
  assert.equal(at,0)
})

test('leaving the view mid key burst leaves no timer to lay out a detached chart',t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const was=globalThis.ResizeObserver
  globalThis.ResizeObserver=class{observe(){}disconnect(){}}
  t.after(()=>{globalThis.ResizeObserver=was})
  // A zero-size host: every layout() reads its width first and stops there.
  let reads=0
  const host=Object.assign(new EventTarget(),{dataset:{},style:{},tabIndex:-1,clientHeight:0,
    classList:{add(){},remove(){}},setAttribute(){},removeAttribute(){},querySelector:()=>({innerHTML:''}),
    ownerDocument:{defaultView:{requestAnimationFrame(){}}}})
  Object.defineProperty(host,'clientWidth',{get(){reads++;return 0}})
  let at=0
  const chart=windowChart(host,{},{select:i=>{at=i},preview(){},quiet(){},current:()=>at})
  chart.set({values:[.01,-.02,.03],steps:1,limit:.01,dates:['a','b','c','d']})
  // A key step is a scrub that settles 450 ms later.
  const key=new Event('keydown',{cancelable:true})
  key.key='ArrowRight'
  host.dispatchEvent(key)
  assert.equal(at,1)
  chart.destroy()
  const before=reads
  t.mock.timers.tick(2000)
  assert.equal(reads,before)
})

test('a mouse hover previews windows silently; the selection it returns to and a later commit speak once',()=>{
  // Each write to the headline is logged with the live setting it lands under.
  const attrs={'aria-live':'polite'},said=[]
  const node={setAttribute(k,v){attrs[k]=v}}
  let current=58
  const h=headline(node,i=>said.push([i,attrs['aria-live']]),()=>current)
  h.preview(3);h.preview(4);h.preview(5)
  h.preview(null)
  assert.deepEqual(said,[[3,'off'],[4,'off'],[5,'off'],[58,'off']])
  assert.equal(attrs['aria-live'],'polite')
  // a click while hovering: the hover ends silently, then the commit is spoken
  h.preview(6)
  said.length=0
  h.preview(null);current=12;said.push([12,attrs['aria-live']])
  assert.deepEqual(said,[[58,'off'],[12,'polite']])
  // a finger press stays silent through any hover end until it lifts
  h.quiet(true);h.preview(7);h.preview(null)
  assert.equal(attrs['aria-live'],'off')
  h.quiet(false)
  assert.equal(attrs['aria-live'],'polite')
  // a hover that is still on keeps the headline silent after a press lifts
  h.preview(9);h.quiet(true);h.quiet(false)
  assert.equal(attrs['aria-live'],'off')
})

test('the chart keeps vertical panning for the page, so a sideways finger drag scrubs',()=>{
  // The chart must tell the browser that only vertical pans are its own, or it cancels the scrub.
  const css=readFileSync(new URL('../app/market.css',import.meta.url),'utf8')
  const rule=css.match(/^\.fx-plot \{[^}]*\}/m)[0]
  assert.match(rule,/touch-action:pan-y/)
})

// The chart on a 390 by 600 phone host with the real EUR/USD 5-day windows,
// and enough of the DOM for its layout, its labels and the scrubber.
function phoneChart(t){
  const frames=[],was={ResizeObserver:globalThis.ResizeObserver,innerWidth:globalThis.innerWidth,innerHeight:globalThis.innerHeight}
  Object.assign(globalThis,{ResizeObserver:class{observe(){}disconnect(){}},innerWidth:390,innerHeight:844})
  t.after(()=>Object.assign(globalThis,was))
  const box=(top,bottom)=>()=>({left:0,right:390,top,bottom,width:390,height:bottom-top})
  const el=(text='',w=80)=>Object.assign(new EventTarget(),{...node(text,w),classList:{add(){},remove(){}},removeAttribute(){},getBoundingClientRect:box(0,600)})
  const host=Object.assign(el(),{clientWidth:390,clientHeight:600,tabIndex:-1,setPointerCapture(){},querySelector:()=>({innerHTML:''}),
    ownerDocument:{defaultView:{requestAnimationFrame:f=>frames.push(f)}}})
  const picked=[]
  let at=58
  const chart=windowChart(host,el('−1%',46),{select:i=>{at=i;picked.push(i)},preview(){},quiet(){},current:()=>at})
  const values=horizons(rows,'EUR/USD',10000,1).all[5].map(p=>p.change)
  chart.set({values,steps:5,dates:rows.map(row=>row[0]),limit:.01})
  chart.point(58)
  const fire=(type,x,y,props={})=>{
    const event=new Event(type,{cancelable:true})
    Object.assign(event,{pointerId:1,isPrimary:true,pointerType:'touch',button:type==='pointermove'?-1:0,buttons:1,clientX:x,clientY:y,touches:[{}],...props})
    host.dispatchEvent(event)
    return event
  }
  // A finger drag in steps; returns whether the page was kept out of any step.
  function drag(x0,y0,x1,y1,steps=12){
    fire('pointerdown',x0,y0)
    let held=false
    for(let k=1;k<=steps;k++){
      const x=x0+(x1-x0)*k/steps,y=y0+(y1-y0)*k/steps
      fire('pointermove',x,y)
      held=fire('touchmove',x,y).defaultPrevented||held
      for(const f of frames.splice(0))f()
    }
    fire('pointerup',x1,y1)
    return held
  }
  return {drag,picked,host}
}

test('on a phone a vertical drag on the chart of any length is the page\'s, and a sideways drag scrubs and never scrolls',t=>{
  const {drag,picked,host}=phoneChart(t)
  // nothing on the page snaps a scroll back, in any stylesheet (the frame's pan-y is held above)
  const css=readdirSync(new URL('../app/',import.meta.url)).filter(f=>f.endsWith('.css')).map(f=>readFileSync(new URL('../app/'+f,import.meta.url),'utf8')).join('\n')
  assert.doesNotMatch(css,/scroll-snap-type/)
  // vertical drags, short and slow or a full swipe, a little off true: the page scrolls, the selection stays
  for(const [dy,lean] of [[-180,4],[-460,-12],[240,6]]){
    assert.equal(drag(200,300,200+lean,300+dy),false,'page kept out of a '+dy+' px drag')
    assert.equal(host.dataset.gesture,undefined)
  }
  assert.deepEqual(picked,[])
  // a sideways drag scrubs the windows and keeps the page still the whole way
  assert.equal(drag(300,300,110,306),true)
  assert.ok(picked.length>3&&picked.at(-1)<58,String(picked))
})
