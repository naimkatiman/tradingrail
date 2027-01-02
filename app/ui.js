import { highest, lowest } from '../lib/extent.js'
const paths = {
  market:'M3 12h18M7 12V6.5M11.5 12V4M16 12v6M20 12v3.5',
  code:'M7 6l-6 6 6 6M17 6l6 6-6 6M14 3l-4 18',
  signals:'M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11ZM8 12l3 3 5-6',
  lab:'M9 3h6m-5 0v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3M7 15q3-2 5 0t5 0',
  journal:'M5 3c0 7 14 11 14 18M19 3c0 7-14 11-14 18M6 5h12M6 19h12M9 9h6M9 15h6',
  risk:'M4 4h16v16H4zM8 15v-3m4 3V8m4 7v-5',
  replay:'M3 10a9 9 0 1 1 2 8M3 4v6h6m1-2 6 4-6 4Z',
  book:'M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1v14',
  lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 5v2',
  import:'M12 16V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  export:'M12 3v13m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  down:'M6 9l6 6 6-6',right:'m9 6 6 6-6 6',left:'m15 6-6 6 6 6',menu:'M3 5h18M3 12h18M3 19h18',
  close:'m6 6 12 12M6 18 18 6', expand:'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', plus:'M5 12h14M12 5v14',minus:'M5 12h14',
  cube:'M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3Zm0 9 8-4.5M12 12 4 7.5M12 12v9',
  calendar:'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16m-12 4h2m4 0h2m-8 3h2',
  gold:'M3 17l3-9h8l4 9H3Zm11-9h3l4 9h-3M5 12h10',
  btc:'m9 4 8 2a3 3 0 1 1-2 6l-7-2m7 2a3 3 0 0 1-1 7l-9-2m6-13L7 17m6-14-1 2m4-1-.5 2M10 18l-.5 2m4-1-.5 2',
  settings:'M4 6h10m4 0h2M4 12h3m4 0h9M4 18h8m4 0h4M14 4v4m-6 2v4m6 2v4',
  reset:'M4 10a8 8 0 1 1 1 7M4 4v6h6',check:'m5 12 4 4L19 6',
  chart:'M4 4v16h17M7 15l5-5 3 3 6-7',
  history:'M4 5v5h5M4 10a8 8 0 1 1 1 7m7-9v5l3 2',
  info:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 11v5m0-9v.5',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM15 15l6 6',
  table:'M3 4h18v16H3zM3 9h18m-18 5h18M10 9v11',
  file:'M5 3h9l5 5v13H5V3Zm9 0v6h5m-10 4h6m-6 4h4',
  play:'M6 4v16l13-8Z',pause:'M8 5v14m8-14v14',step:'M4 5v14l11-7Zm15 0v14',
  arrow:'M5 12h14m-5-5 5 5-5 5',trash:'M4 6h16m-12 0V3h8v3m2 0-1 15H7L6 6m4 4v7m4-7v7',
  print:'M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zm10-2h2',
  trend:'m3 17 6-6 4 4 8-9m-6 0h6v6',drop:'m3 7 6 6 4-4 8 9m-6 0h6v-6',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l3 2',
  stack:'m3 7 9-4 9 4-9 4-9-4Zm0 5 9 4 9-4M3 17l9 4 9-4',
  target:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-5 0a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  bars:'M5 19V9m7 10V4m7 15v-6',
  more:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z'
}
export function icon(key,size=18) {
  return '<svg class="icon" aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[key]+'"/></svg>'
}
export const names = { market:'FX exposure', signals:'SignalProof', lab:'Strategy Lab', journal:'TraderDNA', risk:'CopyRisk', replay:'MarketReplay' }
export function escape(value) {
  return String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
}

