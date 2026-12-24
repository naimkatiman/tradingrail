// A chart is drawn for the width it has on the screen, and a browser does not
// draw again for paper. Before printing, each picture keeps its own size and
// is scaled to the sheet, so nothing is cut off. Afterwards it is let go.
const pictures='.sp-world,.risk-plot,.fx-chart,.ck-chart,.ck-rows,.rp-board,.split-plot,.even-curve,.space,.plot'
// The narrowest common sheet, A4 at 12 mm margins, less the page padding.
const SHEET=690

export function paperSize(){
  let held=[]
  addEventListener('beforeprint',()=>{
    const all=Array.from(document.querySelectorAll('#content :is('+pictures+')')).filter(node=>!node.parentElement.closest(pictures)&&node.clientWidth)
    held=all.map(node=>[node,node.getAttribute('style'),node.getBoundingClientRect()])
    for(const [node,,size] of held)Object.assign(node.style,{width:size.width+'px',height:size.height+'px',minHeight:'0',flex:'none',zoom:String(Math.min(1,SHEET/size.width))})
  })
  addEventListener('afterprint',()=>{
    for(const [node,style] of held)style===null?node.removeAttribute('style'):node.setAttribute('style',style)
    held=[]
  })
}
