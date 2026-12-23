import { cardInfo,cardLabel } from './card-data.js'

const pale='#eef5ff',blue='#718eff',ice='#a9c4ff',gold='#ffd083',muted='#bdcee7'

// All coordinates refer to the exported 1440 by 960 PNG. CSS scales a
// single canvas, so the review and the file contain identical pixels.
export function drawCard(canvas,info) {
  const c=canvas.getContext('2d')
  const background=c.createLinearGradient(0,0,1410,960)
  background.addColorStop(0,'#172c4e')
  background.addColorStop(.8,'#0d192e')
  background.addColorStop(1,'#101f3a')
  c.fillStyle=background
  c.fillRect(0,0,1440,960)
  const glow=c.createRadialGradient(1130,280,25,1130,280,465)
  glow.addColorStop(0,'#718eff38')
  glow.addColorStop(1,'#718eff00')
  c.fillStyle=glow
  c.fillRect(630,0,810,790)
  function text(s,x,y,size,color=pale,weight=520,width=750,align='left'){
    c.fillStyle=color
    c.textAlign=align
    c.textBaseline='middle'
    c.font=weight+' '+size+'px "Segoe UI", system-ui, sans-serif'
    c.fillText(String(s),x,y,width)
  }
  function line(x,y,x2,y2,color,w=2){
    c.beginPath()
    c.moveTo(x,y)
    c.lineTo(x2,y2)
    c.lineWidth=w
    c.strokeStyle=color
    c.stroke()
  }
  // Mirror mark.svg without a separate image load during offline export.
  c.save()
  c.translate(66,59)
  c.scale(2,2)
  c.fillStyle=pale
  c.fill(new Path2D('M1 18 16 3 24 11 34 1H39V6L24 21 16 13 1 28Z'))
  c.fillStyle=blue
  c.fill(new Path2D('M1 34 16 19 24 27 39 12V22L24 37 16 29 6 39H1Z'))
  c.restore()
  text('TradingRail',166,99,53,pale,720,295)
  text('/',487,100,48,blue,400)
  text(info.tool,532,101,47,muted,600,405)
  c.fillStyle=info.sample?'#493924':'#253f72'
  c.beginPath()
  c.roundRect(1000,59,374,80,40)
  c.fill()
  text(info.broker?'StocksTrader demo':info.sample?'Synthetic data':'Local data',1187,98,40,info.sample?gold:ice,650,326,'center')
  line(68,188,1372,188,'#455d84',2)
  text(info.title,69,309,54,muted,550,790)
  text(info.value,60,454,148,info.negative?'#ffa59c':ice,720,800)
  const cx=1122,cy=416
  const start=-Math.PI/2
  const full=2*Math.PI
  const fraction=info.total?info.part/info.total:0
  const caution=info.tool==='CopyRisk'
  const arc=(dy,r,angle,color,w)=>{
    if(angle<=0)return
    c.beginPath()
    c.ellipse(cx,cy+dy,r,r*.87,0,start,start+angle)
    c.lineWidth=w;c.strokeStyle=color;c.stroke()
  }
  for(let i=14;i>0;i--){
    arc(i,177,full,'#0b1528',54)
    arc(i,177,full*fraction,caution?'#955429':'#3e54a2',54)
  }
  arc(0,177,full,'#354c70',54)
  const face=c.createLinearGradient(cx-200,cy-50,cx+170,cy+100)
  face.addColorStop(0,caution?'#f8b674':'#90adff')
  face.addColorStop(.52,caution?'#ffecb5':'#d8e9ff')
  face.addColorStop(1,caution?'#eb8c41':blue)
  arc(0,177,full*fraction,face,54)
  for(let i=0;i<50;i++){
    const t=start+i*full/50,p=i%5===0
    const point=(r)=>[cx+r*Math.cos(t),cy+r*.87*Math.sin(t)]
    const [x,y]=point(217),[x2,y2]=point(p?233:224)
    line(x,y,x2,y2,p?gold:'#7994bd',p?4:2)
  }
  text(info.total?info.part+' / '+info.total:'–',cx,cy-22,52,pale,680,244,'center')
  text(info.gauge,cx,cy+38,35,muted,500,225,'center')
  c.fillStyle='#ffffff0e'
  c.beginPath()
  c.roundRect(56,645,1328,185,27)
  c.fill()
  info.details.forEach(([k,v],i)=>{
    const x=95+438*i
    if(i)line(x-35,681,x-35,792,'#455d84')
    text(k,x,699,40,muted,550,384)
    text(v,x,769,58,pale,660,382)
  })
  text(info.foot,68,893,37,muted,500,860)
  text('tradingrail.com · Research only',1370,893,36,gold,640,450,'right')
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
