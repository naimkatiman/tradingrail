import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {thin,beside,titleAt,clearOf} from '../lib/levels.js'
import {opened,exploreRoom} from '../lib/gesture.js'
import {luminance,contrast,colour,backing,recede} from '../lib/legible.js'
import {axisLayer} from '../app/stage-axes.js'

test('every class an axis label carries is styled by the kit sheet',()=>{
  const css=readFileSync(new URL('../app/stage-kit.css',import.meta.url),'utf8')
  const made=[]
  const node=()=>({className:'',textContent:'',style:{},offsetWidth:30,offsetHeight:16,classList:{toggle(){}},setAttribute(){},append(){},replaceChildren(){},remove(){}})
  globalThis.document={createElement:()=>{const n=node();made.push(n);return n}}
  try{
    axisLayer(node()).set({
      value:{min:-1,max:2,at:v=>[0,v,0],title:'Return'},
      along:{ticks:[{at:[0,0,0],text:'W1'}],title:'Entry week'},
      depth:{ticks:[{at:[0,0,1],text:'3 months'}],title:'Holding period'}})
  }finally{delete globalThis.document}
  // The first element made is the layer itself; the rest are its labels.
  const classes=new Set(made.slice(1).map(n=>n.className).filter(Boolean))
  assert.ok(classes.has('title')&&classes.has('zero'))
  for(const name of classes)assert.ok(new RegExp('\\.stage-axis span\\.'+name+'\\b').test(css),'span.'+name+' has no rule')
})

