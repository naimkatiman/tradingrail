import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { extremes, settled, reading, timeAxis, nameAt, detent, moment, recoverChip, sheetRows, counter, tally, cursorTag } from '../app/vault.js'
import { risk } from '../app/portfolio-view.js'
import { analyze } from '../lib/workspace.js'
import { bandRuns, edgeRuns, anchored, tagItems, scrubbing } from '../app/risk-flat.js'
import { levels } from '../lib/levels.js'
import { spoken, recoveryWords, episodeSheet } from '../app/recovery.js'
import { tagLayer } from '../app/risk-labels.js'
import { riskCut, riskFace, riskRules, riskRuler, riskStrata } from '../app/risk-cut.js'
import { copyRisk } from '../lib/portfolio.js'
import { recoveryEpisodes } from '../lib/recovery.js'
import { example } from '../lib/examples.js'

const account=rows=>rows.map(([balance,equity,flow],t)=>({t:t*3600000,balance,equity,flow}))

test('largest open loss, worst linked drawdown and cash flow locate the correct raw samples',()=>{
 const points=account([[100,100,0],[90,65,0],[200,155,110],[180,180,-20]])
 const stats=copyRisk(points)
 const result=extremes(points,stats.series)
 assert.equal(result.loss,2)
 assert.equal(result.drawdown,2)
 assert.equal(result.flow,2)
 assert.equal(result.latest,3)
 const mixed=points.concat({t:4,equity:-11,balance:85,flow:0})
 assert.equal(extremes(mixed,copyRisk(mixed).series).min,-11)
})

test('a drawdown residue from floating point reads as back at the peak, as lib/recovery.js counts it',()=>{
 const points=account([[1000,1000,0],[1000,908,0],[1000,1000,0]])
 const {series}=copyRisk(points)
 assert.ok(series[2].dd>0&&series[2].dd<=1e-12,'copyRisk leaves a residue here')
 assert.equal(recoveryEpisodes(series).ranked[0].recovered,2)
 assert.equal(settled(series[2].dd),0)
 const back=reading('recovery',points[2],series[2])
 assert.equal(back.figure,'0.0%')
 assert.equal(back.unit,'at peak')
 assert.ok(!(back.sign<0),'not drawn as a loss')
 const low=reading('recovery',points[1],series[1])
 assert.equal(low.figure,'-9.2%')
 assert.ok(low.sign<0)
 // A residue alone never earns a drawdown mark.
 const flat=account([[1000,1000,0],[1000,1000,0]])
 const rows=copyRisk(flat).series.map(row=>({...row,dd:1e-16}))
 assert.equal(extremes(flat,rows).drawdown,null)
})

test('the open loss carries one sign and one named percentage everywhere',()=>{
 const points=example().equity,r=copyRisk(points)
 const worst=extremes(points,r.series).loss
 const s=reading('balance',points[worst],r.series[worst])
 assert.equal(s.figure,'-1,851.12')
 assert.equal(s.unit,'below balance')
 assert.equal(s.rate,'-18.6% of balance')
 assert.equal(s.rate.slice(0,5),'-'+(r.floatRate*100).toFixed(1))
 // The headline prints the share bare under "below balance", so "of balance" is not said twice.
 assert.equal(s.share,'-18.6%')
 const even=reading('balance',{balance:100,equity:100},r.series[0])
 assert.equal(even.rate,'')
 assert.equal(even.share,'')
 assert.equal(reading('recovery',points[worst],r.series[worst]).share,'')
 assert.equal(even.unit,'equity = balance')
})

