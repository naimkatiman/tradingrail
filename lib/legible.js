// Pure choices behind quiet labels and rows in depth: whether text can be
// read against what the picture holds behind it, and how a far row gives way
// toward the ground without its hue saying something else.

// [r,g,b] 0..255 from #rgb, #rrggbb, rgb() or rgba(), or null.
export function colour(text){
  const s=String(text).trim()
  let m=/^#([0-9a-f]{3})$/i.exec(s)
  if(m)return [...m[1]].map(c=>parseInt(c+c,16))
  m=/^#([0-9a-f]{6})$/i.exec(s)
  if(m)return [0,2,4].map(i=>parseInt(m[1].slice(i,i+2),16))
  m=/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(s)
  if(m)return [m[1],m[2],m[3]].map(v=>Math.round(Number(v)))
  return null
}

// WCAG relative luminance of an sRGB colour.
export function luminance([r,g,b]){
  const lin=v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}
  return .2126*lin(r)+.7152*lin(g)+.0722*lin(b)
}

// WCAG contrast ratio of two colours, 1 to 21.
export function contrast(a,b){
  const x=luminance(a),y=luminance(b)
  return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)
}

// Whether text of colour text needs a tight backing over the RGBA pixels
// sampled behind it: true when more than share of them give less than least
// contrast. A few dark pixels (a hairline, an edge) are tolerated; nothing
// sampled is backed, the safe side.
export function backing(text,pixels,least=4.5,share=.05){
  const n=Math.floor(pixels.length/4)
  if(!n)return true
  const t=luminance(text)
  let low=0
  for(let i=0;i<n;i++){
    const l=luminance([pixels[i*4],pixels[i*4+1],pixels[i*4+2]])
    if((Math.max(t,l)+.05)/(Math.min(t,l)+.05)<least)low++
  }
  return low/n>share
}

// A row t of the way back (0 front, 1 farthest; beyond 1 holds) moved at
// most most of the way toward the ground colour, the same share of the gap on
// every channel. That does not hold the hue in general: against the kit's
// ground (#cbd3e0, which leans blue) the gain, loss and accent inks keep their
// strongest channel (test/stage-depth.test.js), but a near-grey ink turns
// blue. Check any other ink or ground before using it.
export function recede(rgb,t,toward,most=.4){
  const s=Math.max(0,Math.min(1,t))*most
  return rgb.map((v,i)=>v+(toward[i]-v)*s)
}
