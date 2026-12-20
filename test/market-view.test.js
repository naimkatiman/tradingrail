import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { span, reached, horizons, ceilingOf, keepEnd, periods, lost, tally, countLine, limitValue } from '../app/reference-windows.js'
import { windowTable } from '../app/reference-table.js'
import { sizes, field, modeOf, extent, ranked } from '../app/reference-parts.js'
import { labelLayer } from '../app/reference-labels.js'
import { scrubbing, flatChart, headline, frameOf, roomOf } from '../app/reference-flat.js'

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8')
const rows=JSON.parse(html.match(/<template id="ecb-fixings"[^>]*>([\s\S]*?)<\/template>/)[1])
// The ranked well's name as the view's markup ships it, without its icon.
const view=readFileSync(new URL('../app/reference-market.js',import.meta.url),'utf8')
const rankedTitle=view.match(/class="fx-pin fx-title"[^>]*>([\s\S]*?)<\/span>/)[1].replace(/<svg[\s\S]*?<\/svg>/,'').trim()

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
  // the name the shipped plate gives the ranked well says that order: best first, worst last
  assert.equal(rankedTitle,'Best to worst')
  assert.equal(v[order[0]],Math.max(...v))
  assert.equal(v[order.at(-1)],Math.min(...v))
  const hits=w.filter(p=>reached(p,1)).length
  // the last `hits` ranks are exactly the windows that lost the limit or more
  assert.ok(order.slice(-hits).every(i=>reached(w[i],1)))
  assert.ok(order.slice(0,-hits).every(i=>!reached(w[i],1)))
})

test('the plate\'s date pill and the spoken dates in the status carry different names',()=>{
  const ids=new Set([...view.matchAll(/id="(fx-[\w-]+)"/g)].map(m=>m[1]))
  // the first pin on the plate is the date pill over the cursor
  const pill=view.match(/<div class="fx-marks"><span class="([^"]*)"/)[1].split(/\s+/)
  assert.ok(pill.includes('fx-dates'),pill.join(' '))
  assert.deepEqual(pill.filter(name=>ids.has(name)),[])
  assert.ok(ids.has('fx-when'))
})