test('the time axis labels whole periods from the first snapshot, notches stay under 60',()=>{
 const points=example().equity,axis=timeAxis(points.map(p=>p.t))
 assert.ok(axis.ticks.length>0&&axis.ticks.length<=60)
 assert.equal(axis.labels.narrow[0].i,0)
 assert.equal(axis.labels.narrow[0].text,'05 Jan')
 assert.ok(axis.labels.narrow.length<=4&&axis.labels.narrow.length>=3)
 assert.ok(axis.labels.wide.length<=8&&axis.labels.wide.length>axis.labels.narrow.length)
 for(const list of [axis.labels.narrow,axis.labels.wide]){
   const at=list.map(l=>l.i).sort((a,b)=>a-b)
   assert.equal(new Set(at).size,at.length)
 }
 // Inside one month the month is named once, on the earliest label; the others give the day alone.
 for(const list of [axis.labels.narrow,axis.labels.wide]){
   const order=list.slice().sort((a,b)=>a.i-b.i)
   assert.equal(order[0].text,'05 Jan')
   for(const l of order.slice(1))assert.match(l.text,/^\d\d$/,l.text)
 }
 const across=timeAxis(Array.from({length:60},(_,i)=>Date.UTC(2026,0,20)+i*86400000))
 assert.ok(across.labels.narrow.every(l=>/ [A-Z][a-z]{2}$/.test(l.text)),'two months: every label keeps its month')
 // A year of daily snapshots steps up to months.
 const year=Array.from({length:365},(_,i)=>Date.UTC(2025,0,1)+i*86400000)
 const long=timeAxis(year)
 assert.ok(long.ticks.length<=60)
 assert.match(long.labels.narrow.at(-1).text,/2025/)
})

test('the band between balance and equity splits where they cross and skips unknown values',()=>{
 // Balance 10 throughout; equity dips, rises above, is unknown, dips again.
 const hi=[10,10,10,10,10,10,10],lo=[10,8,6,12,NaN,9,9]
 const runs=bandRuns(hi,lo,i=>i,v=>v)
 assert.equal(runs.length,3)
 assert.deepEqual(runs.map(r=>r.sign),[-1,1,-1])
 // The crossing between 6 and 12 lies two thirds of the way along, where both edges meet.
 const cut=runs[0].at(-1)
 assert.ok(Math.abs(cut[0]-(2+4/6))<1e-12)
 assert.equal(cut[1],10)
 assert.equal(cut[2],10)
 assert.deepEqual(runs[1][0].slice(0,3),cut.slice(0,3))
 // Each point keeps its snapshot, so the climb back can be found on the edge.
 assert.equal(runs[0][2][3],2)
 const n=5000,big=bandRuns(Array(n).fill(0),Array.from({length:n},(_,i)=>-Math.abs(Math.sin(i/300))-.01),i=>i,v=>v)
 assert.ok(big.reduce((k,r)=>k+r.length,0)<=730)
 assert.deepEqual(edgeRuns([1,2,NaN,3,4,5],i=>i,v=>v).map(r=>r.length),[2,3])
})

test('the money axis counts from a round level of the kit step near the opening balance',()=>{
 const points=example().equity
 let low=Infinity,high=-Infinity
 for(const p of points){low=Math.min(low,p.equity,p.balance);high=Math.max(high,p.equity,p.balance)}
 const span=high-low,floor=low-span*.13,top=high+span*.09
 const ref=anchored(floor,top,6,points[0].balance)
 assert.equal(ref,10000)
 const marks=levels(floor-ref,top-ref,6).map(v=>v+ref)
 assert.deepEqual(marks,[8000,9000,10000,11000,12000])
 for(const v of marks)assert.ok(v>=floor&&v<=top)
 // The phone's four levels still land on round thousands.
 assert.deepEqual(levels(floor-anchored(floor,top,4,10000),top-anchored(floor,top,4,10000),4).map(v=>v+anchored(floor,top,4,10000)),[8000,10000,12000])
 // A drawdown counts from the peak itself.
 assert.equal(anchored(-.22,.01,5,0),0)
})

test('chips claim space in a fixed order: the cursor date first, the equity name on the falling side',()=>{
 const t={cursor:'c',worst:'w',recover:'r',flow:'f',balance:'b',equity:'e'}
 const spot={low:i=>[i,0],high:i=>[i,1],rim:i=>[i,9],climb:()=>[5,5],post:()=>[0,0,60,400]}
 const all=tagItems(t,{worst:3,episode:{},flow:null,named:2,n:9},spot,-1)
 // The level labels' column is claimed before any chip, so no chip covers a number.
 assert.deepEqual(all[0].zone,[0,0,60,400])
 const items=all.slice(1)
 assert.deepEqual(items.map(x=>x.node),['c','w','r','f','b','e'])
 assert.equal(items[0].at,null)
 assert.deepEqual(tagItems(t,{worst:3,episode:null,flow:4,named:2,n:9},spot,6)[1].at,[6,9])
 assert.deepEqual(items[3].ats,[])
 // The climb offers three places along its middle, so a narrow plot still finds one.
 assert.equal(items[2].ats.length,3)
 // A cash flow is named at the top of its step, else at its foot.
 assert.deepEqual(tagItems(t,{worst:3,episode:null,flow:4,named:2,n:9},spot,6)[4].ats,[[4,1],[3,1]])
 assert.deepEqual(items[5].sides[0],'left')
 // The balance name tries places along the balance cord, early in the file first.
 assert.deepEqual(items[4].ats,[[0,1],[1,1],[2,1],[2,1],[5,1],[6,1]])
 // The name sits halfway up the fall into the worst moment.
 assert.equal(nameAt([0,-1,-2,-4,-3,-1,0],3),2)
})

