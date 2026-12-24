import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { posix } from 'node:path'

// Preserve the original ES modules and browser execution order. Map only the
// named, relative imports in the app. Never include local files or statements.
const text = file => readFileSync(new URL(file,import.meta.url),'utf8').replaceAll('\r\n','\n')
const uri = (mime,body) => 'data:'+mime+';base64,'+Buffer.from(body).toString('base64')
const hash = s => "'sha256-"+createHash('sha256').update(s).digest('base64')+"'"
const mark=uri('image/svg+xml',text('app/mark.svg'))
const docs=uri('text/plain;charset=utf-8',text('docs/methodology.md'))
const imports={}
function include(file) {
  if(!/^(app|lib)\/[a-z-]+\.js$/.test(file)) throw Error('Unexpected module '+file)
  const name='hg/'+file
  if(name in imports) return name
  imports[name]=''
  const source=text(file)
    .replace(/^import (\{[^}\n]+\}) from ['"]([^'"]+)['"]/gm,(_,bindings,path)=>{
      const key=include(posix.join(posix.dirname(file),path))
      return "import "+bindings+" from '"+key+"'"
    })
    .replaceAll('href="./docs/methodology.md" target="_blank" rel="noopener"','href="'+docs+'" download="methodology.md"')
  if (/^import (?!\{[^\n]+ from 'hg\/)/m.test(source)) throw Error('Unsupported import in '+file)
  imports[name]=uri('text/javascript',source)
  return name
}

const start="import '"+include('app/main.js')+"'"
const map=JSON.stringify({imports})
const html=text('index.html')
    .replaceAll('src="./app/mark.svg"','src="'+mark+'"')
  .replace('<html lang="en">',()=>'<html lang="en">\n<!--\n'+text('LICENSE')+'-->\n')
  .replace(/<link rel="stylesheet" href="\.\/(app\/[a-z-]+\.css)">/g,(_,file)=>'<style>'+text(file).replace(/url\(\.\/([a-z-]+\.woff2)\)/g,(_,font)=>'url('+uri('font/woff2',readFileSync(new URL('app/'+font,import.meta.url)))+')')+'</style>')
  .replace('<script type="module" src="./app/main.js"></script>',()=>
    '<script type="importmap">'+map+'</script>\n  <script type="module">'+start+'</script>')
  .replace("script-src 'self';","script-src data: "+hash(map)+' '+hash(start)+';')
  .replace("img-src 'self' data:;","img-src data:;")
  .replace("font-src 'self' data:;","font-src data:;")
if (/src="\.\/|href="\.\/|script-src 'self'/.test(html) || !html.includes('type="importmap"')) throw Error('Incomplete offline document.')
mkdirSync(new URL('./dist/',import.meta.url),{recursive:true})
writeFileSync(new URL('./dist/TradingRail.html',import.meta.url),html)
console.log('Ready to open · dist/TradingRail.html · '+Object.keys(imports).length+' embedded modules')
