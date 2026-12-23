import { cardInfo,cardLabel } from './card-data.js'

const ink='#0f1a2e',soft='#3c4860',hair='#dfe3ea',navy='#0d192e',blue='#2157e6',loss='#b0322b',gain='#16704e',cost='#a8701a'

// All coordinates refer to the exported 1440 by 960 PNG. CSS scales a
// single canvas, so the review and the file contain identical pixels.
export function drawCard(canvas,info) {
  const c=canvas.getContext('2d')
  function block(x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h)}
  function text(s,x,y,size,color=ink,weight=400,width=750,align='left',face='Barlow'){
    c.fillStyle=color
    c.textAlign=align
    c.textBaseline='middle'
    c.font=weight+' '+size+'px "'+face+'", "Segoe UI", system-ui, sans-serif'
    c.fillText(String(s),x,y,width)
  }
  block(0,0,1440,960,'#fff')
  block(0,0,1440,150,navy)
  // Mirror mark.svg without a separate image load during offline export.
  c.save()
  c.translate(68,37)
  c.scale(1.9,1.9)
  c.fillStyle='#eef5ff'
  c.fill(new Path2D('M1 18 16 3 24 11 34 1H39V6L24 21 16 13 1 28Z'))
  c.fillStyle='#718eff'
  c.fill(new Path2D('M1 34 16 19 24 27 39 12V22L24 37 16 29 6 39H1Z'))
  c.restore()
  text('TradingRail',166,77,54,'#fff',600,300)
  block(478,48,2,56,'#4a5a78')
  text(info.tool,506,77,44,'#b9c5da',400,440)
  // What the figures are made from: synthetic, demo or the reader's own files.
  const kind=info.broker?'StocksTrader demo':info.sample?'Synthetic data':'Local data'
  block(1024,40,348,72,info.sample?'#f8ecd2':'#e7eefc')
  text(kind,1198,77,38,info.sample?'#6a430a':'#163f9f',600,320,'center')
  const signed=/^[+-]/.test(info.value)
  text(info.title,68,224,46,soft,400,1300)
  text(info.value,62,364,196,info.negative?loss:signed?gain:ink,600,1310,'left','Barlow Figures')
  // One bar on a true zero: the counted part of the total.
  const fraction=info.total?info.part/info.total:0
  text(info.gauge,68,530,40,soft,400,800)
  text(info.total?info.part+' / '+info.total:'–',1372,530,46,ink,600,440,'right')
  block(68,568,1304,26,hair)
  if(fraction)block(68,568,Math.max(4,1304*fraction),26,info.tool==='CopyRisk'?cost:blue)
  block(68,664,1304,2,ink)
  info.details.forEach(([k,v],i)=>{
    const x=68+446*i
    if(i)block(x-32,694,2,120,hair)
    text(k,x,714,38,soft,400,390)
    text(v,x,782,62,info.finding&&!i?loss:ink,600,390,'left','Barlow Figures')
  })
  block(68,846,1304,2,hair)
  text(info.foot,68,900,36,soft,400,790)
  text('tradingrail.com · Research only',1372,900,36,ink,600,490,'right')
  canvas.setAttribute('aria-label',cardLabel(info))
}

export function shareSummary(info) {
  const details=info.details.map(([label,v])=>label+': '+v).join(' · ')
  const origin=info.broker?'StocksTrader demo':info.sample?'Synthetic data':'Local data'
  return `TradingRail · ${info.tool} (${origin})\n${info.title}: ${info.value} (${details})\nResearch only · Verify locally at https://tradingrail.com/`
}

export function connectCard(panel,ctx,result) {
  const canvas=panel.querySelector('#evidence-image')
  const controls=panel.querySelectorAll('button[data-card-mode]')
  function display(counts){
    const info=cardInfo(ctx.view,ctx.data.demo,result,counts,!!ctx.data.broker,ctx.offset??0)
    drawCard(canvas,info)
    controls.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.cardMode===(counts?'counts':'full'))))
    panel.querySelector('.card-coverage').textContent=info.foot
    panel.querySelector('#png-info').textContent=(counts?'Counts only. ':'Results as shown. ')+'No symbols or orders.'
    windowBox.scrollTo(0,0)
  }
  const windowBox=panel.querySelector('#card-window')
  const size=panel.querySelector('#inspect-image')
  function zoom(x=.25,y=.25) {
    const large=windowBox.classList.toggle('large')
    size.textContent=large?'Fit image':'Enlarge'
    size.setAttribute('aria-pressed',String(large))
    windowBox.tabIndex=large?0:-1
    windowBox.scrollTo(large?canvas.clientWidth*x-windowBox.clientWidth/2:0,
      large?canvas.clientHeight*y-windowBox.clientHeight/2:0)
    if(large)windowBox.focus({preventScroll:true})
    else size.focus({preventScroll:true})
  }
  size.onclick=()=>zoom()
  canvas.onclick=e=>zoom(e.offsetX/canvas.clientWidth,e.offsetY/canvas.clientHeight)
  controls.forEach(b=>b.onclick=()=>display(b.dataset.cardMode==='counts'))
  display(!ctx.data.demo)
}