test('recovery is said in plain words, low to recovery, the span the Slowest shortcut ranks by',()=>{
 assert.equal(spoken(2*86400000),'2 days')
 assert.equal(spoken(140*3600000),'5 days 20 hours')
 assert.equal(spoken(3600000),'1 hour')
 assert.equal(spoken(30000),'under a minute')
 assert.equal(spoken(null),'not observed')
 const points=example().equity,r=copyRisk(points)
 const {ranked}=recoveryEpisodes(r.series)
 assert.equal(recoveryWords(r.series,ranked[0]),'Recovered in 2 days')
 const open={trough:1,end:3,recovered:null}
 assert.equal(recoveryWords([{t:0},{t:0},{t:0},{t:2*3600000}],open),'Not recovered after 2 hours')
})

test('the decline shortcuts keep their own focus targets when the deepest is also the slowest',()=>{
 const points=account([[100,100,0],[100,80,0],[100,100,0],[100,99,0]])
 const r=copyRisk(points)
 const html=episodeSheet(r,0)
 assert.match(html,/data-shortcut="deepest"/)
 assert.match(html,/data-shortcut="slowest"/)
 assert.equal((html.match(/data-shortcut=/g)||[]).length,2)
})

test('a chip above the rim slides past the level column instead of vanishing near the left edge',()=>{
 const svg=()=>({setAttribute(){}})
 globalThis.document={createElementNS:svg}
 const node=()=>({offsetWidth:158,offsetHeight:32,style:{}})
 const cursor=node(),name=node()
 const layer=tagLayer({replaceChildren(){}})
 layer.measure([cursor,name])
 const zone=[0,40,70,300]
 // The cursor sits just right of the level labels; centred, its handle would cover them.
 layer.place([{zone},{node:cursor,at:[72,36],sides:['above','below'],gap:4},{node:name,at:[90,120],sides:['above','below']}],{left:6,top:0,right:390,bottom:400})
 for(const chip of [cursor,name]){
   assert.equal(chip.style.visibility,'','shown')
   const [x,y]=chip.style.transform.match(/-?[\d.]+/g).map(Number)
   const overlaps=x<zone[0]+zone[2]&&x+158>zone[0]&&y<zone[1]+zone[3]&&y+32>zone[1]
   assert.ok(!overlaps,'never over a level label')
 }
 delete globalThis.document
})

test('a chip never covers the drawn data or leaves the panel: it moves out along its sides until it is clear',()=>{
 globalThis.document={createElementNS:()=>({setAttribute(){}})}
 const node=()=>({offsetWidth:120,offsetHeight:30,style:{}})
 const chip=node(),other=node()
 const layer=tagLayer({replaceChildren(){}})
 layer.measure([chip,other])
 const frame={left:0,top:0,right:400,bottom:300}
 const box=c=>{const [x,y]=c.style.transform.match(/-?[\d.]+/g).map(Number);return [x,y,120,30]}
 const hit=(a,b)=>a[0]<b[0]+b[2]&&a[0]+a[2]>b[0]&&a[1]<b[1]+b[3]&&a[1]+a[3]>b[1]
 // The data: a steep line just right of the anchor and a band under it.
 const data=[[208,40,6,200],[150,180,120,40]]
 layer.place([{node:chip,at:[200,150],sides:['right','below','left']}],frame,[],data)
 assert.equal(chip.style.visibility,'')
 const b=box(chip)
 for(const d of data)assert.ok(!hit(b,d),'clear of the data '+d)
 assert.ok(b[0]>=0&&b[1]>=0&&b[0]+120<=400&&b[1]+30<=300,'inside the panel')
 // Near the right edge a chip that would cross the panel goes to its other side, never past the edge.
 layer.place([{node:other,at:[360,100],sides:['right','left']}],frame,[],[])
 const o=box(other)
 assert.ok(o[0]+120<=400&&o[0]+120<=360,'on the left of an anchor near the edge')
 delete globalThis.document
})