test('"How this works" describes only what the chart draws, in words true on a desktop and on a phone',()=>{
  const said=view.match(/<summary>How this works<\/summary>\s*<p>([\s\S]*?)<\/p>/)[1]
  const drawn=['flat','scene'].map(f=>readFileSync(new URL('../app/reference-'+f+'.js',import.meta.url),'utf8')).join('\n')
  // the ranked well sits right of the dated one on a desktop and under it on a phone, so it is named, not placed
  assert.doesNotMatch(said,/on the (left|right)/i)
  assert.ok(said.includes('the '+rankedTitle+' well'),said)
  // the levels stand right of the dated well in both layouts: between the wells, or in the phone's column
  assert.match(said,/numbered levels beside the dated well/)
  // the cursor's dates and the ranked twin are what mark the shown window now
  assert.match(said,/dates over the cursor/)
  // no bracket and no rate line is drawn in either renderer, so the text names neither
  assert.doesNotMatch(drawn,/bracket/i)
  assert.doesNotMatch(said,/bracket|\blip\b|line in/i)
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

test('the plate fills the room it is given, keeps every bar inside its wells and leaves the levels room beside them',()=>{
  const rooms={compact:[[330,420],[300,300],[378,560]],wide:[[1100,560],[900,380],[1700,700]],short:[[560,250],[700,300]]}
  for(const mode of ['compact','wide','short'])for(const [width,height] of rooms[mode]){
    const d=sizes(mode,{width,height}),pad=d.H*.1,f=field(d,64,-.04,.012,pad),name=mode+' '+width+'x'+height
    assert.ok(Math.abs(f.y(-.04)-pad)<1e-9&&Math.abs(f.y(.012)-(d.H-pad))<1e-9,name)
    assert.ok(d.H>0&&d.mt>0&&d.mb>0,name)
    if(mode==='compact'){
      // a portrait phone stacks the ranked well under the dated one, both the plate's full width,
      // with the levels in a column on their right and the month names in the gap between them
      assert.ok(d.stack,name)
      assert.ok(d.x0<d.in0&&d.in0<d.t0&&d.t1<d.w1&&d.w1<d.x1,name)
      // the ranked well also takes the width under the column, which holds no level beside it
      assert.ok(d.w2===d.in0&&d.r0===d.t0&&d.r1>d.t1&&d.in1>d.w1&&Math.abs((d.x1-d.in1)-(d.in0-d.x0))<1e-9,name)
      assert.ok(d.yb<d.rlow&&d.rlow<d.rtop&&d.rtop<d.low&&d.top<d.yt,name)
      assert.ok((d.x1-d.w1)*d.k>=47.9,name)
      assert.ok((d.low-d.rtop)*d.k>=29.9,name)
      // the ranked bars are wide enough to read one by one, and stand inside their well
      assert.ok(d.S/59*d.k>=3.9,name+' '+d.S/59*d.k)
      assert.ok(f.ry(-.04)>d.rlow&&f.ry(.012)<d.rtop&&f.ry(0)>f.ry(-.04),name)
      assert.ok((d.rtop-d.rlow)*d.k>=(d.top-d.low)*d.k*.3,name)
    }else{
      // the dated well, the column of levels and the ranked well sit side by side on the plate
      assert.ok(!d.stack,name)
      assert.ok(d.x0<d.in0&&d.in0<d.t0&&d.t1<d.w1&&d.w1<d.w2&&d.w2<d.r0&&d.r1<d.in1&&d.in1<d.x1,name)
      assert.ok(d.rlow===d.low&&d.rtop===d.top&&f.ry(.01)===f.y(.01),name)
      // the column between the wells holds a 12 px "−2.5%" with air on both sides
      assert.ok((d.w2-d.w1)*d.k>=43.9,name)
    }
    assert.ok(f.rank(0,59)>d.r0&&f.rank(58,59)<d.r1&&f.x(63)<d.t1,name)
    // the plate is as wide as the room, within a pixel or two of rounding
    assert.ok(Math.abs((d.x1-d.x0)*d.k-width)<width*.02,name+' '+(d.x1-d.x0)*d.k)
    // the margins hold a line of text
    assert.ok(d.mt*d.k>=29.9&&d.mb*d.k>=25.9,name)
    // the bars stand forward of the well floor, out of the plate
    assert.ok(d.zb<d.zp&&d.zp<d.zf&&d.front>d.zf,name)
  }
  // a small resize keeps the same set
  assert.equal(sizes('wide',{width:1100,height:560}).key,sizes('wide',{width:1100.4,height:560.4}).key)
  // the landscape phone is the shell's: up to 959 by 610 and wider than tall
  assert.equal(modeOf({width:768,height:390},{width:844,height:390}),'short')
  assert.equal(modeOf({width:390,height:844}),'compact')
  assert.equal(modeOf({width:1356,height:930},{width:1440,height:930}),'wide')
  assert.equal(modeOf({width:1100,height:600},{width:1184,height:600}),'wide')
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
const at=n=>n.style.transform.match(/-?[\d.]+/g).map(Number)
// Worst at 10 (tip 440), Best at 30 (tip 150), Latest at 58 (a loss, tip 330).
// The dated well runs 80 to 600, the ranked well 650 to 690, the plate ends at 700.
function geometry(shown,selected=shown){
  const xs=i=>100+i*10
  return {width:800,height:600,compact:false,shown,selected,twin:660,indices:[10,30,58],limit:300,
    bar:i=>({x:xs(i),tip:i===30?150:i===10?440:330,root:250,gain:i===30}),
    timeline:{left:80,right:600},ranked:{left:650,right:690},top:120,bottom:480,plate:{top:84,bottom:512,right:700},levels:[],lanes:{top:150,bottom:440}}
}

test('Best sits just above its bar and Worst just below its bar, in fixed lanes, and they stay while a finger is down',()=>{
  const marks=[node('Worst'),node('Best'),node('Latest')],knob=node('Limit 1%',90),ties=[node(''),node(''),node('')]
  const layer=labelLayer({},{marks,knob,ties})
  for(const shown of [0,12,24,40,57]){
    layer.place(geometry(shown))
    const [worst,best,latest]=marks.map(m=>m.style.visibility==='hidden'?null:at(m))
    // a short stem: the chip edge is within 6 px of the bar tip
    assert.equal(best[1],150-5-28)
    assert.equal(worst[1],440+5)
    // a loss Latest takes the lane under the lowest bar
    assert.equal(latest[1],440+5)
    // chips stay inside the frame's window (their lanes are clear of every
    // bar, ranked ones included) and never overlap each other
    for(const p of [worst,best,latest])assert.ok(p[0]>=80&&p[0]+80<=690)
    assert.ok(Math.abs(worst[0]-latest[0])>=80)
    // no chip sits on the cursor: its x is clear of every chip
    for(const p of [worst,best,latest])assert.ok(p[0]>xs(shown)+2||p[0]+80<xs(shown)-2,'cursor '+shown)
  }
  // the limit handle sits in the gutter right of the plate, centred on the limit, inside the screen
  assert.deepEqual(at(knob),[800-6-90,300-14])
  assert.ok(at(knob)[0]>=700)
})
const xs=i=>100+i*10

test('a chip whose window is the shown or the selected one steps aside, since the headline names that window',()=>{
  const marks=[node('Worst'),node('Best'),node('Latest')],knob=node('Limit',60),ties=[node(''),node(''),node('')]
  const layer=labelLayer({},{marks,knob,ties})
  layer.place(geometry(58))
  assert.equal(marks[2].style.visibility,'hidden')
  assert.notEqual(marks[0].style.visibility,'hidden')
  // a mouse resting on another window does not bring Latest back while the latest is selected
  layer.place(geometry(20,58))
  assert.equal(marks[2].style.visibility,'hidden')
})

test('the shown window\'s dates sit on the plate over its cursor, inside the dated well, joined to its rank',()=>{
  const when=node('10–17 Dec',70),marks=[node('Worst'),node('Best'),node('Latest')],knob=node('Limit',60),ties=[node(''),node(''),node('')]
  const layer=labelLayer({},{marks,knob,ties,when})
  for(const shown of [0,30,58]){
    layer.place(geometry(shown))
    const [x,y]=at(when)
    // above the well, below the plate's top edge, never past the dated well's ends
    assert.ok(y>=84&&y+28<=120,'y '+y)
    assert.ok(x>=80&&x+70<=600,'x '+x)
    // a wire runs from the dates down to the top of the well, and over to the ranked twin
    assert.match(ties[2].attrs.d,new RegExp('^M'+xs(shown)+' '+(y+28)+'V120'))
    assert.match(ties[2].attrs.d,/V120$/)
    assert.match(ties[2].attrs.d,/Q660 /)
  }
})

test('Latest takes the other lane when its own is full, so it never vanishes on a phone',()=>{
  const marks=[node('Worst',300),node('Best',80),node('Latest',120)],knob=node('Limit',60),ties=[node(''),node(''),node('')]
  const layer=labelLayer({},{marks,knob,ties})
  // A 400 px plate: Worst (bar at 200) and Latest (bar at 440) cannot share the bottom lane.
  layer.place({...geometry(20),width:500,timeline:{left:80,right:400},ranked:{left:410,right:480},plate:{top:84,bottom:512,right:490},twin:450,
    bar:i=>({x:i===58?440:i===10?200:i===30?300:250,tip:i===30?150:i===10?440:330,root:250,gain:i===30})})
  const latest=marks[2]
  assert.notEqual(latest.style.visibility,'hidden')
  // it rides the top lane, clear of Best, and its stem ends on the deck at the bar's root
  assert.equal(at(latest)[1],150-5-28)
  assert.ok(Math.abs(at(latest)[0]-at(marks[1])[0])>=80)
  assert.match(ties[0].attrs.d,/V248/)
})

test('a chip that would sit far from its bar takes the other lane or steps aside, so no leader runs across the data',()=>{
  const marks=[node('Worst',120),node('Best',110),node('Latest',120)],knob=node('Limit',44),ties=[node(''),node(''),node('')]
  const layer=labelLayer({},{marks,knob,ties})
  // A stacked phone: Best (bar 190) fills the top lane's room, Worst (bar 216) the bottom lane's
  // right side; Latest's bar is the last one, at 318.
  const geo={...geometry(20),width:390,height:640,compact:true,stack:true,twin:200,
    timeline:{left:14,right:326},ranked:{left:14,right:376},rank:{top:330,bottom:440},top:40,bottom:300,
    plate:{top:6,bottom:470,right:383},lanes:{top:70,bottom:270},limit:200,
    bar:i=>({x:i===58?318:i===10?216:i===30?190:20+i*5,tip:i===30?70:i===10?270:220,root:150,gain:i===30})}
  layer.place(geo)
  for(const [k,want] of [[0,216],[1,190],[2,318]]){
    const m=marks[k]
    if(m.style.visibility==='hidden')continue
    const x=at(m)[0],w=m.offsetWidth
    assert.ok(Math.abs(x+w/2-want)<=w*1.1,'chip '+k+' at '+x)
  }
  // Best and Worst always stay
  assert.notEqual(marks[0].style.visibility,'hidden')
  assert.notEqual(marks[1].style.visibility,'hidden')
})

test('a scrub silences the headline until it settles and picks one window per stop; a tap picks without a press',()=>{
  const said=[],picked=[]
  let at=58
  const s=scrubbing({quiet:on=>said.push(on),current:()=>at,select:i=>{at=i;picked.push(i)},read:()=>null},()=>59,()=>{},()=>null)
  s.start(.5);s.move(.5);s.move(.4);s.end(.4)
  assert.deepEqual(said,[true,false])
  assert.deepEqual(picked,[29,23])
  s.tap(0)
  assert.deepEqual(said,[true,false])
  assert.equal(at,0)
})

test('leaving the view mid key burst leaves no timer to lay out the detached Lite chart',t=>{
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
  const chart=flatChart(host,{marks:[],knob:{},ties:[]},{select:i=>{at=i},preview(){},quiet(){},current:()=>at})
  chart.set({values:[.01,-.02,.03],steps:1,dates:['a','b','c','d']})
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

test('on a phone the limit handle rides the limit in the column on the plate, and the ranked well is named under it',()=>{
  const marks=[node('Worst'),node('Best'),node('Latest')],knob=node('Limit 1%',46),title=node(rankedTitle,100),when=node('10–17 Dec',70),ties=[node(''),node(''),node('')]
  const layer=labelLayer({},{marks,knob,ties,title,when})
  // A 390 px phone: the dated well 14 to 326 over the ranked well (330 to 440), the levels' column to 383.
  const geo={...geometry(20),width:390,height:640,compact:true,stack:true,twin:200,
    timeline:{left:14,right:326},ranked:{left:14,right:376},rank:{top:330,bottom:440},top:40,bottom:300,
    plate:{top:6,bottom:470,right:383},lanes:{top:70,bottom:270},limit:200,
    bar:i=>({x:20+i*5,tip:i===30?70:i===10?270:220,root:150,gain:i===30})}
  for(const limit of [200,60,290]){
    layer.place({...geo,limit})
    const [x,y]=at(knob)
    // inside the plate, right of the dated well, clear of the screen edge, centred on the limit within the well
    assert.ok(x>=326+1&&x+46<=383,'x '+x)
    assert.ok(x+46<=390-6)
    assert.equal(y,Math.max(40-14,Math.min(300-14,limit-14)))
  }
  // the ranked well's name sits on the plate under the ranked well, not under the dated one
  const [tx,ty]=at(title)
  assert.equal(tx,14)
  assert.ok(ty>=440&&ty+28<=470,'title '+ty)
  // the cursor's wire stops at the dated well: the twin is marked in its own well below
  assert.doesNotMatch(ties[2].attrs.d,/Q/)
  // no chip is pushed aside by the twin, which is in the other well, and none slides into the column of levels
  for(const shown of [0,20,39,57]){
    layer.place({...geo,shown,selected:shown,bar:i=>({x:i===10?300:i===30?320:i===58?310:20+i*5,tip:i===30?70:i===10?270:220,root:150,gain:i===30})})
    assert.notEqual(marks[1].style.visibility,'hidden')
    for(const m of marks)if(m.style.visibility!=='hidden')assert.ok(at(m)[0]+80<=326,'shown '+shown+' '+at(m)[0])
  }
})

test('a frame that moves nothing writes nothing to the chips, the handle or the leaders',()=>{
  const writes=[]
  const watched=text=>{
    const n=node(text),style={}
    n.style=new Proxy(style,{set(o,k,v){writes.push(text+'.'+k);o[k]=v;return true}})
    n.setAttribute=(k,v)=>writes.push(text+'@'+k)
    return n
  }
  const marks=[watched('Worst'),watched('Best'),watched('Latest')],knob=watched('Limit'),ties=[watched('a'),watched('b'),watched('c')],when=watched('1–8 Dec')
  const layer=labelLayer({},{marks,knob,ties,when})
  layer.place(geometry(20))
  assert.ok(writes.length>0)
  writes.length=0
  layer.place(geometry(20))
  assert.deepEqual(writes,[])
  layer.place({...geometry(20),limit:340})
  assert.deepEqual(writes,['Limit.transform'])
})

test('dragging the limit reads layout once per distinct handle text, never every frame',()=>{
  const reads=[]
  const measured=(text,w)=>{
    const n=node(text,w)
    delete n.offsetWidth;delete n.offsetHeight
    Object.defineProperty(n,'offsetWidth',{get(){reads.push(n.textContent);return w}})
    Object.defineProperty(n,'offsetHeight',{get(){reads.push(n.textContent);return 28}})
    return n
  }
  const marks=[measured('Worst',80),measured('Best',80),measured('Latest',80)],knob=measured('Limit1%',90),ties=[node(''),node(''),node('')]
  const layer=labelLayer({},{marks,knob,ties})
  layer.place(geometry(20))
  reads.length=0
  // A drag that steps the limit down and back: each text is new once.
  const steps=['1.1%','1.2%','1.3%','1.2%','1.1%','1%','1.1%','1.2%','1.3%']
  steps.forEach((v,k)=>{knob.textContent='Limit'+v;layer.place({...geometry(20),limit:300+k*4})})
  assert.deepEqual(reads,['Limit1.1%','Limit1.1%','Limit1.2%','Limit1.2%','Limit1.3%','Limit1.3%'])
  // the handle still follows the limit with its measured size
  assert.deepEqual(at(knob),[800-6-90,300+8*4-14])
})

test('the frame keeps vertical panning for the page without a WebGL stage, so a sideways finger drag in Lite scrubs',()=>{
  // Lite, no WebGL and a lost context have no stage host; the frame itself must
  // tell the browser that only vertical pans are its own, or it cancels the scrub.
  const css=readFileSync(new URL('../app/reference-market.css',import.meta.url),'utf8')
  const rule=css.match(/^\.fx-scene \{[^}]*\}/m)[0]
  assert.match(rule,/touch-action:pan-y/)
})

// A Lite chart on a 390 by 600 phone host with the real EUR/USD 5-day windows,
// and enough of the DOM for its layout, its labels and the scrubber.
function phoneChart(t){
  const frames=[],was={ResizeObserver:globalThis.ResizeObserver,innerWidth:globalThis.innerWidth,innerHeight:globalThis.innerHeight}
  Object.assign(globalThis,{ResizeObserver:class{observe(){}disconnect(){}},innerWidth:390,innerHeight:844})
  t.after(()=>Object.assign(globalThis,was))
  const box=(top,bottom)=>()=>({left:0,right:390,top,bottom,width:390,height:bottom-top})
  const el=(text='',w=80)=>Object.assign(new EventTarget(),{...node(text,w),classList:{add(){},remove(){}},removeAttribute(){},getBoundingClientRect:box(0,600)})
  const host=Object.assign(el(),{clientWidth:390,clientHeight:600,tabIndex:-1,setPointerCapture(){},querySelector:()=>({innerHTML:''}),
    ownerDocument:{defaultView:{requestAnimationFrame:f=>frames.push(f)}}})
  const targets={marks:[el('Worst'),el('Best'),el('Latest')],knob:el('Limit 1%',46),when:el('10–17 Dec',70),title:el('Best to worst',100),ties:[el(),el(),el()],
    head:{getBoundingClientRect:box(0,120)},bar:{getBoundingClientRect:box(540,600)}}
  const picked=[]
  let at=58
  const chart=flatChart(host,targets,{select:i=>{at=i;picked.push(i)},preview(){},quiet(){},current:()=>at})
  const w=horizons(rows,'EUR/USD',10000,1).all[5],values=w.map(p=>p.change),r=extent(values,.01)
  chart.set({values,steps:5,dates:rows.map(row=>row[0]),lo:r.lo,hi:r.hi,top:Math.max(0,...values),bottom:Math.min(0,...values),limit:.01,indices:[0,1,58]})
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

test('on a phone a vertical drag on the plate of any length is the page\'s, and a sideways drag scrubs and never scrolls',t=>{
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

test('the plate reads out a press itself, so the kit\'s finger chip that would cover the bars is hidden on this view',()=>{
  const css=readFileSync(new URL('../app/reference-market.css',import.meta.url),'utf8')
  assert.match(css,/body\[data-view=market\] \.stage-chip \{ display:none \}/)
})
