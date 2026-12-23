import '../offline.js'
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { guides, guidePage, guideIndex } from './guides.js'

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8').replaceAll('\r\n','\n')
const directory=new URL('../dist/public/',import.meta.url)
const write=(name,body)=>writeFileSync(new URL(name,directory),body)
const sha=text=>createHash('sha256').update(text).digest('base64')

const robots = `User-agent: *
Allow: /

Sitemap: https://tradingrail.com/sitemap.xml
`

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://tradingrail.com/</loc>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>https://tradingrail.com/quotes/</loc>
    <changefreq>hourly</changefreq>
    <priority>0.8</priority>
  </url>
${['', ...guides.map(g => g.slug + '/')].map(path => `  <url>
    <loc>https://tradingrail.com/guides/${path}</loc>
    <changefreq>monthly</changefreq>
    <priority>0.7</priority>
  </url>
`).join('')}</urlset>
`

const llms = `# TradingRail

> Open-source, local-first execution-cost verification workbench, CLI, MCP server, and Open Broker Spread Index.

## Live tools (browser, zero login, files stay on device)
- Main workspace: https://tradingrail.com/ (SignalProof, Strategy Lab, TraderDNA Checkup, CopyRisk, MarketReplay, FX exposure, MT5 Spreads)
- Opt-in indicative quotes: https://tradingrail.com/quotes/ (XAU/USD, EUR/USD, BTC/USD via BiQuote, no account required)

## Developer & AI agent primitives (MIT, zero dependencies, Node >=22.13)
- CLI & CI backtest gate: \`npx tradingrail audit --prices bars.csv --signals ideas.csv --fail-if-net-lte 0\` (exits 3 when execution costs erase edge)
- Broker spread measurement & anonymized receipt export: \`npx tradingrail spreads --ticks mt5-ticks.csv --broker "Broker" --account raw --symbol XAUUSD --offset 120 --receipt\`
- Open Broker Spread Index verification & aggregation: \`npx tradingrail index merge data/spread-index/*.json\`
- Zero-dependency stdio MCP server: \`npx tradingrail mcp\` (tools: \`audit_signals\`, \`stress_test_strategy\`, \`measure_broker_spreads\`, \`audit_trade_journal\`, \`verify_public_record\`)

## Guides
${guides.map(g => `- ${g.title}: https://tradingrail.com/guides/${g.slug}/`).join('\n')}

## Boundaries
- Research and verification only. TradingRail does not place orders, offer signals, or provide investment advice.
- Main workspace enforces CSP \`connect-src 'none'\` after loading.
- Source code: https://github.com/naimkatiman/tradingrail
`

mkdirSync(directory,{recursive:true})
const home=read('../dist/TradingRail.html')
  .replace('<html lang="en">','<html lang="en" data-online>')
  .replace("connect-src 'none';","connect-src 'none'; frame-src 'self';")
write('index.html',home)
write('og.png',readFileSync(new URL('./og.png',import.meta.url)))
write('robots.txt',robots)
write('sitemap.xml',sitemap)
write('llms.txt',llms)
for(const name of ['demo','quotes']){
  const demo=name==='demo'
  // The page carries its own fonts: nothing else is requested.
  const markup=read(name+'.html').replace(/url\((\.\.\/app\/[a-z-]+\.woff2)\)/g,(_,font)=>'url(data:font/woff2;base64,'+readFileSync(new URL(font,import.meta.url)).toString('base64')+')')
  const code=read(name+'.js')
  const script=demo?code.replace("import { demoClient } from './stocks.js'",()=>read('stocks.js').replace('export function demoClient','function demoClient')):code
  if(/<\/script|^(?:export|import) /im.test(script))throw Error('Unexpected script content')
  const connect=demo?'https://api.stockstrader.com/api/v1/accounts https://api.stockstrader.com/api/v1/accounts/':
    'https://biquote.io wss://biquote.io'
  const css=markup.match(/<style>([\s\S]+?)<\/style>/)?.[1]
  if(!css)throw Error('Missing page style')
  const policy=`default-src 'none'; script-src 'sha256-${sha(script)}'; style-src 'sha256-${sha(css)}'; img-src data:; font-src data:; connect-src ${connect}; object-src 'none'; base-uri 'none'; form-action 'none'`
  const slot=`<script src="./${name}.js"></script>`
  if(!markup.includes(slot)||!markup.includes('<head>'))throw Error('Missing embed target')
  const html=markup.replace('<head>',()=>`<head>\n<meta http-equiv="Content-Security-Policy" content="${policy}">`)
    .replace(slot,()=>`<script>${script}</script>`)
  mkdirSync(new URL(name+'/',directory),{recursive:true})
  write(name+'/index.html',html)
}
mkdirSync(new URL('guides/',directory),{recursive:true})
write('guides/index.html',guideIndex())
for(const g of guides){
  mkdirSync(new URL('guides/'+g.slug+'/',directory),{recursive:true})
  write('guides/'+g.slug+'/index.html',guidePage(g))
}
// Reject stray previews, configuration, links or files in the publication directory.
function inventory(dir,prefix=''){
  return readdirSync(dir,{withFileTypes:true}).flatMap(entry=>{
    if(entry.isSymbolicLink())throw Error('Linked asset')
    const path=prefix+entry.name
    return entry.isDirectory()?inventory(new URL(entry.name+'/',dir),path+'/'):[path]
  })
}
const expected=['demo/index.html','guides/index.html',...guides.map(g=>'guides/'+g.slug+'/index.html'),'index.html','llms.txt','og.png','quotes/index.html','robots.txt','sitemap.xml'].sort().join(',')
if(inventory(directory).sort().join(',')!==expected)throw Error('Unexpected hosted asset')
console.log('Online package ready · / · /demo/ · /quotes/ · /guides/ · /og.png · /robots.txt · /sitemap.xml · /llms.txt')
