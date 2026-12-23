import test from 'node:test'
import assert from 'node:assert/strict'
import { example } from '../lib/examples.js'
import { advance } from '../lib/practice.js'
import { analyze } from '../lib/workspace.js'
import { defaults } from '../lib/proof.js'
import { opening } from '../app/replay-model.js'
import { replay } from '../app/desk.js'

// A small fake page: enough of the DOM to mount the Lite desk (app/replay-desk.js
// with the flat chart) from the markup app/desk.js writes. Markup is parsed by
// a minimal tokenizer; selectors are compound simple selectors joined by
// commas. Nothing is laid out: every box is empty, so the flat chart draws
// nothing and the desk's own state is what is checked.
const VOID=new Set(['input','br','img','hr','meta','link','source','wbr','col'])
const decode=s=>s.replace(/&(amp|lt|gt|quot|#39);/g,(_,e)=>({amp:'&',lt:'<',gt:'>',quot:'"','#39':"'"})[e])
class Text{
  constructor(raw){this.raw=raw;this.parentElement=null}
  get textContent(){return decode(this.raw)}
  get html(){return this.raw}
}
class El extends EventTarget{
  constructor(doc,tag){
    super()
    this.ownerDocument=doc;this.localName=tag.toLowerCase();this.tagName=tag.toUpperCase();this.attrs=new Map();this.nodes=[];this.parentElement=null
    const el=this
    this.style={setProperty(n,v){this[n]=String(v)},removeProperty(n){delete this[n]},getPropertyValue(n){return this[n]??''}}
    this.dataset=new Proxy({},{
      get:(_,k)=>el.getAttribute('data-'+String(k).replace(/[A-Z]/g,c=>'-'+c.toLowerCase()))??undefined,
      set:(_,k,v)=>{el.setAttribute('data-'+String(k).replace(/[A-Z]/g,c=>'-'+c.toLowerCase()),v);return true},
      deleteProperty:(_,k)=>{el.removeAttribute('data-'+String(k).replace(/[A-Z]/g,c=>'-'+c.toLowerCase()));return true}
    })
    this.classList={
      list:()=>(el.getAttribute('class')||'').split(/\s+/).filter(Boolean),
      add(...n){el.setAttribute('class',[...new Set([...this.list(),...n])].join(' '))},
      remove(...n){el.setAttribute('class',this.list().filter(c=>!n.includes(c)).join(' '))},
      contains(n){return this.list().includes(n)},
      toggle(n,on=!this.contains(n)){if(on)this.add(n);else this.remove(n);return on}
    }
    if(this.localName==='template')this.content=this
  }
  get attributes(){return [...this.attrs].map(([name,value])=>({name,value}))}
  getAttribute(n){return this.attrs.has(n)?this.attrs.get(n):null}
  setAttribute(n,v){this.attrs.set(n,String(v))}
  hasAttribute(n){return this.attrs.has(n)}
  removeAttribute(n){this.attrs.delete(n)}
  toggleAttribute(n,on=!this.hasAttribute(n)){if(on){if(!this.hasAttribute(n))this.setAttribute(n,'')}else this.removeAttribute(n);return on}
  get id(){return this.getAttribute('id')||''}
  get className(){return this.getAttribute('class')||''}
  set className(v){this.setAttribute('class',v)}
  get hidden(){return this.hasAttribute('hidden')}
  set hidden(v){this.toggleAttribute('hidden',Boolean(v))}
  get disabled(){return this.hasAttribute('disabled')}
  get tabIndex(){return Number(this.getAttribute('tabindex')??-1)}
  set tabIndex(v){this.setAttribute('tabindex',v)}
  get value(){return this.getAttribute('value')??''}
  set value(v){this.setAttribute('value',v)}
  get min(){return this.getAttribute('min')??''}
  get max(){return this.getAttribute('max')??''}
  get children(){return this.nodes.filter(n=>n instanceof El)}
  get textContent(){return this.nodes.map(n=>n.textContent).join('')}
  set textContent(v){this.nodes=[];if(v!=='')this.add(new Text(String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;')))}
  get innerHTML(){return this.nodes.map(n=>n.html).join('')}
  set innerHTML(v){this.nodes=[];parse(this.ownerDocument,String(v),this)}
  get html(){
    const attrs=[...this.attrs].map(([n,v])=>' '+n+(v===''?'':'="'+v+'"')).join('')
    return '<'+this.localName+attrs+'>'+(VOID.has(this.localName)?'':this.innerHTML+'</'+this.localName+'>')
  }
  add(node){node.parentElement?.nodes.splice(node.parentElement.nodes.indexOf(node),1);node.parentElement=this;this.nodes.push(node)}
  append(...nodes){for(const n of nodes)this.add(n)}
  remove(){const p=this.parentElement;if(!p)return;p.nodes.splice(p.nodes.indexOf(this),1);this.parentElement=null}
  get isConnected(){let n=this;while(n.parentElement)n=n.parentElement;return n===this.ownerDocument.documentElement}
  contains(n){for(;n;n=n.parentElement)if(n===this)return true;return false}
  matches(s){return s.split(',').some(one=>matchOne(this,one.trim()))}
  closest(s){for(let n=this;n;n=n.parentElement)if(n.matches(s))return n;return null}
  all(){return this.children.flatMap(k=>[k,...k.all()])}
  querySelectorAll(s){return this.all().filter(n=>n.matches(s))}
  querySelector(s){return this.querySelectorAll(s)[0]||null}
  getBoundingClientRect(){return {left:0,top:0,right:0,bottom:0,width:0,height:0}}
  get offsetWidth(){return 0}
  get offsetHeight(){return 0}
  get clientWidth(){return 0}
  get clientHeight(){return 0}
  get offsetParent(){return null}
  focus(){this.ownerDocument.activeElement=this}
  setPointerCapture(){}
}
class Input extends El{}
function matchOne(node,sel){
  if(/[\s>+~]/.test(sel.replace(/\[[^\]]*\]/g,'')))throw Error('No combinators in the fake page: '+sel)
  const parts=sel.match(/:not\([^)]*\)|\[[^\]]*\]|[#.]?[\w-]+/g)||[]
  return parts.every(p=>{
    if(p.startsWith(':not('))return !matchOne(node,p.slice(5,-1))
    if(p[0]==='#')return node.id===p.slice(1)
    if(p[0]==='.')return node.classList.contains(p.slice(1))
    if(p[0]==='['){
      const m=p.slice(1,-1).match(/^([\w-]+)(?:=(?:"([^"]*)"|([^\]]*)))?$/)
      const v=node.getAttribute(m[1])
      return m[2]===undefined&&m[3]===undefined?v!==null:v===(m[2]??m[3])
    }
    return node.localName===p.toLowerCase()
  })
}
function parse(doc,html,root){
  const token=/<!--[^]*?-->|<\/([\w-]+)\s*>|<([\w-]+)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+)/y
  let at=root,m
  while(token.lastIndex<html.length){
    m=token.exec(html)
    if(!m)throw Error('Fake parser stuck at: '+html.slice(token.lastIndex,token.lastIndex+40))
    if(m[1]){for(let n=at;n!==root;n=n.parentElement)if(n.localName===m[1].toLowerCase()){at=n.parentElement;break}}
    else if(m[2]){
      const node=doc.createElement(m[2])
      for(const a of m[3].matchAll(/([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g))node.setAttribute(a[1],decode(a[2]??a[3]??a[4]??''))
      at.add(node)
      if(!m[4]&&!VOID.has(node.localName))at=node
    }else if(m[5])at.add(new Text(m[5]))
  }
}
function page(){
  const doc=new EventTarget()
  const win=new EventTarget()
  Object.assign(win,{innerWidth:1440,innerHeight:930,requestAnimationFrame:()=>0})
  doc.defaultView=win
  doc.createElement=tag=>tag.toLowerCase()==='input'?new Input(doc,tag):new El(doc,tag)
  doc.documentElement=doc.createElement('html')
  doc.body=doc.createElement('body')
  doc.documentElement.append(doc.body)
  doc.activeElement=doc.body
  Object.assign(globalThis,{document:doc,window:win,innerWidth:1440,innerHeight:930,Element:El,HTMLElement:El,HTMLInputElement:Input,
    matchMedia:()=>({matches:false,addEventListener(){},removeEventListener(){}}),
    addEventListener:win.addEventListener.bind(win),removeEventListener:win.removeEventListener.bind(win),
    ResizeObserver:class{observe(){}disconnect(){}}})
  return doc
}

const data=example()
const control={...defaults,stopBps:30,reward:1.5}
const key=(node,name)=>node.dispatchEvent(Object.assign(new Event('keydown',{cancelable:true}),{key:name}))
const rest=ms=>new Promise(done=>setTimeout(done,ms))

// The bundled example's opening desk, mounted in Lite.
async function mounted(){
  const doc=page()
  const { mountDesk }=await import('../app/replay-desk.js')
  const {practice,sample}=opening(data.market,defaults)
  const ctx={data,view:'replay',controls:{costs:defaults},practice,practiceSample:sample,speed:1,practiceStop:30,practiceReward:1.5,page:0,lite:true}
  const el=doc.createElement('main')
  doc.body.append(el)
  let r=analyze('replay',data,ctx.controls,practice)
  el.innerHTML=replay(ctx,r,false)
  const desk=mountDesk(el,ctx,r)
  const board=el.querySelector('.rp-stage'),host=el.querySelector('.rp-scene')
  // One order on the desk, as app/main.js practice() plays it.
  const order=name=>{ctx.practice=advance(ctx.practice,data.market,name,control);r=analyze('replay',data,ctx.controls,ctx.practice);desk.update(r)}
  return {ctx,el,board,host,desk,order}
}

test('a step lets go of the inspected candle, so the headline shows the open position again',async()=>{
  const {el,board,host,desk,order}=await mounted()
  assert.equal(board.hasAttribute('data-reading'),false,'nothing is inspected on the opening desk')
  // Arrow keys pick an earlier candle that stays on the desk for several steps.
  key(host,'End');key(host,'PageDown')
  await rest(500)
  assert.equal(board.hasAttribute('data-reading'),true,'the inspected candle takes the headline slot')
  assert.match(el.querySelector('.rp-reading').querySelector('strong').textContent,/R$|did not fill|Expired/,'its tried plan is read')
  assert.equal(el.querySelector('.rp-hint'),null,'the hint under the headline goes once a candle is tried')
  order('buy')
  assert.equal(board.hasAttribute('data-reading'),false,'the Buy step lets the candle go')
  assert.match(el.querySelector('[data-rp="result"]').textContent,/Buy open/)
  for(let k=0;k<3;k++){
    order('next')
    assert.equal(board.hasAttribute('data-reading'),false,'step '+k)
  }
  const head=el.querySelector('[data-rp="result"]').textContent
  assert.ok(/Buy open/.test(head)||/Target hit|Stop hit|Stop gapped/.test(head),head)
  desk.destroy()
})

test('a candle inspected after the step reads in the headline slot until Escape',async()=>{
  const {board,host,desk,order}=await mounted()
  order('buy')
  key(host,'End');key(host,'PageDown')
  await rest(500)
  assert.equal(board.hasAttribute('data-reading'),true)
  key(host,'Escape')
  assert.equal(board.hasAttribute('data-reading'),false)
  desk.destroy()
})
