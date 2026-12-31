import { stat, readFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { checkArchive, checkCosts } from './lib/records.js'
import { auditTiming } from './lib/timing.js'

const usage = `Verify public research records locally

  node records.js clasig root.json archive-page1.json archive-page2.json
  node records.js tradeclaw costs.json --pair XAUUSD --month 2026-11

With --live the command reads only fixed public HTTPS sources, never local files.

  node records.js clasig --live
  node records.js clasig --live --timing  (also reads public OKX history)
  node records.js tradeclaw --live --pair XAUUSD --month 2026-11`

const limit=24*1024*1024
async function download(url) {
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(30000)})
  if (!response.ok || !response.body) throw Error('Public data unavailable (HTTP '+response.status+').')
  if (Number(response.headers.get('content-length')) > limit) throw Error('Response exceeds 24 MiB.')
  const chunks=[]
  let size=0
  for await (const chunk of response.body) {
    size+=chunk.length
    if(size>limit) throw Error('Response exceeds 24 MiB.')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString())
}

async function file(path) {
  const info=await stat(path)
  if (!info.isFile()||info.size>limit) throw Error('Each file must be 24 MiB or smaller.')
  return JSON.parse((await readFile(path,'utf8')).replace(/^\uFEFF/,''))
}

async function archive(timing) {
  const base='https://clasig.io/agent/v1/'
  const root=await download(base+'root.json')
  if(!Number.isInteger(root.scenarioCount)||root.scenarioCount<0||root.scenarioCount>25000) throw Error('Unsupported archive size.')
  const pages=[]
  let cursor=''
  do {
    const page=await download(base+'archive.json?limit=50'+(cursor?'&cursor='+encodeURIComponent(cursor):''))
    if(page.root!==root.root||page.asOf!==root.asOf) throw Error('Archive changed during verification. Retry.')
    if(pages.length>=Math.max(1,Math.ceil(root.scenarioCount/50))) throw Error('Unexpected pagination.')
    pages.push(page)
    cursor=page.nextCursor
  } while(cursor)
  const end=await download(base+'root.json')
  if(root.root!==end.root||root.asOf!==end.asOf) throw Error('Archive changed during verification. Retry.')
  const proof=await checkArchive(root,pages)
  if (!timing) return proof
  const touches=await auditTiming(pages.flatMap(page=>page.records),download)
  return { ...proof, timing:touches }
}

async function main() {
  const { values, positionals:[source,...paths] }=parseArgs({
    allowPositionals:true,
    options:{ live:{type:'boolean'}, timing:{type:'boolean'}, help:{type:'boolean'}, pair:{type:'string'}, month:{type:'string'} }
  })
  if(values.help) return console.log(usage)
  if(values.live && paths.length) throw Error('Use local files or --live separately.')
  if(values.timing && (!values.live || source!=='clasig')) throw Error('Timing checks require clasig --live.')
  if(source==='clasig') {
    if(values.pair||values.month) throw Error('Clasig requires the entire archive.')
    if(values.live) return archive(values.timing)
    if(paths.length<2||paths.length>501) throw Error('Provide root.json followed by all archive pages.')
    const [root,...pages]=paths
    const data=[]
    for(const path of pages) data.push(await file(path))
    return checkArchive(await file(root),data)
  }
  if(source==='tradeclaw') {
    if(!values.live&&paths.length!==1) throw Error('Supply one cost-field JSON export with provenance.')
    const data=values.live?await download('https://tradeclaw.win/api/research/cost-field?include=provenance'):await file(paths[0])
    return checkCosts(data,{pair:values.pair,month:values.month})
  }
  throw Error(usage)
}

main().then(result=>{
  if(result) console.log(JSON.stringify(result,null,2))
}).catch(error=>{
  console.error(error instanceof SyntaxError?'Invalid JSON. Use an unmodified UTF-8 export.':error.message)
  process.exitCode=1
})