const num = new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})
// A value that prints as zero carries no sign: -0.004 is 0.00, never -0.00.
export const amount = n => !Number.isFinite(n) ? '–' : num.format(n).replace(/^-(?=[0.]+$)/,'')
export const multiple = (n, sign=true) => { if (!Number.isFinite(n)) return '–'; const text = amount(n); return (sign && n>0 && /[1-9]/.test(text) ? '+' : '') + text + 'R' }
export const percent = n => !Number.isFinite(n) ? '–' : (n*100).toFixed(1) + '%'
export const tone = n => n > 0 ? 'up' : n < 0 ? 'down' : ''
const dateFormat = new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',timeZone:'UTC'})
const dateLong = new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'})
export const day = t => dateFormat.format(t)
export const date = t => dateLong.format(t)
export const time = t => new Date(t).toISOString().slice(11,16)
export const stamp = t => t == null ? '–' : day(t)+' · '+time(t)
export const exact = t => t == null ? '–' : new Date(t).toISOString().replace('T',' ').replace('Z',' UTC')
export const price = n => !Number.isFinite(n) ? '–' : Number(n.toPrecision(9)).toLocaleString('en-US',{maximumSignificantDigits:9})

export function option(value,label,current) {
  return '<option value="'+escape(value)+'"'+(value === current?' selected':'')+'>'+escape(label)+'</option>'
}
export function button(action,label,ico='',style='btn') {
  return '<button type="button" class="'+style+'" data-action="'+action+'">'+(ico ? icon(ico) : '')+label+'</button>'
}
export function small(action,label,ico) {
  return '<button type="button" class="small" data-action="'+action+'" title="'+label+'" aria-label="'+label+'">'+icon(ico)+'</button>'
}
export function card(title,body,action='',extra='') {
  return '<section class="panel '+extra+'"><div class="card-head"><h2>'+title+'</h2>'+action+'</div>'+body+'</section>'
}
export function metric(label,value,detail,style='',values=[]) {
  const line = values.length>2 ? spark(values) : ''
  return '<div class="metric"><span>'+label+'</span><div class="metric-number '+style+'"><strong>'+value+'</strong>'+line+'</div><small>'+detail+'</small></div>'
}
function spark(values) {
  const hi=highest(values), lo=lowest(values)
  const path=values.map((v,i)=> (i?'L':'M')+(i/(values.length-1)*62+1).toFixed(1)+','+(23-20*(v-lo)/(hi-lo||1)).toFixed(1)).join('')
  return '<svg class="spark" viewBox="0 0 64 26" aria-hidden="true"><path d="'+path+'" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
}
export function statsTable(headers,body) {
  return '<div class="table-scroll" tabindex="0" role="region" aria-label="Scrollable results"><table><thead><tr>'+headers.map(x=>'<th scope="col">'+x+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div>'
}
export const tr = cells => '<tr>'+cells.map(c=>'<td>'+c+'</td>').join('')+'</tr>'
export const note = text => '<div class="note">'+icon('info',16)+'<span>'+text+'</span></div>'
export const badge = (text,cls='') => '<span class="tag '+cls+'">'+text+'</span>'

// One exact number control: type it, step it or slide it. The range input is
// the source; the number field and the step buttons drive it (main.js).
export function control({id,label,min,max,step,value,unit='',hint='',name=label,attrs='',cls='',style=''}) {
  const pct=(value-min)/(max-min)*100
  const nudge=(dir,ico,word)=>`<button type="button" id="${dir>0?'inc':'dec'}-${id}" data-action="nudge" data-for="${id}" data-dir="${dir}"
    aria-label="${word} ${name.toLowerCase()} by ${step}${unit}">${icon(ico,14)}</button>`
  return `<div class="slider${cls?' '+cls:''}">
    <label for="num-${id}">${label}${hint?'<small class="rate-hint">'+hint+'</small>':''}</label>
    <span class="stepper">${nudge(-1,'minus','Decrease')}<span class="figure"><input type="number" id="num-${id}" data-range="${id}"
      inputmode="decimal" min="${min}" max="${max}" step="${step}" value="${value}">${unit?'<i>'+unit.trim()+'</i>':''}</span>${nudge(1,'plus','Increase')}</span>
    <input type="range" id="${id}" aria-label="${name}${unit?', '+unit.trim():''}" ${attrs} style="--pct:${pct}%${style}" min="${min}" max="${max}" step="${step}" value="${value}">
  </div>`
}
// Writes a range's value onto its fill and its number field.
export function mirror(range,force=false) {
  range.style.setProperty('--pct',100*(range.value-range.min)/(range.max-range.min||1)+'%')
  const field=document.getElementById('num-'+range.id)
  if(field?.dataset?.range&&(force||field!==document.activeElement))field.value=range.value
}
