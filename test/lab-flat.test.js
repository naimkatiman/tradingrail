import test from 'node:test'
import assert from 'node:assert/strict'
import { flatBoard } from '../app/lab-flat.js'
import { relief } from '../app/lab-relief.js'
import { wallLevels } from '../app/lab-labels.js'
import { reader, cutLine, costLimit } from '../app/lab-reading.js'
import { multiple } from '../app/ui.js'
import { mapHelp } from '../app/landscape.js'

// The flat cost map (Lite, no WebGL, a lost context) drawn into enough DOM to
// read its SVG back: the map, the strip of every tested delay under it, the
// marked delay bold through exact readings, its R numbers and the pointer.
const columns=[0,2,4,6,8,10,12],rows=[0,900,1800,2700,3600,4500,5400]
const value=(cost,delay)=>.8-cost/10-delay/9000
const cells=rows.flatMap(delay=>columns.map(cost=>({cost,delay,n:40,avg:value(cost,delay)})))
const grid={axis:'spread',columns,rows,cells}

function flatDom(width,height){
  const el=tag=>{
    const e={tag,children:[],parent:null,style:{},dataset:{},className:'',textContent:'',attrs:{},innerHTML:'',tabIndex:-1,
      classList:{add(){},remove(){},toggle(){}},setAttribute(k,v){e.attrs[k]=v},removeAttribute(k){delete e.attrs[k]},getAttribute:k=>e.attrs[k]??null,
      addEventListener(type,f){(e.on[type]||=[]).push(f)},removeEventListener(){},on:{},getClientRects:()=>[],
      getContext:()=>({font:'',measureText:t=>({width:t.length*7}),createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){}}),
      toDataURL:()=>'data:image/png;base64,',
      append(...kids){for(const k of kids){k.remove();k.parent=e;e.children.push(k)}},
      remove(){if(e.parent){e.parent.children.splice(e.parent.children.indexOf(e),1);e.parent=null}}}
    return e
  }
  const doc={createElement:el,createElementNS:(_,tag)=>el(tag),querySelector:()=>null,defaultView:{requestAnimationFrame:f=>{f();return 0}}}
  const svg=el('svg'),moving=el('g')
  svg.querySelector=s=>s==='.lab-moving'&&svg.innerHTML.includes('lab-moving')?moving:null
  const host=Object.assign(el('div'),{ownerDocument:doc,clientWidth:width,clientHeight:height,
    getBoundingClientRect:()=>({left:0,top:0,right:width,bottom:height,width,height}),querySelector:s=>s==='svg'?svg:null})
  globalThis.getComputedStyle=()=>({fontFamily:'sans-serif'})
  globalThis.ResizeObserver=class{observe(){}disconnect(){}}
  globalThis.requestAnimationFrame=f=>{f();return 0}
  globalThis.cancelAnimationFrame=()=>{}
  return {host,svg,moving}
}
const cleanup=chart=>{chart.destroy();for(const k of ['getComputedStyle','ResizeObserver','requestAnimationFrame','cancelAnimationFrame'])delete globalThis[k]}

