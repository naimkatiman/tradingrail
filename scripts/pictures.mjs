// Redraws the README pictures and the social image from the synthetic examples.
// Run with the local server on :4173: node scripts/pictures.mjs <chrome>
import { writeFileSync } from 'node:fs'
import { launch } from './cdp.mjs'

const chrome = process.argv[2]
const at = 'http://127.0.0.1:4173/'
const ready = `document.readyState === 'complete' && Boolean(document.querySelector('#topbar [data-action="import"]'))`

const b = await launch({ chrome, width: 1440, height: 960, port: 9556 })
try {
  for (const [view, file] of [['signals', 'signalproof'], ['market', 'exposure'], ['journal', 'checkup']]) {
    await b.goto(at + '#' + view)
    await b.reload()
    await b.until(ready, 15000)
    await b.wait(1500)
    writeFileSync('docs/' + file + '.png', await b.shot())
  }
} finally { b.close() }

// The social image: the same cost picture, with the same figures, at 1200 by 630.
const s = await launch({ chrome, width: 1200, height: 630, port: 9557 })
try {
  await s.goto(at + '#signals')
  await s.until(ready, 15000)
  const drawn = await s.evaluate(`(async()=>{
    const load=name=>import('/'+name+'.js')
    const [{example},{analyze},{defaults},{breakEven,evenFigure},{costPicture},{multiple}]=await Promise.all(['lib/examples','lib/workspace','lib/proof','app/signals-even','app/signals-cost','app/ui'].map(load))
    const data=example(),s=analyze('signals',data,{costs:defaults}).summary,even=breakEven(data.market,data.signals,defaults)
    const css='body{margin:0;width:1200px;height:630px;overflow:hidden;background:#fff;display:grid;grid-template:84px 1fr/392px 1fr}'+
      '.bar{grid-column:1/-1;background:var(--navy);color:#fff;display:flex;align-items:center;gap:18px;padding:0 44px;font-size:34px;font-weight:600}.bar span{margin-left:auto;font-size:22px;font-weight:400}'+
      '.say{padding:44px 0 0 44px;font-size:24px;line-height:1.35;color:var(--ink-2)}.say strong{display:block;font:600 104px/1.1 "Barlow Figures";color:var(--gain);letter-spacing:0}.say b{color:var(--ink);font-weight:600}.say hr{border:0;border-top:1px solid var(--line-2);margin:22px 0}'+
      '#og{margin:22px 24px 16px 8px;height:auto;min-height:0}#og svg text{font-size:20px}#og .cost-value{font-size:46px}'
    const sheet=new CSSStyleSheet();sheet.replaceSync(css);document.adoptedStyleSheets=[sheet]
    document.body.className=''
    document.body.innerHTML='<div class="bar"><img src="/app/mark.svg" width="44" height="44" alt="">TradingRail<span>Execution-cost desk</span></div><div class="say">After costs<strong>'+multiple(s.net)+'</strong>Before costs <b>'+multiple(s.gross)+'</b><br>Costs <b>'+multiple(s.net-s.gross)+'</b><hr>'+evenFigure(even).replace('strong','b')+'<br>Synthetic example, '+s.n+' trades</div><div id="og" class="plot sp-picture"><svg width="100%" height="100%"></svg></div>'
    await document.fonts.ready
    costPicture(document.getElementById('og'),{move(){}}).set({even,axis:even.axis,cells:even.cells,moved:defaults.spread,max:20,net:s.net,gross:s.gross})
    document.activeElement?.blur()
    return [multiple(s.gross),multiple(s.net)].join()
  })()`)
  if (drawn !== '+57.35R,+44.75R') throw Error('The social image text in index.html no longer matches: ' + drawn)
  await s.wait(500)
  writeFileSync('online/og.png', await s.shot())
} finally { s.close() }
