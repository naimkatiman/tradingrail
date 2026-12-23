import test from 'node:test'
import assert from 'node:assert/strict'
import { explorer } from '../app/explore.js'

// A small fake page: enough of the DOM for explore mode to open and close.
// innerHTML is not parsed: an element given markup grows three plain
// children the first time they are read, which is what explore's markup
// destructures. computed holds what getComputedStyle reports for a node.
class Node extends EventTarget{
  constructor(doc,tag='div'){
    super()
    const inline={},attrs={}
    Object.assign(this,{ownerDocument:doc,tagName:tag.toUpperCase(),parentElement:null,kids:[],parsed:false,dataset:{},hidden:false,inert:false,tabIndex:-1,computed:{}})
    this.classList={set:new Set(),add(...n){for(const x of n)this.set.add(x)},remove(...n){for(const x of n)this.set.delete(x)},contains(n){return this.set.has(n)},toggle(n,on=!this.set.has(n)){if(on)this.set.add(n);else this.set.delete(n);return on}}
    this.style={setProperty(n,v){if(v==='')delete inline[n];else inline[n]=String(v)},getPropertyValue(n){return inline[n]??''},removeProperty(n){delete inline[n]}}
    this.attrs=attrs
  }
  setAttribute(n,v){this.attrs[n]=String(v)}
  removeAttribute(n){delete this.attrs[n]}
  getAttribute(n){return n in this.attrs?this.attrs[n]:null}
  hasAttribute(n){return n in this.attrs}
  matches(){return false}
  closest(){return null}
  querySelectorAll(){return []}
  getClientRects(){return []}
  getBoundingClientRect(){return {left:0,top:0,right:0,bottom:0,width:0,height:0}}
  setPointerCapture(){}
  focus(){this.ownerDocument.activeElement=this}
  set innerHTML(_){this.kids=[];this.parsed=true}
  get children(){
    if(this.parsed&&!this.kids.length)for(let i=0;i<3;i++){const n=new Node(this.ownerDocument);n.parsed=true;this.append(n)}
    return this.kids
  }
  get firstElementChild(){return this.children[0]??null}
  get lastChild(){return this.children.at(-1)??null}
  get isConnected(){let n=this;while(n.parentElement)n=n.parentElement;return n===this.ownerDocument.documentElement}
  insert(node,at){node.remove();node.parentElement=this;this.kids.splice(at,0,node)}
  append(...nodes){for(const n of nodes)this.insert(n,this.kids.length)}
  prepend(...nodes){nodes.reverse().forEach(n=>this.insert(n,0))}
  insertBefore(node,ref){this.insert(node,Math.max(0,this.kids.indexOf(ref)))}
  after(node){const p=this.parentElement;p.insert(node,p.kids.indexOf(this)+1)}
  remove(){const p=this.parentElement;if(!p)return;p.kids.splice(p.kids.indexOf(this),1);this.parentElement=null}
}

const INITIAL={position:'static','z-index':'auto',isolation:'auto',transform:'none',translate:'none',rotate:'none',scale:'none',perspective:'none',filter:'none','backdrop-filter':'none',contain:'none','will-change':'auto'}

function page(){
  const doc=new EventTarget()
  doc.createElement=tag=>new Node(doc,tag)
  doc.defaultView={scrollY:0,scrollTo(){},requestAnimationFrame(){},
    matchMedia:()=>({matches:false,addEventListener(){},removeEventListener(){}}),
    // Read by name or as a property (zIndex), with the browser's initial values.
    getComputedStyle:node=>{
      const value=n=>node.computed[n]??INITIAL[n]??''
      return new Proxy({},{get:(_,key)=>key==='getPropertyValue'?value:value(String(key).replace(/[A-Z]/g,c=>'-'+c.toLowerCase()))})
    }}
  doc.documentElement=new Node(doc,'html')
  doc.body=new Node(doc,'body')
  doc.documentElement.append(doc.body)
  doc.activeElement=doc.body
  const el=(parent,computed={})=>{const n=new Node(doc);Object.assign(n.computed,computed);parent.append(n);return n}
  return {doc,el}
}

const camera={get:()=>({azimuth:0,elevation:0,zoom:1}),set(){},home(){},busy(){},open(){},limits:{azimuth:1,low:-.3,high:.9,near:.55,far:1.7}}
const paused={pause(){}}

// A shell that holds the stage inside ancestors of every kind that would trap
// a fixed frame: a positioned one with a z-index, an isolated one, and ones
// with a transform, a filter, containment and a will-change.
function shell(){
  const {doc,el}=page()
  const main=el(doc.body,{position:'relative','z-index':'2'})
  const panel=el(main,{position:'static',isolation:'isolate',transform:'matrix(1, 0, 0, 1, 0, 4)'})
  const card=el(panel,{position:'relative','z-index':'3',filter:'blur(1px)','will-change':'transform',contain:'paint'})
  const frame=el(card,{position:'relative',isolation:'isolate'})
  const host=el(frame)
  card.style.setProperty('z-index','3')
  return {doc,main,panel,card,frame,host}
}
const inline=(node,names)=>Object.fromEntries(names.map(n=>[n,node.style.getPropertyValue(n)]))
const NAMES=['z-index','isolation','transform','filter','will-change','contain']

test('opening explore leaves the page around the frame alone unless the view asks for lift',()=>{
  const {main,panel,card,frame,host}=shell()
  const before=[main,panel,card].map(n=>inline(n,NAMES))
  const x=explorer({host,frame,camera,paused,scrub:{position:()=>.5}})
  x.button.onclick()
  assert.equal(x.open,true)
  assert.ok(frame.classList.contains('stage-exploring'))
  assert.deepEqual([main,panel,card].map(n=>inline(n,NAMES)),before)
  x.destroy()
  assert.deepEqual([main,panel,card].map(n=>inline(n,NAMES)),before)
})

test('with lift, every ancestor that would trap the fixed frame gives it up while open, and gets its own values back',()=>{
  const {main,panel,card,frame,host}=shell()
  const before=[main,panel,card].map(n=>inline(n,NAMES))
  const x=explorer({host,frame,camera,paused,scrub:{position:()=>.5},lift:true})
  x.button.onclick()
  // A positioned ancestor with a z-index rises to the frame's level.
  assert.equal(main.style.getPropertyValue('z-index'),'1000')
  // A static isolated one drops its isolation; a transform no longer holds the frame.
  assert.equal(panel.style.getPropertyValue('isolation'),'auto')
  assert.equal(panel.style.getPropertyValue('transform'),'none')
  // A filter, containment and a will-change each make a containing block for fixed.
  assert.equal(card.style.getPropertyValue('filter'),'none')
  assert.equal(card.style.getPropertyValue('contain'),'none')
  assert.equal(card.style.getPropertyValue('will-change'),'auto')
  // Close puts back exactly what was inline before, including the card's own z-index.
  frame.children[0].onclick()
  assert.equal(x.open,false)
  assert.deepEqual([main,panel,card].map(n=>inline(n,NAMES)),before)
  assert.equal(card.style.getPropertyValue('z-index'),'3')
  x.destroy()
})