test('a chip stepping out past a line is pulled back inside the panel rather than dropped, on its own side of the anchor',()=>{
 globalThis.document={createElementNS:()=>({setAttribute(){}})}
 const chip={offsetWidth:98,offsetHeight:46,style:{}}
 const layer=tagLayer({replaceChildren(){}})
 layer.measure([chip])
 // A steep climb just right of the anchor; one step out the chip would cross the panel's right edge by a pixel.
 layer.place([{node:chip,at:[170,150],sides:['right']}],{left:0,top:0,right:290,bottom:300},[],[[176,100,8,80]])
 assert.equal(chip.style.visibility,'')
 const [x]=chip.style.transform.match(/-?[\d.]+/g).map(Number)
 assert.ok(x>184&&x+98<=290,'right of the climb and inside the panel: '+x)
 delete globalThis.document
})

// The cut's floor at every snapshot column, read back from the geometry: [snapshot, z of the floor].
const riskFloors=c=>{
 const out=new Map()
 for(let v=0;v<c.position.length/3;v++)if(c.part[v]===1&&Number.isInteger(c.snapshot[v]))out.set(c.snapshot[v],c.position[v*3+2])
 return out
}

test('the cut into the tablet is as deep at every snapshot as lib/portfolio.js says equity was below balance',()=>{
 const points=example().equity,r=copyRisk(points)
 const scale=.002,k=.6,y=v=>v*scale
 const runs=bandRuns(points.map(p=>p.balance),points.map(p=>p.equity),i=>i*.1,y)
 const c=riskCut(runs,{k})
 const floors=riskFloors(c)
 assert.ok(floors.size>120,'a floor for nearly every snapshot: '+floors.size)
 for(const [i,z] of floors)assert.ok(Math.abs(-z-r.series[i].floating*scale*k)<1e-6,'snapshot '+i+': '+(-z)+' against '+r.series[i].floating*scale*k)
 // The deepest point of the cut is the worst open loss lib/ reports, and the ruler's full depth reaches past it.
 const deepest=[...floors].reduce((a,b)=>b[1]<a[1]?b:a)
 assert.equal(r.series[deepest[0]].floating,r.worstFloat)
 assert.ok(riskRuler(r.worstFloat,scale*k).at(-1).depth>=r.worstFloat*scale*k)
 // Every wall and floor faces out of the cut toward the viewer's side, so one light shades it as a solid.
 for(let v=0;v<c.position.length/3;v++)if(c.part[v]===1)assert.ok(c.normal[v*3+2]>0,'the floor faces the viewer')
})

test('in Drawdown the same cut is measured from the running peak, at the depth lib/ gives each snapshot',()=>{
 const points=example().equity,r=copyRisk(points)
 const downs=r.series.map(row=>-settled(row.dd)),scale=4,k=.6
 const c=riskCut(bandRuns(downs.map(()=>0),downs,i=>i,v=>v*scale),{k})
 for(const [i,z] of riskFloors(c))assert.ok(Math.abs(-z-settled(r.series[i].dd)*scale*k)<1e-6,'snapshot '+i)
})

test('a deposit moves the rim and the floor together, so the cut keeps its depth across it',()=>{
 // Balance and equity both step up by 1,250 at snapshot 2; the open loss stays 100.
 const hi=[1000,1000,2250,2250],lo=[900,900,2150,2150]
 const c=riskCut(bandRuns(hi,lo,i=>i,v=>v/1000),{k:1})
 const floors=riskFloors(c)
 assert.deepEqual([...floors.values()].map(z=>Math.round(-z*1000)/1000),[.1,.1,.1,.1])
})