test('the gesture helpers can be imported into any app file without meeting a function of the same name',()=>{
  const gesture=readFileSync(new URL('../lib/gesture.js',import.meta.url),'utf8')
  const exported=new Set([...gesture.matchAll(/export function (\w+)/g)].map(m=>m[1]))
  const dir=new URL('../app/',import.meta.url)
  const met=[]
  for(const file of readdirSync(dir).filter(f=>f.endsWith('.js'))){
    const source=readFileSync(new URL(file,dir),'utf8')
    for(const m of source.matchAll(/function (\w+)\s*\(/g))if(exported.has(m[1]))met.push(file+': '+m[1])
  }
  assert.deepEqual(met,[])
})

const box=(x,y,w=40,h=16)=>({x,y,w,h})

test('a label gives way to a pinned element that covers it, and only to one that does',()=>{
  // Without pinned boxes thin() is unchanged.
  assert.deepEqual(thin([box(0,0),box(50,0),box(100,0)],4),[0,1,2])
  assert.deepEqual(thin([box(0,0),box(50,0),box(100,0)],4,[]),[0,1,2])
  // A card over the middle label: it goes, the others stay.
  assert.deepEqual(thin([box(0,0),box(50,0),box(100,0)],4,[box(55,-4,20,30)]),[0,2])
  // A pinned box only has to touch, the gap does not apply to it.
  assert.deepEqual(thin([box(0,0)],4,[box(41,0,20,16)]),[0])
  assert.deepEqual(thin([box(0,0)],4,[box(39,0,20,16)]),[])
  // A label dropped for a pin frees its place: the next one in priority may take it.
  assert.deepEqual(thin([box(0,0),box(20,0)],4,[box(0,0,10,10)]),[1])
  // Missing pins are ignored.
  assert.deepEqual(thin([box(0,0)],4,[null,undefined]),[0])
})

test('a label sits beside its anchor on the side asked for',()=>{
  assert.deepEqual(beside([100,50],40,16,'right',6),{x:106,y:42})
  assert.deepEqual(beside([100,50],40,16,'left',6),{x:54,y:42})
  assert.deepEqual(beside([100,50],40,16,'below',6),{x:80,y:56})
  assert.deepEqual(beside([100,50],40,16,'above',6),{x:80,y:28})
})

test('an axis title sits at the middle of the axis, beyond its tick labels',()=>{
  // An along axis from x 0 to 200 at y 100, labels 16 tall below it.
  assert.deepEqual(titleAt([[0,100],[100,100],[200,100]],'below',60,16,16,6),{x:70,y:126})
  assert.deepEqual(titleAt([[0,100],[200,100]],'above',60,16,16,6),{x:70,y:58})
  // A receding depth axis, labels up to 30 wide on its right: the farthest pair sets the middle.
  assert.deepEqual(titleAt([[100,300],[140,200],[160,150]],'right',50,16,30,6),{x:173.2,y:217})
  assert.deepEqual(titleAt([[100,300],[160,150]],'left',50,16,30,6),{x:36.8,y:217})
  // A perspective along axis falling 40 px over 200: the title steps 6 px further down.
  assert.deepEqual(titleAt([[0,100],[200,140]],'below',60,16,16,6),{x:70,y:152})
  // One tick: the title sits beyond it. None: no title.
  assert.deepEqual(titleAt([[10,10]],'below',20,16,16,6),{x:0,y:36})
  assert.equal(titleAt([],'below',20,16,16,6),null)
})

test('an axis title steps out past its own tick labels on a slanted axis',()=>{
  // Clear already: it stays where it is.
  assert.deepEqual(clearOf(box(0,40),[box(0,0)],[0,6]),box(0,40))
  // On a tick label: it steps down 6 px at a time until 4 px clear of every one.
  assert.deepEqual(clearOf(box(0,10),[box(0,0),box(30,14)],[0,6]),box(0,34))
  // Sideways for a depth title on the right.
  assert.deepEqual(clearOf(box(10,0),[box(0,0)],[6,0]),box(46,0))
  // It gives up after tries steps and returns null, so the tick keeps its place.
  assert.equal(clearOf(box(0,0),[box(0,0,40,400)],[0,6],4),null)
  // Missing boxes are ignored.
  assert.deepEqual(clearOf(box(0,0),[null],[0,6]),box(0,0))
})

test('the opened pose is held inside the explore limits, and no pose is the resting one',()=>{
  const limits={azimuth:1.05,low:-.3,high:.9,near:.55,far:1.7}
  assert.deepEqual(opened(null,limits),{azimuth:0,elevation:0,zoom:1})
  assert.deepEqual(opened(undefined,limits),{azimuth:0,elevation:0,zoom:1})
  assert.deepEqual(opened({azimuth:.4},limits),{azimuth:.4,elevation:0,zoom:1})
  assert.deepEqual(opened({azimuth:-2,elevation:2,zoom:.1},limits),{azimuth:-1.05,elevation:.9,zoom:.55})
  // Not a number falls back to rest on that axis.
  assert.deepEqual(opened({azimuth:NaN,elevation:'x',zoom:Infinity},limits),{azimuth:0,elevation:0,zoom:1})
})

test('the explore room clears Close at the top and the bottom row',()=>{
  const host={x:0,y:0,w:390,h:844}
  // Close 44 tall at 12, the row 58 tall ending 12 above the bottom.
  assert.deepEqual(exploreRoom(host,{x:274,y:12,w:104,h:44},{x:12,y:774,w:366,h:58},8),{top:64,right:8,bottom:78,left:8})
  // Without Close or a row there is only the gap.
  assert.deepEqual(exploreRoom(host,null,null,8),{top:8,right:8,bottom:8,left:8})
  // A host that does not start at the viewport's corner.
  assert.deepEqual(exploreRoom({x:10,y:20,w:300,h:400},{x:200,y:30,w:90,h:44},{x:20,y:340,w:280,h:60},8),{top:62,right:8,bottom:88,left:8})
})

test('contrast follows WCAG relative luminance',()=>{
  assert.equal(Math.round(luminance([255,255,255])*1000)/1000,1)
  assert.equal(luminance([0,0,0]),0)
  assert.equal(Math.round(contrast([0,0,0],[255,255,255])*10)/10,21)
  assert.equal(contrast([10,20,30],[10,20,30]),1)
  // The shell's secondary text on its page colour, as the shell notes measure it.
  assert.ok(contrast(colour('#56637c'),colour('#eef1f6'))>5)
  assert.deepEqual(colour('rgb(58, 71, 99)'),[58,71,99])
  assert.deepEqual(colour('rgba(58, 71, 99, 0.5)'),[58,71,99])
  assert.deepEqual(colour('#3a4763'),[58,71,99])
  assert.deepEqual(colour('#fff'),[255,255,255])
  assert.equal(colour('nonsense'),null)
})

test('a quiet label is backed only where what is behind it would fall under 4.5:1',()=>{
  const fill=(rgb,n=100)=>{const a=new Uint8Array(n*4);for(let i=0;i<n;i++)a.set([...rgb,255],i*4);return a}
  const text=colour('#3a4763')
  // Light clay behind: no backing.
  assert.equal(backing(text,fill([243,244,247])),false)
  // The gain clay behind: about 2.9:1, backed.
  assert.equal(backing(text,fill(colour('#4d9c82'))),true)
  // A few dark pixels (a hairline under the text) do not force a backing, many do.
  const mixed=fill([243,244,247],100)
  for(let i=0;i<3;i++)mixed.set([30,40,60,255],i*4)
  assert.equal(backing(text,mixed),false)
  for(let i=0;i<10;i++)mixed.set([30,40,60,255],i*4)
  assert.equal(backing(text,mixed),true)
  // Nothing sampled: back it, the safe side.
  assert.equal(backing(text,new Uint8Array(0)),true)
  // Light text on a dark ground needs no backing.
  assert.equal(backing([255,255,255],fill([20,30,50])),false)
})

test('the quiet backing gives every kit ink at least 4.5:1, and a quiet label has no pill or shadow',()=>{
  const css=readFileSync(new URL('../app/stage-kit.css',import.meta.url),'utf8')
  const backed=/\.stage-quiet\[data-backed\][^{]*\{\s*background:(#[0-9a-f]{6})\s*\}/i.exec(css)
  assert.ok(backed,'an opaque six-digit backing colour')
  // Quiet text, the ink of values in it, and the gain and loss tones.
  for(const ink of ['#3a4763','#131f38','#1c7559','#a83d27'])assert.ok(contrast(colour(ink),colour(backed[1]))>=4.5,ink+' on '+backed[1])
  const quiet=/\n\.stage-quiet \{([^}]*)\}/.exec(css)[1]
  assert.match(quiet,/background:none/)
  assert.match(quiet,/box-shadow:none/)
  assert.match(quiet,/pointer-events:none/)
})

test('a far row recedes toward the ground without losing what its hue says',()=>{
  const ground=colour('#cbd3e0')
  const top=rgb=>rgb.indexOf(Math.max(...rgb))
  for(const hex of ['#4d9c82','#c98466','#9c3f30','#1a45cc']){
    const rgb=colour(hex)
    assert.deepEqual(recede(rgb,0,ground),rgb)
    for(const t of [.25,.5,1,2]){
      const far=recede(rgb,t,ground)
      assert.equal(top(far),top(rgb),hex+' at '+t)
      // It moves toward the ground, never past the share allowed.
      for(let c=0;c<3;c++){
        assert.ok(Math.abs(far[c]-ground[c])<=Math.abs(rgb[c]-ground[c])+1e-9)
      }
    }
    // At most 40% of the way by default, and t beyond 1 holds there.
    assert.deepEqual(recede(rgb,2,ground),recede(rgb,1,ground))
  }
  // Only those inks: a near-grey one turns toward the blue-leaning ground.
  assert.equal(top(colour('#969896')),1)
  assert.equal(top(recede(colour('#969896'),1,ground)),2)
  // most sets the share.
  const g=recede([0,0,0],1,[255,255,255],.5)
  assert.ok(g.every(v=>v>120&&v<200))
})
