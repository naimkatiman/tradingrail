import { archiveExercise, costExercise, changeExercise } from '../lib/exercises.js'
import { checkFiles } from './record-view.js'
import { icon, escape, multiple } from './ui.js'

export const recordTour=`<div class="record-switch">
  <button type="button" data-record-demo aria-pressed="true">Try an example</button>
  <button type="button" data-record-files aria-pressed="false">${icon('import',15)} Check my files</button>
</div>
<section class="record-tour">
  <div class="tour-title">
    <h3>Can you spot an edit?</h3><span>Synthetic data</span>
  </div>
  <div class="tour-source">
    <button type="button" data-source="archive" aria-pressed="true">Clasig archive</button>
    <button type="button" data-source="costs" aria-pressed="false">TradeClaw costs</button>
  </div>
  <div class="chain-panel">
    <div class="chain-items"></div>
    <div class="chain-hint"></div>
  </div>
  <div class="proof-verdict">
    <div class="tour-result" aria-live="polite"></div>
    <p class="tour-scope"></p>
  </div>
  <button class="btn full" id="change-record" type="button">Change value</button>
</section>`

function equation(files,index){
  const p=files[0].provenance[index]
  return multiple(p.grossR)+' gross − '+multiple(p.modeledCostR,false)+' costs = '+multiple(p.modeledNetR)
}

export function connectTour(panel) {
  const area=panel.querySelector('.record-tour')
  const form=panel.querySelector('#records-form')
  const demo=panel.querySelector('[data-record-demo]'),user=panel.querySelector('[data-record-files]')
  const buttons=area.querySelectorAll('button[data-source]')
  const results=area.querySelector('.tour-result'),menu=area.querySelector('.chain-items')
  const change=area.querySelector('#change-record')
  let selected=0,edited=null,archive=true,request=0
  const ready=code=>code===request&&area.isConnected&&!area.hidden&&panel.open
  function select(i){
    selected=i
    run(true)
  }
  async function run(focus=false) {
    const code=++request
    results.textContent='Checking local example…'
    area.classList.remove('failed')
    menu.classList.toggle('separate',!archive)
    area.querySelector(".chain-hint").textContent=archive?"Three linked events. Select one to edit it.":"Three separate ideas. Select one to edit it."
    const labels=archive?['Publication','Trigger','Exit']:['First idea','Second idea','Third idea']
    buttons.forEach(b=>b.setAttribute('aria-pressed',String(archive===(b.dataset.source==='archive'))))
    area.querySelector('.tour-scope').textContent=archive?
      'Only the supplied history is checked. Publication time and trade fills remain unverified.':
      'This checks the supplied arithmetic. It cannot detect omitted ideas or confirm trade fills.'
    let mismatch=''
    try{
      const input=archive?await archiveExercise():costExercise()
      if(!ready(code))return
      const files=edited==null?input:changeExercise(input,edited)
      function amountOf(source,i){
        return archive?source[1].records[0].events[i].data.price:multiple(source[0].provenance[i].modeledNetR)
      }
      if(edited!=null)mismatch='Original '+amountOf(input,edited)+' · Edited '+amountOf(files,edited)
      const proposed=changeExercise(input,selected)
      change.innerHTML=edited==null?
        'Try editing '+labels[selected].toLowerCase()+(archive?' price':' net')+' · '+amountOf(input,selected)+' → '+amountOf(proposed,selected):
        icon('reset',17)+'Restore original'
      menu.innerHTML=labels.map((label,i)=>`<button type="button" data-link="${i}" aria-pressed="${i===selected}"
        class="${edited===i?'altered':''}"><span>${label}</span><b>${amountOf(files,i)}</b>${edited===i?'<small>Edited</small>':''}</button>`).join('')
      if(focus)menu.children[selected].focus({preventScroll:true})
      const r=await checkFiles(files,'','')
      if(!ready(code))return
      const heading='events' in r?'3 events match the sample archive':'Net result matches'
      const note='events' in r?'Archive fingerprint · '+r.root.slice(0,12)+'…':equation(files,selected)
      results.innerHTML=icon('check',22)+`<div><strong>${heading}</strong><small>${note}</small></div>`
    }catch(err){
      if(!ready(code))return
      area.classList.add('failed')
      const title=mismatch?labels[edited]+' failed the check':'Example unavailable'
      results.innerHTML=icon('close',22)+`<div><strong>${title}</strong><small>${escape(mismatch||err.message)}</small></div>`
    }
  }
  menu.onclick=e=>{
    const key=e.target.closest('[data-link]')?.dataset.link
    if(key!=null)select(+key)
  }
  buttons.forEach(b=>b.onclick=()=>{
    archive=b.dataset.source==='archive'
    selected=0;edited=null
    run()
  })
  change.onclick=()=>{edited=edited==null?selected:null;run()}
  function switchMode(own){
    if(own===area.hidden)return
    request++
    area.hidden=own
    form.hidden=!own
    user.setAttribute('aria-pressed',String(own))
    demo.setAttribute('aria-pressed',String(!own))
    if(!own)run()
  }
  demo.onclick=()=>switchMode(false)
  user.onclick=()=>switchMode(true)
  panel.addEventListener('close',()=>{if(!panel.open)request++},{once:true})
  run()
}