test('the face of the tablet covers everything but the cut, so no part of the front hides or doubles a value',()=>{
 const hi=[10,10,10,10,10],lo=[10,9,6,9,10]
 const runs=bandRuns(hi,lo,i=>i,v=>v)
 const face=riskFace(runs,{left:-1,right:5,top:12,bottom:2})
 // Area of the face = the rectangle less the band between the two edges (1 + 4 + 1 over unit columns, by trapezoids).
 let area=0
 for(let t=0;t<face.index.length;t+=3){
  const [a,b,c]=[0,1,2].map(j=>face.index[t+j]*3).map(v=>[face.position[v],face.position[v+1]])
  area+=Math.abs((b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]))/2
 }
 const band=.5+2.5+2.5+.5
 assert.ok(Math.abs(area-(6*10-band))<1e-9,'face area '+area)
 for(let v=0;v<face.position.length/3;v++)assert.equal(face.position[v*3+2],0)
})

test('grid rules are printed on the face only, broken where the cut opens',()=>{
 const runs=bandRuns([10,10,10],[10,6,10],i=>i,v=>v)
 const rules=riskRules(runs,[8,11],-1,3)
 // The level 8 crosses the cut between x .5 and 1.5; the level 11 lies above it and runs whole.
 const at=y=>rules.filter(r=>r[2]===y).map(r=>[r[0],r[1]].map(v=>Math.round(v*1000)/1000))
 assert.deepEqual(at(8),[[-1,.5],[1.5,3]])
 assert.deepEqual(at(11),[[-1,3]])
})

test('the depth ruler steps in round amounts from the face to past the deepest cut',()=>{
 const marks=riskRuler(1851.12,.01)
 assert.deepEqual(marks.map(m=>m.value),[0,500,1000,1500,2000])
 assert.ok(marks.every(m=>Math.abs(m.depth-m.value*.01)<1e-12))
 assert.deepEqual(riskRuler(.186,10,4).map(m=>m.value),[0,.05,.1,.15,.2])
})

test('the flat drawing marks each ruler step inside the loss band, where the gap is at least that deep',()=>{
 const loss=[[0,0,10,0],[1,0,30,1],[2,0,10,2]];loss.sign=-1
 const gain=[[3,10,0,3],[4,10,-20,4]];gain.sign=1
 assert.deepEqual(riskStrata([loss,gain],15),[[[.25,15],[1,15],[1.75,15]]])
 // A level the band only touches draws nothing; levels stop at the deepest gap.
 assert.deepEqual(riskStrata([loss],30),[])
 // The same on screen with the money axis pointing up (upper edge has the larger y).
 const up=[[0,30,20,0],[1,30,0,1],[2,30,20,2]];up.sign=-1
 assert.deepEqual(riskStrata([up],15),[[[.25,15],[1,15],[1.75,15]]])
 // Agrees with lib: on the example the 500 line runs only where copyRisk's floating loss is 500 or more.
 const points=example().equity,r=copyRisk(points),scale=.01
 const runs=bandRuns(points.map(p=>p.balance),points.map(p=>p.equity),i=>i,v=>-v*scale)
 const lines=riskStrata(runs,500*scale)
 const deep=r.series.map((row,i)=>row.floating>=500?i:-1).filter(i=>i>=0)
 for(const line of lines)for(const [x] of line){
  const i=Math.round(x)
  if(Math.abs(x-i)<1e-9)assert.ok(r.series[i].floating>=500-1e-6,'snapshot '+i)
 }
 assert.ok(deep.length>0&&deep.every(i=>lines.some(line=>line.some(([x])=>Math.abs(x-i)<1e-9))))
})

test('every snapshot of a file whose snapshots stand apart on screen can be picked with a pointer',()=>{
 // Five snapshots, worst at 2 and Now at 4: 3 used to land on 2 and 3 on Now.
 for(const gap of [6,12,80])for(let i=0;i<5;i++){
  assert.equal(detent(i,[2,null,null,4],gap),i,'snapshot '+i+' at '+gap+' px apart')
  assert.equal(detent(i+.4,[2,null,null,4],gap),i,'just right of snapshot '+i)
 }
 for(let i=0;i<61;i++)assert.equal(detent(i,[30,31,59,60],8),i)
 assert.equal(detent(5,[],2),5)
 assert.equal(detent(5.2,[6],NaN),5,'an unknown spacing never snaps')
})

test('on a dense file a pointer a few pixels from the worst or the latest snapshot lands on it, the nearer one winning',()=>{
 const gap=300/399,x=px=>px/gap
 assert.equal(detent(150+x(4),[150,null,null,399],gap),150)
 assert.equal(detent(150-x(3),[150,null,null,399],gap),150)
 assert.equal(detent(399-x(5),[150,null,null,399],gap),399)
 assert.equal(detent(150+x(20),[150,null,null,399],gap),Math.round(150+x(20)),'too far from Worst to snap')
 assert.equal(detent(399-x(1),[395,null,null,399],gap),399)
 assert.equal(detent(395+x(1),[395,null,null,399],gap),395)
})