// A board with the marker at (cost, delay), its strip drawn through cutLine as landscape.js does.
function board({width=1440,height=900,mark={cost:3,delay:0},run=(i,m,o)=>({n:40,avg:value(o.spread,o.delay)})}={}){
  const dom=flatDom(width,height),field=relief(cells,columns.length,rows.length)
  const read=reader({market:{},inputs:[],settings:{spread:mark.cost,delay:mark.delay},grid,run})
  const where={u:mark.cost/2,v:mark.delay/900},picks=[]
  const handlers={label:'',most:()=>12,cost:()=>mark.cost,where:()=>where,pickCost(){},pickGrid:(u,v,how)=>picks.push([u,v,how]),
    quiet(){},grip(){},settle(){},preview(){}}
  const chart=flatBoard(dom.host,{result:null,bar:null},handlers)
  chart.set({field,levels:wallLevels(field.low,field.high,multiple),step:.1})
  const cut=cutLine(read,columns,mark,costLimit(read,columns,mark.delay)).map(p=>({u:p.cost/2,r:p.avg}))
  chart.show({cut})
  return {...dom,chart,cut,picks,field}
}
const rects=html=>[...html.matchAll(/<rect class="lab-plinth" x="([\d.-]+)" y="([\d.-]+)" width="([\d.-]+)" height="([\d.-]+)"/g)].map(m=>m.slice(1).map(Number))
const pathOf=(html,name)=>new RegExp('<path class="'+name+'"[^>]* d="([^"]*)"').exec(html)?.[1]??''
const points=d=>[...d.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map(m=>[+m[1],+m[2]])

test('the flat map\'s strip draws every tested delay across the costs, on one R scale with zero and the round levels',()=>{
  const {svg,field,chart}=board()
  const [map,strip]=rects(svg.innerHTML)
  assert.ok(strip[1]>map[1]+map[3],'the strip sits under the map')
  const lines=pathOf(svg.innerHTML,'lab-rows')
  assert.equal((lines.match(/M/g)||[]).length,rows.length,'one line per tested delay')
  assert.equal(points(lines).length,rows.length*columns.length,'through every measured result')
  // One linear R scale through zero: set by the first result, it places every
  // other result and every drawn round level.
  const zero=points(pathOf(svg.innerHTML,'lab-zero'))[0][1]
  const perR=(zero-points(lines)[0][1])/value(0,0)
  const levelYs=svg.innerHTML.split('<path class="lab-level" d="').slice(1).map(s=>points(s.split('"')[0])[0][1])
  const values=wallLevels(field.low,field.high,multiple).map(l=>l.value)
  assert.ok(levelYs.length>=1,'a round level besides zero')
  for(const y of levelYs)assert.ok(values.some(v=>v&&Math.abs(zero-y-v*perR)<.2),'a drawn level at '+y+' is a wall level')
  for(const [k,[,y]] of points(lines).entries()){
    const j=Math.floor(k/columns.length),i=k%columns.length
    assert.ok(Math.abs(zero-y-value(columns[i],rows[j])*perR)<.2,'delay '+rows[j]+' at '+columns[i]+' bps')
  }
  for(const [,y] of points(lines))assert.ok(y>=strip[1]&&y<=strip[1]+strip[3],'inside the strip: '+y)
  cleanup(chart)
})

test('the marked delay is bold through its exact readings, filled green above zero and terracotta below',()=>{
  const {moving,cut,svg,chart}=board({mark:{cost:3,delay:450}})
  const html=moving.innerHTML,bold=points(pathOf(html,'lab-cut'))
  assert.equal(bold.length,cut.length,'a point for every exact reading')
  const zero=points(pathOf(svg.innerHTML,'lab-zero'))[0][1]
  for(const [k,p] of cut.entries())if(Math.abs(p.r)>1e-9)assert.equal(bold[k][1]<zero,p.r>0,'on the side of zero its sign says at '+p.u)
  // The fill is one shape cut at zero: gain clipped above the zero line, loss below it.
  const clip=name=>{const m=new RegExp('<clipPath id="'+name+'"><rect x="[\\d.-]+" y="([\\d.-]+)" width="[\\d.-]+" height="([\\d.-]+)"').exec(html);return [+m[1],+m[1]+ +m[2]]}
  assert.ok(Math.abs(clip('lab-cut-up')[1]-zero)<.06,'gain ends at zero')
  assert.ok(Math.abs(clip('lab-cut-down')[0]-zero)<.06,'loss starts at zero')
  assert.match(html,/class="lab-cut-gain" clip-path="url\(#lab-cut-up\)"/)
  assert.match(html,/class="lab-cut-loss" clip-path="url\(#lab-cut-down\)"/)
  assert.equal(pathOf(html,'lab-cut-gain'),pathOf(html,'lab-cut-loss'),'one fill, split only by the clip')
  // The marker's own reading is a dot on the bold line.
  assert.match(html,/class="lab-cut-dot"/)
  cleanup(chart)
})

test('the strip numbers zero first, then the largest levels, four wide and two on a phone, clear of the marker',()=>{
  for(const [width,height,most] of [[1440,900,4],[390,844,2]]){
    const {moving,svg,chart}=board({width,height})
    const nums=[...moving.innerHTML.matchAll(/<text class="lab-cut-num" x="([\d.-]+)" y="([\d.-]+)">([^<]*)<\/text>/g)].map(m=>({x:+m[1],y:+m[2],text:m[3]}))
    assert.ok(nums.length>=1&&nums.length<=most,width+': '+nums.map(n=>n.text))
    assert.equal(nums[0].text,'0.00R','zero first: '+width)
    const [,strip]=rects(svg.innerHTML)
    for(const n of nums)assert.ok(n.y-12>=strip[1]&&n.y<=strip[1]+strip[3],'inside the strip: '+n.text)
    // The marker's line runs down through the strip: no number sits on it.
    const x=points(pathOf(moving.innerHTML,'lab-cross'))[0][0]
    for(const n of nums)assert.ok(x<n.x-4||x>n.x+n.text.length*7.2+2+4,'off the marker: '+n.text)
    cleanup(chart)
  }
})

test('a finger on the strip moves the cost only; on the map it moves both',()=>{
  const {host,picks,svg,chart}=board({mark:{cost:3,delay:900}})
  const [map,strip]=rects(svg.innerHTML)
  const tap=(x,y)=>{
    const e={button:0,isPrimary:true,pointerType:'touch',pointerId:1,clientX:x,clientY:y,currentTarget:host,target:host}
    for(const f of host.on.pointerdown)f({...e,type:'pointerdown'})
    for(const f of host.on.pointerup)f({...e,type:'pointerup'})
  }
  const mid=map[0]+map[2]/2
  tap(mid,strip[1]+strip[3]/2)
  assert.equal(picks.at(-1)[1],1,'the marked delay is kept')
  assert.ok(Math.abs(picks.at(-1)[0]-3)<.2,'the cost under the finger: '+picks.at(-1)[0])
  tap(mid,map[1]+10+(map[3]-20)*.25)
  assert.ok(Math.abs(picks.at(-1)[1]-4.5)<.3,'on the map the delay follows the finger: '+picks.at(-1)[1])
  cleanup(chart)
})

// The defect: the flat map draws thin contour lines every data.step, the 3D
// model no longer does, and the sheet dropped the sentence that named them.
test('the sheet names the flat map\'s thin lines and their step',()=>{
  const {svg,chart}=board()
  const contours=pathOf(svg.innerHTML,'lab-contour')
  assert.ok(contours.length>0,'the flat map draws contour lines')
  const help=mapHelp('spread',.1)
  assert.match(help,/thin lines/,'the sheet names them')
  assert.match(help,/0\.10R/,'and their step')
  assert.match(mapHelp('slippage',.25),/0\.25R/)
  cleanup(chart)
})

// The defect: the strip's scale spanned the grid alone, so an exact reading
// at a delay between rows that lost more than any measured cell drew the bold
// line and its fill below the strip, over the bar.
test('the bold line stays inside the strip when an exact reading between rows lies beyond every measured result',()=>{
  const run=(i,m,o)=>({n:40,avg:o.delay===450?-3+o.spread/20:value(o.spread,o.delay)})
  const {moving,svg,chart,cut}=board({mark:{cost:3,delay:450},run})
  assert.ok(Math.min(...cut.map(p=>p.r))<-2.4,'the reading lies past the grid')
  const [,strip]=rects(svg.innerHTML)
  for(const name of ['lab-cut','lab-cut-gain'])for(const [x,y] of points(pathOf(moving.innerHTML,name)))
    assert.ok(y>=strip[1]&&y<=strip[1]+strip[3],name+' inside the strip at '+x.toFixed(1)+': '+y.toFixed(1)+' not in '+strip[1].toFixed(1)+' to '+(strip[1]+strip[3]).toFixed(1))
  cleanup(chart)
})
