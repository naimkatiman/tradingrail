import { heldReading } from './signals-shape.js'
import { states } from './proof-view.js'

// How long a phone's headline keeps the held reading after the finger lifts:
// time enough to press the flag and open that exit.
const PAUSE=2000

// A phone's held reading. While a finger holds the run the headline and the
// exit-group buttons read the run up to the held exit: the result after
// costs, how many trades that covers, the three cost terms, and what each way
// of closing added so far. The comparison beside the headline is whole
// history, so it steps aside (signals-stage.css .sp-following). A moment
// after release everything returns to the whole history, and the hairline
// and its flag are veiled again (env.released), so no two numbers on screen
// speak for different scopes. A wide screen's reading stands on the hairline
// and the headline never follows.
// env: board() the .sp-stage, model() the stand's model, what(i) the held
// exit in words, format a number to its signed text, phone() whether the
// headline follows, later(fn,ms)/cancel(id) a timer, released() after the pause.
export function holding(env){
  let on=false,saved=null,timer=null
  const result=()=>env.board().querySelector('.sp-result')
  const chips=()=>Array.from(env.board().querySelectorAll('.sp-kind[data-kind]'))
  function read(i){
    const node=result(),model=env.model()
    if(!node||!model.n)return
    if(!saved||saved.node!==node)saved={node,html:node.innerHTML,tone:node.className,scope:node.querySelector('.sp-scope')?.textContent||'',
      chips:chips().map(chip=>({chip,text:chip.querySelector('b')?.textContent,tone:chip.querySelector('b')?.dataset.tone,label:chip.getAttribute('aria-label')}))}
    const held=heldReading(model,i,env.format,saved.scope)
    followInto(node,held,env.what(i))
    chipsInto(chips(),held.kinds,held.i,env.format)
  }
  function stop(){
    env.cancel(timer);timer=null
    if(!on)return
    on=false
    env.board().classList.remove('sp-following')
    if(saved&&saved.node.isConnected!==false){
      saved.node.innerHTML=saved.html;saved.node.className=saved.tone
      for(const {chip,text,tone,label} of saved.chips){
        const b=chip.querySelector('b')
        if(b&&text!=null){b.textContent=text;b.dataset.tone=tone}
        if(label!=null)chip.setAttribute('aria-label',label)
      }
    }
    saved=null
  }
  return {
    get following(){return on},
    // A press starts a reading, a lift ends it after the pause; a press in the pause keeps it.
    quiet(down,i){
      env.cancel(timer);timer=null
      if(down){
        if(!env.phone())return
        if(!on){on=true;env.board().classList.add('sp-following')}
        read(i)
      // A pause that ends behind a dialog (the flag opened its exit) leaves the flag standing for focus to return to.
      }else if(on)timer=env.later(()=>{timer=null;stop();if(!env.board().ownerDocument?.querySelector('dialog[open]'))env.released()},PAUSE)
    },
    // The selection moved under the finger.
    move(i){if(on)read(i)},
    // A render replaced the headline and the buttons: the held reading starts again from the whole history.
    forget(){env.cancel(timer);timer=null;on=false;saved=null;env.board()?.classList.remove('sp-following')}
  }
}

// Writes a held reading (signals-shape.js heldReading) into the headline.
export function followInto(result,held,what){
  const put=(q,text)=>{const node=result.querySelector(q);if(node&&node.textContent!==text)node.textContent=text}
  put('.sp-figure strong',held.figure)
  put('.sp-scope',held.scope)
  put('.sp-verdict',what)
  put('.sp-gross b',held.gross)
  put('.sp-spread b',held.spread)
  put('.sp-fee b',held.charges)
  put('.sp-streak b',held.streak)
  result.classList.toggle('gain',held.net>0)
  result.classList.toggle('loss',held.net<0)
}

// Each exit-group button reads its group over the first i exits.
function chipsInto(nodes,kinds,i,format){
  for(const chip of nodes){
    const g=kinds.find(item=>item.key===chip.dataset.kind),b=chip.querySelector('b')
    if(!g||!b)continue
    const text=format(g.net)
    if(b.textContent!==text){b.textContent=text;b.dataset.tone=g.net>0?'gain':g.net<0?'loss':'flat'}
    const name=(states[g.key]||'Other').toLowerCase()
    chip.setAttribute('aria-label',g.n+' '+name+(g.n===1?' exit':' exits')+' to exit '+i+', '+text+' after costs. Show them')
  }
}