test('a hovering pointer previews the snapshot a press at the same place commits',()=>{
 for(const [n,px,keys] of [[5,320,[2,null,null,4]],[401,300,[150,null,null,400]],[101,300,[42,null,null,100]]]){
  let at=0,hovered=null
  const h={current:()=>at,select:i=>{at=i},quiet(){},clear(){},held(){},read(){},detent:(x,gap)=>detent(x,keys,gap)}
  const s=scrubbing(h,()=>n,i=>{hovered=i},null,()=>px)
  for(let k=0;k<=400;k++){
   const p=k/400
   s.hover(p,{type:'pointermove'})
   s.tap(p,{type:'pointerup'})
   assert.equal(at,hovered,n+' snapshots at p='+p)
   s.end(p,{type:'pointerup'})
   assert.equal(at,hovered)
  }
 }
})

test('keys step past a named snapshot one at a time; a pointer is drawn to it and stays on release',()=>{
 let at=40,picked=[]
 const h={current:()=>at,select:(i,live)=>{picked.push([i,live]);at=i},quiet(){},clear(){},held(){},read(){},detent:(x,gap)=>detent(x,[42],gap)}
 const s=scrubbing(h,()=>101,()=>{},null,()=>300)
 const key={type:'keydown'},drag={type:'pointermove'}
 s.move(.41,key);s.move(.42,key);s.move(.43,key)
 assert.deepEqual(picked.map(p=>p[0]),[41,42,43])
 at=40;picked=[]
 s.move(.41,drag);s.end(.43,{type:'pointerup'})
 assert.deepEqual(picked,[[42,true],[42,false]])
})

test('a recovery with a cash flow inside it says the flow was left out of the measure',()=>{
 const series=[0,1,2,3,4].map(i=>({t:i*86400000})),e={peak:0,trough:1,end:3,recovered:3,recovery:2*86400000}
 assert.equal(recoveryWords(series,e,2),'Recovered in 2 days, cash flows excluded')
 assert.equal(recoveryWords(series,e,4),'Recovered in 2 days')
 assert.equal(recoveryWords(series,e,null),'Recovered in 2 days')
})

test('the headline names the worst, recovered, deposit and latest snapshots and no other one',()=>{
 const o={worst:10,e:{end:20,recovered:true},flow:30,flowSign:1,last:40,recovery:true}
 assert.equal(moment(10,o),'Worst')
 assert.equal(moment(20,o),'Recovered')
 assert.equal(moment(20,{...o,e:{end:20,recovered:null}}),'')
 assert.equal(moment(30,o),'Deposit')
 assert.equal(moment(30,{...o,flowSign:-1}),'Withdrawal')
 assert.equal(moment(40,o),'Now')
 assert.equal(moment(5,o),'')
 // Beside an open loss, "Recovered" would contradict "below balance": equity is back at its peak, not at the balance.
 assert.equal(moment(20,{...o,recovery:false}),'Back at peak')
})

test('the recovery chip names its snapshot with the same word as the headline in each measure',()=>{
 const series=[0,1,2,3].map(i=>({t:i*86400000})),e={peak:0,trough:1,end:3,recovered:3,recovery:2*86400000}
 // The name never breaks across lines where the phone folds the chip.
 const plain=s=>s.replace(/ /g,' ')
 for(const recovery of [false,true]){
  const word=moment(e.end,{e,recovery})
  assert.equal(plain(recoverChip(series,e,null,recovery)),word+' in 2 days')
  assert.ok(recoverChip(series,e,null,recovery).startsWith(word.replace(/ /g,' ')+' '))
 }
 assert.equal(plain(recoverChip(series,e,2,false)),'Back at peak in 2 days, cash flows excluded')
 // A decline still open has no recovery to name.
 assert.equal(recoverChip(series,{...e,recovered:null},null,false),'Not recovered after 2 days')
})

const page=rows=>{
 const data={...example(),equity:rows.map(([balance,equity],i)=>({t:i*3600000,balance,equity,flow:0}))}
 return risk({data,view:'risk',page:0,controls:{}},analyze('risk',data))
}
const measure=(html,label)=>{const m=html.match(new RegExp('<span>'+label+'</span><div class="metric-number ([^"]*)"><strong>([^<]*)</strong>'));return {style:m[1].trim(),text:m[2]}}

test('a measure that prints as zero carries no sign and no gain or loss colour, on the page and in the sheet',()=>{
 // Equity 1 in 100,000 below the start: a return and a drawdown of -0.001%, both 0.0% at one decimal.
 const html=page([[100000,100000],[100000,99999],[100000,99999]])
 assert.deepEqual(measure(html,'Equity change'),{style:'',text:'0.0%'})
 assert.deepEqual(measure(html,'Equity drawdown'),{style:'',text:'0.0%'})
 const none=page([[100,100],[100,100]])
 assert.deepEqual(measure(none,'Largest open loss'),{style:'',text:'0.00'})
 // A real move keeps its sign and colour.
 const down=page([[100,100],[100,90],[100,95]])
 assert.deepEqual(measure(down,'Equity drawdown'),{style:'down',text:'-10.0%'})
 assert.deepEqual(measure(down,'Equity change'),{style:'down',text:'-5.0%'})
 assert.deepEqual(measure(page([[100,100],[100,110]]),'Equity change'),{style:'up',text:'+10.0%'})
 // The headline and the sheet use the same rule.
 const hair=reading('balance',{balance:10000,equity:9999.999},{dd:0})
 assert.deepEqual([hair.figure,hair.unit,hair.rate,hair.sign],['0.00','equity = balance','',0])
 const near=reading('recovery',{balance:10000,equity:9999.6},{dd:4e-5})
 assert.equal(near.figure,'0.0%')
 assert.equal(near.sign,0)
 // The word follows the printed figure too: "0.0% below peak" would contradict itself.
 assert.equal(near.unit,'at peak')
 const rows=sheetRows({t:0,balance:10000,equity:9999.999,flow:0},{dd:4e-5})
 assert.equal(rows.float,'0.00')
 assert.equal(rows.share,'0.0%')
 assert.equal(rows.dd,'0.0%')
 const deep=sheetRows({t:0,balance:10000,equity:8000,flow:-50},{dd:.2})
 assert.deepEqual([deep.float,deep.share,deep.dd,deep.flow],['-2,000.00','-20.0%','-20.0%','-50.00'])
})

test('helpers CopyRisk adds to the file it shares with TraderDNA carry a risk prefix, so the two never declare one name',()=>{
 const src=readFileSync(new URL('../app/portfolio-view.js',import.meta.url),'utf8')
 // The signed formatters predate the split and are already on both sides.
 const shared=new Set(['signedAt','signedAmount','signedShare'])
 const names=[...src.matchAll(/^(?:const|let|function) (\w+)/gm)].map(m=>m[1]).filter(name=>!shared.has(name))
 assert.deepEqual(names.filter(name=>!/^risk[A-Z]/.test(name)),[])
})

test('a wiped-out account prints no equity change, as the scorecard does, never a zero return',()=>{
 const html=page([[100,100],[100,50],[100,0],[100,20]])
 assert.deepEqual(measure(html,'Equity change'),{style:'',text:'–'})
})

test('the cursor tag reads its own value, signed like the headline, so a hover is read at the cursor',()=>{
 const t=Date.UTC(2026,0,13,16)
 assert.deepEqual(cursorTag('balance',{t,balance:10000,equity:8148.88},{dd:.19}),{when:'13 Jan · 16:00',figure:'-1,851.12',sign:-1})
 assert.deepEqual(cursorTag('recovery',{t,balance:10000,equity:8148.88},{dd:.196}),{when:'13 Jan · 16:00',figure:'-19.6%',sign:-1})
 // At the balance the value is a plain zero: no sign, no loss colour.
 assert.deepEqual(cursorTag('balance',{t,balance:10000,equity:10000},{dd:0}),{when:'13 Jan · 16:00',figure:'0.00',sign:0})
})

test('the stepper names the snapshot it is on, so its arrows plainly step snapshots',()=>{
 assert.equal(counter(0,129),'1 of 129')
 assert.equal(counter(52,129),'53 of 129')
 // Between the arrows it prints as one token; the spoken label keeps the words.
 assert.equal(tally(52,129),'53/129')
})
